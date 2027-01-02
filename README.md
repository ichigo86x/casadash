# CasaDash

CasaDash è un'applicazione web self-hosted per la gestione del budget familiare: registra entrate e uscite, imposta budget mensili e annuali per categoria, automatizza le spese ricorrenti e produce report filtrabili ed esportabili.

È scritta in **SvelteKit** (Svelte 5, Node.js) con database **SQLite**, ed è nata come porting di una precedente versione PHP. Lo stesso codice funziona in tre modi:

- come **add-on di Home Assistant**, con accesso dal pannello laterale tramite Ingress;
- come **container Docker** standalone;
- **direttamente** su una macchina con Node.js.

---

## Indice

- [Funzionalità](#funzionalità)
  - [Conti e trasferimenti](#conti-e-trasferimenti)
  - [Importazione (`/import`)](#importazione-import)
- [Stack tecnologico](#stack-tecnologico)
- [Struttura del repository](#struttura-del-repository)
- [Installazione](#installazione)
  - [Add-on Home Assistant](#1-add-on-home-assistant)
  - [Docker / Docker Compose](#2-docker--docker-compose)
  - [Esecuzione diretta con Node.js](#3-esecuzione-diretta-con-nodejs)
- [Configurazione](#configurazione)
- [Primo accesso](#primo-accesso)
- [Dati, backup e ripristino](#dati-backup-e-ripristino)
- [Modello dati](#modello-dati)
- [Sviluppo](#sviluppo)
- [Rilasci](#rilasci)
- [Sicurezza](#sicurezza)

---

## Funzionalità

### Dashboard (`/`)
- **Riepilogo:** totale entrate, totale uscite e saldo complessivo. I trasferimenti tra conti sono esclusi.
- **Questo mese:**
  - spese ed entrate del mese;
  - avanzamento del budget mensile;
  - **previsione di fine mese**: spese finora + stesso ritmo giornaliero per i giorni rimanenti + ricorrenti ancora da addebitare;
  - avvisi per le categorie oltre l'80% del budget.
- **Saldi per conto:** saldo di ogni conto definito in *Categorie → Conti*, trasferimenti inclusi. Un clic filtra la lista su quel conto.
- **Grafici** (Chart.js):
  - entrate e uscite per categoria;
  - andamento giornaliero degli ultimi 30 giorni;
  - entrate e uscite mese per mese dell'anno corrente.
- **Gestione movimenti:**
  - inserimento, modifica ed eliminazione di entrate e uscite;
  - campi: tipo, descrizione, importo, data, categoria, metodo di pagamento, tag;
  - metodi di pagamento: **bancomat**, **contanti**, **carta di credito**;
  - **tag liberi** con suggerimenti, più pulsanti rapidi per `Trasferimento` e per i conti;
  - tipo **Trasferimento**: da un conto a un altro, crea in un colpo l'uscita e l'entrata collegate (vedi [Conti e trasferimenti](#conti-e-trasferimenti));
  - **autocompletamento della descrizione** dai movimenti precedenti;
  - **allegato ricevuta** (immagine o PDF), visualizzabile e rimovibile;
  - **annulla eliminazione**: i movimenti eliminati si ripristinano per 30 giorni dal messaggio di conferma;
  - indicazione dell'utente della famiglia che ha registrato il movimento.
- **Lista e ricerca:**
  - paginazione lato server, veloce anche con anni di dati;
  - filtri per descrizione (anche nei tag), tag, categoria, tipo (entrata, uscita, trasferimento), metodo di pagamento, conto, importo, date e allegato;
  - i filtri restano nell'indirizzo della pagina, quindi sopravvivono al ricaricamento;
  - **modifiche in blocco**: seleziona più movimenti e cambia categoria (solo per i movimenti del tipo giusto), aggiungi o togli un tag, oppure eliminali.
- **Prossimi 30 giorni:** i ricorrenti in arrivo, con il totale delle uscite previste.
- **Carta di credito:**
  - le spese con carta di credito possono restare "da saldare";
  - la dashboard mostra totale e numero dei movimenti non ancora addebitati;
  - **saldo in blocco** per intervallo di date, con la data di partenza precompilata dall'ultimo saldo.
  - **elenco delle spese da saldare** con selezione, per segnare come saldate solo quelle addebitate.

### Finanze attuali (dashboard)
- **Disponibile oggi** = liquidità sui conti − carta di credito ancora da saldare. Le spese con carta non addebitate, se hanno il tag di un conto, sono già tolte dal saldo di quel conto ma i soldi sono ancora in banca: il calcolo le riaggiunge alla liquidità e le sottrae come debito.
- **Libero da obiettivi:** il disponibile meno quanto accantonato negli obiettivi attivi.
- **Stima a fine mese:** il disponibile corretto con i ricorrenti (entrate e uscite) ancora in arrivo nel mese.
- **Patrimonio netto**, se hai registrato beni e debiti in *Patrimonio*.
- Senza conti definiti si usa il saldo di tutti i movimenti. I movimenti con data futura non contano ancora nei saldi.
- Le tre carte in alto (entrate, uscite, bilancio) seguono *Questo mese*, *Quest'anno* o *Tutto*.
- **Consigli e anomalie:** tasso di risparmio del mese, categorie che al ritmo attuale superano la media dei 3 mesi precedenti, spese singole molto sopra il normale per la loro categoria.

### Patrimonio netto (`/wealth`)
- Beni (casa, auto, investimenti, TFR) e debiti (mutuo, prestiti) con valore aggiornabile a mano; ogni aggiornamento è un punto dello storico.
- Grafico degli ultimi 24 mesi: conti + beni − debiti.

### Scadenze (`/deadlines`)
- Bollo, assicurazioni, tasse e altro, con importo previsto, ripetizione (mensile, annuale) e giorni di preavviso.
- Quando mancano meno giorni del preavviso (o sono scadute) compaiono nella dashboard e nel sensore `scadenze_imminenti`.
- *Pagata* può registrare la spesa e sposta la scadenza al ciclo successivo, oppure la chiude.

### Valuta estera e scontrini
- Nel form di un movimento, *Valuta estera*: importo in valuta e cambio (1 € = …). Il pulsante *Cambio BCE* chiede il tasso del giorno a frankfurter.dev; è l'unica chiamata a Internet fatta per l'utente, e il cambio si può sempre digitare. L'importo salvato è in euro, l'originale resta registrato.
- *Leggi lo scontrino e compila*: riconoscimento del testo (Tesseract, italiano) nel browser. Motore e lingua sono serviti da CasaDash stessa (`static/ocr`, copiati da `scripts/copy-ocr.mjs`), senza servizi esterni. Propone esercente, totale e data: controlla sempre prima di salvare.

### Collegamento bancario (`/settings/bank`, solo amministratori)
- Legge i movimenti dal conto via **Open Banking PSD2**, in sola lettura. CasaDash non vede mai le credenziali bancarie; le chiavi API sono cifrate nel database.
- Due servizi:
  - **Enable Banking** (consigliato): gratuito per uso personale, per i propri conti. Si crea un'applicazione su enablebanking.com (ambiente *production*, indirizzo di reindirizzamento `https://enablebanking.com/`), la si attiva collegando i propri conti e si inseriscono in CasaDash l'Application ID e la chiave privata (.pem). Dopo il consenso sul sito della banca si arriva su una pagina di enablebanking.com: si incolla in CasaDash l'indirizzo completo (contiene `?code=…`). Consenso fino a 180 giorni.
  - **GoCardless Bank Account Data** (ex Nordigen): chiuso alle nuove registrazioni dal 2025; funziona con chiavi già esistenti.
- **Importazione manuale, con più controllo (default):** in *Importa → Oppure leggi direttamente dalla banca* scegli il conto e le date; si apre l'anteprima con i possibili doppioni, come per un file, e importi solo ciò che scegli. Si può usare anche il pulsante con la freccia nella tabella dei conti collegati.
- **Lettura automatica (facoltativa):** per ogni conto si accende o si spegne senza scollegarlo. Se accesa, ogni 8 ore arrivano i nuovi movimenti; quelli dubbi restano in *Possibili doppioni*.
- **Pulizia:** in fondo alla pagina si eliminano i movimenti con il tag `Banca` (tutti, di un conto o di un periodo); si recuperano per 30 giorni con *Annulla*.
- **Date:** un acquisto con carta può essere registrato dalla banca giorni dopo. Se la descrizione contiene la data dell'operazione (es. `POS 13/11/2026`) il movimento prende quella data; la data di registrazione e la data valuta restano salvate. La ricerca per periodo e il controllo dei doppioni considerano tutte e tre.
- Non tutte le banche espongono tutto: carte di credito e PayPal spesso non sono disponibili; in quel caso resta l'importazione da file.

### Conti e trasferimenti
- I **conti** sono i tag elencati in *Categorie → Conti* (ad esempio `BancoPosta`, `Libretto`, `PayPal`). Il saldo di un conto = entrate − uscite dei movimenti con quel tag. Un movimento appartiene a un solo conto.
- Un **trasferimento** sposta soldi tra due conti della famiglia: ha il tag `Trasferimento`, cambia i saldi dei conti ma non conta come entrata o uscita in totali, grafici, budget, report e sensori.
- **Nuovo trasferimento** (dashboard, tipo *Trasferimento* o pulsante rapido `Trasferimento`): si sceglie *Da conto* e *A conto*, importo, data e, se si vuole, descrizione e altri tag. CasaDash crea **due movimenti collegati**: l'uscita dal primo conto e l'entrata nel secondo.
- I due movimenti restano collegati: modificando importo, data o descrizione di uno si aggiorna anche l'altro; eliminandone uno si eliminano entrambi (e *Annulla* li ripristina entrambi).
- Con un solo conto definito (o senza conti) il pulsante `Trasferimento` aggiunge solo il tag al movimento, come prima.

### Importazione (`/import`)
- Da file CSV, Excel o LibreOffice (colonne riconosciute da sole e ricordate per lo stesso formato), oppure leggendo un periodo da un conto collegato.
- **Opzioni predefinite:** conto, metodo di pagamento e categorie predefinite valgono per tutte le righe.
- **Anteprima riga per riga:** per ogni movimento si sceglie la categoria, il **conto** su cui conta, il **metodo di pagamento** (conto/bancomat, carta di credito, contanti) e i **tag** (aggiunti con *+ tag*, tolti con la ×). I tag sono colorati per tipo: conto, carta, contanti, trasferimento, tag da regola (bordo tratteggiato con la bacchetta) e tag liberi. Ogni movimento riceve anche `Importato` (e `Banca` se letto dalla banca).
- **Modifiche ai selezionati:** dalla barra sopra la tabella si assegnano in un colpo conto, metodo di pagamento, un tag (aggiunto o tolto) o il segno di trasferimento a tutte le righe selezionate.
- **Trasferimenti:** spuntando ⇄ si sceglie l'altro conto (*verso* per un'uscita, *da* per un'entrata; proposto da solo se c'è un solo altro conto). All'importazione viene creato anche il movimento opposto sull'altro conto, collegato. Se quel conto ha già il movimento (ad esempio importato dal suo estratto conto) non viene duplicato. Con *solo questo movimento* si registra solo la riga importata.
- Sotto la tabella il riepilogo mostra quante righe vanno su ogni conto e quante contropartite saranno create. Se ci sono spese con carta si indica se sono già addebitate.
- **Importazioni recenti:** *Vedi*, *Modifica* in blocco e *Annulla* (che elimina anche le contropartite create).

### Doppioni tra fonti diverse
Lo stesso pagamento può comparire due volte: un acquisto PayPal e il suo addebito sul conto, una spesa con carta e l'addebito mensile, un movimento digitato a mano e poi importato. CasaDash confronta ogni movimento nuovo con quelli già registrati, **da qualsiasi fonte** (altre importazioni, collegamento bancario, inserimento manuale), a parità di tipo e importo:
- **Identico** (stessa data e descrizione, oppure stesso identificativo della banca): saltato.
- **Molto simile:** stesso riferimento di transazione (codici lunghi con cifre), oppure stesso esercente a uno o più giorni di distanza da un altro conto.
- **Possibile:** stesso importo e stessa data, o fino a 3 giorni di differenza se arriva da un altro conto o metodo di pagamento.

Non è mai bloccante, decidi tu:
- **Inserimento manuale:** compare un riquadro con i movimenti simili e tre scelte: *Tieni entrambi*, *Sostituisci* (aggiorna quello esistente) o *Non salvare*.
- **Importazione da file:** ogni riga segnalata ha il menu *Salta / Tieni entrambi / Sostituisci l'esistente*. Per default si saltano gli identici e i molto simili, si tengono i possibili.
- **Collegamento bancario:** la sincronizzazione è automatica e non può chiedere: i movimenti simili restano in attesa nella pagina **Possibili doppioni** (avviso nella dashboard) con le stesse tre scelte, anche per tutti insieme.

### Obiettivi di risparmio (`/goals`)
- Obiettivi con nome, importo da raggiungere, scadenza facoltativa, colore e icona.
- Versamenti e prelievi con data e nota.
- Avanzamento, importo mancante e **quota mensile necessaria** per arrivare alla scadenza.
- Gli obiettivi raggiunti o abbandonati si possono archiviare.

### Budget (`/settings/budgets`)
- Budget **mensile** per categoria e totale.
- Budget **annuale** totale.
- Budget **annuale per categoria**, con spesa dell'anno, percentuale usata e barra (verde, arancio da 80%, rosso oltre il 100%).
- **Riepilogo dell'anno:** budget annuale totale, **somma dei budget per categoria** (con avviso se supera il totale, o quanto resta non assegnato), speso nell'anno con proiezione a fine anno allo stesso ritmo, speso nell'anno precedente. Barre per speso/totale e per speso nelle categorie con budget/somma dei loro budget.
- **Suggerimenti dall'anno precedente:** per ogni categoria la spesa dell'anno prima arrotondata per eccesso ai 10 € (ai 100 € per il totale), con *Usa* per compilarla. Segnala anche i budget troppo bassi rispetto all'anno prima o troppo alti rispetto sia all'anno prima sia alla spesa di quest'anno. *Usa i suggerimenti* imposta in un colpo il budget suggerito per tutte le categorie che non ne hanno.
- Frecce per cambiare anno. I trasferimenti tra conti non contano.

### Categorie e conti (`/settings/categories`)
- Categorie di entrata e di uscita con **colore** e **icona** (Font Awesome).
- Creazione, modifica ed eliminazione. Per ogni categoria si vede quanti movimenti e regole la usano.
- **Rinominare** una categoria aggiorna movimenti, ricorrenti, regole, budget, scadenze e movimenti nel cestino che la usano, senza spostare nulla in altre categorie (solo dello stesso tipo: *Altro* esiste sia per le entrate sia per le uscite). Un nome già usato da un'altra categoria dello stesso tipo viene rifiutato con il motivo.
- **Eliminare** una categoria sposta i suoi movimenti e ricorrenti in *Altro*, toglie la categoria dalle regole che la assegnavano ed elimina i suoi budget.
- *Altro* è la categoria di riserva: se ne cambiano colore e icona, ma non si rinomina né si elimina.
- Categorie predefinite create **solo alla prima installazione** (poi si possono rinominare o eliminare senza che ricompaiano al riavvio; solo *Altro* viene sempre ricreata se manca):
  - **Uscite:** Cibo, Trasporti, Intrattenimento, Utenze, Shopping, Salute, Casa, Istruzione, Altro.
  - **Entrate:** Stipendio, Freelance, Investimenti, Vendite, Bonus, Rimborsi, Altro.
- Elenco dei **conti**, vedi [Conti e trasferimenti](#conti-e-trasferimenti).

### Movimenti ricorrenti (`/settings/recurring`)
- Abbonamenti, stipendi e spese fisse con frequenza **giornaliera, settimanale, mensile o annuale**.
- Attivazione e disattivazione senza eliminare la regola.
- **Esecuzione automatica:** ogni ora, in background, il server crea i movimenti scaduti con la data prevista, li etichetta con il tag `Ricorrente` e porta avanti la prossima scadenza.
- Se l'app è rimasta spenta, al riavvio vengono registrate tutte le scadenze saltate.
- Il giorno del mese scelto viene ricordato. Un ricorrente del 31 cade il 28/29 febbraio e torna al 31 a marzo.
- **Calendario dei prossimi 30 giorni** per tutta la famiglia, raggruppato per giorno, con l'impatto su ciascun conto.

### Famiglia / Utenti (`/settings/users`)
- Più utenti per nucleo familiare: tutti vedono e gestiscono gli stessi dati.
- **Ruoli:**
  - **Amministratore**: gestisce utenti, ruoli, backup e ripristino;
  - **Membro**: gestisce movimenti, budget, categorie, ricorrenti e obiettivi.
- Deve sempre restare almeno un amministratore.
- I dati di un utente eliminato passano a chi lo elimina.
- Un nuovo utente deve scegliere una password personale al primo accesso.

### Profilo e sicurezza
- **Profilo** (`/settings/profile`): modifica del nome visualizzato e della password. Il cambio password disconnette gli altri dispositivi.
- **Autenticazione a due fattori** (`/settings/mfa`): TOTP compatibile con Google Authenticator, Authy e simili, attivabile tramite QR code.
- Password salvate con **bcrypt**; sono accettati anche gli hash `$2y$` della vecchia versione PHP.
- Sessioni lato server con token casuale e blocco temporaneo dopo 5 tentativi di accesso falliti.

### Backup (`/settings/backup`, solo amministratori)
- **Download** di un archivio ZIP con il database SQLite e tutte le ricevute caricate.
- **Backup automatici** giornalieri o settimanali, con numero di copie da tenere. Si possono avviare a mano, scaricare ed eliminare.
- **Ripristino** da un archivio ZIP di CasaDash, con riavvio automatico dell'applicazione. L'archivio viene convalidato prima di sovrascrivere i dati.
- Gli archivi sono compatibili tra add-on, Docker e installazione diretta.

### Integrazione con Home Assistant
- **Sensori:**
  - nell'add-on vengono pubblicati ogni 10 minuti tramite l'API del Supervisor (`homeassistant_api: true`): spese e entrate del mese, previsione di fine mese, percentuale di budget usata, carta da saldare, ricorrenti dei prossimi 7 giorni, saldo di ogni conto e saldo totale;
  - per Docker e installazione diretta, l'endpoint **`/api/sensors`** restituisce gli stessi valori in JSON per l'integrazione `rest`. Serve un token creato in *Dati*, inviato nell'intestazione `Authorization: Bearer`; il database ne conserva solo l'hash.
- **Accesso unico via Ingress:** ogni utente può collegare il proprio utente Home Assistant da *Profilo* ed entrare dalla barra laterale senza password.
  - Le intestazioni `X-Remote-User-*` sono considerate attendibili solo nell'add-on, sul percorso Ingress e per richieste che arrivano dal proxy del Supervisor (`172.30.32.2`).

Esempio di sensore `rest`:

```yaml
rest:
  - resource: http://INDIRIZZO_CASADASH:8099/api/sensors
    headers:
      Authorization: "Bearer IL_TUO_TOKEN"
    scan_interval: 900
    sensor:
      - name: CasaDash spese del mese
        value_template: "{{ value_json.spese_mese }}"
        unit_of_measurement: EUR
        device_class: monetary
```

### Interfaccia
- **Menu superiore:** le pagine d'uso quotidiano (Dashboard, Report, Importa, Budget, Obiettivi, Scadenze, Patrimonio) sono sempre visibili; configurazione e amministrazione (Categorie e conti, Regole, Ricorrenti, Famiglia, MFA e, per gli amministratori, Dati, Banche, Registro) stanno nel menu *Impostazioni*. Sotto i 1500 px di larghezza le voci mostrano solo l'icona, sotto i 900 px vanno su una seconda riga.
- Tema **scuro e chiaro**, con la preferenza salvata nel browser.
- **PWA**: con `manifest.json` è installabile sulla schermata home dello smartphone.
- Interfaccia in italiano.
- Funziona sia all'indirizzo diretto sia dietro **Home Assistant Ingress**.

---

## Stack tecnologico

| Componente | Tecnologia |
|---|---|
| Framework | SvelteKit 2, Svelte 5 (runes) |
| Runtime | Node.js 24 (`@sveltejs/adapter-node`) |
| Database | SQLite tramite `better-sqlite3` |
| ORM / migrazioni | Drizzle ORM, drizzle-kit |
| Stile | Tailwind CSS 4 e CSS personalizzato |
| Grafici | Chart.js |
| Autenticazione | bcryptjs, otpauth (TOTP), qrcode |
| Backup | adm-zip |

---

## Struttura del repository

Il repository segue il formato dei **repository di add-on Home Assistant**: nella root ci sono i file del repository, l'applicazione sta nella cartella `casadash/`.

```
.
├── repository.yaml           # Manifest del repository add-on Home Assistant
├── docker-compose.yml        # Avvio standalone con Docker Compose
├── .github/workflows/
│   └── publish.yml           # Build e pubblicazione dell'immagine multi-arch su GHCR
└── casadash/                 # Add-on e applicazione
    ├── config.yaml           # Manifest dell'add-on (Ingress, porte, architetture)
    ├── DOCS.md               # Documentazione mostrata in Home Assistant
    ├── CHANGELOG.md
    ├── icon.png
    ├── Dockerfile            # Immagine multi-stage per add-on e Docker
    ├── run.sh                # Entrypoint del container
    ├── start.mjs             # Launcher comune: seed, avvio, riavvio dopo un ripristino
    ├── seed.js               # Schema e migrazioni, admin e categorie predefinite
    ├── .env.example          # Configurazione per l'installazione diretta
    ├── drizzle/              # Migrazioni e snapshot drizzle-kit
    ├── static/               # manifest PWA, icone
    └── src/
        ├── hooks.server.ts   # Sessione, controllo accessi, attività orarie (ricorrenti, backup)
        ├── lib/dates.ts      # Date locali e calcolo delle scadenze ricorrenti
        ├── lib/transfers.ts  # Tag "Trasferimento", conto di un movimento, trasferimenti tra conti (condiviso con il browser)
        ├── lib/budget.ts     # Suggerimenti e confronti dei budget annuali (puro, testato)
        ├── lib/import.ts     # Lettura dei CSV bancari: separatore, date, importi, colonne
        ├── lib/rules.ts      # Confronto delle regole automatiche (condiviso con il browser)
        ├── lib/server/
        │   ├── config.ts     # Percorsi dati (DATA_DIR) e opzioni cookie
        │   ├── auth.ts       # Sessioni, MFA, limitazione dei tentativi
        │   ├── ingress.ts    # Prefisso Home Assistant Ingress
        │   ├── receipts.ts   # Salvataggio e servizio delle ricevute
        │   ├── backup.ts     # Archivio ZIP, backup automatici e conservazione
        │   ├── settings.ts   # Impostazioni chiave/valore
        │   ├── transfers.ts  # Condizioni SQL per trasferimenti e tag
        │   ├── roles.ts      # Controllo del ruolo amministratore
        │   ├── stats.ts      # Totali del mese, previsione, saldi (dashboard e sensori)
        │   ├── wealth.ts     # Patrimonio nel tempo e scadenze in arrivo
        │   ├── sensors.ts    # Sensori Home Assistant e token di /api/sensors
        │   ├── rules.ts      # Caricamento delle regole attive
        │   └── db/           # Connessione SQLite, schema Drizzle
        └── routes/
            ├── +page.*       # Dashboard e azioni sui movimenti
            ├── login/        # Login e verifica MFA
            ├── reports/      # Report, confronto annuale, export CSV e PDF
            ├── goals/        # Obiettivi di risparmio
            ├── import/       # Importazione dell'export della banca (CSV, Excel)
            ├── settings/rules/ # Regole automatiche
            ├── api/sensors/  # Valori per i sensori Home Assistant
            ├── settings/     # budgets, categories, recurring, users, profile, mfa, backup
            ├── api/backup/   # GET: download del backup ZIP
            └── uploads/receipts/[file]/  # Servizio delle ricevute
```

---

## Installazione

Le tre modalità usano lo stesso launcher, `start.mjs`, che esegue in ordine:
1. le migrazioni del database con `seed.js`;
2. l'avvio del server;
3. il riavvio automatico dopo il ripristino di un backup.

### 1. Add-on Home Assistant

**Da repository (consigliato)**

1. In Home Assistant apri **Impostazioni → Componenti aggiuntivi → Store**.
2. Apri **⋮ → Repository**, aggiungi `https://github.com/ichigo86x/casadash` e conferma.
3. Apri **CasaDash** nello Store e premi **Installa**. Viene scaricata l'immagine già pronta.
4. Avvia l'add-on e attiva **Mostra nella barra laterale**. CasaDash si apre dal pannello tramite **Ingress**.

Per provare un branch non ancora unito a `main`, aggiungi il repository come `https://github.com/ichigo86x/casadash#nome-branch`.

**Come add-on locale (sviluppo)**

1. Copia la cartella `casadash/` in `/addons/casadash` sull'host, con l'add-on *Samba* o *SSH*.
2. Nello Store apri **⋮ → Controlla aggiornamenti**: CasaDash compare tra gli *Add-on locali*.
3. Installa e avvia come sopra.

**Accesso diretto (opzionale)**

La porta 8099 non è pubblicata di default. Per usare CasaDash fuori dal pannello, ad esempio come PWA sullo smartphone:
1. apri la scheda **Rete** dell'add-on;
2. imposta una porta host per `8099/tcp`, ad esempio `8081`;
3. apri `http://<ip-home-assistant>:8081`.

Database e ricevute stanno nella cartella `/data` dell'add-on, quindi sono inclusi nei backup di Home Assistant.

Architetture supportate: `amd64` e `aarch64` (Raspberry Pi 4/5 con sistema a 64 bit).

### 2. Docker / Docker Compose

```bash
git clone https://github.com/ichigo86x/casadash.git
cd casadash
docker compose up -d --build
```

L'app è disponibile su `http://localhost:8099`. I dati restano nel volume `casadash_data`, montato su `/data`.

Per cambiare porta o fuso orario modifica `docker-compose.yml`:

```yaml
    ports:
      - "8080:8099"        # host:container
    environment:
      - TZ=Europe/Rome
```

Senza Compose:

```bash
docker build -t casadash ./casadash
docker run -d --name casadash --restart unless-stopped \
  -p 8099:8099 -v casadash_data:/data -e TZ=Europe/Rome casadash
```

In alternativa alla build locale puoi usare l'immagine pubblicata: `image: ghcr.io/ichigo86x/casadash:latest` al posto di `build:`.

### 3. Esecuzione diretta con Node.js

Requisiti: **Node.js 22.12 o superiore** (consigliato 24). Se per la tua piattaforma non esiste un binario precompilato di `better-sqlite3`, servono anche gli strumenti di compilazione: `python3`, `make` e `g++` su Linux, i *Build Tools* di Visual Studio su Windows.

```bash
git clone https://github.com/ichigo86x/casadash.git
cd casadash/casadash
npm ci
npm run build
cp .env.example .env      # Windows: copy .env.example .env
npm start
```

L'app è disponibile su `http://localhost:8099`. Database e ricevute vengono salvati in `./data`, o nella cartella indicata da `DATA_DIR` in `.env`.

Per tenerla attiva all'avvio della macchina usa un gestore di servizi che esegua `npm start` nella cartella `casadash/`. Su Linux puoi usare systemd:

```ini
# /etc/systemd/system/casadash.service
[Unit]
Description=CasaDash
After=network.target

[Service]
WorkingDirectory=/opt/casadash/casadash
ExecStart=/usr/bin/node start.mjs
Restart=on-failure
User=casadash

[Install]
WantedBy=multi-user.target
```

Su Windows puoi usare NSSM o pm2.

---

## Configurazione

Variabili d'ambiente, oppure file `.env` nell'installazione diretta:

| Variabile | Default | Descrizione |
|---|---|---|
| `DATA_DIR` | `./data` (`/data` nel container) | Cartella del database (`cdash.db`) e delle ricevute (`uploads/`). |
| `DATABASE_URL` | `$DATA_DIR/cdash.db` | Percorso esplicito del database. Lo usa anche drizzle-kit. |
| `UPLOADS_DIR` | `$DATA_DIR/uploads` | Cartella delle ricevute. |
| `BACKUP_DIR` | `$DATA_DIR/backups` (`/share/casadash/backups` nell'add-on) | Cartella dei backup automatici. |
| `PORT` | `8099` | Porta HTTP. Nell'add-on è fissa, perché Ingress usa la 8099. |
| `HOST` | `0.0.0.0` | Interfaccia di ascolto. |
| `COOKIE_SECURE` | `auto` | Flag `Secure` del cookie di sessione. `auto` lo attiva solo per richieste HTTPS, anche dietro un proxy che invia `X-Forwarded-Proto`. Valori ammessi: `true`, `false`. |
| `BODY_SIZE_LIMIT` | `100M` | Dimensione massima di upload per ricevute e backup. |
| `TZ` | fuso del sistema | Fuso orario, ad esempio `Europe/Rome`. |
| `TRUSTED_ORIGINS` | vuoto | Indirizzi pubblici (separati da virgola) da cui sono ammessi i form, se un proxy cambia l'host. Es. `https://casa.example.com`. |
| `ADDRESS_HEADER`, `XFF_DEPTH` | vuoto | Dietro un reverse proxy: intestazione con l'indirizzo reale del client (`X-Forwarded-For`) e numero di proxy fidati. Servono perché il blocco dei tentativi di accesso sia per client e non per proxy. |
| `FRAME_ANCESTORS` | `'self'` | Chi può incorniciare CasaDash (CSP `frame-ancestors`). |
| `CASADASH_SECRET_KEY` | generata in `DATA_DIR/secret.key` | Chiave che cifra i segreti MFA e le chiavi bancarie. Se la imposti, non finisce nei backup. |

L'add-on Home Assistant non ha opzioni da configurare.

---

## Primo accesso

Al primo avvio, se il database non ha utenti, viene creato l'account:

- **utente:** `admin`
- **password:** `admin`

Al primo accesso CasaDash chiede subito una nuova password. Lo stesso succede alle installazioni esistenti che usano ancora `admin`/`admin`.

Dopo il primo accesso:
- attiva la verifica in due passaggi da **MFA**;
- aggiungi gli altri membri da **Famiglia**. Anche loro dovranno scegliere una password personale al primo accesso.

---

## Dati, backup e ripristino

| Dato | Add-on / Docker | Installazione diretta |
|---|---|---|
| Database | `/data/cdash.db` | `$DATA_DIR/cdash.db` (default `./data/cdash.db`) |
| Ricevute | `/data/uploads/receipts/` | `$DATA_DIR/uploads/receipts/` |
| Backup automatici | `/share/casadash/backups/` (add-on), `/data/backups/` (Docker) | `$DATA_DIR/backups/` |

- **Backup dall'app:** *Backup → Scarica* produce `CasaDash_Backup_AAAA-MM-GG.zip`. Il database viene copiato con l'API di backup online di SQLite, quindi la copia è coerente anche mentre l'app è in uso.
- **Ripristino dall'app:** carica lo ZIP.
  - L'archivio viene prima convalidato: deve contenere un database SQLite e nessun percorso fuori dalla cartella uploads.
  - Poi database e ricevute vengono sostituiti e l'app si riavvia da sola.
- **Backup di sistema:** copia la cartella dei dati. Nell'add-on è già inclusa nei backup di Home Assistant.

Gli archivi sono compatibili con la versione 1.0.0 e tra le tre modalità di installazione.

Lo schema viene creato e aggiornato a ogni avvio da `seed.js`, che aggiunge tabelle e colonne mancanti. I database delle versioni precedenti vengono quindi migrati automaticamente.

---

## Modello dati

| Tabella | Contenuto |
|---|---|
| `users` | username, hash della password, segreto TOTP opzionale, nome visualizzato, ruolo (`admin`/`member`), obbligo di cambio password, utente Home Assistant collegato |
| `sessions` | sessioni attive e verifiche MFA in corso (solo l'hash SHA-256 del token), con scadenza |
| `transactions` | tipo (`income`/`expense`), descrizione, importo, data, categoria, metodo di pagamento, tag (JSON), ricevuta, stato del saldo della carta di credito, lotto di importazione, collegamento tra i due movimenti di un trasferimento (`transfer_pair`), autore |
| `recurring_transactions` | regole ricorrenti: frequenza, prossima scadenza, giorno del mese di riferimento, attiva/disattiva |
| `budgets` | tipo di periodo (`monthly`, `annual`, `annual-category`), anno, mese, categoria (`Totale` = complessivo), importo |
| `categories` | nome, tipo, colore, icona |
| `rules` | regole automatiche: testo da cercare, tipo, categoria, tag aggiuntivi, trasferimento, priorità, attiva |
| `goals` / `goal_contributions` | obiettivi di risparmio e relativi versamenti (positivi) e prelievi (negativi) |
| `settings` | impostazioni chiave/valore in JSON: conti (`account_tags`), pianificazione dei backup, mappature e storico delle importazioni, hash del token dei sensori |

---

## Sviluppo

```bash
cd casadash
npm ci
cp .env.example .env
npm run dev          # esegue seed.js e avvia Vite su http://localhost:8081
```

| Script | Descrizione |
|---|---|
| `npm run dev` | Migrazioni e server di sviluppo Vite (porta 8081) |
| `npm run build` | Build di produzione in `build/` |
| `npm start` | Avvio di produzione tramite `start.mjs` |
| `npm run seed` | Solo migrazioni e dati iniziali |
| `npm run check` | Type-check con svelte-check |
| `npm test` | Test unitari (Vitest): validazioni, CSRF, importazione, trasferimenti, budget, rilevamento abbonamenti, anomalie, OCR, Open Banking |
| `npm run lint` / `npm run format` | Prettier |
| `npm run db:generate` / `db:migrate` / `db:push` / `db:studio` | drizzle-kit |

**Link interni e Ingress.** L'app gira sia su `/` sia sotto il prefisso di Ingress (`/api/hassio_ingress/<token>/`). Per questo:
- i link interni usano `base` da `$app/paths`, ad esempio `href="{base}/reports"`, mai percorsi assoluti come `/reports`;
- i redirect lato server usano `appUrl(locals, '/percorso')`;
- la configurazione `paths.relative: true` in `svelte.config.js` rende relativi i percorsi degli asset.

---

## Rilasci

1. Aggiorna `version` in `casadash/config.yaml` e `casadash/CHANGELOG.md`.
2. Crea e invia il tag corrispondente:
   ```bash
   git tag v1.1.0
   git push origin v1.1.0
   ```
3. La GitHub Action `publish.yml` pubblica `ghcr.io/ichigo86x/casadash` per `amd64` e `arm64`.
4. La prima volta, rendi pubblico il pacchetto dalla pagina *Packages* di GitHub.

L'add-on usa questa immagine (`image:` in `casadash/config.yaml`). Ogni aumento di `version` richiede quindi il push del tag `v<versione>`: altrimenti Home Assistant mostra l'aggiornamento ma non riesce a scaricarlo.

---

## Sicurezza

- Tutte le pagine, le API e le ricevute richiedono l'accesso.
- **Sessioni** lato server: il cookie contiene un token casuale e il database ne conserva solo l'hash. In *Profilo* si vedono i dispositivi collegati e si possono disconnettere.
- **Password:** minimo 10 caratteri, password comuni rifiutate, bcrypt costo 12. La password predefinita va cambiata al primo accesso. L'amministratore può reimpostare quella di un utente (password temporanea da cambiare al primo accesso).
- **MFA (TOTP):** il segreto è cifrato nel database (AES-256-GCM), ogni codice vale una volta sola, ci sono 10 codici di recupero e per disattivarla servono password e un codice. L'amministratore può disattivarla a un utente che ha perso telefono e codici.
- **Blocco dei tentativi:** 5 errori per client e account, 20 sul solo account, 40 sul solo client (15 minuti), salvati nel database e quindi validi anche dopo un riavvio. Dietro un reverse proxy imposta `ADDRESS_HEADER`.
- **CSRF:** i POST da altri siti, o da altre applicazioni sullo stesso host, sono rifiutati (`Sec-Fetch-Site` e `Origin`). Se un proxy cambia l'indirizzo, indica quello pubblico in `TRUSTED_ORIGINS`.
- **Intestazioni:** Content-Security-Policy (script solo dall'app), `frame-ancestors`, `Referrer-Policy`, `Permissions-Policy`, HSTS su HTTPS.
- Il cookie è `HttpOnly` e `SameSite=Lax`. Il flag `Secure` dipende da `COOKIE_SECURE`: in `auto` si attiva solo se il proxy invia `X-Forwarded-Proto: https` (o `ORIGIN` è https).
- **Dati in ingresso:** tipo, data reale, importo finito e positivo, categoria, tag e lunghezze sono verificati sul server.
- **Allegati:** il formato si riconosce dal contenuto (immagini e PDF), massimo 15 MB; i file non più collegati a un movimento vengono rimossi dopo 24 ore (e dopo 30 giorni se erano in un movimento eliminato).
- **Ripristino:** l'archivio deve contenere un database integro con almeno un amministratore; ci sono limiti sulle dimensioni; prima di sostituire i dati se ne crea un backup (`CasaDash_Backup_…` nella cartella dei backup).
- **Registro attività** per gli amministratori: accessi, cambi di password e MFA, gestione utenti, eliminazioni, ripristini, collegamenti bancari.
- Nel container, il processo gira come utente non privilegiato; `HEALTHCHECK` incluso.
- Il repository ha CI (type-check, test, build, `npm audit`) e Dependabot per npm, immagine Docker e GitHub Actions.

CasaDash resta pensata per una **rete domestica**. Per l'accesso da Internet usa Ingress di Home Assistant, una VPN (WireGuard, Tailscale) o un reverse proxy HTTPS con `COOKIE_SECURE=true`. Non pubblicare direttamente la porta 8099.
