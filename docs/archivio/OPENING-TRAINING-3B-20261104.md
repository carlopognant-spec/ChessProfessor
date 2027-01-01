Fase 3B — sessioni, progressi e retry delle aperture, 4 novembre 2026.

**Completata nel perimetro richiesto. Nessun SRS implementato.**

Directory verificata: `C:\Users\carlo\AppData\Local\Temp\chessprofessor-grande-candidate-20261030`, branch `work/grande-candidate-20261030`, HEAD `808c0aa2a924af52322b1feb48788b0f8fa125e6`. Letto `OPENING-RECOVERY-20261104.md` e recuperata la ricognizione precedente della conversazione. Confermati **309 corsi e 309 esercizi**; contenuti e ID invariati. Checkpoint `20261104-204645Z-openings-recovery` presente e non modificato. Nessun commit, push, merge o deploy.

Sessione ripristinabile
----------------------

La chiave locale `chessprofessor.opening-session.v1` conserva una sola sessione attiva, separata dall'analisi PGN e dai relativi archivi. Lo schema versione 1 contiene identità e revisione completa del corso, colore, posizione corrente, prefisso delle mosse e FEN, curriculum con percorsi completati e relative revisioni, bivio in attesa, alternativa proposta, aiuti, deviazioni e stato del tentativo. Vengono ripristinati anche soluzione/indizio visibile, ultima sequenza giocata, input SAN e selezione del pezzo.

La sessione viene validata dopo il caricamento del catalogo, prima di scrivere uno stato iniziale: identità/revisione, FEN, sequenza, turno, indici, curriculum, alternativa e coerenza degli aiuti. Se corso o ramo sono cambiati o i dati non sono recuperabili, rimane il valore salvato e compare un messaggio; i progressi non vengono azzerati. Scegliere esplicitamente un nuovo percorso crea un nuovo tentativo. È possibile riprendere dalla pagina dei corsi con «Riprendi allenamento».

Il riepilogo delle mosse viene ricostruito dai dati del percorso validato, evitando di riproporre un commento salvato per un'altra posizione. Un indizio/soluzione visibile deve avere il relativo evento nel tentativo. Il cambio di famiglia dai Fondamentali avvia un curriculum coerente; un cambio di ramo nello stesso tentativo conserva invece gli aiuti già usati.

Statistiche definitive
---------------------

- **Illegale:** nessuna mossa, avanzamento, evento statistico o aggiornamento del tentativo; soltanto feedback di interazione. Non compromette l'autonomia.
- **Completato autonomamente:** completamento corretto senza richiedere suggerimenti/soluzione nel tentativo. Una deviazione legale non diventa automaticamente un errore scacchistico e non è un suggerimento.
- **Completato con aiuto:** almeno una richiesta di indizio o soluzione; non è un errore. Gli eventi conservano corso, semimossa e livello dell'aiuto, anche quando si segue un altro ramo.
- **Deviazione riconosciuta:** registrata separatamente e offre il percorso corrispondente. **Fuori percorso:** registrato separatamente senza giudizio scacchistico. Non viene creato alcun nuovo classificatore; il campo degli errori effettivamente verificati rimane zero in assenza di prova, non viene alimentato da semplici difformità rispetto alla linea.

La chiave dei progressi esistente `chessprofessor.openings.v1` e le identità `journey:v1:<corso>:<colore>` rimangono compatibili. `completed`, `clean`, preferiti e contatori precedenti sono preservati. Il vecchio `clean` mantiene il significato storico e non viene trasformato retroattivamente in autonomo/assistito.

I nuovi campi opzionali `sessions[id].training` versione 1 riportano autonomi, assistiti, aiuti, tipi di deviazione ed ultima attività di completamento. `trainingAttempts` conserva i tentativi completati, ciascuno con UUID, schema, identità del percorso, colore, punto di inizio, eventi e risultato. Il tentativo in corso resta nello snapshot con la propria ultima attività. Gli UUID impediscono di registrare nuovamente un completamento al reload; un completamento presente nello snapshot ma non ancora nei progressi viene riconciliato. La UI distingue esplicitamente lo storico precedente non riclassificato.

I nuovi contatori descrivono i completamenti osservati, non certificano padronanza dell'intero repertorio: il punto di inizio è conservato anche quando si parte da un checkpoint. Il vecchio helper `recordOpeningCompletion` rimane disponibile e conserva gli eventuali metadati nuovi.

Retry Lichess
-------------

Stessa API esistente; nessuna richiesta reale durante i test. Risposte valide `ready` e vuote valide `empty` vengono conservate nella cache; richieste simultanee sulla stessa FEN condividono la stessa chiamata. L'annullamento di un chiamante restituisce `aborted`, senza cancellare la richiesta condivisa degli altri.

Rete, timeout, risposta non valida, errori HTTP e limiti del servizio sono distinti dai risultati validi. Nessun errore resta una risposta definitiva in cache: il retry è esplicito, tramite «Riprova frequenze», con almeno un secondo di attesa ordinaria, almeno 60 secondi per 401/403/429, rispetto integrale di `Retry-After` e massimo tre richieste effettive per FEN nella sessione. Nessun ciclo automatico; una risposta vuota non richiede retry. L'allenamento prosegue secondo l'ordine didattico anche senza servizio.

Verifiche effettive
------------------

- **74 test unitari**, cinque file, esecuzione finale 5,04 s: `opening-training-session` 20, `opening-frequency-retry` 17, `opening-curriculum` 4, `opening-library` 6 e `opening-recovery` 27. Include validazione dei 309 corsi e 309 esercizi, compatibilità dei vecchi progressi, ripresa e deduplica, dati incompatibili, ghost-help rifiutato, cache/abort/duplicati/retry e Retry-After di due ore.
- **11 nuovi casi Playwright**, tutti passati in un gruppo finale di 1,5 minuti: desktop 1497×871 e mobile 390×844, due posizioni di ripresa con colore Nero e aiuti, completamento assistito/autonomo, illegali senza statistiche, deviazioni, proposta di ramo e aiuti conservati, curriculum in attesa, cambio famiglia dai Fondamentali, allenamento catalogo, snapshot incompatibile conservato, progressi corrotti non sovrascritti, retry e risposta vuota, compatibilità PGN/RAV/archivio. Motore impedito nei test: nessuna ricerca Stockfish.
- **Due regressioni browser preesistenti**, passate separatamente (22,1 s): preferiti/progressi storici dopo correzione famiglie e allenamento di entrambi i colori. Adattati solo navigazione del test e testo dell'esito alle nuove regole; nessuna suite browser completa ripetuta.
- Build finale `npx.cmd vite build --config scripts/qa-no-env-build.config.js`: passata, senza lettura dotenv. Resta l'avviso sui chunk oltre 500 kB; bundle principale circa 828,48 kB.
- Confronto SHA-256: **140 file sorgente preesistenti fuori perimetro invariati**, inclusi dati delle aperture, classificatore, motore/worker, archivio e fasi 2A–2C. `git diff --check` passato. Snapshot/prove storiche non modificati.

Comandi mirati:

```text
npx.cmd vitest run tests/opening-training-session.test.js tests/opening-frequency-retry.test.js tests/opening-curriculum.test.js tests/opening-library.test.js tests/opening-recovery.test.js
npx.cmd playwright test --config scripts/qa-opening-session.config.js --max-failures=1
npx.cmd playwright test --config scripts/qa-opening-browser.config.js --grep "corrected families retain|both colors train" --max-failures=1
```

File dell'intervento
-------------------

Applicazione: nuovo `src/lib/openingTrainingSession.js`; modificati `src/components/OpeningLibrary.jsx`, `src/lib/openingLibrary.js`, sezione frequenze di `src/lib/openingCurriculum.js`, `src/components/OpeningBranchPanel.jsx`.

Test nuovi: `tests/opening-training-session.test.js`, `tests/opening-frequency-retry.test.js`, `opening-session.spec.js`, `scripts/qa-opening-session.config.js`. Adeguate le sole asserzioni di rete di `tests/opening-curriculum.test.js`; i percorsi di navigazione dei test preesistenti `opening-library.spec.js` e `opening-recovery.spec.js` gestiscono la sessione ora ripristinata. Evidenze nuove in `docs/data/opening-session-3b-{1497,390}-20261104.json`.

Limiti
------

Una sola sessione attiva per browser: ricominciare o scegliere esplicitamente un nuovo allenamento la sostituisce; i completamenti registrati rimangono. Nessuna sincronizzazione o risoluzione di conflitti fra schede/dispositivi. La conservazione dipende dallo storage locale; errori/quota o dati non leggibili vengono segnalati senza sovrascrivere i vecchi progressi. Nessun calendario, intervallo, algoritmo SRS, nuovo errore didattico automatico o modifica ai contenuti. Non avviata la fase successiva.
