import { useEffect, useMemo, useState } from 'react'
import { PERSONAL_REPERTOIRES_KEY, validateRepertoires, emptyRepertoires } from './personalRepertoires.js'
import { REPERTOIRE_STUDY_KEY, validateRepertoireStudy, emptyRepertoireStudy, studyCourses } from './repertoireStudy.js'

function read(key, validate, empty) {
  try { return { state: validate(JSON.parse(localStorage.getItem(key))), readOnly: false, error: '' } }
  catch { return { state: empty(), readOnly: true, error: 'Dati locali non leggibili o compatibili: sono conservati senza sovrascriverli.' } }
}

export function useRepertoireWorkspace() {
  const [reps, setReps] = useState(() => read(PERSONAL_REPERTOIRES_KEY, validateRepertoires, emptyRepertoires))
  const [selection, setSelection] = useState(() => read(REPERTOIRE_STUDY_KEY, validateRepertoireStudy, emptyRepertoireStudy))
  const pending = Boolean(!reps.readOnly && reps.error || !selection.readOnly && selection.error)
  useEffect(() => {
    if (!pending) return
    const leave = event => { event.preventDefault(); event.returnValue = '' }
    window.addEventListener('beforeunload', leave)
    return () => window.removeEventListener('beforeunload', leave)
  }, [pending])
  function save(next, current, set, key, validate) {
    if (current.readOnly) return false
    validate(next)
    try { localStorage.setItem(key, JSON.stringify(next)); set({ state: next, readOnly: false, error: '' }); return true }
    catch { set({ state: next, readOnly: false, error: 'Il browser non permette di salvare: le modifiche restano in memoria. Non chiudere la pagina.' }); return false }
  }
  const targetedCourses = useMemo(() => studyCourses(selection.state, reps.state), [selection.state, reps.state])
  return { repertoires: reps.state, readOnly: reps.readOnly, repertoireError: reps.error,
    study: selection.state, studyReadOnly: selection.readOnly, studyError: selection.error, targetedCourses,
    saveRepertoires: next => save(next, reps, setReps, PERSONAL_REPERTOIRES_KEY, validateRepertoires),
    saveStudy: next => save(next, selection, setSelection, REPERTOIRE_STUDY_KEY, validateRepertoireStudy) }
}
