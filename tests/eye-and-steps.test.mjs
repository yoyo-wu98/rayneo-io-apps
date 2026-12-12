// Exercise each app's normal main(), UI actions and lifecycle with in-memory SDK ports.
import test from 'node:test'
import assert from 'node:assert/strict'
import { createRequire } from 'node:module'
import { readFileSync } from 'node:fs'
import { Locomotion, STRIDE, GAIT_FRAMES } from '../apps/eye-gym/src/locomotion.ts'
import { COMPANIONS, CompanionAnimator } from '../apps/eye-gym/src/companions.ts'
import { FIRST, POSES } from '../apps/eye-gym/src/poseCatalog.ts'
import { parseFlow, parseManuals, appendManuals, restoreBook, currentFlow, spokenManual } from '../apps/step-cards/src/flows.ts'

const require = createRequire(new URL('../apps/eye-gym/package.json', import.meta.url))
const {build} = require('esbuild')
const words = JSON.parse(readFileSync(new URL('../apps/eye-gym/res/strings/zh-CN.json', import.meta.url)))
const flush = () => new Promise(resolve => setImmediate(resolve))

async function host(app, options = {}) {
  let scene, clean, onVisible, onStop, visible = true, stops = 0, watch
  const io = {saved: options.saved ?? null, text: '', failSave: false}
  const state = value => ({get: () => value, set(next) { value = next }, update(fn) { fn(value) }})
  const component = kind => (props, children = []) => ({
    kind, props, children, onEvent(type,cb) {this[type]=cb;return this}, style(styles) { this.styles = styles; return this },
    animate(target, options) { this.animation = {target, options}; return this }, onClick(cb) { this.click = cb; return this },
  })
  class IMUEvent { constructor(x,z,us) { this.streamId = 1; this.accelerometer = {x, y:0, z, timestampUs:us} } }
  class KeyEvent { constructor(key, code, repeat=false) {Object.assign(this,{key, code, repeat})} }
  class TouchEvent { constructor(y,phase) {this.y=y; this.phase=phase} }
  const rapp = {
    Lottie: component('lottie'), lottieController: () => ({play(){}, pause(){}, stop(){}, seek(){}}),
    state, State: klass => klass, Text: component('text'), Row: component('row'), Column: component('column'),
    Stack: component('stack'), Image: component('image'), Custom: component('canvas'), Button: component('button'), Dimension: {percent: v => v},
    IMUEvent, KeyEvent, InputEvent: class {}, TouchEvent,
    imageLoader: {render({image}) { return {result: options.texture ? Promise.resolve(image) : Promise.reject(Error()), dispose(){}} }},
    UIScene: class { constructor(container) { this.container = container }; onCreate() {}; onInputEvent() {}; onResize() {} },
    resources: {getString: key => words[key.split('/')[1]], resolvePath: async key => new URL('../apps/eye-gym/res/' + key.slice(1),import.meta.url)},
    files: {promises:{readFile: async path => { if (options.artDelay) await options.artDelay; return readFileSync(path) }}},

    storage: {get: async () => io.saved, set: async (_, v) => { if (io.failSave) throw Error(); io.saved = v }},
    clipboard: {read: async () => io.text},
    appContext: {
      runScene(Klass) { scene = new Klass({registerSceneCleanup(fn) { clean = fn }}); scene.onCreate() },
      isSceneVisible: () => visible,
      onSceneVisibilityChanged(fn) { onVisible = fn; return () => { onVisible = null } },
    },
    sensors: { deviceMotion: async () => options.motionWatch ? { watch: async cb => { watch=cb; return {cancel(){watch=undefined}} } } : null, imu: {
      capabilities: async () => ({available:!options.noImu, components:options.rawComponents ?? ['accelerometer'], coordinateFrames:['device'], minFrequencyHz:4, maxFrequencyHz:50}),
      start: async () => { if (options.noImu) throw Error(); return {streamId:1, stop: async () => { stops++ }} },
      onStopped(fn) { onStop = fn; return () => { onStop = null } },
    }},
  }
  const {outputFiles} = await build({entryPoints: ['apps/' + app + '/src/main.ts'], bundle:true, write:false,
    format:'cjs', platform:'node', external:['rapp'], tsconfig:'apps/' + app + '/tsconfig.json'})
  const mod = {exports:{}}
  Function('require','module','exports',outputFiles[0].text)(() => rapp,mod,mod.exports)
  await mod.exports.main([])
  await flush()
  function walk(node) { return [node,...node.children.flatMap(walk)] }
  function nodes() { return walk(scene.buildContent()) }
  const val = v => typeof v?.get === 'function' ? v.get() : v
  return {
    io, get stops(){ return stops }, close: () => clean(),
    text: () => nodes().filter(n => n.kind==='text').map(n=>val(n.props.str)).join(' '),
    key: (name,code,repeat) => scene.onInputEvent(new KeyEvent(name,code,repeat)),
    touch: (y,phase='end') => scene.onInputEvent(new TouchEvent(y,phase)),
    resize: (width,height) => scene.onResize({width,height}),
    field: () => [val(nodes()[0].styles.width),val(nodes()[0].styles.height)],
    buttons: () => nodes().filter(n=>n.kind==='button').map(n=>val(n.props.label)),
    hudColors: () => nodes().filter(n => ['text', 'button'].includes(n.kind)).map(n => n.styles.textColor),
    meter: () => {
      const meter=nodes().find(n=>n.kind==='image' && n.styles.layoutGravity==='topStart')
      if (!meter) return null
      const res=val(meter.props.res)
      return {fill:Number(res.match(/p(\d+)\.png$/)[1]),res,width:meter.styles.width,height:meter.styles.height}
    },
    native: () => nodes().find(n => n.kind === 'lottie'),
    hasCanvas: () => nodes().some(n => n.kind === 'canvas'),
    sprite: () => {
      const n = nodes().find(n => n.kind === 'canvas')
      const animation = nodes().find(node => node.animation)?.animation
      const key = val(n.props.bind)
      let rectangles=0, images=0
      n.props.draw({context:key,rect:{x:0,y:0},canvas:{clear(){},drawRect(){rectangles++},save(){},clipRect(){},drawImage(){images++},restore(){}}})
      return {role:key.role, pose:key.pose, angle:key.angle, loaded:key.loaded, rectangles, images, x: val(animation.target.translateX),
        y: val(animation.target.translateY), duration: animation.options.duration}
    },
    async click(label) {
      const n=nodes().find(n => n.kind==='button' && val(n.props.label)===label)
      assert.ok(n, label); assert.ok(!val(n.props.disabled), label); n.click(); await flush()
    },
    async visible(v) { visible=v; onVisible?.({target:'glasses',visible:v}); await flush() },
    async gesture(kind, origin) {
      const hz = app === 'eye-gym' ? 25 : 50
      for (let i=0;i<hz*1.3;i++) {
        const a=2*Math.sin(4*Math.PI*i/hz)
        scene.onInputEvent(new IMUEvent(kind==='shake'?a:0,9.8+(kind==='nod'?a:0),origin+i*1e6/hz))
      }
      await flush()
    },
    sample(acc,gyro,us) {
      const e=new IMUEvent(0,0,us)
      e.accelerometer=acc && {...acc,timestampUs:us,clockId:1}
      e.gyroscope=gyro && {...gyro,timestampUs:us,clockId:2}
      scene.onInputEvent(e)
    },
    watched(acc) { watch?.({acceleration:acc}) },
    disconnect() { onStop?.({streamId:1,target:'glasses',reason:'disconnect'}) },
  }
}

test('步骤卡前台停留、手势前后移动、离开恢复、每套流程单独续做',async t=>{
  t.mock.timers.enable({apis:['Date','setInterval','setTimeout'],now:100000})
  const h=await host('step-cards')
  assert.match(h.text(), /纸桥.*1 \/ 5/)
  h.sample({x:0,y:0,z:9.8},null,1000)
  t.mock.timers.tick(12*3600*1000)
  assert.match(h.text(), /纸桥.*1 \/ 5/)
  await h.gesture('nod',1e6); assert.match(h.text(), /2 \/ 5/)
  await h.gesture('shake',5e6); assert.match(h.text(), /1 \/ 5/)
  await h.click('下一步')
  await h.click('选流程'); await h.click('下一本');await h.click('打开'); await h.click('下一步'); await h.click('下一步')
  await h.click('选流程'); await h.click('上一本');await h.click('打开'); assert.match(h.text(), /2 \/ 5/)
  await h.visible(false); await h.gesture('nod',10e6); assert.match(h.text(), /2 \/ 5/)
  await h.visible(true); assert.equal(h.stops,1)
  h.close()
  const reopened=await host('step-cards',{saved:h.io.saved,noImu:true})
  assert.match(reopened.text(), /2 \/ 5.*传感器/)
  await reopened.click('下一步'); assert.match(reopened.text(), /3 \/ 5/)
  reopened.close()
})

test('文本导入需确认，存储失败可重试，完成卡不会因点头重启',async()=>{
  const h=await host('step-cards')
  await h.click('选流程'); h.io.text='# 测量\n1.5 厘米作为起点\n2、记录读数'
  await h.click('导入文本'); assert.match(h.text(),/测量.*1.5 厘米/); assert.equal(h.io.saved,null)
  await h.click('取消'); await h.click('导入文本'); await h.click('使用此流程')
  assert.match(h.text(),/测量.*1 \/ 2/)
  h.io.failSave=true; await h.click('下一步'); assert.match(h.text(),/1 \/ 2.*保存失败/)
  h.io.failSave=false; await h.click('下一步'); await h.click('完成')
  await h.gesture('nod',1e6); assert.match(h.text(), /整套流程已完成/)
  await h.gesture('shake',5e6); assert.match(h.text(),/2 \/ 2.*记录读数/)
  await h.click('完成'); await h.click('重新开始'); assert.match(h.text(),/1 \/ 2/)
  const saved=h.io.saved
  await h.click('选流程'); h.io.text='# 空流程'; await h.click('导入文本')
  assert.equal(h.io.saved,saved); assert.match(h.text(),/每行一步/)
  h.close()
})

test('导入去除编号、保留小数和单位、拒绝无法完整显示的超长文本',()=>{
  const f=parseFlow('# 纸桥\r\n1. 放好纸桥\r\n2、放硬币\n0.5 克作为单位')
  assert.deepEqual(f.steps,['放好纸桥','放硬币','0.5 克作为单位'])
  assert.throws(()=>parseFlow('注'.repeat(49)))
  assert.throws(()=>parseFlow(Array(51).fill('观察').join('\n')))
})

test('眼操只累计前台播放时间，长时间卡顿仍可完成，完成后点头不会重开', async t => {
  t.mock.timers.enable({apis:['Date','setInterval','setTimeout'],now:100000})
  const h = await host('eye-gym')
  t.mock.timers.tick(5000); assert.match(h.text(), /1\/4.*25s/)
  assert.equal(h.sprite().duration,112)
  await h.click('暂停')
  const frozen = h.sprite()
  t.mock.timers.tick(120000); assert.deepEqual(h.sprite(),frozen)
  await h.visible(false); await h.visible(true); assert.match(h.text(), /25s.*已暂停/)
  await h.click('继续'); await h.visible(false)
  t.mock.timers.tick(300000); assert.match(h.text(), /1\/4.*25s/)
  await h.visible(true); t.mock.timers.tick(30000); assert.match(h.text(), /2\/4.*25s/)
  await h.click('下一段'); assert.match(h.text(), /3\/4.*30s/)
  t.mock.timers.tick(90005); assert.match(h.text(), /本轮完成/)
  await h.gesture('nod', 1e6); assert.match(h.text(), /本轮完成/)
  await h.click('再做一轮'); assert.match(h.text(), /1\/4.*30s/)
  h.close(); const text = h.text(); t.mock.timers.tick(3000); assert.equal(h.text(), text)
})

test('眼操点头换段、摇头暂停与继续、六位搭档、停驻节奏和重开恢复', async t => {
  t.mock.timers.enable({apis:['Date','setInterval','setTimeout'],now:100000})
  const h = await host('eye-gym')
  await h.gesture('nod', 1e6); assert.match(h.text(), /2\/4/)
  await h.gesture('shake', 4e6); assert.match(h.text(), /已暂停/)
  await h.gesture('shake', 7e6); assert.doesNotMatch(h.text(), /已暂停/)
  await h.click('换搭档')
  assert.match(h.text(), /狸花猫/)
  for (const role of ['hound','swallow','spirit','leaf','plane']) {
    await h.click('下一位'); assert.equal(h.sprite().role, role)
  }
  t.mock.timers.tick(4000)
  await h.gesture('nod', 10e6); assert.match(h.text(), /纸飞机/)
  await h.click('切为停驻'); await h.click('返回练习')
  assert.match(h.text(), /2\/4.*30s/)
  const firstStop = h.sprite()
  for (let i=0;i<31;i++) t.mock.timers.tick(125)
  assert.deepEqual(h.sprite(),firstStop)
  for (let i=0;i<16;i++) t.mock.timers.tick(125)
  assert.notDeepEqual(h.sprite(),firstStop)
  h.close()
  const reopened = await host('eye-gym', {saved:h.io.saved,noImu:true})
  assert.equal(reopened.sprite().role, 'plane')
  await reopened.gesture('nod', 1e6); assert.match(reopened.text(), /1\/4/)
  await reopened.click('下一段'); assert.match(reopened.text(), /2\/4/)
  await reopened.click('换搭档'); assert.match(reopened.text(), /纸飞机.*停驻/)
  await reopened.click('下一位'); assert.equal(reopened.sprite().role, 'cat')
  reopened.close()
})

test('首帧不依赖异步素材，延迟五秒时猫仍可见，素材到达后从头计时',async t=>{
  t.mock.timers.enable({apis:['Date','setInterval','setTimeout'],now:100000})
  let release
  const h=await host('eye-gym',{artDelay:new Promise(r=>{release=r})})
  assert.equal(h.sprite().loaded,false)
  assert.ok(h.sprite().rectangles>0)
  t.mock.timers.tick(5000)
  assert.match(h.text(),/30s/); assert.ok(h.sprite().rectangles>0)
  release();await flush();assert.equal(h.sprite().loaded,true)
  t.mock.timers.tick(1000);assert.match(h.text(),/29s/);h.close()
})

test('姿势文件超时后剪影继续移动，素材迟到时保留已完成的进度', async t => {
  t.mock.timers.enable({apis:['Date','setInterval','setTimeout'],now:100000})
  let release
  const h = await host('eye-gym',{artDelay:new Promise(resolve=>{release=resolve})})
  t.after(h.close)
  const start = h.sprite()
  t.mock.timers.tick(6000)
  t.mock.timers.tick(3000)
  const fallback = h.sprite()
  assert.equal(fallback.loaded, false)
  assert.ok(fallback.rectangles > 0)
  assert.notDeepEqual([fallback.x,fallback.y], [start.x,start.y])
  assert.match(h.text(), /27s/)
  release()
  await flush()
  assert.equal(h.sprite().loaded, true)
  assert.match(h.text(), /27s/)
})

test('六套轮廓包含所有触发姿势，每种宠物姿势均有 32 个有效朝向', () => {
  for (const role of COMPANIONS) {
    const actor=new CompanionAnimator(()=>.35)
    const seen=new Set()
    for(let i=0;i<4000;i++) seen.add(actor.sample(role,i/8).name)
    for(const pose of seen) if(!['walk','brake'].includes(pose)) assert.ok(POSES[role].includes(pose),role+pose)
    assert.ok(seen.size>=20,role)
    const angles=['cat','hound'].includes(role)?32:1
    const bytes=readFileSync(new URL('../apps/eye-gym/res/'+role+'.poses',import.meta.url))
    assert.deepEqual(Array.from(bytes.subarray(bytes.readUInt32LE(0),bytes.readUInt32LE(4))),FIRST[role])
    for(let i=0;i<POSES[role].length*angles;i++){
      const from=bytes.readUInt32LE(4*i),to=bytes.readUInt32LE(4*i+4)
      assert.ok(to>from && to<=bytes.length && (to-from)%4===0)
    }
  }
})

test('横向步态按投影地面距离推进，坐下、洗脸和摇尾不滑步',()=>{
  const motion = new Locomotion(() => 0)
  let distance=0,previous=motion.render('cat',2,0,0,540,220,false)
  let sits=0,wags=0, moving=0, steady=0
  const phases=new Set()
  for (let i=1;i<=3000;i++) {
    const next=motion.render('cat',2,i*.04,.04,540,220,false)
    const dx=next.x-previous.x,dy=next.y-previous.y
    const step=next.pose.match(/^step(\d+)$/)
    if (step) {
      distance+=Math.hypot(dx,dy/.55)
      assert.equal(Number(step[1]),1+Math.floor(GAIT_FRAMES*distance/STRIDE)%GAIT_FRAMES)
      phases.add(next.pose)
      if (Math.abs(dx)>.2 && Math.abs(dy)<.001) {
        moving++
        if (Math.sign(Math.cos(next.angle*Math.PI/16))===Math.sign(dx)) steady++
      }
    }
    if (/^(sit|wash|lift|stalk|crouch|alert|blink|sit_tail)$/.test(next.pose)) {
      assert.equal(dx,0)
      assert.ok(Math.abs(dy)<.001 || previous.pose==='leap')
      if(next.pose==='wash') sits++
      if(next.pose==='sit_tail') wags++
    }
    previous=next
  }
  assert.ok(sits && wags && moving>100 && steady/moving>.99)
  assert.equal(phases.size,24)
})

test('环绕时宠物切换前后视角，纸飞机机头沿速度方向改变，静止不踏步',()=>{
  const land=new Locomotion(()=>.85), air=new Locomotion(()=>.1)
  const views=new Set()
  let prev=air.render('plane',0,0,0,540,186,false), angles=0
  for(let i=1;i<=232;i++) {
    let t=i/8
    const pet=land.render('hound',0,t,.125,540,186,false)
    views.add(pet.angle)
    const a=air.render('plane',0,t,.125,540,186,false)
    const dx=a.x-prev.x,dy=a.y-prev.y
    if(Math.hypot(dx,dy)>1 && i>10 && a.pose !== 'edge') {
      const tangent=Math.atan2(dy,dx)
      const cosine=Math.cos((a.tilt-26)*Math.PI/180-tangent)
      if(cosine>.8) angles++
    }
    prev=a
  }
  assert.ok(views.size>=20)
  assert.ok(angles>100)
  const rest=new Locomotion()
  for(let i=0;i<24;i++) assert.equal(rest.render('cat',3,i/8,.125,540,186,true).pose,'')
})

test('猫狗每一个发布姿势的 32 个投影均为连通轮廓，腿尾不会散成独立碎片', () => {
  for (const role of ['cat','hound']) {
    const data=readFileSync(new URL('../apps/eye-gym/res/'+role+'.poses',import.meta.url))
    for (let i=0;i<POSES[role].length*32;i++) {
      const rows=Array.from({length:54},()=>[])
      const parents=[]
      const root=id => { while(parents[id]!==id) {parents[id]=parents[parents[id]];id=parents[id]} return id }
      for (let j=data.readUint32LE(i*4);j<data.readUint32LE(i*4+4);j+=4) {
        if (data[j+2]>>6 !== 2) continue
        const y=data[j+2]&63,id=parents.length
        parents.push(id)
        for(let r=y;r<y+data[j+3];r++) rows[r].push([data[j],data[j+1],id])
      }
      for(let r=1;r<rows.length;r++) for (const a of rows[r]) for(const b of rows[r-1])
        if (a[0]<=b[1] && b[0]<=a[1]) parents[root(a[2])]=root(b[2])
      assert.equal(new Set(parents.map(root)).size,1,role+' '+POSES[role][Math.floor(i/32)]+' '+i%32)
    }
  }
})

test('控制栏和圆环首帧同显，触碰和确认键保持显示，角色仍使用全屏画布', async t => {
  t.mock.timers.enable({apis: ['Date', 'setInterval', 'setTimeout'], now: 100000})
  const h = await host('eye-gym')
  assert.deepEqual(h.field(), [540, 220])
  assert.deepEqual(h.buttons(), ['暂停', '下一段', '换搭档'])
  assert.match(h.text(), /1\/4.*30s/)
  assert.deepEqual(h.meter(), {fill: 0, res: '@ring/p0.png', width: 32, height: 26})
  assert.ok(h.hudColors().every(c => c === 0x2a623a))
  assert.ok(h.sprite().rectangles > 0)
  h.resize(700, 300)
  h.touch(65); h.key('Enter', 13)
  assert.deepEqual(h.field(), [700, 300])
  t.mock.timers.tick(15000); assert.equal(h.meter().fill, 7)
  await h.click('下一段'); assert.equal(h.meter().fill, 15)
  await h.click('暂停'); t.mock.timers.tick(10000)
  assert.equal(h.meter().fill, 15)
  assert.match(h.text(), /2\/4.*已暂停/)
  await h.click('继续'); t.mock.timers.tick(5000)
  assert.equal(h.meter().fill, 17)
  h.close()
})

test('六位搭档的特有姿态均可触发，姿态切换逐帧过渡',()=>{
  const expected=['paw_bat','play_invite','climb_beat','bud_open','wind_catch','knife_edge']
  for(const [i,role] of COMPANIONS.entries()){
    const actor=new Locomotion(()=>.37)
    let seen=false, transitions=0
    for(let j=1;j<=12000;j++){
      const f=actor.render(role,1,j*.04,.04,540,220,false)
      if(f.pose===expected[i]) seen=true
      if(f.fromPose!==f.pose && f.blend>0 && f.blend<8) transitions++
      assert.ok(Math.abs(f.x)<=243 && Math.abs(f.y)<=83)
    }
    assert.ok(seen && transitions>30,role)
  }
})

test('控制栏在四次倒数、阶段切换和结束都可见，圆环顺时针填满',async t=>{
  t.mock.timers.enable({apis:['Date','setInterval','setTimeout'],now:100000})
  const h=await host('eye-gym')
  for(let sec=1;sec<=125;sec++){
    t.mock.timers.tick(1000)
    assert.deepEqual(h.buttons(), ['暂停', sec < 120 ? '下一段' : '再做一轮', '换搭档'], String(sec))
    assert.match(h.text(), sec < 120 ? /[1-4]\/4/ : /本轮完成/)
    const ring=h.meter()
    assert.equal(ring.fill,Math.floor(Math.min(sec,120)*60/120))
    if (sec===60) assert.equal(ring.res,'@ring/p30.png')
    if (sec>=120) assert.equal(ring.res,'@ring/p60.png')
  }
  h.close()
})

test('横向猫步使用本地剪影，纹理不可用时角色仍可见',async t=>{
  t.mock.timers.enable({apis:['Date','setInterval','setTimeout'],now:100000})
  for(const texture of [true,false]){
    const h=await host('eye-gym',{texture})
    await h.click('下一段'); await h.click('下一段')
    const samples=[]
    for(let i=0;i<90;i++){t.mock.timers.tick(40);samples.push(h.sprite())}
    const stride=samples.filter(s=>s.pose.startsWith('step') && s.angle===0)
    assert.ok(stride.length>10)
    assert.ok(stride.every(s=>s.rectangles>0 || s.images===1))
    assert.ok(stride.every(s=>s.images===0 && s.rectangles>0))
    h.close()
  }
})

test('常驻换搭档页面等待选择，返回练习后恢复原先的播放或暂停状态', async t => {
  t.mock.timers.enable({apis: ['Date', 'setInterval', 'setTimeout'], now: 100000})
  const h = await host('eye-gym')
  await h.click('换搭档'); await h.click('下一位')
  const before = h.meter().fill
  t.mock.timers.tick(16000)
  assert.deepEqual(h.buttons(), ['下一位', '切为停驻', '返回练习'])
  assert.equal(h.meter().fill, before)
  await h.click('返回练习'); t.mock.timers.tick(6000)
  assert.ok(h.meter().fill > before)
  await h.click('暂停'); await h.click('换搭档'); await h.click('返回练习')
  const paused = h.meter().fill
  t.mock.timers.tick(60000)
  assert.equal(h.meter().fill, paused)
  assert.deepEqual(h.buttons(), ['继续', '下一段', '换搭档'])
  h.close()
})

test('纸飞机只在原生就绪后接管；加载失败、过期回调和超时均保留可见剪影', async t => {
  t.mock.timers.enable({apis:['Date','setInterval','setTimeout'],now:100000})
  const h = await host('eye-gym', {saved:JSON.stringify({role:'plane'})})
  t.after(h.close)
  const circle = h.native()
  assert.ok(circle && h.hasCanvas() && h.sprite().rectangles > 0)
  assert.match(circle.props.res,/circle-/)
  circle.lottieReady({})
  assert.equal(h.hasCanvas(),false)
  await h.click('暂停'); assert.ok(h.native())
  await h.click('继续'); await h.click('下一段')
  assert.ok(h.hasCanvas() && h.sprite().rectangles > 0)
  circle.lottieReady({}); assert.ok(h.hasCanvas())
  h.native().lottieError({}); assert.ok(h.hasCanvas() && h.sprite().rectangles > 0)
  await h.click('下一段'); assert.ok(h.native())
  t.mock.timers.tick(13000); assert.equal(h.native(),undefined)
  assert.ok(h.hasCanvas() && h.sprite().rectangles > 0)
})

test('环绕和八字每轮有变化，连续移动时机身保持在画布内', () => {
  for (const segment of [0, 1]) {
    const run = (random) => {
      const path = new Locomotion(random)
      return Array.from({length:625}, (_,i) => path.render('plane', segment, i*.048,.048,540,220,false))
    }
    const a = run(() => .12), b = run(() => .82)
    assert.ok(a.some((f,i) => Math.abs(f.x - b[i].x) > 10))
    for (const frames of [a,b]) {
      frames.forEach((f,i) => {
        assert.ok(Math.abs(f.x) <= 243 && Math.abs(f.y) <= 83)
        if (i) assert.ok(Math.hypot(f.x-frames[i-1].x, f.y-frames[i-1].y) < 18)
      })
    }
  }
})

test('六个角色在两分钟的四段练习中每次提交均有可见剪影，移动范围避开底栏', async t => {
  t.mock.timers.enable({apis: ['Date', 'setInterval', 'setTimeout'], now: 100000})
  t.mock.method(Math, 'random', () => .37)
  for (const role of COMPANIONS) {
    const app = await host('eye-gym', {saved: JSON.stringify({role})})
    try {
      const interval = app.sprite().duration
      for (let ms = 0; ms < 120000; ms += interval) {
        const frame = app.sprite()
        assert.equal(frame.role, role)
        assert.ok(frame.rectangles > 0, role + ' ' + ms)
        assert.ok(Math.abs(frame.x) <= 243 && frame.y >= -83 && frame.y <= 49, role + ' ' + ms)
        t.mock.timers.tick(interval)
      }
      assert.match(app.text(), /本轮完成/)
    } finally {
      app.close()
    }
  }
})


test('一次自然点头和左右回正各翻一步，静止、仅转头不回正均保持原步',async t=>{
  t.mock.timers.enable({apis:['Date','setInterval','setTimeout'],now:100000})
  const h=await host('step-cards',{rawComponents:['accelerometer','gyroscope']})
  t.after(h.close)
  const gravity={x:0,y:0,z:9.81}
  let us=1000000
  async function phase(x,z,count) {
    for(let i=0;i<count;i++){h.sample(gravity,{x,y:0,z},us);us+=40000;t.mock.timers.tick(40)}
    await flush()
  }
  await phase(0,0,15);await phase(.85,0,8);await phase(0,0,4)
  assert.match(h.text(),/1 \/ 5/)
  await phase(-.85,0,8);assert.match(h.text(),/2 \/ 5/)
  await phase(0,0,35);await phase(0,-.9,8);await phase(0,0,3)
  assert.match(h.text(),/2 \/ 5/)
  await phase(0,.9,8);assert.match(h.text(),/1 \/ 5/)
})

test('原始流无首个样本时，备用眼镜读数每 250 毫秒仍能前进和回看',async t=>{
  t.mock.timers.enable({apis:['Date','setInterval','setTimeout'],now:100000})
  const h=await host('step-cards',{motionWatch:true})
  t.after(h.close)
  assert.doesNotMatch(h.text(),/点头前进/)
  t.mock.timers.tick(3500);await flush()
  async function pulse(x,y,z){h.watched({x,y,z});t.mock.timers.tick(250);await flush()}
  for(let i=0;i<4;i++)await pulse(0,0,9.81)
  await pulse(0,2.2,9.55);await pulse(0,2.6,9.45);await pulse(0,0,9.81)
  assert.match(h.text(),/2 \/ 5/)
  for(let i=0;i<6;i++)await pulse(0,0,9.81)
  await pulse(1.8,0,9.81);await pulse(-1.8,0,9.81);await pulse(0,0,9.81)
  assert.match(h.text(),/1 \/ 5/)
  await h.visible(false);assert.equal(h.stops,1)
})


test('旧自定义手册迁移后保持原步，多本导入原子拒绝重名，语音歧义不误选',()=>{
  const v1={active:'custom',positions:{lab:3,kitchen:2,custom:1},custom:{title:'测量桌面',steps:['对齐直尺','记录']}}
  const b=restoreBook(JSON.stringify(v1))
  assert.equal(currentFlow(b).title,'测量桌面');assert.equal(b.positions[b.active],1)
  const more=appendManuals(b,parseManuals('# 测量书架\n要求：先清空书架\n放好直尺\n要求：保持水平\n# 收纳\n收起直尺'))
  assert.equal(more.manuals.length,3);assert.equal(restoreBook(JSON.stringify(more)).positions['manual-0'],1)
  assert.equal(spokenManual(more,'请打开第四本。'),'manual-1');assert.throws(()=>spokenManual(more,'测量'),/多本/)
  assert.throws(()=>spokenManual(more,'不存在'),/没有找到/)
  assert.throws(()=>appendManuals(more,parseManuals('# 新册\n第一步\n# 收纳\n下一步')),/重名/);assert.equal(more.manuals.length,3)
})
