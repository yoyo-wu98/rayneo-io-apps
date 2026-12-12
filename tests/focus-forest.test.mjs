import test from 'node:test'
import assert from 'node:assert/strict'
import {newForest, remaining, restore, settle} from '../apps/focus-forest/src/forest.ts'

test('resuming after the deadline grows the tree exactly once', () => {
  const session = {...newForest(), started: 1000}
  assert.equal(remaining(session, 900), 25 * 60000)
  assert.equal(remaining(session, 1000 + 12 * 60000), 13 * 60000)
  const saved = restore(JSON.stringify(session))
  const finished = settle(saved, 1000 + 25 * 60000, true)
  assert.deepEqual(finished.recent, ['green'])
  assert.equal(settle(finished, 9999999), finished)
})

test('only an explicit early finish leaves a winter bud and the history stays bounded', () => {
  let f = newForest()
  for (let i = 0; i < 12; i++) {
    const started = {...f, started: 2000}
    assert.equal(settle(started, 2001), started)
    f = settle(started, 2001, true)
  }
  assert.equal(f.winter, 12)
  assert.equal(f.grown, 0)
  assert.deepEqual(f.recent, Array(9).fill('winter'))
  assert.deepEqual(restore(JSON.stringify(f)), f)
  assert.throws(() => restore('{"started":null}'))
})
