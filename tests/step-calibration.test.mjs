import test from 'node:test'
import assert from 'node:assert/strict'
import {Training, LearnedGesture, readProfile} from '../apps/step-cards/src/handCalibration.ts'

test('佩戴方向改变后，示范生成的两条轴能区分点头、摇头和静止',()=>{
  const t=new Training()
  function add(x,y,z){t.sample('accel',{x,y,z})}
  for(let i=0;i<8;i++)add(0,1,0)
  t.stage=1;for(const v of [0,.1,.23,.32,.15,0])add(v,1,0)
  t.stage=2;for(const v of [0,-.2,.31,-.24,0])add(0,1,v)
  const p=readProfile(JSON.stringify(t.profile()));assert.ok(p)
  const d=new LearnedGesture(p),seen=[];let now=0
  for(const [x,z] of [[0,0],[.12,0],[.27,0],[.21,0],[0,0],...[0,0,0,0,0,0,0,0].map(()=>[0,0]),[0,.19],[0,-.23],[0,0]]){
    const g=d.sample({x,y:1,z},now+=.2);if(g)seen.push(g)
  }
  assert.deepEqual(seen,['nod','shake'])
  assert.equal(readProfile('{}'),undefined)
})
test('传感器只报告静止值时，不能生成有效校准',()=>{
  const t=new Training()
  for(t.stage=0;t.stage<3;t.stage++)for(let i=0;i<6;i++)t.sample('watch',{x:0,y:0,z:9.8})
  assert.throws(()=>t.profile(),/明显动作/)
})

test('三度轻点头能触发一次，未回正、静止噪声和孤立尖峰不会翻页', async()=>{
  const {GestureDetector}=await import('../apps/step-cards/src/gestureDetect.ts')
  const gyro=new GestureDetector(), g={x:0,y:0,z:9.81}
  let t=1
  function rates(x,count){
    const events=[]
    for(let i=0;i<count;i++){const e=gyro.rotation({x,y:0,z:0},g,t+=.04);if(e)events.push(e)}
    return events
  }
  assert.deepEqual(rates(0,15),[]);assert.deepEqual(rates(.22,6),[]);assert.deepEqual(rates(0,3),[])
  assert.deepEqual(rates(-.22,6),['nod']);assert.deepEqual(rates(0,40),[])
  const accel=new GestureDetector()
  const feed=(y)=>accel.acceleration({x:0,y,z:9.81},t+=.05)
  for(let i=0;i<50;i++) assert.equal(feed(i%2?.11:-.11),undefined)
  assert.equal(feed(.66),undefined)
  for(let i=0;i<8;i++)assert.equal(feed(0),undefined)
  assert.deepEqual([0,.28,.50,.60,.58,.36,.11,0].map(feed).filter(Boolean),['nod'])
  const learned=new LearnedGesture({mode:'gyro',rest:[0,0,0],nod:{direction:[1,0,0],peak:1},shake:{direction:[0,0,1],peak:1}})
  const values=[0,.23,.27,.25,0,-.17,-.25,0].map(x=>learned.sample({x,y:0,z:0},t+=.06))
  assert.deepEqual(values.filter(Boolean),['nod'])
})
