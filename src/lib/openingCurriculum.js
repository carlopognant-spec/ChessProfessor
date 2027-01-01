// A trie keeps nested alternatives together. An alias is not another route,
// and a shared prefix is replayed only when the learner explicitly restarts.
export const commonPrefix=(a,b)=>{
  let index=0
  while(index<Math.min(a.length,b.length)&&a[index]===b[index])index++
  return index
}
export const prefixKey=moves=>moves.join(' ')

export function curriculumTree(courses){
  const root={prefix:[],children:new Map(),courses:[],ends:[]}
  for(const course of courses){
    let node=root;node.courses.push(course)
    for(const san of course.moves){
      if(!node.children.has(san))node.children.set(san,{prefix:[...node.prefix,san],children:new Map(),courses:[],ends:[]})
      node=node.children.get(san);node.courses.push(course)
    }
    node.ends.push(course)
  }
  return root
}

export function orderedBranches(node,statistics={},main){
  const counts=statistics[prefixKey(node.prefix)]?.counts
  return [...node.children.entries()].sort(([a],[b])=>{
    const preferred=main&&commonPrefix(node.prefix,main.moves)===node.prefix.length?main.moves[node.prefix.length]:null
    if(a===preferred)return -1
    if(b===preferred)return 1
    // No frequency claim when data are absent. Stable authored order is fallback.
    return counts?(counts[b]??0)-(counts[a]??0):0
  }).map(([san,child])=>({san,node:child,course:child.courses[0],count:counts?.[san]??null}))
}

export function curriculumOrder(courses,statistics={}){
  const result=[],main=courses[0]
  function visit(node){
    result.push(...node.ends)
    for(const branch of orderedBranches(node,statistics,main))visit(branch.node)
  }
  visit(curriculumTree(courses))
  return result
}

export function curriculumFork(courses,moves,index){
  let node=curriculumTree(courses)
  for(const san of moves.slice(0,index)){
    node=node.children.get(san)
    if(!node)return null
  }
  return node.children.size>1?node:null
}

export function nextCurriculumRoute(courses,completed,statistics={}){
  const course=curriculumOrder(courses,statistics).find(course=>!completed.includes(course.id))
  if(!course)return null
  return {course,index:curriculumReturnIndex(courses,completed,course)}
}

export const curriculumReturnIndex=(courses,completed,course)=>courses.filter(previous=>completed.includes(previous.id))
  .reduce((best,previous)=>Math.max(best,commonPrefix(previous.moves,course.moves)),0)

// A studied longer route may contain every move of the destination. Offer an
// explicit replay instead of opening a checkpoint with no learner move left.
export function curriculumCheckpoint(courses,course,index){
  if(index>=course.moves.length)return {index:0,reason:'contained-route'}
  return {index,reason:curriculumFork(courses,course.moves,index)?'fork':'continuation'}
}

const cache=new Map()
const pending=new Map(),failures=new Map(),attempts=new Map()
let blockedUntil=0
let blockedReason='rate-limit'
export const OPENING_FREQUENCY_SAMPLE='Lichess · rapid e classical · Elo sotto 1600'

// Statistics rank existing teaching branches; they never define book moves or
// label a legal move as a mistake. Limit queries to forks the learner reaches.
export async function openingFrequencies(fen,{token=import.meta.env?.VITE_LICHESS_TOKEN,signal,retry=false}={}){
  if(signal?.aborted)return {status:'aborted'}
  if(cache.has(fen))return cache.get(fen)
  const wait=request=>{
    if(!signal)return request
    return new Promise(resolve=>{
      const abort=()=>{signal.removeEventListener('abort',abort);resolve({status:'aborted'})}
      signal.addEventListener('abort',abort,{once:true})
      request.then(result=>{signal.removeEventListener('abort',abort);resolve(result)})
      if(signal.aborted)abort()
    })
  }
  if(pending.has(fen))return wait(pending.get(fen))
  if(Date.now()<blockedUntil)return {status:'unavailable',reason:blockedReason,retryAt:blockedUntil}
  const failure=failures.get(fen)
  if(failure&&(!retry||Date.now()<failure.retryAt))return failure
  if((attempts.get(fen)??0)>=3)return {status:'unavailable',reason:'retry-limit',retryAt:null}
  attempts.set(fen,(attempts.get(fen)??0)+1)
  const request=(async()=>{
    const controller=new AbortController(),timer=setTimeout(()=>controller.abort(),6000)
    let reason='network',retryAt=Date.now()+1000
    try{
      const query=new URLSearchParams({variant:'standard',fen,speeds:'rapid,classical',ratings:'0,1000,1200,1400',moves:'40',topGames:'0',recentGames:'0'})
      const response=await fetch(`https://explorer.lichess.org/lichess?${query}`,{signal:controller.signal,
        headers:token?{Authorization:`Bearer ${token}`}:{}})
      if(!response.ok){
        reason=response.status===429?'rate-limit':`http-${response.status}`
        const value=response.headers?.get('Retry-After')
        const seconds=value&&/^\d+(?:\.\d+)?$/.test(value)?Number(value):null
        const until=seconds!==null?Date.now()+seconds*1000:Date.parse(value)
        const minimum=[401,403,429].includes(response.status)?60000:1000
        retryAt=Date.now()+Math.max(minimum,Number.isFinite(until)?until-Date.now():0)
        if([401,403,429].includes(response.status)){blockedUntil=retryAt;blockedReason=reason}
      }
      if(!response.ok)throw Error(`HTTP ${response.status}`)
      reason='invalid-data'
      const data=await response.json()
      if(!Array.isArray(data.moves)||![data.white,data.draws,data.black].every(n=>Number.isSafeInteger(n)&&n>=0))throw Error('Invalid move statistics')
      const counts={}
      for(const move of data.moves){
        const values=[move.white,move.draws,move.black]
        if(typeof move.san!=='string'||!values.every(n=>Number.isSafeInteger(n)&&n>=0))continue
        counts[move.san]=values.reduce((a,b)=>a+b,0)
      }
      const total=data.white+data.draws+data.black
      if(!Number.isSafeInteger(total))throw Error('Invalid statistics total')
      const result=total>0?{status:'ready',counts,total,sample:OPENING_FREQUENCY_SAMPLE}:{status:'empty'}
      if(cache.size>=100)cache.delete(cache.keys().next().value)
      cache.set(fen,result);failures.delete(fen)
      return result
    }catch{
      const result={status:'unavailable',reason:controller.signal.aborted?'timeout':reason,retryAt:Math.max(retryAt,Date.now()+1000)}
      failures.set(fen,result)
      return result
    }
    finally{clearTimeout(timer)}
  })()
  pending.set(fen,request)
  void request.then(()=>pending.delete(fen))
  return wait(request)
}
