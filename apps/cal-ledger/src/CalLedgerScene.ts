/**
 * CalLedgerScene.ts — 热量账本主场景。
 *
 * 加减法：当日可用预算 = 示例日预算 + 已记录的运动消耗 − 已记录的摄入量。
 * 核心交互：确认弹框用「点头=记录 / 摇头=忽略」，点按亦可（左缘/右缘调整人数均分）。
 *
 * 主页分区：左 1/3 语音记餐 · 中 1/3 撤销 · 右 1/3 记运动 150 kcal
 * 无 API key 时大模型调用自动跳过，使用本地菜表估算。
 */
import {
  appContext,
  Custom,
  IMUEvent,
  InputEvent,
  State,
  TouchEvent,
  UIScene,
  sensors,
  speechRecognition,
  state,
  storage,
  type IMULease,
  type Size,
  type UI,
  type Canvas,
} from 'rapp'
import { GestureDetector, defaultGestureConfig } from './gestureDetect'
import { estimateLocally } from './nutrition'
import { DEFAULT_CONFIG, estimateWithLLM, type LLMConfig } from './llmClient'
import {
  EXERCISE_QUICK,
  appendExercise,
  appendMeal,
  loadDay,
  summarize,
  todayKey,
  undoLast,
  type DayLedger,
} from './ledger'

type Mode = 'home' | 'listening' | 'confirm' | 'flash'

const IMU_HZ = 50
const LISTEN_TIMEOUT_MS = 9000
const FLASH_MS = 1700
const C_BG = 0x0b0e14
const C_TEXT = 0xe8e4d8
const C_MUTE = 0x8a9199
const C_INTAKE = 0xffa25e
const C_BURN = 0x7cfc66
const C_GAP = 0xff6b6b
const C_OK = 0x7cfc66

@State
class LedgerState {
  mode: Mode = 'home'
  intake = 0
  burn = 0
  gap = 0
  flash = ''
  flashOk = true
  /** 语音识别原文 */
  heard = ''
  /** 确认弹框载荷（State 只收纯数据，用平行数组） */
  cNames: string[] = []
  cGrams: number[] = []
  cKcals: number[] = []
  cPeople = 1
  cTotal = 0
  cPer = 0
  cLow = false
  /** 聆听动画相位 */
  anim = 0
  gestureMsg = ''
}

/** Custom 绘制上下文是深只读的，给绘制函数一个只读视图类型 */
type LedgerView = Omit<LedgerState, 'cNames' | 'cGrams' | 'cKcals'> & {
  readonly cNames: readonly string[]
  readonly cGrams: readonly number[]
  readonly cKcals: readonly number[]
}

export class CalLedgerScene extends UIScene {
  private readonly width = state(540)
  private readonly height = state(180)
  private readonly s = state(new LedgerState())

  private lease: IMULease | null = null
  private readonly gestures = new GestureDetector(defaultGestureConfig())
  private llmCfg: LLMConfig = DEFAULT_CONFIG
  private flashTimer: ReturnType<typeof setTimeout> | null = null
  private alive = true
  private sessionId = ''
  private saving = false
  private animTimer: ReturnType<typeof setInterval> | null = null
  private listening = false
  private visible = false
  private generation = 0
  private cancelWait?: () => void

  protected override onCreate(): void {
    super.onCreate()
    const off = appContext.onSceneVisibilityChanged(change => {
      if (change.target === 'glasses') this.setVisible(change.visible)
    })
    this.container.registerSceneCleanup(() => {
      off()
      this.alive = false
      this.setVisible(false)
      if (this.flashTimer) clearTimeout(this.flashTimer)
    })
    this.setVisible(appContext.isSceneVisible('glasses'))
  }

  private setVisible(visible: boolean): void {
    if (this.visible === visible) return
    this.visible = visible
    const generation = ++this.generation
    this.gestures.reset()
    if (!visible) {
      this.stopImu()
      this.cancelWait?.()
      if (this.sessionId) void speechRecognition.cancel(this.sessionId).catch(() => {})
      if (this.animTimer) clearInterval(this.animTimer)
      return
    }
    if (this.s.get().mode === 'listening') this.s.update(d => { d.mode = 'home' })
    this.animTimer = setInterval(() => {
      if (this.s.get().mode === 'listening') {
        this.s.update((d) => {
          d.anim += 1 / 30
        })
      }
    }, 33)
    void this.bootstrap(generation)
  }

  private async bootstrap(generation: number): Promise<void> {
    await this.reload()
    const cfg = await storageGetLLM()
    if (cfg) this.llmCfg = cfg
    if (generation === this.generation) void this.startImu(generation)
  }

  private async reload(): Promise<void> {
    const day = await loadDay(todayKey())
    const sum = summarize(day)
    this.s.update((d) => {
      d.intake = sum.intake
      d.burn = sum.burn
      d.gap = sum.gap
    })
  }

  protected override onResize(size: Size): void {
    super.onResize(size)
    this.width.set(size.width)
    this.height.set(size.height)
  }

  protected override onInputEvent(event: InputEvent): void {
    super.onInputEvent(event)
    if (!this.visible) return
    if (event instanceof IMUEvent) {
      if (event.streamId !== this.lease?.streamId) return
      const a = event.accelerometer
      if (!a) return
      const g = this.gestures.push(a.x, a.y, a.z, a.timestampUs / 1e6)
      if (g) this.onGesture(g)
      return
    }
    if (event instanceof TouchEvent && event.phase === 'start') {
      this.onTap(event.x)
    }
  }

  private onGesture(g: 'nod' | 'shake'): void {
    if (this.saving) return
    const mode = this.s.get().mode
    if (mode === 'confirm') {
      if (g === 'nod') void this.saveOnce(() => this.commitConfirm())
      else void this.discardConfirm('这餐未记录')
    } else if (mode === 'home') {
      if (g === 'nod') void this.startListening()
      else void this.saveOnce(() => this.doUndo())
    }
  }

  private onTap(x: number): void {
    if (this.saving) return
    const st = this.s.get()
    const w = this.width.get()
    if (st.mode === 'confirm') {
      if (x < w * 0.12) this.adjustPeople(-1)
      else if (x > w * 0.88) this.adjustPeople(1)
      else void this.saveOnce(() => this.commitConfirm())
      return
    }
    if (st.mode !== 'home') return
    if (x < w / 3) void this.startListening()
    else if (x < (w * 2) / 3) void this.saveOnce(() => this.doUndo())
    else void this.saveOnce(() => this.doExercise())
  }

  // ---------- 记餐 ----------

  private async startListening(): Promise<void> {
    if (this.listening) return
    this.listening = true
    const generation = this.generation
    this.s.update((d) => {
      d.mode = 'listening'
      d.heard = ''
      d.gestureMsg = '请说：我吃了番茄炒蛋和米饭'
    })
    let text = ''
    try {
      const session = await speechRecognition.start({ source: 'default', language: 'zh-CN' })
      if (generation !== this.generation) { await speechRecognition.cancel(session.sessionId); return }
      this.sessionId = session.sessionId
      await new Promise<void>(resolve => {
        const timer = setTimeout(resolve, LISTEN_TIMEOUT_MS)
        this.cancelWait = () => { clearTimeout(timer); resolve() }
      })
      if (generation !== this.generation) return
      text = (await speechRecognition.finish(session.sessionId)).text ?? ''
    } catch {
      if (this.sessionId) await speechRecognition.cancel(this.sessionId).catch(() => {})
    } finally {
      this.sessionId = ''
      this.cancelWait = undefined
      this.listening = false
    }
    if (generation !== this.generation) return
    if (!text.trim()) return this.toFlash('没听清菜名，请再说一次', false)
    await this.proceedEstimate(text.trim())
  }

  private async proceedEstimate(heard: string): Promise<void> {
    const generation = this.generation
    this.s.update((d) => {
      d.heard = heard
    })
    const llm = await estimateWithLLM(heard, this.llmCfg)
    if (generation !== this.generation) return
    const est = llm ?? estimateLocally(heard)
    this.s.update((d) => {
      d.mode = 'confirm'
      d.cNames = est.dishes.map((x) => x.name)
      d.cGrams = est.dishes.map((x) => x.grams)
      d.cKcals = est.dishes.map((x) => x.kcal)
      d.cPeople = est.people
      d.cTotal = est.totalKcal
      d.cPer = est.perPersonKcal
      d.cLow = est.confidence === 'low'
    })
  }

  private adjustPeople(delta: number): void {
    this.s.update((d) => {
      d.cPeople = Math.max(1, Math.min(12, d.cPeople + delta))
      d.cPer = Math.round(d.cTotal / d.cPeople)
    })
  }

  private async commitConfirm(): Promise<void> {
    const st = this.s.get()
    const meal = {
      ts: Date.now(),
      text: st.heard,
      people: st.cPeople,
      dishes: st.cNames.map((name, i) => ({
        name,
        grams: st.cGrams[i] ?? 0,
        kcal: st.cKcals[i] ?? 0,
        source: (st.cLow && i === st.cNames.length - 1 ? 'guess' : 'kb') as 'kb' | 'llm' | 'guess',
      })),
      kcalPerPerson: st.cPer,
    }
    await appendMeal(todayKey(), meal)
    await this.reload()
    this.toFlash(`已记 ${st.cPer} kcal/人`, true)
  }

  private async discardConfirm(reason: string): Promise<void> {
    this.toFlash(reason, false)
  }

  // ---------- 运动 / 撤销 ----------

  private async saveOnce(action: () => Promise<void>): Promise<void> {
    if (this.saving) return
    this.saving = true
    try { await action() }
    catch { if (this.alive) this.toFlash('账本操作失败，请重试', false) }
    finally { this.saving = false }
  }

  private async doExercise(): Promise<void> {
    await appendExercise(todayKey(), { ts: Date.now(), label: EXERCISE_QUICK.label, kcal: EXERCISE_QUICK.kcal })
    await this.reload()
    this.toFlash(`+${EXERCISE_QUICK.kcal} kcal 运动`, true)
  }

  private async doUndo(): Promise<void> {
    const what = await undoLast(todayKey())
    await this.reload()
    this.toFlash(what === 'meal' ? '已撤销上一餐' : what === 'exercise' ? '已撤销运动' : '还没有可撤销的记录', what !== null)
  }

  private toFlash(msg: string, ok: boolean): void {
    this.s.update((d) => {
      d.mode = 'flash'
      d.flash = msg
      d.flashOk = ok
    })
    if (this.flashTimer) clearTimeout(this.flashTimer)
    this.flashTimer = setTimeout(() => {
      this.s.update((d) => {
        d.mode = 'home'
      })
    }, FLASH_MS)
  }

  private async startImu(generation: number): Promise<void> {
    try {
      const lease = await sensors.imu.start({
        target: 'glasses',
        components: ['accelerometer'],
        frequencyHz: IMU_HZ,
      })
      if (generation !== this.generation) { await lease.stop(); return }
      this.lease = lease
    } catch (err) {
      console.error('[cal-ledger] imu start failed', err)
    }
  }

  private stopImu(): void {
    this.lease?.stop().catch(() => undefined)
    this.lease = null
  }

  // ---------- 绘制 ----------

  protected override buildContent(): UI {
    return Custom({
      bind: this.s,
      draw: ({ canvas, rect, context: st }) => {
        const w = rect?.width ?? this.width.get()
        const h = rect?.height ?? this.height.get()
        canvas.clear(C_BG)
        if (st.mode === 'listening') this.drawListening(canvas, w, h, st)
        else if (st.mode === 'confirm') this.drawConfirm(canvas, w, h, st)
        else if (st.mode === 'flash') this.drawFlash(canvas, w, h, st)
        else this.drawHome(canvas, w, h, st)
      },
      measure: () => ({ width: this.width.get(), height: this.height.get() }),
    }).style({ width: this.width, height: this.height, background: C_BG })
  }

  private center(canvas: Canvas, text: string, y: number, size: number, color: number, alpha = 1): void {
    const w = this.width.get()
    const tw = canvas.measureText(text, { fontSize: size }).width
    canvas.drawText({ color, alpha }, text, (w - tw) / 2, y, y + size * 0.8)
  }

  private drawHome(canvas: Canvas, w: number, h: number, st: LedgerView): void {
    this.center(canvas, '热量账本', 10, 15, C_MUTE, 0.85)
    // 摄入 vs 消耗
    canvas.drawText({ color: C_INTAKE }, `摄入 ${st.intake}`, 24, 42, 62)
    const bw = canvas.measureText(`预算 ${st.burn}`, { fontSize: 20 }).width
    canvas.drawText({ color: C_BURN }, `预算 ${st.burn}`, w - bw - 24, 42, 62)
    // 缺口
    const gapText = st.gap >= 0 ? `预算剩余 ${st.gap} kcal` : `超过预算 ${-st.gap} kcal`
    this.center(canvas, gapText, 84, 30, st.gap >= 0 ? C_OK : C_GAP)
    this.center(canvas, '示例预算为 2000 kcal，另加已记运动消耗', 122, 14, C_MUTE, 0.8)
    // 分区提示
    canvas.drawText({ color: C_MUTE, alpha: 0.7 }, '语音记餐', 12, h - 22, h - 10)
    const uw = canvas.measureText('撤销', { fontSize: 12 }).width
    canvas.drawText({ color: C_MUTE, alpha: 0.7 }, '撤销', (w - uw) / 2, h - 22, h - 10)
    const ew = canvas.measureText('记运动 150 kcal', { fontSize: 12 }).width
    canvas.drawText({ color: C_MUTE, alpha: 0.7 }, '记运动 150 kcal', w - ew - 12, h - 22, h - 10)
    if (st.gestureMsg) this.center(canvas, st.gestureMsg, 148, 12, C_MUTE, 0.75)
  }

  private drawListening(canvas: Canvas, w: number, h: number, st: LedgerView): void {
    this.center(canvas, '正在听菜名…', 20, 18, C_TEXT)
    // 四个跳动的"声波条"装装样子
    const t = st.anim
    for (let i = 0; i < 4; i++) {
      const amp = 6 + 10 * Math.abs(Math.sin(t * 3 + i * 0.9))
      const x = w / 2 - 30 + i * 20
      canvas.drawLine({ color: C_BURN, strokeWidth: 3, strokeCap: 'round' }, x, h / 2 - amp, x, h / 2 + amp)
    }
    this.center(canvas, st.gestureMsg, h - 44, 12, C_MUTE, 0.8)
  }

  private drawConfirm(canvas: Canvas, w: number, h: number, st: LedgerView): void {
    this.center(canvas, '记下这一餐？', 6, 14, C_TEXT)
    // 菜品清单（最多 4 行，超出折叠）
    const lines = st.cNames.slice(0, 4).map((n, i) => `${n} ${st.cGrams[i] ?? 0}g ≈${st.cKcals[i] ?? 0}`)
    if (st.cNames.length > 4) lines.push(`等 ${st.cNames.length} 道`)
    lines.forEach((ln, i) => {
      canvas.drawText({ color: C_INTAKE }, ln, 14, 30 + i * 20, 44 + i * 20)
    })
    // 人数均分区
    canvas.drawText({ color: C_MUTE }, '◀', 10, h - 30, h - 18)
    canvas.drawText({ color: C_MUTE }, '▶', w - 20, h - 30, h - 18)
    const pTxt = `${st.cPeople} 人 · 人均 ${st.cPer} kcal`
    const pw = canvas.measureText(pTxt, { fontSize: 16 }).width
    canvas.drawText({ color: st.cLow ? C_GAP : C_BURN }, pTxt, (w - pw) / 2, h - 34, h - 18)
    const total = `共 ${st.cTotal} kcal`
    const tw = canvas.measureText(total, { fontSize: 12 }).width
    canvas.drawText({ color: C_MUTE, alpha: 0.8 }, total, (w - tw) / 2, h - 16, h - 6)
    this.center(canvas, '点头或轻点中间记下，摇头跳过', 66, 11, C_MUTE, 0.75)
    if (st.cLow) this.center(canvas, '估算可能有偏差，请核对菜品', 80, 11, C_GAP, 0.9)
  }

  private drawFlash(canvas: Canvas, w: number, h: number, st: LedgerView): void {
    void w
    this.center(canvas, st.flash, h / 2 - 12, 22, st.flashOk ? C_OK : C_GAP)
  }
}

/** 读取本地模型配置。没有配置时使用默认值。 */
async function storageGetLLM(): Promise<LLMConfig | null> {
  try {
    const hit = await storage.get<Record<string, string>>('llm:config')
    if (hit && typeof hit.apiKey === 'string') {
      return {
        baseUrl: hit.baseUrl || DEFAULT_CONFIG.baseUrl,
        apiKey: hit.apiKey,
        model: hit.model || DEFAULT_CONFIG.model,
      }
    }
  } catch {
    /* storage 未就绪时忽略 */
  }
  return null
}
