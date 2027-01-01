# Fase 3D — repertori personali, allenamento e SRS

Intervento del 5 novembre 2026, esclusivamente in `C:\Users\carlo\AppData\Local\Temp\chessprofessor-grande-candidate-20261030`, branch `work/grande-candidate-20261030`, HEAD `808c0aa2a924af52322b1feb48788b0f8fa125e6`. Conservate modifiche e file non tracciati preesistenti. Nessun commit, push, deploy, merge o ricerca Stockfish.

Stato: **3D.0, 3D.1, 3D.2, 3D.3, 3D.4 e 3D.5 completate nel perimetro e con i limiti espliciti sotto riportati.**

## 3D.0 — sicurezza e progetto

Consultati i rapporti recovery, 3B, 3C e la roadmap tecnica; verificati i sorgenti effettivi. Baseline prima delle modifiche: 70 test mirati passati, inclusi 309 corsi, 309 esercizi, 48 percorsi siciliani, firme storiche, sessioni, SRS e inserimento RAV.

Checkpoint esterno nuovo: `C:\Users\carlo\Documents\ChessProfessor-checkpoints\20261105-113541Z-personal-repertoires-3d`. Copiati e confrontati SHA-256 **2.538 file, 292.707.292 byte**; bundle di tutti i riferimenti Git verificato. Inclusi manifest, HEAD, branch, stato completo e diff binario. Esclusi metadati Git, dipendenze, output ricostruibili, symlink e `.env*`, senza leggerli. Checkpoint precedenti intatti.

Architettura: PGN originale come fonte del contenuto personale; AST e indici di navigazione esistenti come viste derivate; adattatore in journey per il motore 3B e calendario 3C. Corsi pubblicati, contenuti personali e tentativi/SRS restano distinti. Nessun nuovo parser, renderer della notazione, algoritmo SRS, archivio partite o servizio remoto.

## 3D.1 — dati e persistenza

Chiave locale separata `chessprofessor.personal-repertoires.v1`, schema versione 1. Ogni repertorio ha UUID, nome, colore, date, revisione e documenti. Ogni documento conserva PGN esatto, UUID, provenienza (`library`, `manual`, `pgn`), revisione, percorsi identificati e snapshot precedenti. Le linee derivano dai percorsi SAN completi, mai dalla sola FEN o dalla posizione nell'elenco. Le date dei cambiamenti non retrocedono se l'orologio di sistema viene spostato indietro.

Le operazioni sono immutabili. Identità e revisione delle sequenze identiche restano stabili anche dopo rinomina, commenti o riordino dei rami. Un percorso cambiato riceve un nuovo UUID e la revisione del documento; quello precedente resta nello storico, senza corrispondenze dedotte per posizione o FEN. Eliminazioni con conferma e marcatore `deletedAt`: nessuna rimozione fisica di contenuti o storico. Le versioni eliminate non sono allenabili.

Validazione su caricamento e scrittura: schema, UUID univoci e proprietari, date, revisioni, provenienza, PGN legale e corrispondenza delle linee. Non esiste un precedente schema di repertori da migrare: versioni sconosciute o dati corrotti sono conservati senza sovrascrittura e bloccano le modifiche. Errori di quota/storage mantengono le modifiche in memoria con avviso ed esportazione disponibile. Le chiavi 3B/3C restano compatibili.

## 3D.2 — creazione, editor e PGN

«I miei repertori» si apre dalla pagina dei corsi. Supporta più repertori, nome/colore modificabili e cancellazione confermata. La selezione multipla dalla biblioteca conserva le sequenze e il riferimento alla revisione sorgente; copie già presenti non vengono aggiunte. I moduli editoriali non cambiano.

La scacchiera personale riusa `addPgnLine`, `indexPgnTree`, `nextTreeNode` e la stessa `NotationLine` dell'analisi. Drag, tocco o SAN validati da Chess; promozione selezionabile. Selezione della notazione e controlli di navigazione seguono il ramo scelto. Le nuove mosse aggiungono alternative senza rimuovere i fratelli. Correzioni, rimozioni e annotazioni si effettuano nel PGN del documento, con verifica dell'anteprima prima del salvataggio esplicito. Stato non salvato, conferma delle uscite interne e protezione del reload tramite `beforeunload`.

Importazione da testo/file locale: prima anteprima navigabile, poi salvataggio. Mainline, RAV annidate, commenti, NAG, suffissi e intestazioni supportati restano nel sorgente originale. Export per documento scarica quel sorgente; i test ne verificano uguaglianza e round-trip strutturale. L'archivio delle partite non viene usato.

Limiti espliciti: un PGN per documento, posizione iniziale standard, scacchi standard; altri casi vengono rifiutati. Massimo 200.000 byte, 3.000 nodi, 300 semimosse per percorso, 256 linee e 24 livelli RAV. Non si appiattiscono i rami per aggirare questi limiti. Si possono conservare più documenti nello stesso repertorio.

## 3D.3 — allenamento

L'adattatore `repertoireCourses` espone i percorsi personali al flusso 3B esistente. Avvio su una linea o su tutte, dal colore scelto. Rami e risposte sono deterministici: linea selezionata e ordine salvato; nessuna richiesta Lichess per ordinare le risposte personali. Tutte le linee vengono proposte, anche quelle con prefisso condiviso. Per i percorsi personali il passaggio successivo riparte dall'inizio: il completamento non attribuisce uno studio integrale a un semplice checkpoint.

Le alternative valide del repertorio vengono seguite e riconosciute senza registrarle come errore o deviazione. Mosse illegali bloccate senza eventi; mosse legali esterne conservate come deviazioni didattiche. Indizi/soluzione e risultati autonomi/assistiti riusano i dati oggettivi 3B. Una linea senza mosse del colore scelto non può avviare una falsa sessione, anche tramite le Opzioni. Avviare un altro allenamento chiede conferma se sostituisce un tentativo interrotto.

Snapshot, UUID del tentativo, posizione, aiuti e curriculum usano la chiave 3B esistente. Rinomina e riordino compatibili permettono la ripresa; percorsi cambiati/eliminati rendono lo snapshot non recuperabile, lasciandolo conservato. Esplorazione personale e analisi della partita non avanzano il tentativo.

## 3D.4 — calendario e storico

Stesso scheduler e interfaccia 3C, nessuna modifica a `openingSrs.js`: Facile 1/3/7/14/30/60/90 giorni; Difficile dimezza con minimo uno; Da ripetere riparte da uno. Proposta automatica, correzione facoltativa, dati oggettivi distinti e deduplica tramite UUID anche dopo reload. «Ripassa oggi» riunisce corsi pubblicati e versioni personali compatibili, avviando la linea esatta.

ID di allenamento personale `personal:<UUID linea>:r<revisione>`. La revisione usata dal validatore 3B/SRS contiene soltanto identità, famiglia, mosse e revisione della linea: rinominare non azzera la memoria. Nuove sequenze non ereditano progressi. Record storici di versioni rimosse rimangono nel registro 3B e SRS; il calendario non li associa automaticamente ad altri contenuti e non li ripropone come attuali.

## 3D.5 — verifiche

Risultati effettivamente osservati:

- **113 test unitari, otto file, unica esecuzione finale passata (6,23 s)**: modello personale 11, integrazione personale/3B/SRS 4, scheduler 10, sessioni 20, integrità recovery 27, parser 24, modifica RAV 13, navigazione PGN 4. Coprono anche trasposizioni distinte, dati corrotti/versioni sconosciute, rollback dell'orologio, sequenze immutate, revisioni nuove, cancellazioni e storico, vecchi progressi e convivenza dei calendari.
- **29 test browser, unica esecuzione finale passata (3,3 minuti)**: 10 personali, 11 regressioni 3B e 8 regressioni 3C. Chromium/Edge headless con contesti isolati, desktop 1497×871 e mobile 390×844. Import testo/file, anteprima, export reale scaricato e confrontato, biblioteca multipla/deduplica, modifica e salvataggio, conferme, reload, due colori, tutti i rami col Nero, alternativa personale riconosciuta, aiuti, deviazioni, illegali senza statistiche, calendario/correzioni/deduplica, invalidazione di contenuti eliminati e fallimento dello storage. Il Worker è vietato nei test: nessuna ricerca motore. Regressione 3B conferma indipendenza da partita, RAV e archivio.
- **Layout**: nessun overflow nei flussi personali misurati; verificate dimensioni, forma e limiti orizzontali di tutte le 64 case su entrambi i viewport. Screenshot dell'editor ispezionati visivamente in `.cache/personal-repertoire-editor-{1497,390}.png`.
- **Build finale passata (8,85 s)** con configurazione senza dotenv. Restano gli avvisi preesistenti sui chunk sopra 500 kB; modulo aperture circa 1.135,19 kB, bundle principale 828,53 kB. Nessuna nuova dipendenza.
- **Integrità rispetto al checkpoint**: 2.534 file preesistenti identici, soltanto i quattro sorgenti indicati sotto modificati, nessun file mancante. Tutte le copie del checkpoint ricontrollate SHA-256 senza differenze. Corsi/esercizi e firme storiche, parser/editor PGN, archivio, scheduler, Grande V3, soglie, motore e worker invariati. `git diff --check` passato.

Le esecuzioni preliminari non sono sommate ai risultati finali. Una prima verifica aveva rilevato una modifica non necessaria alla firma di `openingJourneys.js`: rimossa ripristinando esattamente i byte del checkpoint, senza toccare i valori attesi. I browser hanno poi evidenziato la data retrocessa dopo un cambio d'orologio; risolta nel modello e coperta da regressione. La revisione mirata ha individuato il bypass del controllo colore nelle Opzioni; guardia centralizzata e regressione browser passata. Il cambio tra percorsi personali col Nero usa sempre la stessa semimossa iniziale del lancio diretto, evitando schede distinte per un identico percorso integrale.

Comandi riproducibili dalla worktree:

```text
npx.cmd vitest run tests/personal-repertoires.test.js tests/personal-training-srs.test.js tests/opening-srs.test.js tests/opening-training-session.test.js tests/opening-recovery.test.js tests/pgn-document.test.js tests/pgn-tree-editing.test.js tests/pgn-tree-navigation.test.js
npx.cmd playwright test --config scripts/qa-personal-repertoires.config.js --max-failures=1
npx.cmd vite build --config scripts/qa-no-env-build.config.js
git diff --check
```

## File dell'intervento

Modificati: `src/components/OpeningLibrary.jsx`, `src/components/OpeningBranchPanel.jsx`, `src/components/MoveList.jsx` (solo export del renderer condiviso), `src/lib/openingTrainingSession.js` (revisione personale canonica).

Aggiunti: `src/lib/personalRepertoires.js`, `src/components/PersonalRepertoires.jsx`, `src/personal-repertoires.css`, `tests/personal-repertoires.test.js`, `tests/personal-training-srs.test.js`, `personal-repertoires.spec.js`, `scripts/qa-personal-repertoires.config.js` e questo rapporto.

## Limiti operativi

Storage locale, una sessione attiva, nessuna sincronizzazione o gestione dei conflitti tra schede. Revisioni e storico crescono senza eliminazioni automatiche e possono raggiungere la quota del browser. I PGN esportano il contenuto, non costituiscono un backup dei progressi SRS. Non sono aggiunti ripristino grafico delle versioni eliminate, editing strutturale tramite trascinamento della notazione o import collettivo di più partite. Nessuna adattività avanzata avviata.

Non eseguiti suite generale del repository, benchmark estesi, stress fino all'esaurimento reale della quota, audit screen reader o browser diversi da Chromium/Edge. Il fallimento di scrittura è stato simulato nel browser. REA non necessario per questo intervento.
