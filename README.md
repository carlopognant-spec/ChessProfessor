# ChessProfessor

Un sito per studiare le aperture di scacchi e capire le proprie partite. È in italiano e funziona nel browser, senza account.

**Aprilo qui:** https://carlopognant-spec.github.io/ChessProfessor/

## Cosa puoi fare

- **Oggi**: il ripasso del giorno, le ultime partite e a che punto sei con le tue aperture.
- **Aperture**: varianti spiegate mossa per mossa, trappole e un catalogo di oltre 12.000 linee. Puoi aggiungere anche i tuoi repertori. Ogni apertura si studia per posizioni: impari poche mosse, le colleghi alle varianti simili e le ripassi mischiate, sempre più di rado.
- **Le mie partite**: importi le partite da Chess.com con il nome utente e vedi dove esci dalla teoria. Ogni uscita può diventare un esercizio.
- **Analisi**: Stockfish controlla ogni mossa e il sito spiega gli errori.
- **Allenamento**: giochi contro Stockfish partendo già dentro la tua apertura.
- **Progressi**: varianti imparate ed errori che si ripetono.

Partite e progressi restano nel browser che usi. Passano da un dispositivo all'altro solo nella versione con gli account, che non è ancora online.

## Cosa c'è nelle cartelle

| Cartella | Contenuto |
| --- | --- |
| `src` | Il codice del sito. `study` contiene le pagine nuove, `components` le altre, `lib` la logica, `data` le aperture |
| `public` | File serviti così come sono |
| `tests` | Controlli automatici. Quelli che usano il browser sono in `tests/browser` |
| `Partite` | Partite di prova usate dai controlli |
| `agent-output` | Calcoli di Stockfish già fatti, che i controlli confrontano con il sito |
| `supabase` | Tabelle e regole degli account |
| `cloudflare` | File aggiunti alla versione per Cloudflare Pages |
| `scripts` | Strumenti per costruire i corsi e avviare i controlli |
| `docs` | Documentazione. I documenti storici sono in `docs/archivio` |

La ricerca sulle mosse "Grande" e "Geniale" è conservata per intero nel ramo
[`archivio/ricerca-20270101`](https://github.com/carlopognant-spec/ChessProfessor/tree/archivio/ricerca-20270101).
Il punto a cui è arrivata è descritto in [docs/CLASSIFIER-STATUS-20270101.md](docs/CLASSIFIER-STATUS-20270101.md).

## Avviarlo sul computer

Serve [Node.js](https://nodejs.org) 20 o più recente.

```
npm install
npm run dev
```

Poi apri l'indirizzo che compare nel terminale.

```
npm test                 controlli della logica
npm run test:study       prova nel browser delle pagine nuove
npm run test:cloud       prova degli account con un finto Supabase
npm run build            versione da pubblicare
```

Il file `.env.example` elenca le chiavi facoltative. Servono solo per le statistiche di Lichess. Il sito pubblicato non contiene nessuna chiave.
Non metterle mai in un file caricato su GitHub.

## Pubblicazione

Ogni modifica che arriva sul ramo `main` viene controllata e pubblicata da sola con GitHub Pages.

È pronta anche la versione per Cloudflare Pages, con gli account su Supabase: la guida è in [docs/PUBBLICAZIONE.md](docs/PUBBLICAZIONE.md).

## Licenze

Stockfish 19 è distribuito con licenza GPL-3.0. Il catalogo delle aperture viene da
[eco.json](https://github.com/JeffML/eco.json), licenza MIT.
