# Esperienza aperture — nuova fase A

Worktree permanente `C:\Users\carlo\Documents\ChessProfessor\worktrees\grande-candidate-20261030`, branch `work/grande-candidate-20261030`, HEAD `111fb27b1d8157934a22ac6c2897516bbeab5314`. Questa è la nuova richiesta sull'esperienza delle aperture, distinta dal ciclo storico 3A–3F già consolidato. Nessun commit, push, merge o deploy.

**Conclusa la fase A verificata. Fasi B–E ancora aperte.** La richiesta consente di terminare dopo una fase collaudata: non sono stati lasciati interventi applicativi parziali di feedback, audio o contenuti editoriali.

## Cosa esisteva e cosa è cambiato

Esistevano già scacchiera react-chessboard, navigazione del catalogo e dei documenti personali, un `progress` nei corsi, frecce didattiche dell'avversario e barra verticale nell'analisi. Le annotazioni erano disabilitate nelle aperture/repertori; nell'allenamento mancava una consultazione separata delle singole semimosse già giocate. Il motore era posseduto da `EnginePanel`, non disponibile alle posizioni locali dei corsi.

- **Annotazioni:** `OpeningBoard` riusa la scacchiera installata nei corsi, nel catalogo e nell'editor personale. Clic destro per evidenziare una casa, trascinamento destro per una freccia; ripetere rimuove il segno. Blu per il materiale manuale, separato dalle frecce didattiche e senza mescolarlo a PV Stockfish. Cambio posizione/percorso cancella i segni; rotazione usa le coordinate algebriche della scacchiera. «Annotazioni sulla scacchiera» contiene due campi algebrici e pulsanti utilizzabili da tastiera/touch; non richiede il mouse. Nessuna annotazione viene scritta nel PGN o nello storage. Il menu contestuale è gestito soltanto sulle case, dal comportamento esistente della libreria; nessun blocco globale del browser.
- **Navigazione:** prima, precedente, successiva e ultima posizione giocata anche durante l'allenamento; si può vedere la singola risposta avversaria. La posizione ispezionata è distinta da `step`/tentativo persistito. Durante la consultazione sono sospesi input, indizi e consigli della posizione attiva; sono indicati semimossa consultata e punto del tentativo. «Torna all’esercizio» ripristina l'interazione. Reload riprende il tentativo attivo, senza promuovere l'ispezione a nuova sessione o nuovo risultato.
- **Valutazione:** componente `EvaluationBar` condiviso con l'analisi, a sinistra della scacchiera, stesso orientamento e score dal punto di vista del Bianco. Barra neutra senza risultato compatibile. Per preferenza esplicita dell'utente è disponibile «Avvia valutazione» dalla biblioteca; entrare nel corso da solo non avvia download o ricerche. Il primo caricamento può richiedere circa 100 MB, dichiarati nell'interfaccia.
- **Motore e cache:** nessun secondo worker. `EnginePanel` espone una sessione limitata sul suo motore e la sua cache già validata; sospende analisi partita/posizione/approfondimenti mentre la biblioteca ne usa il worker. Profilo ordinario invariato: 200.000 nodi e MultiPV 5. Ogni richiesta ha FEN e storia legale complete; il risultato viene normalizzato soltanto per la visualizzazione. Richieste e timer annullati al cambio di posizione/sezione o smontaggio; debounce di 180 ms per evitare ricerche su ogni passaggio rapido. Valutazioni incompatibili o obsolete non sono mostrate. Tornando all'analisi, l'eventuale analisi interrotta si riprende dal controllo esistente.
- **Progresso:** barra principale sotto la scacchiera, con transizione discreta e rispetto di `prefers-reduced-motion`; contatore secondario. Misura le semimosse del percorso selezionato rispetto all'inizio effettivo del tentativo, inclusi checkpoint mirati, colore Nero e rami di lunghezza differente. Durante l'ispezione continua a indicare l'avanzamento del tentativo, esplicitamente etichettato, senza avanzarlo o arretrarlo.

## Prove effettivamente eseguite

Profili Edge headless isolati, dati sintetici di prova, nessun accesso ai progressi personali.

- **188 unitari passati**, 14 file, 5,99 s: gli 11 gruppi 3E–3F più barra di valutazione, sessione condivisa del motore e asset/cache. Inclusa integrità di tutti i **309 corsi e 309 esercizi**, repertori, PGN/RAV, sessioni e SRS. Non è la suite generale.
- **Nuovi casi browser:** desktop 1497×871 e mobile 390×844, tutte le 64 case e barra adiacente misurate; destro, frecce ripetute/rimozione, modulo accessibile, trascinamento sinistro e tap, storico senza mutazioni dello storage, rami 6/4 semimosse e reload. Altri casi: scacchiera Nera nell'editor/allenamento; valutazione simulata ritardata e cancellazione; worker Stockfish reale; corso pubblicato con frecce didattiche non vuote e catalogo ruotato con modulo da tastiera. Le esecuzioni finali positive sono distinte sotto; non una sola suite tutta verde.
- **Motore reale:** una sola istanza worker; avvio esclusivamente dopo il clic; due richieste ordinarie `go nodes 200000`, una alla posizione iniziale e una dopo `e4 e5`. Ritorno alle due posizioni dalla cache e cambio analisi/biblioteca senza nuovi worker o nuove ricerche. Valutazione abbinata alla FEN visualizzata. È una prova applicativa ordinaria, non una nuova ricerca su Grande o una prova tattica.
- **Race simulata:** risultato tardivo della posizione abbandonata non sovrascrive quello della semimossa consultata; punteggio del Nero normalizzato correttamente, cache riutilizzata e storage invariato.
- **16 regressioni browser 3E–3F passate insieme**, 1,8 minuti, su questa implementazione: persistenza, confronto, allenamenti confermati, sessioni, SRS, storico dopo eliminazione dell'origine e P1 del salvataggio fallito. Le prove storiche 3F non sono state riscritte.
- **Build passata**, 6,63 s, 189 moduli, senza dotenv; avviso preesistente chunk oltre 500 kB. Nessuna modifica al bundling.
- Screenshot desktop/mobile e prova motore in `.cache/opening-interaction-{1497,390}.png` e `.cache/opening-interaction-real-engine.png`, ispezionati visivamente. Nessun overflow nei viewport misurati.

Esecuzioni finali nuove positive: **tre casi desktop/mobile/corso pubblicato e catalogo insieme (24,2 s)**; gruppo separato **Nero/race simulata/motore reale, tre casi (24,9 s)**. Sei casi distinti passati in due esecuzioni, senza sommare le ripetizioni intermedie. Le prime prove avevano rivelato errori d'integrazione del componente durante lo sviluppo, poi corretti; il test del drag HTML è stato sostituito da un trascinamento reale del puntatore e quello dell'editor mobile ora porta la scacchiera nel viewport. Questi tentativi falliti/interrotti non sono conteggiati come verifiche riuscite. Non sono difetti dichiarati risolti solo con test statici.

Comandi riproducibili dalla worktree:

```powershell
npx.cmd playwright test --config scripts/qa-opening-interaction.config.js --max-failures=1
npx.cmd playwright test --config scripts/qa-repertoire-comparison.config.js --max-failures=1
npx.cmd playwright test --config scripts/qa-integrated-ux.config.js --max-failures=1
npx.cmd vitest run tests/evaluation-bar.test.js tests/practice-engine-session.test.js tests/selected-position-analysis.test.js tests/engine-assets.test.js tests/repertoire-comparison.test.js tests/repertoire-study.test.js tests/opening-recovery.test.js tests/personal-repertoires.test.js tests/personal-training-srs.test.js tests/opening-training-session.test.js tests/opening-srs.test.js tests/pgn-document.test.js tests/pgn-tree-editing.test.js tests/pgn-tree-navigation.test.js
npx.cmd vite build --config scripts/qa-no-env-build.config.js
```

Le due suite browser di regressione sono state effettivamente eseguite insieme con `.cache/qa-consolidation-3ef.config.mjs`, che importa la configurazione esistente e seleziona entrambi gli spec. Risultati e screenshot runtime restano ignorati. Il test Stockfish reale è distinguibile con `--grep 'real bounded'`; gli altri casi non richiedono ricerche native.

## Fasi ancora aperte e limiti

| Fase | Stato reale |
| --- | --- |
| A — scacchiera, storico, eval e progresso | Implementata e verificata come sopra |
| B — spunta/X, retry visivo e confutazione tattica | Non iniziata. Nessuna freccia nuova è presentata come confutazione Stockfish e nessuna risposta tattica è eseguita fisicamente |
| C — ritardo avversario e audio | Non iniziata. Audio/asset invariati; nessun giudizio di qualità sonora basato su prove di ascolto |
| D — pilota Caro-Kann/Italiana | Non iniziato: nessun contenuto editoriale congelato o manifest modificato |
| E — ricognizione e roadmap di copertura | Non eseguita: nessuna espansione o conteggio ECO spacciato per copertura didattica |

Ricognizione statica audio già utile alla ripresa C: `moveAudio.js` usa toni originali sintetizzati con oscillatori, distingue soltanto la cattura tramite un booleano; `MoveSound.jsx` contiene ancora il preesistente «Prova audio» nell'analisi. Non soddisfa quindi ancora l'obiettivo richiesto di quattro eventi distinti e timbri naturali. Nessun suono proprietario copiato, nessun nuovo asset o controllo audio aggiunto. L'ascolto e la rimozione del controllo preesistente spettano alla fase C.

Restano storage locale, assenza di sincronizzazione tra schede e limiti delle chiusure forzate, come nell'handoff. Una barra Stockfish ordinaria non certifica tattiche o qualità delle spiegazioni. Non eseguiti audit screen reader completo, test su dispositivi fisici o benchmark di archivi massivi. Le ricerche ordinarie applicative sono quelle limitate sopra; nessuna ricerca Grande/V3 o modifica alle soglie.

## File e integrità

Modificati soltanto cinque file preesistenti: `src/App.jsx`, `src/components/EnginePanel.jsx`, `src/components/OpeningLibrary.jsx`, `src/components/PersonalRepertoires.jsx`, `src/opening-library.css`. Nuovi: `src/components/EvaluationBar.jsx`, `src/components/OpeningBoard.jsx`, `src/opening-board.css`, `opening-interaction.spec.js`, `scripts/qa-opening-interaction.config.js` e questo rapporto.

Confrontati SHA-256 di tutti i **2.560 file** del checkpoint di consolidamento `20261105-173601Z-consolidation-3e-3f`, considerando l'overlay documentale finale: uniche differenze i cinque file applicativi autorizzati. Tutti gli altri file preesistenti sono identici, compresi i dieci P0 (uno modificato e nove non tracciati già in origine), corsi, PGN/RAV, scheduler, Grande V3, worker e configurazione Stockfish. Checkpoint precedenti intatti; indice Git vuoto e HEAD invariato. Nessuna dipendenza installata, dato browser personale letto o fase successiva avviata.
