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

Limite: le verifiche facoltative non sono mai state eseguite su queste cinque partite,
quindi il loro effetto su partite nuove non è noto. Il campione contiene una sola Geniale.

## Prossimo passo

Eseguire le verifiche facoltative sulle cinque partite senza cambiare le regole.
Poi raccogliere nuove partite confermate prima di progettare altre regole.
