import { test } from 'node:test'
import assert from 'node:assert/strict'
import { mascotMood, parseSpots, pixelsToSpot, spotToPixels, type MoodInput } from '../src/renderer/src/lib/mascot.ts'

const base: MoodInput = { dragging: false, flash: null, gameRunning: false, downloads: [], online: true, updateAvailable: false, screen: 'home' }

test('mascot mood follows the most urgent state', () => {
  assert.equal(mascotMood(base), 'idle')
  assert.equal(mascotMood({ ...base, downloads: [{ status: 'completed' }] }), 'idle')
  assert.equal(mascotMood({ ...base, downloads: [{ status: 'paused' }, { status: 'downloading' }] }), 'downloading')
  assert.equal(mascotMood({ ...base, gameRunning: true, downloads: [{ status: 'downloading' }] }), 'playing')
  assert.equal(mascotMood({ ...base, gameRunning: true, flash: 'error' }), 'error')
  assert.equal(mascotMood({ ...base, flash: 'error', dragging: true }), 'surprised')
  assert.equal(mascotMood({ ...base, online: false }), 'sad')
})

test('mascot position stays inside the window', () => {
  const far = spotToPixels({ x: 9, y: -3 }, 1100, 700)
  assert.deepEqual(far, { left: 1100 - 12 - 72, top: 58 })
  const spot = pixelsToSpot(500, 300, 1440, 900)
  assert.deepEqual(spotToPixels(spot, 1440, 900), { left: 500, top: 300 })
})

test('mascot ignores damaged saved positions', () => {
  assert.deepEqual(parseSpots('{oops'), {})
  assert.deepEqual(parseSpots('{"home":null,"skins":{"x":2,"y":0.5}}'), { skins: { x: 1, y: 0.5 } })
})
