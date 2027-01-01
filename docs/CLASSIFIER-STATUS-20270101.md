# Grande e Geniale: a che punto siamo

1 gennaio 2027. Nessuna regola, soglia o etichetta di riferimento modificata.

## Cosa c'è nell'app

Regole speciali arrivate alla versione v24 (ottobre) più la candidata Grande v3,
integrata il 1 novembre 2026. Tre comandi facoltativi cercano prove aggiuntive:
Verifica le Grandi, Verifica i sacrifici, Verifica le scelte decisive.

## Risultati

| Campione | Grandi riconosciute | False Grandi | Geniali riconosciute | False Geniali |
| --- | ---: | ---: | ---: | ---: |
| Partite usate per creare le regole, v24 con verifiche facoltative | 32/34 | 0 | 4/4 | 0 |
| Cinque partite di controllo, regole di ottobre (v11) | 8/15 | 6 | 0/1 | 1 |
| Cinque partite di controllo, app attuale | 8/15 | 6 | 0/1 | 1 |

Ultima riga: ricalcolo offline del 1 gennaio 2027 con `reclassifyAnalysisMoves` sulle
ricerche normali salvate in `agent-output/holdout-validation-v1` (200.000 nodi, MultiPV 5).
Concordanza totale 379/617, come in ottobre. False Mosse mancate 2 -> 3.

## Verifiche facoltative sulle partite di controllo

Eseguite il 1 gennaio 2027 con `scripts/measure-holdout-optional-checks.mjs`, premendo
idealmente ogni pulsante fino a esaurire le mosse proposte. Regole e soglie ferme;
i riferimenti non scelgono le ricerche. 380 ricerche nuove, 347 milioni di nodi,
177 richieste servite da ricerche già salvate.

| Passaggio | Concordanza | Grandi | False Grandi | Geniali | False Geniali |
| --- | ---: | ---: | ---: | ---: | ---: |
| Analisi iniziale | 379/617 | 8/15 | 6 | 0/1 | 1 |
| Ottobre, due approfondimenti (regole v11) | 377/617 | 8/15 | 7 | 0/1 | 1 |
| Approfondisci le mosse dubbie | 395/617 | 4/15 | 4 | 0/1 | 1 |
| Tutte le verifiche | 393/617 | 4/15 | 6 | 0/1 | 1 |
| Tutte le verifiche, senza il passaggio v3 | 396/617 | 10/15 | 9 | 0/1 | 1 |

- Verifica le Grandi e Verifica i sacrifici non hanno trovato mosse da controllare.
- Verifica le scelte decisive ha aggiunto due false Grandi e nessuna corretta.
- La v3 ha tolto nove Grandi: sei erano corrette, tre false.

Conclusione: su queste partite le prove mancanti non spiegano il divario. Le regole
speciali non generalizzano. Campione piccolo: 15 Grandi e una sola Geniale.

Le ricerche grezze sono sul PC in
`Documents/ChessProfessor-checkpoints/holdout-optional-20270101`.

## Prossimo passo

Non correggere le regole guardando queste cinque partite: smetterebbero di essere un
controllo. Servono nuove partite confermate, una parte per lo sviluppo e una parte riservata.
