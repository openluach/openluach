# Le relais

Il permet de modifier le tableau par Internet, sans rien ouvrir sur la connexion de la synagogue. Un seul programme Go, sans bibliothèque ni base de données.

1. La télé appelle `POST /relay/poll` et attend une demande. Son secret de 32 octets la désigne ; son adresse publique en est l'empreinte.
2. Le téléphone envoie sa demande à `POST /relay/box/{adresse}`.
3. La télé la reçoit, l'exécute et répond par `POST /relay/answer/{demande}`.

Tout est chiffré entre le téléphone et la télé (AES-256-GCM), avec une clé échangée grâce au QR code affiché sur la télé. Le relais n'écrit rien et ne garde rien. Il voit les adresses IP, les heures et la taille des messages. La page `/tele/` vient du même site : il faut donc faire confiance à celui qui la sert.

## Le faire tourner

```bash
go build -o openluach-relay . && RELAY_ADDRESS=127.0.0.1:8790 ./openluach-relay
pnpm --filter @openluach/admin build:remote   # la page, dans web/admin/dist-remote, à servir sous /tele/
```

Un serveur HTTPS doit être devant, envoyer `/relay/*` au relais et fixer lui-même `X-Forwarded-For`. L'application utilise un autre site avec `-PremoteSite=https://exemple.org`.
