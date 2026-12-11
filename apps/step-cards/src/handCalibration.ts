import type {SensorAxes} from 'rapp'

type Vector = [number,number,number]
type Signature = {direction:Vector; peak:number; noise?:number}
export type Profile = {mode:string; rest:Vector; nod:Signature; shake:Signature}
const dot=(a:Vector,b:Vector)=>a[0]*b[0]+a[1]*b[1]+a[2]*b[2]
const minus=(a:Vector,b:Vector):Vector=>[a[0]-b[0],a[1]-b[1],a[2]-b[2]]
const vector=(a:SensorAxes):Vector=>[a.x,a.y,a.z]
const magnitude=(v:Vector)=>Math.hypot(...v)

export class Training {
  private readonly stages:Vector[][]=[[],[],[]]
  stage=0
  mode=''
  sample(mode:string,axes:SensorAxes):void {
    if(this.mode!==mode){this.mode=mode;this.stages.forEach(rows=>rows.length=0)}
    const rows=this.stages[this.stage]
    if(rows && rows.length<300) rows.push(vector(axes))
  }
  profile():Profile {
    const [still,nod,shake]=this.stages
    if(this.stages.some(rows=>rows.length<3)) throw Error('动作数据不足，请检查眼镜连接后重试')
    const rest:Vector=[0,1,2].map(i=>still.map(v=>v[i]).sort((a,b)=>a-b)[Math.floor(still.length/2)]) as Vector
    const noise=still.map(v=>magnitude(minus(v,rest))).sort((a,b)=>a-b)[Math.floor(still.length*.9)]
    function signature(rows:Vector[]):Signature {
      const deviations=rows.map(v=>minus(v,rest)).sort((a,b)=>magnitude(b)-magnitude(a))
      const peak=magnitude(deviations[0])
      if(peak<=Math.max(1e-4,noise*3.0)) throw Error('没有读到明显动作，请随提示回正后重试')
      // Orient the strongest observations alike before averaging the movement axis.
      const sum:Vector=[0,0,0]
      for(const v of deviations.slice(0,Math.max(2,Math.ceil(rows.length*.2)))){
        const sign=dot(v,deviations[0])<0?-1:1
        for(let i=0;i<3;i++) sum[i]+=sign*v[i]
      }
      const length=magnitude(sum)
      return {direction:sum.map(n=>n/length) as Vector,peak,noise:noise/peak}
    }
    const p={mode:this.mode,rest,nod:signature(nod),shake:signature(shake)}
    if(Math.abs(dot(p.nod.direction,p.shake.direction))>.86) throw Error('两种动作方向太接近，请分别点头、左右摇头')
    return p
  }
}

export function readProfile(s:unknown):Profile|undefined {
  if(typeof s!=='string') return
  try {
    const p=JSON.parse(s) as Profile
    const vec=(v:unknown)=>Array.isArray(v)&&v.length===3&&v.every(Number.isFinite)
    if(['gyro','accel','watch'].includes(p.mode)&&vec(p.rest) && [p.nod,p.shake].every(a=>a && vec(a.direction) &&
      Math.abs(magnitude(a.direction)-1)<.02 && Number.isFinite(a.peak)&&a.peak>0)) return p
  } catch {}
}

export class LearnedGesture {
  private pending?:{kind:'nod'|'shake';start:number;polarity:number;peak:number}
  private until=0
  private last=0
  private rest:Vector
  constructor(private readonly profile:Profile){this.rest=[...profile.rest]}
  sample(v:SensorAxes,time:number):'nod'|'shake'|undefined {
    if(time-this.last>.8 || time<this.last) {this.pending=undefined;this.until=0}
    this.last=time
    if(time<this.until)return
    const delta=minus(vector(v),this.rest)
    const scores={nod:dot(delta,this.profile.nod.direction)/this.profile.nod.peak,
      shake:dot(delta,this.profile.shake.direction)/this.profile.shake.peak}
    if(!this.pending){
      const kind=Math.abs(scores.nod)>Math.abs(scores.shake)?'nod':'shake'
      const high=Math.abs(scores[kind]),low=Math.abs(scores[kind==='nod'?'shake':'nod'])
      const threshold=kind==='nod' ? Math.max(.20,3*(this.profile.nod.noise??0)) : .35
      if(high>threshold && high>low*1.20) this.pending={kind,start:time,polarity:Math.sign(scores[kind]),peak:high}
      else if(high<.15) for(let i=0;i<3;i++)this.rest[i]+=.03*delta[i]
      return
    }
    const p=this.pending, s=scores[p.kind]*p.polarity
    if(time-p.start>1.75){this.pending=undefined;return}
    p.peak=Math.max(p.peak,s)
    // Angular velocity returns to zero even during a held turn. Require a reverse lobe there.
    const returned=this.profile.mode==='gyro' ? s< (p.kind==='nod' ? -.12 : -.22) : s<Math.min(.22,p.peak*.4)
    if(returned && time-p.start>=.10){this.until=time+1;this.pending=undefined;return p.kind}
  }
}
