# Fase E1b — blocco di compatibilità prima delle modifiche

6 novembre 2026. Worktree permanente `C:\Users\carlo\Documents\ChessProfessor\worktrees\grande-candidate-20261030`; branch `work/grande-candidate-20261030`; HEAD `111fb27b1d8157934a22ac6c2897516bbeab5314`.

**Esito: 0/5 percorsi modificati, E1b non completata.** L'autorizzazione alle sequenze protette è esplicita, ma il controllo richiesto sulla conservazione di sessioni e SRS ha riprodotto un'incompatibilità su tutti e cinque i casi. Applicato il vincolo dell'incarico: «Se una modifica mette a rischio i dati esistenti, fermati su quel caso e documenta il problema». Nessuna migrazione, modifica allo scheduler, nuovo ID, alterazione di hash o aggiramento dei gate.

## Verifica preliminare e checkpoint

Letti i rapporti [E](OPENING-EXPERIENCE-E-20261106.md) ed [E1](OPENING-EXPERIENCE-E1-20261106.md), senza ripetere l'audit delle 309 linee. Confermati branch/HEAD e modifiche locali A–E1; preservati tutti i file precedenti e i dieci P0. Consultata la procedura editoriale esistente: il wrapper della pipeline resta assente nel checkout; nessun builder o collector congelato è stato rilanciato.

Checkpoint iniziale verificato:

`C:\Users\carlo\Documents\ChessProfessor-checkpoints\20261105-235314Z-e1b-initial`

Contiene 2588 file di lavoro (293.141.746 byte), manifest SHA-256, P0 anche in area distinta, tutti i riferimenti/storia Git nel bundle verificato e un ripristino indipendente con overlay dei file non committati. Include già il nuovo test diagnostico; precede qualsiasi ipotetica modifica delle sequenze, che non è avvenuta.

Il primo tentativo di checkpoint non aveva superato il confronto dello stato Git perché `.env.example` era intenzionalmente escluso dalla copia dei file; non è stato considerato valido. Il checkpoint sopra supera il confronto al netto della sola esclusione documentata. Nessun checkpoint precedente è stato modificato o cancellato.

## Perché non è sicuro estendere gli stessi ID oggi

1. `courseRevision` serializza l'intero oggetto di un corso pubblicato; `routeKey` serializza ID e sequenza completa (`src/lib/openingTrainingSession.js:7`). Aggiungere anche una sola mossa cambia entrambe le identità. Può bastare anche un cambiamento di metadati.
2. `validateOpeningSession` richiede corrispondenza esatta di revisione e routeKey (`openingTrainingSession.js:67`). Una sessione precedente diventa non recuperabile. Anche il curriculum può diventare incompatibile se contiene fra i corsi completati una revisione cambiata, pur avendo attivo un altro percorso.
3. `dueOpeningItems` filtra per revisione e routeKey esatti (`src/lib/openingSrs.js:104`); anche il conteggio UI richiede la revisione corrente. **I vecchi ripassi spariscono dalle liste operative**, pur restando memorizzati.
4. Un nuovo ripasso dello stesso ID/colore/startPly riusa la stessa chiave della scheda; la revisione differente fa ripartire la programmazione anziché proseguire i precedenti intervalli/repetizioni (`openingSrs.js:40`). Le review storiche restano nei dati, quindi non si tratta di cancellazione dei loro byte: il problema è continuità e accessibilità del ripasso.

### Prova riproducibile

Il nuovo test `tests/opening-e1b-compatibility.test.js` riproduce ciascuna posizione finale e considera **tutte le 18 risposte legali disponibili complessivamente**, per entrambi i colori delle sessioni/schede. Ogni estensione è costruita soltanto in memoria come prova di compatibilità, non come proposta scacchistica.

Per ogni risposta: la sessione prima valida viene rifiutata con il corso esteso; la scheda prima dovuta non compare più fra i ripassi; dopo una review della nuova revisione le ripetizioni ripartono da 1 invece di proseguire da 2. I dati sintetici iniziali non vengono mutati. Il controllo non dipende dalla selezione di una particolare risposta e non sceglie la prima mossa legale.

La revisione indipendente del codice conferma che non esiste una compatibilità per estensioni già pronta da riutilizzare mantenendo gli stessi ID e lo scheduler invariato. Il sistema supporta invece corsi aggiuntivi con nuovi ID/prefissi condivisi; questa possibilità violerebbe qui il vincolo di conservare gli ID e non espandere la biblioteca, quindi non è stata implementata.

## Stato separato dei cinque casi

Tutte le posizioni originali sono legali, sotto scacco ma non matto/game-over. Il motivo del termine è già verificato in E1: `targetPlies:32`, senza endpoint didattico dichiarato. Nessun aumento globale del limite è stato effettuato.

Le risposte elencate sotto sono **soltanto legali**, in SAN, senza graduatoria di forza, approvazione teorica o scelta di continuazione:

| Percorso | Ultima coppia originale | Risposte legali | Stato E1b |
| --- | --- | --- | --- |
| `sicilian:richter-rauzer` | 16.Qg4 Bxg5+ | Qxg5, Qf4, hxg5, Kb1, Rd2 | Bloccato dalla revisione. Resta da scegliere come insegnare la risposta allo scacco sulla diagonale g5–c1. |
| `scotch:steinitz` | 16.Qxe2 Rxe2+ | Kxe2, Kd1 | Bloccato dalla revisione. Resta da revisionare la liquidazione; catturare la donna non basta a descriverne il bilancio definitivo. |
| `kings-gambit:falkbeer` | 16.Nc4 Qd5+ | Nd2, Qd3, Qd2, Bd2, Kc2 | Bloccato dalla revisione. Resta da scegliere fra parate significativamente diverse e chiarire il contemporaneo attacco al cavallo c4. |
| `owen:english-e4` | 16.Nxe6 Qxg3+ | Kd2, Ke2, Kf1 | Bloccato dalla revisione. Resta da valutare la sicurezza del re e la tensione sui bersagli del cavallo e6. |
| `open-games:elephant` | 16.Ke2 Qxd1+ | Kd3, Kxd1, Rxd1 | Bloccato dalla revisione. Resta da confrontare le ricatture e la liquidazione, senza chiamare vittoria della donna la cattura mostrata. |

Nessuna nuova continuazione è stata scelta, nessuna nuova spiegazione inserita. Non è stata ripresentata la mera legalità come affidabilità teorica. Non sono state avviate ricerche Stockfish: il blocco di compatibilità precede l'utilità di nuove ricerche sulle mosse da pubblicare.

Per sbloccare occorre una decisione esplicita su **conservazione/riapertura delle revisioni precedenti o migrazione versionata**, senza trasferire automaticamente esiti acquisiti su 32 semimosse a mosse mai studiate. Non è stato introdotto tale sistema come modifica implicita a E1b. In alternativa servirebbe autorizzare una soluzione additiva con nuovi ID, oggi fuori dal perimetro. Nessuna fase E2 avviata.

## Verifiche realmente eseguite

- **67 unitari passati, quattro file:** dieci nuovi casi sul blocco di compatibilità e 57 controlli esistenti su sessioni, SRS, identità dei 309 corsi/esercizi e contenuti congelati. Non certificano continuazioni nuove, che non esistono.
- **12 browser passati**, Edge isolato: tutti e cinque i finali originali a 1497×900 e 390×844, completamento e reload dello storico/SRS invariati; due fixture deliberatamente incompatibili per mostrare sessione non recuperabile e ripasso non disponibile, con dati ancora memorizzati. Sono verifiche della versione storica e del blocco, **non collaudo di percorsi corretti**.
- **Build passata**, no-env, 197 moduli, 6,70 s; avviso noto sui chunk oltre 500 kB conservato. Nessuna modifica alle soglie o al bundle per eliminare il solo avviso.
- Suite generale e nuove ricerche motore non eseguite. Nessun progresso personale usato per i test; nessuna scrittura agli storage dell'utente.

```powershell
npx.cmd vitest run tests/opening-e1b-compatibility.test.js tests/opening-training-session.test.js tests/opening-srs.test.js tests/opening-recovery.test.js
npx.cmd playwright test --config scripts/qa-opening-e1b.config.js
npx.cmd vite build --config scripts/qa-no-env-build.config.js
```

## File aggiunti e conservazione

Solo diagnostica e rapporto:

- `tests/opening-e1b-compatibility.test.js`.
- `opening-e1b.spec.js`.
- `scripts/qa-opening-e1b.config.js`.
- Questo rapporto.

Nessun file applicativo preesistente modificato, nessun cambio ai 309 corsi o esercizi/ID, preferiti, progressi, repertori personali o storico. Nessun cambiamento a Grande V3, classificatore, motori, PGN/RAV o scheduler. Nessun commit, push, merge, rebase o deploy; indice Git vuoto, branch e HEAD invariati. I file P0 restano uno modificato e nove non tracciati, identici per SHA-256 al manifest protetto.

Checkpoint finale previsto e verificato prima della chiusura della sessione:

`C:\Users\carlo\Documents\ChessProfessor-checkpoints\20261105-235656Z-e1b-final`

Contenuto e ripristino: manifest SHA-256, snapshot dei file versionati e locali non ignorati, dieci P0 anche separati, bundle Git verificato, clone indipendente dal bundle e applicazione esplicita dell'overlay non committato. L'esito definitivo è in `verification.json` del checkpoint. `.env*`, credenziali/chiavi e directory ignorate (`node_modules`, `dist`, `.cache`) sono esclusi dalla copia di lavoro e documentati in `excluded.json`; il template `.env.example` resta recuperabile dalla storia Git, senza essere letto in questa sessione. Nessuna prova congelata rigenerata.

## Spegnimento: non programmato

Il comando richiesto è `shutdown.exe /s /t 120`. La [documentazione Microsoft](https://learn.microsoft.com/en-us/windows-server/administration/windows-commands/shutdown) specifica che con un timeout maggiore di zero `/f` è implicito, anche senza scriverlo: può forzare applicazioni e perdere dati non salvati.

Controllate finestre e schede dell'editor con la skill Computer Use, senza salvare o chiudere documenti. Non è stata osservata una scheda di file testuale sporca; resta aperta la webview dell'app. L'osservazione delle schede non certifica l'assenza di qualunque stato volatile interno alla webview. La prima interazione di selezione è stata rifiutata perché la finestra non era attiva; dopo attivazione è stata eseguita soltanto la selezione della scheda, senza mosse o modifiche nell'app.

**PC lasciato acceso:** E1b è bloccata dal controllo sulla conservazione dei dati; le condizioni richieste per la chiusura automatica non sono tutte soddisfatte. Non è stato sostituito il comando con uno spegnimento forzato o una diversa automazione. Nessun `shutdown` eseguito o pianificato. Test e build sono terminati prima del backup finale; nessuna applicazione dell'utente è stata chiusa.
