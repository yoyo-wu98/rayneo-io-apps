import { files, resources, type Canvas } from 'rapp'
import { contour, inbetween } from './poseBlend'
import { FIRST, POSES } from './poseCatalog'
import type { Companion } from './companions'

export function views(role: Companion): number {
  return role === 'cat' || role === 'hound' ? 32 : 1
}

export class PoseLibrary {
  private readonly sets = new Map<Companion, Uint8Array>()
  private readonly pending = new Map<Companion, Promise<void>>()

  private readonly contours = new Map<string, ReturnType<typeof contour>>()
  private field(role: Companion, pose: string, angle: number) {
    const key = role + '/' + pose + '/' + angle
    let field = this.contours.get(key)
    if (!field) {
      field = contour(this.spans(role, pose, angle))
      if (this.contours.size >= 16) this.contours.delete(this.contours.keys().next().value!)
      this.contours.set(key, field)
    }
    return field
  }

  draw(canvas: Canvas, role: Companion, pose: string, angle: number, from: string, blend: number, x: number, y: number): void {
    if (from !== pose && blend < 8 && this.ready(role)) {
      const cells = blend === 0 ? this.spans(role, from, angle) :
        inbetween(this.field(role, from, angle), this.field(role, pose, angle), blend/8)
      drawSilhouette(canvas, cells.length ? cells : this.spans(role, pose, angle), x, y)
      return
    }
    drawSilhouette(canvas, this.spans(role, pose, angle), x, y)
  }

  ready(role: Companion): boolean { return this.sets.has(role) }

  async load(role: Companion): Promise<void> {
    if (this.ready(role)) return
    const existing = this.pending.get(role)
    if (existing) return existing
    const task = this.read(role)
    this.pending.set(role, task)
    try { await task } finally { this.pending.delete(role) }
  }

  private async read(role: Companion): Promise<void> {
    const path = await resources.resolvePath('@' + role + '.poses')
    const data = await files.promises.readFile(path)
    const count = POSES[role].length * views(role)
    const offsets = new DataView(data.buffer, data.byteOffset, data.byteLength)
    if (offsets.getUint32(0, true) !== (count + 1) * 4 || offsets.getUint32(count * 4, true) !== data.length)
      throw new Error('Invalid pose table')
    this.sets.set(role, data)
  }

  spans(role: Companion, pose: string, angle: number): ArrayLike<number> {
    const data = this.sets.get(role)
    const index = POSES[role].indexOf(pose)
    if (!data || index < 0) return FIRST[role]
    const n = views(role)
    const slot = index * n + angle % n
    const offsets = new DataView(data.buffer, data.byteOffset, data.byteLength)
    return data.subarray(offsets.getUint32(slot * 4, true), offsets.getUint32((slot + 1) * 4, true))
  }
}

const inks = [{color: 0x276038}, {color: 0x42985c}, {color: 0x68f490}]
export function drawSilhouette(canvas: Canvas, cells: ArrayLike<number>, x: number, y: number): void {
  canvas.clear(0x000000)
  for (let i = 0; i < cells.length; i += 4) {
    const row = cells[i + 2]
    canvas.drawRect(inks[row >> 6], x + cells[i] / 4, y + (row & 63), (cells[i + 1] - cells[i]) / 4, cells[i + 3])
  }
}
