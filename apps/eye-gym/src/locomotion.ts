import { CompanionAnimator, type Companion } from './companions.ts'
import { PATTERNS, SPRITE_SIZE, ROAM_CELLS, CELL_SECONDS } from './eyeGymPatterns.ts'

export interface MotionFrame {
  x: number
  y: number
  tilt: number
  pose: string
  angle: number
  fromPose: string
  blend: number
}
const RAD = 180 / Math.PI
// In the master art a planted paw moves back by five units per eighth of a stride.
// Converting from its 100-unit square gives the matching distance on the display.
export const STRIDE = 40 * SPRITE_SIZE / 100
const DEPTH = 0.55
export const GAIT_FRAMES = 24
const TRAVEL_RATE = 1.8
const clamp = (v: number, lo: number, hi: number) => Math.max(lo, Math.min(hi, v))

export class Locomotion {
  private readonly animator: CompanionAnimator
  private segment = -1
  private phase = 0
  private routeOffset = 0
  private shapeX = 1
  private shapeY = 1
  private turn = 1
  private pace = 1
  private flourishAt = 0
  private flourishSide = 1
  private actorTime = 0
  private distance = 0
  private gain = 0
  private x = 0
  private y = 0
  private startX = 0
  private startY = 0
  private entryDuration = 0
  private lift = 0
  private artPose = ''
  private fromPose = ''
  private transitionTime = 1
  private left = false
  private yaw = 0
  private pitch = 0
  private bearing = 0
  private heading = 0
  private previousRole: Companion | null = null

  constructor(private readonly random: () => number = Math.random) {
    this.animator = new CompanionAnimator(random)
  }

  render(role: Companion, segment: number, seconds: number, dt: number,
         width: number, height: number, resting: boolean): MotionFrame {
    const land = role === 'cat' || role === 'hound'
    if (this.segment !== segment || this.previousRole !== role) {
      if (this.previousRole !== role) {
        this.artPose = ''
        this.fromPose = ''
        this.transitionTime = 1
        this.lift = 0
      }
      if (this.segment !== segment) {
        this.startX = this.x
        this.startY = this.y
        this.entryDuration = Math.hypot(this.x, this.y) / 60
        this.phase = 0
        const key = PATTERNS[segment].key
        if (key === 'circle' || key === 'eight') {
          this.shapeX = .84 + .16 * this.random()
          this.shapeY = .86 + .14 * this.random()
          this.turn = this.random() < .5 ? -1 : 1
          this.pace = .94 + .12 * this.random()
          this.flourishAt = 5 + 10 * this.random()
          this.flourishSide = this.random() < .5 ? -1 : 1
        }
        this.routeOffset = PATTERNS[segment].key === 'free' ? Math.floor(this.random() * ROAM_CELLS) * CELL_SECONDS : 0
      }
      this.segment = segment
      this.previousRole = role
    }
    // A slow host tick advances the exercise clock but never teleports an actor.
    const elapsed = clamp(dt, 0, .25)
    const path = PATTERNS[segment]
    const centering = this.phase < this.entryDuration
    const holding = !centering && resting && seconds % 6 < 4
    if (!holding && !resting && !centering) this.actorTime += elapsed
    const pose = this.animator.sample(role, this.actorTime)
    const action = centering || resting ? land ? 'walk' : '' : pose.name
    const walking = action === 'walk' || action === 'brake'
    const jumping = action === 'leap' || action === 'bound'
    const planted = holding || (land && !walking && !jumping)
    const flightGain = !land && ['swoop','dip','skim'].includes(action) ? 1.25 : !land && ['flare','check','break'].includes(action) ? .7 : 1
    const targetGain = planted ? 0 : jumping ? 1.7 : action === 'brake' ? .15 : flightGain
    this.gain = planted ? 0 : this.gain + clamp(targetGain - this.gain, -3 * elapsed, 3 * elapsed)
    const varies = path.key === 'circle' || path.key === 'eight'
    const dPhase = elapsed * this.gain * TRAVEL_RATE * (varies ? this.pace : 1)
    this.phase += dPhase

    const prevX = this.x, prevY = this.y
    if (dPhase > 0) {
      const point = path.at(this.phase, width, height, this.routeOffset)
      const u = this.entryDuration ? clamp(this.phase / this.entryDuration, 0, 1) : 1
      const remaining = 1 - u * u * (3 - 2 * u)
      // The same path clock controls both the approach and the underlying curve.
      let targetX = point.x - width / 2, targetY = point.y - height / 2
      if (varies) {
        // A brief drift with zero entry/exit velocity. Scale to the available margins.
        if (this.phase >= this.flourishAt + 2.4) {
          this.flourishAt = this.phase + 7 + 10 * this.random()
          this.flourishSide = this.random() < .5 ? -1 : 1
        }
        const u = clamp((this.phase - this.flourishAt) / 2.4, 0, 1)
        const arc = Math.sin(Math.PI * u) ** 2
        const roomX = Math.max(0, (width - SPRITE_SIZE) / 2 - 2)
        const roomY = Math.max(0, (height - SPRITE_SIZE) / 2 - 7)
        targetX = targetX * this.shapeX * this.turn + arc * this.flourishSide * roomX * .045
        targetY *= this.shapeY * (1 - .07 * arc)
        targetX = clamp(targetX, -roomX, roomX)
        targetY = clamp(targetY, -roomY, roomY)
      }
      this.x = targetX * (1 - remaining) + remaining * this.startX
      this.y = targetY * (1 - remaining) + remaining * this.startY
    }
    const dx = this.x - prevX, dy = this.y - prevY
    const moved = Math.hypot(dx, dy) > .00001
    const oldLift = this.lift
    const active = !(holding || resting || centering)
    const targetLift = active && (!land || jumping) ? pose.lift : 0
    const smoothing = 1 - Math.exp(-elapsed * 10)
    this.lift += (targetLift - this.lift) * smoothing
    if (Math.abs(this.lift) < .03 || (land && planted)) this.lift = 0
    const visualDy = dy + this.lift - oldLift
    if (moved) {
      if (Math.abs(dx) > .001) this.left = dx < 0
      this.bearing = Math.atan2(visualDy, Math.abs(dx)) * RAD
      this.heading = Math.atan2(visualDy, dx) * RAD
      if (land) {
        const target = Math.atan2(dy / DEPTH, dx)
        const delta = Math.atan2(Math.sin(target - this.yaw), Math.cos(target - this.yaw))
        this.yaw += clamp(delta, -8 * elapsed, 8 * elapsed)
        if (walking) this.distance += Math.hypot(dx, dy / DEPTH)
      }
    }

    let name = action
    const banking = active ? pose.tilt : 0
    if (land) {
      if (walking) name = !holding && (moved || this.gain > 0)
        ? 'step' + (1 + Math.floor(GAIT_FRAMES * this.distance / STRIDE) % GAIT_FRAMES) : ''
      this.pitch = 0
    } else {
      const sign = this.left ? -1 : 1
      const target = role === 'plane' || role === 'swallow'
        ? this.heading + (role === 'plane' ? 26 : 0) + banking
        : role === 'leaf' ? sign * (.48 * this.bearing + banking) : sign * (moved ? 8 : 0) + banking
      const radians = (target - this.pitch) / RAD
      const delta = Math.atan2(Math.sin(radians), Math.cos(radians)) * RAD
      this.pitch += clamp(delta * smoothing, -420 * elapsed, 420 * elapsed)
    }

    // The stride already has distance-spaced inbetweens. When entering or leaving a
    // gesture keep the transition clock running even if the destination paw phase changes.
    if (this.artPose !== name) {
      if (!(name.startsWith('step') && this.artPose.startsWith('step'))) {
        this.fromPose = this.artPose
        this.transitionTime = 0
      }
      this.artPose = name
    }
    this.transitionTime += elapsed
    const u = clamp(this.transitionTime / .24, 0, 1)
    const blend = Math.round(8 * u * u * (3 - 2 * u))
    const angle = land ? (Math.round(this.yaw * 16 / Math.PI) % 32 + 32) % 32 : 0
    return {x: this.x, y: this.y + this.lift, tilt: this.pitch, pose: name, angle,
            fromPose: blend === 8 ? name : this.fromPose, blend}
  }
}
