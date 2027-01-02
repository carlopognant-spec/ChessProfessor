import { boardSquares } from '../lib/boardTheme.js'
import {useEffect,useMemo,useRef,useState} from 'react'
import {Chess} from 'chess.js'
import OpeningBoard from './OpeningBoard.jsx'
import {historyFromSan,appendHistory,uciOf} from '../lib/analysisHistory.js'
import {explainOpeningRefutation} from '../lib/openingTactics.js'
import MoveSound from './MoveSound.jsx'
import {useBoardNavigation} from '../lib/useBoardNavigation.js'
import {openingPilotNote,pilotJourneyCoach as journeyCoach} from '../lib/openingPilotNotes.js'
import {OPENING_LESSONS,OPENING_TRAPS,VARIANT_NOTES} from '../lib/openingLessons.js'
import {publishedCourses} from '../lib/studyCatalog.js'
import {OPENING_JOURNEYS,familyJourneys} from '../lib/openingJourneys.js'
import OpeningCourses from './OpeningCourses.jsx'
import MyOpenings from '../study/myOpenings.jsx'
import RecallStudy from '../study/RecallStudy.jsx'
import {RECALL_LINES} from '../data/recallLines.js'
import practicalCases from '../lib/openingPracticalLibrary.js'
import {readStudyData} from '../lib/studyProgress.js'
import {defaultSide,isRecallCourse,isRecallFamily,recallDue} from '../lib/recall.js'
import {DIAGNOSTICS} from '../lib/diagnostics.js'
import OpeningBranchPanel from './OpeningBranchPanel.jsx'
import OpeningTurnReview from './OpeningTurnReview.jsx'
import PersonalRepertoires from './PersonalRepertoires.jsx'
import {repertoireCourses} from '../lib/personalRepertoires.js'
import {ConfirmedRepertoireStudies} from './RepertoireComparison.jsx'
import {OpeningDueReviews,OpeningReviewResult} from './OpeningSrs.jsx'
import {emptyOpeningSrs,recordOpeningReview,localDay,openingRevisionReviews} from '../lib/openingSrs.js'
import {loadVersionedOpeningSrs,saveVersionedOpeningSrs} from '../lib/openingVersioningStorage.js'
import {openingTurnReview} from '../lib/openingMoveReview.js'
import {curriculumFork,nextCurriculumRoute,curriculumReturnIndex,curriculumCheckpoint,prefixKey,openingFrequencies} from '../lib/openingCurriculum.js'
import {prepareOpeningCatalog,normalizeOpeningQuery,linePositions,initialPracticeIndex,practiceMove,
  OPENING_PROGRESS_KEY,validOpeningProgress} from '../lib/openingLibrary.js'
import {OPENING_SESSION_KEY,courseRevision,createOpeningAttempt,recordTrainingCompletion,openingOutcome,validateOpeningSession,previousOpeningCourse} from '../lib/openingTrainingSession.js'
import '../opening-library.css'
import catalogLicense from '../data/openingBook.LICENSE.txt?raw'

let catalogPromise
const loadCatalog=()=>catalogPromise??=import('../data/openingCatalog.json').then(({default:data})=>prepareOpeningCatalog(data.entries))
  .catch(error=>{catalogPromise=null;throw error})
const traps=OPENING_TRAPS.map(trap=>{const b=new Chess();b.loadPgn(trap.pgn);return{...trap,moves:b.history()}})
const numbered=moves=>moves.map((san,i)=>(i%2===0?`${Math.floor(i/2)+1}. `:'')+san).join(' ')

export default function OpeningLibrary({workspace,trainingRequest,onTrainingHandled,engine,active=true}){
  const repertoires=workspace.repertoires
  const saveRepertoires=workspace.saveRepertoires
  const personalCourses=useMemo(()=>repertoireCourses(repertoires),[repertoires])
  const srsCourses=useMemo(()=>[...publishedCourses,...personalCourses,...workspace.targetedCourses],[personalCourses,workspace.targetedCourses])
  const [catalog,setCatalog]=useState(null),[loadError,setLoadError]=useState('')
  const [query,setQuery]=useState(''),[family,setFamily]=useState('all'),[filter,setFilter]=useState('fundamentals'),[page,setPage]=useState(0)
  const [branch,setBranch]=useState(null)
  const [selectedId,setSelectedId]=useState(null),[mode,setMode]=useState('lesson'),[trapId,setTrapId]=useState(null)
  const [step,setStep]=useState(0),[side,setSide]=useState('w'),[from,setFrom]=useState(null),[sanInput,setSanInput]=useState('')
  const [feedback,setFeedback]=useState(''),[hintVisible,setHintVisible]=useState(false)
  const [attempt,setAttempt]=useState(null),[sessionReady,setSessionReady]=useState(false),[sessionNotice,setSessionNotice]=useState('')
  const [historicalCourse,setHistoricalCourse]=useState(null)
  const [pendingReply,setPendingReply]=useState(null),pendingTimer=useRef(null)
  const [moveFeedback,setMoveFeedback]=useState(null),[lastReply,setLastReply]=useState(null)
  const [deviationPreview,setDeviationPreview]=useState(null),[tactic,setTactic]=useState(null),[tacticBusy,setTacticBusy]=useState(false)
  const tacticRequest=useRef(null)
  const [audioEvent,setAudioEvent]=useState(null)
  const [sessionStorageError,setSessionStorageError]=useState(false)
  const savedSession=useRef(undefined)
  if(savedSession.current===undefined){try{savedSession.current={raw:JSON.parse(localStorage.getItem(OPENING_SESSION_KEY))}}catch{savedSession.current={error:true}}}
  const [hintLevel,setHintLevel]=useState(0)
  const [screen,setScreen]=useState('courses'),[courseFamily,setCourseFamily]=useState(null),[journeyId,setJourneyId]=useState('italian')
  const [recallRequest,setRecallRequest]=useState(null)
  const [lastMoveCorrect,setLastMoveCorrect]=useState(false)
  const [reviewIndex,setReviewIndex]=useState(null)
  const [suggestedRoute,setSuggestedRoute]=useState(null)
  const [curriculum,setCurriculum]=useState({completed:[],automatic:true,resumeIndex:0})
  const [revisit,setRevisit]=useState(null),[statistics,setStatistics]=useState({})
  const [showArrows,setShowArrows]=useState(true)
  const [inspection,setInspection]=useState(null)
  const [storageError,setStorageError]=useState(false)
  const initialProgress=useRef(undefined)
  if(initialProgress.current===undefined){
    try{const raw=JSON.parse(localStorage.getItem(OPENING_PROGRESS_KEY));
      if(raw!==null&&(!raw||raw.version!==1||!raw.sessions||typeof raw.sessions!=='object'||Array.isArray(raw.sessions)))throw Error('Incompatible progress')
      initialProgress.current={progress:validOpeningProgress(raw)}
    }catch{initialProgress.current={progress:validOpeningProgress(null),error:true}}
  }
  const [progress,setProgress]=useState(initialProgress.current.progress)
  const initialSrs=useRef(undefined)
  if(initialSrs.current===undefined){
    try{initialSrs.current={state:loadVersionedOpeningSrs(localStorage)}}
    catch{initialSrs.current={state:emptyOpeningSrs(),error:true}}
  }
  const [srs,setSrs]=useState(initialSrs.current.state),[srsStorageError,setSrsStorageError]=useState(false)
  const [migrationBlocked,setMigrationBlocked]=useState(Boolean(initialSrs.current.error))
  const [today,setToday]=useState(()=>localDay())
  useEffect(()=>{
    if(migrationBlocked)return
    try{saveVersionedOpeningSrs(localStorage,srs);setSrsStorageError(false)}catch{setSrsStorageError(true)}
  },[srs,migrationBlocked])
  useEffect(()=>{
    if(!migrationBlocked&&!srsStorageError&&!sessionStorageError&&!storageError)return
    const protect=event=>{event.preventDefault();event.returnValue=''}
    window.addEventListener('beforeunload',protect)
    return()=>window.removeEventListener('beforeunload',protect)
  },[migrationBlocked,srsStorageError,sessionStorageError,storageError])
  useEffect(()=>{
    const refresh=()=>setToday(localDay()),now=new Date()
    const timer=setTimeout(refresh,new Date(now.getFullYear(),now.getMonth(),now.getDate()+1)-now+100)
    window.addEventListener('focus',refresh);document.addEventListener('visibilitychange',refresh)
    return()=>{clearTimeout(timer);window.removeEventListener('focus',refresh);document.removeEventListener('visibilitychange',refresh)}
  },[today])
  // Openings studied by single positions keep their reviews elsewhere.
  const revisionReviews=useMemo(()=>openingRevisionReviews(srs,srsCourses).filter(row=>!isRecallCourse(row.current)),[srs,srsCourses])
  const dueReviews=revisionReviews.filter(row=>!row.historical&&row.item.dueDate<=today).map(row=>row.item)
    .sort((a,b)=>a.dueDate.localeCompare(b.dueDate)||a.id.localeCompare(b.id))
  const scheduledCount=revisionReviews.filter(row=>!row.historical).length
  const srsReview=attempt?.status==='completed'?srs.reviews[attempt.id]:null
  useEffect(()=>{let live=true;loadCatalog().then(rows=>{if(live){setCatalog(rows);setLoadError('')}}).catch(()=>{if(live)setLoadError('Il catalogo non è disponibile. Controlla la connessione e riprova.')});return()=>{live=false}},[])
  useEffect(()=>{if(migrationBlocked)return;if(initialProgress.current.error){setStorageError(true);return}try{localStorage.setItem(OPENING_PROGRESS_KEY,JSON.stringify(progress));setStorageError(false)}catch{setStorageError(true)}},[progress,migrationBlocked])
  useEffect(()=>{window.scrollTo(0,0)},[screen,courseFamily,journeyId])
  const foundations=useMemo(()=>{
    if(!catalog)return[]
    return OPENING_LESSONS.flatMap(guide=>{const b=new Chess();b.loadPgn(guide.line);const key=b.history().join(' ')
      const entry=catalog.find(e=>e.family===guide.id&&e.moves.join(' ')===key);return entry?[entry]:[]})
  },[catalog])
  const selected=catalog?.find(e=>e.id===selectedId)??foundations.find(e=>e.family==='italian')??catalog?.[0]
  const trap=traps.find(t=>t.id===trapId)
  const guided=mode==='lesson'
  const unavailableJourney=guided&&attempt&&attempt.courseId===journeyId&&!srsCourses.some(course=>course.id===journeyId)
  const journey=historicalCourse?.id===journeyId?historicalCourse:srsCourses.find(j=>j.id===journeyId)??OPENING_JOURNEYS[0]
  const guide=OPENING_LESSONS.find(g=>g.id===(guided?journey.family:selected?.family))??OPENING_LESSONS.at(-1)
  const interactive=screen!=='repertoires'&&(guided||mode==='train')
  const moves=guided?journey.moves:trap?.moves??selected?.moves??[]
  const line=useMemo(()=>linePositions(moves),[moves])
  const turnReview=useMemo(()=>reviewIndex===null||unavailableJourney?null:openingTurnReview(moves,reviewIndex,side),[moves,reviewIndex,side,unavailableJourney])
  const reviewedNotes=turnReview?[openingPilotNote(journey,reviewIndex),openingPilotNote(journey,reviewIndex+1)]:null
  const editorialReview=reviewedNotes?.some(Boolean)?reviewedNotes:null
  const activeCourse=guided?journey:trap??selected
  const title=guided?journey.title:trap?.title??selected?.displayName??''
  const drillId=(guided?`journey:v1:${journey.id}`:trap?`trap:${trap.id}`:selected?.id)+':'+side
  const complete=step===moves.length
  const fen=line.positions[Math.min(step,moves.length)]
  const inspectionKey=JSON.stringify([mode,activeCourse?.id,side,moves])
  const reviewing=interactive&&inspection?.key===inspectionKey&&inspection.activePly===step
  const displayStep=reviewing?inspection.ply:step
  const preview=deviationPreview?.key===inspectionKey&&!reviewing?deviationPreview:null
  const displayFen=preview?.fen??line.positions[Math.min(displayStep,moves.length)]
  const historicalNote=reviewing?openingPilotNote(journey,displayStep-1):null
  const displayHistory=useMemo(()=>{
    const history=historyFromSan(line.positions[0],moves.slice(0,displayStep))
    return preview?appendHistory(history,preview.uci):history
  },[moves,displayStep,line,preview])
  const historyEnd=interactive?step:moves.length
  function navigateOpening(ply){
    setFrom(null);clearVisuals()
    if(interactive)setInspection({key:inspectionKey,activePly:step,ply})
    else setStep(ply)
  }
  useBoardNavigation({active:active&&['lesson','catalog'].includes(screen)&&mode!=='traps',current:displayStep,last:historyEnd,onNavigate:navigateOpening})
  const result=progress.sessions[drillId]
  const coach=guided?journeyCoach(journey,unavailableJourney?0:step,side):null
  const courses=useMemo(()=>historicalCourse?[journey]:journey.personal?personalCourses.filter(row=>row.family===journey.family):familyJourneys(journey.family),[journey,historicalCourse,personalCourses])
  // Also announce an opponent fork just before our move triggers its reply.
  const fork=useMemo(()=>guided&&!journey.practice&&!complete&&!revisit?(curriculumFork(courses,moves,step)??curriculumFork(courses,moves,step+1)):null,[guided,journey.practice,complete,revisit,courses,moves,step])
  const forkKey=fork?prefixKey(fork.prefix):null
  const frequencyRequest=useRef(null)
  useEffect(()=>{
    if(!sessionReady||forkKey===null||journey.personal)return
    requestFrequency(forkKey)
    return()=>frequencyRequest.current?.abort()
  },[forkKey,sessionReady,journey.personal])
  function requestFrequency(prefix,retry=false){
    frequencyRequest.current?.abort()
    const controller=new AbortController();frequencyRequest.current=controller
    const board=new Chess();for(const san of prefix.split(' ').filter(Boolean))board.move(san)
    setStatistics(previous=>({...previous,[prefix]:{status:'loading'}}))
    openingFrequencies(board.fen(),{retry,signal:controller.signal}).then(row=>{
      if(!controller.signal.aborted&&frequencyRequest.current===controller)setStatistics(previous=>({...previous,[prefix]:row}))
    })
  }
  const branchStatistics=journey.personal?{}:statistics
  const nextRoute=guided&&!journey.practice&&complete&&curriculum.automatic?nextCurriculumRoute(courses,curriculum.completed,branchStatistics):null
  const handledTraining=useRef(null)
  useEffect(()=>{
    if(!trainingRequest||!sessionReady||!catalog||handledTraining.current===trainingRequest.id)return
    handledTraining.current=trainingRequest.id
    if(trainingRequest.family){
      setRecallRequest(trainingRequest)
      setSide(trainingRequest.side);setCourseFamily(trainingRequest.family);setScreen('courses');onTrainingHandled(true);return
    }
    const targeted=workspace.targetedCourses.find(item=>item.id===trainingRequest.courseId)
    const course=targeted??srsCourses.find(item=>item.id===trainingRequest.courseId)??RECALL_LINES.find(item=>item.id===trainingRequest.courseId)
    const color=trainingRequest.side??course?.exerciseSide??'w'
    if(isRecallCourse(course)){openRecall(course,color,trainingRequest.startPly);onTrainingHandled(true);return}
    const start=targeted?{side:course.exerciseSide,startPly:course.startIndex}
      :course&&{side:color,startPly:trainingRequest.startPly??course.startIndex??initialPracticeIndex(course.moves,color)}
    const success=course?startDueReview(start,course):false
    if(!course)setSessionNotice('Allenamento non disponibile: la linea è cambiata o la conferma è stata rimossa. I dati sono conservati.')
    onTrainingHandled(success)
  },[trainingRequest,sessionReady,catalog,srsCourses,workspace.targetedCourses])
  const arrowTargets=guided&&!reviewing&&!preview&&!pendingReply&&!revisit&&!complete&&showArrows?coach.opponent?.arrowTargets??[]:[]
  const opponentArrows=arrowTargets.map(target=>({startSquare:target.from,endSquare:target.to,color:{attack:'#d94d45',control:'#ddab38',defense:'#3c9b85'}[target.kind]}))
  const filtered=useMemo(()=>{
    const tokens=normalizeOpeningQuery(query).split(' ').filter(Boolean)
    // Searching always covers the complete catalog, including on the start view.
    const source=filter==='fundamentals'&&!tokens.length?foundations:catalog??[]
    return source.filter(e=>(family==='all'||e.family===family)
      &&(!branch||e.moves.length>branch.length&&branch.every((m,i)=>e.moves[i]===m))
      &&(filter!=='favorites'||progress.favorites.includes(e.id))
      &&(filter!=='advanced'||!foundations.some(f=>f.id===e.id))&&tokens.every(t=>e.search.includes(t)))
  },[catalog,foundations,query,family,filter,progress.favorites,branch])
  const shown=filtered.slice(page*30,(page+1)*30)
  const guidedCatalog=filter==='fundamentals'&&!query.trim()
  const variantNote=VARIANT_NOTES.find(([match])=>match.test(selected?.name??''))?.[1]
  useEffect(()=>{
    if(!catalog||sessionReady)return
    if(migrationBlocked){setSessionReady(true);return}
    if(savedSession.current.raw!=null){
      const restored=validateOpeningSession(savedSession.current.raw,{courses:srsCourses,catalog,traps})
      if(restored.session){applySession(restored);setSessionNotice('Sessione di allenamento ripristinata.')}
      else setSessionNotice(`Sessione non recuperabile: ${restored.error} I progressi sono conservati. Scegli un percorso per iniziare un nuovo tentativo.`)
    }else if(savedSession.current.error)setSessionNotice('Sessione salvata non leggibile: non è stata sovrascritta. I progressi sono conservati.')
    setSessionReady(true)
  },[catalog,sessionReady])
  useEffect(()=>{
    if(migrationBlocked||!sessionReady||!interactive||!attempt||attempt.courseId!==activeCourse?.id)return
    const storedCurriculum=guided?curriculum:{completed:[],automatic:curriculum.automatic,resumeIndex:0}
    const completedRevisions=Object.fromEntries(storedCurriculum.completed.map(id=>{
      const course=historicalCourse?.id===id?historicalCourse:srsCourses.find(row=>row.id===id)
      return [id,course?courseRevision(course):null]
    }))
    const raw={schemaVersion:1,revision:courseRevision(activeCourse),playedMoves:moves.slice(0,step),fen,pendingReply,
      view:{screen,courseFamily,mode,journeyId,selectedId,trapId,side,step,hintVisible,hintLevel,feedback,
        lastMoveCorrect,reviewIndex,showArrows,sanInput,from},curriculum:storedCurriculum,completedRevisions,attempt,revisit,
      suggestedRoute:suggestedRoute?{courseId:suggestedRoute.course.id,move:suggestedRoute.move,revision:courseRevision(suggestedRoute.course)}:null}
    savedSession.current={raw}
    try{localStorage.setItem(OPENING_SESSION_KEY,JSON.stringify(raw));setSessionStorageError(false)}
    catch{setSessionStorageError(true)}
  },[migrationBlocked,sessionReady,interactive,attempt,activeCourse,moves,step,fen,screen,courseFamily,mode,journeyId,selectedId,trapId,
    side,hintVisible,hintLevel,feedback,lastMoveCorrect,reviewIndex,showArrows,sanInput,from,curriculum,revisit,suggestedRoute,pendingReply])
  function applySession(restored){
    const raw=restored.session,v=raw.view
    clearVisuals();setInspection(null);setPendingReply(raw.pendingReply??null)
    setScreen(v.screen);setCourseFamily(v.courseFamily);setMode(v.mode);setJourneyId(v.journeyId)
    setSelectedId(v.selectedId);setTrapId(v.trapId);setSide(v.side);setStep(v.step)
    setHintVisible(v.hintVisible);setHintLevel(v.hintLevel);setFeedback(v.feedback);setLastMoveCorrect(v.lastMoveCorrect)
    setReviewIndex(v.reviewIndex);setShowArrows(v.showArrows);setSanInput(v.sanInput??'');setFrom(v.from??null)
    setCurriculum(raw.curriculum);setAttempt(raw.attempt);setRevisit(raw.revisit)
    setSuggestedRoute(restored.alternative?{course:restored.alternative,move:raw.suggestedRoute.move}:null)
    if(raw.attempt.status==='completed')setProgress(previous=>recordTrainingCompletion(previous,
      (v.mode==='lesson'?`journey:v1:${restored.course.id}`:v.trapId?`trap:${v.trapId}`:v.selectedId)+':'+v.side,
      raw.attempt,raw.attempt.hints.length===0&&raw.attempt.deviations.length===0&&(v.mode!=='lesson'||restored.course.practice||raw.curriculum.resumeIndex===0)))
    if(raw.attempt.status==='completed'&&raw.attempt.srsVersion===1)scheduleReview(restored.course,raw.attempt)
  }
  function resumeSession(){
    if(migrationBlocked)return
    const restored=validateOpeningSession(savedSession.current.raw,{courses:srsCourses,catalog,traps})
    if(restored.session){applySession(restored);setScreen(restored.session.view.mode==='lesson'?'lesson':'catalog');setSessionNotice('Sessione di allenamento ripresa.')}
    else setSessionNotice(`Sessione non recuperabile: ${restored.error} I progressi sono conservati.`)
  }
  function recoverPreviousSession(){
    if(migrationBlocked)return
    const raw=savedSession.current.raw
    const current=srsCourses.find(course=>course.id===raw?.view?.journeyId)
    const previous=previousOpeningCourse(raw?.revision,current)
    if(!previous)return
    const restored=validateOpeningSession(raw,{courses:[previous,...srsCourses.filter(course=>course.id!==previous.id)],catalog,traps})
    if(!restored.session){setSessionNotice(`Sessione non recuperabile: ${restored.error} I dati originali sono conservati.`);return}
    setHistoricalCourse(previous);applySession(restored);setCurriculum(value=>({...value,automatic:false}))
    setSessionNotice('Revisione precedente recuperata esplicitamente. I progressi non completano la sequenza corrente.')
  }
  function retryVersioning(){
    try{
      const restored=loadVersionedOpeningSrs(localStorage)
      const state=Object.keys(srs.reviews).length?srs:restored
      saveVersionedOpeningSrs(localStorage,state);setSrs(state)
      initialSrs.current={state};setMigrationBlocked(false);setSrsStorageError(false)
    }catch{setMigrationBlocked(true)}
  }
  function nextAttempt(course,color,index,carry=false){
    return carry&&attempt?.status==='in-progress'?{...attempt,courseId:course.id,routeKey:JSON.stringify([course.id,course.moves]),
      side:color,ply:index,updatedAt:new Date().toISOString()}:createOpeningAttempt(course,color,index)
  }
  function finishAttempt(course,current,progressId){
    const done={...current,courseId:course.id,routeKey:JSON.stringify([course.id,course.moves]),ply:course.moves.length,
      status:'completed',updatedAt:new Date().toISOString(),srsVersion:1}
    setAttempt(done)
    setProgress(previous=>recordTrainingCompletion(previous,progressId,done,
      done.hints.length===0&&done.deviations.length===0&&(!guided||course.practice||curriculum.resumeIndex===0)))
    scheduleReview(course,done)
    return done
  }
  function scheduleReview(course,done,manualGrade=null){
    if(!srsCourses.some(row=>row.id===course.id)||done.startPly>=done.ply)return
    setSrs(previous=>recordOpeningReview(previous,done,{course,now:new Date(done.updatedAt),manualGrade}))
  }
  function startDueReview(item,course){
    const pending=savedSession.current.raw?.attempt
    if(pending?.status==='in-progress'&&!window.confirm('Sostituire il tentativo interrotto con questo ripasso? Annulla per conservarlo.'))return false
    if(!startJourney(item.side,course,false))return false
    setStep(item.startPly);setAttempt(createOpeningAttempt(course,item.side,item.startPly))
    setCurriculum({completed:[],automatic:false,resumeIndex:item.startPly})
    if(item.startPly%2!==(item.side==='w'?0:1))setRevisit({index:item.startPly,reason:'fork',previousTitle:course.title})
    return true
  }
  function trainRepertoire(course,{all=false,side:color='w'}={}){
    const pending=savedSession.current.raw?.attempt
    if(pending?.status==='in-progress'&&!window.confirm('Sostituire il tentativo interrotto con questo allenamento? Annulla per conservarlo.'))return
    if(!startJourney(color,course,all))return
    setCurriculum({completed:[],automatic:all,resumeIndex:0})
  }
  function personalCanTrain(course,color,all=false){
    if(!course.personal)return true
    const selected=all?personalCourses.filter(row=>row.family===course.family):[course]
    if(selected.some(row=>!row.moves.some((_,i)=>i%2===(color==='w'?0:1)))){
      setSessionNotice('Alcune linee non contengono mosse per il colore scelto. Aggiungi le continuazioni oppure allena una linea specifica.')
      return false
    }
    return true
  }
  function setAutomatic(automatic){
    if(historicalCourse&&automatic)return
    if(personalCanTrain(journey,side,automatic))setCurriculum(previous=>({...previous,automatic}))
  }
  function requestHint(){
    if(pendingReply||preview||reviewing)return
    const level=guided?Math.min(hintLevel+1,2):1
    const current=attempt??createOpeningAttempt(activeCourse,side,step)
    setAttempt({...current,hints:[...current.hints,{courseId:activeCourse.id,ply:step,level}],updatedAt:new Date().toISOString()})
    setHintVisible(true);if(guided)setHintLevel(level)
  }
  function clearVisuals(){tacticRequest.current?.abort();setMoveFeedback(null);setLastReply(null);setDeviationPreview(null);setTactic(null);setTacticBusy(false)}
  function clearExercise(){clearTimeout(pendingTimer.current);setPendingReply(null);clearVisuals();setInspection(null);setFrom(null);setFeedback('');setSanInput('');setAttempt(null);setHintVisible(false);setHintLevel(0);setLastMoveCorrect(false);setReviewIndex(null);setSuggestedRoute(null);setRevisit(null)}
  function select(entry){
    if(migrationBlocked)return
    setHistoricalCourse(null)
    const lesson=filter==='fundamentals'&&!query.trim()
    if(lesson&&isRecallFamily(entry.family)){openRecall(OPENING_JOURNEYS.find(c=>c.family===entry.family),defaultSide(entry.family));return}
    setSelectedId(entry.id);setTrapId(null);setMode(lesson?'lesson':'study');setStep(lesson&&side==='b'?1:0);clearExercise()
    if(lesson){
      setJourneyId(entry.family);setCourseFamily(entry.family);setScreen('lesson');setSessionNotice('')
      setAttempt(createOpeningAttempt(OPENING_JOURNEYS.find(c=>c.family===entry.family),side,side==='b'?1:0))
      setCurriculum(previous=>({...previous,completed:[],resumeIndex:0}))
    }
  }
  function startPractice(color=side){if(migrationBlocked)return;const course=trap??selected,index=initialPracticeIndex(course.moves,color);if(!trap)setSelectedId(course.id);setSide(color);setMode('train');setStep(index);clearExercise();setAttempt(createOpeningAttempt(course,color,index));setSessionNotice('')}
  function openRecall(course,color,startPly){
    setRecallRequest({id:crypto.randomUUID(),courseId:course.id,startPly})
    setSide(color);setCourseFamily(course.family);setScreen('courses')
  }
  function openFamily(id){setRecallRequest(null);if(isRecallFamily(id))setSide(defaultSide(id));setCourseFamily(id)}
  function startJourney(color=side,course=guided?journey:OPENING_JOURNEYS.find(j=>j.family===selected.family),automatic=curriculum.automatic){
    if(migrationBlocked)return false
    if(isRecallCourse(course)){openRecall(course,color);return false}
    if(!personalCanTrain(course,color,automatic))return false
    setHistoricalCourse(srsCourses.some(row=>courseRevision(row)===courseRevision(course))?null:course)
    if(course.practice)color=course.exerciseSide
    setJourneyId(course.id);setSelectedId(foundations.find(e=>e.family===course.family)?.id??selected.id)
    setSide(color);setTrapId(null);setMode('lesson');setScreen('lesson');setCourseFamily(course.family)
    setStep(course.practice?course.startIndex:initialPracticeIndex(course.moves,color));clearExercise();setRevisit(null)
    setAttempt(createOpeningAttempt(course,color,course.practice?course.startIndex:initialPracticeIndex(course.moves,color)));setSessionNotice('')
    setCurriculum(previous=>({...previous,completed:[],resumeIndex:0}))
    return true
  }
  function finishRoute(course,current){
    const done=finishAttempt(course,current,`journey:v1:${course.id}:${side}`)
    setCurriculum(previous=>({...previous,completed:[...new Set([...previous.completed,course.id])]}))
    return done
  }
  function returnToBranch(course,index){
    if(!personalCanTrain(course,side))return
    const previousTitle=journey.title
    const checkpoint=course.personal?{index:initialPracticeIndex(course.moves,side),reason:'contained-route'}:curriculumCheckpoint(courses,course,index)
    setJourneyId(course.id);setStep(checkpoint.index);clearExercise()
    setAttempt(createOpeningAttempt(course,side,checkpoint.index));setSessionNotice('')
    setRevisit({...checkpoint,previousTitle});setCurriculum(previous=>({...previous,resumeIndex:checkpoint.index}))
  }
  function beginBranch(){
    if(!revisit)return
    // Show the exact checkpoint first; only then play the opponent's choice.
    const index=step<moves.length&&line.parsed[step].color!==side?step+1:step
    setStep(index);setAttempt(previous=>({...previous,ply:index,updatedAt:new Date().toISOString()}))
    setRevisit(null)
  }
  function chooseBranch(course){
    if(course.id===journey.id)return
    if(!personalCanTrain(course,side))return
    const current=nextAttempt(course,side,step,true)
    setJourneyId(course.id);clearExercise();setAttempt(current)
    setCurriculum(previous=>({...previous,resumeIndex:Math.max(previous.resumeIndex,step)}))
  }
  function openCatalog(){setScreen('catalog');setMode('study');setTrapId(null);setStep(0);setFilter('all');setQuery('');setFamily('all');setBranch(null);setPage(0);clearExercise()}
  function sound(san){setAudioEvent({id:crypto.randomUUID(),san})}
  function finishAccepted(course,current,index,sourcePly){
    setStep(index);setAttempt(current);if(guided)setReviewIndex(sourcePly)
    const editorial=openingPilotNote(course,sourcePly)||openingPilotNote(course,sourcePly+1)
    const note=guided&&!editorial?journeyCoach(course,sourcePly,side):null
    if(index===course.moves.length){
      const done=guided?finishRoute(course,current):finishAttempt(course,current,drillId)
      setFeedback(`${guided?`${course.practice?'Esercizio':'Percorso'} completato`:'Linea completata'}. ${openingOutcome(done)}.${note?.debriefOrigin==='written'?' '+note.debrief:''}`)
    }else setFeedback(guided?note?.debriefOrigin==='written'?note.debrief:'':`Corretto. L’avversario risponde ${course.moves[index-1]}.`)
  }
  function acceptMove(course,response){
    const sourcePly=step,userPly=step+1,positions=linePositions(course.moves)
    const current={...nextAttempt(course,side,userPly,true),ply:userPly,updatedAt:new Date().toISOString()}
    clearVisuals();setSuggestedRoute(null);setFrom(null);setSanInput('');setHintVisible(false);setHintLevel(0);setReviewIndex(null)
    if(guided)setJourneyId(course.id)
    setLastMoveCorrect(true);setStep(userPly);setAttempt(current)
    const played=positions.parsed[sourcePly]
    setMoveFeedback({fen:positions.positions[userPly],san:played.san,to:played.uci.slice(2,4),kind:'accepted'})
    sound(played.san)
    if(response.reply){setPendingReply({courseId:course.id,ply:userPly});setFeedback('Mossa accettata. L’avversario sta per rispondere…')}
    else finishAccepted(course,current,userPly,sourcePly)
  }
  useEffect(()=>{
    if(!pendingReply||!active||reviewing||!interactive||!['lesson','catalog'].includes(screen)||pendingReply.courseId!==activeCourse.id||pendingReply.ply!==step)return
    const timer=setTimeout(()=>{
      pendingTimer.current=null
      const next=step+1,reply=line.parsed[step]
      setPendingReply(null);setMoveFeedback(null)
      setLastReply({fen:line.positions[next],from:reply.uci.slice(0,2),to:reply.uci.slice(2,4)})
      sound(reply.san)
      finishAccepted(activeCourse,{...attempt,ply:next,updatedAt:new Date().toISOString()},next,step-1)
    },800)
    pendingTimer.current=timer
    return()=>{clearTimeout(timer);if(pendingTimer.current===timer)pendingTimer.current=null}
  },[pendingReply,active,reviewing,interactive,inspectionKey,step,screen])
  useEffect(()=>{
    if(!moveFeedback)return
    const timer=setTimeout(()=>setMoveFeedback(null),moveFeedback.kind==='rejected'?1400:1800)
    return()=>clearTimeout(timer)
  },[moveFeedback])
  useEffect(()=>{
    if(!preview||preview.kind!=='rejected'||!active||!engine?.ready){setTacticBusy(false);return}
    const controller=new AbortController();tacticRequest.current=controller
    setTacticBusy(true)
    const history=historyFromSan(line.positions[0],moves.slice(0,step))
    ;(async()=>{
      const before=await engine.analyze(fen,history,controller.signal)
      const after=await engine.analyze(preview.fen,appendHistory(history,preview.uci),controller.signal)
      if(!controller.signal.aborted)setTactic(explainOpeningRefutation({beforeFen:fen,history,playedSan:preview.san,before,after}))
    })().catch(()=>{}).finally(()=>{if(!controller.signal.aborted)setTacticBusy(false)})
    return()=>{controller.abort();if(tacticRequest.current===controller)tacticRequest.current=null}
  },[preview,active,engine])
  function submit(move){
    if(!interactive||reviewing||pendingReply||preview||complete||revisit)return false
    const response=practiceMove(moves,step,side,move)
    setFrom(null);setSanInput('')
    setLastMoveCorrect(false)
    setReviewIndex(null)
    setSuggestedRoute(null)
    if(response.status==='illegal'){setFeedback('Questa mossa non è legale nella posizione. Riprova.');return false}
    if(response.status==='different-line'){
      const alternative=guided&&courses.find(j=>j.id!==journey.id&&moves.slice(0,step).every((san,i)=>j.moves[i]===san)&&j.moves[step]===response.played)
      if(journey.personal&&alternative){
        const accepted=practiceMove(alternative.moves,step,side,response.played)
        acceptMove(alternative,accepted)
        return true
      }
      const current=attempt??createOpeningAttempt(activeCourse,side,step)
      setAttempt({...current,deviations:[...current.deviations,{courseId:activeCourse.id,ply:step,san:response.played,
        kind:alternative?'recognized':'outside',...(alternative?{targetId:alternative.id}:{})}],updatedAt:new Date().toISOString()})
      const board=new Chess(fen),played=board.move(response.played),kind=alternative?'accepted':'rejected'
      clearVisuals()
      setDeviationPreview({key:inspectionKey,fen:board.fen(),uci:uciOf(played),san:played.san,to:played.to,kind})
      setMoveFeedback({fen:board.fen(),san:played.san,to:played.to,kind})
      setTacticBusy(!alternative&&Boolean(engine?.ready))
      if(alternative){setSuggestedRoute({course:alternative,move:response.played});setFeedback(`Alternativa valida: ${alternative.title}. Puoi seguirla oppure riprovare nella linea attuale.`);return false}
      setFeedback(guided?'La mossa è legale. In questa partita seguiamo un altro piano: rileggi il consiglio dell’istruttore e riprova. La tua mossa non viene valutata come un errore scacchistico.':'Mossa legale fuori dal percorso, non valutata come errore scacchistico. Prova a ricordare la continuazione scelta.');return false
    }
    if(!['correct','complete'].includes(response.status))return false
    acceptMove(activeCourse,response)
    return true
  }
  function followAlternative(){
    if(!suggestedRoute)return
    const {course,move}=suggestedRoute,response=practiceMove(course.moves,step,side,move)
    if(!['correct','complete'].includes(response.status))return
    acceptMove(course,response)
    setCurriculum(previous=>({...previous,resumeIndex:Math.max(previous.resumeIndex,step)}))
  }
  function drop({sourceSquare,targetSquare}){
    if(!targetSquare||reviewing||pendingReply||preview)return false
    const expected=line.parsed[step]
    const board=new Chess(fen),promoting=board.get(sourceSquare)?.type==='p'&&/[18]$/.test(targetSquare)
    const promotion=promoting?(expected?.uci.slice(0,4)===sourceSquare+targetSquare?expected.promotion:'q'):undefined
    return submit({from:sourceSquare,to:targetSquare,...(promotion?{promotion}:{})})
  }
  function click({square}){
    if(preview){clearVisuals();setFrom(null);return}
    if(!interactive||reviewing||pendingReply||complete||revisit)return
    if(from&&square!==from){if(drop({sourceSquare:from,targetSquare:square}))return}
    const board=new Chess(fen)
    setFrom(board.get(square)?.color===side?square:null)
  }
  const squareStyles={}
  if(!reviewing&&lastReply?.fen===displayFen)for(const square of [lastReply.from,lastReply.to])squareStyles[square]={backgroundColor:'rgba(201,162,75,.45)'}
  if(!reviewing&&moveFeedback?.fen===displayFen)squareStyles[moveFeedback.to]={backgroundColor:moveFeedback.kind==='accepted'?'rgba(129,182,76,.62)':'rgba(223,81,72,.6)'}
  if(!reviewing&&from){squareStyles[from]={background:'rgba(201,162,75,.7)'};for(const m of new Chess(fen).moves({square:from,verbose:true}))squareStyles[m.to]={background:'radial-gradient(circle, rgba(40,50,35,.4) 24%, transparent 26%)'}}
  if(!reviewing&&hintVisible&&(!guided||hintLevel===2)&&line.parsed[step]){squareStyles[line.parsed[step].uci.slice(0,2)]={background:'rgba(201,162,75,.8)'};if(guided)squareStyles[line.parsed[step].uci.slice(2,4)]={background:'rgba(201,162,75,.6)'}}
  const chooseFilter=value=>{setFilter(value);setPage(0);setBranch(null)}
  const canTrain=line.parsed.some(m=>m.color===side)
  const continuationCount=useMemo(()=>catalog&&selected?catalog.filter(e=>e.id!==selected.id&&selected.moves.length<e.moves.length&&selected.moves.every((m,i)=>e.moves[i]===m)).length:0,[catalog,selected])
  if(loadError)return <main className="opening-library"><h1>Biblioteca delle aperture</h1><p role="alert">{loadError}</p><button onClick={()=>{setLoadError('');loadCatalog().then(setCatalog).catch(()=>setLoadError('Catalogo non disponibile. Riprova.'))}}>Riprova</button></main>
  if(!catalog||!selected||!sessionReady)return <main className="opening-library" aria-busy="true"><h1>Biblioteca delle aperture</h1><p>Caricamento delle aperture e delle varianti…</p></main>
  const sessionBanner=<>{sessionNotice&&<p className="notice" role="status">{sessionNotice}</p>}
    {migrationBlocked&&<p className="notice" role="alert">Migrazione non verificata: i dati originali sono conservati e le nuove scritture sono sospese. <button onClick={retryVersioning}>Riprova salvataggio aperture</button></p>}
    {srsStorageError&&!migrationBlocked&&<button onClick={retryVersioning}>Riprova salvataggio aperture</button>}
    {historicalCourse&&<p className="notice" role="status">Stai studiando una revisione precedente ({historicalCourse.moves.length} semimosse). Le nuove mosse del percorso corrente restano da studiare.</p>}
    {initialProgress.current.error&&<p className="notice" role="alert">I progressi salvati non sono leggibili o compatibili: sono stati conservati senza sovrascriverli. I nuovi risultati restano solo in questa pagina.</p>}
    {storageError&&!initialProgress.current.error&&<p className="notice" role="status">Il browser non permette di salvare preferiti e progressi. Puoi continuare a studiare in questa sessione.</p>}
    {sessionStorageError&&<p className="notice" role="status">Il browser non permette di salvare la sessione. Non chiudere la pagina se vuoi conservare il tentativo in corso.</p>}
    {initialSrs.current.error&&<p className="notice" role="alert">Il calendario o il backup dei ripassi non è disponibile o verificabile: i dati originali sono conservati senza sovrascriverli.</p>}
    {srsStorageError&&<p className="notice" role="status">Il calendario non può essere salvato nel browser. Le scadenze rimangono solo in questa pagina.</p>}
    {screen==='courses'&&savedSession.current.raw&&<><button type="button" onClick={resumeSession}>Riprendi allenamento</button>
      {previousOpeningCourse(savedSession.current.raw.revision,srsCourses.find(course=>course.id===savedSession.current.raw.view?.journeyId))&&<button onClick={recoverPreviousSession}>Recupera sessione precedente</button>}</>}</>
  if(unavailableJourney&&screen==='lesson')return <main className="opening-library">{sessionBanner}<p role="status">Il percorso è cambiato, è stato eliminato o la conferma è stata rimossa. La sessione e lo storico sono conservati.</p><button onClick={()=>setScreen('courses')}>Torna ai corsi</button></main>
  if(screen==='repertoires')return <>{sessionBanner}<PersonalRepertoires state={repertoires} onChange={saveRepertoires} onTrain={trainRepertoire}
    onBack={()=>setScreen('courses')} readOnly={workspace.readOnly} storageError={workspace.repertoireError} engine={engine} active={active}/></>
  if(screen==='courses'&&isRecallFamily(courseFamily)){
    const exercises=practicalCases.entries.filter(item=>item.family===courseFamily)
    return <RecallStudy key={courseFamily+side} family={courseFamily} side={side} onSide={value=>{setRecallRequest(null);setSide(value)}} workspace={workspace} request={recallRequest} active={active}
      onBack={()=>openFamily(null)}
      extra={exercises.length>0&&<details className="recall-exercises"><summary>Deviazioni da riconoscere ({exercises.length})</summary><div className="study-actions">{exercises.map(item=><button type="button" key={item.id} onClick={()=>startJourney(side,item)}>{item.title}</button>)}</div></details>}/>
  }
  if(screen==='courses')return <>{sessionBanner}<OpeningCourses family={courseFamily} side={side} onFamily={openFamily} onStart={course=>startJourney(side,course)} onCatalog={openCatalog} progress={progress}
    actions={<button onClick={()=>setScreen('repertoires')}>I miei repertori</button>}
    myOpenings={active&&<MyOpenings workspace={workspace} onOpen={({family,side})=>{setRecallRequest(null);setSide(side);setCourseFamily(family);window.scrollTo(0,0)}}/>}
    hasDue={dueReviews.length>0} reviewSection={<><OpeningDueReviews items={dueReviews} courses={srsCourses} total={scheduledCount} onStart={startDueReview} history={revisionReviews}
      positions={recallDue(readStudyData().recall,today)} onReview={({family,side})=>{setRecallRequest({id:crypto.randomUUID(),start:true});setSide(side);setCourseFamily(family)}}/>
      <ConfirmedRepertoireStudies workspace={workspace} onTrain={course=>startDueReview({side:course.exerciseSide,startPly:course.startIndex},course)}/></>}/></>
  const notationForm=<form onSubmit={e=>{e.preventDefault();if(sanInput.trim())submit(sanInput.trim())}}><label>Mossa in notazione<input value={sanInput} onChange={e=>setSanInput(e.target.value)} placeholder="es. Nf3" disabled={!!pendingReply||!!preview||complete||!!revisit||!canTrain} autoComplete="off" /></label><button disabled={!!pendingReply||!!preview||complete||!!revisit||!canTrain||!sanInput.trim()}>Gioca</button></form>
  return <main className={`opening-library${guided?' opening-focus':''}`}>
    {sessionBanner}
    {!guided&&<header className="opening-hero"><div><p className="opening-eyebrow">CATALOGO DELLE APERTURE</p><h1>Esplora le linee.</h1><button onClick={()=>setScreen('courses')}>Torna ai percorsi</button></div>
      <div className="opening-totals"><strong>{catalog.length.toLocaleString('it-IT')}</strong><span>linee · 500 codici ECO</span></div></header>
    }
    <div className="opening-layout">
      {!guided&&<aside className="opening-catalog" aria-label="Catalogo delle aperture">
        <label className="opening-search">Cerca un’apertura<input type="search" value={query} placeholder="Siciliana, Najdorf, B90, e4 c5…" onChange={e=>{setQuery(e.target.value);setPage(0);setBranch(null)}} /></label>
        <label className="opening-family-filter">Famiglia<select value={family} onChange={e=>{setFamily(e.target.value);setPage(0);setBranch(null)}}><option value="all">Tutte le famiglie</option>{OPENING_LESSONS.map(g=><option key={g.id} value={g.id}>{g.title}</option>)}</select></label>
        <div className="opening-filters" aria-label="Selezione del catalogo">{[['fundamentals','Fondamentali'],['all','Tutte'],['advanced','Approfondimenti'],['favorites','Preferiti']].map(([value,label])=><button key={value} aria-pressed={filter===value} onClick={()=>chooseFilter(value)}>{label}</button>)}</div>
        <p className="opening-result-count" aria-live="polite">{filtered.length.toLocaleString('it-IT')} {guidedCatalog?'percorsi guidati':filtered.length===1?'linea':'linee'}{query.trim()?' · ricerca nel catalogo completo':''}</p>
        {branch&&<button className="opening-back-link" onClick={()=>{setBranch(null);setPage(0)}}>← Tutte le linee</button>}
        <div className="opening-results">{shown.map(e=><button className="opening-result" key={e.id} aria-pressed={selected.id===e.id} onClick={()=>select(e)}><span className="opening-result-meta"><span>{guidedCatalog?'Partita guidata':e.eco}</span><span>{guidedCatalog?OPENING_JOURNEYS.find(j=>j.id===e.family).moves.length/2:Math.ceil(e.moves.length/2)} mosse{progress.favorites.includes(e.id)?' · ★':''}</span></span><strong>{e.displayName}</strong><span className="opening-result-moves">{guidedCatalog?'Dalle prime mosse ai piani di mediogioco':numbered(e.moves.slice(0,6))+(e.moves.length>6?' …':'')}</span></button>)}</div>
        {!shown.length&&<p className="notice">Nessuna linea trovata. Prova un altro nome o cambia i filtri.</p>}
        {filtered.length>30&&<div className="opening-pagination"><button disabled={!page} onClick={()=>setPage(p=>p-1)}>Precedenti</button><span>{page+1} / {Math.ceil(filtered.length/30)}</span><button disabled={(page+1)*30>=filtered.length} onClick={()=>setPage(p=>p+1)}>Successive</button></div>}
      </aside>}
      <section className="opening-workbench" aria-label="Studio dell’apertura">
        <div className="opening-line-heading"><div><p className="opening-eyebrow">{guided?(journey.personal?'REPERTORIO PERSONALE':guide.title):trap?'TRAPPOLA DIDATTICA':`${selected.eco} · ${guide.title}`}</p><h2>{title}</h2></div>{!guided&&<button className="opening-favorite" aria-label="Salva apertura nei preferiti" aria-pressed={progress.favorites.includes(selected.id)} onClick={()=>setProgress(p=>({...p,favorites:p.favorites.includes(selected.id)?p.favorites.filter(id=>id!==selected.id):[...p.favorites,selected.id]}))}>{progress.favorites.includes(selected.id)?'★':'☆'}</button>}</div>
        {guided?<div className="opening-lesson-toolbar"><button onClick={()=>{setCourseFamily(journey.personal?null:journey.family);setScreen(journey.personal?'repertoires':'courses')}}>← Percorso e varianti</button><span>{journey.practice?(journey.targeted?'Allenamento mirato dal tuo repertorio':'Esercizio: riconosci la risorsa'):<>{coach.stage.title} · {Math.min(Math.floor(step/2),Math.ceil(moves.length/2))}/{Math.ceil(moves.length/2)}</>}</span><details><summary>Opzioni</summary>{!journey.practice&&<div className="opening-color-choice"><span>Gioca con</span><button aria-pressed={side==='w'} onClick={()=>startJourney('w')}>Bianco</button><button aria-pressed={side==='b'} onClick={()=>startJourney('b')}>Nero</button></div>}<label className="opening-option"><input type="checkbox" checked={curriculum.automatic} onChange={e=>setAutomatic(e.target.checked)}/>Continua automaticamente con le varianti</label><label className="opening-option"><input type="checkbox" checked={showArrows} onChange={e=>setShowArrows(e.target.checked)}/>Mostra le frecce avversarie</label><button onClick={()=>startJourney()}>Ricomincia</button><button onClick={openCatalog}>Catalogo completo</button></details></div>:<div className="opening-modes" aria-label="Modalità apertura">{[['lesson','Partita guidata'],['study','Esplora'],['train','Allenati'],['traps','Trappole']].map(([value,label])=><button key={value} aria-pressed={mode===value} onClick={()=>{if(value==='lesson')startJourney();else if(value==='train'){startPractice()}else{setMode(value);setStep(0);clearExercise()}}}>{label}</button>)}</div>}
        {mode==='traps'?<div className="opening-trap-list"><p>Queste combinazioni funzionano con le risposte mostrate. Studia anche come evitarle.</p>{traps.map(t=><article key={t.id}><p className="opening-eyebrow">{OPENING_LESSONS.find(g=>g.id===t.family)?.title}</p><h3>{t.title}</h3><p>{t.idea}</p><button onClick={()=>{setTrapId(t.id);setSide(t.side);setMode('study');setStep(0);clearExercise()}}>Apri la trappola</button></article>)}</div>:<>
          {trap&&<button className="opening-back-link" onClick={()=>{setTrapId(null);setStep(0);setMode('study');clearExercise()}}>← Torna all’apertura selezionata</button>}
          {guided&&<section className="opening-coach" aria-label="Consiglio dell’istruttore" style={{visibility:reviewing||pendingReply||preview?'hidden':undefined}} aria-hidden={Boolean(reviewing||pendingReply||preview)}>
            {(feedback||turnReview)&&(lastMoveCorrect?<details className="opening-sequence" open={complete}><summary>La sequenza appena giocata</summary><OpeningTurnReview review={turnReview} editorial={editorialReview}/>{feedback&&<p className="opening-feedback opening-debrief" role="status">{feedback}</p>}</details>:<p className="opening-feedback" role="status">{feedback}</p>)}
            {suggestedRoute&&<button className="opening-primary" onClick={followAlternative}>Segui {suggestedRoute.course.title}</button>}
            {!revisit&&coach.opponent&&editorialReview?.[1]?.fenAfter!==coach.before&&<p className="opening-opponent" role="note" aria-label="Ultima mossa dell’avversario">{DIAGNOSTICS&&coach.opponent.origin==='editorial-original'&&<span className="opening-small">Nota editoriale originale · </span>}{coach.opponent.text}</p>}
            <h3>{revisit?(revisit.reason==='contained-route'?'Ripassiamo dall’inizio':revisit.reason==='continuation'?'Proseguiamo il percorso':'Torniamo al bivio'):complete?(journey.practice?'Esercizio completato':'Percorso completato'):`Tocca a te · ${side==='w'?'Bianco':'Nero'}`}</h3>
            {!complete&&!revisit&&isRecallFamily(journey.family)&&<p className="opening-coach-question">{journey.practice?'Trova la mossa.':'Continua la variante.'}</p>}
            {!complete&&!revisit&&!isRecallFamily(journey.family)&&<>{!coach.opponent&&!coach.situation.includes(coach.from)&&!coach.situation.includes(coach.to)&&<p className="opening-coach-situation">{coach.situation}</p>}{DIAGNOSTICS&&coach.editorial&&<p className="opening-small">Nota editoriale originale</p>}<p className="opening-coach-question" data-commentary-origin={coach.editorial?.origin}>{coach.question}</p></>}
            {revisit&&<div className="opening-checkpoint" role="status">{revisit.reason==='contained-route'?<p>Le mosse di <strong>{journey.title}</strong> sono già contenute nel percorso studiato. Puoi ripassarle dall’inizio: il completamento verrà registrato dopo averle giocate.</p>:revisit.reason==='continuation'?<p>Riprendiamo dalla posizione comune per proseguire con <strong>{journey.title}</strong>. Non occorre rigiocare le mosse già studiate.</p>:<><p>Riprendiamo dalla posizione comune, prima della scelta che distingue <strong>{journey.title}</strong>. Non occorre rigiocare le mosse già studiate.</p><p>Osserva come cambiano la struttura e le possibilità dell’avversario rispetto alla linea precedente.</p></>}<button className="opening-primary" onClick={beginBranch}>{revisit.reason==='contained-route'?'Ripassa questo percorso dall’inizio':revisit.reason==='continuation'?'Prosegui da questa posizione':'Inizia questa variante'}</button></div>}
            {fork&&<OpeningBranchPanel fork={fork} statistics={branchStatistics} main={courses[0]} active={journey} completed={curriculum.completed} onChoose={chooseBranch} onRetry={()=>requestFrequency(forkKey,true)}/>}
            {complete&&journey.practice&&<div className="opening-recap"><h3>{journey.targeted?'La continuazione scelta':'La risorsa nella posizione'}</h3><p>{journey.explanation}</p><h3>{journey.targeted?'Contesto del ripasso':'Come evitare questa deviazione'}</h3><p>{journey.prevention}</p><button onClick={()=>isRecallFamily(journey.family)?(setRecallRequest(null),setScreen('courses')):startJourney(side,srsCourses.find(course=>course.id===journey.courseId),false)}>{isRecallFamily(journey.family)?'Torna all’apertura':'Torna alla variante'}</button></div>}
            {complete&&!journey.practice&&<div className="opening-recap"><h3>Rifletti sulla partita</h3><p>Quale cambio ha trasformato il centro? Quale pezzo hai migliorato? Dove cercheresti gioco adesso?</p><p>Confronta il tuo piano con quello avversario nelle note qui sotto.</p>
              {nextRoute?<button className="opening-primary" onClick={()=>returnToBranch(nextRoute.course,nextRoute.index)}>Continua con {nextRoute.course.title}</button>:curriculum.automatic&&<p className="opening-curriculum-complete" role="status">Hai affrontato tutte le {courses.length} linee guidate di questa apertura nella sessione.</p>}
              <details className="opening-other-routes"><summary>Scegli un’altra variante</summary>{courses.filter(course=>course.id!==journey.id).map(course=><button key={course.id} onClick={()=>returnToBranch(course,curriculumReturnIndex(courses,curriculum.completed.filter(id=>id!==course.id),course))}>{course.title}</button>)}</details>
            </div>}
          </section>}
          <OpeningBoard className="opening-board" data-fen={displayFen} positionKey={`${inspectionKey}:${displayStep}:${Boolean(revisit)}:${displayFen}`} data-opponent-arrows={arrowTargets.map(a=>a.from+'-'+a.to+':'+a.kind).join(',')}
            history={displayHistory} engine={engine} active={active} evaluate={!tacticBusy&&!pendingReply} moveFeedback={reviewing?null:moveFeedback}
            audioControl={<MoveSound event={audioEvent} active={active}/>}
            progress={interactive&&<div className="opening-progress"><progress aria-label="Avanzamento esercizio" max={Math.max(1,moves.length-(attempt?.startPly??0))} value={Math.max(0,step-(attempt?.startPly??0))}/><span>Linea completata al {Math.round(100*Math.max(0,step-(attempt?.startPly??0))/Math.max(1,moves.length-(attempt?.startPly??0)))}%</span></div>}
            options={{id:'opening-study-board',position:displayFen,boardOrientation:side==='b'?'black':'white',allowDragging:interactive&&!reviewing&&!pendingReply&&!preview&&!complete&&!revisit,showAnimations:!revisit,arrows:[...opponentArrows,...(preview&&tactic?.fen===displayFen?[tactic.arrow]:[])],onPieceDrop:drop,onSquareClick:click,squareStyles,animationDurationInMs:120,...boardSquares}}
            navigation={<><nav className="opening-board-controls" aria-label="Navigazione apertura">
              <button aria-label="Posizione iniziale apertura" disabled={!displayStep} onClick={()=>navigateOpening(0)}>⏮</button>
              <button aria-label="Mossa precedente apertura" disabled={!displayStep} onClick={()=>navigateOpening(displayStep-1)}>←</button>
              <span>{displayStep} / {historyEnd}</span>
              <button aria-label="Mossa successiva apertura" disabled={displayStep>=historyEnd} onClick={()=>navigateOpening(displayStep+1)}>→</button>
              <button aria-label={interactive?'Ultima posizione giocata':'Ultima posizione apertura'} disabled={displayStep>=historyEnd} onClick={()=>navigateOpening(historyEnd)}>⏭</button>
              {!interactive&&<button aria-label="Ruota scacchiera apertura" onClick={()=>setSide(s=>s==='w'?'b':'w')}>Ruota</button>}
            </nav><div className="opening-position-feedback" role="status">
              {reviewing?<><p>Stai rivedendo {displayStep?`la mossa ${Math.floor((displayStep-1)/2)+1}${displayStep%2?'.':'...'} ${moves[displayStep-1]}`:'la posizione iniziale'}. <button onClick={()=>setInspection(null)}>Torna all’esercizio</button></p>{historicalNote?.fenAfter===displayFen&&<p data-commentary-origin="editorial-original" data-commentary-ply={historicalNote.ply} data-commentary-fen={displayFen}>{DIAGNOSTICS&&'Nota editoriale originale · '}{historicalNote.after}</p>}</>
                :pendingReply?<p>L’avversario sta per rispondere…</p>:preview?<><p>{feedback}</p><button onClick={()=>{clearVisuals();setFrom(null)}}>Riprova la posizione</button>
                  {tacticBusy&&<p>Verifica della posizione dopo {preview.san}…</p>}{tactic?.fen===displayFen&&<p data-tactical-refutation={tactic.fen}>{tactic.summary} La risposta è indicata, non viene eseguita.</p>}</>:null}
            </div></>}/>
          {mode==='study'?<>
            <div className="opening-move-strip" aria-label="Mosse della variante">{moves.map((san,i)=><button key={i} aria-current={step===i+1?'step':undefined} onClick={()=>setStep(i+1)}>{i%2===0?`${Math.floor(i/2)+1}. `:''}{san}</button>)}</div>
            <div className="opening-study-actions"><button className="opening-primary" onClick={()=>startPractice()}>Allena questa {trap?'trappola':'variante'}</button>{!trap&&continuationCount>0&&<button onClick={()=>{setQuery('');setBranch(selected.moves);setFilter('all');setFamily('all');setPage(0)}}>Esplora le continuazioni ({continuationCount})</button>}</div>
          </>:<div className="opening-training" style={{visibility:reviewing?'hidden':undefined}} aria-hidden={reviewing}><>{!guided&&<div className="opening-color-choice"><span>Gioca con</span><button aria-pressed={side==='w'} onClick={()=>startPractice('w')}>Bianco</button><button aria-pressed={side==='b'} onClick={()=>startPractice('b')}>Nero</button></div>}
            {trap&&side!==trap.side&&<p className="opening-small">Stai ripassando il lato che subisce la trappola, per riconoscere il pericolo. Per giocare la combinazione scegli il {trap.side==='w'?'Bianco':'Nero'}.</p>}
            {!guided&&<p>{!canTrain?'Questa linea non contiene mosse per il colore scelto. Cambia colore o scegli una continuazione più lunga.':complete?'Ripasso completato':`Tocca a te · ${side==='w'?'Bianco':'Nero'} · ${Math.floor(step/2)+1}${side==='b'?'…':'.'}`}</p>}
            {complete&&srsReview&&<OpeningReviewResult review={srsReview} item={srs.items[srsReview.itemId]} onGrade={grade=>scheduleReview(activeCourse,attempt,grade)}/>}
            {guided&&arrowTargets.length>0&&<p className="opening-arrow-key" aria-label="Legenda frecce"><span>Rosso: attacco</span><span>Oro: controllo</span><span>Verde: difesa</span></p>}
            {guided?<details className="opening-notation"><summary>Scrivi la mossa</summary>{notationForm}</details>:notationForm}
            <div className="opening-training-tools"><button disabled={!!pendingReply||!!preview||complete||!!revisit||!canTrain||guided&&hintLevel===2} onClick={requestHint}>{guided?hintLevel===0?'Chiedi un indizio':hintLevel===1?'Mostra la soluzione':'Soluzione mostrata':'Mostra un indizio'}</button>{!guided&&<button onClick={()=>startPractice()}>Ricomincia</button>}</div>
            {hintVisible&&!complete&&!revisit&&<div className="opening-hint">{guided&&hintLevel===1?<p>{coach.hint}</p>:<p>Nella linea scelta: <strong>{line.parsed[step]?.san}</strong>. {guided&&`Da ${coach.from} a ${coach.to}. `}Il pezzo è evidenziato sulla scacchiera.</p>}</div>}
            {!guided&&<p className="opening-feedback" role="status">{feedback}</p>}{(!guided||complete)&&<p className="opening-practice-stats">
              {guided?journey.practice?'Esercizi':'Percorsi':'Ripassi'} completati: {result?.completed??0} · Autonomi: {result?.training?.autonomous??0} · Con aiuto: {result?.training?.assisted??0}
              {(result?.completed??0)>(result?.training?.autonomous??0)+(result?.training?.assisted??0)&&<> · Precedenti: {result.completed-(result.training?.autonomous??0)-(result.training?.assisted??0)}</>}
            </p>}
            {!guided&&<p className="opening-small">Puoi trascinare i pezzi, toccare partenza e arrivo oppure scrivere la mossa. Le risposte avversarie seguono la variante scelta.</p>}
          </></div>}
          <details className="opening-notes" open={!guided}><summary>{trap?'L’idea della trappola':'Capire la posizione e rivedere i piani'}</summary><p>{trap?.idea??guide.intro}</p>
            {guided&&journey.expansion&&<div className="opening-variant-note"><h3>La scelta che distingue questa variante</h3><p>{journey.contrast}</p><p className="opening-small">La posizione caratteristica è documentata nella fonte «{journey.expansion.sourceName}» ({journey.expansion.sourceEco}). Da lì studiamo una possibile continuazione fino al mediogioco: le mosse del seguito non sono tutte risposte obbligate.</p></div>}
            {guided&&journey.provenance?.kind==='documented-line'&&<div className="opening-variant-note"><h3>La scelta che distingue questa variante</h3><p>{journey.contrast}</p><p className="opening-small">La linea completa è documentata nella fonte «{journey.provenance.sourceName}» ({journey.provenance.sourceEco}). Studiamo una possibilità: le mosse non sono tutte obbligate.</p><p>{journey.endpointReason}</p></div>}
            {guided&&journey.provenance?.kind==='documented-prefix-with-authored-continuation'&&<div className="opening-variant-note"><h3>La scelta che distingue questa variante</h3><p>{journey.contrast}</p><p className="opening-small">Fonte: «{journey.provenance.sourceName}» ({journey.provenance.sourceEco}). {journey.sourceDisclosure}</p><p>{journey.endpointReason}</p></div>}
            {trap?<><h3>Come evitarla</h3><p>{trap.defense}</p><p className="opening-small">{trap.outcome==='mate'?'La sequenza termina in matto.':'La sequenza termina con un guadagno materiale.'} Puoi ripassarla con entrambi i colori.</p></>:<>
              {!guided&&variantNote&&<div className="opening-variant-note"><h3>Focus sulla variante</h3><p>{variantNote}</p></div>}
              <p className="opening-small">{guided?`Piani del percorso · ${journey.title}`:`Piani generali della famiglia · ${guide.title}`}</p><div className="opening-plan-grid"><div><h3>Il piano del Bianco</h3>{guided?<p>{journey.whitePlan}</p>:<ul>{guide.white.map(p=><li key={p}>{p}</li>)}</ul>}</div><div><h3>Il piano del Nero</h3>{guided?<p>{journey.blackPlan}</p>:<ul>{guide.black.map(p=><li key={p}>{p}</li>)}</ul>}</div></div>
              <h3>Da tenere d’occhio</h3><p>{guide.warning}</p><p className="opening-small">Ogni ordine di mosse può richiedere adattamenti: i piani della famiglia non sostituiscono il calcolo nella posizione concreta.</p>
            </>}
          </details>
        </>}
      </section>
    </div>
    {!guided&&<footer className="opening-source">Catalogo ECO: <a href="https://github.com/JeffML/eco.json" target="_blank" rel="noreferrer">eco.json</a> · Licenza MIT. Nomi originali ricercabili; spiegazioni didattiche in italiano. Preferiti e progressi sono salvati in questo browser.<details><summary>Licenza del catalogo</summary><pre>{catalogLicense}</pre></details></footer>}
  </main>
}
