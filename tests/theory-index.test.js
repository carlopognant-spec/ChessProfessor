import { expect, test } from 'vitest'
import { ALL_OPENING_JOURNEYS } from '../src/lib/openingJourneys.js'
import { createTheoryIndex, loadTheoryIndex } from '../src/lib/theoryExit.js'

test('the index prepared in the background is the same as the one built at once', async () => {
  const courses = ALL_OPENING_JOURNEYS.slice(0, 40)
  expect([...await loadTheoryIndex(courses)]).toEqual([...createTheoryIndex(courses)])
})
