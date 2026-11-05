Recupero selettivo aperture — 4 novembre 2026.

Origine: branch storica `work/opening-roadmap-checkpoint`, commit fissato `85684bcf9ff11f1aa819316e4c2b9ae34de2eae8`.
Destinazione: `C:\Users\carlo\AppData\Local\Temp\chessprofessor-grande-candidate-20261030`, branch `work/grande-candidate-20261030`, HEAD invariato `808c0aa2a924af52322b1feb48788b0f8fa125e6`.

Checkpoint precedente all'integrazione: `C:\Users\carlo\Documents\ChessProfessor-checkpoints\20261104-204645Z-openings-recovery`.
Contiene 2.503 file di progetto, 292.363.258 byte, inclusi file locali e documenti non committati/non tracciati; copie e sorgenti confrontate SHA-256, zero differenze. Bundle `repository.bundle` di tutti i riferimenti Git verificato. Manifest, istruzioni di ripristino e fotografia dei 286 corsi/esercizi sono nello stesso checkpoint. Esclusi dipendenze, dist, risultati QA, puntatore .git sostituito dal bundle e nomi sensibili `.env*` (in questo caso `.env.example`); esclusioni documentate senza leggere segreti. I checkpoint precedenti non sono stati modificati. Un primo tentativo di creazione si era fermato subito per incompatibilità dell'API Python `is_junction`; il percorso valido è quello indicato sopra.

Esito del confronto e recupero
-----------------------------

| Misura | Prima | Dopo |
| --- | ---: | ---: |
| Corsi | 286 | **309** |
| Esercizi | 286 | **309** |
| Percorsi siciliani | 25 | **48** |
| Famiglie | 37 | 37 |
| Semimosse nei corsi | 9.042 | **9.416** |

Preservati integralmente tutti i 286 oggetti corso e i 286 oggetti esercizio precedenti, comprese tutte le proprietà: digest JSON confrontati con la fotografia prima dell'intervento. Identificatori univoci e associazione corso/esercizio 1:1. Gli esercizi nuovi mantengono `practice:` seguito dall'ID del corso.

Tutti gli ID seguenti hanno prefisso `sicilian:`:

| Lotto | Percorsi recuperati |
| --- | --- |
| SIC-04 (2) | `chekhover-a6-be3`, `chekhover-a6-c4` |
| SIC-05 (2) | `chekhover-nf6`, `chekhover-early-bd7` |
| SIC-06 (3) | `early-g6-bc4`, `early-a6`, `early-e5` |
| SIC-07 R1 (9) | `taimanov-be2-nge7`, `taimanov-be2-b5-exchange`, `taimanov-be2-a3-b5`, `taimanov-be2-castle-b5`, `taimanov-be2-castle-be7`, `taimanov-be2-a3-be7`, `taimanov-be2-bb4-exchange`, `taimanov-be2-na4-castle`, `taimanov-be2-na4-be7-nb6` |
| SIC-08 R1 (7) | `taimanov-bd3-b5-exchange`, `taimanov-bd3-b5-castle`, `taimanov-bd3-nf6-b5`, `taimanov-bd3-nf6-bd6`, `taimanov-bd3-nf6-h5`, `taimanov-bd3-nf6-exchange`, `taimanov-bd3-ne5-bc5` |

I dieci moduli dati sono stati recuperati byte per byte dal commit fissato, non ricostruiti. Commenti, provenienza, firma degli esercizi e revisioni R1 sono conservati. I due aggregatori differivano soltanto per import e concatenazioni; nessuna modifica locale da risolvere su quei due file. Nessun conflitto sostanziale rilevato, nessun nuovo corso scritto.

Metadati e hash del repertorio
-----------------------------

`src/lib/openingBook.js` attuale è identico al HEAD e ha SHA-256:
`7a0187a755c4c566e8aeb541b81477a2fa98708621256135624bd06b2655513c`.
È proprio la firma congelata attesa dalla pipeline storica. Il file nel commit sorgente ha invece firma
`4aa57efdb4fd8d2c358ee618741a8a5f2cf55af3fba108f8f3685890ea758b72`:
il diff aggiunge soltanto l'esposizione dei metadati (`createOpeningBook(..., metadata)` e loader), senza cambiare il riconoscimento delle posizioni. I corsi/esercizi recuperati non dipendono da quell'estensione.

**Il file non è stato sostituito né modificato. Nessuna firma, soglia o manifest congelato è stato aggiornato per aggirare controlli.** Non sono trasferite modifiche ai dati del Libro, al catalogo ECO o al classificatore.

Letti dalla storia Git `OPENING-PIPELINE.md`, `OPENING-NOW.md`, roadmap e rapporti SIC-04/05/06/07-R1/08-R1. Lo stato storico di SIC-07 fallito resta distinto dalla revisione riuscita recuperata. SIC-08 R1 risulta già completato nel registro QA storico, mentre il vecchio ledger/brief è rimasto pendente: non si dichiara riconvalidato quel workflow. Non sono stati installati il runner della pipeline e le sue centinaia di dipendenze documentali, non necessarie al recupero runtime. Le prove congelate rimangono accessibili nel commit e nel bundle di sicurezza; nessuna ricerca Stockfish ripetuta.

Modifiche circoscritte
---------------------

- Dieci nuovi `src/data/opening{ChekhoverA6,ChekhoverEarly,SicilianEarly,TaimanovBe2,TaimanovBd3}{Courses,PracticalCases}.js`.
- Due aggregatori: `src/lib/openingJourneys.js`, `src/lib/openingPracticalLibrary.js`.
- Quattro report pubblici coverage/commentary JSON+Markdown recuperati dal medesimo commit, coerenti con i 309 corsi. Non sono manifest protetti; nessun piano dei lotti li include tra i file congelati.
- Cinque test esistenti recuperati nella versione storica aggiornata ai 309 corsi: `opening-sicilian-roadmap`, `opening-zaitsev-roadmap`, `opening-chekhover-roadmap`, `opening-move-review`, `opening-full-notes`. Differenze di inventario/aspettative conseguenti, senza indebolire i controlli.
- Nuovi `tests/opening-recovery.test.js`, `opening-recovery.spec.js`, `scripts/qa-opening-recovery.config.js`, questo rapporto e `docs/data/opening-recovery-20261104-*`.

Non modificati UI/codice dell'allenamento, progressi/favoriti, Grande V3, Stockfish, worker, archivio, Ripasso, PGN/RAV o codice delle fasi 2A–2C. Il confronto col checkpoint trova **2.492 file preesistenti identici**, soltanto 11 file preesistenti modificati e autorizzati (due aggregatori, quattro report, cinque test), zero differenze impreviste. I dieci moduli nuovi non erano presenti prima. Le descrizioni numeriche nei vecchi documenti di progetto non recuperati restano fotografie storiche; per lo stato installato usare questo rapporto e coverage/commentary aggiornati.

Verifiche eseguite
------------------

- **61 test** aperture/recupero passati: confronto integrale baseline, hash dei file recuperati, ID, associazioni, legalità delle mosse, completamento in entrambi i colori di tutti i 23 nuovi percorsi, esercizi, coach, preferiti e tutte le chiavi di progresso precedenti.
- **13 test** `opening-move-review` passati separatamente (81,99 s), compresi spiegazioni di tutti i 309 corsi e posizione successiva del giocatore per entrambi i colori e tutti gli esercizi.
- **90 test** compatibilità passati separatamente: documenti PGN, aggiunta RAV, cache di analisi, archivio e Ripasso. Non sono ricerche Stockfish reali.
- Il test di recupero (**27 test**, già incluso nei 61) è stato ripetuto dopo aver aggiunto il confronto esplicito della lista ID: passato, senza contarlo due volte.
- Build produzione `npx.cmd vite build --config scripts/qa-no-env-build.config.js`: passata, nessuna lettura dotenv. Resta l'avviso sui chunk oltre 500 kB. Il bundle principale di analisi resta circa 828,48 kB; crescono i contenuti della biblioteca caricati pigramente.
- Test browser finali: **6 passed (3,1 minuti)** in un'esecuzione completa, con `npx.cmd playwright test --config scripts/qa-opening-recovery.config.js --max-failures=1`. Completati i 23 percorsi col Bianco, cinque anche col Nero, cinque esercizi rappresentativi; persistenza e compatibilità PGN/RAV confermate. Nessun errore pagina o overflow nei casi controllati.

I nuovi casi browser allenano tutti i 23 corsi col Bianco, cinque rappresentativi col Nero, un esercizio per lotto, persistenza dopo reload e conservazione di preferiti/progressi preesistenti, con desktop 1497×871 e mobile 390×844. Un caso separato conserva PGN/RAV e FEN della partita passando alla biblioteca e riaprendo dall'archivio. I test impediscono esplicitamente l'avvio di Worker: nessuna ricerca di motore autorizzata o ripetuta. La prima esecuzione browser ha avuto un timeout nel test: riaprire lo stesso URL hash mantiene lo stato React della biblioteca anziché ricaricarla. Corretto soltanto l'isolamento delle navigazioni del test; codice applicativo invariato. La prima esecuzione non è dichiarata tutta verde.

Nessun merge generale, reset, clean, stash, checkout distruttivo, commit, push o deploy. Non modificato il checkout originale e non avviata un'altra fase.
