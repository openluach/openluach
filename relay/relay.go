package main

import (
	"crypto/rand"
	"crypto/sha256"
	"encoding/hex"
	"errors"
	"io"
	"net"
	"net/http"
	"strings"
	"sync"
	"time"
)

// Limits protège le serveur : tout ce qui est gardé en mémoire a un plafond.
type Limits struct {
	Body     int64         // taille d'une demande ou d'une réponse
	InFlight int64         // total des demandes et réponses en mémoire
	Boxes    int           // télés connues en même temps
	PerPeer  int           // demandes simultanées d'une même adresse
	Queue    int           // demandes en attente pour une télé
	Poll     time.Duration // attente d'une télé avant une réponse vide
	Gone     time.Duration // silence après lequel une télé est considérée comme éteinte
	Answer   time.Duration // attente d'un téléphone
}

var DefaultLimits = Limits{
	Body:     4 << 20,
	InFlight: 128 << 20,
	Boxes:    5000,
	PerPeer:  60,
	Queue:    16,
	Poll:     45 * time.Second,
	Gone:     90 * time.Second,
	Answer:   30 * time.Second,
}

// RequestHeader porte le numéro de la demande jusqu'à la télé.
const RequestHeader = "X-Openluach-Request"

type request struct {
	id     string
	body   []byte
	answer chan []byte // une place : répondre ne bloque jamais
}

type box struct {
	queue   chan *request
	waiting map[string]*request
	polls   int
	seen    time.Time
}

// Relay met en relation. Une télé est désignée par l'empreinte de son secret : il n'y a aucun compte,
// et personne ne peut se faire passer pour elle en connaissant seulement son adresse.
type Relay struct {
	limits Limits
	mu     sync.Mutex
	boxes  map[string]*box
	peers  map[string]int
	memory int64
}

func NewRelay(limits Limits) *Relay {
	return &Relay{limits: limits, boxes: map[string]*box{}, peers: map[string]int{}}
}

func (r *Relay) Handler() http.Handler {
	mux := http.NewServeMux()
	mux.HandleFunc("POST /relay/poll", r.poll)
	mux.HandleFunc("POST /relay/answer/{request}", r.answer)
	mux.HandleFunc("POST /relay/box/{box}", r.ask)
	mux.HandleFunc("GET /relay/health", func(w http.ResponseWriter, _ *http.Request) { w.WriteHeader(http.StatusNoContent) })
	return http.HandlerFunc(func(w http.ResponseWriter, req *http.Request) {
		w.Header().Set("Cache-Control", "no-store")
		w.Header().Set("X-Content-Type-Options", "nosniff")
		peer := peerOf(req)
		if !r.enter(peer) {
			fail(w, http.StatusTooManyRequests, "busy")
			return
		}
		defer r.leave(peer)
		mux.ServeHTTP(w, req)
	})
}

// BoxID donne l'adresse publique d'une télé à partir de son secret.
func BoxID(token string) string {
	sum := sha256.Sum256([]byte("openluach-box:" + token))
	return hex.EncodeToString(sum[:16])
}

// poll : la télé attend la prochaine demande.
func (r *Relay) poll(w http.ResponseWriter, req *http.Request) {
	id, ok := boxOf(req)
	if !ok {
		fail(w, http.StatusUnauthorized, "unauthorized")
		return
	}
	b := r.arrive(id)
	if b == nil {
		fail(w, http.StatusServiceUnavailable, "full")
		return
	}
	defer r.depart(id, b)
	wait := r.limits.Poll
	// Le premier appel d'une télé : elle veut seulement savoir tout de suite que le relais la connaît.
	if req.URL.Query().Has("now") {
		wait = 0
	}
	timer := time.NewTimer(wait)
	defer timer.Stop()
	for {
		select {
		case next := <-b.queue:
			// Le téléphone a pu renoncer entre-temps : sa demande ne doit plus être exécutée.
			if !r.pending(b, next) {
				continue
			}
			w.Header().Set("Content-Type", "application/octet-stream")
			w.Header().Set(RequestHeader, next.id)
			_, _ = w.Write(next.body)
			return
		case <-timer.C:
			w.WriteHeader(http.StatusNoContent)
			return
		case <-req.Context().Done():
			return
		}
	}
}

// answer : la télé répond à une demande qu'elle a reçue.
func (r *Relay) answer(w http.ResponseWriter, req *http.Request) {
	id, ok := boxOf(req)
	if !ok {
		fail(w, http.StatusUnauthorized, "unauthorized")
		return
	}
	// Vérifié avant de lire : une réponse que personne n'attend ne doit rien coûter.
	r.mu.Lock()
	var target *request
	if b := r.boxes[id]; b != nil {
		b.seen = time.Now()
		target = b.waiting[req.PathValue("request")]
	}
	r.mu.Unlock()
	if target == nil {
		fail(w, http.StatusNotFound, "gone")
		return
	}
	body, release, ok := r.read(w, req)
	if !ok {
		return
	}
	defer release()
	select {
	case target.answer <- body:
		w.WriteHeader(http.StatusNoContent)
	default:
		fail(w, http.StatusNotFound, "gone")
	}
}

// ask : un téléphone envoie une demande et attend la réponse de la télé.
func (r *Relay) ask(w http.ResponseWriter, req *http.Request) {
	id := req.PathValue("box")
	// Avant de lire la demande : une adresse au hasard ne doit rien coûter.
	if !r.online(id) {
		fail(w, http.StatusNotFound, "offline")
		return
	}
	body, release, ok := r.read(w, req)
	if !ok {
		return
	}
	defer release()
	next := &request{id: random(), body: body, answer: make(chan []byte, 1)}
	b, problem := r.submit(id, next)
	if problem != "" {
		status := http.StatusTooManyRequests
		if problem == "offline" {
			status = http.StatusNotFound
		}
		fail(w, status, problem)
		return
	}
	defer r.forget(b, next)
	timer := time.NewTimer(r.limits.Answer)
	defer timer.Stop()
	select {
	case reply := <-next.answer:
		w.Header().Set("Content-Type", "application/octet-stream")
		_, _ = w.Write(reply)
	case <-timer.C:
		fail(w, http.StatusGatewayTimeout, "timeout")
	case <-req.Context().Done():
	}
}

func (r *Relay) arrive(id string) *box {
	r.mu.Lock()
	defer r.mu.Unlock()
	b := r.boxes[id]
	if b == nil {
		if len(r.boxes) >= r.limits.Boxes {
			r.sweep()
		}
		if len(r.boxes) >= r.limits.Boxes {
			return nil
		}
		b = &box{queue: make(chan *request, r.limits.Queue), waiting: map[string]*request{}}
		r.boxes[id] = b
	}
	b.polls++
	b.seen = time.Now()
	return b
}

func (r *Relay) depart(id string, b *box) {
	r.mu.Lock()
	defer r.mu.Unlock()
	b.polls--
	b.seen = time.Now()
}

// sweep oublie les télés éteintes. Appelé verrou pris.
func (r *Relay) sweep() {
	for id, b := range r.boxes {
		if !r.alive(b) && len(b.waiting) == 0 {
			delete(r.boxes, id)
		}
	}
}

func (r *Relay) alive(b *box) bool {
	return b != nil && (b.polls > 0 || time.Since(b.seen) < r.limits.Gone)
}

func (r *Relay) online(id string) bool {
	r.mu.Lock()
	defer r.mu.Unlock()
	return r.alive(r.boxes[id])
}

func (r *Relay) submit(id string, next *request) (*box, string) {
	r.mu.Lock()
	defer r.mu.Unlock()
	b := r.boxes[id]
	if !r.alive(b) {
		return nil, "offline"
	}
	if len(b.waiting) >= r.limits.Queue {
		return nil, "busy"
	}
	select {
	case b.queue <- next:
		b.waiting[next.id] = next
		return b, ""
	default:
		return nil, "busy"
	}
}

func (r *Relay) pending(b *box, next *request) bool {
	r.mu.Lock()
	defer r.mu.Unlock()
	return b.waiting[next.id] != nil
}

func (r *Relay) forget(b *box, next *request) {
	r.mu.Lock()
	defer r.mu.Unlock()
	delete(b.waiting, next.id)
}

func (r *Relay) enter(peer string) bool {
	r.mu.Lock()
	defer r.mu.Unlock()
	if r.peers[peer] >= r.limits.PerPeer {
		return false
	}
	r.peers[peer]++
	return true
}

func (r *Relay) leave(peer string) {
	r.mu.Lock()
	defer r.mu.Unlock()
	if r.peers[peer]--; r.peers[peer] <= 0 {
		delete(r.peers, peer)
	}
}

// read lit le corps. La place est réservée d'avance, pour la taille annoncée ou, à défaut, la plus grande.
func (r *Relay) read(w http.ResponseWriter, req *http.Request) ([]byte, func(), bool) {
	size := req.ContentLength
	if size > r.limits.Body {
		fail(w, http.StatusRequestEntityTooLarge, "too_large")
		return nil, nil, false
	}
	if size < 0 {
		size = r.limits.Body
	}
	r.mu.Lock()
	full := r.memory+size > r.limits.InFlight
	if !full {
		r.memory += size
	}
	r.mu.Unlock()
	if full {
		fail(w, http.StatusServiceUnavailable, "full")
		return nil, nil, false
	}
	release := func() {
		r.mu.Lock()
		r.memory -= size
		r.mu.Unlock()
	}
	body, err := io.ReadAll(http.MaxBytesReader(w, req.Body, r.limits.Body))
	if err != nil {
		release()
		var large *http.MaxBytesError
		if errors.As(err, &large) {
			fail(w, http.StatusRequestEntityTooLarge, "too_large")
		} else {
			fail(w, http.StatusBadRequest, "cut")
		}
		return nil, nil, false
	}
	return body, release, true
}

func boxOf(req *http.Request) (string, bool) {
	token, ok := strings.CutPrefix(req.Header.Get("Authorization"), "Bearer ")
	if raw, err := hex.DecodeString(token); !ok || err != nil || len(raw) != 32 {
		return "", false
	}
	return BoxID(token), true
}

// peerOf donne l'adresse du visiteur. Derrière Caddy, c'est la dernière de X-Forwarded-For : celle que Caddy a vue.
func peerOf(req *http.Request) string {
	host, _, err := net.SplitHostPort(req.RemoteAddr)
	if err != nil {
		host = req.RemoteAddr
	}
	ip := net.ParseIP(host)
	if list := req.Header.Values("X-Forwarded-For"); len(list) > 0 && ip != nil && (ip.IsLoopback() || ip.IsPrivate()) {
		parts := strings.Split(list[len(list)-1], ",")
		if last := net.ParseIP(strings.TrimSpace(parts[len(parts)-1])); last != nil {
			ip = last
		}
	}
	if ip == nil {
		return host
	}
	// En IPv6, un seul abonné dispose de tout un /64.
	if ip.To4() == nil {
		return ip.Mask(net.CIDRMask(64, 128)).String()
	}
	return ip.String()
}

func random() string {
	raw := make([]byte, 16)
	_, _ = rand.Read(raw) // ne peut pas échouer depuis Go 1.24
	return hex.EncodeToString(raw)
}

func fail(w http.ResponseWriter, status int, code string) {
	w.Header().Set("Content-Type", "application/json")
	w.WriteHeader(status)
	_, _ = io.WriteString(w, `{"error":"`+code+`"}`)
}
