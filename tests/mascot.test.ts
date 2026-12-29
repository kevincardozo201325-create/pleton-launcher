import { test } from 'node:test'
import assert from 'node:assert/strict'
import { eyeOffset, mascotMood, type MoodInput } from '../src/renderer/src/lib/mascot.ts'

const base: MoodInput = { hovered: false, flash: null, gameRunning: false, downloads: [], online: true, updateAvailable: false, empty: false }

test('mascot mood follows the most urgent state', () => {
  assert.equal(mascotMood(base), 'idle')
  assert.equal(mascotMood({ ...base, empty: true }), 'empty')
  assert.equal(mascotMood({ ...base, hovered: true }), 'ready')
  assert.equal(mascotMood({ ...base, downloads: [{ status: 'completed' }] }), 'idle')
  assert.equal(mascotMood({ ...base, downloads: [{ status: 'paused' }, { status: 'downloading' }] }), 'downloading')
  assert.equal(mascotMood({ ...base, gameRunning: true, downloads: [{ status: 'downloading' }] }), 'playing')
  assert.equal(mascotMood({ ...base, gameRunning: true, flash: 'error' }), 'error')
  assert.equal(mascotMood({ ...base, online: false, hovered: true }), 'sad')
})

test('mascot eyes look towards the pointer and never leave the face', () => {
  assert.deepEqual(eyeOffset(0, 0), { x: 0, y: 0 })
  assert.deepEqual(eyeOffset(5000, 0), { x: 3.5, y: 0 })
  assert.deepEqual(eyeOffset(0, -80), { x: 0, y: -1.5 })
})
