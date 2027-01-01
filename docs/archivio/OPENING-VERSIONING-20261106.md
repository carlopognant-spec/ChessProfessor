# Versionamento dei percorsi e continuità controllata — opzione B

6 novembre 2026. Worktree permanente `C:\Users\carlo\Documents\ChessProfessor\worktrees\grande-candidate-20261030`, branch `work/grande-candidate-20261030`, HEAD `111fb27b1d8157934a22ac6c2897516bbeab5314` invariati. Letti E1b e i rapporti 3C–3F; controllati sorgenti, chiamanti e checkpoint prima dell'intervento. Le modifiche locali precedenti sono preservate.

**Implementato il versionamento; le cinque sequenze sotto scacco restano originali. E1b scacchistica non completata, E2 non avviata.**

## Architettura adottata

Si estende la rappresentazione già usata dalle linee personali: revisione serializzata dai soli campi che identificano la sequenza. Nessun secondo catalogo, registro editoriale numerico o scheduler parallelo.

- L'ID pubblico del corso/esercizio rimane identico. `routeKey` continua a contenere ID e intera sequenza SAN.
- `courseRevision` conserva ID, famiglia e mosse; per gli esercizi anche tipo, colore e checkpoint iniziale. Titoli, spiegazioni e piani non cambiano la revisione. La forma personale con `lineRevision` e gli ID personali esistenti restano invariati.
- Le revisioni legacy serializzate dall'intero oggetto sono confrontate proiettando gli stessi campi. Non si riscrivono le revisioni negli eventi storici.
- Le nuove schede hanno identità `[courseId, side, startPly, revision]`. Le chiavi legacy a tre campi restano valide e continuano a essere usate finché rappresentano la stessa sequenza. Una sequenza nuova riceve una scheda distinta.
- Lo scheduler rimane versione **1**, con le stesse formule, gradi, intervalli, date locali, correzione facoltativa e UUID di deduplica. Il calendario usa schema/storage **2** soltanto per conservare contemporaneamente le revisioni.

Il registro SRS conserva nelle revisioni tutte le mosse necessarie per ricostruire le posizioni dalla posizione iniziale standard. Il recupero verifica legalità e SAN tramite Chess. Per le revisioni precedenti l'interfaccia usa spiegazioni neutrali della sequenza conservata; non applica alle vecchie mosse i nuovi piani editoriali. Le note pilota già esistenti richiedono l'esatta sequenza prima di comparire.

## Regole di conservazione e trasferimento

| Cambiamento | Progressi e calendario | Sessione interrotta |
| --- | --- | --- |
| Sole spiegazioni/titolo | Identità compatibile, stessi intervalli, ripetizioni e scadenze; nessun azzeramento. | Ripresa normale dopo verifica di mosse, FEN e stato. |
| Estensione con prefisso integralmente identico | Il ripasso precedente conserva il proprio endpoint, colore e checkpoint. L'interfaccia esplicita il tratto conservato e il numero di nuove semimosse. | Nessuna ripresa automatica sul percorso più lungo. Recupero esplicito della vecchia sequenza. |
| Modifica nel mezzo, accorciamento o ordine diverso | Vecchia sequenza e calendario consultabili e ripassabili separatamente; nessun calendario esteso o trasferimento parziale dedotto. | Recupero esplicito della revisione precedente, se l'intero snapshot è validabile. |
| Altro ramo, trasposizione, ID/famiglia diversi | Nessuna associazione dei progressi, anche con posizione finale equivalente. | Nessuna sostituzione automatica. |
| Fonte personale eliminata/modificata, esercizio revocato | Storico visibile, nessuna riattivazione della fonte o del calendario operativo. | Restano i vincoli 3D/3E. |

Per un prefisso esatto, **«Studia le nuove mosse»** avvia volontariamente il percorso corrente dal vecchio endpoint. Fino a quando l'utente non gioca le mosse richieste non si registra alcun ripasso aggiuntivo. Il completamento crea una scheda nuova dal checkpoint di continuazione, con una sola ripetizione e il suo calendario. Non eredita lo stage del prefisso e non conta come completamento integrale dalla posizione iniziale. Il prefisso conserva il calendario precedente. Se il seguito non contiene mosse del colore allenato, questo avvio parziale non viene offerto: resta il normale avvio del percorso completo.

La corrispondenza richiede stesso ID, famiglia, contesto di esercizio e identica sequenza dall'inizio fino all'endpoint precedente. Non si usa una sola FEN, una trasposizione, la SAN isolata, l'indice nell'elenco o un ramo vicino. Un progresso ottenuto da un checkpoint non viene descritto come apprendimento delle mosse che lo precedono.

Le revisioni sostituite dal vecchio scheduler sono ricostruite dalle catene `before`: calendario, eventi e correzioni restano consultabili in **«Revisioni precedenti e progressi conservati»**. Il recupero di una sequenza già sostituita può continuare dal suo snapshot esatto; il validatore ammette il collegamento fra schede soltanto con identiche sequenza, revisione, colore e semimossa iniziale. Conserva il controllo di cicli e coerenza degli snapshot. Nessun evento viene copiato o contato due volte.

I contatori 3B in `chessprofessor.openings.v1` rimangono cumulativi e sono presentati come storico di tutte le revisioni. La scheda del corso indica «già affrontata» soltanto con un tentativo della sequenza attuale avviato dall'inizio; i vecchi contatori senza sequenza verificabile restano storici, senza riclassificazione o date/gradi inventati.

## Migrazione locale e gestione degli errori

1. Leggere e validare il calendario v2, oppure il v1 se v2 non esiste.
2. Salvare una sola volta `chessprofessor.opening-versioning-backup.v1`: stringhe originali di SRS v1, sessione e progressi 3B. Verificarne contenuto e rilettura prima di proseguire.
3. Salvare `chessprofessor.opening-srs.v2` e verificare la rilettura esatta. Nella prima migrazione cambiano soltanto la versione esterna; item, eventi, date e snapshot restano identici.
4. Abilitare i normali salvataggi di sessione e progressi soltanto dopo il controllo. `chessprofessor.opening-srs.v1` **non viene cancellato né aggiornato**. Anche il backup iniziale rimane intatto.

La migrazione ripetuta legge la stessa v2 e non genera eventi, scadenze, revisioni o backup nuovi. Dati corrotti/versioni sconosciute non sono sostituiti da un calendario vuoto. Se backup o scrittura/rilettura falliscono, l'interfaccia sospende gli avvii e i salvataggi di allenamento, conserva gli originali e offre **«Riprova salvataggio aperture»**. I repertori personali mantengono la loro persistenza separata già esistente.

Un errore di salvataggio dopo un ripasso conserva il calendario completo in memoria, segnala il problema e abilita il retry dello stesso stato, senza ripartire dal calendario precedente. `beforeunload` protegge le scritture non riuscite; non costituisce una garanzia contro chiusure forzate del browser.

Recupero tecnico, senza cancellazioni: esportare/copiarne prima le stringhe originali dal backup e la v2 corrente, validare la copia con `validateOpeningSrs`, quindi usare le revisioni conservate per il recupero esplicito. Lo storage v1 resta una copia pre-migrazione, **non** un calendario aggiornato dopo nuovi ripassi. Nessun dato del profilo browser personale è stato letto o modificato per i test.

## File della sola modifica

Sorgenti modificati:

- `src/lib/openingTrainingSession.js`: revisione strutturale, confronto legacy e ricostruzione prudente delle vecchie sequenze.
- `src/lib/openingSrs.js`: schema 2 compatibile con v1, schede per revisione e lettura dello storico; formule dello scheduler conservate.
- `src/components/OpeningLibrary.jsx`: migrazione, recupero esplicito, avvii per revisione, retry e protezione delle scritture fallite.
- `src/components/OpeningSrs.jsx`: storico consultabile, ripasso della vecchia sequenza e continuazione dal prefisso verificato.
- `src/components/OpeningCourses.jsx`: indicazioni di progresso riferite alla sequenza realmente studiata.
- `src/opening-library.css`: disposizione responsive delle azioni dello storico.

Aggiunti `src/lib/openingVersioningStorage.js`, `tests/opening-versioning.test.js`, `opening-versioning.spec.js`, `scripts/qa-opening-versioning.config.js` e questo rapporto. Aggiornati i test `opening-srs` e i gate unitari/browser E1b alle identità indipendenti; nei browser editorial/feedback/interaction la sola chiave del calendario attivo passa da v1 a v2. Le fixture E1b incompatibili usano una sequenza diversa in memoria, perché una modifica alle sole spiegazioni ora è compatibile. La regressione `opening-srs.spec.js` chiude esplicitamente l'anteprima dopo una deviazione, come richiesto dal flusso introdotto nelle fasi precedenti. Nessuna delle cinque definizioni pubblicate è cambiata.

Gli script locali di checkpoint, confronto hash e configurazione combinata delle regressioni restano in `.cache`, esclusi da Git. Non sono dipendenze dell'applicazione.

## Verifiche eseguite

- **106 unitari passati, 9 file**, esecuzione finale 4,46 s. Estensione, cambiamento nel mezzo, trasposizione con uguale posizione, testi compatibili, sessione precedente, calendario programmato, entrambi i colori/checkpoint, migrazione ripetuta, errori di persistenza e rilettura, recupero di un evento già sostituito dal v1, catene corrotte. Incluse compatibilità personale/allenamenti confermati, risposte avversarie persistenti e integrità dei 309 corsi + 309 esercizi.
- **7 nuovi browser passati in un unico gruppo, circa 1 minuto**, Edge headless e contesti isolati: desktop 1497×900 e mobile 390×844 per recupero della vecchia sessione e mancato completamento automatico della corrente; modifica editoriale; fallimento separato di backup e calendario con blocco degli avvii e retry; ripasso storico con scrittura fallita e retry; studio reale del seguito con nuova scheda SRS dal checkpoint. Nessun Worker/motore ammesso. Nessun errore JS o overflow nei due flussi responsive verificati.
- **12 regressioni browser E1b passate:** i cinque finali originali su desktop/mobile, completamento e reload con calendario, due sessioni di sequenza incompatibile conservate. Nel medesimo gruppo passati i due casi SRS desktop/mobile di automatismo, correzione, reload, secondo ripasso e coda. Il caso SRS successivo è andato in timeout: la vecchia fixture tentava di inserire una mossa mentre l'anteprima di deviazione era ancora aperta. Aggiornata la sola fixture con «Riprova la posizione», i **sei casi SRS rimanenti sono passati in un gruppo separato** (1,2 minuti): aiuti/deviazioni, mezzanotte/cancellazione, calendario corrotto conservato, nessun backfill legacy, riconciliazione alla data originale, esercizio/checkpoint. Nessuna modifica applicativa richiesta da questo timeout. Non è un'unica esecuzione di 20 casi tutta verde.
- **Build finale no-env passata**, 198 moduli, 6,11 s; rimane l'avviso preesistente sui chunk oltre 500 kB. Nessuna dipendenza installata o configurazione globale modificata. `git diff --check` passato.
- **SHA-256 rispetto al checkpoint iniziale:** 2.578 file preesistenti identici, 13 cambiati nel solo perimetro elencato, nessun file mancante. Dieci P0 verificati anche contro il manifest precedente. Definizioni, ID e asset dei 309 corsi/esercizi, V3, classificatore, motori/worker, PGN/RAV, archivi, repertori personali e rapporti delle fasi precedenti identici. HEAD/branch invariati e indice vuoto.

Una prima esecuzione dei nuovi test ha rilevato la compressione del testo storico su mobile dopo l'aggiunta del secondo pulsante: corretta la disposizione delle sole righe storiche, poi superato l'intero gruppo di sette. I test iniziali che descrivevano il vecchio reset editoriale e la sovrascrittura della scheda sono stati aggiornati alle nuove regole. Un tentativo di avviare le regressioni mentre il server del primo gruppo era ancora attivo è stato rifiutato per porta occupata; non è conteggiato come test passato.

```powershell
npx.cmd vitest run tests/opening-versioning.test.js tests/opening-srs.test.js tests/opening-e1b-compatibility.test.js tests/opening-training-session.test.js tests/opening-recovery.test.js tests/personal-training-srs.test.js tests/repertoire-study.test.js tests/opening-reply-session.test.js tests/personal-repertoires.test.js
npx.cmd playwright test --config scripts/qa-opening-versioning.config.js --max-failures=1
npx.cmd playwright test --config scripts/qa-opening-e1b.config.js --max-failures=1
npx.cmd playwright test --config scripts/qa-opening-srs.config.js --max-failures=1
npx.cmd vite build --config scripts/qa-no-env-build.config.js
git diff --check
```

## Checkpoint e conservazione

Iniziale verificato **prima delle modifiche applicative**:

`C:\Users\carlo\Documents\ChessProfessor-checkpoints\20261106-062929Z-opening-versioning-initial`

2.591 file, 293.156.533 byte, manifest SHA-256, dieci P0 separati, bundle Git verificato e clone indipendente con overlay dello stato non committato. Confrontati anche HEAD, stato Git e file ripristinati.

Checkpoint finale, con esito definitivo registrato in `verification.json`:

`C:\Users\carlo\Documents\ChessProfessor-checkpoints\20261106-064650Z-opening-versioning-final`

Stessa procedura di copia, verifica SHA-256, dieci P0, bundle e ripristino indipendente; nessun checkpoint precedente sovrascritto. Esclusi `.env*`, credenziali/chiavi e directory ignorate (`node_modules`, `dist`, `.cache`). Il template `.env.example` non è letto/coperto dall'overlay e resta nella storia Git. I checkpoint non contengono il profilo locale del browser personale.

## Limiti e condizioni per riprendere E1b

- Cambiamenti nel mezzo: non esiste evidenza per assegnare automaticamente parte di un intervallo SRS dell'intera vecchia linea al prefisso comune. La parte rischiosa resta sospesa: si conserva e ripassa la vecchia sequenza; la nuova parte dallo scheduler iniziale. Nessuna migrazione fra trasposizioni o rami.
- Se una sessione contiene altri corsi completati o alternative divenuti incompatibili, il recupero dell'intero curriculum può ancora essere rifiutato. Non si inventano revisioni dei rami mancanti né si rimuovono silenziosamente riferimenti: snapshot originale e backup restano recuperabili tecnicamente.
- Fonti eliminate/revocate restano indisponibili per l'allenamento; lo storico SRS è consultabile. Non si aggiunge un ripristino editoriale di documenti personali eliminati.
- Storage locale e quota del browser: mantenere v1, backup e v2 aumenta lo spazio occupato. Nessuna eliminazione automatica. Nessuna sincronizzazione o risoluzione di conflitti fra tab, dispositivi o vecchie versioni dell'app che continuassero a scrivere v1. Non eseguiti esaurimento reale della quota, suite generale, benchmark o ricerche Stockfish.

Per riprendere E1b occorre scegliere e motivare scacchisticamente le risposte nei cinque casi indicati nel rapporto E1b, modificare solo i contenuti autorizzati mantenendo gli ID, quindi verificare su ciascuna nuova sequenza: legalità e posizione finale, continuità del vecchio prefisso per entrambi i colori, recupero esplicito della sessione precedente e primo apprendimento del seguito. Il versionamento supera il precedente blocco tecnico per estensioni esatte, **non** certifica la qualità delle continuazioni ancora da scegliere. Prima dell'intervento futuro creare un nuovo checkpoint e ricontrollare P0/contenuti congelati.

Nessun commit, push, merge, rebase, deploy, avvio E2 o spegnimento del PC eseguito o programmato.
