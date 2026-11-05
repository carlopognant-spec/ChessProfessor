import {afterEach,beforeEach,describe,expect,it,vi} from 'vitest'

const payload={white:3,draws:1,black:2,moves:[{san:'e4',white:3,draws:1,black:2}]}
const response=(status=200,data=payload,after=null)=>({ok:status===200,status,
  headers:{get:()=>after},json:async()=>data})
let frequencies,fetch
beforeEach(async()=>{
  vi.resetModules();vi.useFakeTimers();vi.setSystemTime(new Date('2026-11-04T12:00:00Z'))
  fetch=vi.fn();vi.stubGlobal('fetch',fetch)
  frequencies=(await import('../src/lib/openingCurriculum.js')).openingFrequencies
})
afterEach(()=>{vi.useRealTimers();vi.unstubAllGlobals()})

describe('opening frequency requests and explicit retry',()=>{
  it.each([payload,{white:0,draws:0,black:0,moves:[]}])('caches only successful ready or empty responses',async data=>{
    fetch.mockResolvedValue(response(200,data))
    const first=await frequencies('fen',{token:'provided'})
    expect(first.status).toBe(data.white?'ready':'empty')
    expect(await frequencies('fen',{retry:true})).toBe(first)
    expect(fetch).toHaveBeenCalledTimes(1)
    expect(fetch.mock.calls[0][1].headers).toEqual({Authorization:'Bearer provided'})
  })
  it('deduplicates simultaneous calls and keeps another caller alive when one aborts',async()=>{
    let resolve
    fetch.mockImplementation(()=>new Promise(done=>{resolve=done}))
    const controller=new AbortController()
    const first=frequencies('fen',{signal:controller.signal}),second=frequencies('fen')
    expect(fetch).toHaveBeenCalledTimes(1)
    controller.abort()
    expect(await first).toEqual({status:'aborted'})
    expect(fetch.mock.calls[0][1].signal.aborted).toBe(false)
    resolve(response())
    expect((await second).status).toBe('ready')
    expect((await frequencies('fen')).status).toBe('ready')
    expect(fetch).toHaveBeenCalledTimes(1)
  })
  it('does not fetch or consume a request for an already aborted caller',async()=>{
    const controller=new AbortController();controller.abort()
    expect(await frequencies('fen',{signal:controller.signal})).toEqual({status:'aborted'})
    expect(fetch).not.toHaveBeenCalled()
    fetch.mockResolvedValue(response())
    expect((await frequencies('fen')).status).toBe('ready')
  })
  it('requires both explicit retry and elapsed network cooldown; never retries automatically',async()=>{
    fetch.mockRejectedValueOnce(Error('offline')).mockResolvedValue(response())
    const failed=await frequencies('fen')
    expect(failed).toEqual({status:'unavailable',reason:'network',retryAt:Date.now()+1000})
    expect(await frequencies('fen',{retry:true})).toEqual(failed)
    await vi.advanceTimersByTimeAsync(1000)
    expect(await frequencies('fen')).toEqual(failed)
    expect(fetch).toHaveBeenCalledTimes(1)
    const results=await Promise.all([frequencies('fen',{retry:true}),frequencies('fen',{retry:true})])
    expect(results.map(r=>r.status)).toEqual(['ready','ready'])
    expect(fetch).toHaveBeenCalledTimes(2)
  })
  it('limits each position to three actual failed requests in the session',async()=>{
    fetch.mockRejectedValue(Error('offline'))
    for(let i=0;i<3;i++){
      expect((await frequencies('fen',{retry:true})).reason).toBe('network')
      await vi.advanceTimersByTimeAsync(1000)
    }
    expect(await frequencies('fen',{retry:true})).toEqual({status:'unavailable',reason:'retry-limit',retryAt:null})
    expect(fetch).toHaveBeenCalledTimes(3)
    await frequencies('another-fen')
    expect(fetch).toHaveBeenCalledTimes(4)
  })
  it.each([401,403,429])('blocks the endpoint for at least sixty seconds on HTTP %s',async status=>{
    fetch.mockResolvedValueOnce(response(status,null,'1')).mockResolvedValue(response())
    const first=await frequencies('fen')
    expect(first).toEqual({status:'unavailable',reason:status===429?'rate-limit':`http-${status}`,retryAt:Date.now()+60000})
    expect(await frequencies('another-fen',{retry:true})).toEqual(first)
    await vi.advanceTimersByTimeAsync(59999)
    expect(await frequencies('fen',{retry:true})).toEqual(first)
    expect(fetch).toHaveBeenCalledTimes(1)
    await vi.advanceTimersByTimeAsync(1)
    expect((await frequencies('fen',{retry:true})).status).toBe('ready')
    expect(fetch).toHaveBeenCalledTimes(2)
  })
  it.each(['120','Wed, 04 Nov 2026 12:02:00 GMT'])('respects numeric or date Retry-After: %s',async header=>{
    fetch.mockResolvedValue(response(429,null,header))
    expect((await frequencies('fen')).retryAt).toBe(Date.now()+120000)
  })
  it('honors a two-hour Retry-After without sending an early retry',async()=>{
    fetch.mockResolvedValueOnce(response(429,null,'7200')).mockResolvedValue(response())
    const first=await frequencies('fen')
    expect(first.retryAt).toBe(Date.now()+7200000)
    await vi.advanceTimersByTimeAsync(7199999)
    expect(await frequencies('fen',{retry:true})).toEqual(first)
    expect(await frequencies('another-fen',{retry:true})).toEqual(first)
    expect(fetch).toHaveBeenCalledTimes(1)
    await vi.advanceTimersByTimeAsync(1)
    expect((await frequencies('fen',{retry:true})).status).toBe('ready')
    expect(fetch).toHaveBeenCalledTimes(2)
  })
  it('distinguishes server errors and permits an explicit retry after their cooldown',async()=>{
    fetch.mockResolvedValueOnce(response(503,null,'2')).mockResolvedValue(response())
    const first=await frequencies('fen')
    expect(first).toEqual({status:'unavailable',reason:'http-503',retryAt:Date.now()+2000})
    await vi.advanceTimersByTimeAsync(2000)
    expect((await frequencies('fen',{retry:true})).status).toBe('ready')
  })
  it.each([{moves:[]},{white:-1,draws:0,black:0,moves:[]},{white:0,draws:0,black:0}])('does not cache malformed responses',async data=>{
    fetch.mockResolvedValueOnce(response(200,data)).mockResolvedValue(response())
    expect((await frequencies('fen')).reason).toBe('invalid-data')
    await vi.advanceTimersByTimeAsync(1000)
    expect((await frequencies('fen',{retry:true})).status).toBe('ready')
  })
  it('distinguishes its bounded request timeout from caller cancellation',async()=>{
    fetch.mockImplementationOnce((_url,{signal})=>new Promise((_resolve,reject)=>{
      signal.addEventListener('abort',()=>reject(new DOMException('aborted','AbortError')),{once:true})
    })).mockResolvedValue(response())
    const request=frequencies('fen')
    await vi.advanceTimersByTimeAsync(6000)
    expect(await request).toEqual({status:'unavailable',reason:'timeout',retryAt:Date.now()+1000})
    await vi.advanceTimersByTimeAsync(1000)
    expect((await frequencies('fen',{retry:true})).status).toBe('ready')
  })
})
