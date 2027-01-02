import {useEffect,useState} from 'react'
import {OPENING_LESSONS} from '../lib/openingLessons.js'
import {familyJourneys} from '../lib/openingJourneys.js'
import {recallCourses} from '../lib/recall.js'
import {normalizeOpeningQuery} from '../lib/openingLibrary.js'
import practicalCases from '../lib/openingPracticalLibrary.js'
import {openingProgress} from '../lib/studyProgress.js'
import {positionAfter} from '../lib/studyCatalog.js'
import {MiniBoard} from '../study/shared.jsx'

const GROUPS=[
  ['Dopo 1. e4 e5',moves=>moves[0]==='e4'&&moves[1]==='e5'],
  ['Altre risposte a 1. e4',moves=>moves[0]==='e4'],
  ['Dopo 1. d4',moves=>moves[0]==='d4'],
  ['Altre prime mosse',()=>true],
]
const groupOf=family=>GROUPS.findIndex(([,test])=>test(familyJourneys(family)[0].moves))
const STATUS={learned:'Imparata',started:'Completata con aiuto',new:'Da studiare'}
// A variation is pictured where it leaves the main line.
function pictured(course,main){
  const split=course.moves.findIndex((san,i)=>san!==main.moves[i])
  return course===main||split<0?Math.min(course.moves.length,6):Math.min(course.moves.length,Math.max(split+1,4))
}

export default function OpeningCourses({family,side='w',onFamily,onStart,onCatalog,progress,reviewSection,hasDue,actions,myOpenings}){
  const [query,setQuery]=useState('')
  const [variantQuery,setVariantQuery]=useState('')
  useEffect(()=>setVariantQuery(''),[family])
  const guide=OPENING_LESSONS.find(g=>g.id===family)
  const tokens=normalizeOpeningQuery(query.replace(/karo/gi,'caro')).split(' ').filter(Boolean)
  const families=OPENING_LESSONS.filter(g=>tokens.every(t=>normalizeOpeningQuery([g.title,g.id,...recallCourses(g.id).map(j=>j.title)].join(' ')).includes(t)))
  const courses=guide?familyJourneys(guide.id):[]
  const wanted=normalizeOpeningQuery(variantQuery).split(' ').filter(Boolean)
  const visible=courses.filter(course=>wanted.every(token=>normalizeOpeningQuery(course.title).includes(token)))
  const exercises=guide?practicalCases.entries.filter(item=>item.family===guide.id):[]
  return <main className="opening-library opening-courses">
    <header className="opening-course-header"><div>{guide&&<button className="opening-back-link" onClick={()=>onFamily(null)}>← Tutte le aperture</button>}<h1>{guide?guide.title:'Quale apertura vuoi studiare?'}</h1>{guide&&<p>Comincia dalla linea principale: alla fine il corso ti riporta ai bivi per le altre varianti.</p>}</div><div className="opening-header-actions">{actions}<button onClick={onCatalog}>Catalogo completo</button></div></header>
    {!guide&&myOpenings}
    {(!guide||hasDue)&&reviewSection}
    {guide?<>
      {courses.length>6&&<label className="opening-course-search">Cerca fra le varianti di questa apertura<input type="search" value={variantQuery} onChange={event=>setVariantQuery(event.target.value)} placeholder="Nome della variante"/></label>}
      <div className="opening-course-grid">{visible.map(journey=>{
        const i=courses.indexOf(journey)
        const completed=progress.trainingAttempts?.filter(attempt=>attempt.courseId===journey.id
          && attempt.startPly<=1&&attempt.routeKey===JSON.stringify([journey.id,journey.moves])).length??0
        const historical=['w','b'].reduce((n,side)=>n+(progress.sessions[`journey:v1:${journey.id}:${side}`]?.completed??0),0)
        const states=['w','b'].map(side=>openingProgress([journey],progress.trainingAttempts??[],side).rows[0].status)
        const status=states.includes('learned')?'learned':states.includes('started')?'started':'new'
        const shown=pictured(journey,courses[0])
        return <article className={`opening-course-card${i===0?' opening-course-main':''}`} data-course={journey.id} key={journey.id}>
          <MiniBoard fen={positionAfter(journey.moves,shown)} side={side} label={`${journey.title}, posizione caratteristica`}/><div>
          <p className="opening-eyebrow">{i===0?'INIZIA DA QUI':`VARIANTE ${i}`}{completed?' · GIÀ AFFRONTATA':''}</p>
          <h2>{i===0?'Basi e partita guidata':journey.title}</h2>
          <p>{i===0?journey.title:journey.contrast}</p>
          <p className="opening-small"><span className="opening-status" data-status={status}>{STATUS[status]}</span>{Math.ceil(journey.moves.length/2)} mosse</p>
          {historical>completed&&<p className="opening-small">Completamenti storici: {historical-completed}. Non attestano lo studio della sequenza corrente.</p>}
          <button className={i===0?'opening-primary':''} onClick={()=>onStart(journey)}>{i===0?'Inizia dalle basi':`Studia ${journey.title}`}</button></div>
        </article>
      })}</div>
      {!visible.length&&<p>Nessuna variante trovata in questa apertura.</p>}
      {exercises.length>0&&<details className="opening-practical-list"><summary>Metti alla prova le idee: deviazioni da riconoscere ({exercises.length})</summary><p className="opening-small">Situazioni di allenamento costruite a partire dai percorsi: cerca la risorsa concreta prima di continuare il piano.</p>{exercises.filter(item=>wanted.every(token=>normalizeOpeningQuery(item.title).includes(token))).map(item=><button key={item.id} onClick={()=>onStart(item)}>{item.title}</button>)}</details>}
    </>:<>
      <label className="opening-course-search">Cerca un’apertura o una variante<input type="search" value={query} onChange={e=>setQuery(e.target.value)} placeholder="Caro-Kann, Italiana, Panov…"/></label>
      <div className="opening-family-grid">{GROUPS.map(([title],n)=>{const group=families.filter(g=>groupOf(g.id)===n)
        return group.length>0&&<section key={title}><h2>{title}</h2><div>{group.map(g=>{const courses=recallCourses(g.id);return <button className="opening-family-card" data-family={g.id} key={g.id} onClick={()=>onFamily(g.id)}>
          <MiniBoard fen={positionAfter(courses[0].moves,6)} label={g.title}/><span><strong>{g.title}</strong><small>{courses.length} {courses.length===1?'variante':'varianti'}</small></span></button>})}</div></section>})}</div>
      {!families.length&&<p>Nessun percorso trovato. Prova il nome dell’apertura.</p>}
    </>}
  </main>
}
