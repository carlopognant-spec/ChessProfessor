FASE 2B — albero interattivo delle varianti, 4 novembre 2026.

Stato: **completa nel perimetro richiesto**. La fase 2C non è iniziata.

Verifiche iniziali: directory `C:\Users\carlo\AppData\Local\Temp\chessprofessor-grande-candidate-20261030`, branch `work/grande-candidate-20261030`, HEAD `808c0aa2a924af52322b1feb48788b0f8fa125e6`. Letto `PHASE2A-PGN-RAV-20261104.md`; conservate tutte le modifiche applicative della fase 2A, la modifica precedente a `p0-resource-lifecycle.spec.js`, i report e i file locali. Snapshot esterno `C:\Users\carlo\Documents\ChessProfessor-checkpoints\20261104-141216Z-stability` non modificato. Nessun commit, push, merge o deploy.

Funzioni effettive
-----------------

- L'albero AST della fase 2A è la rappresentazione della partita e delle varianti. La notazione e i percorsi di navigazione sono indici derivati, ricostruiti solo durante importazione/modifica, non durante le frecce.
- La mainline resta visibile nella tabella Bianco/Nero. Le alternative compaiono sotto il turno del bivio, indentate e comprimibili; le sottovarianti mantengono lo stesso schema. I rami chiusi non montano le loro tabelle interne.
- Ogni mossa ha un'identità basata sul percorso nel documento. Selezionarla mostra la sua FEN, evidenzia quel nodo e imposta Primo/Indietro/Avanti/Ultimo sul percorso scelto. Le frecce non riportano implicitamente alla mainline. Il comando «Torna alla partita» torna alla posizione finale della mainline originale.
- Giocare una SAN già esistente dalla posizione selezionata percorre quel ramo. Nessuna duplicazione della stessa alternativa. Tornare indietro nel ramo scelto e rigiocare la sua continuazione conserva quel percorso.
- Una mossa nuova apre una **bozza temporanea**, distinta dai rami del documento. «Salva variante» la aggiunge al documento esportabile; «Scarta bozza» la elimina. Cambiare posizione o selezionare un ramo salvato permette di riprendere la bozza tramite «Riprendi bozza».
- Resta una sola bozza temporanea alla volta: iniziare un'altra esplorazione può sostituire la bozza corrente, come nel precedente flusso temporaneo. I rami già aggiunti al documento restano intatti.
- «Salva partita e analisi» conserva il documento completo nell'archivio IndexedDB esistente. È questo il passaggio necessario prima di chiudere la pagina; la UI lo ricorda quando mostra un ramo aggiunto. Non è stato introdotto un autosalvataggio parallelo. La bozza non confermata rimane esclusa da PGN e archivio.
- Nel gioco libero, prima di aprire varianti, le mosse ordinarie crescono nella mainline. Una partita importata non cambia automaticamente mainline o risultato. Le varianti non vengono mai promosse automaticamente.

Modifica del PGN senza perdita di annotazioni
--------------------------------------------

`addPgnLine(document, anchorPath, sans, { preserveMainline: true })` aggiunge i rami al sorgente originale e riparsa il risultato con lo stesso parser chess.js già usato in fase 2A. L'allineamento lessicale dei punti d'inserimento usa l'AST validato; non introduce una seconda interpretazione delle mosse o un nuovo parser scacchistico. Ogni SAN/FEN viene verificata da Chess. Se l'allineamento o la validazione falliscono, la bozza resta disponibile e viene mostrato un errore.

Non si serializza l'AST in modo distruttivo: rimangono nel sorgente anche intestazioni, NAG, suffissi, commenti introduttivi, commenti prima/dopo il risultato e commenti semicolon a EOF con spazi finali, compresi i casi che il parser può ripiegare su un solo campo commento. Il PGN esportato dopo una modifica comprende le nuove RAV e viene nuovamente verificato tramite confronto strutturale.

Continuare dopo la fine di una mainline importata richiede un caso particolare: viene aggiunta una RAV dalla posizione prima dell'ultima mossa originale, ripetendo quella SAN e proseguendo con le nuove mosse. È una continuazione distinta, non una promozione: la mainline originale, la sua FEN finale e il risultato restano invariati. Salvataggi ripetuti riusano questa RAV. La revisione indipendente ha individuato una selezione ambigua tra ultima SAN principale e ripetuta: ora la navigazione conserva il percorso scelto e, quando serve scegliere un seguito predefinito, preferisce il figlio principale. Regressioni Node e browser aggiunte.

Persistenza e compatibilità
--------------------------

Si riusano `GameArchive`, il campo `pgn` completo e il documento versione 1 della fase 2A; nessuna nuova banca dati o migrazione distruttiva. I vecchi archivi senza `pgnDocument` vengono ancora riaperti dal PGN. Il salvataggio non cambia l'originale: l'archivio identifica il contenuto aggiornato con il suo hash e può quindi contenere più snapshot della partita con titoli uguali. Non sono aggiunti rinomina/promozione/eliminazione di rami, non richiesti.

Le annotazioni e i rami già eliminati prima della fase 2A non sono ricostruibili senza il PGN originale. Restano i limiti sintattici espliciti del parser elencati nel report 2A; i formati non gestibili producono errore invece di un export impoverito.

Stockfish e classificazione
--------------------------

Nessuna analisi Stockfish dei rami. Le guardie esistenti di esplorazione si applicano sia alle bozze sia ai rami salvati selezionati: analisi automatica sospesa, spiegazioni/classificazioni della mainline non riapplicate alla variante. Solo i messaggi di stato distinguono «Continuazione ipotetica» e «Variante salvata». Grande V3, soglie, logica di classificazione, aperture protette, Stockfish, worker e componenti della modalità Ripasso non modificati.

Verifiche concluse
------------------

1. Unitari mirati, esecuzione finale: **75 passed**, sei file, 2,18 s.
   `npx.cmd vitest run tests/pgn-tree-editing.test.js tests/pgn-tree-navigation.test.js tests/pgn-document.test.js tests/game-archive.test.js tests/game-navigation.test.js tests/review-practice.test.js`
   Copertura: fratelli e sottovarianti, riuso dei prefissi, inserimenti dalla fine, invarianti di mainline/result/header/FEN, commenti/NAG, formati compatti, sorgente immutato su errore, vecchi record, roundtrip strutturali, navigazione e pratica esistenti.
2. Browser mirati, esecuzione finale unica: **17 passed (59,1 s)**, Edge headless. Comando:
   `npx.cmd playwright test --config scripts/qa-variation-tree.config.js --grep "RAV|old format|real Stockfish|file import|cancelled reads|SetUp/FEN|resignation exploration|REA import modal|derived 87-ply|create nested|free game"`
   Include creazione/selezione/sottovarianti, deduplica, bozze riprese/scartate/escluse dall'archivio, navigazione mouse/tastiera, ritorno all'originale, salvataggio/reload/riapertura, export e importazione del PGN aggiornato, RAV preesistenti, vecchio archivio, desktop 1497×871 e mobile 390×844, assenza di overflow orizzontale. Nessun errore pagina nei casi di creazione e stress. Screenshot della notazione acquisiti su desktop/mobile; quello mobile ? stato anche ispezionato visivamente.
3. Compreso nel gruppo browser: Stockfish **reale** sulla sola mainline di sei semimosse con RAV importate, analisi salvata ed export integro. Per verificare la cancellazione entrando in un ramo si usa invece una sentinella Worker: un solo `go`, poi `stop`, nessuna nuova ricerca sulla variante. Non è presentato come analisi reale del ramo.
4. Prestazioni P0: prefisso storico **derivato** di 87 semimosse, non il PGN originale dell'incidente precedente, con ramo da 12 semimosse complessive. 240 keydown attendibili, inclusa ripetizione, due cicli nel ramo e uno sulla mainline. Nel campione finale: **zero chiamate `Chess.move` durante la navigazione**, 197 frame osservati, massimo gap rAF **55,6 ms**, massimo long task **53 ms**, FEN finali corrette, nessun errore pagina, DOM entro la soglia verificata. L'indice rimane una cache per leggere posizioni; non si ricostruisce l'intera partita a ogni freccia. Sono misure delimitate, non una garanzia di 60 fps o una nuova diagnosi di Wait/Close/memory leak.
5. Build finale: `npx.cmd vite build --config scripts/qa-no-env-build.config.js`, **passata**, senza lettura dotenv. Resta l'avviso Vite relativo a chunk oltre 500 kB. `git diff --check` passato. Nessuna nuova dipendenza, installazione, suite completa o audit REA.

Le prime verifiche intermedie erano passate separatamente (61 unitari; 4 browser creazione; 1 browser P0; poi 74 unitari e 13 browser compatibilità). I numeri finali sopra si riferiscono alle esecuzioni dopo la correzione della selezione della SAN ripetuta.

File di questa fase
-------------------

- Applicazione: `src/lib/pgnDocument.js`, nuovo `src/lib/pgnTreeNavigation.js`, `src/context/GameContext.jsx`, `src/components/MoveList.jsx`, `src/App.jsx`, `src/index.css`. `AnalysisSummary.jsx` e `EnginePanel.jsx` cambiano solo i messaggi di stato e leggono l'identità della linea per distinguerli; nessuna modifica alla ricerca o al classificatore.
- Test nuovi: `tests/pgn-tree-editing.test.js`, `tests/pgn-tree-navigation.test.js`, `variation-tree.spec.js`, `scripts/qa-variation-tree.config.js`.
- Test locali adattati: `variant-integrity-checkpoint.spec.js` usa una SAN davvero nuova invece di una già importata e selettori della bozza; produce evidenze 2B. `pgn-rav.spec.js` accetta un prefisso delle evidenze dalla configurazione, così le nuove esecuzioni possono scrivere file 2B. `src/lib/gameArchive.js` conserva le sole modifiche precedenti della fase 2A, senza nuove modifiche 2B.
- Evidenze: `docs/data/phase2b-tree-{1497,390}-20261104.{json,png}`, `phase2b-navigation-87-20261104.json`, `phase2b-rav-exploration-20261104.json`, `phase2b-long-mainline-return-20261104.json`, `phase2b-rav-{1497,390}-20261104.json`, `phase2b-rav-real-mainline-20261104.json`.

Non avviati la fase 2C, un redesign generale o altre funzionalità didattiche. Per conservare i rami dopo la chiusura resta necessario il normale salvataggio nell'archivio; le bozze temporanee non sono salvataggi duraturi.
