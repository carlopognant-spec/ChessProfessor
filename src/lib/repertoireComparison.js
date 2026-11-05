import { Chess } from 'chess.js'
import { curriculumTree } from './openingCurriculum.js'

const standardFen = new Chess().fen()
const positionKey = fen => fen.split(' ').slice(0, 4).join(' ')

// chess.js FEN includes an en-passant square only when a legal capture exists.
function prefixState(game, previous, move) {
  const position = positionKey(game.fen())
  const positions = new Set(previous?.positions)
  const repeated = !!previous?.repeated || positions.has(position)
  positions.add(position)
  const moves = move ? [...previous.moves, `${move.color}:${move.from}${move.to}${move.promotion ?? ''}`].sort() : []
  return { position, positions, repeated, moves, key: `${position}|${moves.join(',')}` }
}

export function compareGameToRepertoire(document, courses, side) {
  if (!['w', 'b'].includes(side)) throw Error('Colore del repertorio non valido.')
  const rows = (document?.moves ?? []).map((san, index) => ({
    ply: index + 1, san, side: document.fens[index].split(' ')[1], status: 'uncompared',
    fenBefore: document.fens[index], fenAfter: document.fens[index + 1], alternatives: [],
  }))
  const result = { status: 'empty', matchedPlies: 0, rows, firstDivergence: null, transpositions: [] }
  const variant = Object.entries(document?.headers ?? {}).find(([name]) => name.toLowerCase() === 'variant')?.[1]
  if (document && (document.baseFen !== standardFen || variant && !['standard', 'chess'].includes(variant.trim().toLowerCase()))) {
    return { ...result, status: 'unsupported-start' }
  }
  const routes = courses.filter(course => course.moves.length)
  if (!rows.length || !routes.length) return result
  const tree = curriculumTree(routes), byPly = []
  const game = new Chess(), initial = prefixState(game)
  let longest = 0
  function prepare(node, state, ply) {
    node.comparison = state
    longest = Math.max(longest, ply)
    if (!state.repeated) {
      byPly[ply] ??= new Map()
      const nodes = byPly[ply].get(state.key) ?? []
      nodes.push(node)
      byPly[ply].set(state.key, nodes)
    }
    for (const [san, child] of node.children) {
      const move = game.move(san)
      prepare(child, prefixState(game, state, move), ply + 1)
      game.undo()
    }
  }
  prepare(tree, initial, 0)
  const actual = [initial]
  for (const row of rows.slice(0, longest)) {
    const move = game.move(row.san)
    actual.push(prefixState(game, actual.at(-1), move))
  }
  const compatible = ply => actual[ply] && !actual[ply].repeated
    ? byPly[ply]?.get(actual[ply].key) ?? [] : []
  const alternatives = (nodes, ply) => nodes.flatMap(node => [...node.children].flatMap(([san, child]) =>
    child.courses.map(course => ({ courseId: course.id, preparedPly: ply, san }))))
  let active = [tree], index = 0
  while (index < rows.length) {
    const row = rows[index]
    row.alternatives = alternatives(active, index)
    const next = active.flatMap(node => node.children.has(row.san) ? [node.children.get(row.san)] : [])
    if (next.length) {
      row.status = 'prepared'
      active = next
      result.matchedPlies++
      index++
      continue
    }
    // Search every authored route, including branches dropped by earlier exact moves.
    let rejoin = index + 1, joined = []
    for (; rejoin <= Math.min(rows.length, longest); rejoin++) {
      joined = compatible(rejoin)
      if (joined.length) break
    }
    if (joined.length) {
      for (let offset = index; offset < rejoin; offset++) {
        rows[offset].status = 'transposition'
        if (offset > index) rows[offset].alternatives = alternatives(compatible(offset), offset)
      }
      result.transpositions.push({ fromPly: index + 1, toPly: rejoin,
        courseIds: [...new Set(joined.flatMap(node => node.courses.map(course => course.id)))] })
      result.matchedPlies += rejoin - index
      active = joined
      index = rejoin
      continue
    }
    row.status = !row.alternatives.length ? 'coverage-ended' : row.side === side ? 'user-deviation' : 'opponent-uncovered'
    result.firstDivergence = row
    result.status = row.status === 'coverage-ended' || !result.matchedPlies ? 'no-coverage' : 'deviation'
    return result
  }
  result.status = 'covered'
  return result
}
