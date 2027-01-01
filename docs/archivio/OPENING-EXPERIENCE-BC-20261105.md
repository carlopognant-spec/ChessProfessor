# Correzioni UX fase A e completamento B–C

Worktree: `C:\Users\carlo\Documents\ChessProfessor\worktrees\grande-candidate-20261030`; branch `work/grande-candidate-20261030`; HEAD `111fb27b1d8157934a22ac6c2897516bbeab5314`. Ripresa del lavoro locale A, senza ricominciare da zero. Riferimento precedente: [fase A](OPENING-EXPERIENCE-A-20261105.md), conservato come rapporto storico.

**Completate le correzioni richieste di A e l'implementazione B–C, con i limiti di verifica espliciti sotto. D ed E non avviate.** Nessun commit, push, merge o deploy. Indice Git vuoto.

## Correzioni della fase A

- Sinistra/destra e Home/End navigano lo storico nella biblioteca e nell'editor personale, mantenendolo separato dal tentativo. Non sono intercettati input, textarea, select, contenuti editabili, dialoghi aperti o controlli con proprie frecce; neppure tasti con modificatori o trascinamenti. La schermata Analisi conserva le sue scorciatoie.
- Toolbar con quattro pulsanti da 44×44 px e contatore di larghezza fissa. Conservato lo spazio del pannello didattico durante l'ispezione e riservata un'altezza costante agli stati della valutazione: non spostano più i controlli. Nessuno spostamento della barra di progresso, che resta sotto la scacchiera.
- Annotazioni condivise tra Analisi, corsi, catalogo e repertori: stesso azzurro `#529cdb`, contorno interno di 2 px senza riempimento, trascinamento destro ripetuto per rimuovere una freccia. Clic sinistro cancella i segni e continua normalmente selezione/mossa, anche touch. Modulo algebrico disponibile senza mouse. Cambio posizione/modalità/sezione pulisce le annotazioni. Lo stile del contorno viene sovrapposto senza cancellare i colori didattici o di classificazione; nessuna modifica ai colori delle frecce del motore.

## B — feedback delle mosse

Spunta verde e destinazione verde per le mosse accettate; stesso renderer e geometria di ancoraggio dei simboli di Analisi, compreso l'orientamento Nero. Le alternative personali riconosciute sono accettate senza X; le alternative pubblicate riconosciute mantengono la scelta esplicita del percorso e ricevono un riscontro positivo.

Una mossa legale non accettata mostra la posizione reale dopo il tentativo, X e casella rosse temporanee, testo «fuori percorso» e pulsante «Riprova la posizione». Anche un clic/tap sulla scacchiera ripristina subito la posizione dell'esercizio. Il tentativo non viene chiamato automaticamente errore scacchistico. Le illegali non creano badge o deviazioni/statistiche. Cambio posizione, ripresa o reset rimuovono i riscontri transitori.

### Evidenza tattica conservativa

`openingTactics.js` verifica pacchetti raw del motore Full già condiviso. Non cambia Grande V3, classificazione o soglie esistenti. Se il motore è pronto, una deviazione può richiedere al massimo due ricerche ordinarie, prima/dopo il tentativo, con cache e cancellazione: 200.000 nodi, MultiPV 5, nessun nuovo worker. La valutazione ordinaria della scacchiera non compete con questa verifica.

Il verificatore richiede FEN, storia completa, metadata/versione/budget compatibili, numero di nodi entro i limiti e MultiPV completo/coerente; rifiuta score bounded, ricerche ristrette e PV illegali. Mostra una freccia solo con perdita significativa rispetto alla posizione precedente e una conseguenza riprodotta legalmente: matto realmente raggiunto nella PV contro l'utente oppure cattura di un pezzo con guadagno netto nel seguito e risposta difensiva presente. Una PV tronca o ancora tatticamente sospesa non basta. Testo specifico e prudente: «Nella linea calcolata…», non certezza di forzatura universale.

La freccia parte dalla posizione dopo la mossa tentata. La risposta avversaria **non viene eseguita**. Senza certificato restano il contesto didattico e l'indicazione di mossa fuori percorso, senza spiegazioni tattiche inventate. Il filtro è intenzionalmente conservativo: può omettere tattiche vere.

Il browser ha verificato questo flusso con pacchetti controllati del motore e una PV di matto legalmente riprodotta (`Qh4#`), inclusa l'assenza di esecuzione fisica. Non è una nuova misura tattica Stockfish nativa: le ricerche reali del worker condiviso erano state verificate nella fase A e non sono state ripetute senza necessità in questa consegna.

## C — attesa e audio

La mossa dell'utente è visibile subito. La risposta preparata arriva dopo circa 800 ms, conservando l'animazione da 120 ms e l'evidenziazione delle case di partenza/arrivo. Durante l'attesa gli input di gioco e gli indizi sono bloccati; la navigazione dello storico rimane immediata.

`pendingReply` è un campo opzionale dello snapshot di sessione v1: conserva soltanto corso e semimossa della risposta ancora da giocare. Validazione stretta e compatibilità con gli snapshot precedenti. Non contiene un completamento anticipato. Un reload riprende la stessa identità di tentativo e riarma l'attesa; non rigioca il suono dell'utente. Navigazione/sezione inattiva sospendono il timer; ritorno al tentativo lo riavvia. Reset, cambio percorso e smontaggio lo annullano. «Riprendi allenamento» azzera l'ispezione precedente prima di riattivare la risposta: corretto e ricollaudato anche questo caso. Completamento/SRS sono registrati soltanto dopo l'effettiva ultima mossa.

### Nuovi asset e licenza

Sostituiti gli oscillatori con quattro registrazioni foley di impatti sul legno da **Kenney Impact Sounds 1.0**, [fonte ufficiale](https://kenney.nl/assets/impact-sounds), licenza **CC0 1.0**. Licenza originale in `public/audio/KENNEY-LICENSE.txt`; provenienza, nomi originali e SHA-256 in [PROVENANCE.md](../../public/audio/PROVENANCE.md). Quattro OGG, 25.891 byte totali, durata 0,266–0,333 s; gain 0,4, nessuna copia da siti scacchistici.

Instradamento esclusivo: scacco/matto → arrocco → cattura → movimento normale. Un evento esplicito per mossa effettiva, deduplicato per ID; niente audio per navigazione, import, reload, tentativi respinti o risposta cancellata. Una nuova voce ferma la precedente senza sovrapposizione, ma non viene scartata solo perché arriva entro 90 ms. Stesso controllo on/off e preferenza persistente, senza «Prova audio», in Analisi, corsi e editor personale.

Il primo collaudo reale ha scoperto che `publicDir:false` impediva il caricamento dai vecchi URL ipotizzati: corretto con import espliciti `?url`, senza alterare Vite o gli asset Stockfish. Build e browser ora caricano tutti e quattro i campioni. Il browser ha decodificato realmente gli OGG e riprodotto gli eventi dalle mosse UI; non sono stati sostituiti con suoni simulati nel test. Questo prova funzionamento e instradamento, **non** che il timbro soddisfi soggettivamente Carlo: abilitarlo con «Suoni: disattivati» e ascoltarlo direttamente nell'app. Non è stato modificato il suo profilo audio personale.

## Verifiche osservate

- **229 unitari passati, 17 file, 5,55 s**: regressioni A/3E/3F, barra/cache/sessione motore, repertori, PGN/RAV, SRS e tutti i 309 corsi/esercizi; 31 casi di evidenza tattica, 4 della risposta pendente e 6 dell'audio. Suite generale non eseguita.
- **10 nuovi browser passati insieme, 1,1 minuti**: Edge headless, profili isolati, desktop 1497×871 e mobile 390×844. Tastiera anche con input/textarea/dialogo; coordinate e dimensioni dei quattro pulsanti confrontate durante sequenze ripetute e hover (tolleranza <0,6 px), senza spostamento dello scroll; cancellazione/contorni, verde/rosso e alternative, ancoraggio Nero, misura dell'attesa (almeno 780 ms), reload/reset/ripresa, audio reale e freccia tattica senza mossa avversaria. Controllata anche la conservazione del colore verde sotto il contorno manuale.
- **16 regressioni browser 3E–3F passate**, esecuzione separata di 2,1 minuti: confronto, selezioni confermate, progressi, fonti eliminate, sessioni, SRS e salvataggi falliti. Non è un'unica esecuzione di 26 casi; la successiva correzione locale di composizione del contorno è coperta dai nuovi test e non cambia quei flussi.
- **Build finale passata, 6,62 s, 196 moduli**; emessi quattro OGG hashed, con gli stessi byte originali. Rimane il noto avviso dei chunk oltre 500 kB. `git diff --check` passato.
- Le prove iniziali con il selettore dello stile sulla casa anziché sul suo div interno e con gli URL audio errati erano fallite: non sono presentate come passaggi verdi. Il test finale include la reale decodifica, non soltanto mock di `fetch`.

Comandi principali:

```powershell
npx.cmd playwright test --config scripts/qa-opening-feedback.config.js --max-failures=1
npx.cmd playwright test --config .cache/qa-consolidation-3ef.config.mjs --max-failures=1
npx.cmd vitest run tests/evaluation-bar.test.js tests/practice-engine-session.test.js tests/selected-position-analysis.test.js tests/engine-assets.test.js tests/repertoire-comparison.test.js tests/repertoire-study.test.js tests/opening-recovery.test.js tests/personal-repertoires.test.js tests/personal-training-srs.test.js tests/opening-training-session.test.js tests/opening-srs.test.js tests/pgn-document.test.js tests/pgn-tree-editing.test.js tests/pgn-tree-navigation.test.js tests/opening-reply-session.test.js tests/opening-tactics.test.js tests/move-audio.test.js
npx.cmd vite build --config scripts/qa-no-env-build.config.js
```

Il config runtime ignorato delle regressioni seleziona solo `repertoire-comparison.spec.js` e `integrated-ux.spec.js`, usando la configurazione già disponibile; nessuna evidenza storica viene sovrascritta. Screenshot e risultati runtime restano in `.cache`.

## Preservazione, file e limiti residui

Prima dell'intervento B–C salvati e verificati SHA-256 di 21 file locali (fase A e P0) in `C:\Users\carlo\Documents\ChessProfessor-checkpoints\20261105-205932Z-opening-experience-pre-bc`, con diff e HEAD. È uno snapshot dei file locali; storia e riferimenti recuperabili restano nel precedente checkpoint completo `20261105-173601Z-consolidation-3e-3f`, mai modificato.

File integrati/corretti: `BoardAnnotations.jsx`, `useBoardNavigation.js`, `OpeningBoard.jsx`, `Board.jsx`, `OpeningLibrary.jsx`, `PersonalRepertoires.jsx`, `MoveClassificationBadge.jsx`, `MoveSound.jsx`, `App.jsx`, `opening-board.css`, `moveAudio.js`, campo opzionale in `openingTrainingSession.js`; aggiunti helper/test tattici, test della risposta pendente, browser/config B–C, asset e questo rapporto. Restano nel worktree anche tutti i file della precedente fase A; nessuno staging indiscriminato o commit.

Dieci P0 identici ai checksum del checkpoint consolidato: uno modificato e nove non tracciati già all'inizio, tutti esclusi dallo staging. Corsi, contenuti, identificatori, manifest, Grande V3/soglie, worker/configurazione Stockfish, parser/struttura PGN/RAV e scheduler non modificati. Nessuna nuova dipendenza o provider, nessun dato del browser personale letto. Nessuna fase D/E.

Restano i limiti locali già documentati (quota, nessuna conciliazione tra schede, chiusure forzate), il filtro tattico prudente e la necessaria valutazione umana del timbro. Non eseguiti audit screen reader completo, prove su dispositivi fisici o suite generale. Nessun problema confermato resta aperto nei flussi collaudati; non si certifica una confutazione per ogni mossa fuori repertorio.
