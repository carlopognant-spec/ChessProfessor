import { OPENING_SRS_LEGACY_KEY, OPENING_SRS_VERSIONED_KEY, validateOpeningSrs } from './openingSrs.js'
import { OPENING_SESSION_KEY } from './openingTrainingSession.js'
import { OPENING_PROGRESS_KEY } from './openingLibrary.js'

export const OPENING_VERSIONING_BACKUP_KEY = 'chessprofessor.opening-versioning-backup.v1'

export function saveVersionedOpeningSrs(storage, state) {
  validateOpeningSrs(state)
  const serialized = JSON.stringify({ ...state, version: 2 })
  storage.setItem(OPENING_SRS_VERSIONED_KEY, serialized)
  if (storage.getItem(OPENING_SRS_VERSIONED_KEY) !== serialized) throw Error('Verifica del salvataggio SRS non riuscita.')
}

export function loadVersionedOpeningSrs(storage) {
  const legacy = storage.getItem(OPENING_SRS_LEGACY_KEY)
  const versioned = storage.getItem(OPENING_SRS_VERSIONED_KEY)
  const state = validateOpeningSrs(JSON.parse(versioned ?? legacy))
  let backup = storage.getItem(OPENING_VERSIONING_BACKUP_KEY)
  if (backup === null) {
    backup = JSON.stringify({ version: 1, srs: legacy, session: storage.getItem(OPENING_SESSION_KEY),
      progress: storage.getItem(OPENING_PROGRESS_KEY) })
    storage.setItem(OPENING_VERSIONING_BACKUP_KEY, backup)
  }
  const original = JSON.parse(backup)
  if (original?.version !== 1 || !['srs', 'session', 'progress'].every(key => original[key] === null || typeof original[key] === 'string')
    || storage.getItem(OPENING_VERSIONING_BACKUP_KEY) !== backup) throw Error('Backup dei progressi non verificabile.')
  if (versioned === null) saveVersionedOpeningSrs(storage, state)
  return { ...state, version: 2 }
}
