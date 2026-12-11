/**
 * gestureDetect.ts — 点头 / 摇头手势识别（纯 IMU 分类器，可单测）。
 *
 * 原理：重力低通剔除后得到线性加速度，在滑动窗口内数过零次数 + 峰值：
 *   - 某一轴出现 2~9 次过零、峰值超过阈值 → 判定为一次点头或摇头
 *   - x 轴（左右）为主 → 摇头；y/z 轴（俯仰方向）为主 → 点头
 *   - 冷却时间防止一次动作重复触发
 *
 * 注：点头是头部旋转，加速度计看到的是传感器处的切向+线性分量，
 * 实测中表现为 y/z 轴振荡；坐标映射以真机标定为准（cfg.axisMap 可调）。
 */

export type HeadGesture = 'nod' | 'shake'

export interface GestureConfig {
  /** 滑动窗口长度（秒） */
  windowSec: number
  /** 重力低通系数 */
  gravityAlpha: number
  /** 过零死区（m/s²），静止噪声不过零 */
  deadZone: number
  /** 触发所需最小峰值（m/s²） */
  minPeak: number
  /** 窗口内过零次数区间（太少=偶发扰动，太多=手抖） */
  zcMin: number
  zcMax: number
  /** 触发冷却（秒） */
  cooldownSec: number
}

export const defaultGestureConfig = (): GestureConfig => ({
  windowSec: 1.4,
  gravityAlpha: 0.9,
  deadZone: 0.15,
  minPeak: 0.9,
  zcMin: 2,
  zcMax: 9,
  cooldownSec: 1.6,
})

interface Sample {
  x: number
  y: number
  z: number
  t: number
}

export class GestureDetector {
  private gx = 0
  private gy = 0
  private gz = 0
  private primed = false
  private hist: Sample[] = []
  private lastFire = -Infinity

  constructor(private readonly cfg: GestureConfig) {}

  reset(): void {
    this.hist = []
    this.lastFire = -Infinity
  }

  /** 每次 IMU 事件调用；识别到时返回手势，否则 null */
  push(x: number, y: number, z: number, nowSec: number): HeadGesture | null {
    const a = this.cfg.gravityAlpha
    if (!this.primed) {
      this.gx = x
      this.gy = y
      this.gz = z
      this.primed = true
      return null
    }
    this.gx = a * this.gx + (1 - a) * x
    this.gy = a * this.gy + (1 - a) * y
    this.gz = a * this.gz + (1 - a) * z

    this.hist.push({ x: x - this.gx, y: y - this.gy, z: z - this.gz, t: nowSec })
    const cutoff = nowSec - this.cfg.windowSec
    while (this.hist.length && this.hist[0].t < cutoff) this.hist.shift()
    if (this.hist.length < 10) return null
    if (nowSec - this.lastFire < this.cfg.cooldownSec) return null

    const axes = ['x', 'y', 'z'] as const
    let best: (typeof axes)[number] | null = null
    let bestPeak = 0
    let bestZc = 0
    for (const ax of axes) {
      let zc = 0
      let peak = 0
      let prev = 0
      for (const s of this.hist) {
        const v = s[ax]
        const av = Math.abs(v)
        if (av > peak) peak = av
        const clipped = av < this.cfg.deadZone ? 0 : Math.sign(v)
        if (prev !== 0 && clipped !== 0 && clipped !== prev) zc += 1
        if (clipped !== 0) prev = clipped
      }
      if (peak >= this.cfg.minPeak && zc >= this.cfg.zcMin && zc <= this.cfg.zcMax && peak > bestPeak) {
        best = ax
        bestPeak = peak
        bestZc = zc
      }
    }
    if (!best) return null
    this.lastFire = nowSec
    this.hist = [] // 清空，避免动作尾巴二次触发
    void bestZc
    return best === 'x' ? 'shake' : 'nod'
  }
}
