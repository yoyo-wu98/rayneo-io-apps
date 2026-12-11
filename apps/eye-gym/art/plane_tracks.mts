// Compile small self-contained shape animations for the native glasses player.
import { mkdirSync, writeFileSync } from 'node:fs'
import { Locomotion } from '../src/locomotion.ts'
const out = new URL('../res/plane-flight/', import.meta.url)
mkdirSync(out,{recursive:true})
const constant = (k: unknown) => ({a:0,k})
const ease = {x:[1/3],y:[1/3]}
const rounded = (n: number) => Math.round(n * 10) / 10
type Sample = {t:number, v:number[]}
function simplify(samples:Sample[], tolerance:number):Sample[] {
  if(samples.length<3)return samples
  const a=samples[0], b=samples[samples.length-1]
  let max=0,cut=0
  for(let i=1;i<samples.length-1;i++){
    const s=samples[i],u=(s.t-a.t)/(b.t-a.t)
    const err=Math.max(...s.v.map((v,k)=>Math.abs(v-a.v[k]-(b.v[k]-a.v[k])*u)))
    if(err>max){max=err;cut=i}
  }
  return max>tolerance ? [...simplify(samples.slice(0,cut+1),tolerance).slice(0,-1),...simplify(samples.slice(cut),tolerance)] : [a,b]
}
function keys(samples:Sample[], tolerance:number) {
  const points=simplify(samples,tolerance)
  return {a:1,k:points.map((s,i)=>({t:s.t,s:s.v.map(rounded),...(i+1<points.length?{e:points[i+1].v.map(rounded),o:ease,i:ease}:{})}))}
}
const transform=(position=[0,0])=>({ty:'tr',p:constant(position),a:constant([0,0]),s:constant([100,100]),r:constant(0),o:constant(100)})
const polygons=[
  [[6,49],[94,21],[69,77],[66,78],[47,65],[32,77],[30,58]],
  [[14,49],[79,29],[33,55]],[[35,58],[74,34],[43,60],[35,70]],[[49,60],[84,32],[67,72]],
]
const baseFolds=new Map([['move',83],['bank',62],['edge',40],['knife_edge',40],['bank_in',65],['taper',76]])
for(const [segment,key] of ['circle','eight','sweep','free'].entries()) for(let variant=0;variant<3;variant++) {
  let seed=71453+901*variant+83*segment
  const motion=new Locomotion(()=>{seed=(Math.imul(1664525,seed)+1013904223)>>>0; return seed/4294967296})
  const width=key==='circle'?260:540, height=186
  const positions:Sample[]=[], rotations:Sample[]=[], folds:Sample[]=[]
  let fold=100
  for(let n=0;n<=900;n++){
    const f=motion.render('plane',segment,n/30,n?1/30:0,540,height,false)
    positions.push({t:n,v:[width/2+f.x,height/2+f.y,0]})
    rotations.push({t:n,v:[f.tilt-26]})
    fold+=((baseFolds.get(f.pose)??100)-fold)*.28
    folds.push({t:n,v:[100,fold]})
  }
  // Flatten the source art along its own longitudinal axis before banking it in the scene.
  const rad=26*Math.PI/180, cs=Math.cos(rad), sn=Math.sin(rad)
  const groups=polygons.map((poly,index)=>{
    const v=poly.map(([u,v])=>{const x=(u-50)*.54,y=(v-50)*.54;return [rounded(x*cs-y*sn),rounded(x*sn+y*cs)]})
    const zero=v.map(()=>[0,0])
    return {ty:'gr',it:[{ty:'sh',ks:constant({i:zero,o:zero,v,c:true})},
      {ty:'fl',c:constant(index?[0,0,0,1]:[.408,.957,.565,1]),o:constant(100),r:1},transform()]}
  })
  const layer={ty:4,ind:1,nm:'Paper',ip:0,op:901,st:0,sr:1,ks:{p:keys(positions,.45),r:keys(rotations,1.2),s:keys(folds,.8),a:constant([0,0,0]),o:constant(100)},shapes:groups}
  writeFileSync(new URL(key+'-'+variant+'.json',out),JSON.stringify({v:'5.7.4',fr:30,ip:0,op:900,w:width,h:height,layers:[layer],assets:[]}))
}
