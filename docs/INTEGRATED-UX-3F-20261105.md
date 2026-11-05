# Fase 3F — collaudo integrato e audit UX

Worktree: `C:\Users\carlo\Documents\ChessProfessor\worktrees\grande-candidate-20261030`; branch `work/grande-candidate-20261030`; HEAD `71709a1b1d89354e76e637b540b78263649528cb`. Lavoro 3E non committato e dieci residui P0 iniziali identificati e preservati. Nessuna nuova funzionalità o dipendenza, ricerca Stockfish, commit, push, merge o deploy. Applicato soltanto il fix dello storage fallito autorizzato esplicitamente dopo la prima consegna.

**Esito:** flusso ordinario completato su desktop/mobile; rischio riproducibile con storage non disponibile corretto dopo la conferma esplicita dell'utente. Protezione e retry ricollaudati nel browser; nessun difetto confermato resta aperto nel perimetro provato. Restano i limiti e i suggerimenti UX distinti sotto.

## Sicurezza

Verificato il checkpoint `C:\Users\carlo\Documents\ChessProfessor-checkpoints\20261105-131526Z-game-repertoire-3e`: 2.547 file confrontati SHA-256, bundle valido, nessuna alterazione del checkpoint. Creato prima delle prove un ulteriore snapshot dello stato 3E corrente: `C:\Users\carlo\Documents\ChessProfessor-checkpoints\20261105-164332Z-integrated-ux-3f`, 2.557 file e 292.894.466 byte, checksum delle copie e bundle verificati. Esclusi dipendenze/build/cache, puntatore Git e nomi `.env*`, senza leggerli. Nessun dato del profilo browser personale letto o modificato.

## Flussi effettivamente eseguiti

Browser Edge/Chromium headless, profili isolati, dati creati dalla UI e orologio controllato. Il percorso principale non precarica repertori o progressi:

1. Creazione di un repertorio; inserimento manuale `e4 e5 Nf3 Nc6`; aggiunta del ramo `e4 c5 Nf3 d6` dalla scacchiera, senza perdere la prima linea.
2. Importazione con anteprima di un secondo documento con quattro percorsi e RAV annidate; salvataggio, reload e riapertura. Verificati PGN esatto, sei percorsi totali e identità della linea manuale iniziale.
3. Completamento autonomo della prima linea; allenamento assistito dell'alternativa con interruzione/reload/ripresa. Indizio relativo al cavallo `g1` verificato prima e dopo reload, insieme alla FEN e al tentativo. Risultati distinti e due soli eventi SRS.
4. Partita con risposta avversaria fuori preparazione, senza proposta impropria; ordine trasposto `g3 d5 Nf3 Nf6` riconosciuto contro `Nf3 d5 g3 Nf6`; partita con RAV analitica e deviazione propria `Bc4` confrontata sulla sola mainline.
5. Navigazione alla posizione della deviazione; conferma esplicita della continuazione; esercizio mirato, completamento effettivo e terzo evento SRS. Reload senza duplicazioni.
6. Cambio giorno e avvio della variante esatta da «Ripassa oggi»; eliminazione confermata del documento di origine. Lo storico SRS resta identico, l'esercizio diventa non disponibile e il documento PGN con le altre RAV resta intatto.

Flusso ripetuto a **1497×871** e **390×844**. Verificate tutte le 64 case nelle scacchiere personale e di analisi, assenza di overflow ed errori JS nei flussi. Le verifiche non costituiscono uno studio di usabilità con partecipanti.

## Problemi confermati, per priorità

### P1 — modifiche solo in memoria senza protezione al reload: corretto e ricollaudato

Riproduzione: salvare `e4 e5`; bloccare `localStorage.setItem` per la sola chiave dei repertori; aggiungere `Nf3` e premere «Salva modifiche». Compare correttamente l'avviso di storage, ma `saveDocument` marca come salvata la copia in memoria. `dirty` diventa falso e il listener `beforeunload` viene rimosso. Il probe DOM conferma l'assenza del blocco; dopo reload rimane `e4 e5`, mentre la modifica non persistita scompare. I dati già salvati non sono stati cancellati: si perde il lavoro rimasto soltanto in memoria.

Evidenze: `PersonalRepertoires.jsx`, `saveDocument`/`dirty`; `useRepertoireWorkspace.js`, ramo di scrittura fallita. Nella prima consegna il test di caratterizzazione verificava l'esistenza del difetto: quel risultato positivo **non significava che il problema fosse risolto**. Dopo l'autorizzazione il caso è stato trasformato in una regressione che richiede la protezione, il retry e la conservazione della modifica dopo reload.

Prima del fix è stata riprodotta nel browser anche la conferma di un esercizio fallita: nessun dato persistito e `beforeunload` non bloccato. Il nuovo test di regressione è fallito esattamente su questa assenza di protezione, prima di modificare il codice applicativo.

Il punto 5 della richiesta imponeva di fermarsi davanti a rischi per i dati. L'utente ha poi risposto «Sì, applica e ricollauda il fix circoscritto». Modifiche applicate: `useRepertoireWorkspace` mantiene un listener `beforeunload` mentre uno dei due archivi ha una scrittura fallita; l'editor conserva lo stato non salvato e il pulsante Salva attivo; due pulsanti globali permettono il retry dello stato corrente di repertori/allenamenti anche dopo la navigazione. Il retry scrive la stessa copia in memoria senza creare revisioni o eventi SRS. Gli errori iniziali di lettura restano in sola lettura e non abilitano il retry. Nessuna modifica a formati, storico o sincronizzazione.

Ricollaudo reale: il tentativo di reload mostra il dialogo nativo `beforeunload`; annullandolo si conserva la sessione. Ripristinato lo storage, il retry PGN persiste `Nf3`, con un solo documento e una sola nuova revisione; dopo reload la modifica è presente. Conferma e revoca di un esercizio fallite sono riprovabili dalla biblioteca: stessa identità, nessun duplicato, stato corretto dopo reload e archivi SRS senza item/review. La protezione si disattiva dopo la persistenza riuscita. Il browser può comunque ignorare gli avvisi in chiusure forzate o senza interazione precedente: il listener non sostituisce lo storage.

### P3 — descrizione dell'identità della partita nella relazione 3E: corretto documentalmente

Il rapporto descriveva ancora il riuso dell'identità dell'intero PGN per gli import non salvati. Il codice già esistente usa invece intestazioni ordinate, posizione iniziale, risultato e mainline, ignorando commenti/RAV. Precisato il paragrafo, senza modificare l'algoritmo o i dati. Il test unitario della stabilità dopo aggiunte analitiche è passato nel gruppo dei 165.

## UX: osservazioni e suggerimenti non applicati

- Accesso «I miei repertori», creazione, aggiunta manuale/import, «Allena linea», confronto, «Aggiungi all'allenamento»/«Ignora proposta», lista confermati e «Ripassa oggi» sono raggiungibili e funzionali nell'intero percorso. Il punto di deviazione e la conferma sono in evidenza; nessuna riprogettazione necessaria per completare i compiti provati.
- Il placeholder manuale mescola `Cf3` e `Nf3`: possibile ambiguità editoriale per chi non conosce la SAN internazionale. Suggerimento a bassa priorità, non modifica applicata e non classificato come difetto del motore delle regole.
- Creazione e rinomina/colore sono contemporaneamente visibili; su mobile aumentano lo scorrimento. Un'eventuale semplificazione richiede una scelta UX: non sono stati rimossi controlli.
- La conservazione delle selezioni del confronto quando si cambia colore/partita emerge dal codice; non è stata presentata come regressione o errore di dati senza una prova di comportamento scorretto.

## Stabilità e limiti del modello locale

Navigazione mirata su un **prefisso derivato** di 87 semimosse e un ramo, non sul PGN originale dell'incidente storico: 240 keydown attendibili, **zero `Chess.move` durante la navigazione**, 221 frame campionati, gap massimo rAF **72,3 ms**, long task massimo **72 ms**, nessun errore JS e FEN finali corrette. Non si dichiarano 60 fps costanti o prestazioni garantite per archivi massivi. Nessun effetto misurato giustifica modifiche ai chunk solo per l'avviso di dimensione.

Il modello già documentato non sincronizza o concilia modifiche tra schede. Il probe a due tab controlla soltanto che, dopo un aggiornamento dal primo, il secondo legga il nuovo valore nello storage ma mantenga la vecchia vista in memoria. Non tenta una scrittura dalla vista obsoleta e non certifica protezione da sovrascritture concorrenti. Nessuna estensione architetturale è stata introdotta.

## Verifiche e riproduzione

- Unitari dopo il fix: **165 passed**, 11 file, 5,06 s, stessi controlli mirati di confronto/selezioni, repertori, sessioni/SRS, PGN/RAV, navigazione e integrità dei 309 corsi/esercizi. Non è la suite generale.
- Browser: percorso completo desktop/mobile e probe dello storage eseguiti insieme nella prima sessione: 3 passed, 43,5 s, con il terzo caso che riproduce il difetto P1. Il gruppo finale desktop/mobile con controllo dell'indizio e probe non distruttivo a due tab risulta passato (3 casi; `.last-run.json`: `passed`, nessun test fallito). Le ripetizioni non sono sommate come nuovi casi.
- Browser dopo il fix: i due percorsi completi desktop/mobile e il retry PGN sono passati nella stessa esecuzione; il caso conferma/revoca si era fermato su un'asserzione errata del test (attendeva chiave SRS assente anziché archivio vuoto). Corretta solo l'asserzione, conferma/revoca è passata separatamente: 1 passed, 17,2 s. In precedenza sono stati corretti anche il selettore degli avvisi, la navigazione alla lista confermati e il timeout Playwright dopo l'annullamento del reload; nessuno di questi arresti è conteggiato come prova positiva o nuova correzione applicativa. Non si descrivono tali esecuzioni come un'unica suite tutta verde.
- Ultimo gruppo mirato dopo la correzione del test: **3 passed, 31,5 s**, insieme retry PGN dal pulsante globale, conferma/revoca con storage fallito e limite delle due schede. Il pulsante dell'editor era stato a sua volta ricollaudato nel precedente caso PGN passato. Nessuna modifica applicativa tra questi gruppi; i percorsi desktop/mobile già passati non sono stati rilanciati ulteriormente.
- Navigazione: caso preesistente mirato, 1 passed, 12,0 s. Evidenza nuova in `.cache/phase3f-navigation-87-20261104.json`; nessuna sovrascrittura delle evidenze storiche `phase2b-*`.
- Build dopo il fix: passata, 5,54 s; resta l'avviso sui chunk oltre 500 kB. Nessuna modifica al bundling.

```text
npx.cmd playwright test --config scripts/qa-integrated-ux.config.js --max-failures=1
npx.cmd playwright test --config scripts/qa-integrated-ux.config.js --grep "unseeded|second tab" --max-failures=1
npx.cmd playwright test --config scripts/qa-integrated-ux.config.js --grep "failed|second tab" --max-failures=1
npx.cmd playwright test --config .cache/qa-3f-navigation.config.mjs --grep "derived 87-ply mainline" --max-failures=1
npx.cmd vitest run tests/repertoire-comparison.test.js tests/repertoire-study.test.js tests/opening-recovery.test.js tests/personal-repertoires.test.js tests/personal-training-srs.test.js tests/opening-training-session.test.js tests/opening-srs.test.js tests/pgn-document.test.js tests/pgn-tree-editing.test.js tests/pgn-tree-navigation.test.js tests/selected-position-analysis.test.js
npx.cmd vite build --config scripts/qa-no-env-build.config.js
```

La configurazione runtime ignorata di navigazione riusa `playwright.config.js`, seleziona `variation-tree.spec.js` e cambia soltanto la destinazione delle evidenze verso `.cache`: il test esistente viene riusato senza modificarne il sorgente. Gli screenshot e i risultati runtime restano nella cache locale.

## Stato Git e file della sola 3F

File della sola 3F: aggiunti `integrated-ux.spec.js`, `scripts/qa-integrated-ux.config.js` e questo rapporto; precisato il paragrafo sull'identità nel rapporto 3E. Il fix autorizzato tocca soltanto `src/lib/useRepertoireWorkspace.js`, `src/components/PersonalRepertoires.jsx` e il punto di composizione in `src/App.jsx`, preservando le modifiche preesistenti. I dieci P0 restano nel worktree e non sono stati committati. Nessuna fase successiva avviata.

Il confronto SHA-256 finale dei 2.557 file dello snapshot pre-3F non rileva file mancanti e conferma come uniche differenze quel rapporto e i tre file applicativi elencati sopra. Tutti gli altri file preesistenti, inclusi i dieci P0, sono identici byte per byte. Indice Git vuoto, HEAD e riferimenti dei branch invariati.
