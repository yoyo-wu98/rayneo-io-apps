// Brief changes of posture use a single moving contour, including the negative
// space between legs, wing tips, or the folds of the paper plane.
const SIZE = 54
const AREA = SIZE * SIZE
interface Field {
  left: number; right: number; top: number; bottom: number
  edge: Float32Array; shade: Uint8Array
}

// Two chamfer passes give the distance to the nearest opposite pixel. Inside
// distances are positive, outside distances negative, with zero on the contour.
function distance(mask: Uint8Array, inside: boolean): Float32Array {
  const field = new Float32Array(AREA)
  for (let i = 0; i < AREA; i++) field[i] = (mask[i] > 0) === inside ? 100 : 0
  for (const step of [1, -1]) {
    for (let y = step > 0 ? 0 : SIZE - 1; y >= 0 && y < SIZE; y += step) {
      for (let x = step > 0 ? 0 : SIZE - 1; x >= 0 && x < SIZE; x += step) {
        const i = y * SIZE + x, j = i - step * SIZE
        if (!field[i]) continue
        const prev = x - step >= 0 && x - step < SIZE
        if (prev) field[i] = Math.min(field[i], field[i-step] + 1)
        if (j < 0 || j >= AREA) continue
        field[i] = Math.min(field[i], field[j] + 1)
        if (prev) field[i] = Math.min(field[i], field[j-step] + 1.414)
        if (x + step >= 0 && x + step < SIZE) field[i] = Math.min(field[i], field[j+step] + 1.414)
      }
    }
  }
  return field
}

export function contour(spans: ArrayLike<number>): Field {
  const shade = new Uint8Array(AREA)
  let left = SIZE, top = SIZE, right = 0, bottom = 0
  for (let i = 0; i < spans.length; i += 4) {
    const x0 = Math.floor(spans[i] / 4), x1 = Math.ceil(spans[i+1] / 4)
    const y0 = spans[i+2] & 63, y1 = y0 + spans[i+3], ink = 1 + (spans[i+2] >> 6)
    left = Math.min(left, x0); right = Math.max(right, x1)
    top = Math.min(top, y0); bottom = Math.max(bottom, y1)
    for (let y = y0; y < y1; y++) shade.fill(ink, y * SIZE + x0, y * SIZE + x1)
  }
  const edge = distance(shade, true), outside = distance(shade, false)
  for (let i = 0; i < AREA; i++) edge[i] -= outside[i]
  return {left, right, top, bottom, edge, shade}
}

const lerp = (a: number, b: number, t: number) => a + (b-a)*t
const coord = (x: number) => Math.max(0, Math.min(SIZE-1, Math.floor(x)))

export function inbetween(a: Field, b: Field, t: number): number[] {
  const left = lerp(a.left,b.left,t), right = lerp(a.right,b.right,t)
  const top = lerp(a.top,b.top,t), bottom = lerp(a.bottom,b.bottom,t)
  const cells: number[] = []
  for (let y = Math.floor(top); y < bottom; y++) {
    const v = (y+.5-top)/(bottom-top)
    const ay = coord(lerp(a.top,a.bottom,v))*SIZE, by = coord(lerp(b.top,b.bottom,v))*SIZE
    let last = 0, start = 0
    for (let x = Math.floor(left); x <= Math.ceil(right); x++) {
      const u = (x+.5-left)/(right-left)
      const ai = ay + coord(lerp(a.left,a.right,u)), bi = by + coord(lerp(b.left,b.right,u))
      const solid = u >= 0 && u < 1 && v >= 0 && v < 1 && lerp(a.edge[ai], b.edge[bi], t) > 0
      const ink = solid ? Math.round(lerp(a.shade[ai] || b.shade[bi], b.shade[bi] || a.shade[ai], t)) : 0
      if (ink !== last) {
        if (last) cells.push(4*start, 4*x, y+64*(last-1), 1)
        start = x; last = ink
      }
    }
  }
  return cells
}
