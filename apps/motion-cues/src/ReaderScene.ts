/**
 * ReaderScene.ts — 盯着看类 UI 的第一个落地场景：镜上阅读器。
 *
 * 需求对齐：「用户打开了阅读器等任何需要盯着看的 UI 就强制启动防晕眩」。
 * 本场景即"盯着看"场景的参考实现，并确立常驻架构约定：
 *
 *   - 进入即强制开防晕眩：档位锁 ≥ 弱，不允许关闭（对比主页可全关）
 *   - 点阵作为阅读层的常驻叠加，与内容同一画布绘制，零合成歧义
 *   - 后续任何"盯着看"场景（提词器/网页/代码阅读）复用同一模式：
 *     持有 MotionFilter + drawDotField + forcePolicy
 *
 * 交互：
 *   左 1/4 点击  上一页
 *   右 1/4 点击  下一页
 *   中间区域     切换 弱 ↔ 强（强制档，不给"关"）
 */
import {
  IMUEvent,
  InputEvent,
  State,
  TouchEvent,
  UIScene,
  resources,
  sensors,
  state,
  type Canvas,
  type IMULease,
  type Paint,
  type Size,
  type UI,
  Custom,
} from 'rapp'
import { LEVELS, MotionFilter, defaultConfig } from './motionFilter'
import { drawDotField } from './cueRenderer'
import { LINES_PER_PAGE, paginate, wrapArticle, type Page } from './readerContent'

const IMU_HZ = 50
const FONT_SIZE = 18
const LINE_HEIGHT = 32
const TEXT_COLOR = 0xe8e4d8
const MUTED_COLOR = 0x6f7680
const PAGE_PAD_X = 56 // 左右留白，避开点阵区

/** 与主页共享的位移状态结构（rapp 要求 @State 装饰类） */
@State
class OffsetState {
  x = 0
  y = 0
  intensity = 0
}

/** 强制档位：阅读场景下用户只能选 弱/强，且默认弱 */
const FORCED_MIN = 1

@State
class ReaderState {
  pageIndex = 0
  /** 折行缓存：key = `${文章数}:${画布宽}` */
  cacheKey = ''
  lines: string[] = []
}

export class ReaderScene extends UIScene {
  private readonly width = state(540)
  private readonly height = state(180)
  private readonly view = state(new ReaderState())
  /** 位移 + 强度，驱动重绘 */
  private readonly offset = state(new OffsetState())
  /** 强制档：0=弱 1=强（相对 LEVELS 索引 +1） */
  private readonly forcedLevel = state(0)

  private readonly filter = new MotionFilter(defaultConfig(1 / IMU_HZ))
  private alive = true
  private lease: IMULease | null = null
  private articles: string[] = []
  private pages: Page[] = [{ lines: ['…'] }]

  protected override onCreate(): void {
    super.onCreate()
    this.articles = [1, 2, 3].map((i) =>
      resources.getString(`@strings/reader_article_${i}`),
    )
    this.container.registerSceneCleanup(() => { this.alive = false; this.stopImu() })
    void this.startImu()
  }

  protected override onResize(size: Size): void {
    super.onResize(size)
    this.width.set(size.width)
    this.height.set(size.height)
  }

  protected override onInputEvent(event: InputEvent): void {
    super.onInputEvent(event)
    if (event instanceof IMUEvent) {
      const a = event.accelerometer
      if (!a) return
      const { x, y } = this.filter.push(a.x, a.y, a.z)
      const intensity = this.filter.getIntensity()
      this.offset.update((d) => {
        d.x = x
        d.y = y
        d.intensity = intensity
      })
      return
    }
    if (event instanceof TouchEvent && event.phase === 'start') {
      this.onTap(event.x)
    }
  }

  private onTap(x: number): void {
    const w = this.width.get()
    if (x < w * 0.25) {
      this.turnPage(-1)
    } else if (x > w * 0.75) {
      this.turnPage(1)
    } else {
      // 强制档内切换：弱 ↔ 强
      this.forcedLevel.set(1 - this.forcedLevel.get())
      this.filter.reset()
    }
  }

  private turnPage(delta: number): void {
    const total = this.pages.length
    const next = (this.view.get().pageIndex + delta + total) % total
    this.view.update((d) => {
      d.pageIndex = next
    })
  }

  /** 取当前文章内容并按画布宽度折行（带缓存，宽度不变不重复算） */
  private ensureLines(canvas: Canvas): void {
    const w = this.width.get()
    const key = `${this.articles.length}:${w}`
    const view = this.view.get()
    if (view.cacheKey === key && view.lines.length) return
    const full = this.articles.join('\n')
    const lines = wrapArticle(canvas, full, w - PAGE_PAD_X * 2, { fontSize: FONT_SIZE })
    this.pages = paginate(lines, LINES_PER_PAGE)
    this.view.update((d) => {
      d.cacheKey = key
      d.lines = lines
      d.pageIndex = Math.min(d.pageIndex, this.pages.length - 1)
    })
  }

  private async startImu(): Promise<void> {
    try {
      const lease = await sensors.imu.start({
        target: 'glasses',
        components: ['accelerometer'],
        frequencyHz: IMU_HZ,
      })
      if (!this.alive) { await lease.stop(); return }
      this.lease = lease
    } catch (err) {
      console.error('[motion-cues:reader] imu start failed', err)
    }
  }

  private stopImu(): void {
    this.lease?.stop().catch(() => undefined)
    this.lease = null
  }

  protected override buildContent(): UI {
    return Custom({
      bind: this.offset,
      draw: ({ canvas, rect, context }) => {
        const w = rect?.width ?? this.width.get()
        const h = rect?.height ?? this.height.get()
        canvas.clear(0x04070c)

        this.ensureLines(canvas)

        // 1) 文字内容层（measureText 手动居中）
        const page = this.pages[Math.min(this.view.get().pageIndex, this.pages.length - 1)]
        const textPaint: Paint = { color: TEXT_COLOR }
        const style = { fontSize: FONT_SIZE }
        const startY = h / 2 - ((page.lines.length - 1) * LINE_HEIGHT) / 2
        page.lines.forEach((line, i) => {
          const y = startY + i * LINE_HEIGHT
          const lw = canvas.measureText(line, style).width
          canvas.drawText(textPaint, line, (w - lw) / 2, y, y + FONT_SIZE * 0.8)
        })

        // 2) 页码 + 强制档标识（"防晕眩·强制"）
        const metaPaint: Paint = { color: MUTED_COLOR, alpha: 0.8 }
        const total = this.pages.length
        const idx = this.view.get().pageIndex + 1
        const levelLabel = LEVELS[FORCED_MIN + this.forcedLevel.get()].label
        const pageMeta = `${idx}/${total}`
        canvas.drawText(metaPaint, pageMeta, (w - canvas.measureText(pageMeta, style).width) / 2, h - 14, h - 4)
        canvas.drawText(metaPaint, `防晕眩·强制·${levelLabel}`, PAGE_PAD_X, h - 14, h - 4)

        // 3) 常驻运动点阵（强制 ≥ 弱）
        drawDotField(canvas, {
          width: w,
          height: h,
          offset: { x: context.x, y: context.y },
          intensity: context.intensity,
          levelFactor: LEVELS[FORCED_MIN + this.forcedLevel.get()].factor,
        })
      },
      measure: () => ({ width: this.width.get(), height: this.height.get() }),
    }).style({ width: this.width, height: this.height, background: 0x04070c })
  }
}
