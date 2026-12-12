import type { Canvas } from 'rapp'
import type { Tree } from './forest'

/** All geometry is relative to the ground. A crown grows at the tips of existing branches. */
function tree(c: Canvas, x: number, y: number, h: number, growth: number, bare: boolean, far: boolean, seed: number) {
  const dark = far ? 0x1f513e : 0x347653
  const mid = far ? 0x347556 : 0x57b57b
  const light = far ? 0x478d63 : 0x9de1a3
  const twig = bare ? 0x88ae97 : mid
  const phase = (seed % 7 - 3) * 0.028
  function branch(bx: number, by: number, length: number, angle: number, level: number, id: number) {
    const ex = bx + Math.sin(angle) * length, ey = by - Math.cos(angle) * length
    c.drawLine({ color: twig, strokeWidth: Math.max(1, length * .088), antiAlias: true }, bx, by, ex, ey)
    if (!level) {
      if (bare) {
        c.drawCircle({ color: light, antiAlias: true }, ex, ey, Math.max(1, h * .026))
        return
      }
      const radius = h * (.046 + growth * .060) * (.85 + (id % 5) * .06)
      c.drawCircle({color: dark, antiAlias: true}, ex + radius * .4, ey + radius * .25, radius * 1.15)
      c.drawCircle({color: mid, antiAlias: true}, ex - radius * .35, ey, radius)
      c.drawCircle({color: light, antiAlias: true}, ex - radius * .55, ey - radius * .45, radius * .53)
      return
    }
    const turn = .39 + ((id * 3 + seed) % 8) * .035
    branch(ex, ey, length * .74, angle - turn, level - 1, id * 2)
    branch(ex, ey, length * .79, angle + turn * .91, level - 1, id * 2 + 1)
  }
  branch(x, y, h * .32, phase, bare || far ? 2 : 4, seed + 1)
}

export function landscape(c: Canvas, w: number, h: number, progress: number, winter: boolean, previous: Tree[], seed: number) {
  c.clear(0x000000)
  const ground = h * .91
  // The reserved opening in the middle keeps small seedlings visible against a dark sky.
  const slots = [.10,.87,.23,.74,.035,.95,.33,.65]
  previous.slice(-8).forEach((kind, i) => {
    const scale = kind === 'winter' ? .09 : .20 + i % 3 * .045
    tree(c, w * slots[i], ground - h * (.05 + (i % 3) * .035), h * scale, 1, kind === 'winter', true, i)
  })
  for (const [a,b,dy] of [[.08,.20,0],[.22,.33,-.012],[.42,.57,.008],[.64,.77,-.008],[.80,.90,.004]]) {
    c.drawLine({color:0x244733,strokeWidth:1}, w*a, ground+h*dy,w*b,ground+h*dy-h*.007)
  }
  const height = h * (winter ? .19 : .10 + .74 * progress)
  tree(c, w * .50, ground, height, progress, winter, false, seed)
}
