import { Chess } from 'chess.js'

export const nodeId = path => path.join('.')

export function emptyPgnDocument(fen = new Chess().fen()) {
  const game = new Chess(fen)
  return { schemaVersion: 1, headers: game.getHeaders(), result: '*', baseFen: fen,
    root: { variations: [], fenBefore: fen, fenAfter: fen }, moves: [], fens: [fen], sourcePgn: game.pgn() }
}

// Derived navigation cache only: the document's AST remains the source of moves.
// Built on import/edit, never while stepping through cached positions.
export function indexPgnTree(document) {
  const nodes = new Map(), lines = new Map(), byHistory = new Map()
  const firstNumber = Number(document.baseFen.split(' ')[5])
  const startsBlack = document.baseFen.split(' ')[1] === 'b' ? 1 : 0
  function lineFrom(root, path, prefix, id, depth) {
    const line = { id, depth, startPly: prefix.moves.length, nodes: [], branches: [],
      moves: [...prefix.moves], fens: [...prefix.fens], ids: [...prefix.ids], comment: root.comment }
    lines.set(id, line)
    let parent = root, parentPath = path
    while (parent.variations.length) {
      for (let i = 1; i < parent.variations.length; i++) {
        const branchPath = [...parentPath, i]
        const branch = lineFrom(parent.variations[i], branchPath, line, `branch:${nodeId(branchPath)}`, depth + 1)
        line.branches.push(branch)
      }
      const node = parent.variations[0], nextPath = [...parentPath, 0]
      if (!node.move) throw new Error('Nodo PGN senza mossa nella continuazione principale.')
      const ply = line.moves.length + 1
      const entry = { id: nodeId(nextPath), path: nextPath, san: node.san, node, ply, line,
        moveNumber: firstNumber + Math.floor((ply - 1 + startsBlack) / 2),
        side: (ply - 1 + startsBlack) % 2 === 0 ? 'w' : 'b' }
      line.nodes.push(entry); line.moves.push(node.san); line.fens.push(node.fenAfter); line.ids.push(entry.id)
      nodes.set(entry.id, entry)
      byHistory.set(JSON.stringify(line.moves), entry)
      parent = node; parentPath = nextPath
    }
    return line
  }
  const mainline = lineFrom(document.root, [], { moves: [], fens: [document.baseFen], ids: [] }, 'main', 0)
  return { nodes, lines, mainline, byHistory }
}

export function nextTreeNode(index, currentId, san) {
  const parentPath = currentId ? index.nodes.get(currentId)?.path : []
  if (!parentPath) return null
  const continuation = index.nodes.get(nodeId([...parentPath, 0]))
  if (continuation?.san === san) return continuation
  // Only called when playing a move, not by keyboard navigation.
  for (const entry of index.nodes.values()) {
    if (entry.san !== san) continue
    const parent = entry.path.slice(0, -1)
    if (nodeId(parent) === nodeId(parentPath)
      || parent.at(-1) > 0 && nodeId(parent.slice(0, -1)) === nodeId(parentPath)) return entry
  }
  return null
}
