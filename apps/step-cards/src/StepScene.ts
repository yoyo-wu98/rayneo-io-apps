import {
  appContext, Button, clipboard, Column, Dimension, IMUEvent, InputEvent, Row,
  sensors, state, storage, Text, UIScene, type IMULease, type UI,
} from 'rapp'
import { defaultGestureConfig, GestureDetector } from './gestureDetect'
import { currentFlow, freshBook, parseFlow, restoreBook, type Flow, type FlowId, type Notebook } from './flows'

const KEY = 'step-cards:v1'
const WIDTH = Dimension.percent(1)
type Page = 'card' | 'library' | 'preview'

export class StepScene extends UIScene {
  private book = freshBook()
  private ready = false
  private busy = false
  private closed = false
  private visible = false
  private readonly page = state<Page>('card')
  private readonly heading = state('步骤卡')
  private readonly body = state('正在读取进度…')
  private readonly hint = state('')
  private readonly advanceLabel = state('下一步')
  private readonly backDisabled = state(true)
  private readonly noCustom = state(true)
  private readonly customLabel = state('我的流程')
  private preview: Flow | null = null
  private lease: IMULease | null = null
  private imuEpoch = 0
  private detector = new GestureDetector(defaultGestureConfig())

  protected override onCreate(): void {
    super.onCreate()
    this.visible = appContext.isSceneVisible('glasses')
    const offVisibility = appContext.onSceneVisibilityChanged(change => {
      if (change.target !== 'glasses') return
      this.visible = change.visible
      this.stopImu()
      if (this.ready && this.visible) void this.startImu()
    })
    const offStopped = sensors.imu.onStopped(event => {
      if (this.lease?.streamId !== event.streamId) return
      this.lease = null
      this.render()
    })
    this.container.registerSceneCleanup(() => {
      this.closed = true
      offVisibility()
      offStopped()
      this.stopImu()
    })
    void this.open()
  }

  private async open(): Promise<void> {
    try {
      const saved = await storage.get(KEY)
      if (this.closed) return
      this.book = restoreBook(saved)
      this.ready = true
      this.render()
      if (this.visible) void this.startImu()
    } catch {
      if (!this.closed) this.body.set('进度读取失败，请重新打开步骤卡。')
    }
  }

  private async startImu(): Promise<void> {
    const epoch = ++this.imuEpoch
    try {
      const lease = await sensors.imu.start({target: 'glasses', components: ['accelerometer'], frequencyHz: 50})
      if (epoch !== this.imuEpoch) { await lease.stop(); return }
      this.lease = lease
    } catch { /* Buttons remain available when the user declines the sensor permission. */ }
    if (!this.closed && epoch === this.imuEpoch) this.render()
  }

  private stopImu(): void {
    this.imuEpoch++
    const lease = this.lease
    this.lease = null
    this.detector = new GestureDetector(defaultGestureConfig())
    if (lease) void lease.stop().catch(() => {})
  }

  private render(): void {
    if (!this.ready) return
    this.customLabel.set(this.book.custom?.title ?? '我的流程')
    this.noCustom.set(!this.book.custom)
    const page = this.page.get()
    if (page === 'library') {
      this.heading.set('选择流程')
      this.hint.set('导入文本：每行一步，首行可写 # 标题')
      return
    }
    if (page === 'preview' && this.preview) {
      this.heading.set('导入 · ' + this.preview.title + ' · ' + this.preview.steps.length + ' 步')
      this.body.set(this.preview.steps[0])
      this.hint.set(this.book.custom ? '使用后替换上次导入的流程和进度' : '使用后从第一步开始')
      return
    }
    const flow = currentFlow(this.book)
    const index = this.book.positions[this.book.active]
    const done = index === flow.steps.length
    this.heading.set(flow.title + '　' + (done ? '已完成' : (index + 1) + ' / ' + flow.steps.length))
    this.body.set(done ? '整套流程已完成。' : flow.steps[index])
    this.advanceLabel.set(done ? '重新开始' : index === flow.steps.length - 1 ? '完成' : '下一步')
    this.backDisabled.set(index === 0)
    this.hint.set(done ? '可以回看最后一步' : this.lease ? '点头前进　摇头回看' : '使用下方按键翻步')
  }

  private show(page: Page): void {
    if (!this.ready || this.busy) return
    this.page.set(page)
    this.detector = new GestureDetector(defaultGestureConfig())
    this.render()
  }

  // Only publish the new step after the matching snapshot is durable.
  private async save(next: Notebook): Promise<void> {
    if (this.busy || !this.ready || this.closed) return
    this.busy = true
    try {
      await storage.set(KEY, JSON.stringify(next))
      if (this.closed) return
      this.book = next
      this.preview = null
      this.page.set('card')
      this.render()
    } catch {
      if (!this.closed) this.hint.set('保存失败，进度保留在原处，请重试')
    } finally { this.busy = false }
  }

  private move(delta: -1 | 1, restart = false): void {
    if (!this.ready || this.busy || this.page.get() !== 'card') return
    const {active, positions} = this.book
    const length = currentFlow(this.book).steps.length
    const current = positions[active]
    const next = restart && current === length ? 0 : Math.max(0, Math.min(length, current + delta))
    if (next !== current) void this.save({...this.book, positions: {...positions, [active]: next}})
  }

  private select(id: FlowId): void {
    if (id === 'custom' && !this.book.custom) return
    void this.save({...this.book, active: id})
  }

  private async importText(): Promise<void> {
    if (this.busy || !this.ready) return
    this.busy = true
    try {
      const text = await clipboard.read()
      if (this.closed) return
      if (!text?.trim()) { this.hint.set('请先在手机复制流程，每行一步'); return }
      try { this.preview = parseFlow(text) }
      catch (err) { this.hint.set((err as Error).message); return }
      this.page.set('preview')
      this.render()
    } catch {
      if (!this.closed) this.hint.set('无法读取剪贴板，请检查宿主授权')
    } finally { this.busy = false }
  }

  private usePreview(): void {
    if (this.preview) void this.save({...this.book, active: 'custom', custom: this.preview,
      positions: {...this.book.positions, custom: 0}})
  }

  protected override onInputEvent(event: InputEvent): void {
    super.onInputEvent(event)
    if (!(event instanceof IMUEvent) || !this.lease || !this.visible || this.busy ||
        this.page.get() !== 'card' || event.streamId !== this.lease.streamId) return
    const a = event.accelerometer
    if (!a) return
    const gesture = this.detector.push(a.x, a.y, a.z, a.timestampUs / 1e6)
    if (gesture) this.move(gesture === 'nod' ? 1 : -1)
  }

  protected override buildContent(): UI {
    return Column({justify: 'center', align: 'center'}, [
      Text({str: this.heading}).style({fontSize: 16, textColor: 0xa0d9b8, height: 24}),
      this.page.get() === 'library'
        ? Column({align: 'center'}, [
            Row({justify: 'center'}, [
              Button({label: '纸桥试验'}).style({height: 36}).onClick(() => this.select('lab')),
              Button({label: '燕麦杯'}).style({height: 36}).onClick(() => this.select('kitchen')),
            ]),
            Button({label: this.customLabel, disabled: this.noCustom}).style({height: 36}).onClick(() => this.select('custom')),
          ])
        : Text({str: this.body, maxLines: 3, gravity: 'center'}).style({
            width: WIDTH, height: 78, fontSize: 21, textColor: 0xf3fff6,
          }),
      Text({str: this.hint, maxLines: 1}).style({height: 22, fontSize: 14, textColor: 0xa5bcad}),
      this.page.get() === 'card'
        ? Row({justify: 'center'}, [
            Button({label: '上一步', disabled: this.backDisabled}).style({height: 36}).onClick(() => this.move(-1)),
            Button({label: this.advanceLabel}).style({height: 36}).onClick(() => this.move(1, true)),
            Button({label: '选流程'}).style({height: 36}).onClick(() => this.show('library')),
          ])
        : this.page.get() === 'preview'
        ? Row({justify: 'center'}, [
            Button({label: '使用此流程'}).style({height: 36}).onClick(() => this.usePreview()),
            Button({label: '取消'}).style({height: 36}).onClick(() => this.show('library')),
          ])
        : Row({justify: 'center'}, [
            Button({label: '导入文本'}).style({height: 36}).onClick(() => { void this.importText() }),
            Button({label: '返回当前步骤'}).style({height: 36}).onClick(() => this.show('card')),
          ]),
    ]).style({width: WIDTH, height: Dimension.percent(1), background: 0x000000})
  }
}
