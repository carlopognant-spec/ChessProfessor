# Fase E1 — correzioni didattiche circoscritte

6 novembre 2026. Worktree `C:\Users\carlo\Documents\ChessProfessor\worktrees\grande-candidate-20261030`; branch `work/grande-candidate-20261030`; HEAD invariato `111fb27b1d8157934a22ac6c2897516bbeab5314`.

Riferimento: [audit E](OPENING-EXPERIENCE-E-20261106.md). Corretti quesiti specifici e duplicazione degli indizi, senza espansione della biblioteca o riscrittura del generatore. I cinque finali sotto scacco sono stati riesaminati separatamente e restano aperti per una decisione sui contenuti. Nessuna fase E2 avviata.

## Domande corrette

Rigiocate le sequenze esatte: `caro:advance` richiede **13…Rc8**, torre a8→c8, indice 25; `caro:panov` richiede **14…Rc8**, stessa torre e destinazione, indice 27. In entrambe le posizioni la torre sostiene il cavallo nero c6 attraverso c7 libera; il cavallo le impedisce di agire lungo tutta la colonna. I contesti restano distinti e le note non sono condivise solo perché coincidono mossa o FEN.

La domanda sui «collegamenti verso c6» è sostituita con:

- **Avanzata:** «Il centro è chiuso dai pedoni d4 ed e5. Come prepari una torre sulla colonna c, rimasta senza pedoni, tenendo conto del tuo cavallo che la occupa?»
- **Panov:** «Il Bianco prepara le torri al centro. Quale colonna senza pedoni puoi occupare con una torre, anche se il tuo cavallo ne blocca ancora la parte avanzata?»

La SAN non viene anticipata. L'indizio facoltativo identifica la torre a8; la soluzione esplicita rimane al secondo livello. Dopo la mossa la nota chiarisce sia l'attivazione della torre sia l'ostacolo del cavallo.

Esaminate tutte le **62 domande** dei due percorsi pilota, per entrambi i colori al tratto. Sono stati selezionati soltanto altri dieci passaggi con obiettivo poco chiaro o pressione descritta senza contesto. Non è stato rimpiazzato tutto il coaching automatico.

| Percorso | Indici a base zero / mosse | Chiarimento introdotto |
| --- | --- | --- |
| `caro:panov` | 19 / 10…Be7 | Fine dell'inchiodatura dopo l'arrocco bianco e sostegno al successivo rientro del cavallo in f6. |
| `caro:panov` | 26 / 14.Qe2 | Liberare d1 per la torre e sostenere gli alfieri centrali. |
| `caro:panov` | 29 / 15…Qc7 | Collegare le torri liberando d8; h2 è controllato ma difeso, non un guadagno già dimostrato. |
| `italian:two-knights` | 4 / 3.Bc4 | Sviluppo e pressione su f7, ancora difeso dal re. |
| `italian:two-knights` | 16–17 / 9.Ng5 Qd5 | Attacco all'alfiere centrale e controgioco della donna contro il cavallo g5. |
| `italian:two-knights` | 19 / 10…Qf5 | Donna attaccata dal cavallo c3: spostarla mantenendo pressione sul cavallo g5, invece di «rinforzare d5» senza bersaglio esplicitato. |
| `italian:two-knights` | 23 / 12…Qe5 | Rispondere all'attacco del pedone g4 alla donna, continuando a controllare e4; non «rinforzare f5», casa appena lasciata. |
| `italian:two-knights` | 24–25 / 13.Nxe6 fxe6 | Cambio dell'alfiere per il cavallo e ricattura del pedone f7, collegati al seguito già esistente del pedone f6. |

Totale: **12 note di singola mossa aggiunte**, comprese le due Tc8, con domanda e spiegazione successiva. Il modulo contiene ora 44 note: 23 nell'Italiana, 20 nel Panov, una nell'Avanzata. Le **32 note D sono conservate senza alterazioni**. Si tratta di tre corsi già esistenti, non di nuovi percorsi o esercizi.

Riutilizzato il collegamento editoriale della fase D: ID, intera sequenza SAN, colore, FEN prima/dopo. Nessuna modifica agli oggetti dei corsi, alle revisioni delle sessioni o alla provenienza delle mosse. Controlli automatici e revisione indipendente delle 12 note non hanno rilevato difetti concreti; non sono una certificazione di superiorità teorica delle mosse.

## Causa e correzione della duplicazione

L'audit E aveva riprodotto nei due casi Tc8 una domanda prima dell'indizio e due dopo. Il renderer della guida mostrava il contesto e la domanda principali, poi aggiungeva nuovamente `situation` e `guidedQuestion` nel pannello del primo indizio. Il problema riguardava anche i punti senza nota editoriale.

Ora **contesto e domanda appartengono al pannello principale**. Il primo indizio aggiunge solo `coach.hint`, cioè il pezzo da osservare; il secondo conserva SAN e case di partenza/destinazione. Non viene rinominato il testo per nascondere il duplicato e non vengono aggiunti stati, controlli o deduplicazioni basate sulla traduzione delle stringhe.

Conservati registrazione dell'assistenza, richiamo volontario della soluzione e comportamento dello storico. Il controllo aggiuntivo sulla visibilità conferma che l'indizio del tentativo resta nascosto durante l'ispezione e ritorna alla ripresa: non è stata necessaria una modifica ulteriore. Le nuove spiegazioni usano la precedente protezione contro la ripetizione fra riepilogo e ultima risposta avversaria.

## Cinque finali sotto scacco: valutazione separata

Il builder storico fissa `targetPlies:32`: si ferma alla lunghezza prevista, esclude il game-over ma ammette lo scacco. Tutti e cinque i casi sono `documented-prefix-and-model`; l'ultima mossa è nel seguito generato. Mancano `endpointReason` e un debrief finale scritto. È dunque documentato **il limite tecnico**, non una scelta didattica intenzionale di chiudere sotto scacco.

| Percorso | Finale e provenienza in semimosse | Valutazione e proposta, non applicata |
| --- | --- | --- |
| `sicilian:richter-rauzer` | 16.Qg4 Bxg5+, re bianco c1; 23 documentate + 9 generate | La cattura in g5 dà scacco sulla diagonale verso c1; la risposta obbligatoria non viene svolta. Proposta: esplicitare nella chiusura il confine della tappa e la necessità di rispondere, prima di valutare un seguito. |
| `scotch:steinitz` | 16.Qxe2 Rxe2+, re e1; 21 + 11 | Interrompe una liquidazione. Kxe2 è legale: la cattura della donna, da sola, non dimostra una perdita netta. Proposta: chiarire il bilancio e la risposta allo scacco prima di decidere se mantenere il termine o estendere. |
| `kings-gambit:falkbeer` | 16.Nc4 Qd5+, re d1; 17 + 15 | La donna si sottrae all'attacco del cavallo con scacco e attacca c4. La conseguenza resta aperta. Proposta: spiegare il tempo di scacco e il bersaglio, senza dichiarare un guadagno forzato. |
| `owen:english-e4` | 16.Nxe6 Qxg3+, re e1; 10 + 22 | Il cavallo attacca donna g5 e alfiere f8, ma la replica dà scacco lungo g3–e1. Proposta: chiarire perché ora la risposta al re ha precedenza sulla cattura di un bersaglio. |
| `open-games:elephant` | 16.Ke2 Qxd1+, re e2; 8 + 24 | Interrompe una liquidazione delle donne; Kxd1 e Rxd1 sono legali. Proposta: dichiarare il confine della tappa senza presentare la cattura come vittoria della donna, poi revisionare l'eventuale prosecuzione. |

**Nessuno è matto o game-over; nessun percorso è dichiarato scacchisticamente errato soltanto perché termina con scacco.** Restano aperti il motivo didattico definitivo del termine, l'eventuale spiegazione conclusiva revisionata e, soltanto se necessaria, la scelta di una replica. Non sono state inserite nuove mosse o note finali che fingano una conclusione già approvata.

Cambiare le sequenze coinvolgerebbe `src/data/openingExpansion.js` e `docs/data/opening-expansion-verification.json`, congelati da `preserveFiles`; se coinvolti gli esercizi, anche `src/data/openingPracticalCases.js` e `docs/data/opening-practical-verification.json`. I quattro hash coincidono col piano SIC-01; il recovery protegge inoltre il digest completo dei corsi precedenti. Una modifica richiede **autorizzazione specifica e un piano di conservazione delle prove**, non l'aggiornamento degli hash per far passare i test. Questi file non sono stati toccati. Le proposte sopra sono materiale per una decisione successiva, non un avvio di E2.

## Verifiche e limiti

- **172 unitari passati in 13 file**, in due comandi distinti (72 + 100). Inclusi i fatti di tutte le 44 note, rifiuto di sequenze/ID diversi, controllo dei file congelati, identità e revisioni dei 309 corsi/esercizi, sessioni persistenti, SRS, repertori/confronti, audio, risposta differita e prove geometriche dei riepiloghi.
- **29/29 browser passati**, Edge in contesti isolati, 2,7 minuti: 19 casi editoriali (15 E1 e quattro regressioni D) e dieci regressioni A–C. Tutte le dodici nuove note verificate prima e dopo la mossa effettiva; entrambi i casi Tc8 a 1497×900 e 390×844. Verificati domanda singola, indizio aggiuntivo, soluzione solo al secondo livello, storico/ripresa, reload, assistenza persistita e completamento SRS registrato una sola volta. Incluso un caso legacy senza note nuove, per verificare la correzione del renderer oltre ai soli testi Tc8.
- **4/4 ricontrolli Tc8 passati**, separati dai 29 casi sopra: nessun overflow orizzontale, screenshot desktop/mobile acquisiti dalla cima della pagina e ispezionati visivamente, domanda leggibile e un solo indizio aggiuntivo. Screenshot `.cache/opening-e1-caro-advance-1497.png` e `.cache/opening-e1-caro-panov-390.png`. La ripetizione evita gli artefatti del menu fisso negli screenshot completi acquisiti dopo lo scorrimento della navigazione; non è una suite aggiuntiva di quattro casi distinti.
- **Build di produzione riuscita**, 197 moduli, 8,59 s, configurazione no-env. Rimane l'avviso noto sui chunk oltre 500 kB: nessun intervento speculativo su bundle o prestazioni.
- Nessun errore di `git diff --check` (soli avvisi preesistenti CRLF/LF).

Comandi effettivamente usati:

```powershell
npx.cmd vitest run tests/opening-pilot-notes.test.js tests/opening-recovery.test.js tests/opening-training-session.test.js tests/opening-srs.test.js tests/opening-reply-session.test.js
npx.cmd vitest run tests/opening-full-notes.test.js tests/opening-move-review.test.js tests/personal-training-srs.test.js tests/repertoire-comparison.test.js tests/personal-repertoires.test.js tests/repertoire-study.test.js tests/opening-tactics.test.js tests/move-audio.test.js
npx.cmd playwright test --config scripts/qa-opening-editorial.config.js opening-editorial.spec.js opening-feedback.spec.js --output .cache/opening-e1-browser-results
npx.cmd vite build --config scripts/qa-no-env-build.config.js
```

Il primo controllo delle nuove note ha intercettato una coda SAN copiata in modo errato per il solo riferimento editoriale dell'Avanzata: corretta usando la sequenza esistente, senza modificare il corso o una baseline. Un primo avvio browser ha scoperto anche le copie di backup degli spec in `.cache`: la copia iniziale è stata trasferita fuori dalla ricerca dei test, nel nuovo checkpoint sotto indicato, senza cambiare la configurazione. Questi tentativi non vengono contati come test superati.

Suite generale non eseguita; nessuna nuova ricerca Stockfish o verifica teorica delle continuazioni. Mobile verificato mediante viewport Edge, non su telefono fisico.

## File e conservazione

Modifiche E1 rispetto all'inizio dell'incarico:

- `src/lib/openingPilotNotes.js`: 12 note e relativi fatti, nel meccanismo di visualizzazione esistente.
- `src/components/OpeningLibrary.jsx`: un solo punto di visualizzazione per contesto/domanda; indizio progressivo aggiuntivo.
- `tests/opening-pilot-notes.test.js`: verifiche estese ai tre corsi e alle 44 note; invariati i digest protetti di corsi/esercizi.
- `opening-editorial.spec.js`: casi E1 sulle nuove note, indizi, storico, reload e assenza di duplicati.
- Questo rapporto; i rapporti precedenti restano storici.

Copia iniziale di 48 file locali e stato/hash in `C:\Users\carlo\Documents\ChessProfessor-checkpoints\20261106-233922Z-e1-prechanges`, verificata per SHA-256. È un overlay locale, non un nuovo bundle Git; la storia resta nel checkpoint completo di consolidamento già presente. Nessun checkpoint precedente modificato.

Verifica SHA-256 finale: dei 2587 file preesistenti, sono cambiati soltanto i quattro file E1 elencati; **gli altri 2583 sono identici**. Unico nuovo file non ignorato: questo rapporto. **10/10 P0 identici** anche al manifest del consolidamento. Le 32 righe di note originali D sono preservate. Stato indice vuoto, branch e HEAD invariati. Nessuno staging, commit, push, merge, rebase o deploy; nessuna modifica a main, Grande V3, Stockfish, PGN/RAV, scheduler SRS o catalogo. I tre rami candidati dell'audit E non sono stati aggiunti.
