/**
 * WhereIsScene.ts — 「在哪儿」物品守护主场景。
 *
 * 守护循环：7 秒一轮语音识别（onResult 流式累积 → finish 合并），
 * 每段话同时做两件事：
 *   1) 命中放置/携带句式 → 提取物品 + 语义地点，抓 GPS，存「最后提及」台账（含 15s 上下文）
 *   2) 命中查询句式 → 弹卡片：物品最后出现的时间/坐标/当时说了什么
 *
 * 交互：点按 = 物品列表；卡片中点头/点按 = 返回守护；守护中摇头 = 看列表。
 * 说明：沙箱无唤醒词 API，"自动"= app 打开期间的持续守护；真常驻待平台开放。
 */
import {
  Custom,
  IMUEvent,
  InputEvent,
  State,
  TouchEvent,
  UIScene,
  location,
  sensors,
  speechRecognition,
  state,
  type IMULease,
  type PositionFix,
  type Size,
  type UI,
  type Canvas,
} from 'rapp'
import { GestureDetector, defaultGestureConfig } from './gestureDetect'
import {
  KNOWN_WHITELIST,
  classifyUtterance,
  windowText,
  type WindowSeg,
} from './itemNlp'
import { listItems, loadItem, loadRecent, relTime, saveItem, type ItemRecord } from './itemStore'

type Mode = 'guard' | 'card' | 'list' | 'propose'

const LISTEN_WINDOW_MS = 7000
const GEO_TIMEOUT_MS = 4000
const C_BG = 0x0a0f0c
const C_TEXT = 0xe8e4d8
const C_MUTE = 0x8a9199
const C_ACCENT = 0x6ee7a8
const C_WARN = 0xffb347

@State
class WhereIsState {
  mode: Mode = 'guard'
  /** 守护页状态行（flash 消息或默认文案） */
  status = ''
  /** 最近一条识别文本（滚动显示"我在听"的证据） */
  heard = ''
  todayCount = 0
  pulse = 0
  /** 卡片载荷 */
  cardTitle = ''
  cardTime = ''
  cardWhere = ''
  cardTranscript = ''
  cardFound = true
  /** 列表载荷（每行预渲染字符串） */
  listRows: string[] = []
  /** 提议确认的新物品名 */
  pendingItem = ''
}

/** Custom 绘制上下文是深只读的 */
type WhereIsView = Omit<WhereIsState, 'listRows'> & {
  readonly listRows: readonly string[]
}
interface Seg {
  ts: number
  text: string
}

export class WhereIsScene extends UIScene {
  private readonly width = state(540)
  private readonly height = state(180)
  private readonly s = state(new WhereIsState())

  private lease: IMULease | null = null
  private readonly gestures = new GestureDetector(defaultGestureConfig())
  private guarding = false
  private alive = true
  private speechId = ''
  private pending: Omit<ItemRecord, 'lat' | 'lon' | 'accuracyM'> | null = null
  private saving = false
  private pulseTimer: ReturnType<typeof setInterval> | null = null
  private window: WindowSeg[] = []
  private readonly segMap = new Map<string, Seg>()
  private flashTimer: ReturnType<typeof setTimeout> | null = null
  /** 已注册物品（用户确认过的开放词表）+ 内置白名单 = 自动记录集合 */
  private known: string[] = [...KNOWN_WHITELIST]

  protected override onCreate(): void {
    super.onCreate()
    this.container.registerSceneCleanup(() => {
      this.alive = false
      this.guarding = false
      if (this.speechId) void speechRecognition.cancel(this.speechId).catch(() => {})
      this.stopImu()
      if (this.pulseTimer) clearInterval(this.pulseTimer)
      if (this.flashTimer) clearTimeout(this.flashTimer)
    })
    this.s.update((d) => {
      d.status = '守护中 · 说出物品自动记录'
    })
    this.pulseTimer = setInterval(() => {
      this.s.update((d) => {
        d.pulse += 1 / 30
      })
    }, 33)
    void this.bootstrap()
  }

  private async bootstrap(): Promise<void> {
    void this.startImu()
    const custom = await listItems()
    this.known = [...KNOWN_WHITELIST, ...custom]
    if (!this.alive) return
    this.s.update((d) => {
      d.todayCount = custom.length
    })
    this.guarding = true
    void this.guardLoop()
  }

  // ---------- 守护循环 ----------

  private async guardLoop(): Promise<void> {
    while (this.guarding) {
      try {
        await this.listenCycle()
      } catch (err) {
        console.error('[whereis] listen cycle failed', err)
        if (!this.alive) return
        this.flash('聆听失败，重试中…', false)
        await sleep(1500)
      }
    }
  }

  private async listenCycle(): Promise<void> {
    // 提议确认是模态：等用户点头/摇头，先不听
    if (this.s.get().mode === 'propose') {
      await sleep(1500)
      return
    }
    const caps = await speechRecognition.capabilities()
    if (!caps.available) {
      this.flash('语音识别不可用（检查麦克风权限）', false)
      await sleep(3000)
      return
    }
    this.segMap.clear()
    if (!this.alive) return
    const offResult = speechRecognition.onResult((r) => {
      if (!this.alive || (this.speechId && r.sessionId !== this.speechId)) return
      this.segMap.set(r.segmentId, { ts: Date.now(), text: r.text })
      this.s.update((d) => {
        d.heard = r.text
      })
    })
    let sessionId = ''
    try {
      const session = await speechRecognition.start({ source: 'default', language: 'zh-CN' })
      sessionId = session.sessionId
      if (!this.alive) { await speechRecognition.cancel(sessionId); return }
      this.speechId = sessionId
      await sleep(LISTEN_WINDOW_MS)
      if (!this.alive) return
      const final = await speechRecognition.finish(sessionId)
      if (!this.segMap.size && final.text) this.segMap.set('final', { ts: Date.now(), text: final.text })
    } finally {
      this.speechId = ''
      offResult()
    }
    // 处理这一轮的所有识别段
    const segs = [...this.segMap.values()].sort((a, b) => a.ts - b.ts)
    const nowSec = Date.now() / 1000
    for (const seg of segs) {
      const text = seg.text.trim()
      if (!text) continue
      this.window.push({ ts: seg.ts / 1000, text })
      const utt = classifyUtterance(text, this.known)
      if (!utt) continue
      if (utt.type === 'query') {
        await this.showCard(utt.item)
        continue
      }
      const mention = {
        name: utt.item, kind: utt.kind, placeHint: utt.placeHint, mentionTs: seg.ts,
        transcript: windowText(this.window, seg.ts / 1000),
      }
      if (utt.isNew) {
        this.pending = mention
        // 新物品：停下来等确认（守护循环本轮结束后仍会继续）
        this.proposeItem(utt.item)
        break
      } else {
        await this.recordMention(mention)
      }
    }
    // 窗口裁剪
    this.window = this.window.filter((w) => nowSec - w.ts <= 20)
  }

  private async recordMention(mention: Omit<ItemRecord, 'lat' | 'lon' | 'accuracyM'>): Promise<void> {
    const fix = await this.getGeo()
    if (!this.alive) return
    await saveItem({
      ...mention,
      lat: fix?.latitude ?? null,
      lon: fix?.longitude ?? null,
      accuracyM: fix?.accuracyMeters ?? null,
    })
    const count = (await listItems()).length
    this.s.update((d) => {
      d.todayCount = count
    })
    this.flash(`✓ 已记 ${mention.name}${mention.placeHint ? ` → ${mention.placeHint}` : ''}`, true)
  }

  private async getGeo(): Promise<PositionFix | null> {
    try {
      return await location.phone.getCurrentPosition({
        accuracy: 'balanced',
        timeoutMs: GEO_TIMEOUT_MS,
        maximumAgeMs: 60_000,
      })
    } catch {
      return null
    }
  }

  // ---------- 提议确认（开放词表新物品） ----------

  private proposeItem(item: string): void {
    this.s.update((d) => {
      d.mode = 'propose'
      d.pendingItem = item
    })
  }

  private async confirmPending(): Promise<void> {
    if (this.saving || !this.pending) return
    this.saving = true
    try {
      const item = this.pending.name
      await this.recordMention(this.pending)
      if (!this.alive) return
      if (!this.known.includes(item)) this.known.push(item)
      this.pending = null
      this.s.update((d) => { d.pendingItem = ''; d.mode = 'guard' })
    } catch { this.flash('保存失败，请再试一次', false) }
    finally { this.saving = false }
  }

  private discardPending(): void {
    if (this.saving) return
    this.pending = null
    this.s.update((d) => {
      d.pendingItem = ''
      d.mode = 'guard'
      d.status = '已忽略新物品'
    })
  }

  // ---------- 卡片 / 列表 ----------

  private async showCard(item: string): Promise<void> {
    const rec = await loadItem(item)
    this.s.update((d) => {
      d.mode = 'card'
      if (!rec) {
        d.cardFound = false
        d.cardTitle = item
        d.cardTime = '还没有记录'
        d.cardWhere = '用东西时顺口说一句'
        d.cardTranscript = '比如："我的钥匙放在包里了"'
        return
      }
      d.cardFound = true
      d.cardTitle = rec.name
      d.cardTime = `最后提及 ${relTime(rec.mentionTs)}`
      d.cardWhere = [
        rec.placeHint ? `在${rec.placeHint}` : null,
        rec.lat != null && rec.lon != null
          ? `${rec.lat.toFixed(4)},${rec.lon.toFixed(4)}${rec.accuracyM ? ` ±${Math.round(rec.accuracyM)}m` : ''}`
          : '位置未知',
      ]
        .filter(Boolean)
        .join(' · ')
      d.cardTranscript = rec.transcript || '（无上下文）'
    })
  }

  private async showList(): Promise<void> {
    const recs = await loadRecent(5)
    this.s.update((d) => {
      d.mode = 'list'
      d.listRows = recs.length
        ? recs.map((r: ItemRecord) => `${r.name} · ${relTime(r.mentionTs)}${r.placeHint ? ` · ${r.placeHint}` : ''}`)
        : ['还没有任何记录']
    })
  }

  // ---------- 交互 ----------

  protected override onInputEvent(event: InputEvent): void {
    super.onInputEvent(event)
    if (event instanceof IMUEvent) {
      const a = event.accelerometer
      if (!a) return
      const g = this.gestures.push(a.x, a.y, a.z, a.timestampUs / 1e6)
      if (g === 'nod') {
        const mode = this.s.get().mode
        if (mode === 'propose') void this.confirmPending()
        else if (mode === 'card') this.toGuard()
      } else if (g === 'shake') {
        const mode = this.s.get().mode
        if (mode === 'propose') this.discardPending()
        else if (mode === 'guard') void this.showList()
      }
      return
    }
    if (event instanceof TouchEvent && event.phase === 'start') {
      const mode = this.s.get().mode
      if (mode === 'guard') void this.showList()
      else if (mode === 'card' || mode === 'list') this.toGuard()
      // propose 模式：点按不动作，防误触——必须点头或摇头表态
    }
  }

  private toGuard(): void {
    this.s.update((d) => {
      d.mode = 'guard'
      d.status = '守护中 · 说出物品自动记录'
    })
  }

  private flash(msg: string, ok: boolean): void {
    this.s.update((d) => {
      if (d.mode === 'guard') d.status = msg
    })
    if (this.flashTimer) clearTimeout(this.flashTimer)
    this.flashTimer = setTimeout(() => {
      this.s.update((d) => {
        if (d.mode === 'guard') d.status = '守护中 · 说出物品自动记录'
      })
    }, 2200)
    void ok
  }

  private async startImu(): Promise<void> {
    try {
      const lease = await sensors.imu.start({
        target: 'glasses',
        components: ['accelerometer'],
        frequencyHz: 50,
      })
      if (!this.alive) { await lease.stop(); return }
      this.lease = lease
    } catch (err) {
      console.error('[whereis] imu start failed', err)
    }
  }

  private stopImu(): void {
    this.lease?.stop().catch(() => undefined)
    this.lease = null
  }

  protected override onResize(size: Size): void {
    super.onResize(size)
    this.width.set(size.width)
    this.height.set(size.height)
  }

  // ---------- 绘制 ----------

  protected override buildContent(): UI {
    return Custom({
      bind: this.s,
      draw: ({ canvas, rect, context: st }) => {
        const w = rect?.width ?? this.width.get()
        const h = rect?.height ?? this.height.get()
        canvas.clear(C_BG)
        if (st.mode === 'card') this.drawCard(canvas, w, h, st)
        else if (st.mode === 'list') this.drawList(canvas, w, h, st)
        else if (st.mode === 'propose') this.drawPropose(canvas, w, h, st)
        else this.drawGuard(canvas, w, h, st)
      },
      measure: () => ({ width: this.width.get(), height: this.height.get() }),
    }).style({ width: this.width, height: this.height, background: C_BG })
  }

  private center(canvas: Canvas, text: string, y: number, size: number, color: number, alpha = 1): void {
    const w = this.width.get()
    const tw = canvas.measureText(text, { fontSize: size }).width
    canvas.drawText({ color, alpha }, text, (w - tw) / 2, y, y + size * 0.8)
  }

  private drawGuard(canvas: Canvas, w: number, h: number, st: WhereIsView): void {
    // 脉动呼吸点 = "我在听"
    const r = 5 + 2.2 * Math.sin(st.pulse * 2.4)
    canvas.drawCircle({ color: C_ACCENT, alpha: 0.9 }, 20, 22, r)
    canvas.drawText({ color: C_TEXT }, st.status, 36, 12, 26)
    canvas.drawText({ color: C_MUTE, alpha: 0.8 }, `已存 ${st.todayCount} 项`, w - 92, 12, 26)
    // 最近听到的话（证明在听 + 用户自查识别质量）
    const heard = st.heard ? `听到：${st.heard.slice(0, 22)}` : '比如："我的钥匙放在包里了"'
    this.center(canvas, heard, 78, 13, C_MUTE, 0.85)
    canvas.drawText({ color: C_MUTE, alpha: 0.6 }, '点按/摇头看列表', 12, h - 22, h - 10)
    const qw = canvas.measureText('问："我钥匙在哪"', { fontSize: 12 }).width
    canvas.drawText({ color: C_MUTE, alpha: 0.6 }, '问："我钥匙在哪"', w - qw - 12, h - 22, h - 10)
  }

  private drawCard(canvas: Canvas, w: number, h: number, st: WhereIsView): void {
    const color = st.cardFound ? C_ACCENT : C_WARN
    this.center(canvas, st.cardTitle, 14, 26, color)
    this.center(canvas, st.cardTime, 52, 14, C_TEXT)
    this.center(canvas, st.cardWhere, 74, 14, st.cardFound ? C_TEXT : C_MUTE)
    // 上下文（最多两行，每行约 30 字符）
    const ctx = st.cardTranscript
    const l1 = ctx.slice(0, 30)
    const l2 = ctx.slice(30, 60)
    this.center(canvas, `“${l1}${ctx.length > 30 ? '' : '”'}`, 102, 13, C_MUTE, 0.9)
    if (l2) this.center(canvas, `${l2}”`, 122, 13, C_MUTE, 0.9)
    this.center(canvas, '点头或点按返回', h - 24, 12, C_MUTE, 0.7)
  }

  private drawList(canvas: Canvas, w: number, h: number, st: WhereIsView): void {
    void w
    this.center(canvas, '最近记录', 8, 15, C_TEXT)
    st.listRows.slice(0, 5).forEach((row, i) => {
      canvas.drawText({ color: i === 0 ? C_ACCENT : C_MUTE }, row.slice(0, 34), 16, 40 + i * 24, 54 + i * 24)
    })
    this.center(canvas, '点按返回守护', h - 20, 12, C_MUTE, 0.7)
  }

  private drawPropose(canvas: Canvas, w: number, h: number, st: WhereIsView): void {
    void w
    this.center(canvas, '新物品？', 14, 16, C_WARN)
    this.center(canvas, st.pendingItem, 44, 30, C_TEXT)
    this.center(canvas, '点头 = 记住它（本次提及一并记录）', 96, 13, C_ACCENT)
    this.center(canvas, '摇头 = 忽略', 116, 13, C_MUTE)
    this.center(canvas, '守护已暂停，等你表态', h - 20, 11, C_MUTE, 0.6)
  }
}

function sleep(ms: number): Promise<void> {
  return new Promise((resolve) => setTimeout(resolve, ms))
}
