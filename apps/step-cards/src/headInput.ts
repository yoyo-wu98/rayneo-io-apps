import { sensors, type IMUEvent, type IMULease, type IMUStopped, type SensorAxes, type SensorSubscription } from 'rapp'
import { GestureDetector } from './gestureDetect'

import { LearnedGesture, Training, type Profile } from './handCalibration'

const WAIT = '等待眼镜动作数据…'
const READY = '点头前进　摇头回看'
const UNAVAILABLE = '眼镜动作数据不可用，请检查连接和传感器权限'
const axesValid = (v?: SensorAxes): v is SensorAxes => !!v && [v.x,v.y,v.z].every(Number.isFinite)

export class HeadInput {
  hint = WAIT
  private generation = 0
  private lease?: IMULease
  private subscription?: SensorSubscription
  private deadline?: ReturnType<typeof setTimeout>
  private detector = new GestureDetector()
  private gravity?: SensorAxes
  private preferGyro = false
  private lastGyroAt = 0
  private mode = ''
  private clock?: number
  private lastFlip = -Infinity
  training?: Training
  private profile?: Profile
  private learned?: LearnedGesture
  setProfile(p?:Profile):void {this.profile=p;this.resetGesture()}

  constructor(private readonly changed: () => void, private readonly flip: (delta: 1 | -1) => void) {}

  private status(hint: string): void {
    if (this.hint !== hint) { this.hint = hint; this.changed() }
  }

  resetGesture(): void { this.detector = new GestureDetector(); this.learned = this.profile && new LearnedGesture(this.profile) }

  stop(): void {
    ++this.generation
    clearTimeout(this.deadline)
    const old = this.lease
    this.lease = undefined
    if (old) void old.stop().catch(()=>{})
    this.subscription?.cancel()
    this.subscription = undefined
    this.resetGesture()
    this.mode = ''
    this.gravity = undefined
    this.clock = undefined
    this.lastFlip = -Infinity
    this.training = undefined
  }

  async start(): Promise<void> {
    this.stop()
    const generation = this.generation
    this.status(WAIT)
    this.deadline = setTimeout(()=>{if(generation===this.generation) void this.startWatch()},3000)
    try {
      const caps = await sensors.imu.capabilities({target:'glasses'})
      if (generation !== this.generation) return
      if (!caps.available || !caps.components.includes('accelerometer')) { await this.startWatch(); return }
      this.preferGyro = caps.components.includes('gyroscope')
      const lease = await sensors.imu.start({target:'glasses',
        components:this.preferGyro ? ['accelerometer','gyroscope'] : ['accelerometer'],
        coordinateFrame:caps.coordinateFrames.includes('device') ? 'device' : 'sensor',
        frequencyHz:Math.max(caps.minFrequencyHz,Math.min(25,caps.maxFrequencyHz))})
      if (generation !== this.generation) { await lease.stop(); return }
      this.lastGyroAt = Date.now()
      this.lease = lease
    } catch (error) {
      if (generation !== this.generation) return
      if (/denied|permission|拒绝|权限/i.test(String(error))) {
        this.stop()
        this.status('请在宿主允许传感器权限后重开步骤卡')
      } else await this.startWatch()
    }
  }

  stopped(event: IMUStopped): void {
    if (this.lease?.streamId !== event.streamId) return
    this.lease = undefined
    this.stop()
    this.status(UNAVAILABLE)
  }

  private async startWatch(): Promise<void> {
    const training=this.training
    this.stop()
    this.training=training
    const generation = this.generation
    this.status(WAIT)
    this.deadline = setTimeout(()=>{if(generation===this.generation) this.status(UNAVAILABLE)},2500)
    try {
      const motion = await sensors.deviceMotion({kind:'glasses'})
      if (generation !== this.generation) return
      if (!motion) { clearTimeout(this.deadline); this.status(UNAVAILABLE); return }
      const sub = await motion.watch(data => {
        if (generation === this.generation && axesValid(data.acceleration))
          this.accept('watch',data.acceleration,Date.now()/1000)
      },250)
      if (generation !== this.generation) sub.cancel()
      else this.subscription = sub
    } catch {
      if (generation === this.generation) { clearTimeout(this.deadline); this.status(UNAVAILABLE) }
    }
  }

  sample(event: IMUEvent): void {
    if (!this.lease || event.streamId !== this.lease.streamId) return
    const a = event.accelerometer, g = event.gyroscope
    if (axesValid(a)) this.gravity = a
    if (axesValid(g) && this.gravity) {
      this.lastGyroAt = Date.now()
      this.accept('gyro',g,g.timestampUs/1e6,g.clockId)
    } else if (axesValid(a) && (!this.preferGyro || Date.now()-this.lastGyroAt>800))
      this.accept('accel',a,a.timestampUs/1e6,a.clockId)
  }

  private accept(mode: string, axes: SensorAxes, time: number, clock?: number): void {
    if (!Number.isFinite(time)) return
    if (this.mode !== mode || this.clock !== clock) {
      this.resetGesture()
      this.lastFlip = -Infinity
      this.mode = mode
      this.clock = clock
      console.info('[step-cards] head-input=' + mode)
    }
    clearTimeout(this.deadline)
    this.status(READY)
    if(this.training){this.training.sample(mode,axes);return}
    const gesture = this.learned && this.profile?.mode===mode ? this.learned.sample(axes,Date.now()/1000) : mode === 'gyro' && this.gravity ? this.detector.rotation(axes,this.gravity,time) :
      this.detector.acceleration(axes,time)
    // Opening or dismissing a preview resets the detector mid-gesture. Keep its
    // cooldown across that transition so the same shake cannot also turn a page.
    if (time < this.lastFlip) this.lastFlip = -Infinity
    if (!gesture || time - this.lastFlip < 1.2) return
    this.lastFlip = time
    this.flip(gesture === 'nod' ? 1 : -1)
  }
}
