Checkpoint di sicurezza e verifiche mirate — 4 novembre 2026.

Stato iniziale verificato: directory `C:\Users\carlo\AppData\Local\Temp\chessprofessor-grande-candidate-20261030`, branch `work/grande-candidate-20261030`, HEAD `808c0aa2a924af52322b1feb48788b0f8fa125e6`, Git pulito, nessun file locale non tracciato iniziale. Recuperati `P0-STABILITY-CHECKPOINT.md`, report UX, prestazioni e correzioni; nessun nuovo audit generale.

Snapshot esterno: `C:\Users\carlo\Documents\ChessProfessor-checkpoints\20261104-141216Z-stability`.

- `project/`: 2.449 file, 289.785.847 byte, inclusi documenti e dati di progetto ignorati da Git; ogni copia confrontata SHA256 con la sorgente, zero differenze.
- `repository.bundle`: storia raggiungibile dal branch corrente, verificata con `git bundle verify`; checksum nel manifest.
- `manifest.json`: elenco completo, checksum, HEAD, branch, stato Git ed esclusioni effettive: `node_modules/`, `dist/`, `test-results/` e puntatore `.git`, sostituito dal bundle. I nomi sensibili sono esclusi senza leggerne il contenuto; nessuno trovato tra i file selezionati in questa copia.
- `verification/project/` conserva anche i nuovi file di verifica e il solo adattamento della fixture di test prodotti dopo lo snapshot iniziale; `verification/manifest.json` ne documenta i checksum. I profili CDP grezzi sono conservati separatamente nello stesso snapshot. `RESTORE.txt` descrive il ripristino in una directory nuova.

Nessun reset, checkout distruttivo, pulizia, commit, push, merge o deploy. Non modificati file applicativi, V3, soglie, worker, motore, aperture, PGN originali o checkout sul Desktop. L'unica modifica a un file preesistente è nella fixture `p0-resource-lifecycle.spec.js`: destinazione delle evidenze selezionabile per non sovrascrivere quelle storiche. Nuovi test/configurazione e rapporti restano locali.

Stabilità osservata sul server Vite della stessa worktree, porta 4173, Edge headless:

| Caso | Esito | Massimo gap rAF | Massimo long task |
| --- | --- | ---: | ---: |
| Abbandono autentico, 55 semimosse, motore spento | Passato | 72,3 ms | 58 ms |
| Stessa partita, sentinella UCI senza ricerca reale | Passato | 77,8 ms | 61 ms |
| Prefisso derivato di 87 semimosse, motore spento | Passato | 88,9 ms | 70 ms |
| Stesso prefisso, sentinella UCI | Passato | 77,7 ms | 66 ms |
| Stesso prefisso, Stockfish reale a budget applicativo invariato | Passato | 244,4 ms | 240 ms |

Ogni stress comprende 40 eventi tastiera attendibili, 39 con `repeat`, otto click, pressione del mouse, rotazione, scroll e continuazione legale. FEN finali corrette, zero errori pagina, zero SVG fuori dalla scacchiera nei campioni dopo assestamento. Nel caso reale nove ricerche originali prima della continuazione, ancora nove dopo cancellazione e attesa. Non è stata trovata la partita autentica dell'utente da circa 87 semimosse: si riusa dichiaratamente il prefisso storico, senza alterare il PGN originale da 132 semimosse.

Nel controllo di ciclo di vita, 14 cicli da 24 keydown (uno di riscaldamento, otto senza motore, uno durante analisi reale, quattro dopo cancellazione): un solo worker creato, nessuna nuova ricerca dopo lo stop, nessun errore pagina. Nei cicli misurati i nodi DOM restano 1.376 senza motore e 1.395 dopo cancellazione; listener 550 e 566 rispettivamente. Heap JS dopo GC circa 10,8–11,9 MB e 13,7–14,2 MB. La cancellazione lascia il worker riutilizzabile: non equivale alla distruzione del worker. È una verifica delimitata della ritenzione, non una prova di assenza di memory leak o una misura della memoria WASM/GPU.

Nessun blocco persistente, timeout o crash riprodotto nei casi eseguiti. Il dialogo Wait/Close e il re sopra gli Strumenti restano **non riprodotti**; un browser headless e questi tempi limitati non ne provano l'assenza sul computer dell'utente. Il campionamento CDP e il hook React aggiungono overhead; non si dichiarano 60 fps, miglioramenti statistici o causalità attribuita al motore. Il picco reale da 240 ms resta un limite di fluidità concreto, senza diagnosi sufficiente per una correzione applicativa mirata entro questo intervento.

Integrità delle varianti, verificata con codice corrente, assertion Node e browser reale:

| Funzione | Stato effettivo |
| --- | --- |
| Creare una continuazione alternativa | **Parziale**: si gioca e naviga una sola linea temporanea. |
| Creare sottovarianti conservando rami fratelli | **Mancante**: deviare a un nodo precedente sostituisce il seguito; nessun albero padre/figli o selettore di rami. |
| Tornare alla partita importata | **Confermato**: ripristina integralmente la mainline alla posizione finale, non al bivio. |
| Salvare/riaprire la variante esplorata | **Mancante** per la partita importata: salvataggio ed export usano la mainline originale; il ramo esplorato non viene conservato. Nel gioco libero si serializza soltanto la linea attiva come mainline. |
| Import/export PGN con RAV annidate | **Non supportato**: `chess.js.loadPgn()` percorre la sola prima variazione; `pgn()` e `describePgn()` eliminano le RAV. Commenti della mainline conservati. |
| Due PGN diversi soltanto nelle RAV | Normalizzati allo stesso PGN e allo stesso id archivio; il secondo salvataggio è un duplicato, non un secondo albero. |
| Analisi della posizione selezionata sulla mainline | **Confermata per i dati disponibili**: REA osserva FEN di scacchiera e valutazione identiche dopo selezione e ritorno. Non significa che ogni click avvii una nuova ricerca: può essere riusata la cache, mentre l'analisi della partita procede separatamente. |
| Analisi dell'esplorazione importata | **Non disponibile**: ricerca cancellata, valutazione e spiegazione originali rimosse, nuovi avvii impediti. Non vengono mostrate analisi di un ramo precedente come se fossero del ramo corrente. |

La bozza del modale può ancora contenere il testo PGN con parentesi originali: questo **non** costituisce persistenza delle varianti nell'archivio. Il caso browser importa RAV annidate, gioca Bc4 Nf6, torna al nodo precedente e sostituisce Nf6 con Bc5, salva durante l'esplorazione, scarica il PGN, torna alla mainline e ricarica l'archivio. Il risultato esportato contiene soltanto la mainline originale, senza Bc4 né RAV. Il test documenta questo limite: il suo esito verde non certifica l'esistenza dell'albero.

Riferimenti dell'implementazione: `GameContext.applyMove`, `loadMoveSequence`, `exportPgn`, `returnToGame`; `MoveList` usa la sola `navigationHistorySan`; `gameArchive.describePgn` e `archive.save` normalizzano il PGN. Guardie sull'esplorazione in `EnginePanel`; nessuna nuova funzionalità implementata.

Test eseguiti, in esecuzioni separate:

- `P0_PHASE=checkpoint-20261104`, `long-game-stability.spec.js`: **4 passed (34,4 s)**, off e sentinella su 55/87 semimosse.
- Stesso test con `P0_REAL=1`: **1 passed (12,1 s)**, 87 semimosse e Stockfish reale.
- `p0-resource-lifecycle.spec.js`, destinazione distinta: **1 passed (17,4 s)**.
- `variant-integrity-checkpoint.spec.js`: **2 passed (7,4 s)**, include mainline, rami, salvataggio, riapertura e download PGN; aggiunte due esplorazioni successive con navigazione e ripristino esatto della partita da 87 semimosse. Il primo caso era passato anche nella precedente esecuzione isolata (4,8 s).
- REA `capture_browser_scenario`: **15 passi completati**, ricerca reale, selezione mainline, deviazione e ritorno, zero errori pagina. Evidenza `ev_676281baa4fa24b051d325a4fc075dbe52da5187b02f5e266625935f9a22a4f3`; [record estratto](../data/rea-stability-checkpoint-20261104.evidence.json), [screenshot](../data/rea-stability-checkpoint-20261104.png). I messaggi UCI interni sono osservati soltanto dalla strumentazione Playwright, non attribuiti a REA.

Evidenze nuove: `docs/data/p0-long-game-checkpoint-20261104.json`, `p0-long-game-checkpoint-20261104-real.json`, `p0-resource-lifecycle-checkpoint-20261104.json`, `variant-integrity-checkpoint-20261104.json`, `long-mainline-return-checkpoint-20261104.json`. Quelle precedenti non sono sovrascritte. Nessuna suite completa o nuova build, perché il codice applicativo non è cambiato.

Questioni aperte, in ordine di priorità:

1. **P1 — Rischio di perdita di contenuto RAV** nell'importazione/salvataggio: non supportato ma attualmente normalizzato senza conservare i rami.
2. **P2 — Albero persistente, sottovarianti e analisi dell'esplorazione mancanti**: stato ora accertato; eventuale progettazione richiede un intervento successivo esplicito.
3. **P2 — Fluidità residua e incidente originale**: picchi fino a 240 ms durante il flusso reale; Wait/Close e re fuori posto non riprodotti, manca il PGN autentico dell'incidente e una prova sul relativo ambiente grafico.
4. **P3 — Feedback di pausa a lavoro completo**: dopo ritorno dall'esplorazione compare «Analisi interrotta. 6/6» con «Riprendi analisi», pur mantenendo correttamente risultati e FEN. Già rilevato nel precedente audit, non corretto fuori perimetro.

Il lavoro si ferma a questo checkpoint e alle verifiche richieste. Nessuna fase successiva del progetto avviata.
