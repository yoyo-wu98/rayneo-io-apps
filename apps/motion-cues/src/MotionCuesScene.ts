/**
 * MotionCuesScene.ts — 防晕眩运动提示（Vehicle Motion Cues for RayNeo iO）。
 *
 * 数据流：
 *   onCreate            -> sensors.imu.start({target:'glasses', 50Hz})
 *   IMUEvent            -> onInputEvent -> MotionFilter.push -> 位移偏移 state.set
 *   Custom 绘制节点      -> bind 位移 state，每次 set 自动重绘点阵
 *   触摸/按键            -> 循环 关/弱/强 三档
 *
 * 生命周期：scene cleanup 时停掉 IMU 租约，不留后台任务。
 */
import {
  appContext,
  Column,
  Custom,
  IMUEvent,
  InputEvent,
  State,
  Text,
  TouchEvent,
  UIScene,
  sensors,
  state,
  type IMULease,
  type Size,
  type UI,
} from 'rapp'
import { LEVELS, MotionFilter, defaultConfig } from './motionFilter'
import { drawCues } from './cueRenderer'
import { ReaderScene } from './ReaderScene'

const IMU_HZ = 50

/** 对象状态必须用 @State 装饰的类（rapp 运行时约定） */
@State
class OffsetState {
  x = 0
  y = 0
  intensity = 0
}

export class MotionCuesScene extends UIScene {
  private readonly width = state(540)
  private readonly height = state(180)
  private readonly canvasHeight = state(158) // 底部 22px 留给档位提示

  /** 点阵位移 + 强度，绑到 Custom 节点驱动重绘 */
  private readonly offset = state(new OffsetState())
  private readonly levelIndex = state(1) // 默认"弱"
  private readonly hint = state('点左区进阅读器 · 其余切档')

  private readonly filter = new MotionFilter(defaultConfig(1 / IMU_HZ))
  private alive = true
  private lease: IMULease | null = null
  private hintTimer: ReturnType<typeof setTimeout> | null = null

  protected override onCreate(): void {
    super.onCreate()
    this.container.registerSceneCleanup(() => { this.alive = false; this.stopImu() })
    void this.startImu()
  }

  protected override onResize(size: Size): void {
    super.onResize(size)
    this.width.set(size.width)
    this.height.set(size.height)
    this.canvasHeight.set(Math.max(60, size.height - 22))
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
      // 左 1/4 = 进入阅读器（盯着看场景，防晕眩强制启动）
      if (event.x < this.width.get() * 0.25) {
        void appContext.runScene(ReaderScene)
        return
      }
      this.cycleLevel()
    }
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
      this.flashHint(`防晕眩 · ${LEVELS[this.levelIndex.get()].label}`)
    } catch (err) {
      this.flashHint('IMU 不可用：请检查传感器权限')
      console.error('[motion-cues] imu start failed', err)
    }
  }

  private stopImu(): void {
    this.lease?.stop().catch(() => undefined)
    this.lease = null
    if (this.hintTimer) clearTimeout(this.hintTimer)
  }

  private cycleLevel(): void {
    const next = (this.levelIndex.get() + 1) % LEVELS.length
    this.levelIndex.set(next)
    this.filter.reset()
    if (LEVELS[next].key === 'off') {
      this.offset.set(new OffsetState())
    }
    this.flashHint(`防晕眩 · ${LEVELS[next].label}`)
  }

  private flashHint(text: string): void {
    this.hint.set(text)
    if (this.hintTimer) clearTimeout(this.hintTimer)
    this.hintTimer = setTimeout(() => this.hint.set('点左区进阅读器 · 其余切档'), 1800)
  }

  protected override buildContent(): UI {
    return Column({ align: 'center' }, [
      Custom({
        bind: this.offset,
        draw: ({ canvas, rect, context }) => {
          const w = rect?.width ?? this.width.get()
          const h = rect?.height ?? this.height.get()
          const level = LEVELS[this.levelIndex.get()]
          drawCues(canvas, {
            width: w,
            height: h,
            offset: { x: context.x, y: context.y },
            intensity: context.intensity,
            levelFactor: level.factor,
          })
        },
        measure: () => ({ width: this.width.get(), height: this.canvasHeight.get() }),
      }).style({ width: this.width, height: this.canvasHeight, background: 0x000000 }),
      Text({ gravity: 'center', str: this.hint }).style({
        width: this.width,
        height: 22,
        fontSize: 13,
        textColor: 0x8a9199,
        background: 0x000000,
      }),
    ]).style({ width: this.width, height: this.height, background: 0x000000 })
  }
}
