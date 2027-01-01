// Le relais d'OpenLuach : il fait passer les demandes d'un téléphone à une télé qui n'est pas joignable
// depuis Internet. Tout est chiffré entre les deux ; lui ne lit rien, n'écrit rien et ne garde rien.
package main

import (
	"context"
	"errors"
	"log"
	"net/http"
	"os"
	"os/signal"
	"syscall"
	"time"
)

func main() {
	address := os.Getenv("RELAY_ADDRESS")
	if address == "" {
		address = "127.0.0.1:8790"
	}
	server := &http.Server{
		Addr:              address,
		Handler:           NewRelay(DefaultLimits).Handler(),
		ReadHeaderTimeout: 10 * time.Second,
		ReadTimeout:       60 * time.Second,
		// Plus long que l'attente d'une télé, qui est une réponse volontairement lente.
		WriteTimeout:   2 * time.Minute,
		IdleTimeout:    2 * time.Minute,
		MaxHeaderBytes: 8 << 10,
	}
	ctx, stop := signal.NotifyContext(context.Background(), os.Interrupt, syscall.SIGTERM)
	defer stop()
	go func() {
		<-ctx.Done()
		closing, cancel := context.WithTimeout(context.Background(), 5*time.Second)
		defer cancel()
		_ = server.Shutdown(closing)
	}()
	log.Printf("relais sur %s", address)
	if err := server.ListenAndServe(); !errors.Is(err, http.ErrServerClosed) {
		log.Fatal(err)
	}
}
