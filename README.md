# VSC Training

App di coaching sportivo in stile TrueCoach, per un solo coach e circa 40 atleti.

- `apps/web`: dashboard del coach (Next.js 16, App Router)
- `apps/mobile`: app dell'atleta per iOS e Android (Expo / React Native), apribile anche nel browser per i test
- `packages/shared`: tipi e logica dei programmi condivisi, con test
- `packages/design-tokens`: colori, spaziature e raggi del tema Performance Dark
- `supabase/`: migration del database, regole di accesso (RLS), dati di prova e modelli delle email

## Requisiti

- Node.js 22 (il file `.node-version` lo seleziona in automatico con `fnm`)
- Podman (o Docker) avviato: serve per Supabase in locale
- Supabase CLI: `brew install supabase/tap/supabase`

Con Podman, la Supabase CLI deve sapere dove trovarlo. Aggiungi a `~/.zshrc`:

```bash
eval "$(fnm env --use-on-cd)"
export DOCKER_HOST="unix://$(podman machine inspect --format '{{.ConnectionInfo.PodmanSocket.Path}}')"
```

## Avvio in locale

```bash
npm install
supabase start -x vector,logflare,edge-runtime,imgproxy   # database, login, storage, email di prova
npm run dev:web                                          # dashboard coach: http://localhost:3000
npm run dev:mobile:web                                   # app atleta nel browser: http://localhost:8081
npm run dev:mobile                                       # app atleta su telefono (Expo Go, QR code)
```

Per la prima configurazione crea i file `.env.local` partendo da `.env.example`:

- `apps/web/.env.local`: `NEXT_PUBLIC_SUPABASE_URL=http://127.0.0.1:54321`, le chiavi `ANON_KEY` e `SERVICE_ROLE_KEY` mostrate da `supabase status`, e `APP_URL=http://localhost:3000`
- `apps/mobile/.env.local`: `EXPO_PUBLIC_SUPABASE_URL` e `EXPO_PUBLIC_SUPABASE_ANON_KEY`. Per il telefono usa l'IP del Mac in rete locale (es. `http://192.168.1.20:54321`), non `127.0.0.1`

### Servizi locali

| Servizio | Indirizzo |
|---|---|
| Dashboard coach | http://localhost:3000 |
| App atleta (browser) | http://localhost:8081 |
| Email inviate (Mailpit) | http://127.0.0.1:54324 |
| Database (Supabase Studio) | http://127.0.0.1:54323 |

### Utenti di prova

Password per tutti: `password123`

| Email | Ruolo | Note |
|---|---|---|
| `coach@vsc.local` | coach | proprietario del programma "Forza base" |
| `elena@vsc.local` | atleta | programma assegnato |
| `marco@vsc.local` | atleta | nessun programma |

`supabase db reset` riapplica tutte le migration e ricarica i dati di prova.

### Giro di prova completo

1. Accedi alla dashboard come coach e apri **Atleti → Invita atleta**.
2. Apri Mailpit, apri l'email di invito e clicca **Attiva il tuo account**, poi imposta la password.
3. Torna alla dashboard, apri la scheda del nuovo atleta e assegnagli un programma.
4. Accedi all'app atleta con il nuovo account: inserisci i risultati e completa l'allenamento.
5. Nella scheda atleta della dashboard compaiono risultati, RPE e feedback.

Usa due browser diversi (o una finestra in incognito) per avere coach e atleta collegati insieme.

## Controlli qualità

```bash
npm test
npm run typecheck
npm run lint
npm run build
```

## Sicurezza e accessi

- Nessuna registrazione libera: gli atleti entrano solo tramite invito del coach.
- La dashboard e le API del coach sono riservate agli utenti con ruolo `coach`.
- Tutte le tabelle hanno RLS attiva: ogni atleta vede solo i propri dati e i programmi assegnati.
- La service-role key va solo nelle variabili del server web, mai nell'app mobile o nel browser.

## Email

In locale le email non partono davvero: le raccoglie Mailpit. Online serve un servizio SMTP esterno (consigliato Resend, piano gratuito), configurato in Supabase → Authentication → Emails → SMTP Settings. Il modello dell'invito è in `supabase/templates/invite.html` e va caricato anche nel progetto online: il link deve passare da `/auth/callback?token_hash=...`, altrimenti l'attivazione dell'atleta non funziona.

## Stato e roadmap

Fatto:

- Editor dei programmi (settimane, giorni, blocchi a testo libero, video)
- Inviti degli atleti con attivazione e scelta della password
- Elenco atleti, scheda atleta, assegnazione dei programmi
- App atleta: login, allenamento del giorno, risultati per blocco, completamento con RPE e feedback

Da fare:

- **Fase 1**: calendario per atleta, libreria esercizi con link YouTube, feed dei risultati e dati reali nella dashboard, allenamento del giorno calcolato dalla data
- **Fase 2**: chat coach-atleta, notifiche push, caricamento di foto e video su Cloudflare R2, progressi (misure, foto, record)
- **Fase 3**: profilo atleta, eliminazione dell'account, informativa privacy, materiale per App Store e Google Play
- **Fase 4**: messa online (Supabase, Resend, R2, hosting web), CI, backup notturno, monitoraggio errori, pubblicazione sugli store
