import type { Canvas } from 'rapp'
import type { Tree } from './forest'

/** All geometry is relative to the ground. A crown grows at the tips of existing branches. */
function tree(c: Canvas, x: number, y: number, h: number, growth: number, bare: boolean, far: boolean, seed: number) {
  const dark = far ? 0x1f513e : 0x347653
  const mid = far ? 0x347556 : 0x57b57b
  const light = far ? 0x478d63 : 0x9de1a3
  const twig = bare ? 0x88ae97 : mid
  const phase = (seed % 7 - 3) * 0.022
  // Keep the same branch directions and leaf positions throughout one session.
  const variation = (id: number) => {
    const n = Math.sin(id * 83.17 + seed * 17.07) * 43758.5453
    return n - Math.floor(n)
  }
  function crown(cx: number, cy: number, id: number) {
    const r = h * (.048 + growth * .073) * (.73 + .5 * variation(id))
    const dot = (dx: number, dy: number, scale: number, color: number) =>
      c.drawCircle({color, antiAlias: true}, cx + r * dx, cy + r * dy, Math.max(.65, r * scale))
    dot(.26,.25,1.08,dark)
    dot(-.32,-.04,.93,mid)
    if (far || h < 25) { dot(-.5,-.49,.48,light); return }
    // Secondary shoots break up the outline without redrawing between growth stages.
    for (let i=0; i<5; i++) {
      const angle = i * 1.257 + variation(id + 31)
      const dx = Math.cos(angle), dy = Math.sin(angle)
      const size = .26 + .35 * variation(id * 9 + i)
      dot(dx,dy,size,dy > .3 ? dark : mid)
      if (dy < .3) dot(dx * 1.23 - .1,dy * 1.18 - .1,size * .55,light)
    }
  }
  function branch(bx: number, by: number, length: number, angle: number, level: number, id: number) {
    const ex = bx + Math.sin(angle) * length
    // Leave room for the outermost leaves, including on tall, upright specimens.
    const ey = Math.max(y - h * .82, by - Math.cos(angle) * length)
    c.drawLine({ color: twig, strokeWidth: Math.max(1, length * .088), antiAlias: true }, bx, by, ex, ey)
    if (!level) {
      if (bare) {
        c.drawCircle({ color: light, antiAlias: true }, ex, ey, Math.max(1, h * .026))
        return
      }
      crown(ex, ey, id)
      return
    }
    const turn = .35 + variation(id) * .48
    branch(ex, ey, length * (.58 + variation(2*id) * .27), angle * .75 - turn, level - 1, id * 2)
    branch(ex, ey, length * (.61 + variation(2*id+1) * .26), angle * .72 + turn * .82, level - 1, id * 2 + 1)
    if (!bare && !far && level === 3) crown(ex, ey - length * .6, id + 100)
  }
  branch(x, y, h * .29, phase, bare || far ? 2 : 4, seed + 1)
}

export function landscape(c: Canvas, w: number, h: number, progress: number, winter: boolean, previous: Tree[], seed: number) {
  c.clear(0x000000)
  const ground = h * .91
  // The reserved opening in the middle keeps small seedlings visible against a dark sky.
  const slots = [.10,.87,.23,.74,.035,.95,.33,.65]
  previous.slice(-8).forEach((kind, i) => {
    const scale = kind === 'winter' ? .09 : .20 + i % 3 * .045
    const margin = h * scale * .53
    const x = Math.max(margin, Math.min(w - margin, w * slots[i]))
    tree(c, x, ground - h * (.05 + (i % 3) * .035), h * scale, 1, kind === 'winter', true, i)
  })
  for (const [a,b,dy] of [[.08,.20,0],[.22,.33,-.012],[.42,.57,.008],[.64,.77,-.008],[.80,.90,.004]]) {
    c.drawLine({color:0x244733,strokeWidth:1}, w*a, ground+h*dy,w*b,ground+h*dy-h*.007)
  }
  const height = h * (winter ? .19 : .10 + .74 * progress)
  tree(c, w * .50, ground, height, progress, winter, false, seed)
}
