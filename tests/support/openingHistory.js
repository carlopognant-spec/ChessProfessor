import { readFileSync } from 'node:fs'
import baseline from '../../docs/data/opening-recovery-20261104-baseline.json'

// On 12 November 2026 five courses that stopped in check were extended. Frozen
// baselines and engine evidence describe their first 32 plies, which are unchanged.
export const EXTENDED_COURSES = {
  'sicilian:richter-rauzer': ['Qxg5', 'g6'],
  'scotch:steinitz': ['Kxe2', 'Qh5+', 'f3'],
  'kings-gambit:falkbeer': ['Kc2'],
  'owen:english-e4': ['Kf1', 'Nd8'],
  'open-games:elephant': ['Rxd1', 'Rhg8', 'Rg1'],
}
export const RECOVERED_COURSE_IDS = baseline.recoveredIds

// Returns the course as it was before the extension; any other change of the tail throws.
export function beforeExtension(course) {
  const tail = EXTENDED_COURSES[course.id]
  if (!tail) return course
  if (course.moves.slice(32).join(' ') !== tail.join(' ')) throw Error(`Unreviewed extension: ${course.id}`)
  return { ...course, moves: course.moves.slice(0, 32) }
}

// Bytes of a frozen file. For the course data the reviewed extensions are taken out
// first, so the recorded hash still proves that nothing else in the file changed.
export function frozenBytes(file) {
  const bytes = readFileSync(file)
  if (file !== 'src/data/openingExpansion.js') return bytes
  let text = bytes.toString('utf8')
  for (const [id, tail] of Object.entries(EXTENDED_COURSES)) {
    const start = text.indexOf(`"id": "${id}"`), added = tail.map(san => `,\n        "${san}"`).join('') + '\n      ]'
    const at = text.indexOf(added, start)
    if (start < 0 || at < 0) throw Error(`Extension not found: ${id}`)
    text = text.slice(0, at) + '\n      ]' + text.slice(at + added.length)
  }
  return Buffer.from(text, 'utf8')
}
