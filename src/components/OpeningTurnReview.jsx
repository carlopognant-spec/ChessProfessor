import {DIAGNOSTICS} from '../lib/diagnostics.js'

const label=(move,index)=>`${Math.floor(index/2)+1}${move.color==='w'?'.':'…'} ${move.san}`

export default function OpeningTurnReview({review,editorial}){
  if(!review)return null
  return <div className="opening-turn-review" aria-label="Spiegazione delle mosse giocate">
    {[[review.played,review.index,'La tua mossa'],[review.reply,review.index+1,`Risposta del ${review.reply?.color==='w'?'Bianco':'Nero'}`]].filter(([move])=>move).map(([move,index,title])=>{
      const candidate=editorial?.[index-review.index]
      const note=candidate?.before===move.before&&candidate.fenAfter===move.after&&candidate.side===move.color?candidate:null
      return <section key={index} aria-label={title} data-review-index={index} data-fen-after={move.after} data-commentary-origin={note?'editorial-original':'position-effects'}>
        <h4>{title} · {label(move,index)}</h4>
        {DIAGNOSTICS&&editorial&&<p className="opening-small">{note?'Nota editoriale originale':'Effetti calcolati dalla posizione'}</p>}
        <p>{note?.after??move.summary}</p>
        {!note&&move.details.map((fact,i)=><p key={i}>{fact.text}</p>)}
      </section>
    })}
  </div>
}
