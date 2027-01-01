import { ENGINE_CONFIG } from '../lib/engineConfig.js'
import './study.css'

export default function EngineGuide({ onGo }) {
  return <main className="study-page study-text">
    <header className="study-header"><h1>Come funziona l’analisi</h1></header>
    <section><h2>Stockfish calcola</h2>
      <p>Stockfish è il motore che valuta le posizioni. Prova moltissime continuazioni e dà un voto a ciascuna. In questo sito guarda circa {ENGINE_CONFIG.nodes.toLocaleString('it-IT')} posizioni per ogni mossa e tiene le {ENGINE_CONFIG.multiPv} migliori.</p>
      <p>I quasi 100 MB che scarichi la prima volta sono soprattutto una rete neurale: milioni di numeri che gli hanno insegnato a riconoscere le posizioni buone. Dopo, lavora nel tuo browser e le partite non vengono inviate altrove per il calcolo.</p></section>
    <section><h2>Cosa vuol dire il voto</h2>
      <p>Il voto si misura in pedoni. +1 significa che il Bianco sta meglio, più o meno come se avesse un pedone in più. −1 vale lo stesso per il Nero. Se vedi M3, c’è uno scacco matto in tre mosse.</p></section>
    <section><h2>Le etichette le decide il sito</h2>
      <p>Stockfish non dice mai “Grande” o “Geniale”: dà solo voti. Quei nomi li assegnano le regole di ChessProfessor, che confrontano la tua mossa con le alternative.</p>
      <p>Per questo un motore più forte non basta a migliorarle. Già questo gioca molto meglio di qualsiasi persona: la parte difficile è decidere quando una mossa merita un nome speciale.</p>
      <p>Prendi “Migliore”, “Errore” e “Errore grave” come indicazioni solide. “Grande” e “Geniale” sono più soggettive e possono essere diverse da quelle di Chess.com.</p></section>
    <button type="button" className="primary" onClick={() => onGo('partite')}>Scegli una partita da analizzare</button>
  </main>
}
