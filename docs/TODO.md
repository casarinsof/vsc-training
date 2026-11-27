# TODO

Attività rimandate, con il contesto necessario per riprenderle senza dover ricostruire tutto.

---

## 1. Dopo l'attivazione dell'invito, portare l'atleta nell'app

**Stato:** da fare (rimandato il 27/11/2026).
**Priorità:** media. Diventa necessario prima di invitare atleti veri, cioè quando la dashboard sarà online e l'app installabile.

### Problema

Dopo aver impostato la password, l'atleta vede solo il messaggio "Password impostata con successo. Ora puoi accedere dall'app atleta.". Non c'è nessun pulsante per proseguire: deve trovare e aprire l'app da solo e riscrivere l'email.

### Flusso attuale (dal codice)

1. Il coach invita l'atleta dalla dashboard: `apps/web/src/app/api/athletes/invite/route.ts`.
   - `inviteUserByEmail(email, { redirectTo })` con `redirectTo = ${appOrigin}/auth/callback?next=/athlete-setup` (riga ~122). `appOrigin` viene da `APP_URL` in `apps/web/.env.local`, in locale `http://localhost:3000`.
   - Il modello dell'email è in `supabase/templates/invite.html`.
2. L'atleta tocca "Attiva il tuo account" nell'email. Si apre il **browser** su `/auth/callback` (`apps/web/src/app/auth/callback/route.ts`), che crea la sessione e manda a `/athlete-setup` (riga ~36).
3. In `apps/web/src/app/athlete-setup/page.tsx` l'atleta imposta nome (facoltativo) e password con `supabase.auth.updateUser`. In caso di successo, `status = "done"` e compare il messaggio (riga ~71). La pagina si ferma lì.
4. Il login della dashboard web (`apps/web/src/app/login/page.tsx`) è **riservato al coach**: "Accesso riservato al coach. Se sei un atleta, usa l'app mobile VSC Training.". L'atleta quindi può entrare solo dall'app mobile, nella schermata `apps/mobile/app/login.tsx` con email e password.

### Comportamento voluto

Quando `athlete-setup` arriva a `status === "done"`, la pagina mostra cose diverse a seconda del dispositivo.

**Da telefono (Android/iOS):**
- Pulsante principale **"Apri l'app VSC Training"**, che apre l'app sulla schermata di login con l'**email già compilata**.
- Sotto, il testo "Non hai ancora l'app?" con i link a **Google Play** e **App Store**, da inserire quando l'app sarà pubblicata.
- Se l'app non è installata e il deep link non fa nulla, dopo circa 1,5 secondi si possono mostrare in evidenza i link agli store. È il classico fallback con timer e `visibilitychange`: se la pagina va in background, l'app si è aperta.

**Da computer:**
- Niente pulsante per aprire l'app. Il testo dice: "Apri l'app VSC Training sul telefono e accedi con **{email}** e la password appena scelta."
- Link agli store e, facoltativamente, un QR code che rimanda alla pagina degli store o al deep link.

**Rilevamento del dispositivo:** basta `navigator.userAgent` (`/Android|iPhone|iPad/i`) lato client. La pagina è già `"use client"`.

### Dettagli tecnici

**Deep link:**
- Lo schema dell'app è già configurato: `"scheme": "vsctraining"` in `apps/mobile/app.json`.
- Link proposto: `vsctraining://login?email=<email codificata>`.
- **Expo Go non riconosce** `vsctraining://`: funziona solo con una build vera (development build, APK/AAB o TestFlight). Con Expo Go il formato è `exp://<host>:<porta>/--/login?email=...`, oppure in tunnel `exp://<id>.exp.direct/--/login?email=...`.
- Per questo l'indirizzo del pulsante deve stare in una variabile d'ambiente, ad esempio `NEXT_PUBLIC_ATHLETE_APP_URL`:
  - in sviluppo con Expo Go: `exp://<tunnel>.exp.direct/--/login`;
  - in produzione: `vsctraining://login`.
  - Va aggiunta a `apps/web/.env.example` e alla sezione "Prima configurazione" del README.

**Login dell'app (`apps/mobile/app/login.tsx`):**
- Leggere il parametro `email` con `useLocalSearchParams<{ email?: string }>()` e usarlo come valore iniziale del campo email.
- Se l'utente è già loggato con un altro account, decidere il comportamento. Proposta: se l'email del link è diversa da quella della sessione, mostrare "Sei collegato come X. Vuoi uscire e accedere come Y?".

**Link agli store:**
- Android package: `it.vsctraining.app`, quindi `https://play.google.com/store/apps/details?id=it.vsctraining.app`.
- iOS bundle: `it.vsctraining.app`. Il link App Store richiede l'ID numerico, disponibile solo dopo la pubblicazione.
- Anche questi in variabili d'ambiente (`NEXT_PUBLIC_PLAY_STORE_URL`, `NEXT_PUBLIC_APP_STORE_URL`), da nascondere se vuote.

**Redirect di Supabase:**
- `supabase/config.toml` ha già `additional_redirect_urls = ["http://localhost:3000/**", "http://127.0.0.1:3000/**", "exp://**"]`.
- Il deep link parte dalla pagina web e non da un redirect di Supabase, quindi non serve aggiungere `vsctraining://**`. Va aggiunto solo se in futuro si vuole che l'email apra direttamente l'app.
- In produzione vanno impostati `site_url` e i redirect consentiti con il dominio vero, nel progetto Supabase cloud.

### Limiti nei test in locale (da ricordare)

- Il link nell'email punta a `APP_URL = http://localhost:3000`. **Dal telefono non si apre**, perché `localhost` sul telefono è il telefono stesso. In locale il link d'invito va aperto **sul Mac**, in una finestra in incognito per non perdere la sessione del coach. Le email si leggono su Mailpit: http://127.0.0.1:54324.
- Per provare tutto il flusso dal telefono serve che la dashboard sia raggiungibile dal telefono (deploy, oppure tunnel verso la porta 3000 con `APP_URL` impostato su quell'indirizzo) e un'app che riconosca il deep link (development build oppure `exp://` con Expo Go).
- Sulla rete aziendale i tunnel (ngrok/Cloudflare) sono bloccati dall'ispezione HTTPS. Funzionano col Mac collegato all'hotspot del telefono e GlobalProtect disconnesso.

### Evoluzione successiva (facoltativa): App Links / Universal Links

Con un dominio di produzione (es. `https://app.vsctraining.it`) si può fare in modo che **lo stesso link https** apra l'app se è installata e la pagina web altrimenti:
- Android, App Links: file `/.well-known/assetlinks.json` sul dominio, più `intentFilters` con `autoVerify: true` in `app.json` (`android.intentFilters`).
- iOS, Universal Links: file `/.well-known/apple-app-site-association`, più `ios.associatedDomains: ["applinks:app.vsctraining.it"]` in `app.json`.
- A quel punto anche il link nell'email d'invito potrebbe aprire direttamente l'app, che dovrebbe gestire la pagina di impostazione della password al suo interno (`/athlete-setup` nativo). È un lavoro più grande: solo se serve.

### File da toccare

| File | Modifica |
|---|---|
| `apps/web/src/app/athlete-setup/page.tsx` | Blocco "done" con pulsante "Apri l'app", link agli store, testo diverso per computer e telefono |
| `apps/web/.env.example` + `apps/web/.env.local` | `NEXT_PUBLIC_ATHLETE_APP_URL`, `NEXT_PUBLIC_PLAY_STORE_URL`, `NEXT_PUBLIC_APP_STORE_URL` |
| `apps/mobile/app/login.tsx` | Precompilare l'email dal parametro `email`; gestire l'eventuale sessione già attiva con un altro account |
| `README.md` | Documentare le nuove variabili e come provare il flusso d'invito |
| (facoltativo) `apps/mobile/app.json` | `intentFilters` / `associatedDomains` per App Links / Universal Links |

### Verifica

1. Sul Mac: invito dalla dashboard → Mailpit → "Attiva il tuo account" → password. Deve comparire il testo per computer, con l'email e i link agli store (o senza link, se le variabili sono vuote).
2. Dal telefono, con la dashboard raggiungibile: stesso flusso. Deve comparire "Apri l'app VSC Training", che apre l'app sul login con l'email già scritta.
3. Dal telefono senza l'app installata: dopo il timeout devono comparire in evidenza i link agli store.
4. `npm run typecheck` e `npm run lint` su web e mobile.

---

## 2. Messa in produzione (store, dominio, servizi online)

**Stato:** da fare, dopo la fine dei test interni. Piano concordato il 27/11/2026.
**Priorità:** alta quando i test sono finiti. È il percorso per arrivare agli atleti veri.
**Prezzi:** verificati sulle pagine ufficiali il 27/11/2026. Ricontrollarli al momento dell'acquisto: le conversioni da dollari a euro sono approssimate, a circa 0,92 €/$.

### Decisioni prese

- **Scenario B ("tranquillo"):** Supabase **Pro**. Foto e video restano su Supabase Storage, con 100 GB inclusi e backup giornalieri.
- **Intestatario:** account degli store, dominio e servizi con i dati e i costi (Supabase, Resend, Cloudflare) sono **a nome del coach**, meglio con la sua P.IVA o la sua società se ce l'ha. Sofia viene **invitata come amministratrice o membro** su ognuno.
- **Codice ed Expo a nome di Sofia:** il repository GitHub `casarinsof/vsc-training` e l'organizzazione Expo restano suoi. Il codice è il prodotto di Sofia. Da Expo si può pubblicare anche sugli account store di altri.
- **Futuro:** modello **"un'app per ogni coach" (white label)**. Ogni coach ha la sua app, col suo nome, logo e colori, pubblicata sui suoi account store, con il suo Supabase e i suoi costi. Sofia mantiene un unico codice e fa build e aggiornamenti per tutti. VSC Training è il primo cliente. Vedi "Preparazione al white label" più sotto.
- **Accordo scritto** col coach, anche di una pagina, da preparare prima della pubblicazione:
  - il codice resta di Sofia e il coach ha una licenza d'uso per VSC Training;
  - i dati degli atleti sono del coach, che è il titolare del trattamento per il GDPR;
  - chi paga cosa;
  - cosa succede se la collaborazione finisce.
  - Bozza preparabile da noi; per i dettagli legali e fiscali sentire un commercialista o un avvocato.

### Costi

| Voce | Costo | Frequenza | Note |
|---|---|---|---|
| Apple Developer Program | 99 $ (in euro lo mostra Apple, circa 99 €) | all'anno, cioè circa 8 €/mese | Obbligatorio per iOS e TestFlight. Account individuale: Apple mostra il nome legale della persona. Per mostrare "VSC Training" serve un account azienda, che richiede una società con numero D-U-N-S. |
| Google Play Console | 25 $ | una tantum | Gli account personali nuovi devono fare un **test chiuso con almeno 12 tester per 14 giorni di fila** prima della pubblicazione. Gli atleti possono fare da tester. |
| Dominio (es. `vsctraining.it`) | circa 10–15 € | all'anno | Serve per la dashboard (`app.<dominio>`) e per le email (`noreply@<dominio>`). |
| Supabase Pro | 25 $, circa 23 € | al mese | Comprende: 8 GB di database, 100 GB di file, 250 GB di traffico, backup giornalieri per 7 giorni, nessuna pausa. Il tetto di spesa è attivo di default: lasciarlo attivo. Include 10 $ di crediti di calcolo, che coprono l'istanza Micro. |
| Hosting della dashboard (Cloudflare Workers) | 0 € (Free), **probabilmente 5 $, circa 4,6 €** (Paid) | al mese | Serve l'adattatore OpenNext (vedi passo 4). Il piano gratuito ha limiti stretti: 3 MiB compressi e 10 ms di calcolo per richiesta. Il piano gratuito di Vercel è per uso personale e non commerciale, quindi va evitato. Il Vercel Pro costa 20 $/mese. |
| Email (Resend Free) | 0 € | — | 3.000 email al mese, 100 al giorno. Richiede il dominio verificato (SPF/DKIM/DMARC). |
| Expo EAS Free | 0 € | — | 15 build Android e 15 iOS al mese, coda a bassa priorità, invio agli store incluso. |
| **Totale** | **circa 32–33 €/mese**, oppure **circa 37 €/mese** con Workers Paid | — | Più i 25 $ una tantum di Google Play. |

### Chi crea cosa e cosa serve a noi

**Regola:** i segreti (password, chiave `service_role`, chiavi API, file .p8 e JSON) **non vanno mai incollati in chat**. Si inseriscono direttamente nei pannelli dei servizi o nei file `.env`, seguendo le nostre istruzioni.

| Account | Chi lo crea | Cosa ci serve | Da fare insieme |
|---|---|---|---|
| Decisioni preliminari | — | Nome del dominio; intestatario esatto (nome legale o ragione sociale, P.IVA se c'è); email di supporto pubblica | — |
| Registrar del dominio | Coach | Il dominio acquistato | Inserire i record DNS che prepariamo noi (Resend, dashboard) |
| Supabase | Coach (organizzazione e progetto in **regione UE, Francoforte**), Sofia invitata | URL del progetto e chiave `anon` (sono pubbliche) | Sul Mac di Sofia: `supabase login` e `supabase link --project-ref <ref>`. Poi la chiave `service_role` e la password del database nelle variabili d'ambiente |
| Resend | Coach, Sofia invitata | Conferma che il dominio è verificato | La chiave API va nelle impostazioni SMTP di Supabase (Authentication → Emails → SMTP Settings) |
| Cloudflare | Coach, Sofia invitata | Nome dell'account | Collegare GitHub; inserire le variabili d'ambiente della dashboard; collegare il dominio personalizzato |
| GitHub | Sofia (esiste già) | — | Eventuale accesso in lettura per il coach |
| Expo | Sofia (organizzazione sua) | Nome utente o organizzazione | `eas login` sul Mac |
| Apple Developer | Coach (individuale, oppure azienda con D-U-N-S), Sofia invitata in App Store Connect come Admin | Team ID e app creata su App Store Connect | Chiave API App Store Connect (file .p8, Key ID, Issuer ID) caricata su EAS per l'invio automatico |
| Google Play Console | Coach (con verifica dell'identità), Sofia invitata come amministratrice | Conferma dell'app creata | Primo file AAB caricato a mano; account di servizio (JSON) su EAS per gli invii successivi; elenco delle email dei 12 o più tester |
| Contenuti per gli store | Coach e Sofia | Descrizioni breve e lunga, eventuali foto o materiale del brand, email e sito di supporto | Screenshot, icona 1024×1024, bozza della privacy policy: li prepariamo noi |

### Passi in ordine

**0. Prima di tutto**
- [ ] Accordo scritto coach–Sofia (vedi sopra).
- [ ] Scegliere il nome del dominio e verificare che sia libero. Cloudflare Registrar potrebbe non vendere i `.it`: in quel caso usare Register.it, Aruba, Porkbun o simili.
- [ ] Il coach decide se intestare a sé come privato o alla sua attività. Società: numero D-U-N-S gratuito, ma richiede 1–2 settimane; serve per l'account azienda Apple e mostra il nome dell'azienda.

**1. Lavoro di sviluppo che manca per gli store (da fare noi)**
- [ ] **Eliminazione dell'account dall'app** (Apple lo richiede, linea guida 5.1.1(v)): pulsante in Profilo, conferma, cancellazione dei dati e dei file dell'atleta lato server. Il coach riceve una notifica o vede l'atleta come rimosso.
- [ ] **Privacy policy** in una pagina pubblica, per esempio `https://app.<dominio>/privacy`. Indicare il **titolare del trattamento (il coach)**, i dati trattati (profilo, allenamenti, risultati, RPE, feedback, foto e video, messaggi), i fornitori (Supabase in UE, Resend, Cloudflare) e i diritti dell'interessato. Facoltativa una pagina con i termini d'uso.
- [ ] **Account demo** per i revisori di Apple e Google: un atleta di prova con un programma assegnato, credenziali da inserire nelle due console.
- [ ] **Configurazione EAS:** `apps/mobile/eas.json` con i profili `development`, `preview` e `production`; versione e numero di build automatici; variabili `EXPO_PUBLIC_SUPABASE_URL` e `EXPO_PUBLIC_SUPABASE_ANON_KEY` di produzione.
- [ ] **Icona, splash e nome definitivo** in `apps/mobile/app.json`. Oggi bundle e package sono `it.vsctraining.app`: confermarli, perché **dopo la pubblicazione non si possono più cambiare**.
- [ ] **Togliere il tunnel e il proxy di sviluppo:** `apps/mobile/lib/supabase.ts` e `metro.config.js` intervengono solo in `__DEV__`, ma va verificato che in produzione si usi l'URL vero di Supabase.
- [ ] Todo 1 (pulsante "Apri l'app" dopo l'attivazione): da fare prima del lancio.
- [ ] Facoltativi: Sentry (gratuito) per gli errori; notifiche push con Expo (gratuite).

**2. Dominio ed email**
- [ ] Acquisto del dominio (coach).
- [ ] Resend: aggiungere il dominio e inserire i record DNS SPF, DKIM e DMARC. Attendere la verifica.

**3. Supabase online**
- [ ] Progetto in regione UE (Francoforte), piano Pro, tetto di spesa attivo.
- [ ] `supabase link`, poi `supabase db push`: applica tutte le migration in `supabase/migrations/`. **Non usare `db reset` né il seed in produzione.**
- [ ] Authentication:
  - Site URL `https://app.<dominio>`;
  - Redirect URL `https://app.<dominio>/**` (più `vsctraining://**` se serve per il deep link);
  - **iscrizioni libere disattivate** (solo inviti);
  - SMTP di Resend con mittente `noreply@<dominio>`;
  - caricare il modello `supabase/templates/invite.html`. Il link deve passare da `/auth/callback?token_hash=...`.
- [ ] Storage: verificare il bucket `athlete-media` (limite di 50 MB e tipi di file consentiti, impostati dalla migration) e le sue regole di accesso.
- [ ] Creare l'**account del coach** (utente in Auth e profilo con ruolo `coach`).
- [ ] Verificare che i backup giornalieri siano attivi.

**4. Dashboard web online (Cloudflare Workers)**

*Cosa vuol dire "serve un adattatore":* la dashboard è fatta con Next.js, pensato per un server Node.js classico o per Vercel. Cloudflare Workers è un ambiente diverso, più leggero e quasi gratuito. L'adattatore **OpenNext** (`@opennextjs/cloudflare`) trasforma la dashboard compilata in un formato che Cloudflare sa eseguire. Il codice non va riscritto: cambiano solo la compilazione e la pubblicazione (`npx @opennextjs/cloudflare`, poi `wrangler deploy`).

*Verificato il 27/11/2026 su opennext.js.org/cloudflare:*
- ✅ **Next.js 16 è supportato** (tutte le versioni 16), con App Router, API, pagine generate sul server e middleware.
- ⚠️ **`apps/web/src/proxy.ts`** (il controllo del login prima delle pagine): su Cloudflare il supporto è **sperimentale**, da `@opennextjs/cloudflare` 1.20.3 in poi. Va provato bene, in particolare il login, il logout, le pagine protette e il redirect a `/login`.
- ⚠️ **Limiti del piano Workers Free:** dashboard compilata al massimo **3 MiB compressi** e **10 ms di calcolo per richiesta**. Una dashboard Next.js probabilmente li supera, quindi è quasi certo che servirà **Workers Paid a 5 $/mese (circa 4,6 €)**: 10 MiB e molto più calcolo. Il totale mensile sale a **circa 37 €**. La dimensione compressa la mostra `wrangler` dopo la build.
- Alternative se Cloudflare dà problemi: **Vercel Pro** (20 $/mese, nessun adattatore) oppure un **piccolo server** (es. Hetzner, circa 4–5 €/mese, Next.js con `next start`, da mantenere: aggiornamenti, HTTPS, riavvii).

- [ ] Aggiungere `@opennextjs/cloudflare` e `wrangler` ad `apps/web`, con la configurazione `wrangler.jsonc` / `open-next.config.ts`. Provare in locale con `opennextjs-cloudflare preview` **prima** di comprare qualcosa: login, `proxy.ts`, API, upload, dimensione compressa.
- [ ] Scegliere il piano: Workers Free se rientra nei limiti, altrimenti Workers Paid (5 $/mese).
- [ ] Collegare il repository GitHub per il deploy automatico a ogni push su `main`.
- [ ] Variabili d'ambiente: `NEXT_PUBLIC_SUPABASE_URL`, `NEXT_PUBLIC_SUPABASE_ANON_KEY`, `SUPABASE_SERVICE_ROLE_KEY` (**solo lato server**), `APP_URL=https://app.<dominio>`.
- [ ] Collegare il dominio personalizzato `app.<dominio>`.
- [ ] Prova: login del coach, invito di un atleta, email ricevuta, attivazione e impostazione della password.

**5. Android (Google Play)**
- [ ] Account Google Play Console (coach) con verifica dell'identità, e Sofia invitata.
- [ ] Creare l'app e compilare la scheda dello store, la classificazione dei contenuti, il pubblico di destinazione e la sezione "Sicurezza dei dati".
- [ ] `eas build -p android --profile production`, poi caricare l'AAB in **Test interno**.
- [ ] **Test chiuso** con **almeno 12 tester per almeno 14 giorni consecutivi** (atleti, amici). Raccogliere i feedback.
- [ ] Richiedere l'accesso alla produzione, rispondendo alle domande sul test. La revisione richiede circa 7 giorni.
- [ ] Configurare l'account di servizio JSON su EAS per i prossimi invii (`eas submit -p android`).

**6. iOS (App Store)**
- [ ] Iscrizione all'Apple Developer Program (coach), con Sofia invitata in App Store Connect.
- [ ] Creare l'app in App Store Connect con bundle `it.vsctraining.app`, compilare "Privacy dell'app" e la dichiarazione di operatore commerciale UE (trader, DSA). Se è un trader, **indirizzo, telefono ed email del coach diventano pubblici** sull'App Store nell'UE.
- [ ] `eas build -p ios --profile production`, poi `eas submit -p ios` e **TestFlight** per i test.
- [ ] Inviare alla revisione con l'account demo e le note per i revisori. Di solito richiede 1–3 giorni.
- [ ] Valutare la **distribuzione "non in elenco" (Unlisted)**: l'app non compare nelle ricerche e si installa solo dal link. Va bene per un'app riservata agli atleti del coach. Si richiede ad Apple con un modulo.

**7. Lancio e dopo**
- [ ] Prova completa da telefono vero: invito, attivazione, apertura dell'app, allenamento, risultati, foto e video, completamento, dashboard del coach.
- [ ] Monitoraggio: uso e costi in Supabase, errori (Sentry se attivato).
- [ ] Aggiornamenti dell'app: correzioni JavaScript con Expo Update (gratuito fino a 1.000 utenti attivi al mese); nuove build per le modifiche native.

**Tempi realistici:** circa **3–5 settimane**, quasi tutte di attesa:
- iscrizione Apple: 1–2 giorni per un privato; per un'azienda servono anche le 1–2 settimane del numero D-U-N-S;
- verifica dell'identità su Google: alcuni giorni;
- test chiuso Android: 14 giorni;
- revisioni: circa 7 giorni Google, 1–3 giorni Apple.

### Preparazione al white label (per quando arriverà il secondo coach)

L'obiettivo è che una nuova app per un altro coach sia "configurazione + build", senza modifiche al codice:
- [ ] Spostare nome dell'app, slug, bundle e package, schema del deep link, icona, splash e colori del brand in una **configurazione per coach**. Per esempio `app.config.ts` dinamico che legge un file `brands/<coach>.json` o una variabile d'ambiente, con i profili EAS per ciascun coach.
- [ ] Dashboard web: nome, logo e colori del brand configurabili tramite variabili d'ambiente. I token sono già in `packages/design-tokens`.
- [ ] Un progetto Supabase **separato** per ogni coach (dati isolati, costi a suo carico) e un deploy della dashboard per ogni coach (`app.<dominio-coach>`).
- [ ] Una checklist "nuovo coach" ricavata da questa sezione: account, DNS, Supabase, deploy, build, invio agli store.
- [ ] Accordo di licenza standard per i nuovi coach.
