# Mettere online ChessProfessor

Il sito sta su Cloudflare Pages, gli account e i dati su Supabase. Entrambi hanno un piano gratuito.
Servono circa 20 minuti. Il sito su GitHub Pages resta com'è finché non decidi di spegnerlo.

## 1. Supabase: account e dati

1. Crea un account su [supabase.com](https://supabase.com) e un progetto nuovo. Scegli una regione europea e conserva la password del database in un posto sicuro: il sito non la usa.
2. Apri **SQL Editor**, incolla tutto il contenuto di [`supabase/schema.sql`](../supabase/schema.sql) e premi **Run**.
3. In **Authentication**, alle impostazioni dell'accesso con email, imposta la password minima a 8 caratteri.
4. Decidi cosa fare con la conferma dell'email:
   - **Spenta**: chiunque può iscriversi subito, ma nessuno verifica che l'indirizzo sia suo. Va bene per cominciare.
   - **Accesa**: serve un servizio esterno per spedire le email. Quello incluso scrive solo ai membri del tuo progetto, al massimo 2 messaggi l'ora ([documentazione](https://supabase.com/docs/guides/auth/auth-smtp)). Lo stesso limite vale per "Password dimenticata".
5. Copia due valori dalle impostazioni del progetto: l'indirizzo (`https://….supabase.co`) e la chiave **publishable** (`sb_publishable_…`).

La chiave publishable può essere pubblica: da sola non apre i dati, perché le regole del punto 2 mostrano a ogni utente solo le sue righe. La chiave **secret** invece non va messa da nessuna parte nel sito.

## 2. Cloudflare Pages: il sito

1. Crea un account su [cloudflare.com](https://www.cloudflare.com) e un progetto **Pages** collegato a questo repository GitHub. Può essere anche privato.
2. Imposta:

   | Campo | Valore |
   | --- | --- |
   | Ramo di produzione | `main` |
   | Comando di build | `npm run build:cloudflare` |
   | Cartella di output | `dist-cloudflare` |

3. Tra le variabili d'ambiente aggiungi:

   | Nome | Valore |
   | --- | --- |
   | `NODE_VERSION` | `22` |
   | `VITE_SUPABASE_URL` | l'indirizzo del progetto Supabase |
   | `VITE_SUPABASE_PUBLISHABLE_KEY` | la chiave publishable |

4. Avvia la pubblicazione. Senza le due variabili di Supabase il sito funziona lo stesso, ma senza account.

Se per errore metti qui una chiave segreta, o un'altra variabile che comincia con `VITE_`, la build si ferma prima di pubblicarla.

## 3. Ultimo collegamento

In Supabase, **Authentication > URL Configuration**, scrivi l'indirizzo che ti ha dato Cloudflare (`https://….pages.dev/`) come **Site URL** e aggiungilo ai **Redirect URLs**. Serve ai collegamenti nelle email.

## Da sapere

- Un progetto Supabase gratuito va in pausa dopo una settimana senza uso. I dati restano e si riattiva dal pannello. Nel frattempo il sito funziona, ma senza sincronizzazione.
- I file del motore sono divisi in parti da 24 MB, perché Cloudflare Pages accetta al massimo 25 MiB per file.
- Partite e progressi salvati nel vecchio indirizzo non passano da soli a quello nuovo: appartengono al browser e al sito in cui sono nati. Le partite si possono importare di nuovo da Chess.com.
- Ogni account può conservare 2.000 partite. Chi elimina l'account cancella anche i suoi dati.
- `npm run test:cloud` prova tutto sul computer con un finto Supabase, senza usare account veri.
