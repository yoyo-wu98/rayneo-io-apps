import {
  appContext, Button, Column, Custom, IMUEvent, InputEvent, resources, Row, sensors, State, state,
  TouchEvent, UIScene, type Canvas, type IMULease, type Size, type UI,
} from 'rapp'
import { LEVELS, MotionFilter } from './motionFilter'
import { drawDotField, SIDE_BAND } from './cueRenderer'
import { paginate, wrapArticle, type Page } from './readerContent'

const BAR_HEIGHT = 34
const LINE_HEIGHT = 30
const FONT = { fontSize: 18 }

@State
class ReaderFrame {
  constructor(public page: number = 0) {}
  x = 0
  y = 0
  intensity = 0
}

export class MotionCuesScene extends UIScene {
  private readonly width = state(540)
  private readonly canvasHeight = state(180 - BAR_HEIGHT)
  private readonly frame = state(new ReaderFrame())
  private readonly reading = state(false)
  private readonly levelLabel = state('提示点 · 弱')
  private readonly filter = new MotionFilter()
  private level = 1
  private homeLevel = 1
  private lease?: IMULease
  private visible = false
  private generation = 0
  private sensorError = false
  private article = ''
  private pages: Page[] = []
  private layout = ''

  protected override onCreate(): void {
    super.onCreate()
    this.article = [1, 2, 3].map(i => resources.getString('@strings/reader_article_' + i)).join('\n')
    this.visible = appContext.isSceneVisible('glasses')
    const off = appContext.onSceneVisibilityChanged(change => {
      if (change.target !== 'glasses' || change.visible === this.visible) return
      this.visible = change.visible
      this.syncSensor()
    })
    const stopped = sensors.imu.onStopped(event => {
      if (!this.lease || event.streamId !== this.lease.streamId) return
      this.lease = undefined
      this.sensorError = true
      this.resetOffset()
    })
    this.container.registerSceneCleanup(() => {
      off()
      stopped()
      this.visible = false
      this.syncSensor()
    })
    this.syncSensor()
  }

  private syncSensor(): void {
    const generation = ++this.generation
    if (this.lease) void this.lease.stop().catch(() => {})
    this.lease = undefined
    if (!this.visible) return
    this.sensorError = false
    this.resetOffset()
    if (!this.level) return
    void sensors.imu.start({ target: 'glasses', components: ['accelerometer'], frequencyHz: 50 })
      .then(lease => {
        if (generation === this.generation) this.lease = lease
        else void lease.stop().catch(() => {})
      }).catch(() => {
        if (generation !== this.generation) return
        this.sensorError = true
        this.resetOffset()
      })
  }

  private resetOffset(): void {
    this.filter.reset()
    this.frame.set(new ReaderFrame(this.frame.get().page))
    this.levelLabel.set(this.sensorError ? '重试传感器' : '提示点 · ' + LEVELS[this.level].label)
  }

  protected override onResize(size: Size): void {
    super.onResize(size)
    this.width.set(size.width)
    this.canvasHeight.set(Math.max(1, size.height - BAR_HEIGHT))
  }

  protected override onInputEvent(event: InputEvent): void {
    super.onInputEvent(event)
    if (!this.visible) return
    if (event instanceof IMUEvent) {
      const a = event.accelerometer
      if (!this.lease || event.streamId !== this.lease.streamId || !a || ![a.x,a.y,a.z].every(Number.isFinite)) return
      const { x, y } = this.filter.push(a.x, a.y, a.z)
      const intensity = this.filter.getIntensity()
      this.frame.update(d => { d.x = x; d.y = y; d.intensity = intensity })
    } else if (event instanceof TouchEvent && event.phase === 'start') {
      // Let the SDK dispatch bottom-row taps once through the focused button.
      if (event.y >= this.canvasHeight.get()) return
      const x = event.x / this.width.get()
      if (x < .25 && !this.reading.get()) this.toggleReader()
      else if (this.reading.get() && (x < .25 || x > .75)) this.turn(x < .25 ? -1 : 1)
      else this.cycleLevel()
    }
  }

  private toggleReader(): void {
    const entering = !this.reading.get()
    this.reading.set(entering)
    if (entering) this.homeLevel = this.level
    this.setLevel(entering ? Math.max(1, this.level) : this.homeLevel)
  }

  private cycleLevel(): void {
    if (this.sensorError) { this.syncSensor(); return }
    const minimum = this.reading.get() ? 1 : 0
    this.setLevel(this.level === LEVELS.length - 1 ? minimum : this.level + 1)
  }

  private setLevel(level: number): void {
    const leaseChanged = Boolean(this.level) !== Boolean(level)
    this.level = level
    if (leaseChanged) this.syncSensor()
    else this.resetOffset()
  }

  private turn(delta: number): void {
    if (!this.pages.length) return
    // Page navigation must repaint even when the glasses send no motion samples.
    const total = this.pages.length
    this.frame.update(d => {
      d.page = (Math.min(d.page, total - 1) + delta + total) % total
    })
  }

  private drawArticle(canvas: Canvas, width: number, height: number, index: number): void {
    const layout = width + '/' + height
    if (layout !== this.layout) {
      const lines = wrapArticle(canvas, this.article, Math.max(1, width - 2 * SIDE_BAND), FONT)
      const perPage = Math.max(1, Math.floor((height - 20) / LINE_HEIGHT))
      this.pages = paginate(lines, perPage)
      this.layout = layout
    }
    const page = Math.min(index, this.pages.length - 1)
    const lines = this.pages[page].lines
    const top = (height - 20 - lines.length * LINE_HEIGHT) / 2 + 4
    lines.forEach((line, i) => {
      const y = top + i * LINE_HEIGHT
      canvas.drawText({color: 0xe8e4d8}, line, SIDE_BAND, y, y + FONT.fontSize * .8)
    })
    const meta = (page + 1) + '/' + this.pages.length
    const x = (width - canvas.measureText(meta, {fontSize: 14}).width) / 2
    canvas.drawText({color: 0x8a9199}, meta, x, height - 18, height - 7)
  }

  protected override buildContent(): UI {
    return Column({align:'center'}, [
      Custom({
        bind: this.frame,
        measure: () => ({width: this.width.get(), height: this.canvasHeight.get()}),
        draw: ({ canvas, rect, context }) => {
          const width = rect?.width ?? this.width.get()
          const height = rect?.height ?? this.canvasHeight.get()
          canvas.clear(0x000000)
          if (this.reading.get()) this.drawArticle(canvas, width, height, context.page)
          if (!this.sensorError) drawDotField(canvas, {
            width, height, offset: context, intensity: context.intensity, levelFactor: LEVELS[this.level].factor,
          })
        },
      }).style({width: this.width, height: this.canvasHeight}),
      this.reading.get() ? Row({justify: 'center'}, [
        Button({label:'返回'}).onClick(() => this.toggleReader()),
        Button({label:'上一页'}).onClick(() => this.turn(-1)),
        Button({label:'下一页'}).onClick(() => this.turn(1)),
        Button({label: this.levelLabel}).onClick(() => this.cycleLevel()),
      ]).style({height: BAR_HEIGHT}) : Row({justify: 'center'}, [
        Button({label:'阅读短文'}).onClick(() => this.toggleReader()),
        Button({label: this.levelLabel}).onClick(() => this.cycleLevel()),
      ]).style({height: BAR_HEIGHT}),
    ]).style({width:this.width, background:0x000000})
  }
}
