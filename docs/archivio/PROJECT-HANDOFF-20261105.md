# ChessProfessor — consegna tecnica del 5 novembre 2026

Questo è il riferimento operativo per il passaggio a un nuovo agente, inizialmente Antigravity. Le fasi **3A–3F sono completate**: recovery, allenamento guidato, SRS locale, repertori personali, confronto partita/repertorio e collaudo integrato. Leggere [il rapporto 3E](OPENING-GAME-REPERTOIRE-3E-20261105.md) e [il rapporto 3F](INTEGRATED-UX-3F-20261105.md), che conservano le verifiche e lo stato Git di quelle fasi prima del presente consolidamento. Non ripartire da zero e non avviare altre fasi senza nuova autorizzazione.

## Identità del progetto e Git

- Directory operativa definitiva: `C:\Users\carlo\Documents\ChessProfessor\worktrees\grande-candidate-20261030`.
- Branch: `work/grande-candidate-20261030`. Ultimo commit locale di consolidamento: il commit che contiene questo aggiornamento, messaggio `Checkpoint ChessProfessor: game repertoire training and integrated UX fixes`; risolverne lo SHA con `git log -1 --format="%H %s"`. Parent: `71709a1b1d89354e76e637b540b78263649528cb`, precedente consolidamento fino alla 3D. Lo SHA effettivo e i file inclusi sono registrati in `postcommit-verification.json` nel checkpoint 3E–3F sotto indicato: evita un secondo commit autoreferenziale.
- Linked worktree gestita dal repository principale `C:\Users\carlo\Desktop\ChessProfessor\.git`. Il checkout sul Desktop e le altre worktree restano indipendenti; il Desktop non è la directory da aprire per questa consegna. La worktree dipende ancora da quel Git common directory: non cancellarlo o spostarlo separatamente.
- Vecchia posizione, esclusivamente storica: `C:\Users\carlo\AppData\Local\Temp\chessprofessor-grande-candidate-20261030`. La migrazione usa `git worktree move`, non una copia del puntatore `.git`.
- `main` iniziale: `23834bdc135610bfeae71ac3f1c48f192572573f`; non deve cambiare. Non sono autorizzati push, pull/fetch non necessari, merge, rebase o deploy. L'unico commit di questa consegna non autorizza commit futuri.

## Architettura effettiva

Applicazione locale React/Vite, senza un nuovo backend. `src/App.jsx` gestisce le sezioni partita/analisi e biblioteca; mantiene montata la biblioteca quando cambia la sezione. Componenti sotto `src/components`, stato della partita in `src/context/GameContext.jsx`, funzioni e validatori sotto `src/lib`, contenuti editoriali e cataloghi sotto `src/data`, test unitari sotto `tests`, scenari Playwright nella radice, configurazioni QA sotto `scripts`, rapporti/prove sotto `docs` e `docs/data`.

Versioni installate verificate prima del consolidamento: Node 24.19.0, npm 11.17.0, Git 2.56.0.windows.1; React/React DOM 19.3.0, Vite 5.4.21, chess.js 1.4.0, react-chessboard 5.12.1, Stockfish 19.0.0, Vitest 2.1.9, Playwright 1.63.0, fake-indexeddb 6.2.5. `package.json` e lockfile fissano le dipendenze del progetto; non sono stati modificati o reinstallati per la consegna. Non eseguire `npm ci` su questa copia già funzionante senza una nuova necessità e autorizzazione.

### Partita, PGN/RAV e archivio

`pgnDocument.js` usa la grammatica già installata in chess.js e valida legalmente mainline e RAV. Conserva il sorgente PGN completo, intestazioni, commenti, NAG e suffissi supportati. `addPgnLine` inserisce nel sorgente e riparsa: non riserializza l'AST perdendo annotazioni. Il parser interno `chess.js/src/pgn.js` è una dipendenza da ricontrollare prima di aggiornare chess.js.

`pgnTreeNavigation.js` deriva FEN, percorsi e indici dall'AST. `GameContext` distingue mainline, rami salvati e bozza; navigare legge le posizioni indicizzate. `MoveList` visualizza la notazione completa, comprese le alternative comprimibili; il suo renderer `NotationLine` è condiviso con l'editor personale. Una bozza non è persistente finché non viene salvata nel documento; il documento della partita richiede poi il salvataggio nell'archivio.

`gameArchive.js` usa IndexedDB `chessprofessor-games`, versione 1, store `games`. Salva PGN completo, documento, metadati e analisi compatibili. I vecchi record senza documento strutturato restano leggibili. Le varianti perse prima della fase 2A non si possono ricostruire dal vecchio archivio: serve il PGN originale.

### Stockfish e classificazione

`src/lib/stockfish.js`, worker e plugin `scripts/stockfish-assets.js` gestiscono Stockfish 19 WASM, build large-single. Profilo ordinario esistente: 200.000 nodi, MultiPV 5, un thread, Hash 16 MB; asset WASM circa 99 MB. Non modificare profilo, soglie, hash policy o classificatore come parte di questa consegna.

`EnginePanel` riusa la sessione di analisi esistente e `selectedPositionAnalysis.js` per richieste esplicite su rami confermati. FEN, storico completo, profilo e identità del nodo proteggono cache e aggiornamenti asincroni. Navigare non avvia automaticamente analisi dei rami. Le valutazioni del ramo non diventano classificazioni didattiche della mainline. La cache dei rami è di sessione; le analisi compatibili della mainline possono essere riusate dall'archivio.

Grande V3 è una baseline da preservare, non un nuovo incarico di ricerca. Conservare file, manifest, prove e distinzione tra confermato, escluso, inconcludente e non applicabile. Non rigenerare prove Stockfish o cambiare hash per far passare un test.

### Aperture, allenamento e SRS

`openingJourneys.js` e `openingPracticalLibrary.js` aggregano **309 corsi e 309 esercizi, 48 percorsi siciliani**. Il catalogo ECO, il Libro locale e i corsi guidati sono strutture diverse. Il trie di `openingCurriculum.js` descrive percorsi didattici SAN; non sostituisce l'albero PGN/RAV e non fonde percorsi trasposti. I moduli editoriali pubblicati non vanno modificati arbitrariamente.

`OpeningLibrary`/`OpeningCourses` gestiscono lezioni, bivi e allenamento; `openingTrainingSession.js` valida snapshot e tentativi con UUID. Illegali bloccate senza statistiche; aiuti distinguono assistito e autonomo; una mossa legale fuori percorso non è automaticamente un errore scacchistico. Le frequenze Lichess sono facoltative, con retry limitato ed esplicito, non una prova della qualità delle mosse.

`openingSrs.js` è l'unico scheduler: Facile 1/3/7/14/30/60/90 giorni, Difficile dimezza con minimo un giorno, Da ripetere riparte da un giorno. Valutazione automatica dal tentativo effettivo e correzione facoltativa; esito oggettivo e giudizio soggettivo restano distinti. ID del ripasso include percorso, colore e semimossa iniziale. Date locali per le scadenze, istanti UTC per gli eventi. UUID e riconciliazione evitano doppie registrazioni dopo reload.

### Repertori personali

`personalRepertoires.js` conserva repertori/documenti personali versionati, provenienza, UUID, linee e revisioni precedenti. `PersonalRepertoires` riusa parser, editor delle varianti, notazione e regole esistenti; offre biblioteca multipla, scacchiera, PGN con anteprima, salvataggio esplicito ed export.

`repertoireCourses` è l'adattatore verso allenamento e SRS esistenti. Sequenze identiche conservano l'identità dopo rinomina, commenti e riordino; nuove sequenze ricevono identità nuove. Eliminazioni con conferma e `deletedAt`, revisioni precedenti e storico conservati. Non associare progressi per indice nell'elenco o per sola FEN. Le sessioni di contenuti cambiati/eliminati vengono rifiutate senza sovrascriverle.

### Confronto partita/repertorio e collaudo 3E–3F

`RepertoireComparison` confronta la mainline della partita con i repertori scelti, distingue deviazioni proprie, risposte avversarie non preparate e trasposizioni prudenti. Le RAV analitiche non diventano mosse giocate. `repertoireStudy.js` conserva solo gli esercizi confermati esplicitamente, con provenienza e revisione esatte; conferma e confronto non creano risultati SRS. Il completamento effettivo riusa sessioni, aiuti, valutazione automatica/correzione facoltativa e «Ripassa oggi» esistenti. Revoche o modifiche della fonte non trasferiscono né cancellano lo storico.

La fase 3F ha provato l'intero percorso desktop/mobile in profili isolati, comprese RAV annidate, reload, ripresa assistita, trasposizioni, esercizio confermato e calendario. Il P1 riprodotto sul salvataggio fallito è stato corretto con autorizzazione esplicita e ricollaudato: `useRepertoireWorkspace` protegge il reload quando repertori o selezioni restano in memoria; l'editor mantiene lo stato non salvato e permette il retry. I pulsanti globali riprovano la stessa copia senza nuove revisioni o eventi SRS. Gli archivi inizialmente illeggibili restano in sola lettura. Formati, scheduler e contenuti pubblicati invariati.

## Persistenza utente: separata dal repository

| Dato | Storage |
| --- | --- |
| Preferiti, completamenti e tentativi aperture | localStorage `chessprofessor.openings.v1` |
| Sessione interrotta | localStorage `chessprofessor.opening-session.v1` |
| Eventi e calendario SRS | localStorage `chessprofessor.opening-srs.v1` |
| Repertori, documenti e revisioni personali | localStorage `chessprofessor.personal-repertoires.v1` |
| Esercizi da partite confermati dall'utente (3E) | localStorage `chessprofessor.repertoire-study.v1` |
| Progressi del ripasso degli errori | localStorage `chessprofessor.review-practice.v1` |
| Orientamento/preferenza scacchiera | localStorage `chessprofessor.board-view.v1` |
| Partite, PGN/RAV e analisi salvate | IndexedDB `chessprofessor-games`, store `games` |

Questi dati **non sono inclusi nel commit o nel backup dei sorgenti**. Nessun dato del profilo browser reale è stato letto o trasferito per questa consegna. Spostare la directory sul disco non cambia lo storage se restano identici profilo browser e origin (schema, hostname e porta). `localhost` e `127.0.0.1` sono origin diversi; anche cambiare porta separa i dati. Prima di cambiare browser/origin, registrare l'indirizzo già usato e conservare quel profilo.

Esportazione separata sicura, da effettuare volontariamente nell'origin originale:

1. Salvare esplicitamente documenti/partite e completare o conservare la sessione. Dall'interfaccia esportare ogni PGN importante; gli export PGN conservano i contenuti, non SRS, preferiti o tutti i metadati di analisi.
2. Nei DevTools, Application/Storage, copiare **soltanto** i valori grezzi delle sette chiavi sopra in un JSON locale, mantenendo nomi e stringhe originali; annotare origin e data. Non esportare tutto localStorage, cookie, credenziali o il profilo browser.
3. Per conservare anche le analisi dell'archivio, aprire in lettura il solo store `games` del database indicato ed esportarne i record JSON completi (`getAll()` in una transazione `readonly`); conservare ID, PGN, documenti e metadati senza conversioni. Se il database non esiste, non crearne uno per il backup. Controllare conteggio e leggibilità del JSON e confrontare i PGN importanti con quelli scaricati dall'app.
4. Conservare i file personali fuori dal repository e dai report pubblici. Prima di importare in un altro origin, validare formato/versione in un profilo isolato ed effettuare un backup dello storage di destinazione. Non sovrascrivere automaticamente i progressi esistenti. Un import completo dei progressi non è una funzione UI implementata: occorre una procedura separatamente autorizzata e verificata.

## Verifiche e comandi

Nel consolidamento precedente fino alla 3D: 138 unitari mirati, nove file; `final-verification.json` nel vecchio checkpoint registra quella consegna e la migrazione. Per il consolidamento corrente 3E–3F sono stati rieseguiti **165 unitari mirati, 11 file, tutti passati (6,29 s)**, inclusi integrità dei 309 corsi/esercizi, confronto, selezioni confermate, persistenza personale, sessioni/SRS e PGN/RAV. **16 test browser 3E–3F passati insieme (1,9 minuti)**, compresi entrambi i viewport, conferme/revoche, retry e protezione del reload con storage fallito. **Build passata (7,44 s)**, con il noto avviso chunk oltre 500 kB. Dettagli in `qa-results.json` e `postcommit-verification.json` del checkpoint. Non è stata eseguita la suite generale. Non confondere queste prove con le misure storiche dei rapporti 2A–3F.

Da PowerShell nella directory definitiva:

```powershell
Set-Location 'C:\Users\carlo\Documents\ChessProfessor\worktrees\grande-candidate-20261030'
git status --short --untracked-files=all
git branch --show-current
git log -1 --format="%H %s"
git worktree list --porcelain
npx.cmd vite --config scripts/qa-no-env-build.config.js --host 127.0.0.1 --port 5173 --strictPort
```

L'ultimo comando avvia il server in primo piano, fino a Ctrl+C. URL d'esempio `http://127.0.0.1:5173/ChessProfessor/`; per recuperare i progressi usare esattamente l'origin originale già usato dall'utente. Non arrestare altri server o scegliere automaticamente una porta diversa. La configurazione QA esistente evita la lettura dotenv; analisi locale, aperture e repertori non richiedono nuove credenziali. Funzioni opzionali con provider esterni non sono state configurate o verificate in questa consegna.

```powershell
npx.cmd vite build --config scripts/qa-no-env-build.config.js
npx.cmd vitest run tests/repertoire-comparison.test.js tests/repertoire-study.test.js tests/opening-recovery.test.js tests/pgn-document.test.js tests/pgn-tree-editing.test.js tests/pgn-tree-navigation.test.js tests/selected-position-analysis.test.js tests/opening-training-session.test.js tests/opening-srs.test.js tests/personal-repertoires.test.js tests/personal-training-srs.test.js
npx.cmd playwright test --config scripts/qa-repertoire-comparison.config.js --max-failures=1
npx.cmd playwright test --config scripts/qa-integrated-ux.config.js --max-failures=1
npx.cmd playwright test --config scripts/qa-personal-repertoires.config.js --grep 'create, preview RAV|personal branch|black all-line|reload preserves color|automatic review, optional|deletion requires' --max-failures=1
npx.cmd playwright test --config scripts/qa-variation-tree.config.js --grep 'imported nested RAV selection|free game mainline|old format archive' --max-failures=1
git diff --check
```

I browser QA usano contesti isolati, con porte 4176 per aperture e 4173 per partita. I casi selezionati PGN usano una sentinella Worker dove necessario; non equivalgono a nuove misure Stockfish reali. Gli script/configurazioni restano relativi alla directory del progetto. `npm.cmd` e `npx.cmd` evitano eventuali blocchi PowerShell su `.ps1`.

Non avviare indiscriminatamente `npm test`, suite browser generali, pipeline dei lotti o benchmark congelati. Il normale `npm run build`/`npm run dev` resta disponibile, ma può leggere configurazione dotenv: per il primo controllo usare i comandi sopra. Non rigenerare i cataloghi.

## Backup, recupero e residui intenzionali

Checkpoint corrente 3E–3F: `C:\Users\carlo\Documents\ChessProfessor-checkpoints\20261105-173601Z-consolidation-3e-3f`. Contiene lo snapshot iniziale con manifest SHA-256, i dieci P0 separati in `p0/files`, diff e riferimenti precedenti, bundle prima/dopo il commit, overlay documentale finale e verifiche di ripristino. Leggere `RESTORE.md`, `manifest.json`, `p0-manifest.json` e `postcommit-verification.json`. Il ripristino del solo bundle recupera il codice committato, ma **non** i dieci P0: occorre applicare anche le copie separate e verificarne i checksum. Il controllo indipendente ricostruisce entrambe le parti in una directory nuova del checkpoint.

Checkpoint precedente fino alla 3D, intatto: `C:\Users\carlo\Documents\ChessProfessor-checkpoints\20261105-120930Z-final-consolidation`. Il suo snapshot contiene 2.546 file, 292.788.626 byte, manifest SHA-256 e bundle; i relativi `RESTORE.md` e `final-verification.json` documentano quella consegna storica.

Esclusi dipendenze, build, cache e report runtime rigenerabili, puntatore `.git` e nomi sensibili. Nessuna configurazione locale ignorata necessaria è stata trovata; il solo nome `.env.example` non è stato letto/coperto come file sciolto e rimane nella storia Git. `node_modules` viene conservato dallo spostamento della worktree. Il backup non è una copia remota e non sostituisce l'esportazione dei dati browser.

Checkpoint precedenti, intatti: `20261105-113541Z-personal-repertoires-3d`, `20261104-230502Z-opening-srs-3c` e gli altri snapshot elencati nei rapporti. Ripristinare da bundle in una **directory nuova**, poi applicare soltanto i file locali necessari seguendo il manifest; non copiare un vecchio puntatore `.git` e non sovrascrivere una worktree esistente.

Restano deliberatamente esclusi dal commit e preservati byte per byte i seguenti dieci P0 preesistenti. Non includerli o pulirli automaticamente:

| File P0 | Stato Git dopo il consolidamento |
| --- | --- |
| `p0-resource-lifecycle.spec.js` | Modificato, non in staging; destinazione evidenze configurabile |
| `docs/STABILITY-CHECKPOINT-20261104.md` | Non tracciato |
| `scripts/qa-stability-checkpoint.config.js` | Non tracciato |
| `docs/data/long-mainline-return-checkpoint-20261104.json` | Non tracciato |
| `docs/data/p0-long-game-checkpoint-20261104-real.json` | Non tracciato |
| `docs/data/p0-long-game-checkpoint-20261104.json` | Non tracciato |
| `docs/data/p0-resource-lifecycle-checkpoint-20261104.json` | Non tracciato |
| `docs/data/rea-stability-checkpoint-20261104.evidence.json` | Non tracciato |
| `docs/data/rea-stability-checkpoint-20261104.png` | Non tracciato |
| `docs/data/variant-integrity-checkpoint-20261104.json` | Non tracciato |

Le evidenze `phase2a-*`, `phase2b-*`, `phase2c-*` e quelle delle aperture sono invece parte del consolidamento. `variant-integrity-checkpoint.spec.js` è incluso perché adattato alle fasi 2A/2B e usato dalle rispettive configurazioni. I rapporti storici mantengono i vecchi percorsi come provenienza, non come istruzioni operative.

## Limiti attuali

- SRS locale v1 non calibrato scientificamente; una sessione attiva e nessuna sincronizzazione/conciliazione tra schede o dispositivi.
- Storico e revisioni crescono; errori di quota sono segnalati ma non esiste eliminazione automatica o ripristino grafico dei contenuti cancellati.
- Lo storage è locale: il retry richiede che torni disponibile. `beforeunload` riduce il rischio di perdita delle modifiche in memoria ma non garantisce avvisi durante chiusure forzate, crash o senza precedente interazione; salvare o esportare prima di uscire. Nessuna conciliazione delle scritture concorrenti è stata aggiunta.
- Repertori personali: PGN singolo per documento, inizio standard, scacchi standard; massimo 200.000 byte, 3.000 nodi, 300 semimosse, 256 linee e 24 livelli RAV. Correzioni/rimozioni tramite PGN verificato; niente import collettivo di più partite.
- Grammatica PGN: costrutti non supportati rifiutati esplicitamente; nessun appiattimento silenzioso delle varianti.
- La build segnala ancora chunk oltre 500 kB. Nessun benchmark generale, audit screen reader o verifica di provider/cloud è implicito nel consolidamento.

## Collaborazione e strumenti: portabile / specifico di Codex

Regole portabili: leggere prima il codice e lo stato Git; preservare modifiche e checkpoint; riusare componenti e algoritmi; cambiare il minimo necessario; test proporzionati; browser reale per cambiamenti visivi; chiarire decisioni progettuali importanti. Non leggere `.env` o credenziali. Non cambiare corsi pubblicati, Grande V3, soglie, manifest o storia SRS senza nuova autorizzazione e una migrazione verificata. Non trattare deviazioni dal repertorio come errori scacchistici. Nessun nuovo commit, push, merge, rebase o deploy senza autorizzazione specifica.

In questa sessione Codex sono disponibili PowerShell/CLI, strumenti filesystem, Git, Vitest e Playwright con Edge headless; REA MCP è esposto ma opzionale e non è servito al consolidamento. Sono disponibili skill Ponytail Lite (modifica minima completa) e Caveman (comunicazione concisa), oltre ai ruoli nativi Luna, Sol, Astra e Astra High. Usare il principale per il lavoro ordinario; delegare soltanto compiti circoscritti con vantaggio concreto. La revisione di attribuzione dei diff è stata delegata a Sol in sola lettura.

Queste capacità dipendono dal client: skill sotto il profilo utente, strumenti MCP, autenticazione ChatGPT, routing e API dei subagenti **non sono automaticamente portabili ad Antigravity**. Nella candidata non risultano configurazioni `.codex`, `.agents` o `.vscode` versionate da trasferire. Verificare separatamente quali strumenti sono realmente esposti nel nuovo ambiente; le istruzioni non installano né selezionano un modello. Non copiare credenziali/configurazioni globali o avviare processi API per simulare ruoli mancanti. Nessuna installazione di Antigravity, Ollama, modelli o dipendenze è autorizzata da questa consegna.

## Primo avvio con Antigravity

1. Aprire **soltanto** la directory definitiva sopra indicata; leggere questo documento e i rapporti 3E/3F collegati in apertura, poi `OPENING-RECOVERY-20261104.md`, `OPENING-TRAINING-3B-20261104.md`, `OPENING-SRS-3C-20261105.md`, `OPENING-REPERTOIRES-3D-20261105.md` quando serve. Per il PGN leggere i tre rapporti `PHASE2A-*`, `PHASE2B-*`, `PHASE2C-*`. I vecchi handoff di ottobre sono storici.
2. Verificare branch, SHA e `git worktree list`; confrontarli con `postcommit-verification.json` nel checkpoint corrente. Il Git common directory deve ancora essere quello sul Desktop. Confrontare i dieci P0 con l'elenco e il manifest separato, senza pulirli.
3. Controllare versioni e strumenti già presenti; usare i comandi mirati sopra, senza reinstallare. Aprire l'URL della worktree corretta e verificare notazione RAV, «Ripassa oggi» e «I miei repertori»; HTTP 200 da solo non prova che il server serva la copia corretta.
4. Verificare che i file corrispondano ai manifest, che il bundle sia valido e che la migrazione non abbia cambiato gli altri branch. Non interpretare un vecchio rapporto come una nuova misura.
5. Primo incarico consigliato: **ricognizione in sola lettura** di stato Git, disponibilità strumenti e funzioni visibili del ciclo 3A–3F consolidato. Nessuna modifica, installazione, ricerca Stockfish o ulteriore fase. Chiedere a Carlo il successivo incarico prima di sviluppare.
