import assert from 'node:assert/strict'
import { test } from 'node:test'
import { pickApplicationId } from '../src/main/util/bedrock-app.ts'

test('uses the id registered by GDK and UWP builds', () => {
  assert.equal(pickApplicationId('["Game"]'), 'Game')
  assert.equal(pickApplicationId('["App"]'), 'App')
})

test('prefers the game over other entries of the package', () => {
  assert.equal(pickApplicationId('["Helper","Game"]'), 'Game')
  assert.equal(pickApplicationId('["Minecraft"]'), 'Minecraft')
})

test('returns null instead of guessing when there is no usable id', () => {
  for (const output of ['', '[]', '[null]', 'null', 'error', '["a b","..\\\\x"]']) {
    assert.equal(pickApplicationId(output), null, output)
  }
})
