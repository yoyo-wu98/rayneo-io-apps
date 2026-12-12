import {
  appContext, Button, Custom, Dimension, Image, IMUEvent, Lottie, lottieController, InputEvent, resources, Row,
  sensors, Stack, state, storage, Text, UIScene,
  type IMULease, type LottieController, type Size, State, type UI,
} from 'rapp'
import { PATTERNS, SPRITE_SIZE } from './eyeGymPatterns'
import { defaultGestureConfig, GestureDetector } from './gestureDetect'

import { COMPANIONS, type Companion } from './companions'
import { Locomotion } from './locomotion'
import { PoseLibrary } from './poseLibrary'
import { ringImage, RING_STEPS } from './progressRing'

const INTERVAL = 112
const FOOT = 34
const TOTAL_SECONDS = PATTERNS.reduce((sum, p) => sum + p.duration, 0)
const SEGMENT_STARTS = PATTERNS.map((_, i) => PATTERNS.slice(0, i).reduce((sum, p) => sum + p.duration, 0))
const HUD_INK = 0x2a623a
const PREFS = 'eye-gym:preferences:v1'
const label = (key: string) => resources.getString('@strings/gym_' + key)

@State
class Silhouette {
  constructor(readonly role: Companion = 'cat', readonly pose = '', readonly angle = 0, readonly loaded = false,
              readonly fromPose = pose, readonly blend = 8) {}
}

export class EyeGymScene extends UIScene {
  private readonly width = state(540)
  private readonly height = state(220)
  private readonly progress = state(ringImage(0))
  private readonly captionWidth = state(244)
  private readonly buttonWidth = state(96)
  private readonly offsetX = state(0)
  private readonly offsetY = state(0)
  private readonly tilt = state(0)
  private flight: {res: string, width: number, player: LottieController} | null = null
  private readonly flightResource = state('')
  private readonly flightReady = state(false)
  private readonly declinedTracks = new Set<string>()
  private readonly variants = PATTERNS.map(() => Math.floor(Math.random() * 3))
  private loadDeadline: ReturnType<typeof setTimeout> | null = null
  private poseDeadline?: ReturnType<typeof setTimeout>
  private poseRequest = 0
  private waitingForPoses = false
  private motion = new Locomotion()
  private readonly art = new PoseLibrary()
  private readonly sprite = state(new Silhouette())
  private readonly title = state('')
  private readonly first = state('')
  private readonly second = state('')
  private readonly third = state('')
  private readonly firstDisabled = state(false)
  private role: Companion = 'cat'
  private resting = false
  private settings = false
  private paused = false
  private done = false
  private segment = 0
  private seconds = 0
  private visible = false
  private closed = false
  private lastTick = 0
  private timer: ReturnType<typeof setInterval> | null = null
  private lease: IMULease | null = null
  private imuEpoch = 0
  private detector = new GestureDetector(defaultGestureConfig())
  private lastAdvance = -Infinity
  private preferenceRevision = 0
  private saves = Promise.resolve()

  protected override onCreate(): void {
    super.onCreate()
    this.visible = appContext.isSceneVisible('glasses')
    const offVisible = appContext.onSceneVisibilityChanged(change => {
      if (change.target !== 'glasses' || this.visible === change.visible) return
      if (this.timer !== null) this.tick()
      this.visible = change.visible
      if (!this.visible && this.settings) {
        this.settings = false
        this.refresh()
      }
      this.syncClock()
      this.syncSensor()
    })
    const offStopped = sensors.imu.onStopped(event => {
      if (event.streamId !== this.lease?.streamId) return
      this.lease = null
      this.refreshTitle()
    })
    this.container.registerSceneCleanup(() => {
      this.closed = true
      this.clearDeadline()
      clearTimeout(this.poseDeadline)
      offVisible()
      offStopped()
      this.stopClock()
      this.syncSensor()
    })
    this.loadArt()
    void this.restore()
    this.refresh()
    this.syncClock()
    this.syncSensor()
  }

  private async restore(): Promise<void> {
    try {
      const value = await storage.get(PREFS)
      if (this.closed || this.preferenceRevision || typeof value !== 'string') return
      const prefs = JSON.parse(value)
      const role = prefs?.role === 'shiba' ? 'hound' : prefs?.role
      if (COMPANIONS.includes(role) && this.role !== role) { this.role = role; this.loadArt() }
      this.resting = prefs?.resting === true
      this.refresh()
    } catch { /* First run and unavailable storage both use the current settings. */ }
  }

  private loadArt(): void {
    const role = this.role
    const request = ++this.poseRequest
    clearTimeout(this.poseDeadline)
    this.waitingForPoses = !this.art.ready(role)
    this.syncClock()
    if (!this.waitingForPoses) return
    const resume = (reason?: string) => {
      if (this.closed || request !== this.poseRequest) return
      clearTimeout(this.poseDeadline)
      if (reason && this.waitingForPoses) console.warn('[eye-gym] pose fallback', role, reason)
      this.waitingForPoses = false
      this.position()
      this.syncClock()
    }
    // Keep the embedded silhouette moving even if the host never resolves the file read.
    this.poseDeadline = setTimeout(() => resume('timeout'), 6000)
    void this.art.load(role).then(() => resume(), () => resume('read failed'))
  }

  private save(): void {
    this.preferenceRevision++
    const snapshot = JSON.stringify({role: this.role, resting: this.resting})
    this.saves = this.saves.then(() => storage.set(PREFS, snapshot)).then(() => {}, () => {})
  }

  private syncSensor(): void {
    const epoch = ++this.imuEpoch
    const previous = this.lease
    this.lease = null
    this.detector = new GestureDetector(defaultGestureConfig())
    if (previous) void previous.stop().catch(() => {})
    if (this.closed || !this.visible || this.done || this.settings) return
    void sensors.imu.start({target: 'glasses', components: ['accelerometer'], frequencyHz: 25})
      .then(async lease => {
        if (epoch !== this.imuEpoch) { await lease.stop(); return }
        this.lease = lease
        this.refreshTitle()
      }).catch(() => {})
  }

  protected override onInputEvent(event: InputEvent): void {
    super.onInputEvent(event)
    if (this.closed || !this.visible) return
    if (this.settings || this.done) return
    if (!(event instanceof IMUEvent) || !this.lease || event.streamId !== this.lease.streamId) return
    const a = event.accelerometer
    if (!a) return
    const gesture = this.detector.push(a.x, a.y, a.z, a.timestampUs / 1e6)
    if (gesture === 'nod' && Date.now() - this.lastAdvance >= 1200) this.advance()
    if (gesture === 'shake') this.togglePause()
  }

  protected override onResize(size: Size): void {
    super.onResize(size)
    this.width.set(size.width)
    this.height.set(size.height)
    const button = Math.min(100, Math.floor(size.width * 0.18))
    this.buttonWidth.set(button)
    this.captionWidth.set(Math.max(1, size.width - 3 * button - 8))
    this.position()
  }

  private stopClock(): void {
    if (this.timer !== null) clearInterval(this.timer)
    this.timer = null
  }

  private clearDeadline(): void {
    if (this.loadDeadline !== null) clearTimeout(this.loadDeadline)
    this.loadDeadline = null
  }

  private chooseFlight(): void {
    const key = PATTERNS[this.segment].key
    const res = '@plane-flight/' + key + '-' + this.variants[this.segment] + '.json'
    const eligible = this.role === 'plane' && !this.resting && !this.settings && !this.done && !this.declinedTracks.has(res)
    const current = this.flight
    if ((eligible && current?.res === res) || (!eligible && !current)) return
    this.clearDeadline()
    this.flightReady.set(false)
    this.flight = null
    this.flightResource.set('')
    if (!eligible) return
    const track = {res, width: key === 'circle' ? 260 : 540, player: lottieController()}
    this.flight = track
    this.flightResource.set(res)
    this.loadDeadline = setTimeout(() => this.unavailable(track), 12000)
  }

  private unavailable(track: {res: string, player: LottieController}): void {
    if (this.closed || this.flight?.player !== track.player) return
    this.clearDeadline()
    this.declinedTracks.add(track.res)
    this.flightReady.set(false)
    this.flight = null
    this.flightResource.set('')
    this.position()
  }

  private syncFlight(): void {
    const track = this.flight
    if (!track || !this.flightReady.get()) return
    if (!this.visible || this.paused || this.done || this.settings || this.closed) track.player.pause()
    else track.player.play()
  }

  private syncClock(): void {
    this.syncFlight()
    if (!this.visible || this.paused || this.done || this.settings || this.closed || (this.waitingForPoses && !this.flightReady.get())) {
      this.stopClock()
    } else if (this.timer === null) {
      this.lastTick = Date.now()
      this.timer = setInterval(() => this.tick(), INTERVAL)
    }
  }

  private tick(): void {
    const now = Date.now()
    const elapsed = Math.max(0, now - this.lastTick) / 1000
    const previousSecond = Math.floor(this.seconds)
    const previousSegment = this.segment
    this.seconds += elapsed
    this.lastTick = now
    while (this.seconds >= PATTERNS[this.segment].duration) {
      this.seconds -= PATTERNS[this.segment].duration
      this.lastAdvance = now
      if (this.segment === PATTERNS.length - 1) { this.finish(); return }
      this.segment++
    }
    if (previousSegment !== this.segment) this.chooseFlight()
    if (!this.flightReady.get()) this.position(elapsed)
    this.refreshProgress()
    if (previousSecond !== Math.floor(this.seconds) || previousSegment !== this.segment) this.refreshTitle()
  }

  private position(dt = 0): void {
    const previous = this.sprite.get()
    if (this.settings || this.done) {
      if (previous.role !== this.role) {
        this.tilt.set(0)
        this.sprite.set(new Silhouette(this.role, '', 0, this.art.ready(this.role)))
      }
      return
    }
    const pose = this.motion.render(this.role, this.segment, this.seconds, dt, this.width.get(), Math.max(SPRITE_SIZE, this.height.get() - FOOT), this.resting)
    const {x, tilt} = pose
    const y = pose.y - Math.min(FOOT, this.height.get()) / 2
    if (this.offsetX.get() !== x) this.offsetX.set(x)
    if (this.offsetY.get() !== y) this.offsetY.set(y)
    if (this.tilt.get() !== tilt) this.tilt.set(tilt)
    const loaded = this.art.ready(this.role)
    if (previous.role !== this.role || previous.pose !== pose.pose || previous.angle !== pose.angle || previous.loaded !== loaded ||
        previous.fromPose !== pose.fromPose || previous.blend !== pose.blend)
      this.sprite.set(new Silhouette(this.role, pose.pose, pose.angle, loaded, pose.fromPose, pose.blend))
  }

  private refreshProgress(): void {
    const before = SEGMENT_STARTS[this.segment]
    const steps = this.done ? RING_STEPS : Math.floor(RING_STEPS * (before + this.seconds) / TOTAL_SECONDS)
    const resource = ringImage(steps)
    if (this.progress.get() !== resource) this.progress.set(resource)
  }

  private refreshTitle(): void {
    const pat = PATTERNS[this.segment]
    const mode = this.resting ? 'rest' : 'glide'
    let title: string
    if (this.settings) title = label(this.role) + '　·　' + label(mode)
    else if (this.done) title = label('done')
    else {
      const time = Math.max(0, Math.ceil(pat.duration - this.seconds)) + 's'
      const hint = this.paused ? label('paused') : ''
      title = (this.segment + 1) + '/' + PATTERNS.length + '　' + label(pat.key) + '　' + time + (hint ? '　' + hint : '')
    }
    if (this.title.get() !== title) this.title.set(title)
  }

  private refresh(): void {
    this.chooseFlight()
    this.refreshProgress()
    this.first.set(label(this.settings ? 'change' : this.paused ? 'resume' : 'pause'))
    this.second.set(label(this.settings ? this.resting ? 'to_glide' : 'to_rest' : this.done ? 'restart' : 'skip'))
    this.third.set(label(this.settings ? 'back' : 'settings'))
    this.firstDisabled.set(this.done && !this.settings)
    this.refreshTitle()
    this.position()
  }

  private togglePause(): void {
    if (this.done) return
    if (this.timer !== null) this.tick()
    if (this.done) return
    this.paused = !this.paused
    this.refresh()
    this.syncClock()
  }

  private finish(): void {
    this.done = true
    this.seconds = 0
    this.paused = false
    this.stopClock()
    this.syncSensor()
    this.refresh()
  }

  private advance(): void {
    this.lastAdvance = Date.now()
    this.lastTick = this.lastAdvance
    this.seconds = 0
    if (this.done) {
      this.done = false
      this.motion = new Locomotion()
      PATTERNS.forEach((_, i) => { this.variants[i] = Math.floor(Math.random() * 3) })
      this.segment = 0
      this.syncSensor()
    } else if (this.segment === PATTERNS.length - 1) {
      this.finish()
      return
    } else {
      this.segment++
    }
    this.refresh()
    this.syncClock()
  }

  private toggleSettings(): void {
    if (this.timer !== null) this.tick()
    this.settings = !this.settings
    this.refresh()
    this.syncClock()
    this.syncSensor()
  }

  protected override buildContent(): UI {
    const action = (str: State<string>, run: () => void, disabled?: State<boolean>) =>
      Button({label: str, disabled}).style({width: this.buttonWidth, height: 32, fontSize: 18, textColor: HUD_INK,
        background: {normal: 0x000000, focused: '@focus.png', disabled: 0x000000}}).onClick(run)
    const track = this.flightResource.get() ? this.flight : null
    return Stack({gravity: 'center'}, [
      track ? Lottie({res: track.res, controller: track.player, autoplay: false, loop: false, fit: 'fill'})
        .style({width: Dimension.percent(track.width / 540), height: Dimension.percent(186 / 220), translateY: -FOOT / 2})
        .onEvent('lottieReady', () => {
          if (this.closed || this.flightReady.get() || this.flight?.player !== track.player) return
          this.clearDeadline()
          track.player.seek(this.seconds / PATTERNS[this.segment].duration)
          this.flightReady.set(true)
          this.syncClock()
        }).onEvent('lottieError', () => this.unavailable(track)) : Stack({}, []),
      this.flightReady.get() ? Stack({}, []) : Stack({gravity: 'center'}, [
        Custom({bind: this.sprite, draw: ({canvas, rect, context}) => {
          this.art.draw(canvas, context.role, context.pose, context.angle, context.fromPose, context.blend, rect?.x ?? 0, rect?.y ?? 0)
        }}).style({width: SPRITE_SIZE, height: SPRITE_SIZE}),
      ]).style({width: SPRITE_SIZE, height: SPRITE_SIZE})
        .animate({translateX: this.offsetX, translateY: this.offsetY, rotation: this.tilt}, {duration: INTERVAL, easing: 'linear'}),
      Image({res: this.progress, fit: 'fill'}).style({width: 32, height: 26, layoutGravity: 'topStart'}),
      Row({justify: 'center', align: 'center'}, [
        Text({str: this.title, gravity: 'center', maxLines: 1}).style({
          height: 32, width: this.captionWidth, fontSize: 18, textColor: HUD_INK,
        }),
        action(this.first, () => {
          if (!this.settings) { this.togglePause(); return }
          this.role = COMPANIONS[(COMPANIONS.indexOf(this.role) + 1) % COMPANIONS.length]
          this.loadArt()
          this.refresh()
          this.save()
        }, this.firstDisabled),
        action(this.second, () => {
          if (!this.settings) { this.advance(); return }
          this.resting = !this.resting
          this.refresh()
          this.save()
        }),
        action(this.third, () => this.toggleSettings()),
      ]).style({height: FOOT, layoutGravity: 'bottomCenter'}),
    ]).style({width: this.width, height: this.height, background: 0x000000})
  }
}
