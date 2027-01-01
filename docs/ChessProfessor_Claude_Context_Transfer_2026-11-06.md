# CONTEXT TRANSFER — ChessProfessor
**Data:** 6 novembre 2026  
**Scopo:** trasferire a Claude il contesto operativo, le decisioni e lo stato del progetto ChessProfessor, così da poter continuare senza ripetere audit o perdere vincoli.

---

## 1. Ruolo dell'assistente e modo di lavorare

L'utente sviluppa ChessProfessor con Codex in VS Code su Windows. Claude/ChatGPT deve agire soprattutto da **supervisore di prodotto, architettura e qualità**, non limitarsi a eseguire richieste letterali.

Preferenze:
- Rispondere in italiano.
- Essere concisi ma tecnicamente rigorosi; niente spiegazioni generiche o prolisse.
- Quando serve un'azione Codex, fornire **un solo prompt completo, pronto da incollare**, non frammenti di codice o più prompt separati.
- Prima di proporre modifiche, comprendere l'obiettivo UX e mettere in discussione approcci rischiosi.
- Distinguere sempre “test passati” da “esperienza utente realmente soddisfacente”.
- Preservare tutto il lavoro esistente, evitare audit e suite costose già eseguite, ridurre consumo di token.
- Chiedere all'utente quando una decisione architetturale importante non è già definita; non inventare preferenze.
- Non avviare attività successive automaticamente se l'utente deve prima approvarle.

## 2. Repository, cartelle e regole Git

Repository GitHub:  
https://github.com/carlopognant-spec/ChessProfessor

**Worktree permanente e cartella attiva di sviluppo:**
`C:\Users\carlo\Documents\ChessProfessor\worktrees\grande-candidate-20261030`

**Branch attivo:**
`work/grande-candidate-20261030`

Il repository Git principale è originariamente sul Desktop. `main` è rimasto protetto ed è più vecchio; Codex lavora nella worktree separata. Le worktree condividono la storia Git, ma hanno directory e branch di lavoro distinti.

Commit locali autorizzati sul branch sperimentale:
- `71709a1b1d89354e76e637b540b78263649528cb`
- `111fb27b1d8157934a22ac6c2897516bbeab5314`

Dopo il secondo commit, il lavoro successivo è rimasto non committato, salvo futura autorizzazione esplicita.

**Regole inderogabili:**
- Nessun commit, push, merge, rebase, deploy o modifica a `main` senza autorizzazione esplicita.
- Non copiare alla cieca file tra worktree e cartella Desktop.
- Dieci file P0 protetti (uno modificato e nove non tracciati) vanno preservati byte-per-byte e verificati tramite SHA-256.
- Non sovrascrivere o alterare checkpoint esistenti.
- Prima di interventi significativi: controllare branch, HEAD, stato Git, modifiche locali e checkpoint.
- Backup in `C:\Users\carlo\Documents\ChessProfessor-checkpoints\`.

Checkpoint importanti:
- `20261104-204645Z-openings-recovery`
- `20261104-230502Z-opening-srs-3c`
- `20261105-113541Z-personal-repertoires-3d`
- `20261105-120930Z-final-consolidation`
- `20261105-131526Z-game-repertoire-3e`
- `20261105-173601Z-consolidation-3e-3f`
- **Ultimo checkpoint verificato:** `C:\Users\carlo\Documents\ChessProfessor-checkpoints\20261105-235656Z-e1b-final`  
  Comprende SHA-256, bundle e ripristino indipendente verificato.

Documentazione di handoff esistente: `docs/PROJECT-HANDOFF-20261105.md`.

## 3. Stato tecnico e funzionalità già realizzate

Stack: React 19, Vite 5, Stockfish 19 WASM Full via Worker, test Vitest e Playwright.

Funzionalità importanti:
- Analisi con Stockfish Full, MultiPV e cache.
- Classificatore Grande V3 già implementato.
- PGN strutturato con RAV annidate, conservazione di varianti, salvataggio, ricaricamento ed esportazione.
- Navigazione interattiva di varianti e sottovarianti; analisi Stockfish sui rami.
- Allenamento aperture con sessioni persistenti.
- SRS ibrido con valutazione automatica e override manuale opzionale.
- Repertori personali multipli, linee create/importate, editor, versionamento delle linee, import/export.
- Confronto delle partite giocate con il repertorio, esercizi mirati e collegamento con SRS.
- Protezione da perdita di modifiche non salvate.

**Vincoli motore:**
- Non riavviare, riaddestrare o cambiare soglie di Grande V3 senza una decisione separata.
- L'utente vuole Stockfish Full live per qualsiasi posizione, incluse mosse fuori repertorio e continuazioni ipotetiche.
- Non sostituire il motore Full con Lite per l'analisi principale.
- Non usare valutazioni pre-calcolate come sostituto dell'analisi live.
- Evitare analisi Stockfish massive se non necessarie.

## 4. Biblioteca aperture: numeri e contenuti

Conteggi noti:
- **309 corsi/percorsi**
- **309 esercizi corrispondenti**
- **48 percorsi siciliani**
- **37 famiglie**
- Catalogo ECO separato: **12.377 record**, non sono 12.377 corsi.

La biblioteca è stata recuperata e consolidata in varie fasi. Non confondere record ECO, linee, corsi ed esercizi.

Non creare corsi o rami in massa senza audit e priorità. Non adottare il numero di linee di ChessReps come target artificiale. Evitare scraping dei contenuti di ChessReps; usare solo fonti/dataset legalmente riutilizzabili e scrivere spiegazioni originali.

## 5. Fasi completate

### Fasi 3A–3F
- Recupero selettivo di corsi storici, incluse 23 linee siciliane; totale 309.
- Sessioni persistenti, distinzione tra completamento autonomo e completamento con aiuto.
- SRS con intervalli locali, override facoltativo e sezione “Ripassa oggi”.
- Repertori personali multipli, linee manuali e PGN/RAV, revisioni stabili, editor, export.
- Confronto partite/repertorio e generazione esplicita di esercizi mirati.
- Correzione di perdita modifiche in caso di errore salvataggio; protezioni per uscita/route.

### Opening Experience A–C
Obiettivi UX emersi dai test dell'utente: annotazioni sulla scacchiera, navigazione da tastiera, feedback chiaro, risposta avversaria non troppo rapida, barra valutazione, commenti utili e audio soddisfacente.
- A: annotazioni blu, selezione quadrati, navigazione, barra valutazione e integrazione motore.
- B: feedback verde/rosso per mosse, gestione alternative valide e suggerimenti tattici verificati.
- C: quattro suoni CC0 distinti (mossa, cattura, scacco, arrocco), impostazione on/off persistente.
L'utente ha accettato i suoni per il momento. A–C considerate completate.

### Fase D — qualità editoriale pilota
Percorsi pilota:
- `caro:panov`
- `italian:two-knights`

Sono state introdotte **32 spiegazioni originali e 32 domande**, associate a sequenza, colore e posizione. Verificati risposte avversarie, storico, indizi, reload, completamento SRS e duplicazioni.
L'utente ha valutato personalmente il risultato **90–95% perfetto**. Questo giudizio riguarda i due percorsi pilota, non tutti i 309.

Problema segnalato dall'utente: domanda generica «Quale manovra crea collegamenti verso c6 e prepara il seguito?»; non chiarisce quale mossa scegliere. È stato individuato in relazione a 13…Tc8 nell'Avanzata e 14…Tc8 nel Panov.

Rapporto: `docs/OPENING-EXPERIENCE-D-20261105.md`.

### Fase E — audit copertura
Audit in sola lettura. Confermati 309 percorsi/esercizi, 48 siciliane, 12.377 record ECO distinti.
Risultati:
- 45,13% delle coppie con nota scritta.
- 96,11% delle domande ancora automatiche.
- Domanda ambigua su …Tc8 e duplicazione dopo l'indizio.
- Cinque finali sotto scacco.
- Tre rami candidati mancanti, anche per possibili trasposizioni.
- Copertura qualitativa campionaria, non verifica completa di ogni corso.

Rapporto: `docs/OPENING-EXPERIENCE-E-20261106.md`.

### Fase E1 — domande e duplicazione
- Corrette domande su 13…Tc8 e 14…Tc8, più dieci quesiti analoghi nei percorsi pilota.
- Eliminata la duplicazione alla radice: il primo indizio aggiunge solo l'aiuto, senza ripetere domanda e contesto.
- 172 test unitari, 29 casi browser e 4 ricontrolli desktop/mobile, build riuscita.
- Nessuna sequenza modificata.
Rapporto: `docs/OPENING-EXPERIENCE-E1-20261106.md`.

### Fase E1b — cinque finali sotto scacco: BLOCCATA
Le cinque sequenze non sono state modificate. Codex ha verificato che estenderle mantenendo gli ID renderebbe incompatibili le sessioni precedenti e indisponibili vecchi ripassi. Ha correttamente rispettato il vincolo di fermarsi.
- 67 test unitari, 12 controlli browser e build superati sulla versione esistente e sul problema di compatibilità.
- Nessuna ricerca Stockfish eseguita.
- Nessun commit/push/merge/rebase/deploy.
- E2 non avviata.
Rapporto: `docs/OPENING-EXPERIENCE-E1B-20261106.md`.
Checkpoint E1b sopra indicato, verificato con SHA-256, bundle e restore indipendente.

## 6. Decisione architetturale attuale: versionamento varianti (opzione B)

L'utente ha scelto **B — continuità controllata dei progressi**.

Prima di correggere le cinque sequenze, implementare un sistema di versionamento sicuro, con questi requisiti:

1. ID pubblico del percorso stabile, ma revisioni della sequenza distinguibili.
2. Modifiche editoriali non azzerano i progressi.
3. Se una variante viene estesa, conservare lo storico e trasferire solo progressi associabili con certezza alle posizioni/mosse rimaste identiche.
4. Le nuove mosse non devono risultare automaticamente apprese.
5. Una vecchia sessione incompleta non deve riprendere silenziosamente su una sequenza incompatibile.
6. Lo storico SRS delle revisioni precedenti deve restare consultabile e recuperabile.
7. Nessun trasferimento ambiguo tra rami, trasposizioni o posizioni non verificabili.
8. Migrazione locale idempotente, resistente a errori, non distruttiva: non cancellare i dati originali prima di aver verificato la migrazione.
9. Analizzare il sistema di revisioni già esistente nei repertori personali e riutilizzarlo, se adatto; evitare un secondo sistema incompatibile.

Test richiesti:
- Variante estesa con prefisso invariato.
- Modifica nel mezzo della sequenza.
- Modifica editoriale soltanto.
- Sessione salvata con revisione precedente.
- Ripassi SRS già programmati.
- Migrazione ripetuta.
- Errore di persistenza.

**Ultimo prompt già dato a Codex:** implementare questo versionamento, leggere rapporto E1b e documentazione 3C–3F, creare checkpoint prima, implementazione minima compatibile, test mirati, rapporto `docs/OPENING-VERSIONING-20261106.md`, checkpoint finale verificato. Nessun commit/push/merge/rebase/deploy. Non correggere ancora le cinque linee. Non iniziare E2. Non spegnere automaticamente il PC.

Al prossimo aggiornamento, chiedere all'utente il risultato di Codex e verificare che il versionamento sia stato effettivamente implementato e testato prima di procedere.

## 7. Roadmap dopo il versionamento

Ordine previsto:
1. Leggere e valutare il rapporto `OPENING-VERSIONING-20261106.md`.
2. Verificare test di migrazione e compatibilità con sessioni/SRS precedenti.
3. Solo se sicuro, riprendere E1b: correggere i cinque finali sotto scacco con continuazioni didatticamente sensate, non solo mosse legali. Nessuna lunghezza fissa; un percorso può terminare dopo tattica, idea strategica o transizione al mediogioco.
4. Dopo le correzioni, pianificare E2: migliorare progressivamente domande automatiche e spiegazioni nei restanti corsi, con priorità per famiglia e rilevanza didattica; non riscrittura massiva cieca.
5. Valutare separatamente i tre rami candidati mancanti.

Non modificare globalmente il limite di 32 semimosse senza analizzarne tutte le dipendenze. Non allungare automaticamente tutte le linee.

## 8. Protezione e gestione del lavoro

- Prima di ogni fase, leggere i rapporti pertinenti e controllare stato Git/worktree.
- Evitare suite generali, browser test estesi e audit ripetuti quando bastano test mirati.
- Documentare i test realmente eseguiti, senza dichiarare copertura non verificata.
- Creare checkpoint per interventi rischiosi e verificarne integrità/recuperabilità.
- Non dichiarare che un file è stato modificato o un test superato senza evidenza dal report/strumento.
- L'utente ha detto di essere stanco; non proporre lavoro accessorio o prompt enormi non necessari.
- Il piano Plus/Codex può terminare, ma repository, Git e worktree locali continueranno a esistere.
- Non programmare spegnimento automatico: il precedente suggerimento `shutdown /s /t 120` era errato per un arresto non forzato, perché un timeout positivo può forzare la chiusura delle app anche senza `/f`. L'utente può spegnere Windows normalmente.

## 9. Altri progetti e interessi (solo se rilevanti)

L'utente studia ITS ICT Piemonte, corso GenAI Specialist; ha lavorato su RAG, sistemi multi-agente, machine learning, FastAPI e LangGraph. Usa Codex in VS Code. Tooling già installato da riutilizzare senza reinstallare: Caveman lite, Ponytail 5.3.2 plugin lite, multi-agent roles `practice_core_tests` e `practice_progress`, REA/MCP quando pertinente.

In futuro vuole ideare una repository GitHub originale e ad alto impatto in ambito risparmio token/workflow agentici, con ambizione simile a Ponytail/Caveman/REA ma funzione diversa.

---

## Istruzione iniziale per Claude

Prima di proporre modifiche, conferma di aver compreso:
- la worktree e il branch corretti;
- i vincoli Git e i dieci file P0;
- che la fase attuale è **implementazione del versionamento con continuità controllata (opzione B)**;
- che le cinque sequenze sotto scacco NON sono ancora state modificate;
- che E2 non è iniziata;
- che non devi rifare gli audit precedenti né avviare attività non autorizzate.

Chiedi all'utente il rapporto di Codex sulla fase di versionamento se non è già disponibile. Procedi con un solo prompt Codex completo quando serve.
