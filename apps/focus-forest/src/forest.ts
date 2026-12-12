export const DURATIONS = [5, 15, 25, 45] as const
export type Tree = 'green' | 'winter'
export interface Forest {
  minutes: number
  started: number | null
  grown: number
  winter: number
  recent: Tree[]
}

export function newForest(): Forest {
  return { minutes: 25, started: null, grown: 0, winter: 0, recent: [] }
}

export function restore(raw: unknown): Forest {
  if (raw == null || raw === '') return newForest()
  const f = JSON.parse(String(raw))
  const count = (v: unknown) => typeof v === 'number' && Number.isSafeInteger(v) && v >= 0
  if (!f || !DURATIONS.includes(f.minutes) || !(f.started === null || count(f.started)) ||
      !count(f.grown) || !count(f.winter) || !Array.isArray(f.recent) ||
      f.recent.length > 9 || f.recent.some((t: unknown) => t !== 'green' && t !== 'winter')) {
    throw Error('无法读取森林记录')
  }
  return f
}

export function remaining(f: Forest, now: number): number {
  const span = f.minutes * 60000
  return f.started === null ? span : Math.max(0, Math.min(span, f.started + span - now))
}

export function settle(f: Forest, now: number, giveUp = false): Forest {
  if (f.started === null) return f
  const complete = remaining(f, now) === 0
  if (!complete && !giveUp) return f
  const result: Tree = complete ? 'green' : 'winter'
  return { ...f, started: null, grown: f.grown + Number(complete), winter: f.winter + Number(!complete),
    recent: [...f.recent, result].slice(-9) }
}
