FASE 2C — analisi delle posizioni nelle varianti, 4 novembre 2026.

**Stato: completa nel perimetro richiesto.** Nessuna fase successiva avviata.

Directory iniziale verificata: `C:\Users\carlo\AppData\Local\Temp\chessprofessor-grande-candidate-20261030`.
Branch `work/grande-candidate-20261030`, HEAD `808c0aa2a924af52322b1feb48788b0f8fa125e6`.
Letto `PHASE2B-VARIATION-TREE-20261104.md`; conservate le modifiche applicative 2A/2B e i file locali precedenti. Snapshot esterno `C:\Users\carlo\Documents\ChessProfessor-checkpoints\20261104-141216Z-stability` non modificato. Nessun commit, push, merge o deploy.

Implementazione
---------------

- Un ramo confermato usa il normale comando **Avvia analisi** per valutare la posizione selezionata. Si riusa l'effetto di analisi della singola posizione già in `EnginePanel`, lo stesso `StockfishEngine` e il medesimo worker. Nessun motore o scheduler parallelo.
- Restano Stockfish **19 WASM**, **200.000 nodi**, **MultiPV 5**, un thread, Hash 16 MB e la politica di hash esistenti. Non modificati `stockfish.js`, configurazione, worker, Grande V3, soglie o classificazione.
- La richiesta contiene la FEN attiva e lo storico UCI completo dal `baseFen`, derivato dal percorso selezionato. Supporta rami importati, rami aggiunti dall'utente e sottovarianti. La mainline conserva il precedente percorso di analisi della partita.
- L'analisi di un ramo riguarda **solo la posizione richiesta**. Selezionare altri nodi non avvia ricerche automatiche e annulla quella eventualmente in corso. Per un'altra posizione si preme nuovamente Avvia analisi. Le bozze temporanee devono prima essere confermate con Salva variante.
- **Interrompi analisi / Riprendi analisi** riusano i controlli esistenti. La ripresa di una ricerca annullata avvia una nuova ricerca con il budget ordinario, secondo il comportamento del motore esistente; non ripristina un'immagine interna della ricerca WASM.
- Barra, migliore mossa sulla scacchiera e lista MultiPV sono vincolate alla FEN e all'identità del nodo/percorso attivo. I punteggi sono dal punto di vista del Bianco; le righe del motore, raw rispetto al tratto, sono normalizzate una sola volta. PV convertite in SAN e verificate legalmente; il testo mostra al massimo 12 semimosse per alternativa.
- Non vengono prodotti entry di classificazione o spiegazioni didattiche per i rami. La loro valutazione non viene pubblicata nella lista di analisi della mainline né nel Ripasso. Le spiegazioni della mainline restano nascoste mentre si guarda un ramo.

Cache e protezioni asincrone
--------------------------

`selectedPositionAnalysis.js` usa la **stessa** sessione limitata di cache di `createGameAnalysisSession`, con un namespace per i risultati raw di posizione. Chiave: profilo completo del motore + FEN esatta + storico completo. Nessuna nuova Map di analisi parallela.

Si riusano risultati raw della sessione e ricerche compatibili `engine/playedEngine` della mainline, anche caricate dall'archivio. Il riuso di dati già archiviati può evitare completamente l'inizializzazione del motore. Sono rifiutati profili/versioni/budget/MultiPV/storie diversi, risultati limitati da searchMoves e score bound. Stessa FEN con storia diversa non significa stessa voce cache.

Ogni ricerca di posizione è protetta da controller, identità della selezione e ref aggiornata durante il render. Cambiando posizione la richiesta esplicita viene azzerata; cleanup/pausa annullano il lavoro tramite il motore esistente. Anche la visualizzazione controlla la chiave, così una vecchia risposta non può riapparire su un altro ramo con FEN uguale. Le callback dell'analisi mainline non possono aggiornare la valutazione di un ramo selezionato.

La conversione dello storico avviene su richiesta, non durante la navigazione dei rami. Durante le frecce rapide si evitano anche le conversioni di PV per la visualizzazione; le posizioni continuano a provenire dalle FEN indicizzate della fase 2B.

Verifiche con motore reale
-------------------------

Cinque test distinti eseguiti con il worker Stockfish nativo, senza sostituire il motore:

1. Mainline di sei semimosse, ramo importato `d4 d5 c4`, sottovariante `d4 Nf6 c4`, ritorno alla mainline, riuso della cache senza nuovo `go`. Riapertura archivio e valutazione di un prefisso condiviso usando il risultato archiviato: **zero worker nuovi** dopo reload. PGN, albero e analisi mainline invariati.
2. Variante creata dall'utente `e4 e5 Bc4 Nf6`, desktop **1497×871**: richiesta reale, cinque PV, barra e freccia sulla FEN corretta, riuso dopo navigazione, nessuna classificazione di ramo, salvataggio archivio senza modificare mainline.
3. Stesso flusso su mobile **390×844**, senza overflow orizzontale; screenshot del pannello motore ispezionato visivamente e righe leggibili.
4. Pausa durante ricerca, ripresa, poi cambio durante un'altra ricerca tra due rami con **identica FEN e storie differenti**: `Nc3 Nc6 Nf3 Nf6` e `Nf3 Nc6 Nc3 Nf6`. `stop` osservato; nessuna richiesta automatica sul cambio; riuso soltanto dello storico corretto; nessuna valutazione vecchia nel nuovo ramo. Comandi UCI verificati per entrambi gli storici.
5. Prefisso storico **derivato** di 87 semimosse, ramo a profondità 82: annullamento di ricerca reale durante **160 keydown**. Nessuna nuova ricerca generata dalla navigazione, FEN finale del ramo e ritorno all'originale corretti.

Nei casi di analisi completata e cancellazione è osservato un solo worker Stockfish per sessione. Un campionatore rAF confronta le FEN e le chiavi visualizzate di barra, etichetta e PV con la scacchiera: zero incoerenze nei campioni. Questa osservazione browser è supportata dalla strumentazione Playwright dei comandi Worker, non attribuita a REA.

Integrità, regressioni e risultati
---------------------------------

- Unitari mirati: **74 passed**, cinque file, 2,07 s: `selected-position-analysis` 25, `stockfish` 27, `practice-engine-session` 12, `game-navigation` 6, `pgn-tree-navigation` 4. Verificati profili/history/cache, segno del Nero, PV legali, cancellazione e invarianti delle sessioni esistenti.
  Comando: `npx.cmd vitest run tests/selected-position-analysis.test.js tests/stockfish.test.js tests/practice-engine-session.test.js tests/game-navigation.test.js tests/pgn-tree-navigation.test.js`.
- Browser, gruppo finale unico: **19 passed (1,3 minuti)**, Edge headless, comprendente i cinque test reali sopra e regressioni mirate di importazione PGN testo/file, vecchi archivi, salvataggio/riapertura e roundtrip, creazione di sottovarianti, bozze, guardie di esplorazione, modale durante il Ripasso e navigazione P0. I test storici di Ripasso/guardie usano sentinelle: non sono presentati come ulteriori test Stockfish reali.
  Comando: `npx.cmd playwright test --config scripts/qa-branch-engine.config.js --grep "real engine|RAV modal|old format|file import|cancelled reads|SetUp/FEN|resignation exploration|REA import modal|create nested|free game|87-ply mainline|imported nested RAV selection"`.
- Prima del gruppo finale: i cinque casi reali erano passati separatamente in 40,0 s. La prima esecuzione aveva due casi passati e un'asserzione fallita sul confronto integrale del record archivio: il normale risalvataggio aggiungeva il preesistente campo di provenienza `classificationOrigin`. Corretto il confronto del test per escludere quel solo metadato; nessuna modifica al comportamento dell'archivio o al classificatore. Non si presenta questa esecuzione iniziale come tutta verde.
- Una ripetizione mirata mobile successiva, **1 passed (10,4 s)**, ha acquisito il pannello motore anziché una schermata scorsa sull'archivio. Nessuna modifica applicativa dopo il gruppo finale.
- Build finale: `npx.cmd vite build --config scripts/qa-no-env-build.config.js`, **passata**. Nessuna lettura dotenv o nuova dipendenza; resta l'avviso sui chunk oltre 500 kB. `git diff --check` passato. Nessuna suite completa o nuovo audit REA.

Il controllo di archivio confronta integralmente i pacchetti di analisi e i dati della mainline, salvo il campo storico di provenienza che il salvataggio può aggiungere. PGN originale, intestazioni, risultato e struttura RAV rimangono identici prima/dopo la sola valutazione dei rami. I valori calcolati nei rami restano risultati di posizione nella cache di sessione, non nuove classificazioni archiviate.

Prestazioni misurate, senza benchmark esteso
------------------------------------------

| Campione finale | Eventi | Ricostruzione tramite Chess.move durante navigazione | Massimo gap rAF | Massimo long task |
| --- | ---: | --- | ---: | ---: |
| P0 senza ricerche, mainline 87 + ramo 12 | 240 | **0 chiamate** osservate | **88,8 ms** | **59 ms** |
| Ricerca reale annullata, ramo di partita da 87 | 160 | Non strumentata in questo caso | **55,7 ms** | **58 ms** |

Nel secondo caso il numero di `go` resta invariato durante la navigazione. Il campione storico 2B riportava 55,6 ms / 53 ms nel primo scenario: il picco corrente è maggiore, ma un solo campione delimitato per scenario non consente una conclusione statistica o l'attribuzione a una regressione specifica. Non si dichiarano 60 fps o miglioramenti. Le proprietà P0 controllate — lettura da cache, zero replay nel caso strumentato, nessuna ricerca per ogni freccia — sono confermate. Nessun benchmark esteso, profilo heap o nuova diagnosi Wait/Close.

File dell'intervento
-------------------

- `src/components/EnginePanel.jsx`: richiesta della singola posizione nei rami, cache, controlli condivisi, guardie e righe MultiPV.
- `src/components/Board.jsx`: accetta valutazione/freccia del ramo solo con FEN e chiave coerenti; preserva l'esclusione delle classificazioni.
- `src/context/GameContext.jsx`: espone la chiave della posizione/percorso; nessuna modifica all'albero o alla navigazione indicizzata.
- Nuovo `src/lib/selectedPositionAnalysis.js`: compatibilità cache e formattazione PV.
- `src/index.css`: stile minimo della lista di PV.
- Nuovi `tests/selected-position-analysis.test.js`, `branch-engine.spec.js`, `scripts/qa-branch-engine.config.js`.
- `variation-tree.spec.js`: prefisso delle evidenze selezionabile per fase. Il primo riuso dei test ha rigenerato immagini/JSON con i loro nomi 2B; copie delle nuove evidenze sono ora sotto `phase2c-*` e il record storico delle metriche 2B è stato ripristinato dai valori verificati nel precedente turno. I report precedenti e lo snapshot esterno non sono stati sovrascritti.

Evidenze principali in `docs/data/`: `phase2c-real-imported-20261104.json`, `phase2c-real-cancellation-20261104.json`, `phase2c-real-navigation-87-20261104.json`, `phase2c-created-{1497,390}-20261104.{json,png}`, `phase2c-navigation-87-20261104.json`, `phase2c-tree-*` e `phase2c-rav-*`.

Limiti residui
--------------

La richiesta è esplicita per ogni posizione; non si analizzano automaticamente i rami. Le valutazioni dei rami non sono salvate come analisi didattica nell'archivio e la loro cache di sessione si perde alla chiusura; risultati compatibili della mainline archiviata possono invece essere riusati alla riapertura. Rimangono i limiti PGN dichiarati nella fase 2A e i confini tra bozza, variante confermata e normale salvataggio dell'archivio della fase 2B. Nessuna nuova classificazione/spiegazione automatica, nessun redesign o lavoro successivo avviato.
