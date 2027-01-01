// Runs the app's optional checks on the five reserved games with frozen rules.
// Measurement only: reference labels never choose a search or change a classification.
// Usage: node scripts/measure-holdout-optional-checks.mjs <holdout-validation-v1 folder> <output folder> <game id>
import { readFile, writeFile, mkdir, readdir } from 'node:fs/promises'
import { fileURLToPath } from 'node:url'
import assert from 'node:assert/strict'
import { Chess } from 'chess.js'
import { capturedNodeSearch } from './qa/captured-node-search.js'
import { NativeEngine } from './qa/native-engine.js'
import { analysisMetadataKey, createAnalysisMetadata } from '../src/lib/analysisMetadata.js'
import { reclassifyAnalysisMoves } from '../src/lib/reviewMoves.js'
import { buildRefinementPlan, refineGameEntries, selectRefinementView } from '../src/lib/analysisRefinement.js'

const [source, output, id] = process.argv.slice(2)
const maxRequests = 40 // safety stop for each button, far above what one game needs
const json = async file => JSON.parse(await readFile(file, 'utf8'))
const key = (fen, nodes, multiPv, searchMoves) => JSON.stringify([fen,
  analysisMetadataKey(createAnalysisMetadata({ nodes, multiPv })), searchMoves ?? null])
await mkdir(`${output}/${id}`, { recursive: true })

const packets = new Map()
for (const folder of [source, `${output}/${id}`]) {
  for (const name of (await readdir(folder)).filter(n => /^search-\d+\.json$/.test(n))) {
    const p = await json(`${folder}/${name}`)
    packets.set(key(p.fen, p.nodes, p.multiPv, p.searchMoves), p.engine)
  }
}
const stats = { reused: 0, searches: 0, nodes: 0, seconds: 0 }
let fresh = (await readdir(`${output}/${id}`)).filter(n => /^search-\d+\.json$/.test(n)).length
const engine = new NativeEngine(process.execPath, 120000, [fileURLToPath(new URL('./qa/wasm-engine.cjs', import.meta.url)),
  fileURLToPath(new URL('../node_modules/stockfish/bin/stockfish-19-single.js', import.meta.url))])
await engine.init()
assert.equal(engine.version, 'Stockfish 19 WASM')

async function capture(fen, nodes, multiPv, searchMoves) {
  const transport = searchMoves ? { version: engine.version, request: (commands, handler) => engine.request(
    commands.map(c => c.startsWith('go nodes ') ? `${c} searchmoves ${searchMoves.join(' ')}` : c), handler) } : engine
  const packet = await capturedNodeSearch(transport, fen, nodes, multiPv)
  if (searchMoves) Object.assign(packet, { searchMoves, engine: { ...packet.engine,
    analysisMetadata: { ...packet.engine.analysisMetadata, searchMoves } } })
  return packet
}
async function search(fen, nodes, multiPv, { searchMoves } = {}) {
  const k = key(fen, nodes, multiPv, searchMoves)
  if (packets.has(k)) { stats.reused++; return structuredClone(packets.get(k)) }
  assert.ok(new Chess(fen).moves().length, 'Terminal position reached the engine')
  const began = performance.now(), packet = await capture(fen, nodes, multiPv, searchMoves)
  stats.searches++; stats.nodes += packet.actualNodes; stats.seconds += (performance.now() - began) / 1000
  await writeFile(`${output}/${id}/search-${String(fresh++).padStart(4, '0')}.json`, JSON.stringify(packet) + '\n', { flag: 'wx' })
  packets.set(k, packet.engine)
  return packet.engine
}

try {
  // The installed engine must still reproduce October before old and new evidence are mixed.
  const names = (await readdir(source)).filter(n => /^search-\d+\.json$/.test(n))
  const sample = await json(`${source}/${names[Number(id.slice(-4)) % names.length]}`)
  const again = await capture(sample.fen, sample.nodes, sample.multiPv, sample.searchMoves)
  assert.equal(again.bestmove, sample.bestmove); assert.equal(again.actualNodes, sample.actualNodes)

  const original = (await json(`${source}/game-${id}-normal.json`)).entries
  let entries = reclassifyAnalysisMoves(original)
  const before = JSON.stringify(entries.map(e => [e.engine, e.playedEngine]))
  const stages = [{ stage: 'initial', labels: entries.map(e => e.classification) }]
  async function run(stage, options) {
    const requests = []
    while (true) {
      const plan = buildRefinementPlan(entries, options)
      if (!plan.selectedPlies.length) break
      assert.ok(requests.length < maxRequests, `${stage}: too many requests`)
      const result = await refineGameEntries({ entries, plan, analyzePosition: search })
      requests.push({ plies: plan.selectedPlies, searches: result.searches })
      entries = result.entries
      console.log(JSON.stringify({ id, stage, request: requests.length, plies: plan.selectedPlies.length, searches: result.searches }))
    }
    stages.push({ stage, requests, labels: selectRefinementView(entries, true).map(e => e.classification) })
    return requests.length
  }
  await run('ordinary', {})
  for (let pass = 1; pass <= 5; pass++) {
    const n = await run(`grande-${pass}`, { grandeOnly: true }) + await run(`sacrifice-${pass}`, { sacrificeOnly: true })
      + await run(`critical-${pass}`, { criticalOnly: true })
    if (!n) break
  }
  assert.equal(JSON.stringify(entries.map(e => [e.engine, e.playedEngine])), before, 'Initial evidence changed')
  const view = selectRefinementView(entries, true)
  await writeFile(`${output}/${id}/result.json`, JSON.stringify({ id, stats, stages, moves: view.map(e => ({
    ply: e.ply, san: e.playedMove, classification: e.classification, special: e.specialAssessment,
    candidate: e.candidateAssessment })) }, null, 1) + '\n')
  console.log(JSON.stringify({ id, done: true, stats }))
} finally { engine.close() }
