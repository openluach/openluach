package main

import (
	"bytes"
	"context"
	"io"
	"net/http"
	"net/http/httptest"
	"strings"
	"sync"
	"testing"
	"time"
)

var (
	tokenA = strings.Repeat("ab", 32)
	tokenB = strings.Repeat("cd", 32)
)

func quick() Limits {
	l := DefaultLimits
	l.Poll, l.Gone, l.Answer = 150*time.Millisecond, 300*time.Millisecond, 400*time.Millisecond
	return l
}

func start(t *testing.T, l Limits) (*Relay, string) {
	t.Helper()
	r := NewRelay(l)
	s := httptest.NewServer(r.Handler())
	t.Cleanup(s.Close)
	return r, s.URL
}

func post(t *testing.T, url, token string, body []byte) (int, string, http.Header) {
	t.Helper()
	req, _ := http.NewRequest("POST", url, bytes.NewReader(body))
	if token != "" {
		req.Header.Set("Authorization", "Bearer "+token)
	}
	res, err := http.DefaultClient.Do(req)
	if err != nil {
		t.Fatal(err)
	}
	defer res.Body.Close()
	text, _ := io.ReadAll(res.Body)
	return res.StatusCode, string(text), res.Header
}

// serve joue la télé : elle répond à [n] demandes.
func serve(t *testing.T, url, token string, n int, reply func(string) string) *sync.WaitGroup {
	var wg sync.WaitGroup
	wg.Add(1)
	go func() {
		defer wg.Done()
		for done := 0; done < n; {
			status, body, head := post(t, url+"/relay/poll", token, nil)
			if status == http.StatusNoContent {
				continue
			}
			if status != http.StatusOK {
				t.Errorf("attente : %d", status)
				return
			}
			if s, _, _ := post(t, url+"/relay/answer/"+head.Get(RequestHeader), token, []byte(reply(body))); s != http.StatusNoContent {
				t.Errorf("réponse : %d", s)
			}
			done++
		}
	}()
	return &wg
}

func waitOnline(t *testing.T, r *Relay, id string) {
	t.Helper()
	for range 100 {
		if r.online(id) {
			return
		}
		time.Sleep(5 * time.Millisecond)
	}
	t.Fatal("la télé n'arrive pas")
}

func TestRoundTripsReachTheRightPhone(t *testing.T) {
	r, url := start(t, DefaultLimits)
	tv := serve(t, url, tokenA, 10, func(s string) string { return "re:" + s })
	waitOnline(t, r, BoxID(tokenA))
	var phones sync.WaitGroup
	for i := range 10 {
		phones.Add(1)
		go func() {
			defer phones.Done()
			text := strings.Repeat("x", i+1)
			if s, body, _ := post(t, url+"/relay/box/"+BoxID(tokenA), "", []byte(text)); s != 200 || body != "re:"+text {
				t.Errorf("%d %q", s, body)
			}
		}()
	}
	phones.Wait()
	tv.Wait()
	if r.memory != 0 || len(r.boxes[BoxID(tokenA)].waiting) != 0 {
		t.Errorf("il reste %d octets", r.memory)
	}
}

func TestOfflineAndTimeout(t *testing.T) {
	r, url := start(t, quick())
	id := BoxID(tokenA)
	if s, body, _ := post(t, url+"/relay/box/"+id, "", nil); s != 404 || !strings.Contains(body, "offline") {
		t.Errorf("inconnue : %d %s", s, body)
	}
	if s, _, _ := post(t, url+"/relay/poll", tokenA, nil); s != 204 {
		t.Errorf("attente vide : %d", s)
	}
	// Entre deux attentes, la télé est encore là, mais personne ne répond.
	if s, _, _ := post(t, url+"/relay/box/"+id, "", []byte("a")); s != 504 {
		t.Errorf("sans réponse : %d", s)
	}
	// La demande abandonnée n'est plus donnée à la télé.
	if s, body, _ := post(t, url+"/relay/poll", tokenA, nil); s != 204 {
		t.Errorf("demande abandonnée servie : %d %s", s, body)
	}
	time.Sleep(350 * time.Millisecond)
	if r.online(id) {
		t.Error("encore en ligne")
	}
}

func TestFirstPollAnswersAtOnce(t *testing.T) {
	r, url := start(t, DefaultLimits)
	begin := time.Now()
	if s, _, _ := post(t, url+"/relay/poll?now", tokenA, nil); s != 204 || time.Since(begin) > 2*time.Second {
		t.Errorf("%d après %v", s, time.Since(begin))
	}
	if !r.online(BoxID(tokenA)) {
		t.Error("pas en ligne")
	}
}

func TestOnlyTheBoxCanListenOrAnswer(t *testing.T) {
	r, url := start(t, DefaultLimits)
	for _, token := range []string{"", "court", strings.Repeat("zz", 32), BoxID(tokenA)} {
		if s, _, _ := post(t, url+"/relay/poll", token, nil); s != 401 {
			t.Errorf("%q : %d", token, s)
		}
	}
	answered := make(chan string, 1)
	ctx, cancel := context.WithCancel(context.Background())
	defer cancel()
	polled := make(chan string, 1)
	go func() {
		_, _, head := post(t, url+"/relay/poll", tokenA, nil)
		polled <- head.Get(RequestHeader)
	}()
	waitOnline(t, r, BoxID(tokenA))
	go func() {
		req, _ := http.NewRequestWithContext(ctx, "POST", url+"/relay/box/"+BoxID(tokenA), strings.NewReader("q"))
		if res, err := http.DefaultClient.Do(req); err == nil {
			b, _ := io.ReadAll(res.Body)
			res.Body.Close()
			answered <- string(b)
		}
	}()
	id := <-polled
	if s, _, _ := post(t, url+"/relay/answer/"+id, tokenB, []byte("faux")); s != 404 {
		t.Errorf("une autre télé a pu répondre : %d", s)
	}
	if s, _, _ := post(t, url+"/relay/answer/"+id, tokenA, []byte("vrai")); s != 204 {
		t.Errorf("la bonne télé : %d", s)
	}
	if got := <-answered; got != "vrai" {
		t.Errorf("reçu %q", got)
	}
}

func TestLimits(t *testing.T) {
	l := quick()
	l.Body, l.InFlight, l.Boxes, l.Queue, l.PerPeer = 100, 250, 1, 2, 5
	r, url := start(t, l)
	id := BoxID(tokenA)
	post(t, url+"/relay/poll", tokenA, nil)
	if s, _, _ := post(t, url+"/relay/poll", tokenB, nil); s != 503 {
		t.Errorf("trop de télés : %d", s)
	}
	if s, _, _ := post(t, url+"/relay/box/"+id, "", make([]byte, 101)); s != 413 {
		t.Errorf("trop gros : %d", s)
	}
	// Taille non annoncée.
	post(t, url+"/relay/poll", tokenA, nil)
	res, err := http.Post(url+"/relay/box/"+id, "", io.MultiReader(bytes.NewReader(make([]byte, 101))))
	if err != nil || res.StatusCode != 413 {
		t.Errorf("trop gros sans le dire : %v %v", res, err)
	}
	post(t, url+"/relay/poll", tokenA, nil)
	codes := make(chan int, 4)
	for range 4 {
		go func() { s, _, _ := post(t, url+"/relay/box/"+id, "", make([]byte, 80)); codes <- s }()
	}
	refused := 0
	for range 4 {
		if s := <-codes; s == 429 || s == 503 {
			refused++
		} else if s != 504 {
			t.Errorf("code %d", s)
		}
	}
	if refused != 2 {
		t.Errorf("%d refus", refused)
	}
	if r.memory != 0 || len(r.peers) != 0 {
		t.Errorf("fuite : %d octets, %d adresses", r.memory, len(r.peers))
	}
	// Une télé éteinte laisse sa place.
	time.Sleep(350 * time.Millisecond)
	if s, _, _ := post(t, url+"/relay/poll", tokenB, nil); s != 204 {
		t.Errorf("place non rendue : %d", s)
	}
}

func TestPeer(t *testing.T) {
	for _, c := range []struct{ remote, forwarded, want string }{
		{"127.0.0.1:5", "1.2.3.4", "1.2.3.4"},
		{"172.18.0.2:5", "9.9.9.9, 1.2.3.4", "1.2.3.4"},
		{"8.8.8.8:5", "1.2.3.4", "8.8.8.8"},
		{"127.0.0.1:5", "2001:db8:1:2:3::4", "2001:db8:1:2::"},
		{"127.0.0.1:5", "n'importe quoi", "127.0.0.1"},
	} {
		req := httptest.NewRequest("POST", "/", nil)
		req.RemoteAddr = c.remote
		req.Header.Set("X-Forwarded-For", c.forwarded)
		if got := peerOf(req); got != c.want {
			t.Errorf("%v : %s", c, got)
		}
	}
}
