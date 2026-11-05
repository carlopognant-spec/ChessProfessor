# Fase 3C — ripasso dilazionato locale delle aperture

Completata il 5 novembre 2026 nella worktree `C:\Users\carlo\AppData\Local\Temp\chessprofessor-grande-candidate-20261030`, branch `work/grande-candidate-20261030`, HEAD invariato `808c0aa2a924af52322b1feb48788b0f8fa125e6`. Stato Git iniziale con modifiche e file non tracciati delle fasi precedenti: preservati. Nessun commit, push, merge o deploy.

Consultati il rapporto 3B e `research/chessreps/TECHNICAL-ROADMAP.md`: le proposte storiche non sono considerate funzionalità già implementate. Nessuna nuova navigazione di ChessReps, dipendenza o ricerca Stockfish.

## Politica originale v1

Scheduler puro, deterministico, schema e algoritmo versione 1. Calendario applicato ai **309 corsi e 309 esercizi pubblicati**, con identità `[courseId, colore, semimossa iniziale]`: un checkpoint non viene confuso con la padronanza dell'intero percorso. Revisione completa e sequenza del contenuto sono conservate; contenuti cambiati/eliminati non vengono proposti come compatibili.

| Dati oggettivi del completamento | Proposta | Programmazione |
| --- | --- | --- |
| Autonomo, senza indizi né deviazioni registrate | Facile | 1, 3, 7, 14, 30, 60, 90 giorni; poi massimo 90 |
| Almeno un indizio oppure una deviazione legale | Difficile | Metà dell'intervallo precedente, arrotondata per difetto, minimo 1 giorno; non avanza la tappa |
| Soluzione mostrata, anche in un ramo precedente dello stesso tentativo | Da ripetere | 1 giorno, ripartenza della progressione |

Un indizio resta assistenza, una deviazione resta una scelta legale: non vengono creati errori scacchistici. Le mosse illegali non creano eventi e non influenzano la proposta. La politica è prudente e trasparente, **non scientificamente calibrata e non attribuita a ChessReps**. Anche un ripasso volontario anticipato completato applica questa stessa politica; non è implementato un filtro sul tempo minimo trascorso.

La proposta viene applicata automaticamente. Al termine i tre pulsanti permettono una correzione facoltativa, ricalcolando il calendario dallo stato precedente al medesimo evento. Più clic o reload non aggiungono ripetizioni; è correggibile soltanto l'ultimo evento dell'elemento. Esito autonomo/assistito, aiuti, deviazioni e progressi 3B rimangono invariati. Le difficoltà ricorrenti sono conteggiate separatamente nel calendario e gli eventi conservano i dati oggettivi.

## Interfaccia e calendario

«Ripassa oggi» è integrato nella pagina dei corsi, senza nuova dashboard. Elenca scaduti e dovuti ordinati per data/ID, colore, eventuale checkpoint, scadenza e ripetizioni, con avvio diretto. Sono visibili numero di elementi programmati e spiegazione della politica. Il riepilogo finale mostra proposta, eventuale correzione, prossima data, intervallo e ripetizioni.

L'avvio ripristina il punto iniziale e il colore esatti; se il checkpoint precede la risposta avversaria riusa il flusso esistente del bivio. Il ripasso avviato dalla coda non passa automaticamente ad altri rami. Prima di sostituire un tentativo interrotto viene chiesta conferma: annullare lo conserva. Catalogo ECO libero e trappole rimangono allenabili con il sistema esistente, senza nuove schede SRS in questa fase.

Istanti degli eventi in UTC, scadenze come date locali `YYYY-MM-DD`. I giorni vengono aggiunti sul calendario, non come multipli di 24 ore. La coda si aggiorna a mezzanotte locale e al ritorno di focus/visibilità della pagina. Nessuna notifica del sistema operativo.

## Persistenza e compatibilità

Chiave separata `chessprofessor.opening-srs.v1`: elementi, revisioni, ultimo evento, intervallo/tappa, ripetizioni, difficoltà, proposta/correzione e registro dei ripassi con snapshot precedente. La validazione ricostruisce i risultati e controlla le catene degli eventi, le date e le identità; dati non validi sono conservati senza sovrascriverli, con avviso. Fallimenti dello storage sono segnalati e lasciano il calendario in memoria.

Nessuna migrazione o deduzione retroattiva dai completamenti storici. Solo i completamenti osservati dopo l'integrazione ricevono il marcatore `srsVersion:1`. Una sessione completata marcata può riconciliare una scrittura SRS mancante usando la data originale, una sola volta. Una vecchia sessione completata senza marcatore non crea scadenze. UUID e stato precedente impediscono doppie registrazioni. I formati e le chiavi 3B, preferiti, contatori legacy e sessioni interrotte sono conservati.

## Verifiche effettivamente eseguite

- **63 test unitari**, quattro file, esecuzione finale 4,05 s: `opening-srs` 10, `opening-training-session` 20, `opening-recovery` 27, `opening-library` 6. Progressione/riduzione, correzione/deduplica, aiuti/deviazioni, revisioni, dati corrotti, cambio anno e DST Europe/Rome, oltre a integrità e legalità dei contenuti e compatibilità legacy.
- **8 test browser SRS**, esecuzione finale unica 59,0 s: desktop 1497×871 e mobile 390×844, automatismo/correzione, illegali ignorate, aiuti e deviazioni, secondo ripasso, reload, interruzione, cancellazione dell'avvio, cambio giorno con orologio controllato, dati corrotti conservati, storico non riclassificato, riconciliazione della scrittura mancante alla data originale, esercizio con checkpoint e ripasso successivo. Nessun overflow rilevato nei due flussi responsive, nessun errore JS. Prima esecuzione di 7 casi superata, poi ampliata a 8: non sommata ai risultati finali.
- **11 regressioni browser 3B**, gruppo separato 1,3 min: entrambi i colori, ripresa, aiuti, bivi, retry frequenze, progressi incompatibili, catalogo/famiglie e indipendenza da PGN/RAV/archivio. Worker vietato dai test: nessuna ricerca Stockfish.
- Build `npx.cmd vite build --config scripts/qa-no-env-build.config.js` passata (5,25 s), senza lettura dotenv. Bundle principale invariato a 828,48 kB; modulo lazy aperture 1.111,88 kB. Resta l'avviso preesistente sui chunk oltre 500 kB.
- Confronto SHA-256: **142 sorgenti preesistenti fuori dai tre file autorizzati invariati**, inclusi contenuti/ID, V3, Stockfish/worker, PGN/RAV, archivio e ripasso. Test di recupero confermano firme storiche e integrità del Libro. `git diff --check` passato.

Comandi riproducibili:

```text
npx.cmd vitest run tests/opening-srs.test.js tests/opening-training-session.test.js tests/opening-recovery.test.js tests/opening-library.test.js
npx.cmd playwright test --config scripts/qa-opening-srs.config.js --max-failures=1
npx.cmd playwright test --config scripts/qa-opening-session.config.js --max-failures=1
npx.cmd vite build --config scripts/qa-no-env-build.config.js
```

## File e checkpoint

Modificati solo tre sorgenti già esistenti: `src/components/OpeningLibrary.jsx`, `src/components/OpeningCourses.jsx`, `src/opening-library.css`. Aggiunti `src/lib/openingSrs.js`, `src/components/OpeningSrs.jsx`, `tests/opening-srs.test.js`, `opening-srs.spec.js`, `scripts/qa-opening-srs.config.js` e questo rapporto. Nessun altro file applicativo precedente modificato.

Nuovo checkpoint esterno: `C:\Users\carlo\Documents\ChessProfessor-checkpoints\20261104-230502Z-opening-srs-3c`. **2.533 file, 292.665.357 byte**, checksum confrontati alla copia e nuovamente dopo l'intervento. Comprende tutto il lavoro precedente prima di modificarne i file, documenti e diff/HEAD/stato Git; include anche una prima bozza del nuovo helper SRS creata in parallelo durante la copia. Manifest e baseline ne documentano il contenuto esatto. Esclusi dipendenze ricostruibili, build/cache/report runtime, metadati Git e nomi sensibili (`.env.example`, senza leggerlo). Checkpoint precedenti non alterati.

## Limiti

Una sessione attiva, storage locale del browser, nessuna sincronizzazione o risoluzione dei conflitti tra schede/dispositivi. Il registro cresce con i completamenti e può raggiungere la quota locale: il fallimento viene segnalato, senza cancellazioni automatiche. Nessun test di esaurimento della quota o benchmark esteso. Nessun nuovo grading scacchistico, repertorio personale, adattività avanzata, analisi motore o nuovo audit generale. Non avviata la fase successiva.
