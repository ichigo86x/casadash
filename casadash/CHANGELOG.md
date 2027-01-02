# Changelog

## 1.9.1

- **Correzione avvio:** la 1.9.0 poteva non partire ("FOREIGN KEY constraint failed" in `seed.js`) se l'utente con id 1 era stato eliminato, quando creava la categoria *Altro* delle entrate che mancava. Ora la categoria viene attribuita a un amministratore esistente.

## 1.9.0

- **Categorie modificabili davvero:** le categorie predefinite non vengono più ricreate a ogni avvio (una "Cibo" rinominata non ricompare). Rinominare aggiorna anche ricorrenti, regole, budget, scadenze e movimenti nel cestino, non solo i movimenti, e solo del tipo giusto: nulla viene spostato in altre categorie. Gli errori (nome già usato, categoria di riserva) compaiono nel popup, che resta aperto. Eliminare sposta davvero i movimenti in *Altro*. Per ogni categoria si vede quanti movimenti e regole la usano. Creata anche *Altro* delle entrate, che mancava.
- **Budget annuale, riepilogo:** somma dei budget per categoria confrontata con il budget totale, spesa dell'anno con proiezione a fine anno, barre di avanzamento per categoria e per il totale.
- **Suggerimenti dall'anno precedente** per ogni categoria e per il totale, con *Usa* e *Usa i suggerimenti* per le categorie senza budget.
- **Menu superiore:** non esce più dallo schermo. Le pagine di configurazione sono nel menu *Impostazioni*; su schermi medi solo icone, sui tablet in verticale una seconda riga.
- Dashboard su smartphone: il selettore Uscita/Entrata/Trasferimento non allarga più la pagina.

## 1.8.0

- **Trasferimenti tra conti in un passo:** nella dashboard il nuovo tipo *Trasferimento* (anche dal pulsante rapido) chiede *da* quale conto *a* quale e crea da solo l'uscita e l'entrata. I due movimenti sono collegati: modificandone uno si aggiorna l'altro, eliminandone uno si eliminano entrambi.
- **Importazione, conto e tag per riga:** nell'anteprima ogni movimento ha il suo conto, il suo metodo di pagamento (conto, carta di credito, contanti) e i suoi tag, modificabili. Una barra applica conto, pagamento, tag o trasferimento a tutte le righe selezionate.
- **Tag più leggibili nell'importazione:** colori diversi per conto, carta, contanti, trasferimento, tag da regola e tag liberi, con legenda e riepilogo per conto prima di importare.
- **Giroconti importati:** per una riga segnata come trasferimento si sceglie l'altro conto e viene creato anche il movimento opposto (se non c'è già).

## 1.7.0

- **Importazione manuale dalla banca:** in *Importa* si sceglie il conto collegato e il periodo, si legge e si controlla l'anteprima (con i possibili doppioni) prima di importare. È ora il modo predefinito di lavorare con la banca.
- **Lettura automatica facoltativa**, per ogni conto, accesa o spenta senza scollegarlo. Per i conti già collegati parte **spenta**.
- **Pulizia dei movimenti con tag Banca:** tutti, di un conto o di un periodo, recuperabili per 30 giorni.
- **Date dei movimenti bancari:** se la descrizione riporta la data dell'operazione ("POS 13/11/2026") il movimento prende quella; data di registrazione e data valuta sono conservate. Ricerca per periodo e controllo dei doppioni le considerano tutte.
- **Ricerca nella dashboard:** nuovo filtro *Tag*; il testo cerca anche nei tag.

## 1.6.4

- **Collegamento bancario:** se la banca (ad esempio Poste) rifiuta il periodo richiesto ("Wrong transactions period requested"), CasaDash riprova da solo con finestre più brevi (80, 60, 30, 14, 7 giorni). Il messaggio d'errore della banca ora è mostrato più a lungo.

## 1.6.3

- **Doppioni tra fonti diverse:** ogni movimento nuovo, inserito a mano, importato da file o arrivato dalla banca, viene confrontato con tutti quelli già registrati, anche con data diversa di qualche giorno, descrizione diversa o provenienza da un altro conto (PayPal, BancoPosta, carta di credito). Stesso riferimento di transazione, stesso esercente o stesso importo vicino nel tempo vengono segnalati.
- Mai bloccante: *Tieni entrambi*, *Sostituisci l'esistente* o *Salta*. Nell'inserimento manuale compare un riquadro; nell'importazione un menu per riga; per il collegamento bancario la nuova pagina **Possibili doppioni**, con avviso nella dashboard.

## 1.6.2

- **Collegamento bancario con Enable Banking**, gratuito per uso personale (anche per Poste, BNL e altre banche italiane: la disponibilità si verifica cercando la banca nella pagina *Banche*). Accanto a GoCardless, che resta per chi ha già le chiavi.
- Nella pagina *Banche* si sceglie il servizio; con Enable Banking, dopo il consenso, si incolla l'indirizzo della pagina d'arrivo per completare il collegamento.

## 1.6.1

- **Modifica delle importazioni:** in *Importa → Importazioni recenti* il pulsante *Modifica* cambia in blocco tutti i movimenti di un'importazione (aggiungere o togliere un tag, assegnare il conto, cambiare categoria o metodo di pagamento). *Vedi* apre la lista con i soli movimenti di quell'importazione.
- **Dashboard più ordinata**, anche su tablet e smartphone: *Saldi per conto* e *Finanze attuali* subito dopo la carta di credito; delle finanze si vedono solo *disponibile* e *stima a fine mese*, con il dettaglio apribile; *Consigli e anomalie* in un pulsante che apre un popup; le quattro carte in alto stanno su una riga.
- **Popup di modifica:** se è più alto dello schermo scorre il popup, non la pagina sotto.
- **Cambio dei filtri** della lista: non si perde più il periodo scelto.
- Calcolo dei consigli più leggero (medie per categoria fatte dal database).

## 1.6.0

### Nuove funzionalità
- **Finanze attuali** nella dashboard: liquidità sui conti, carta di credito da saldare, **disponibile oggi**, quota accantonata negli obiettivi, stima a fine mese con i ricorrenti ancora in arrivo, e patrimonio netto se hai registrato beni e debiti. Nuovo sensore `sensor.casadash_disponibile`.
- **Patrimonio netto** (menu *Patrimonio*): beni, investimenti, mutui e prestiti accanto ai conti, con storico e grafico degli ultimi 24 mesi.
- **Scadenze** (menu *Scadenze*): bollo, assicurazioni, tasse con importo, ripetizione e promemoria. Compaiono nella dashboard quando manca poco; "Pagata" può registrare la spesa e spostare la scadenza al ciclo successivo. Sensore `sensor.casadash_scadenze_imminenti`.
- **Abbonamenti rilevati** (pagina *Ricorrenti*): dallo storico propone le spese che si ripetono con stessa cadenza e importo, con un clic per automatizzarle.
- **Consigli e anomalie** nella dashboard: tasso di risparmio, categorie sopra la media, spese singole insolite. Sensore `sensor.casadash_tasso_risparmio`.
- **Valuta estera** nel form dei movimenti: importo in valuta, cambio (con pulsante per il cambio BCE del giorno) e conversione in euro; l'originale resta visibile in modifica.
- **Lettura degli scontrini** (OCR) nel browser: totale, data ed esercente precompilano il form. Il motore gira localmente, nessuna foto esce dal dispositivo.
- **Collegamento bancario** (menu *Banche*, solo amministratori): sincronizzazione dei movimenti via Open Banking (GoCardless Bank Account Data), con regole automatiche e senza doppioni.
- **Annulla eliminazione**: i movimenti eliminati si possono ripristinare per 30 giorni.
- **Riepilogo per periodo**: le tre carte in alto seguono *Questo mese*, *Quest'anno* o *Tutto*.

### Sicurezza
- **CSRF:** controllo di `Sec-Fetch-Site` e `Origin`; protegge anche da altre applicazioni sullo stesso host. Con un proxy che cambia l'indirizzo si imposta `TRUSTED_ORIGINS`.
- **Intestazioni di sicurezza:** Content-Security-Policy, `frame-ancestors`, `Referrer-Policy`, `Permissions-Policy`, HSTS su HTTPS.
- **MFA:** segreti cifrati (AES-256-GCM), codici di recupero, codice non riutilizzabile, disattivazione solo con password e codice. L'amministratore può disattivare la MFA di un utente.
- **Password:** minimo 10 caratteri, elenco di password comuni rifiutate, hash bcrypt costo 12 asincrono. L'amministratore può **reimpostare** la password di un utente (password temporanea mostrata una volta).
- **Sessioni:** elenco dei dispositivi collegati in *Profilo* con disconnessione singola o di tutti gli altri.
- **Blocco dei tentativi** salvato nel database (resiste ai riavvii), per client e account, per solo account e per solo client. Tempo di risposta identico per utenti inesistenti.
- **Registro attività** (menu *Registro*, solo amministratori): accessi, cambi password e MFA, utenti, eliminazioni, ripristini.
- **Validazione dei dati** lato server: tipo, data, importo (niente `Infinity`), categoria, tag, lunghezza.
- **Ricevute:** il formato è riconosciuto dal contenuto, limite di 15 MB, i file orfani vengono rimossi.
- **Ripristino backup:** controllo di integrità e della struttura del database, limiti anti zip-bomb, backup automatico dei dati attuali prima di sostituirli.
- **Docker:** il processo gira come utente non privilegiato, con `HEALTHCHECK`.
- **Cookie `Secure`:** in modalità `auto` ora dipende da `X-Forwarded-Proto` o da `ORIGIN`. Prima adapter-node dichiarava sempre HTTPS, quindi il cookie era sempre `Secure` anche su HTTP in rete locale.
- CI (type-check, test, build, `npm audit`) e Dependabot.

### Migliorie
- Somme arrotondate ai centesimi nelle query, niente residui da virgola mobile.
- I saldi dei conti non contano i movimenti con data futura.

## 1.5.1
- **Carta di credito:** nel riquadro della dashboard c'è il pulsante *Vedi le spese da saldare*. Mostra l'elenco delle spese non ancora addebitate, dalla più vecchia, e permette di selezionarle e segnarle come saldate. Resta disponibile anche il saldo in blocco per date.
- **Stile uniforme dei form:** tutti i campi hanno lo stesso aspetto del form *Nuova transazione*, compresi quelli di Importa, Regole e Obiettivi, i caricamenti di file, i colori e le caselle di spunta. I pulsanti delle impostazioni sono blu (azione), grigi (secondaria) o rossi (distruttiva). Il rosso e il verde restano per uscite ed entrate.

## 1.5.0

### Novità
- **Regole automatiche** (menu *Regole*): "se la descrizione contiene … allora categoria, tag, trasferimento".
  - Si applicano mentre scrivi un nuovo movimento e nelle importazioni, dove hanno la precedenza sullo storico.
  - Si possono applicare ai movimenti esistenti, solo a quelli in *Altro* oppure a tutti.
- **Modifiche in blocco** nella lista della dashboard: seleziona più movimenti per cambiare categoria, aggiungere o togliere un tag, oppure eliminarli.
- **Importazione:**
  - file **Excel** (`.xlsx`, `.xls`) e LibreOffice (`.ods`);
  - elenco delle importazioni recenti, con **Annulla** per eliminare tutti i movimenti di un'importazione.
- **Patrimonio nel tempo** nei Report: saldo di ogni conto e totale a fine mese, ultimi 24 mesi, con la variazione sui 12 mesi.
- **Calendario delle scadenze:** ricorrenti dei prossimi 30 giorni nella dashboard e nella pagina *Ricorrenti*, con l'impatto per conto.
- **Sensori per Home Assistant:**
  - nell'add-on vengono creati in automatico come `sensor.casadash_*`: spese e entrate del mese, previsione, budget usato, carta da saldare, ricorrenti dei prossimi 7 giorni, saldi dei conti;
  - per Docker e installazione diretta c'è l'endpoint `/api/sensors` con token.
- **Accesso unico da Home Assistant:** nell'add-on colleghi il tuo utente HA da *Profilo* e dalla barra laterale entri senza password.

### Sicurezza e manutenzione
- `adm-zip` aggiornato alla 0.6.1 (vulnerabilità con archivi ZIP malevoli) e `@sveltejs/adapter-node` alla 5.5.7.

## 1.4.2
- Importazione: le descrizioni lunghe vanno a capo con testo più piccolo, così la colonna Categoria resta visibile.

## 1.4.1
- Importazione: nella lista da controllare si modifica la descrizione con un clic, prima di importare.
- Importazione: per i doppioni basta passare il mouse sull'etichetta per vedere il movimento già registrato con stessa data e importo (descrizione, importo, categoria, metodo, tag). Un clic apre il dettaglio sotto la riga, comodo anche da telefono.

## 1.4.0

### Novità
- **Importazione dal conto corrente** (menu *Importa*): carica l'export CSV dei movimenti della banca e importa le uscite, e se vuoi anche le entrate.
  - Riconosce da solo separatore, riga di intestazione (anche dopo righe di preambolo), date `gg/mm/aaaa` e importi in formato italiano o inglese.
  - Gestisce un'unica colonna con segno oppure colonne separate per addebiti e accrediti. Le righe di saldo vengono scartate.
  - Prima di importare mostra l'anteprima:
    - categoria suggerita dai movimenti già registrati con la stessa descrizione;
    - doppioni già presenti esclusi, possibili doppioni segnalati;
    - giroconti da marcare come trasferimenti.
  - I movimenti importati ricevono il tag del conto scelto e il tag `Importato`.
  - La mappatura delle colonne viene ricordata per i file successivi con la stessa intestazione.

## 1.3.0

### Novità
- **Trasferimenti tra conti:** i movimenti con il tag `Trasferimento` non contano come entrate o uscite in totali, grafici, budget, previsioni e report. Restano visibili con un badge dedicato e sono riassunti a parte nei report.
- **Conti:** in *Categorie → Conti* indichi i tag che rappresentano i conti (es. `BNL, Poste, Libretto`). La dashboard mostra il saldo di ciascun conto, e i conti compaiono come tag rapidi e come filtro.
- **Obiettivi di risparmio:** nuova pagina *Obiettivi* con importo da raggiungere, scadenza facoltativa, versamenti e prelievi, e quota mensile necessaria.
- **Previsione di fine mese** in dashboard: spese finora, stesso ritmo per i giorni rimanenti e ricorrenti ancora da addebitare, confrontati con il budget mensile. In dashboard compaiono anche gli avvisi sulle categorie oltre l'80% del budget.
- **Report:**
  - confronto con lo stesso periodo dell'anno precedente, sui totali e per categoria;
  - esportazione PDF;
  - tag e trasferimenti inclusi nel CSV.
- **Backup automatici** giornalieri o settimanali, con numero di copie da tenere, esecuzione manuale, download ed eliminazione. Nell'add-on finiscono in `/share/casadash/backups`.
- **Ruoli:** *Amministratore* e *Membro*. Solo gli amministratori gestiscono utenti, backup e ripristino. Dopo l'aggiornamento il primo account creato diventa amministratore e gli altri diventano membri.
- **Ricerca in dashboard:** nuovi filtri per metodo di pagamento, conto e trasferimenti.

### Miglioramenti
- **Dashboard più veloce:** totali e grafici calcolati dal database, e la lista è paginata dal server invece di caricare tutti i movimenti. I filtri della lista restano nell'indirizzo della pagina.
- **Ricorrenti del 31:** tornano al 31 dopo i mesi più corti (31/1 → 28/2 → 31/3). Per i ricorrenti già esistenti il giorno di riferimento è quello della prossima scadenza attuale; modificali per reimpostarlo.
- Ricorrenti, pulizia delle sessioni e backup girano ogni ora in background, anche senza nessuno che apre l'app.
- Report: una categoria presente sia tra le entrate sia tra le uscite (es. *Altro*) non viene più sommata in un'unica voce.

## 1.2.1
- L'add-on scarica l'immagine già pronta da GitHub Container Registry invece di compilarla su Home Assistant. Installazioni e aggiornamenti richiedono pochi secondi.

## 1.2.0

### Correzioni
- Movimenti ricorrenti a fine mese: il 31 gennaio + 1 mese ora dà il 28/29 febbraio. Prima diventava il 3 marzo.
- Movimenti ricorrenti saltati, ad esempio con l'app spenta per settimane: ora vengono registrati tutti, uno per ogni scadenza. Prima ne veniva creato uno all'ora.
- Una frequenza non valida non genera più lo stesso movimento ogni ora.
- Date calcolate nel fuso orario locale invece che in UTC:
  - data predefinita di un nuovo movimento;
  - grafico degli ultimi 30 giorni;
  - intervallo predefinito dei report, che prima partiva dall'ultimo giorno del mese precedente;
  - nomi dei file di backup e CSV.

### Manutenzione
- Rimossi file non usati (`src/lib/categories.ts`, `src/lib/server/db/seed.ts`). Le categorie predefinite sono definite solo in `seed.js`.
- Nessun errore di type-check (`npm run check`).

## 1.1.0

### Sicurezza
- Sessioni lato server con token casuale (cookie `casadash_session`) al posto del cookie con l'ID utente in chiaro. Dopo l'aggiornamento tutti devono rifare l'accesso.
- Tutte le pagine e le API richiedono l'accesso, comprese le ricevute e il backup.
- La verifica MFA è legata a un token temporaneo di 5 minuti e non più a un ID inviato dal browser.
- Blocco di 15 minuti dopo 5 tentativi di accesso falliti.
- Cambio password obbligatorio per l'account predefinito `admin`/`admin` e per gli utenti creati da un altro membro.
- Al cambio password vengono disconnessi gli altri dispositivi.
- La pagina Famiglia non invia più al browser i segreti TOTP.
- Il ripristino dei backup verifica che l'archivio contenga un database SQLite e rifiuta i percorsi che escono dalla cartella uploads.
- Gli allegati accettano solo immagini e PDF.
- Il flag `Secure` del cookie dipende dal protocollo (`COOKIE_SECURE=auto`): il login funziona anche in HTTP sulla rete locale.

### Home Assistant
- Supporto Ingress: CasaDash si apre dal pannello laterale.
- Porta diretta disattivata di default; si abilita dalla scheda *Rete*.
- Watchdog sulla porta 8099.
- Architetture supportate: `amd64`, `aarch64`.
- Repository add-on installabile da URL.

### Installazione
- Un solo launcher (`start.mjs`, `npm start`) per add-on, Docker e installazione diretta.
- Riavvio automatico dopo il ripristino di un backup, anche fuori da Docker.
- Variabile `DATA_DIR` per database e ricevute.
- Upload fino a 100 MB (`BODY_SIZE_LIMIT`), prima limitati a 512 KB.
- Immagine Docker multi-stage più leggera, pubblicabile su GHCR.
- Backup del database con l'API di backup online di SQLite.
- Icone PWA corrette (192 e 512 px).

## 1.0.0
- Prima versione SvelteKit, porting dalla versione PHP.
