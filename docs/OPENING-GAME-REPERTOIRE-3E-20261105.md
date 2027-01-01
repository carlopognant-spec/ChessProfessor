# Fase 3E — partite personali, deviazioni e allenamento su conferma

Intervento nella worktree permanente `C:\Users\carlo\Documents\ChessProfessor\worktrees\grande-candidate-20261030`, branch `work/grande-candidate-20261030`, HEAD `71709a1b1d89354e76e637b540b78263649528cb`. Nessun commit, push, merge, deploy o nuova ricerca Stockfish. La richiesta 3E supera il precedente stop dell'handoff; nessuna fase successiva è autorizzata.

Stato: **3E.0–3E.5 completate**, con le limitazioni esplicite sotto riportate.

## 3E.0 — sicurezza e architettura

Stato iniziale: esattamente i dieci residui P0 indicati nell'handoff, conservati. Checkpoint nuovo `C:\Users\carlo\Documents\ChessProfessor-checkpoints\20261105-131526Z-game-repertoire-3e`: **2.547 file, 292.807.694 byte**, copie SHA-256 confrontate, stato/diff/riferimenti Git e bundle verificato. Esclusi dipendenze, build, cache, puntatore Git e nomi `.env*`, senza leggere questi ultimi. Nessun dato del profilo browser reale letto o modificato.

Baseline mirata: 52 test passati su integrità dei corsi, repertori, SRS e navigazione PGN. Componenti e sorgenti effettivi confrontati con i rapporti 3C/3D e l'handoff.

L'integrazione aggiunge un confronto puro e metadati di selezione degli esercizi. Riusa AST/mainline PGN, trie dei percorsi preparati, regole Chess, scacchiera e navigazione esistenti, allenamento 3B e scheduler/interfaccia 3C. Non aggiunge parser, editor, archivio partite o algoritmo SRS. Lo stato dei repertori è condiviso tra analisi e biblioteca tramite `useRepertoireWorkspace`; leggere/confrontare non scrive nello storage delle selezioni.

## 3E.1 — confronto e trasposizioni

`repertoireComparison.js` riceve il documento validato e i percorsi attivi di un repertorio. Confronta esclusivamente `document.moves` e le FEN della **mainline**; RAV analitiche non sono mosse effettivamente giocate. Più repertori selezionati producono risultati distinti, senza fonderne identità o progressi. Il colore deriva dal nome giocatore già configurato se corrisponde univocamente alle intestazioni; altrimenti viene richiesto esplicitamente. Sono disponibili anche scelta e correzione manuali.

Gli stati distinguono mossa preparata, trasposizione, deviazione dell'utente, risposta avversaria non coperta, fine della linea preparata e mosse non confrontabili. Un percorso concluso senza continuazioni è assenza di copertura, non una deviazione rispetto a una mossa consigliata inventata. Le alternative mostrate provengono soltanto dai successori salvati nel repertorio.

Il trie riusa i prefissi comuni per costruire un indice di confronto. Le trasposizioni richiedono stessa posizione iniziale standard, stessa semimossa, stessa posizione con turno/arrocco/en passant legale, stesso multinsieme dell'intera cronologia UCI distinto per colore e nessuna posizione ripetuta nei due prefissi. La sola FEN non basta. In caso di apparente scarto si cerca il primo ricongiungimento compatibile entro i percorsi preparati: le mosse intermedie sono segnalate come ordine trasposto, evitando false deviazioni iniziali. La ricerca comprende anche altri rami prima scartati da un prefisso esatto. Sequenze, rami e provenienze restano distinti.

Dopo un'uscita senza ricongiungimento verificabile, le mosse successive sono **non confrontate**: non vengono inventate ulteriori deviazioni. Partite incomplete confrontabili riportano soltanto il tratto effettivamente giocato. PGN da posizione iniziale personalizzata e varianti scacchistiche non standard restano importabili nell'analisi esistente, ma il confronto con i repertori personali attuali dichiara esplicitamente l'incompatibilità.

## 3E.2 — interfaccia

«Confronta con il repertorio» è contestuale alla partita attiva, anche aperta dall'archivio. Il pannello usa il layout di analisi, senza altre scacchiere o notazioni interattive. Mostra colore, repertori scelti, tratto riconosciuto, punto fuori preparazione, SAN effettiva, continuazioni preparate e limiti di copertura. I comandi prima/dopo una segnalazione selezionano la mainline sulla scacchiera esistente, anche se prima si stava esplorando una RAV. Non cambiano documento, analisi o classificazioni.

Le spiegazioni sono descrizioni verificabili dei contenuti salvati, senza attribuire qualità scacchistica alle deviazioni o inventare teoria. Il confronto è memoizzato sulle sue sorgenti, non sulla posizione visualizzata: navigare non ripete il confronto.

## 3E.3 — modalità B, conferma e persistenza

Solo una deviazione dell'utente con continuazione preparata verificabile offre «Aggiungi all'allenamento». Se più linee sono disponibili occorre scegliere quella esatta, anche quando la prima SAN coincide ma i seguiti differiscono. L'utente può ignorare, confermare o revocare. Una risposta avversaria fuori copertura non crea un esercizio per il colore dell'utente.

`repertoireStudy.js` conserva le sole selezioni nella chiave **`chessprofessor.repertoire-study.v1`**, schema 1. Non è un altro archivio PGN: registra UUID della selezione, titolo, colore, checkpoint, continuazione personale e provenienza. Quest'ultima include ID della partita, ramo `main`, base FEN, mainline completa realmente giocata, semimossa/SAN/FEN dell'evento, repertorio e sua revisione, documento, linea e revisione. Le partite archiviate mantengono il loro ID; per importazioni non salvate l'identità è derivata da posizione iniziale, intestazioni ordinate, risultato e mainline, escludendo commenti e RAV analitiche. Il confronto non salva automaticamente la partita. Questa precisazione documentale, verificata nel collaudo 3F, descrive il codice già presente alla fine della 3E.

La conferma ricontrolla la proposta contro il confronto e la linea corrente; non si accetta una raccomandazione fabbricata dal chiamante. La chiave dell'evento include partita, sequenza, posizione nel percorso, colore e revisione della linea: clic ripetuti o reload non duplicano la selezione. La revoca conserva metadati e storico; riconfermare lo stesso evento riattiva il medesimo UUID. Date di revoca non retrocedono rispetto alla creazione.

Schema, sequenze legali, posizione, riferimenti, revisioni e unicità sono validati. Dati corrotti o versioni sconosciute sono conservati senza sovrascrittura e impediscono nuove scritture di selezioni. Fallimenti di quota/storage sono visibili e mantengono lo stato soltanto in memoria. Repertori pubblicati e personali non sono modificati dalla conferma.

La lista «Allenamenti confermati» è condivisa tra confronto e pagina dei corsi, per consultazione successiva. Quando una linea cambia o viene eliminata, la selezione viene indicata come non disponibile; non viene trasferita alla linea nuova. Rinominare o aggiornare commenti conservando la stessa sequenza/revisione della linea mantiene invece la compatibilità.

## 3E.4 — stesso allenamento e stesso calendario

Le selezioni compatibili diventano esercizi `targeted:<UUID>` tramite un adattatore. Partono dal checkpoint della linea scelta e allenano il suo seguito con il colore corretto. Mantengono separate cronologia della partita e cronologia preparata, anche dopo una trasposizione. Usano indizi, blocco delle illegali, risultati autonomi/assistiti, UUID dei tentativi e ripresa 3B esistenti. Prima di sostituire una sessione interrotta viene chiesta conferma; annullare conserva il tentativo.

Il confronto e la conferma **non creano un risultato SRS inventato**. Gli esercizi confermati sono subito consultabili e avviabili nella lista; il primo completamento effettivo applica lo scheduler 3C. Intervalli invariati: Facile 1/3/7/14/30/60/90 giorni, Difficile metà con minimo uno, Da ripetere uno. Valutazione automatica e correzione facoltativa restano distinte dall'esito oggettivo. Le scadenze compaiono nel medesimo «Ripassa oggi», con avvio del checkpoint esatto.

Revocare o cambiare la fonte esclude l'esercizio dalle proposte attuali; i record 3B/SRS restano nelle chiavi esistenti. Una sessione incompatibile viene segnalata e conservata, senza attribuirla a un altro contenuto. Non ci sono un calendario parallelo o doppie registrazioni.

## 3E.5 — verifiche

Risultati effettivamente osservati, senza sommare le ripetizioni intermedie:

- **165 unitari, 11 file, unica esecuzione finale passata (5,50 s)**: confronto 17, selezioni/allenamento/SRS 10, recovery 27, repertori 11, integrazione personale/SRS 4, sessioni 20, scheduler 10, documenti PGN 24, modifica RAV 13, navigazione PGN 4, analisi di posizione 25. Inclusi trasposizioni con ordini/storie diversi, no confronto delle RAV analitiche, conferme/ignorati/revoche/deduplica, commenti/rinomine compatibili, fonti cambiate/eliminate e calendario esistente.
- **11 nuovi browser, unica esecuzione finale passata (49,3 s)**: Edge/Chromium headless, contesti isolati e orologio controllato; desktop 1497×871 e mobile 390×844. Posizione prima/dopo la deviazione, scelta della linea, nessuna aggiunta automatica, ripetizione della conferma, aiuti/illegali/ripresa, risultato autonomo e assistito, grado manuale, scadenza e avvio esatto, revoca e storico, fonte modificata, dati corrotti, fallimento simulato dello storage, sostituzione annullata, colore Nero identificato e convivenza con il calendario pubblicato. Una regressione verifica conferma → salvataggio di sola RAV analitica → riconferma: identità ed esercizio restano unici.
- **29 regressioni browser 3B/3C/3D passate**, gruppo separato unico di 3,9 minuti; **3 regressioni browser PGN/archivio passate**, altro gruppo di 28,0 s. Non sono presentate come un'unica esecuzione di 43 casi. Le verifiche delle aree non coinvolte dall'ultima correzione dell'identità sono state riutilizzate.
- **Performance/layout**: strumentazione browser della funzione di confronto conferma che navigazione e frecce non la rieseguono. Nessun overflow nei flussi misurati; controllate tutte le 64 case sui due viewport. Screenshot desktop/mobile in `.cache/repertoire-comparison-{1497,390}.png`; controllo visivo eseguito. Il punto di divergenza e la sua conferma sono in evidenza, fuori dall'elenco richiudibile delle altre mosse.
- **Build finale passata (7,52 s)**, 186 moduli, senza dotenv. Bundle principale 893,77 kB e modulo aperture 1.089,67 kB: rispetto alla baseline di consolidamento il principale cresce di circa 65 kB e il modulo lazy diminuisce di circa 46 kB, anche per il riuso dei helper tra analisi e biblioteca. Resta il preesistente avviso sui chunk oltre 500 kB; non viene dichiarato un miglioramento generale delle prestazioni.
- **Integrità**: confronto SHA-256 col checkpoint ricontrollato: **2.543 file preesistenti identici**, soltanto quattro file preesistenti modificati (`App`, `OpeningLibrary`, handoff e README), nessun file rimosso. Dieci P0, 309 corsi/esercizi, repertori/parser/editor preesistenti, scheduler, Grande V3, soglie, Stockfish e worker invariati. Tutti i riferimenti branch invariati e index Git vuoto. `git diff --check` passato.

Una prima prova browser richiedeva erroneamente l'assenza di proposte anche da un secondo repertorio selezionato che aveva una propria deviazione: il controllo è stato circoscritto al repertorio pertinente. L'ultima verifica del Nero attende ora il caricamento della sessione prima di leggerla. La revisione ha inoltre individuato l'identità instabile delle importazioni non salvate dopo aggiunte analitiche: corretta senza cambiare gli ID archivio o modificare dati storici. Le esecuzioni iniziali fallite non sono dichiarate tutte verdi.

Comandi dalla worktree permanente:

```text
npx.cmd vitest run tests/repertoire-comparison.test.js tests/repertoire-study.test.js tests/opening-recovery.test.js tests/personal-repertoires.test.js tests/personal-training-srs.test.js tests/opening-training-session.test.js tests/opening-srs.test.js tests/pgn-document.test.js tests/pgn-tree-editing.test.js tests/pgn-tree-navigation.test.js tests/selected-position-analysis.test.js
npx.cmd playwright test --config scripts/qa-repertoire-comparison.config.js --max-failures=1
npx.cmd playwright test --config scripts/qa-personal-repertoires.config.js --max-failures=1
npx.cmd playwright test --config scripts/qa-variation-tree.config.js --grep "imported nested RAV selection|free game mainline|old format archive" --max-failures=1
npx.cmd vite build --config scripts/qa-no-env-build.config.js
```

## File e limiti

Sorgenti preesistenti modificati: `src/App.jsx`, `src/components/OpeningLibrary.jsx`. Nuovi: `src/lib/repertoireComparison.js`, `src/lib/repertoireStudy.js`, `src/lib/useRepertoireWorkspace.js`, `src/components/RepertoireComparison.jsx`, `src/repertoire-comparison.css`. Test nuovi: `tests/repertoire-comparison.test.js`, `tests/repertoire-study.test.js`, `repertoire-comparison.spec.js`, `scripts/qa-repertoire-comparison.config.js`. Documentazione: questo rapporto, aggiornamenti mirati a handoff e README.

Riconoscimento delle trasposizioni intenzionalmente prudente: non cerca equivalenze arbitrarie dopo mosse differenti, ripetizioni o diversa profondità. Il confronto non è analisi motore né copertura della teoria mondiale. Non si analizzano automaticamente rami PGN o posizioni personalizzate del repertorio; non si modificano linee per colmare lacune.

Stesse limitazioni dello storage locale: quota, una sessione attiva, nessuna sincronizzazione o conciliazione tra schede/dispositivi. Selezioni, revisioni e storico possono crescere. I dati browser reali non sono inclusi nel checkpoint dei sorgenti. Un PGN esportato non contiene selezioni o progressi SRS; per un backup personale selettivo aggiungere anche la nuova chiave v1 alle chiavi già indicate nell'handoff. Nessuna nuova dipendenza, funzione cloud, ML o attività successiva alla 3E.

Non eseguiti suite generale, stress di quota reale, benchmark su archivi massivi, audit screen reader, chiamate provider o ricerche Stockfish reali. Nei browser 3E l'avvio del Worker è vietato; la guardia PGN preesistente usa una sentinella, non il motore nativo.
