import { Chess } from 'chess.js'
import { parsePgnDocument } from './pgnDocument.js'
import { indexPgnTree } from './pgnTreeNavigation.js'

export const PERSONAL_REPERTOIRES_KEY = 'chessprofessor.personal-repertoires.v1'
const standardFen = new Chess().fen()
const object = value => value !== null && typeof value === 'object' && !Array.isArray(value)
const text = (value, max) => typeof value === 'string' && value.length <= max
const uuid = value => typeof value === 'string' && /^[0-9a-f]{8}-[0-9a-f]{4}-[0-9a-f]{4}-[0-9a-f]{4}-[0-9a-f]{12}$/i.test(value)
const date = value => typeof value === 'string' && Number.isFinite(Date.parse(value)) && new Date(value).toISOString() === value
const revision = value => Number.isSafeInteger(value) && value > 0
const same = (a, b) => JSON.stringify(a) === JSON.stringify(b)
const key = moves => JSON.stringify(moves)
const fail = () => { throw Error('Repertori personali non validi o versione non supportata. I dati originali devono essere conservati.') }
// A corrected system clock must not make our next revision older than its content.
const stamp = (...after) => new Date(Math.max(Date.now(), ...after.filter(Boolean).map(value => Date.parse(value)))).toISOString()
const id = () => globalThis.crypto.randomUUID()
export const emptyRepertoires = () => ({ version: 1, repertoires: [] })

export function previewRepertoirePgn(pgn) {
  if (!text(pgn, 200000) || new TextEncoder().encode(pgn).length > 200000) throw Error('Il PGN supera il limite di 200 KB.')
  const document = parsePgnDocument(pgn, { allowEmpty: true })
  if (document.baseFen !== standardFen) throw Error('I repertori supportano soltanto la posizione iniziale standard. Il PGN non è stato importato.')
  const variant = Object.entries(document.headers).find(([name]) => name.toLowerCase() === 'variant')?.[1]
  if (variant && !['standard', 'chess'].includes(variant.toLowerCase())) throw Error('La variante scacchistica PGN non è supportata.')
  let count = 0
  const pending = [[document.root, 0]]
  while (pending.length) {
    const [node, depth] = pending.pop()
    if (++count > 3000 || depth > 300) throw Error('PGN troppo esteso: massimo 3.000 nodi e 300 semimosse per percorso.')
    for (const child of node.variations) pending.push([child, depth + 1])
  }
  const index = indexPgnTree(document)
  if (index.lines.size > 256 || [...index.lines.values()].some(line => line.depth > 24)) throw Error('PGN troppo ramificato: massimo 256 linee e 24 livelli di varianti.')
  return { document, index, lineCount: routes(index).length }
}

function routes(index) {
  return [...new Map([...index.lines.values()].filter(line => line.moves.length)
    .map(line => [key(line.moves), [...line.moves]])).values()]
}

function validProvenance(value) {
  return object(value) && ['manual', 'pgn', 'library'].includes(value.kind)
    && Object.keys(value).every(name => ['kind', 'courseId', 'sourceRevision', 'fileName'].includes(name))
    && (value.fileName === undefined || text(value.fileName, 300))
    && (value.kind !== 'library' || text(value.courseId, 120) && Boolean(value.courseId) && text(value.sourceRevision, 100000))
    && (value.courseId === undefined || text(value.courseId, 120))
    && (value.sourceRevision === undefined || text(value.sourceRevision, 100000))
}

function validateLines(lines, pgn, identifiers, owners, contents, documentId, contentRevision) {
  if (!Array.isArray(lines)) fail()
  const actual = routes(previewRepertoirePgn(pgn).index)
  if (lines.length !== actual.length || new Set(lines.map(line => key(line.moves))).size !== lines.length) fail()
  const local = new Set()
  for (const line of lines) {
    if (!object(line) || !uuid(line.id) || !revision(line.revision) || line.revision > contentRevision || !Array.isArray(line.moves)
      || !actual.some(moves => same(moves, line.moves)) || local.has(line.id)
      || identifiers.has(line.id) && owners.get(line.id) !== documentId
      || contents.has(line.id) && !same(contents.get(line.id), line)) fail()
    local.add(line.id)
    identifiers.add(line.id); owners.set(line.id, documentId); contents.set(line.id, line)
  }
}

export function validateRepertoires(raw) {
  if (raw === null || raw === undefined) return emptyRepertoires()
  if (!object(raw) || raw.version !== 1 || !Array.isArray(raw.repertoires) || raw.repertoires.length > 1000
    || Object.keys(raw).some(name => !['version', 'repertoires'].includes(name))) fail()
  const identifiers = new Set(), owners = new Map(), contents = new Map()
  for (const rep of raw.repertoires) {
    if (!object(rep) || !uuid(rep.id) || identifiers.has(rep.id) || !text(rep.name, 120) || !rep.name.trim()
      || !['w', 'b'].includes(rep.side) || !date(rep.createdAt) || !date(rep.updatedAt) || rep.createdAt > rep.updatedAt
      || !revision(rep.revision) || !(rep.deletedAt === null || date(rep.deletedAt))
      || !Array.isArray(rep.documents) || rep.documents.length > 1000) fail()
    identifiers.add(rep.id)
    for (const doc of rep.documents) {
      if (!object(doc) || !uuid(doc.id) || identifiers.has(doc.id) || !validProvenance(doc.provenance)
        || !revision(doc.revision) || !date(doc.createdAt) || !date(doc.updatedAt) || doc.createdAt > doc.updatedAt
        || !(doc.deletedAt === null || date(doc.deletedAt)) || !Array.isArray(doc.history)
        || doc.history.length !== doc.revision - 1) fail()
      identifiers.add(doc.id)
      for (const [i, old] of doc.history.entries()) {
        if (!object(old) || old.revision !== i + 1 || !date(old.at)) fail()
        validateLines(old.lines, old.pgn, identifiers, owners, contents, doc.id, old.revision)
      }
      validateLines(doc.lines, doc.pgn, identifiers, owners, contents, doc.id, doc.revision)
    }
  }
  return raw
}

function activeRep(state, repId) {
  const rep = state.repertoires.find(row => row.id === repId && !row.deletedAt)
  if (!rep) throw Error('Repertorio non disponibile.')
  return rep
}

function replaceRep(state, rep) {
  return { ...state, repertoires: state.repertoires.map(row => row.id === rep.id ? rep : row) }
}

export function createRepertoire(state, { name, side }) {
  validateRepertoires(state)
  if (!text(name, 120) || !name.trim() || !['w', 'b'].includes(side)) throw Error('Inserisci un nome (massimo 120 caratteri) e un colore valido.')
  if (state.repertoires.length >= 1000) throw Error('Limite locale di repertori raggiunto.')
  const now = stamp()
  return { ...state, repertoires: [...state.repertoires, { id: id(), name: name.trim(), side,
    createdAt: now, updatedAt: now, revision: 1, deletedAt: null, documents: [] }] }
}

export function updateRepertoire(state, repId, { name, side }) {
  validateRepertoires(state)
  const rep = activeRep(state, repId)
  name = name ?? rep.name; side = side ?? rep.side
  if (!text(name, 120) || !name.trim() || !['w', 'b'].includes(side)) throw Error('Nome o colore del repertorio non validi.')
  if (name.trim() === rep.name && side === rep.side) return state
  return replaceRep(state, { ...rep, name: name.trim(), side, revision: rep.revision + 1, updatedAt: stamp(rep.updatedAt) })
}

export function deleteRepertoire(state, repId) {
  validateRepertoires(state)
  const rep = activeRep(state, repId), now = stamp(rep.updatedAt)
  return replaceRep(state, { ...rep, deletedAt: now, updatedAt: now, revision: rep.revision + 1 })
}

export function saveRepertoireDocument(state, repId, { id: documentId, pgn, provenance }) {
  validateRepertoires(state)
  const rep = activeRep(state, repId), preview = previewRepertoirePgn(pgn)
  const old = documentId ? rep.documents.find(doc => doc.id === documentId && !doc.deletedAt) : null
  if (documentId && !old) throw Error('Documento del repertorio non disponibile.')
  provenance = provenance ?? old?.provenance ?? { kind: 'manual' }
  if (!validProvenance(provenance)) throw Error('Provenienza della linea non valida.')
  if (old?.pgn === pgn) return state
  if (!old && rep.documents.some(doc => !doc.deletedAt && doc.pgn === pgn)) return state
  const moves = routes(preview.index)
  if (!old && provenance.kind === 'library') {
    const existing = new Set(rep.documents.filter(doc => !doc.deletedAt).flatMap(doc => doc.lines.map(line => key(line.moves))))
    if (moves.length && moves.every(route => existing.has(key(route)))) return state
  }
  if (!old && rep.documents.length >= 1000) throw Error('Limite locale di documenti raggiunto.')
  const now = stamp(rep.updatedAt, old?.updatedAt), nextRevision = (old?.revision ?? 0) + 1
  const lines = moves.map(route => old?.lines.find(line => same(line.moves, route))
    ?? { id: id(), revision: nextRevision, moves: route })
  const doc = { id: old?.id ?? id(), pgn, provenance, revision: nextRevision,
    createdAt: old?.createdAt ?? now, updatedAt: now, deletedAt: null, lines,
    history: old ? [...old.history, { revision: old.revision, pgn: old.pgn, lines: old.lines, at: old.updatedAt }] : [] }
  return replaceRep(state, { ...rep, revision: rep.revision + 1, updatedAt: now,
    documents: old ? rep.documents.map(row => row.id === old.id ? doc : row) : [...rep.documents, doc] })
}

export function deleteRepertoireDocument(state, repId, documentId) {
  validateRepertoires(state)
  const rep = activeRep(state, repId)
  if (!rep.documents.some(doc => doc.id === documentId && !doc.deletedAt)) throw Error('Documento del repertorio non disponibile.')
  const now = stamp(rep.updatedAt, rep.documents.find(doc => doc.id === documentId).updatedAt)
  return replaceRep(state, { ...rep, revision: rep.revision + 1, updatedAt: now,
    documents: rep.documents.map(doc => doc.id === documentId ? { ...doc, deletedAt: now, updatedAt: now } : doc) })
}

export function repertoireCourses(state) {
  const courses = []
  for (const rep of state.repertoires.filter(row => !row.deletedAt)) {
    const seen = new Set()
    for (const doc of rep.documents.filter(row => !row.deletedAt)) for (const line of doc.lines) {
      if (seen.has(key(line.moves))) continue
      seen.add(key(line.moves))
      courses.push({ id: `personal:${line.id}:r${line.revision}`, personal: true, repertoireId: rep.id, documentId: doc.id,
        lineId: line.id, lineRevision: line.revision, family: `personal:${rep.id}`,
        title: `${rep.name} · Linea ${seen.size}`, moves: line.moves, variant: true,
        whitePlan: 'Riproduci la linea scelta nel tuo repertorio.', blackPlan: 'Riproduci la linea scelta nel tuo repertorio.',
        contrast: 'Percorso personale: le alternative dipendono dalle linee salvate nel repertorio.' })
    }
  }
  return courses
}
