import test from 'node:test'
import assert from 'node:assert/strict'
import {newForest, remaining, restore, settle, todayMinutes} from '../apps/focus-forest/src/forest.ts'
import {landscape} from '../apps/focus-forest/src/landscape.ts'

test('树冠在不同画幅和生长阶段都不会碰到计时文字或底部按钮', () => {
  for (const [w,h] of [[540,157],[338,117]]) {
    const canvas = {
      clear(){}, drawLine(){},
      drawCircle(p,x,y,r){assert.ok(x-r>=0 && x+r<=w && y-r>=0 && y+r<=h)},
    }
    for (let seed=0; seed<128; seed++) {
      for (const progress of [0,.5,1]) landscape(canvas,w,h,progress,false,Array(8).fill('green'),seed)
      landscape(canvas,w,h,0,true,Array(8).fill('winter'),seed)
    }
  }
})

test('跨午夜按结束日累计，隔日打开不重复计时，冬芽不增加分钟', () => {
  const start = new Date(2026, 11, 12, 23, 55).getTime()
  const end = start + 25 * 60000
  const later = end + 86400000
  const first = settle({...newForest(), started:start}, later)
  assert.equal(todayMinutes(first,start),0)
  assert.equal(todayMinutes(first,end),25)
  assert.equal(todayMinutes(first,later),0)
  const next = settle({...first, started: end, minutes: 5}, end + 300000)
  const aborted = settle({...next, started: end + 300000}, end + 320000, true)
  assert.equal(todayMinutes(restore(JSON.stringify(aborted)),end),30)
  assert.equal(todayMinutes(restore(JSON.stringify(newForest())),start),0)
})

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
