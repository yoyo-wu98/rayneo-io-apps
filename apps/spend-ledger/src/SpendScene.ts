import {
  appContext, Button, Column, Row, Text, IMUEvent, InputEvent, UIScene, clipboard, sensors,
  speechRecognition, state, storage, type IMULease, type UI,
} from 'rapp'
import { GestureDetector, defaultGestureConfig } from './gestureDetect'
import { decide, fromClipboard, parseReceipt, relation, totals, type Decision, type Receipt, type Source } from './book'

const KEY = 'spend:book:v1'
interface Book { entries: Decision[]; ignored: string[] }
const money = (fen: number) => (fen / 100).toFixed(2)
function identity(r: Receipt): string[] {
  const prefix = r.flow + '/' + r.cents + '/'
  const keys: string[] = []
  if (r.event) keys.push(prefix + r.source + '/' + r.event)
  if (r.order) keys.push(prefix + 'order/' + r.order)
  return keys
}

export class SpendScene extends UIScene {
  private readonly heading = state('正在打开账本…')
  private readonly detail = state('')
  private readonly hint = state('')
  private readonly detector = new GestureDetector(defaultGestureConfig())
  private book: Book = { entries: [], ignored: [] }
  private queue: Receipt[] = []
  private period: 'day' | 'month' = 'day'
  private lease: IMULease | null = null
  private speechId = ''
  private alive = true
  private busy = false
  private ready = false
  private visible = false
  private generation = 0
  private cancelWait?: () => void
  private separate = false
  private readonly periodLabel = state('日 / 月')
  private gate = 0
  private timeout: ReturnType<typeof setTimeout> | undefined

  protected override onCreate(): void {
    super.onCreate()
    this.visible = appContext.isSceneVisible('glasses')
    const off = appContext.onSceneVisibilityChanged(change => {
      if (change.target !== 'glasses' || this.visible === change.visible) return
      this.visible = change.visible
      if (this.visible && this.ready) {
        this.next('可口述一笔交易，也可粘贴短信或通知')
        void this.startSensor()
      } else this.suspend()
    })
    this.container.registerSceneCleanup(() => {
      this.alive = false
      off()
      this.suspend()
    })
    void this.open()
  }
  private async open(): Promise<void> {
    try {
      const raw = await storage.get(KEY)
      if (raw != null) {
        if (typeof raw !== 'string') throw new Error('invalid book')
        const book: Book = JSON.parse(raw)
        if (!Array.isArray(book.entries) || !Array.isArray(book.ignored)) throw new Error('invalid book')
        this.book = book
      }
      if (!this.alive) return
      this.ready = true
      this.renderCurrent('可口述一笔交易，也可粘贴短信或通知')
      if (this.visible) void this.startSensor()
    } catch {
      if (this.alive) this.hint.set('账本读取失败，请重新打开')
    }
  }
  private suspend(): void {
    ++this.generation
    clearTimeout(this.timeout)
    this.cancelWait?.()
    if (this.speechId) void speechRecognition.cancel(this.speechId).catch(() => {})
    this.speechId = ''
    if (this.lease) void this.lease.stop().catch(() => {})
    this.lease = null
    this.detector.reset()
  }
  private async startSensor(): Promise<void> {
    const generation = this.generation
    try {
      const lease = await sensors.imu.start({target: 'glasses', components: ['accelerometer'], frequencyHz: 50})
      if (generation === this.generation) this.lease = lease
      else await lease.stop()
    } catch {
      if (generation === this.generation) this.hint.set('手势不可用，请检查传感器权限后重开')
    }
  }
  private renderCurrent(message: string): void {
    const item = this.queue[0]
    if (item) {
      this.heading.set(item.flow + ' ¥' + money(item.cents) + ' · ' + item.source)
      this.detail.set((item.merchant || '未识别出商家') + ' · ' + new Date(item.time).toLocaleTimeString())
      const possible = relation(item, this.book.entries) === 'possible'
      this.periodLabel.set(possible ? (this.separate ? '合并为一笔' : '另算一笔') : '日 / 月')
      this.hint.set(possible ? (this.separate ? '点头单独记一笔 · 摇头忽略' : '疑似重复 · 点头合并 · 摇头忽略') : '点头入账 · 摇头或等待 30 秒跳过')
      return
    }
    this.periodLabel.set('日 / 月')
    const t = totals(this.book.entries, new Date(), this.period)
    this.heading.set((this.period === 'day' ? '今日' : '本月') + '支出 ¥' + money(t.支出))
    this.detail.set('收入 ¥' + money(t.收入) + '　退款 ¥' + money(t.退款) + '　' + t.count + ' 笔')
    this.hint.set(message)
  }
  private next(message: string): void {
    clearTimeout(this.timeout)
    if (!this.visible || !this.alive) return
    this.separate = false
    while (this.queue.length && (relation(this.queue[0], this.book.entries) === 'same' ||
      identity(this.queue[0]).some(k => this.book.ignored.includes(k)))) {
      this.queue.shift()
      message = '已跳过重复的交易'
    }
    this.renderCurrent(message)
    if (!this.queue.length) return
    this.gate = Date.now() + 900
    this.detector.reset()
    this.timeout = setTimeout(() => {
      this.queue.shift()
      this.next('已超时，本笔未计入')
    }, 30000)
  }
  private async input(source: Source): Promise<void> {
    if (!this.visible || !this.ready || this.busy || this.queue.length) return
    const generation = this.generation
    this.busy = true
    try {
      let receipts: Receipt[]
      if (source === '语音') {
        this.hint.set('请说「我在食堂花了十八元」')
        const s = await speechRecognition.start({source: 'default', language: 'zh-CN'})
        if (generation !== this.generation) { await speechRecognition.cancel(s.sessionId); return }
        this.speechId = s.sessionId
        await new Promise<void>(resolve => {
          const timer = setTimeout(resolve, 5500)
          this.cancelWait = () => { clearTimeout(timer); resolve() }
        })
        if (generation !== this.generation) return
        const result = await speechRecognition.finish(s.sessionId)
        const parsed = parseReceipt(result.text || '', source, Date.now())
        receipts = parsed ? [parsed] : []
      } else {
        receipts = fromClipboard(await clipboard.read() || '', source, Date.now())
      }
      if (generation === this.generation) {
        this.queue = receipts
        this.next('没找到交易金额，请提供一笔人民币交易')
      }
    } catch {
      if (this.speechId) await speechRecognition.cancel(this.speechId).catch(() => {})
      if (generation === this.generation) this.hint.set(source === '语音' ? '语音不可用或未听清，请重试' : '请复制交易文本并允许读取剪贴板')
    } finally { this.cancelWait = undefined; this.speechId = ''; this.busy = false }
  }
  protected override onInputEvent(event: InputEvent): void {
    super.onInputEvent(event)
    if (!this.visible || !(event instanceof IMUEvent) || !this.lease || event.streamId !== this.lease.streamId ||
        this.busy || !this.queue.length || Date.now() < this.gate) return
    const a = event.accelerometer
    if (!a) return
    const gesture = this.detector.push(a.x, a.y, a.z, a.timestampUs / 1e6)
    if (gesture) void this.resolve(gesture)
  }
  private async resolve(gesture: 'nod' | 'shake'): Promise<void> {
    this.busy = true
    clearTimeout(this.timeout)
    const receipt = this.queue[0]
    const merge = gesture === 'nod' && !this.separate && relation(receipt, this.book.entries) === 'possible'
    const book: Book = {
      entries: merge ? this.book.entries : decide(this.book.entries, receipt, gesture),
      ignored: this.book.ignored,
    }
    if (gesture === 'shake' || merge) book.ignored = [...new Set([...book.ignored, ...identity(receipt)])].slice(-500)
    try {
      await storage.set(KEY, JSON.stringify(book))
      this.book = book
      this.queue.shift()
      if (this.alive) this.next(merge ? '已合并，本笔只统计一次' : gesture === 'nod' ? '已记入账本' : '已忽略')
    } catch {
      if (this.alive) { this.next(''); this.hint.set('保存失败，请重新确认') }
    } finally { this.busy = false }
  }
  protected override buildContent(): UI {
    return Column({align: 'center', justify: 'center'}, [
      Text({str: this.heading}).style({fontSize: 24, textColor: 0xedfff2}),
      Text({str: this.detail}).style({fontSize: 17, textColor: 0xb4dcca}),
      Text({str: this.hint}).style({fontSize: 15, textColor: 0xb4dcca}),
      Row({justify: 'center'}, [
        Button({label: '报一笔'}).onClick(() => { void this.input('语音') }),
        Button({label: '贴短信'}).onClick(() => { void this.input('短信') }),
        Button({label: '贴通知'}).onClick(() => { void this.input('通知') }),
        Button({label: this.periodLabel}).onClick(() => {
          if (!this.ready || this.busy) return
          if (this.queue.length) {
            if (relation(this.queue[0], this.book.entries) === 'possible') {
              this.separate = !this.separate
              this.renderCurrent('')
            }
            return
          }
          this.period = this.period === 'day' ? 'month' : 'day'
          this.renderCurrent('只统计点头确认过的交易')
        }),
      ]),
    ]).style({background: 0x000000})
  }
}
