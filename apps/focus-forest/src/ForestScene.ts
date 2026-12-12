import { appContext, Button, Column, Custom, Row, state, State, storage, Text, UIScene,
  type Size, type UI } from 'rapp'
import { DURATIONS, newForest, remaining, restore, settle, todayMinutes, type Forest } from './forest'
import { landscape } from './landscape'

const KEY = 'focus-forest.v1'
const STEPS = 72

@State
class GrowthFrame { constructor(readonly revision = 0) {} }

export class ForestScene extends UIScene {
  private forest = newForest()
  private readonly w = state(540)
  private readonly h = state(150)
  private readonly frame = state(new GrowthFrame())
  private readonly caption = state('正在读取森林…')
  private readonly primary = state('种下小树')
  private readonly secondary = state('时长 25 分')
  private readonly secondaryVisible = state(true)
  private ready = false
  private busy = false
  private closed = false
  private visible = false
  private confirming = false
  private error = ''
  private lastStage = -1
  private timer?: ReturnType<typeof setInterval>
  private midnight?: ReturnType<typeof setTimeout>

  protected override onCreate(): void {
    super.onCreate()
    this.visible = appContext.isSceneVisible('glasses')
    const off = appContext.onSceneVisibilityChanged(e => {
      if (e.target !== 'glasses') return
      this.visible = e.visible
      this.confirming = false
      this.refresh()
    })
    this.container.registerSceneCleanup(() => {
      this.closed = true
      off()
      this.stopClock()
    })
    void this.load()
  }

  private async load(): Promise<void> {
    if (this.busy) return
    this.busy = true
    try {
      this.forest = restore(await storage.get(KEY))
      this.ready = true
      this.error = ''
    } catch { this.error = '森林读取失败，请重试' }
    finally { this.busy = false; this.refresh(true) }
  }

  private async save(next: Forest): Promise<void> {
    if (this.busy || this.closed) return
    this.busy = true
    try {
      await storage.set(KEY, JSON.stringify(next))
      this.forest = next
      this.confirming = false
      this.error = ''
    } catch { this.error = '保存失败，请重试' }
    finally { this.busy = false; this.refresh(true) }
  }

  private stopClock(): void {
    if (this.timer !== undefined) clearInterval(this.timer)
    this.timer = undefined
    clearTimeout(this.midnight)
    this.midnight = undefined
  }

  private refresh(repaint = false): void {
    if (this.closed || (!this.ready && !this.error)) return
    const f = this.forest, now = Date.now(), ms = remaining(f, now)
    const running = f.started !== null
    if (!this.visible || !running || this.error) this.stopClock()
    else if (this.timer === undefined) {
      clearTimeout(this.midnight)
      this.timer = setInterval(() => this.refresh(), 1000)
    }
    if (running && ms === 0 && !this.busy && !this.error) {
      void this.save(settle(f, now))
      return
    }
    const last = f.recent[f.recent.length - 1]
    const stage = running ? Math.floor((1 - ms / (f.minutes * 60000)) * STEPS) : last === 'green' ? STEPS : 0
    if (stage !== this.lastStage || repaint) {
      this.lastStage = stage
      this.frame.set(new GrowthFrame(this.frame.get().revision + 1))
    }
    const seconds = Math.ceil(ms / 1000)
    const clock = Math.floor(seconds / 60) + ':' + String(seconds % 60).padStart(2, '0')
    const minutes = todayMinutes(f, now)
    if (!running && minutes && this.visible && !this.error) {
      const tomorrow = new Date(now)
      tomorrow.setHours(24, 0, 0, 0)
      this.midnight = setTimeout(() => this.refresh(), tomorrow.getTime() - now)
    }
    let title = last === 'winter' ? '上次留下了一株冬芽' : last === 'green' ? '小树已长成' : '种下第一棵树'
    if (running) title = this.confirming ? '提前结束会留下一株冬芽' : '小树生长中　' + clock
    const stats = '今日 ' + minutes + ' 分　·　已成树 ' + f.grown + ' 棵'
    this.caption.set(this.error || (title + '　·　' + stats))
    this.primary.set(this.error ? '重试' : !running ? '种下小树' : this.confirming ? '继续专注' : '提前结束')
    this.secondaryVisible.set(!this.error && (!running || this.confirming))
    this.secondary.set(running ? '确认结束' : '时长 ' + f.minutes + ' 分')
  }

  private act(second: boolean): void {
    if (this.busy || this.closed) return
    if (this.error) {
      // Reload persisted truth. A failed write may already have reached local storage.
      this.error = ''
      void this.load()
      return
    }
    if (!this.ready) return
    const f = this.forest, now = Date.now()
    if (f.started === null) {
      const next = DURATIONS[(DURATIONS.indexOf(f.minutes as typeof DURATIONS[number]) + 1) % DURATIONS.length]
      void this.save(second ? { ...f, minutes: next } : { ...f, started: now })
    } else if (remaining(f, now) === 0 || (second && this.confirming)) {
      void this.save(settle(f, now, true))
    } else if (!second) {
      this.confirming = !this.confirming
      this.refresh()
    }
  }

  protected override onResize(size: Size): void {
    super.onResize(size)
    this.w.set(size.width)
    this.h.set(Math.max(18, size.height - 63))
    this.refresh(true)
  }

  protected override buildContent(): UI {
    return Column({align:'center'}, [
      Text({str:this.caption,gravity:'center',maxLines:1}).style({width:this.w,height:28,fontSize:16,textColor:0xa6cdb0}),
      Custom({bind:this.frame, measure:()=>({width:this.w.get(),height:this.h.get()}),
        draw:({canvas,rect})=>{
          const f = this.forest, idle = f.started === null, n = f.recent.length
          const past = idle ? f.recent.slice(0,-1) : f.recent
          landscape(canvas, rect?.width ?? this.w.get(), rect?.height ?? this.h.get(),
            Math.max(0,this.lastStage)/STEPS, idle && f.recent[n-1]==='winter', past, Math.max(0,f.grown+f.winter-(idle && n ? 1 : 0)))
        }}).style({width:this.w,height:this.h}),
      Row({align:'center',justify:'center'},[
        Button({label:this.primary}).onClick(()=>this.act(false)),
        this.secondaryVisible.get() ? Button({label:this.secondary}).onClick(()=>this.act(true)) : Text({str:''}),
      ]).style({height:35}),
    ]).style({width:this.w,background:0x000000})
  }
}
