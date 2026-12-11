// One outward movement and its return form a gesture. Angles are radians.
import type { SensorAxes } from 'rapp'

type Gesture = 'nod' | 'shake'
type Stroke = { kind: Gesture, sign: number, axis: keyof SensorAxes, start: number, peak: number, angle: number, strong: number }

export class GestureDetector {
  private rest?: SensorAxes
  private stroke?: Stroke
  private lastTime?: number
  private cooldown = -Infinity

  private interval(t: number): number {
    const dt = this.lastTime === undefined ? 0 : t - this.lastTime
    this.lastTime = t
    if (dt < 0 || dt > .65) {
      this.stroke = undefined
      this.rest = undefined
      this.cooldown = -Infinity
      return 0
    }
    return dt
  }

  private finish(kind: Gesture, t: number): Gesture {
    this.stroke = undefined
    this.cooldown = t + 1.0
    return kind
  }

  acceleration(v: SensorAxes, t: number): Gesture | undefined {
    const dt = this.interval(t)
    if (!this.rest || dt === 0) { this.rest = {...v}; return }
    if (t < this.cooldown) return
    const delta = {x:v.x-this.rest.x, y:v.y-this.rest.y, z:v.z-this.rest.z}
    const axis = Math.abs(delta.x) > Math.max(Math.abs(delta.y),Math.abs(delta.z)) ? 'x' :
      Math.abs(delta.y) > Math.abs(delta.z) ? 'y' : 'z'
    const stroke = this.stroke
    if (!stroke) {
      if (Math.abs(delta[axis]) >= (axis==='x' ? 1.05 : .42)) {
        this.stroke = {kind:axis === 'x' ? 'shake' : 'nod',axis,sign:Math.sign(delta[axis]),start:t,peak:Math.abs(delta[axis]),angle:0,strong:1}
      } else {
        const weight = Math.min(.1,dt * .85)
        for (const key of ['x','y','z'] as const) this.rest[key] += weight*delta[key]
      }
      return
    }
    const signed = stroke.sign * delta[stroke.axis]
    if (signed >= .38) stroke.strong++
    stroke.peak = Math.max(stroke.peak, signed)
    if (t - stroke.start > 1.5) { this.stroke = undefined; this.rest = {...v}; return }
    const returned = stroke.kind === 'shake' ? signed < -.75 : signed < Math.min(.55,stroke.peak*.32)
    if (returned && t - stroke.start >= .10) {
      if (stroke.kind === 'shake' || stroke.strong>=2) return this.finish(stroke.kind,t)
      this.stroke=undefined
    }
  }

  rotation(v: SensorAxes, gravity: SensorAxes, t: number): Gesture | undefined {
    const dt = this.interval(t)
    if (dt <= 0 || t < this.cooldown) return
    const norm = Math.hypot(gravity.x,gravity.y,gravity.z)
    if (norm < 3) return
    // Yaw is rotation about gravity. Pitch is about the glasses' left-right axis.
    const yaw = (v.x*gravity.x + v.y*gravity.y + v.z*gravity.z)/norm
    const pitch = v.x-yaw*gravity.x/norm
    const kind = Math.abs(yaw)>Math.abs(pitch) ? 'shake' : 'nod'
    const rate = kind === 'shake' ? yaw : pitch
    if (!this.stroke) {
      if (Math.abs(rate) >= (kind==='nod' ? .15 : .35)) this.stroke = {kind, axis:'x', sign:Math.sign(rate), start:t, peak:0, angle:0,strong:0}
    }
    const stroke=this.stroke
    if (!stroke) return
    if (t-stroke.start>1.6) { this.stroke=undefined; return }
    const signed = (stroke.kind === 'shake' ? yaw : pitch)*stroke.sign
    stroke.angle += signed*dt
    stroke.peak = Math.max(stroke.angle,stroke.peak)
    const nod=stroke.kind==='nod'
    if (stroke.peak>=(nod ? .045 : .12) && signed< (nod ? -.09 : -.18) && stroke.angle <= stroke.peak*.40)
      return this.finish(stroke.kind,t)
    if (stroke.angle<-.05) this.stroke=undefined
  }
}
