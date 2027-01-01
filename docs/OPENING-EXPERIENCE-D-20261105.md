# Fase D — pilota editoriale Caro-Kann e Italiana

Worktree permanente `C:\Users\carlo\Documents\ChessProfessor\worktrees\grande-candidate-20261030`, branch `work/grande-candidate-20261030`, HEAD invariato `111fb27b1d8157934a22ac6c2897516bbeab5314`. Nessun commit, push, merge o deploy. Fase E non avviata. I rapporti A–C restano storici.

## Perimetro e contenuti

Due percorsi esistenti, senza aggiungere o cambiare mosse, esercizi, ID o revisioni SRS:

| ID | Motivo | Note originali |
| --- | --- | --- |
| `caro:panov` | Pedone isolato, inchiodatura, colonne e diagonali ostruite; solo 5 coppie con nota scritta preesistente su 16 | 16 |
| `italian:two-knights` | Centro aperto, controcattura, scacco e blocco del pedone avanzato; solo 2 coppie scritte su 16 | 16 |

**32 spiegazioni di singole mosse, ciascuna con una domanda di richiamo: 32 paragrafi successivi alla mossa e 32 domande.** Non è una riscrittura integrale dei due percorsi. Gli altri 307 percorsi mantengono il coaching precedente. Gli indici, a base zero, sono:

- Panov: 6, 7, 8, 9, 10, 11, 12, 13, 16, 17, 20, 21, 24, 25, 28, 30.
- Due Cavalli: 6, 7, 8, 9, 10, 11, 12, 13, 14, 15, 20, 21, 26, 27, 29, 30.

Testi originali, ricostruiti sulle due sequenze legali di 31 semimosse. Nessun materiale proprietario copiato, scraping, servizio AI esterno o nuova ricerca Stockfish. Nessuna continuazione tattica aggiunta. I fatti sono verificati mediante replay legale e controlli su pezzi, case, attacchi geometrici, ostacoli, scacco e inchiodatura; una revisione scacchistica indipendente delle 32 note non ha segnalato difetti concreti. Non costituisce una dimostrazione della superiorità teorica delle mosse.

## Esempi prima e dopo

Panov, prima di `Re1`: il generatore chiedeva «Come crei una minaccia su e6 continuando a coordinare il tuo gioco?». Il nuovo testo chiede quale torre possa usare la colonna semiaperta, senza nominare la mossa. Dopo: «Te1 occupa la colonna e, semiaperta per il Bianco. La torre esercita pressione sul pedone e6, ma quel pedone è difeso: non è una cattura già guadagnata». Il pedone è effettivamente difeso da f7 e dall'alfiere c8.

Due Cavalli, prima dell'arrocco: «Come migliori insieme la sicurezza e il collegamento dei pezzi?» diventa una domanda sulla sicurezza del re nel centro che si apre. Dopo viene spiegato che la torre f1 potrà usare la colonna e quando i cambi la libereranno: non sta già dando scacco.

Due Cavalli, `exf6 dxc4`: le descrizioni separate delle catture diventano una spiegazione della controcattura reale: ciascun giocatore perde un pezzo minore, quindi prendere il cavallo non è un guadagno netto di pezzo.

Panov, `Rad1` e `Bb1`: la prima nota chiarisce che l'alfiere d3 impedisce ancora alla torre di sostenere d4; la seconda mostra come il suo spostamento liberi quella linea mantenendo il controllo di h7. Analogamente, `Bb7` non viene descritto come pressione già attiva su e4: il cavallo c6 blocca la diagonale.

## Cause delle spiegazioni generiche

`journeyCoach` combina note per coppie, domande automatiche e spiegazione dell'ultima risposta. Nei punti scoperti, sviluppo e controlli geometrici diventano domande generiche; un nuovo attacco geometrico può essere chiamato «minaccia» senza verificare una cattura conveniente. La scelta automatica della domanda può anche scartare un quesito scritto ritenuto troppo esplicito. Non è stata trovata la stringa letterale «sviluppa prudentemente»; è confermato il problema dei modelli equivalenti poco contestuali.

La copertura storica di 2137/4735 coppie resta una metrica del sistema preesistente: non viene aumentata artificialmente con queste 32 note per singola mossa. Nessuna riscrittura globale del generatore.

## Integrazione e tutela dei dati

Le note risiedono in `src/lib/openingPilotNotes.js`. L'associazione richiede ID e intera sequenza SAN identici, poi colore e FEN prima/dopo della mossa effettiva. Una coda cambiata o un altro ramo invalidano la nota anche se condividono una posizione. Il coaching originale resta disponibile come fallback; suggerimenti e soluzione conservano il comportamento A–C.

Riutilizzati domanda, riepilogo della propria mossa/risposta reale e spazio dello storico esistenti. Provenienza visibile «Nota editoriale originale»; nelle sezioni miste i fatti automatici sono indicati come «Effetti calcolati dalla posizione». Le osservazioni non sono presentate come certificazioni tattiche del motore. La verifica visiva ha rilevato una ripetizione identica della risposta avversaria: è stata rimossa dal testo esterno quando già presente nel riepilogo editoriale. Nessun nuovo controllo o stato di allenamento.

Il primo tentativo di integrazione in `openingJourneys.js` è stato respinto dal test che ne protegge anche i byte. Quel file è stato ripristinato dalla copia SHA-256 verificata del checkpoint di consolidamento. L'integrazione ora è solo nella visualizzazione: nessuna modifica a hash, manifest, baseline o oggetti dei corsi/esercizi. Il controllo congelato passa.

La skill della pipeline indica `scripts/openings-workflow.mjs brief`, ma il wrapper manca in questa worktree (comando fallito con MODULE_NOT_FOUND). Sono state consultate in sola lettura la guida pipeline esistente e le procedure editoriali, usando i verificatori diretti già disponibili; non è stato copiato o installato il wrapper né rigenerato contenuto congelato.

## Verifiche

- 56 test passati in 4 file: nuove note (8), recupero congelato (27), note complete preesistenti (8), spiegazioni per mossa (13). Replay dei 309 corsi e dei percorsi esercizio, entrambi i colori.
- Altri 202 test passati in 16 file: sessioni, repertori, confronti partita, conferme, SRS, PGN/RAV, navigazione, audio, risposta pendente, evidenza tattica, cache e motore. Inclusa la validazione di identità per 309 corsi e 309 esercizi. Totale 258 unitari, suite generale non eseguita.
- Browser Edge in profili isolati: prima esecuzione 29/29 (3 casi pilota, 10 A–C, 16 3E–3F); verifica finale 4/4 dei casi pilota dopo la rimozione della duplicazione e la rifinitura del testo dello scacco. Sono 30 casi distinti complessivi, con riesecuzioni mirate separate, non un'unica suite di 30 casi. Coperti Panov/Bianco desktop 1497×900 e Due Cavalli/Nero mobile 390×844, domanda prima della mossa, indizio, risposta avversaria reale, nota dello storico legata al FEN, reload e integrità del tentativo. Un altro ramo dell'Italiana non riceve note pilota. Il completamento assistito del Panov registra una sola review SRS, invariata al reload. Screenshot finali `.cache/opening-editorial-1497.png` e `.cache/opening-editorial-390.png` ispezionati visivamente: testo leggibile, nessuna duplicazione identica o overflow orizzontale nei casi verificati.
- Build di produzione riuscita con `npx.cmd vite build --config scripts/qa-no-env-build.config.js`, senza lettura dotenv. Conservato l'avviso noto sui chunk oltre 500 kB; nessuna ottimizzazione speculativa.

Comandi browser e unitari specifici:

```powershell
npx.cmd vitest run tests/opening-pilot-notes.test.js tests/opening-recovery.test.js tests/opening-full-notes.test.js tests/opening-move-review.test.js
npx.cmd playwright test --config scripts/qa-opening-editorial.config.js
npx.cmd playwright test --config scripts/qa-opening-editorial.config.js opening-editorial.spec.js --output .cache/opening-editorial-final-results
```

## Conservazione e stato finale

Checkpoint preintegrazione: `C:\Users\carlo\Documents\ChessProfessor-checkpoints\20261105-224322Z-editorial-pilot-preintegration`, 43 file locali copiati e verificati con SHA-256, stato Git e diff binario. È una copia dei file locali; la storia recuperabile resta nel checkpoint completo di consolidamento `20261105-173601Z-consolidation-3e-3f`. Nessun checkpoint precedente modificato.

Dieci P0 verificati contro `p0-manifest.json` del consolidamento: 10/10 identici. `p0-resource-lifecycle.spec.js` resta modificato; gli altri nove restano non tracciati, come prima. Nessuna inclusione o staging. Le modifiche A–C precedenti sono preservate: rispetto al checkpoint preintegrazione, i soli file preesistenti cambiati sono `OpeningLibrary.jsx` e le note/test D già presenti nella copia. `OpeningTurnReview.jsx` era pulito ed è modificato soltanto per la fase D.

File della fase D: `src/lib/openingPilotNotes.js`, `src/components/OpeningLibrary.jsx` (soli punti di visualizzazione), `src/components/OpeningTurnReview.jsx`, `tests/opening-pilot-notes.test.js`, `opening-editorial.spec.js`, `scripts/qa-opening-editorial.config.js`, questo rapporto. Tutti gli altri file modificati/non tracciati appartengono al lavoro locale precedente, inclusi P0 e A–C. Branch e HEAD invariati, indice vuoto.

Limiti: copertura intenzionalmente parziale di due percorsi; nessun miglioramento automatico degli altri testi. Storage locale e sincronizzazione tra schede conservano i limiti noti. Le prove mobili sono in Edge con viewport 390×844, non su telefono fisico. La qualità didattica resta da giudicare con l'uso personale del pilota; nessuna estensione alla biblioteca o fase E avviata.
