import { Chess } from 'chess.js'
// chess.js 1.4 includes this Peggy parser; loadPgn() only traverses its first child.
import { parse } from 'chess.js/src/pgn.js'

// Only normalize whitespace outside annotation/header payloads, for archive identity.
// This is not a move parser: the installed PGN grammar handles the entire document.
function identityText(source) {
  let result = '', mode = '', pendingSpace = false
  for (const character of source) {
    if (mode) {
      result += character
      if (mode === '"' && character === '"' || mode === '{' && character === '}'
        || mode === ';' && (character === '\n' || character === '\r')) mode = ''
    } else if (/\s/.test(character)) pendingSpace = true
    else {
      if (pendingSpace && result) result += ' '
      pendingSpace = false
      result += character
      if (character === '"' || character === '{' || character === ';') mode = character
    }
  }
  return result
}

export function parsePgnDocument(pgn, { allowEmpty = false } = {}) {
  if (typeof pgn !== 'string' || !pgn.trim()) throw new Error('Il PGN è vuoto.')
  const sourcePgn = pgn
  let parsed
  try { parsed = parse(sourcePgn.trimStart()) }
  catch (error) {
    throw new Error(`PGN non valido o elemento PGN non supportato (${error.location?.start?.line ?? '?'}:${error.location?.start?.column ?? '?'}): ${error.message}`)
  }
  const { headers, root } = parsed
  if (Object.hasOwn(headers, 'Result') && !['1-0', '0-1', '1/2-1/2', '*'].includes(headers.Result)) {
    throw new Error('Risultato PGN non valido nelle intestazioni.')
  }
  if (headers.Result && parsed.result && headers.Result !== parsed.result) {
    throw new Error('Il risultato nelle intestazioni non coincide con il risultato del PGN.')
  }
  const fenHeader = Object.keys(headers).find(key => key.toLowerCase() === 'fen')
  if (headers.SetUp === '1' && !fenHeader) throw new Error('Il PGN SetUp richiede una posizione FEN.')
  const game = fenHeader ? new Chess(headers[fenHeader]) : new Chess()
  const baseFen = game.fen()
  function validate(node) {
    node.fenBefore = game.fen()
    if (node.move) {
      try { node.san = game.move(node.move).san }
      catch { throw new Error(`Mossa PGN non valida nella posizione ${node.fenBefore}: ${node.move}`) }
    } else if (node !== root && !node.variations.length) {
      throw new Error('Variante PGN vuota: importazione annullata.')
    }
    node.fenAfter = game.fen()
    for (const child of node.variations) validate(child)
    if (node.move) game.undo()
  }
  validate(root)
  const moves = [], fens = [baseFen]
  for (let node = root.variations[0]; node; node = node.variations[0]) {
    if (node.move) { moves.push(node.san); fens.push(node.fenAfter) }
  }
  if (!moves.length && !allowEmpty) throw new Error('La partita non contiene mosse.')
  return { schemaVersion: 1, headers, result: parsed.result ?? headers.Result ?? '*', root, baseFen, moves, fens,
    // Keep the source as well as the tree: the library may fold comments after the
    // result into the last node. Export must never reconstruct away original data.
    sourcePgn }
}

export function pgnArchiveIdentity(document) {
  const identity = identityText(document.sourcePgn)
  const game = new Chess()
  game.loadPgn(document.sourcePgn.trimStart())
  const legacyPgn = game.pgn()
  // Preserve IDs of existing canonical archive records when they contain all data.
  return identity === identityText(legacyPgn) ? legacyPgn : identity
}

// Locate insertions in the original text using the validated AST, without parsing moves again.
function sourceOffsets(document) {
  const source = document.sourcePgn, tokens = []
  for (let start = 0; start < source.length;) {
    if (/\s/.test(source[start])) { start++; continue }
    let end = start + 1, kind = 'word'
    if (source[start] === '{') {
      kind = 'annotation'; end = source.indexOf('}', end) + 1
    } else if (source[start] === ';') {
      kind = 'annotation'
      while (end < source.length && !/[\r\n]/.test(source[end])) end++
    } else if (source[start] === '[') {
      kind = 'header'
      let quoted = false
      while (end < source.length) {
        if (source[end] === '"') quoted = !quoted
        if (!quoted && source[end] === ']') { end++; break }
        end++
      }
    } else if (source[start] === '(' || source[start] === ')') kind = source[start]
    else while (end < source.length && !/[\s{}();\[\]]/.test(source[end])) end++
    if (end <= start) throw new Error('Sorgente PGN non allineato al documento.')
    tokens.push({ start, end, kind, text: source.slice(start, end) }); start = end
  }
  let cursor = 0, lastEnd = 0
  const offsets = new Map()
  const take = () => { const token = tokens[cursor++]; lastEnd = token.end; return token }
  const annotation = token => token?.kind === 'annotation' || token?.kind === 'word' && /^(?:[!?]+|\$\d+)+$/.test(token.text)
  const leading = () => {
    while (tokens[cursor] && (annotation(tokens[cursor]) || tokens[cursor].kind === 'header'
      || /^(?:\d+)?\.(?:\.\.)?$/.test(tokens[cursor].text))) take()
  }
  function line(parent) {
    const main = parent.variations[0]
    if (!main) { leading(); offsets.set(parent, lastEnd); return }
    leading()
    let token = tokens[cursor], text = token?.text.replace(/^(?:\d+)?\.(?:\.\.)?/, '')
    const marker = /(?:1\/2-1\/2|1-0|0-1|\*)$/.exec(text ?? '')
    if (token?.kind === 'word' && text.startsWith(main.move) && marker
      && /^(?:[!?]+|\$\d+)*$/.test(text.slice(main.move.length, marker.index))) {
      const boundary = token.end - marker[0].length
      tokens.splice(cursor, 1, { ...token, end: boundary, text: source.slice(token.start, boundary) },
        { start: boundary, end: token.end, kind: 'word', text: marker[0] })
      token = tokens[cursor]; text = token.text.replace(/^(?:\d+)?\.(?:\.\.)?/, '')
    }
    if (token?.kind !== 'word' || !text.startsWith(main.move)
      || !/^(?:[!?]+|\$\d+)*$/.test(text.slice(main.move.length))) {
      throw new Error('Sorgente PGN non allineato alla linea selezionata.')
    }
    take()
    while (annotation(tokens[cursor])) take()
    for (const alternative of parent.variations.slice(1)) {
      if (tokens[cursor]?.kind !== '(') throw new Error('Variante PGN non allineata al sorgente.')
      take(); line(alternative)
      if (tokens[cursor]?.kind !== ')') throw new Error('Chiusura della variante PGN non disponibile.')
      take()
      while (annotation(tokens[cursor])) take()
    }
    offsets.set(parent, lastEnd)
    line(main)
  }
  line(document.root)
  return offsets
}

function nodeAt(root, path) {
  let node = root
  for (const index of path) {
    if (!Number.isInteger(index) || index < 0 || !node.variations[index]) throw new Error('Nodo PGN non disponibile.')
    node = node.variations[index]
  }
  return node
}

const firstMove = node => node.move ? node : node.variations[0]
function matchingLength(node, sans, index) {
  if (index === sans.length) return 0
  return Math.max(0, ...node.variations.map(firstMove).filter(child => child?.san === sans[index])
    .map(child => 1 + matchingLength(child, sans, index + 1)))
}
function preferredVariation(variations, san, sans, index) {
  let selected = -1, longest = -1
  variations.forEach((child, i) => {
    const move = firstMove(child)
    if (move?.san !== san) return
    const length = matchingLength(move, sans, index)
    if (length > longest) { selected = i; longest = length }
  })
  return selected
}
function moveText(fen, sans) {
  const game = new Chess(fen), words = []
  for (const san of sans) {
    const prefix = `${game.moveNumber()}${game.turn() === 'w' ? '.' : '...'}`
    words.push(`${prefix} ${game.move(san).san}`)
  }
  return words.join(' ')
}

export function addPgnLine(document, anchorPath, sans, { preserveMainline = true } = {}) {
  if (!Array.isArray(anchorPath) || !Array.isArray(sans) || sans.some(san => typeof san !== 'string' || !san.trim())) {
    throw new Error('Nodo o mosse PGN non validi.')
  }
  const current = parsePgnDocument(document.sourcePgn, { allowEmpty: document.moves.length === 0 })
  let path = [...anchorPath], anchor = nodeAt(current.root, path)
  const game = new Chess(anchor.fenAfter)
  const canonical = sans.map(san => game.move(san).san)
  if (!canonical.length) return current
  const offsets = sourceOffsets(current)
  const insert = (node, additions, variation) => {
    const offset = offsets.get(node)
    if (!Number.isInteger(offset)) throw new Error('Punto di inserimento PGN non disponibile.')
    const moves = moveText(node.fenAfter, additions)
    const fragment = variation ? `(${moves})` : moves
    return parsePgnDocument(`${current.sourcePgn.slice(0, offset)}\n${fragment}\n${current.sourcePgn.slice(offset)}`)
  }
  for (let index = 0; index < canonical.length;) {
    const childIndex = preferredVariation(anchor.variations, canonical[index], canonical, index + 1)
    if (childIndex >= 0) {
      const child = anchor.variations[childIndex]
      path.push(childIndex)
      if (!child.move) path.push(0)
      anchor = firstMove(child); index++; continue
    }
    const mainlineLeaf = anchor.move && path.length === current.moves.length && path.every(part => part === 0)
    if (preserveMainline && mainlineLeaf) {
      const parentPath = path.slice(0, -1), parent = nodeAt(current.root, parentPath)
      const repeatedIndex = 1 + preferredVariation(parent.variations.slice(1), anchor.san, canonical, index)
      if (repeatedIndex > 0) {
        const child = parent.variations[repeatedIndex]
        path = [...parentPath, repeatedIndex, ...(child.move ? [] : [0])]
        anchor = firstMove(child); continue
      }
      return insert(parent, [anchor.san, ...canonical.slice(index)], true)
    }
    return insert(anchor, canonical.slice(index), anchor.variations.length > 0)
  }
  return current
}
