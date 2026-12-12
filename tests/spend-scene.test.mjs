// Exercise the production scene with deterministic speech-independent SDK inputs.
import test from 'node:test'
import assert from 'node:assert/strict'
import { createRequire } from 'node:module'
const require = createRequire(new URL('../apps/spend-ledger/package.json', import.meta.url))
const { build } = require('esbuild')

test('眼镜候选卡的点头、超时、合并、另算和持久化重开', async t => {
  const now = new Date(2026, 11, 11, 13).getTime()
  t.mock.timers.enable({apis: ['Date', 'setTimeout'], now})
  const {outputFiles} = await build({
    entryPoints: ['apps/spend-ledger/src/SpendScene.ts'], bundle: true, write: false,
    platform: 'node', format: 'cjs', external: ['rapp'],
  })
  let saved = null, clipboardText = ''
  let buttons = [], labels = []
  const state = value => ({ get: () => value, set(next) { value = next } })
  function node() { return {style() { return this }, onClick(click) { this.click = click; return this }} }
  class IMUEvent { constructor(accelerometer) { this.accelerometer = accelerometer } }
  const rapp = {
    appContext: {isSceneVisible:()=>true, onSceneVisibilityChanged:()=>()=>{}},
    state, IMUEvent, UIScene: class { container = {registerSceneCleanup: fn => { this.close = fn }}; onCreate() {}; onInputEvent() {} },
    Button(props) { const n = node(); buttons.push({props, n}); return n },
    Text(props) { labels.push(props.str); return node() }, Row: node, Column: node,
    sensors: {imu: {start: async () => ({stop: async () => {}})}},
    storage: {get: async () => saved, set: async (_, value) => { saved = value }},
    clipboard: {read: async () => clipboardText},
  }
  const mod = {exports:{}}
  new Function('require', 'module', 'exports', outputFiles[0].text)(() => rapp, mod, mod.exports)
  async function flush() { await new Promise(resolve => setImmediate(resolve)) }
  async function launch() {
    buttons = []; labels = []
    const scene = new mod.exports.SpendScene()
    scene.onCreate(); scene.buildContent(); await flush()
    return scene
  }
  let scene = await launch()
  function button(label) { buttons.find(b => (typeof b.props.label === 'string' ? b.props.label : b.props.label.get()) === label).n.click() }
  async function paste(text) { clipboardText = text; button('贴通知'); await flush() }
  async function gesture(axis) {
    t.mock.timers.tick(1000)
    for (let i = 0; i < 75; i++) {
      const a = 2 * Math.sin(4 * Math.PI * i / 50)
      scene.onInputEvent(new IMUEvent({x:axis === 'x' ? a : 0, y:0, z:9.8 + (axis === 'z' ? a : 0), timestampUs:Date.now() * 1000}))
      t.mock.timers.tick(20)
    }
    await flush()
  }
  await paste('支出18元 商户：食堂'); assert.equal(saved,null)
  t.mock.timers.tick(30001); assert.equal(saved,null)
  await paste('支出18元 商户：食堂'); await gesture('x'); assert.equal(JSON.parse(saved).entries.length,0)
  await paste('支出18元 商户：食堂'); await gesture('z'); assert.equal(JSON.parse(saved).entries.length,1)
  await paste('在食堂消费18.00元'); assert.match(labels[2].get(),/疑似重复/)
  await gesture('z'); assert.equal(JSON.parse(saved).entries.length,1)
  await paste('在食堂消费18.00元'); button('另算一笔')
  assert.equal(JSON.parse(saved).entries.length,1)
  await gesture('z'); assert.equal(JSON.parse(saved).entries.length,2)
  scene.close(); scene = await launch()
  assert.equal(labels[0].get(),'今日支出 ¥36.00')
  scene.close()
})
