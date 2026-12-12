// Exercise each published demo from main(). Device inputs are deterministic fixtures.
import test from 'node:test'
import assert from 'node:assert/strict'
import {createRequire} from 'node:module'
import {readFileSync, writeFileSync} from 'node:fs'
import {join} from 'node:path'

const flush = () => new Promise(resolve => setImmediate(resolve))
const read = value => typeof value?.get === 'function' ? value.get() : value
const component = kind => (props, children = []) => ({
  kind, props, children,
  style(styles) { this.styles = styles; return this },
  onClick(action) { this.action = action; return this },
})
class TouchEvent { constructor(x) { this.x = x; this.phase = 'start' } }
class IMUEvent { constructor(x, z) { this.streamId = 1; this.accelerometer = {x, y:0, z, timestampUs:Date.now()*1000} } }

async function openScene(id, t) {
  t.mock.timers.enable({apis:['Date','setTimeout','setInterval'], now:new Date(2026,11,12,10).getTime()})
  const {build} = createRequire(new URL('../apps/' + id + '/package.json', import.meta.url))('esbuild')
  const entry = 'apps/' + id
  const {outputFiles} = await build({entryPoints:[entry+'/src/main.ts'], tsconfig:entry+'/tsconfig.json', bundle:true,
    write:false, platform:'node', format:'cjs', external:['rapp']})
  const strings = JSON.parse(readFileSync(entry+'/res/strings/zh-CN.json'))
  let scene, cleanup
  const stored = new Map()
  const inputs = {utterance:'', clipboard:''}
  const sdk = {
    State: cls => cls, state(value) { return {get:()=>value, set(v){value=v}, update(fn){fn(value)}} },
    Column:component('column'), Row:component('row'), Text:component('text'), Button:component('button'), Custom:component('canvas'),
    Dimension:{percent:v=>v}, TouchEvent, IMUEvent,
    UIScene:class { constructor(container){this.container=container} onCreate(){} onResize(){} onInputEvent(){} },
    appContext:{runScene(Class) {
      cleanup?.()
      scene = new Class({registerSceneCleanup(fn){cleanup=fn}})
      scene.onCreate(); scene.onResize({width:540,height:220})
    }, isSceneVisible:()=>true, onSceneVisibilityChanged:()=>()=>{}},
    resources:{getString:key=>strings[key.split('/').pop()]},
    storage:{get:async k=>structuredClone(stored.get(k)), set:async(k,v)=>stored.set(k,structuredClone(v))},
    sensors:{imu:{capabilities:async()=>({available:true,components:['accelerometer'],coordinateFrames:['device'],minFrequencyHz:4,maxFrequencyHz:50}),start:async()=>({streamId:1,stop:async()=>{}}),onStopped:()=>()=>{}}},
    clipboard:{read:async()=>inputs.clipboard},
    speechRecognition:{capabilities:async()=>({available:true}),start:async()=>({sessionId:'demo'}),
      finish:async()=>({text:inputs.utterance}),onResult:()=>()=>{},cancel:async()=>{}},
    location:{phone:{getCurrentPosition:async()=>{throw Error('Location unavailable in this fixture')}}},
  }
  const mod = {exports:{}}
  Function('require','module','exports',outputFiles[0].text)(()=>sdk,mod,mod.exports)
  await mod.exports.main([]); await flush()
  t.after(()=>cleanup?.())
  const flatten = n => [n,...n.children.flatMap(flatten)]
  const tree = () => flatten(scene.buildContent())
  const frames = []
  function snapshot() {
    const labels=[], buttons=[], commands=[]
    const canvas = {
      clear:color=>commands.push(['clear',color]),
      measureText:(str,{fontSize=16}={})=>({width:Array.from(str).reduce((w,c)=>w+fontSize*(c.charCodeAt(0)>255?1:.55),0)}),
      drawText:(p,...args)=>commands.push(['text',p,...args]), drawCircle:(p,...args)=>commands.push(['circle',p,...args]),
      drawLine:(p,...args)=>commands.push(['line',p,...args]),
    }
    for(const n of tree()) {
      if(n.kind==='text' && read(n.props.str)) labels.push({text:read(n.props.str),size:n.styles.fontSize,color:n.styles.textColor})
      if(n.kind==='button') buttons.push({text:read(n.props.label),disabled:!!read(n.props.disabled)})
      if(n.kind==='canvas') n.props.draw({canvas,rect:{width:540,height:read(n.styles.height)},context:read(n.props.bind)})
    }
    const buttonRows=tree().filter(n=>n.kind==='row').map(n=>n.children.filter(child=>child.kind==='button').map(child=>read(child.props.label)))
    frames.push({labels,buttons,commands,buttonRows})
    return [...labels.map(v=>v.text),...commands.filter(v=>v[0]==='text').map(v=>v[2])].join(' ')
  }
  t.after(()=>{
    if(process.env.RAYNEO_PREVIEW_DIR) writeFileSync(join(process.env.RAYNEO_PREVIEW_DIR,id+'.json'),JSON.stringify(frames))
  })
  return {inputs,stored,snapshot,frames,
    step:async ms=>{t.mock.timers.tick(ms);await flush()},
    tap:async x=>{scene.onInputEvent(new TouchEvent(x));await flush()},
    async click(text) {
      const n=tree().find(n=>n.kind==='button' && read(n.props.label)===text)
      assert.ok(n && !read(n.props.disabled),text);n.action();await flush()
    },
    async gesture(axis) {
      for(let i=0;i<70;i++){const a=2*Math.sin(4*Math.PI*i/50)
        scene.onInputEvent(new IMUEvent(axis==='x'?a:0,9.8+(axis==='z'?a:0)));t.mock.timers.tick(20)}
      await flush()
    },
    motion(x){scene.onInputEvent(new IMUEvent(x,9.8))},
  }
}

test('步骤卡演示：纸桥步骤停留、点头前进、摇头回看，随后预览并采用自己的清单', async t=>{
  const h=await openScene('step-cards',t)
  h.motion(0);assert.match(h.snapshot(),/1 \/ 5/);await h.gesture('z');assert.match(h.snapshot(),/2 \/ 5/)
  await h.step(60000);assert.match(h.snapshot(),/把一张纸平铺/)
  await h.gesture('x');assert.match(h.snapshot(),/1 \/ 5/)
  await h.click('选流程')
  h.inputs.clipboard='# 测量桌面\n要求：统一用厘米\n对齐零刻线\n要求：直尺放平\n记录读数\n# 整理桌面\n收好直尺'
  await h.click('导入文本');assert.match(h.snapshot(),/待导入 2 本/)
  await h.click('使用此流程');assert.match(h.snapshot(),/测量桌面.*1 \/ 2.*直尺放平/)
  await h.click('要求 2');assert.match(h.snapshot(),/直尺放平/);await h.click('下一条');assert.match(h.snapshot(),/统一用厘米/)
  await h.click('返回步骤');await h.click('下一步')
  h.inputs.utterance='打开整理桌面';await h.click('语音选册');assert.match(h.snapshot(),/正在听书名/)
  await h.step(5001);assert.match(h.snapshot(),/整理桌面.*1 \/ 1/)
  h.inputs.utterance='打开测量桌面';await h.click('语音选册');await h.step(5001)
  assert.match(h.snapshot(),/测量桌面.*2 \/ 2/);assert.equal(JSON.parse(h.stored.get('step-cards:v1')).manuals.length,2)
})

test('番茄森林从主界面种树，到时成树，提前结束需确认', async t => {
  const h = await openScene('focus-forest', t)
  assert.match(h.snapshot(), /种下第一棵树/)
  await h.click('种下小树')
  assert.match(h.snapshot(), /25:00/)
  await h.step(25 * 60 * 1000)
  assert.match(h.snapshot(), /已成树 1 棵/)
  await h.click('种下小树')
  await h.click('提前结束')
  await h.click('继续专注')
  assert.match(h.snapshot(), /小树生长中/)
  await h.click('提前结束')
  await h.click('确认结束')
  assert.match(h.snapshot(), /冬芽.*已成树 1 棵/)
})

test('运动提示点演示：进入阅读器、翻页和切强档，合成加速度改变点的位置',async t=>{
  const h=await openScene('motion-cues',t)
  h.snapshot();await h.tap(20);assert.match(h.snapshot(),/1\/\d+/)
  await h.tap(520);assert.match(h.snapshot(),/2\/\d+/)
  await h.tap(270);assert.match(h.snapshot(),/强/)
  const dots=()=>h.frames.at(-1).commands.filter(c=>c[0]==='circle').map(c=>c[2])
  const before=dots();assert.equal(before.length,8)
  h.motion(0);for(let i=0;i<12;i++)h.motion(3)
  h.snapshot();assert.notDeepEqual(dots(),before)
})

test('热量账本演示：报餐结果进入本地估算，确认后存入三人分餐的人均值，再撤销',async t=>{
  const h=await openScene('cal-ledger',t)
  assert.match(h.snapshot(),/摄入 0/)
  h.inputs.utterance='三个人吃了番茄炒蛋和米饭';await h.tap(35);h.snapshot();await h.step(9001)
  const row=h.snapshot();assert.match(row,/3 人/);const kcal=Number(row.match(/人均 (\d+) kcal/)[1])
  await h.tap(270);assert.match(h.snapshot(),/已记/);await h.step(1800)
  assert.ok(h.snapshot().includes('摄入 '+kcal));await h.tap(270);assert.match(h.snapshot(),/已撤销/)
})

test('在哪儿演示：前台分轮接收放置和查询文本，定位不可用时仍显示所说地点',async t=>{
  const h=await openScene('whereis',t)
  h.snapshot();h.inputs.utterance='我的钥匙放在书架上了';await h.step(7100)
  assert.match(h.snapshot(),/已记.*钥匙/)
  h.inputs.utterance='我的钥匙在哪';await h.step(7100)
  assert.match(h.snapshot(),/书架/);assert.ok(h.stored.has('item:钥匙'))
})

test('点头记账演示：十八元候选只在点头后入账，二次导入合并，切月仍是一笔',async t=>{
  const h=await openScene('spend-ledger',t);assert.match(h.snapshot(),/支出 ¥0.00/)
  h.inputs.clipboard='支出18元 商户：食堂';await h.click('贴通知');assert.match(h.snapshot(),/点头入账/)
  assert.equal(h.stored.size,0);await h.step(1000);await h.gesture('z');assert.match(h.snapshot(),/今日支出 ¥18.00.*1 笔/)
  h.inputs.clipboard='在食堂消费18元';await h.click('贴短信');assert.match(h.snapshot(),/疑似重复/)
  await h.step(1200);await h.gesture('z');assert.match(h.snapshot(),/1 笔/)
  await h.click('日 / 月');assert.match(h.snapshot(),/本月支出 ¥18.00.*1 笔/)
})
