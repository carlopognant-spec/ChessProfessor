FASE 2A — integrità e persistenza PGN RAV, 4 novembre 2026.

**Stato: completa nel perimetro richiesto.** Nessuna fase 2B avviata.

Directory verificata: `C:\Users\carlo\AppData\Local\Temp\chessprofessor-grande-candidate-20261030`.
Branch `work/grande-candidate-20261030`, HEAD `808c0aa2a924af52322b1feb48788b0f8fa125e6`.
Letto `STABILITY-CHECKPOINT-20261104.md`; preservati la modifica locale a `p0-resource-lifecycle.spec.js`, i report, le evidenze e gli altri file non tracciati iniziali.
Lo snapshot esterno `C:\Users\carlo\Documents\ChessProfessor-checkpoints\20261104-141216Z-stability` non è stato modificato né sovrascritto. Nessun commit, push, merge o deploy.

Causa verificata
----------------

La modale utilizzava la logica condivisa di `GameContext.importPgn`; questa chiamava `Chess.loadPgn()` e conservava `next.pgn()`. Nel pacchetto installato **chess.js 1.4.0**, `loadPgn()` attraversa soltanto `node.variations[0]`, sebbene il parser Peggy incluso sappia leggere le RAV. `pgn()` ricostruiva quindi soltanto la mainline. Anche `gameArchive.describePgn()` ripeteva la conversione distruttiva prima del salvataggio e del calcolo dell'ID. Riapertura ed esportazione ricevevano un PGN già privo dei rami; PGN diversi soltanto nelle RAV diventavano lo stesso record.

Soluzione e percorso dei dati
----------------------------

`src/lib/pgnDocument.js` riusa direttamente il parser incluso `chess.js/src/pgn.js`: nessun nuovo parser PGN tramite regex, nessuna dipendenza aggiunta o installata.

Il documento versione 1 contiene:

- `headers`, `result`, `baseFen`;
- `root`: albero del parser, mosse originali, suffissi, NAG, commenti, ordine dei figli;
- `san`, `fenBefore`, `fenAfter` verificati con Chess su **tutti** i nodi;
- `moves` e `fens`: proiezione della sola mainline per le componenti esistenti;
- `sourcePgn`: sorgente completa, autorevole per esportazione senza perdita di contenuto.

Nell'albero il primo figlio continua la linea corrente; i figli successivi sono radici di alternative dalla stessa posizione, eventualmente con un commento introduttivo. Le sottovarianti ripetono la stessa struttura. Ogni ramo è giocato e annullato sulla posizione corretta durante la validazione: una SAN legale altrove ma illegale nel suo ramo rifiuta l'intero documento.

Il testo completo viene conservato insieme alla struttura, intenzionalmente: il parser della libreria può associare il commento dopo il risultato all'ultimo nodo, sovrascrivendo il suo commento precedente nell'AST. Entrambi rimangono intatti nel sorgente e nell'export. Non viene introdotto un serializzatore di alberi modificabili: in questa fase non esistono modifiche persistenti ai rami importati.

Percorso corrente: modale testo/file → parser/validazione comune → documento in `GameContext` → `archive.save` con `pgn` completo e `pgnDocument` → riapertura validando nuovamente il PGN → download del PGN completo → nuova importazione. Le esplorazioni temporanee non modificano né promuovono il documento originale.

L'identità dell'archivio comprende tutte le RAV e le annotazioni. Si normalizzano solo gli spazi esterni ai contenuti di intestazioni/commenti, evitando collisioni dovute alla precedente rimozione dei rami. Gli ID dei vecchi record canonici restano invariati al risalvataggio. Non si promette deduplicazione di ogni grafia equivalente del PGN.

Validazione e compatibilità
--------------------------

Errori di sintassi, mosse illegali anche nei rami annidati, varianti vuote, risultati invalidi o discordanti, SetUp senza FEN e costrutti rifiutati dalla grammatica producono errori espliciti prima di mutare la partita o scrivere nell'archivio. L'apertura archivio prepara e valida anche i dati accessori prima di sostituire la sessione di pratica.

IndexedDB resta alla versione 1; `pgnDocument` è un campo aggiuntivo, non un requisito per leggere i record esistenti. I vecchi record sono validati e interpretati dal loro campo `pgn`, senza migrazione distruttiva. Titoli, date, ID canonici, analisi compatibili e metadati di importazione rimangono conservati. Le RAV già eliminate da salvataggi precedenti **non vengono ricostruite**: occorre reimportare il PGN originale che le contiene.

Limiti della grammatica installata, con errore esplicito: file con più partite, marker di risultato dentro una RAV, commenti consecutivi non previsti dalla grammatica, quote escaped nelle intestazioni, righe escape `%` e altri token non riconosciuti. Sono conservati commenti `{...}` e `;...`, suffissi `!?`, NAG `$n` e direttive testuali dentro i commenti, senza interpretarle. Test coprono anche due commenti distinti prima/dopo il risultato tramite conservazione integrale del sorgente.

Verifiche eseguite
------------------

- `npx.cmd vitest run tests/pgn-document.test.js tests/game-archive.test.js tests/game-navigation.test.js tests/review-practice.test.js`: **58 passed** nell'esecuzione finale, quattro file. Casi: mainline semplice, RAV singola, fratelli, RAV annidate, NAG/commenti, FEN con Nero al tratto, persistenza dopo chiusura della connessione, roundtrip strutturale, identità distinte, input invalidi e vecchi record senza documento strutturato. La revisione indipendente ha individuato gli spazi finali di un commento `;` a EOF, prima eliminati da `trim()`: ora anche questi e l'eventuale BOM originale sopravvivono esattamente; regressioni aggiunte. Verificata anche la guardia sul tag Result invalido in assenza di terminatore.
- Playwright, configurazione `scripts/qa-pgn-rav.config.js`, prima esecuzione mirata: **4 passed** (15,9 s). Testo/file su desktop 1497 e mobile 390, annullamento, bozza, frecce, riapertura dopo reload, download, reimportazione, rifiuto di rami illegali senza mutazioni; apertura/esportazione vecchio formato; esplorazione temporanea separata dal documento RAV.
- Seconda esecuzione Playwright mirata: **6 passed** (16,1 s). Test preesistenti per import file desktop/mobile, letture annullate/fallite, SetUp/FEN, annullamento ricerche durante esplorazione e conferma/sostituzione della pratica. Worker simulati nei test preesistenti di esplorazione/pratica: non attribuiti al motore reale.
- Terza esecuzione Playwright: **1 passed** (13,3 s), Stockfish reale su tutte e sei le semimosse del PGN RAV. Comandi UCI intercettati nel browser: ogni posizione cercata appartiene alla mainline originale. Analisi salvata con sei mosse; download conserva l'intera struttura RAV. Nessuna analisi dei rami introdotta.
- Dopo le ultime guardie e la correzione degli spazi a EOF, esecuzione finale congiunta degli stessi casi selezionati: **11 passed (34,4 s)**, inclusi desktop/mobile, compatibilità archivio, esplorazione, pratica e Stockfish reale. Comando: `npx.cmd playwright test --config scripts/qa-pgn-rav.config.js --grep "RAV|old format|real Stockfish|file import|cancelled reads|SetUp/FEN|resignation exploration|REA import modal"`.
- Build di produzione con `npx.cmd vite build --config scripts/qa-no-env-build.config.js`: passata; configurazione esistente senza lettura dotenv. Resta l'avviso Vite sui bundle oltre 500 kB.
- `git diff --check`: passato. Nessuna suite generale o nuovo audit REA.

Evidenze nuove, separate da quelle del checkpoint: `docs/data/phase2a-rav-1497-20261104.json`, `phase2a-rav-390-20261104.json`, `phase2a-rav-exploration-20261104.json`, `phase2a-rav-real-mainline-20261104.json`.

File dell'intervento
-------------------

Applicazione: `src/lib/pgnDocument.js` (nuovo), `src/lib/gameArchive.js`, `src/context/GameContext.jsx`, `src/App.jsx`.
Verifiche: `tests/fixtures/pgn-rav.js`, `tests/pgn-document.test.js`, `pgn-rav.spec.js`, `scripts/qa-pgn-rav.config.js` (nuovi); aggiornato il primo test locale in `variant-integrity-checkpoint.spec.js` affinché verifichi la conservazione delle RAV e produca una nuova evidenza invece di sovrascrivere il checkpoint storico. Secondo test e sua evidenza storica non rieseguiti.

Grande V3, soglie, aperture, Stockfish, worker, componenti di Ripasso, layout e checkout originale invariati. La dipendenza dal parser interno di chess.js richiede di mantenere questi test quando si aggiorna la libreria.

Restano fuori dalla fase 2A: selettore visivo dei rami, creazione/modifica persistente di varianti dall'esplorazione, analisi Stockfish delle varianti e ricostruzione di dati già persi. Nessuna di queste funzioni viene dichiarata implementata.
