export interface GymPoint {
  x: number
  y: number
  scale: number
}

export const SPRITE_SIZE = 54
const TAU = 2 * Math.PI
const DURATION = 30
type Path = (phase: number) => [number, number]

function pattern(key: string, period: number, path: Path) {
  return {
    key, duration: DURATION,
    at(seconds: number, width: number, height: number, offset = 0): GymPoint {
      const t = Math.max(0, seconds)
      // Segment timing belongs to the scene. Faster travel can pass 30 route-seconds.
      const ramp = Math.min(1, t / 2)
      const envelope = ramp * ramp * (3 - 2 * ramp)
      const [x, y] = path(TAU * (t + offset) / period)
      const roomX = Math.max(0, (width - SPRITE_SIZE) / 2 - 2)
      const roomY = Math.max(0, (height - SPRITE_SIZE) / 2 - 7)
      return {
        x: width / 2 + envelope * Math.max(-1, Math.min(1, x)) * roomX,
        y: height / 2 + envelope * Math.max(-1, Math.min(1, y)) * roomY,
        scale: 1,
      }
    },
  }
}

// Adjacent cells trace a continuous route through six columns and five rows.
// The opening cell can vary without changing the stage entrance or its margins.
export const ROAM_CELLS = 30
export const CELL_SECONDS = 3.6
function roamCell(index: number): [number, number] {
  const n = ((index % ROAM_CELLS) + ROAM_CELLS) % ROAM_CELLS
  // Walk the perimeter and interior in a closed serpentine circuit.
  if (n < 5) return [-1, (n - 2) / 2]
  if (n >= 25) return [(30 - n) * .4 - 1, -1]
  const col = Math.floor((n - 5) / 4) + 1
  const row = (n - 5) % 4
  return [col * .4 - 1, ((col % 2 ? 4 - row : 1 + row) - 2) / 2]
}

function roam(a: number): [number, number] {
  const t = a / TAU
  const n = Math.floor(t)
  const u = t - n
  const points = [-1, 0, 1, 2].map(k => roamCell(n + k))
  const axis = (j: number) => {
    const [a,b,c,d] = points.map(p => p[j])
    return .5 * (2*b + (-a+c)*u + (2*a-5*b+4*c-d)*u*u + (-a+3*b-3*c+d)*u*u*u)
  }
  return [axis(0), axis(1)]
}

// A racetrack has a continuous tangent through both U-turns and long, level runs.
function sweep(angle: number): [number, number] {
  const radius = .12, straight = 2 * (1 - radius), arc = Math.PI * radius
  const lap = 2 * (straight + arc)
  let d = ((angle / TAU * lap + straight / 2) % lap + lap) % lap
  if (d < straight) return [radius - 1 + d, -.24]
  d -= straight
  if (d < arc) return [1 - radius + radius * Math.sin(d/radius), -.24 * Math.cos(d/radius)]
  d -= arc
  if (d < straight) return [1 - radius - d, .24]
  const end = (d - straight) / radius
  return [radius - 1 - radius * Math.sin(end), .24 * Math.cos(end)]
}

export const PATTERNS = [
  pattern('circle', 19, a => [0.34 * Math.sin(a), -Math.cos(a)]),
  pattern('eight', 33, a => [0.84 * Math.sin(a), 0.7 * Math.sin(2 * a)]),
  pattern('sweep', 25, sweep),
  pattern('free', CELL_SECONDS, roam),
]
