/**
 * motionFilter.ts — 把眼镜 IMU 原始加速度计样本翻译成"运动提示点位移"。
 *
 * 原理（对齐 iOS 18 Vehicle Motion Cues）：
 *   人眼坐车晕，是因为前庭感受到的车体运动 和 视野里静止参考物的缺失 互相矛盾。
 *   在视野边缘放一群会"跟着惯性走"的点，等于给视觉系统补一份运动参考。
 *
 *   加速度计读到的是 比力 = 线性加速度 - 重力。
 *   用互补低通把重力分量估计出来并减掉，剩下的就是车体/头部惯性加速度。
 *   惯性加速度 -> 死区 -> 临界阻尼弹簧平滑 -> 位移偏移量。
 *
 * 纯函数、零依赖，方便单测和调参。
 */

export interface Vec2 {
  x: number
  y: number
}

export interface FilterConfig {
  /** 采样周期（秒）。IMU frequencyHz=50 -> 0.02 */
  dt: number
  /** 重力估计低通系数 0..1，越大跟随越慢、越稳。默认 0.96（≈0.5s 时间常数 @50Hz） */
  gravityAlpha: number
  /** 死区（m/s^2）：低于此值视为静止噪声，防漂移。默认 0.12 */
  deadZone: number
  /** 位移增益 px / (m/s^2)。默认 55 */
  gain: number
  /** 单轴最大位移 px。默认 84 */
  maxOffset: number
  /** 弹簧劲度 1/s^2。默认 90 */
  springK: number
  /** 阻尼系数。默认 2*sqrt(springK)（临界阻尼） */
  damping: number
}

export function defaultConfig(dt = 0.02): FilterConfig {
  const springK = 90
  return {
    dt,
    gravityAlpha: 0.96,
    deadZone: 0.12,
    gain: 55,
    maxOffset: 84,
    springK,
    damping: 2 * Math.sqrt(springK),
  }
}

export class MotionFilter {
  private readonly cfg: FilterConfig
  private gravity = { x: 0, y: 0, z: 0 }
  private primed = false
  /** 弹簧状态：当前位移 & 速度 */
  private pos: Vec2 = { x: 0, y: 0 }
  private vel: Vec2 = { x: 0, y: 0 }
  /** 归一化运动强度 0..1（用于点的呼吸亮度） */
  private intensity = 0

  constructor(cfg: FilterConfig = defaultConfig()) {
    this.cfg = cfg
  }

  /**
   * 喂入一帧加速度计样本（设备坐标系，m/s^2）。
   * 返回当前应该施加给点阵的位移偏移。
   */
  push(ax: number, ay: number, az: number): Vec2 {
    const { dt, gravityAlpha, deadZone, gain, maxOffset, springK, damping } = this.cfg

    // 首帧：把重力初值设成当前读数，避免冷启动跳变
    if (!this.primed) {
      this.gravity = { x: ax, y: ay, z: az }
      this.primed = true
    }

    // 互补低通估计重力（慢变分量），比力减重力 = 线性加速度
    const g = this.gravity
    g.x = gravityAlpha * g.x + (1 - gravityAlpha) * ax
    g.y = gravityAlpha * g.y + (1 - gravityAlpha) * ay
    g.z = gravityAlpha * g.z + (1 - gravityAlpha) * az
    const lx = ax - g.x
    const ly = ay - g.y
    const lz = az - g.z

    // 设备坐标 -> 视野位移：
    //   x（右） 直接映射水平位移 —— 侧向惯性（转弯、并线）让点左右摆
    //   z（前） 映射垂直位移 —— 加减速时惯性前后冲，视觉上对应上下（与 iOS 一致）
    //   y（上） 是头部点头轴，体感弱且噪音大，忽略
    const dead = (v: number) => (Math.abs(v) < deadZone ? 0 : v - Math.sign(v) * deadZone)
    const tx = dead(lx) * gain
    const ty = dead(-lz) * gain // 符号按"惯性方向"取：刹车时人往前冲，点向上走
    const target: Vec2 = {
      x: Math.max(-maxOffset, Math.min(maxOffset, tx)),
      y: Math.max(-maxOffset, Math.min(maxOffset, ty)),
    }

    // 临界阻尼弹簧逼近目标：快而不抖
    this.vel.x += (springK * (target.x - this.pos.x) - damping * this.vel.x) * dt
    this.vel.y += (springK * (target.y - this.pos.y) - damping * this.vel.y) * dt
    this.pos.x += this.vel.x * dt
    this.pos.y += this.vel.y * dt

    // 强度 = 目标偏移的归一化幅值，指数平滑
    const mag = Math.hypot(target.x, target.y) / (maxOffset * Math.SQRT2)
    this.intensity += (Math.min(1, mag) - this.intensity) * 0.15

    return { x: this.pos.x, y: this.pos.y }
  }

  /** 0..1，点阵呼吸亮度/尺寸用 */
  getIntensity(): number {
    return this.intensity
  }

  reset(): void {
    this.gravity = { x: 0, y: 0, z: 0 }
    this.primed = false
    this.pos = { x: 0, y: 0 }
    this.vel = { x: 0, y: 0 }
    this.intensity = 0
  }
}

/** 档位强度系数：点一下镜腿触摸区在 关/弱/强 之间循环 */
export const LEVELS = [
  { key: 'off', label: '关', factor: 0 },
  { key: 'soft', label: '弱', factor: 0.6 },
  { key: 'strong', label: '强', factor: 1 },
] as const
