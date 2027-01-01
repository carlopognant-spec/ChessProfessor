# Fase E — audit della biblioteca delle aperture

Data: 6 novembre 2026. Worktree `C:\Users\carlo\Documents\ChessProfessor\worktrees\grande-candidate-20261030`; branch `work/grande-candidate-20261030`; HEAD `111fb27b1d8157934a22ac6c2897516bbeab5314`.

**Solo analisi e questo rapporto. Nessun corso, esercizio, testo applicativo o comportamento modificato.** Il pilota D approvato dall'utente al 90–95% resta il riferimento qualitativo, non una certificazione della biblioteca intera.

## Metodo e grado delle evidenze

- **V — verificato:** scansione di tutti i percorsi e degli esercizi installati, replay legale, identità/riferimenti, conteggi delle note e delle domande effettivamente restituite dal coach per il colore al tratto; confronto di prefissi e posizioni. Analisi dei 9416 passaggi, senza motore.
- **E — valutazione editoriale:** revisione mirata dei punti finali di 15 percorsi, dei quesiti segnalati e di campioni di domande ripetute. Non sono stati letti e certificati individualmente tutti i 1491 testi legacy distinti. Le priorità esprimono utilità didattica stimata: non disponiamo di frequenze d'uso dei corsi o di misure di apprendimento.
- **C — controllo successivo necessario:** bontà teorica delle continuazioni, selezione definitiva di nuovi rami, qualità integrale degli altri commenti e risultati dell'apprendimento. La legalità non dimostra che una mossa sia migliore o che una cattura sia vantaggiosa.

Letti [rapporto D](OPENING-EXPERIENCE-D-20261105.md), [copertura dei commenti](../OPENING-COMMENTARY-COVERAGE.md), roadmap locale e relativi criteri P03. Il wrapper `scripts/openings-workflow.mjs` è ancora assente nella worktree; consultata in sola lettura la guida `C:\Users\carlo\Desktop\ChessProfessor\docs\OPENING-PIPELINE.md`. Nessun comando di raccolta, rigenerazione o scrittura sulle prove storiche. I numeri storici della roadmap non sono stati scambiati per quelli correnti.

## Copertura realmente allenabile

**V:** 309 percorsi distinti, 309 sequenze complete distinte, 309 esercizi, 37 famiglie. La Siciliana conta **48 percorsi e 48 esercizi**. Identificatori unici: 309/309 per ciascun insieme; ogni esercizio punta a un corso esistente della stessa famiglia, esattamente uno per corso. Nessuna mossa illegale rilevata nei percorsi o negli esercizi; indici iniziali e colore attivo degli esercizi coerenti.

Il catalogo consultabile contiene separatamente **12.377 record con ID unici e 500 codici ECO**. Non sono 12.377 lezioni, esercizi o varianti già allenabili. Anche il perimetro di 12.322 posizioni delle fonti P01 è un'altra metrica: non si deduce la copertura attuale sottraendo 309 da quei numeri.

Nella tabella, «P/E» indica percorsi/esercizi, identici per ogni famiglia; «scritte» conta utilizzi di note per coppia, anche condivise. Le note D per singola mossa sono separate sotto.

| Famiglia | P/E | Semimosse | Min–max | Coppie scritte/totali | Completi per coppia |
| --- | ---: | ---: | ---: | ---: | ---: |
| Partita Italiana | 11/11 | 354 | 31–36 | 66/178 | 1 |
| Partita Spagnola | 14/14 | 446 | 31–32 | 99/224 | 1 |
| Difesa Siciliana | 48/48 | 1092 | 10–32 | 255/547 | 9 |
| Difesa Francese | 14/14 | 449 | 31–36 | 77/226 | 1 |
| Difesa Caro-Kann | 16/16 | 511 | 31–33 | 103/257 | 1 |
| Difesa Scandinava | 6/6 | 191 | 31–32 | 35/96 | 1 |
| Difesa Pirc e Moderna | 6/6 | 193 | 31–34 | 42/97 | 1 |
| Difesa Alekhine | 6/6 | 191 | 31–32 | 43/96 | 1 |
| Difesa Petrov | 6/6 | 193 | 31–34 | 42/97 | 1 |
| Partita Scozzese | 5/5 | 159 | 31–32 | 37/80 | 1 |
| Partita Viennese | 5/5 | 159 | 31–32 | 32/80 | 1 |
| Gambetto di Re | 6/6 | 191 | 31–32 | 35/96 | 1 |
| Difesa Philidor | 5/5 | 159 | 31–32 | 33/80 | 1 |
| Gambetto di Donna | 17/17 | 545 | 31–36 | 82/274 | 1 |
| Sistema di Londra | 5/5 | 159 | 31–32 | 80/80 | 5 |
| Difesa Est-Indiana | 14/14 | 439 | 31–32 | 126/224 | 1 |
| Difesa Grünfeld | 5/5 | 161 | 31–34 | 37/81 | 1 |
| Difesa Nimzo-Indiana | 5/5 | 161 | 31–34 | 81/81 | 5 |
| Difesa Ovest-Indiana | 5/5 | 159 | 31–32 | 80/80 | 5 |
| Apertura Catalana | 5/5 | 159 | 31–32 | 80/80 | 5 |
| Difesa Olandese | 6/6 | 191 | 31–32 | 39/96 | 1 |
| Difesa Benoni e Benko | 6/6 | 191 | 31–32 | 39/96 | 1 |
| Gambetto di Budapest | 5/5 | 159 | 31–32 | 40/80 | 1 |
| Apertura Inglese | 10/10 | 319 | 31–32 | 46/160 | 1 |
| Apertura Réti | 6/6 | 193 | 31–34 | 32/97 | 1 |
| Partita dei Quattro Cavalli | 6/6 | 191 | 31–32 | 44/96 | 1 |
| Apertura Larsen | 6/6 | 191 | 31–32 | 28/96 | 1 |
| Apertura Bird | 6/6 | 191 | 31–32 | 30/96 | 1 |
| Attacco Trompowsky | 6/6 | 191 | 31–32 | 36/96 | 1 |
| Sistemi Colle e Torre | 6/6 | 191 | 31–32 | 38/96 | 1 |
| Difesa Bogo-Indiana | 6/6 | 191 | 31–32 | 96/96 | 6 |
| Difesa Vecchia Indiana | 6/6 | 191 | 31–32 | 41/96 | 1 |
| Difesa Nimzowitsch | 6/6 | 191 | 31–32 | 36/96 | 1 |
| Difesa Owen | 6/6 | 191 | 31–32 | 33/96 | 1 |
| Altre aperture di Re | 6/6 | 191 | 31–32 | 34/96 | 1 |
| Aperture di Donna e sistemi | 6/6 | 191 | 31–32 | 32/96 | 1 |
| Altre aperture e sistemi | 6/6 | 191 | 31–32 | 28/96 | 1 |
| **Totale** | **309/309** | **9416** | **10–36** | **2137/4735** | **66** |

## Lunghezza, bivi e trasposizioni

**V:** 9416 semimosse complessive, minimo 10, massimo 36, media 30,47 e mediana 32. Distribuzione esatta:

| Semimosse | 10 | 12 | 14 | 16 | 18 | 20 | 22 | 31 | 32 | 33 | 34 | 36 |
| --- | ---: | ---: | ---: | ---: | ---: | ---: | ---: | ---: | ---: | ---: | ---: | ---: |
| Percorsi | 5 | 2 | 1 | 4 | 7 | 6 | 4 | 53 | 218 | 1 | 5 | 3 |

271/309 (87,7%) hanno 31–32 semimosse. I 29 percorsi sotto 24 semimosse appartengono tutti alla Siciliana e hanno una motivazione di terminazione (`endpointReason`). La concentrazione intorno alla mossa 16 segnala un formato da esaminare, **non dimostra** che le linee siano troppo corte o inutilmente lunghe. Nessuna linea da tagliare è stata confermata dal solo conteggio.

Il trie SAN globale contiene **181 nodi con almeno due continuazioni** e 7630 archi di prefisso distinti: 9416 utilizzi non sono altrettante mosse/posizioni uniche. Un solo corso è interamente prefisso di corsi più lunghi: `sicilian:chekhover-bd7`. Il meccanismo esistente offre un ripasso esplicito quando il punto di ritorno coincide con la fine; non è una duplicazione di ID o una regressione rilevata qui.

Con chiave posizione composta da pezzi, turno, arrocco ed en passant legale, ignorando i contatori FEN: **7499 posizioni distinte**, 127 raggiunte mediante prefissi SAN diversi; 123 di queste coinvolgono più corsi, per **58 corsi** coinvolti. Le restanti quattro riguardano ritorni all'interno dello stesso corso. Esempio verificato: `italian` e `open-games` raggiungono la stessa posizione dopo 12 semimosse, con ordini diversi di Ac4/Cf3/d3/c3/arrocco. Questo censisce convergenze strutturali, non certifica nuove interazioni browser o autorizza a condividere commenti solo in base al FEN: sequenza e contesto rimangono necessari.

## Spiegazioni editoriali e domande

**V:** confermati **2137/4735 utilizzi scritti per coppia (45,13%)**; 2598 coppie restano affidate agli effetti calcolati. I testi scritti legacy esattamente distinti sono **1491**: il riuso sul medesimo prefisso spiega parte della differenza. «Scritto» è la provenienza riconosciuta dal codice, non un nuovo giudizio di qualità.

**66/309 percorsi** sono interamente scritti per coppia; 243 lo sono parzialmente. Le cinque famiglie complete con questa metrica sono Londra, Nimzo-Indiana, Ovest-Indiana, Catalana e Bogo-Indiana. Solo **89** corsi hanno l'ultima coppia scritta; negli altri **220** la chiusura usa effetti automatici. Anche una famiglia completa per coppia può presentare quesiti automatici.

Il pilota D aggiunge separatamente **32 note originali di singola mossa e 32 domande**, 16 per `caro:panov` e 16 per `italian:two-knights`. Non si sommano 32 a 2137: sono unità differenti e in parte sovrapposte. Restano 15 semimosse senza nota D in ciascuno dei due corsi, non necessariamente senza alcun testo legacy.

Origine della domanda principale nei 9416 passaggi, seguendo la selezione realmente usata dall'interfaccia:

| Origine | Utilizzi |
| --- | ---: |
| Effetti automatici della mossa (`openingChallenge`) | 6967 |
| Pressione/risposta automatica all'ultima mossa (`openingOpponent`) | 2083 |
| Domanda scritta della storia, conservata dal selettore | 334 |
| Domanda editoriale D | 32 |

Quindi **9050/9416 domande (96,11%) sono automatiche**, anche dove il debrief successivo è scritto. Il selettore dà precedenza alla domanda avversaria e filtra molte domande scritte che nominano pezzi o case per non anticipare la soluzione. Questo spiega perché aumentare soltanto le note finali non risolverebbe i quesiti vaghi.

Risultano **603 domande principali esattamente distinte**. Esempi di ripetizione, separando gli utilizzi dai prefissi diversi:

| Domanda | Utilizzi | Prefissi SAN diversi |
| --- | ---: | ---: |
| «Quale cambio chiarisce la tensione e modifica le linee del centro?» | 779 | 658 |
| «Come migliori insieme la sicurezza e il collegamento dei pezzi?» | 416 | 396 |
| «Come aumenti il controllo di d5 e f5 mantenendo un gioco coordinato?» | 279 | 72 |
| «Come crei una minaccia su d4 continuando a coordinare il tuo gioco?» | 205 | 166 |

Sono **931** gli utilizzi contenenti «collegament…». Un filtro più ampio su coordinamento/collegamenti/sequela segnala 4644 domande, ma è soltanto triage lessicale: non sono 4644 errori dimostrati. Ripetere una domanda su un prefisso identico può essere corretto; parlare di «minaccia» sulla sola geometria richiede invece revisione contestuale. La funzione stessa dichiara di verificare effetti, non convenienza delle catture.

Esistono **34 gruppi prefisso+domanda** nei quali sono attese mosse diverse. Esempio: dopo `1.e4 c5 2.Nf3 d6 3.d4 cxd4`, `sicilian` richiede `4.Nxd4` e `sicilian:chekhover-bd7` richiede `4.Qxd4`, entrambi con il quesito generico sul cambio centrale. Il nome del corso può aiutare, ma il quesito da solo non chiarisce la scelta fra due riprese. Non è una prova che l'app debba accettare entrambe nello stesso esercizio.

Le risposte avversarie hanno sempre una descrizione meccanica nei punti esaminati: non è confermata un'assenza totale di testo. Il limite è che controllo di case, cattura e sviluppo non spiegano necessariamente il motivo della replica o il piano. Non è stato assegnato un falso tasso di «risposte strategicamente spiegate» a partire dalla sola presenza di una stringa.

### Caso Caro-Kann segnalato e duplicazione

La frase «Quale manovra crea collegamenti verso c6 e prepara il seguito?» compare in **due** punti. Non si può attribuire con certezza a uno solo senza lo storico della sessione dell'utente:

| Percorso | Prima della mossa | Indice a base zero | Ultima mossa bianca |
| --- | --- | ---: | --- |
| `caro:advance` | **13…Rc8**, torre a8→c8 | 25 | 13.b3 |
| `caro:panov` | **14…Rc8**, torre a8→c8 | 27 | 14.Qe2 |

Sequenze prima della mossa, sufficienti per una futura riproduzione:

```text
caro:advance
e4 c6 d4 d5 e5 Bf5 Nf3 e6 Be2 c5 O-O Nc6 c3 Nge7 Na3 cxd4 cxd4 Nc8 Nc2 Be7 Be3 O-O Qd2 Nb6 b3

caro:panov
e4 c6 d4 d5 exd5 cxd5 c4 Nf6 Nc3 e6 Nf3 Bb4 cxd5 Nxd5 Bd2 O-O Bd3 Nc6 O-O Be7 Re1 Nf6 a3 b6 Be3 Bb7 Qe2
```

In entrambi i casi c6 è occupata da un **cavallo nero**, che la torre c8 sostiene attraverso c7 libera. La domanda deriva dal ramo finale generico di `openingChallenge`, che sceglie case controllate in una fascia centrale; non spiega il compito della torre o l'ostacolo sulla colonna c. Nel Panov il punto 27 non era fra le 16 note D: non è una nota del pilota già riscritta male.

**Browser verificato:** due contesti Edge isolati, inizializzati sulle posizioni esatte, motore bloccato e nessun progresso personale toccato. La domanda compare una volta prima dell'indizio e **due volte dopo «Chiedi un indizio»**, in entrambi i casi; nessun errore pagina. Il pannello dell'indizio aggiunge poi correttamente il riferimento alla torre a8. Il duplicato proviene dalla domanda principale e da `guidedQuestion` nell'indizio. Non compare doppia domanda iniziale senza indizio.

La scansione trova **5824 passaggi** nei quali principale e `guidedQuestion` sono identiche e la nota D non sopprime la seconda: è il potenziale perimetro statico del duplicato con indizio di livello 1, non 5824 casi browser collaudati. Nessuna correzione effettuata.

## Profondità e punto di terminazione

**V/E — cinque finali da riesaminare:** tutti terminano dopo la 32ª semimossa, sotto scacco al Bianco ma senza matto/game-over, senza nota finale scritta o `endpointReason`:

| Percorso | Ultima coppia | Re bianco |
| --- | --- | --- |
| `sicilian:richter-rauzer` | 16.Qg4 Bxg5+ | c1 |
| `scotch:steinitz` | 16.Qxe2 Rxe2+ | e1 |
| `kings-gambit:falkbeer` | 16.Nc4 Qd5+ | d1 |
| `owen:english-e4` | 16.Nxe6 Qxg3+ | e1 |
| `open-games:elephant` | 16.Ke2 Qxd1+ | e2 |

Il fallback dice che lo scacco obbliga a rispondere, ma il percorso finisce prima di insegnare quella risposta. È una lacuna di chiusura editoriale confermata, non prova di mosse illegali o perdite nette di materiale. Per esempio `Kxe2` è legale nella Scozzese; `Kxd1` e `Rxd1` lo sono nell'Elefante. Questi controlli chiariscono che una regina catturata non basta a dichiarare un guadagno definitivo. Nessuna nuova continuazione adottata o giudicata migliore.

**E — profondità da qualificare, senza estensione automatica:**

- `sicilian:najdorf`, dopo **16.fxe6 axb3**, ha mostrato gli arrocchi opposti e le avanzate sui due lati, ma chiude su catture incrociate ancora da spiegare/liquidare. Il solo numero 32 non è il problema.
- `sicilian:dragon`, dopo **16.Nd5**, apre un nuovo confronto centrale senza mostrare la replica nera. L'ingresso precedente sulla colonna c è invece già illustrato da `…Nc4 Bxc4 Rxc4 b3 Rc8`: non va dichiarato assente.
- `sicilian:sveshnikov`, dopo **16…Rb8**, ha già mostrato avamposto d5 e apertura della colonna a (`a4 bxa4 Rxa4`). Il piano nero menziona anche `…d5` o attività sul lato di re, che non vengono svolti: chiarire che restano piani futuri può bastare.
- `english:hedgehog`, dopo **16…Bf8**, termina una liquidazione di donne e alfieri; la domanda su «collegamenti verso c5 e d6» non spiega cosa osservare nel mediogioco appena ottenuto.

**E — finali plausibili da conservare:** i corsi base `italian` (36), `french` (36), `spanish` (32), `queens-gambit` (36) e `caro` (32) mostrano già trasformazioni concrete coerenti con i rispettivi piani. Per il Gambetto di Donna basterebbe rendere più concreta la consegna finale «Restano struttura e case dei pezzi», nominando il fronte b4 contro b5/c6. Non c'è evidenza per prolungarli tutti.

**V/E — brevità motivata:** `sicilian:early-e5` (10) mostra `4…e5 5.Nb3 Nf6`, attacco al cavallo e pressione su e4; `sicilian:chekhover-a6-be3` (10) mostra `4…a6 5.Be3 Nf6`, sostegno della donna d4 e sviluppo ancora incompleto. I motivi di chiusura lo dichiarano. Sono microlezioni sensate, non partite complete fino al mediogioco. Inoltre l'etichetta «Entriamo nel mediogioco» deriva da `index>=18`, non da una valutazione dello sviluppo: non usarla come misura della profondità realmente raggiunta.

## Rami mancanti: tre candidati concreti, non un obiettivo numerico

**V:** i seguenti record esistono nel catalogo locale ma non sono prefissi di alcuno dei 309 percorsi. La loro posizione terminale non compare neppure per trasposizione in alcun punto dei percorsi, usando la stessa chiave FEN a quattro campi. Le mosse sono state rigiocate legalmente.

| Ramo candidato | Record / ECO | Sequenza completa fino al punto assente |
| --- | --- | --- |
| Najdorf, Pedone Avvelenato | `7c299888695a2158` / B97 | e4 c5 Nf3 d6 d4 cxd4 Nxd4 Nf6 Nc3 a6 Bg5 e6 f4 Qb6 |
| Dragone, Jugoslavo con 9.O-O-O d5 | `0e5f0be6a41f22d2` / B76 | e4 c5 Nf3 d6 d4 cxd4 Nxd4 Nf6 Nc3 g6 Be3 Bg7 f3 O-O Qd2 Nc6 O-O-O d5 |
| Sveshnikov con 9.Bxf6 gxf6 | `b6553e8515968a9b` / B33 | e4 c5 Nf3 Nc6 d4 cxd4 Nxd4 Nf6 Nc3 e5 Ndb5 d6 Bg5 a6 Na3 b5 Bxf6 gxf6 |

**E/C:** sono candidati didattici rilevanti per confrontare risposte avversarie, strutture e scelte già insegnate; la loro priorità rispetto ad altre lacune teoriche non è stata misurata con partite recenti. Non è un elenco esaustivo delle varianti mancanti e non autorizza a convertirli subito in corsi. Occorrono selezione del seguito, entrambi i colori, commenti ed esercizio revisionati, con confini di provenienza espliciti.

Nessuna fonte esterna consultata o acquisita. Il catalogo locale registra JeffML/eco.json, revisione `36cfd9227f553dec1d39ee20fa0775eea8f8e165`, licenza «MIT; openingBook.LICENSE.txt»: un futuro riuso dovrà mantenere attribuzione e confini documentati/didattici. Nessuno scraping o obiettivo quantitativo derivato da ChessReps.

## Prima tornata: massimo 15 interventi consigliati

Ordine editoriale proposto, **nessuno eseguito**. P1 indica ostacolo didattico diretto, P2 comprensione/chiusura carente, P3 approfondimento; non sono livelli di rischio per i dati. Complessità/rischio B=basso, M=medio, A=alto. Testi circoscritti possono usare il collegamento editoriale D; cambiare mosse richiede invece la pipeline e un'autorizzazione separata, senza aggirare hash protetti.

| # | Priorità, corso e punto esatto | Evidenza e intervento consigliato | Complessità / rischio |
| --- | --- | --- | --- |
| 1 | P1 `caro:panov` i27, 14…Rc8; `caro:advance` i25, 13…Rc8 | V/browser: stesso quesito sui «collegamenti verso c6», cavallo amico su c6. Definire il compito della torre nel singolo contesto, poi domanda senza SAN e nota sulla replica. Due note distinte, non riuso indiscriminato per casa. | B / B |
| 2 | P1 stessi due checkpoint, indizio livello 1 | V/browser: domanda 1→2 copie. Eliminare la ripetizione mantenendo l'indizio progressivo e le metriche di assistenza. Valutare il perimetro statico di 5824 passaggi, con regressioni mirate A–C. | B / M |
| 3 | P1 `sicilian` / `sicilian:chekhover-bd7`, i6, 4.Nxd4 / 4.Qxd4 | V: medesima posizione e identico quesito sul cambio. Chiarire cosa confrontare fra le riprese e perché il percorso scelto usa quel pezzo; preservare distinzione fra deviazione e errore. Riutilizzabile solo sugli stessi prefissi/contesti. | M / B |
| 4 | P2 `scotch`, i31, 16…Rxa2 | V/E: cattura laterale su a2 descritta come cambio delle «linee del centro». Legare la domanda al pedone a2 e alla colonna a; verificare altre occorrenze del modello sulle catture laterali senza sostituzione automatica in massa. | B / B |
| 5 | P1/P2 `scotch:steinitz`, `open-games:elephant` e altri tre finali della tabella, i31 | V/E: chiusura con scacco, nessuna parata insegnata. Prima chiarire esito e motivo del termine; solo se indispensabile progettare una replica verificata. Non chiamare matto o guadagno netto le catture mostrate. | M testo; A mosse / M–A |
| 6 | P2 `french:winawer`, i23–30: 12…f6 13.exf6 gxf6 14.Re1 Rhg8 15.Bf1 Rg7 16.g3 | V/E: solo 2/16 coppie scritte; il tratto usa quesiti generici su centro, collegamenti e g2. Spiegare apertura della colonna g, difesa del re e motivo delle repliche reali. | M / B |
| 7 | P2 `spanish:berlin`, i23–30, da 12…Be7 a 16.f4 | V/E: 2/16 coppie scritte; «collegamenti verso a3 e b4» prima di …Be7 e chiusura automatica. Collegare sviluppo dei pezzi, re senza arrocco e struttura del mediogioco senza donne, senza inventare un attacco vincente. | M / B |
| 8 | P2 `english:hedgehog`, i26–31: 14.Qxd8 Rfxd8 15.Nxe5 Bxg2 16.Kxg2 Bf8 | V/E: 3/16 coppie scritte; manca una consegna strategica specifica dopo la liquidazione. Esplicitare che cosa resta della struttura Riccio e quali rotture siano ancora pertinenti. | M / B |
| 9 | P2 `sicilian:najdorf`, i30–31, 16.fxe6 axb3 | V/E: 4/16 coppie scritte, catture incrociate al termine. Riassumere pezzi/pedoni e risposte ancora da considerare; decidere dopo se serva proseguire. | M / B testo, A seguito |
| 10 | P2 `sicilian:dragon`, i30, 16.Nd5 | V/E: 4/16 coppie scritte; il confronto centrale finale resta senza replica. Spiegare il senso della scelta e valutare una singola risposta pertinente, con revisione prima di qualsiasi estensione. | M / M–A se mosse |
| 11 | P3 `sicilian:sveshnikov`, i31, 16…Rb8 | V/E: avamposto d5 e colonna a già mostrati; …d5/attività di re sono soltanto piani annunciati. Distinguere idea svolta e piano futuro nel riepilogo finale; nessun allungamento obbligatorio. | B / B |
| 12 | P2 `italian:two-knights`, i24–25, 13.Nxe6 fxe6 | V/E: passaggio non coperto dalle note D, che riprendono a 14.fxg7. Spiegare cambio dell'alfiere e trasformazione dei pedoni che collegano i due momenti già revisionati; nessuna nuova variante. | B / B |
| 13 | P2/C `sicilian:najdorf-bg5-classical`, bivio prima di i13, 7…Qb6 | V: record B97 sopra assente anche come posizione. Progettare confronto con il ramo classico, poi fonte/seguito/esercizio; non aggiungere automaticamente una linea lunga. | A / A |
| 14 | P2/C `sicilian:dragon`, bivio i16–17, 9.O-O-O d5 | V: record B76 sopra assente anche come posizione. Progettare confronto tra sviluppo con Ac4 e arrocco lungo immediato con risposta centrale; approfondimento prima dell'implementazione. | A / A |
| 15 | P2/C `sicilian:sveshnikov`, bivio i16–17, 9.Bxf6 gxf6 | V: record B33 sopra assente anche come posizione. Progettare confronto fra conservare l'avamposto e cambiare in f6, con effetti della struttura verificati. | A / A |

## Roadmap subordinata alla decisione dell'utente

1. **Correzione del pilota e dei quesiti condivisi:** punti 1–4, mantenendo le interazioni A–C. Criterio: obiettivo riconoscibile prima della mossa, niente duplicato con indizio, soluzione progressiva e provenienza onesta. Verifica delle posizioni esatte e browser limitato ai casi coinvolti.
2. **Chiusure e collegamento al piano:** punto 5 prima di eventuali nuove mosse; poi 6–12 in piccoli lotti editoriali. Prima verificare i fatti e le repliche, poi testi e reload/storico per entrambi i colori. Una nota generica sostituita non autorizza a cambiare mosse, revisioni o storico SRS. Le famiglie con meno copertura (Inglese 46/160, Gambetto di Donna 82/274, Francese 77/226) costituiscono la coda successiva, non nuovi lotti già avviati.
3. **Eventuale espansione:** punti 13–15 solo dopo scelta esplicita. Dipendenze: fonti/licenze e confini, obiettivo della microlezione, legalità, risposta avversaria, esercizio, identità e regressioni. Motore soltanto per un dubbio tattico concreto con budget autorizzato; nessuna nuova raccolta massiva. Riuso delle prove congelate solo se ancora applicabili.
4. **Misurare senza obiettivi artificiali:** dopo ogni lotto distinguere testi unici, utilizzi sul medesimo contesto, domande effettivamente mostrate, copertura delle repliche e bontà della chiusura. Non equiparare note presenti, stage «mediogioco» o conteggio corsi a comprensione raggiunta.

## Verifiche eseguite e conservazione

Replay locale esaustivo dei 309 percorsi/309 esercizi, conteggi e selettore delle domande; campionamento editoriale e riproduzione browser dei soli due casi Caro-Kann. Nessuna suite generale, nuova build o ricerca Stockfish: non sono state cambiate parti applicative. I 258 unitari e le suite browser della fase D restano risultati precedenti, non dichiarati rieseguiti qui.

Dettaglio riproducibile locale: `.cache/opening-e-audit.mjs` e `.cache/opening-e-audit.json` (righe compatte per percorso/eventi, non 309 rapporti narrativi); `.cache/opening-e-question-probe.mjs` / `.json` e screenshot dei due casi. `.cache/opening-e-before.json` conserva hash dei file versionati e non ignorati e lo stato Git iniziale. Questi sono artefatti locali ignorati; i numeri, i checkpoint prioritari e le sequenze necessarie a decidere sono contenuti in questo rapporto.

Controllo finale superato: **2586 file preesistenti identici per SHA-256**, inclusi i file locali non tracciati; **10/10 P0** identici anche al manifest del checkpoint `20261105-173601Z-consolidation-3e-3f`. Conteggi dei commenti riconciliati col rapporto storico senza rigenerarlo. Nessun checkpoint precedente aggiornato. Unico nuovo file non ignorato: questo rapporto. Nessuno staging, commit, push, merge, rebase o deploy; branch e HEAD invariati. I miglioramenti restano proposte in attesa della decisione dell'utente.
