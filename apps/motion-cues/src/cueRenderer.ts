/**
 * cueRenderer.ts — 把位移偏移画成 iOS 风格的边缘运动点阵。
 *
 * 布局：左右两列各 N 个点，贴屏幕左右边缘；整组随偏移向量平移，
 * 列内每个点带一点相位滞后（拖尾感），运动越强点越亮。
 *
 * drawCues      = 清屏 + 点阵（独立防晕眩页用）
 * drawDotField  = 只画点阵不清屏（阅读器等叠加场景用，文字由调用方画）
 */
import type { Canvas, Paint } from 'rapp'
import type { Vec2 } from './motionFilter'

export interface CueFrame {
  /** 画布尺寸 */
  width: number
  height: number
  /** 点阵整体位移（px） */
  offset: Vec2
  /** 0..1 运动强度 */
  intensity: number
  /** 档位系数 0..1（关=0 时不画点之外的东西） */
  levelFactor: number
}

const DOTS_PER_SIDE = 4
export const SIDE_BAND = 56
const DOT_RADIUS = 6
const DOT_SPACING = 30
const BASE_ALPHA = 0.38
const GAIN_ALPHA = 0.5
const TRAIL_LAG = 0.09

const paint: Paint = { color: 0xd8dde3, antiAlias: true }
const dimPaint: Paint = { color: 0x9aa2ab, antiAlias: true }

export function drawDotField(canvas: Canvas, frame: CueFrame): void {
  const { width, height, offset, intensity, levelFactor } = frame
  if (levelFactor <= 0) return

  const alpha = Math.min(1, (BASE_ALPHA + GAIN_ALPHA * intensity) * levelFactor)
  const band = Math.min(SIDE_BAND, width / 2)
  const r = Math.min(DOT_RADIUS * (1 + 0.25 * intensity), height / 12, band / 4)
  const spacing = Math.min(DOT_SPACING, height / 5)
  const colY = (i: number) => height / 2 + (i - (DOTS_PER_SIDE - 1) / 2) * spacing
  const leftX = band / 2
  const rightX = width - leftX
  // Compress large impulses smoothly before the outermost dot reaches an edge.
  const maxX = Math.max(0, leftX - r - 2)
  const maxY = Math.max(0, colY(0) - r - 2)
  const limited = (x: number, span: number) => span * Math.tanh(x * levelFactor / Math.max(1, span))
  const dx = limited(offset.x, maxX)
  const dy = limited(offset.y, maxY)

  for (let i = 0; i < DOTS_PER_SIDE; i++) {
    // 相位滞后：离中心越远的点滞后越多，形成柔和的拖尾
    const lag = 1 - Math.abs(i - (DOTS_PER_SIDE - 1) / 2) * TRAIL_LAG * 2
    const ox = dx * lag
    const oy = dy * lag
    const p = i % 2 === 0 ? paint : dimPaint
    canvas.drawCircle({ ...p, alpha }, leftX + ox, colY(i) + oy, r)
    canvas.drawCircle({ ...p, alpha }, rightX + ox, colY(i) + oy, r)
  }
}

export function drawCues(canvas: Canvas, frame: CueFrame): void {
  canvas.clear(0x000000)
  drawDotField(canvas, frame)
}
