/**
 * itemStore.ts — 物品台账：最后一次提及的时间/位置/上下文（storage 持久化）。
 */

import { storage, type StorageValue } from 'rapp'

export interface ItemRecord {
  name: string
  mentionTs: number
  /** 命中时的 ~15s 语音上下文转写 */
  transcript: string
  kind: 'place' | 'carry'
  /** 语义地点（文本里"放在X"的 X），可能比坐标更有用 */
  placeHint: string | null
  lat: number | null
  lon: number | null
  accuracyM: number | null
}

const key = (name: string) => `item:${name}`
const INDEX_KEY = 'item:index'

export async function loadItem(name: string): Promise<ItemRecord | null> {
  const raw = (await storage.get(key(name))) as unknown as ItemRecord | null
  return raw && typeof raw.mentionTs === 'number' ? raw : null
}

export async function saveItem(rec: ItemRecord): Promise<void> {
  await storage.set(key(rec.name), rec as unknown as StorageValue)
  const idx = ((await storage.get(INDEX_KEY)) as unknown as string[] | null) ?? []
  if (!idx.includes(rec.name)) {
    idx.push(rec.name)
    await storage.set(INDEX_KEY, idx as unknown as StorageValue)
  }
}

export async function listItems(): Promise<string[]> {
  const idx = (await storage.get(INDEX_KEY)) as unknown as string[] | null
  return idx ?? []
}

export async function loadRecent(limit: number): Promise<ItemRecord[]> {
  const names = await listItems()
  const recs: ItemRecord[] = []
  for (const n of names) {
    const r = await loadItem(n)
    if (r) recs.push(r)
  }
  recs.sort((a, b) => b.mentionTs - a.mentionTs)
  return recs.slice(0, limit)
}

/** 相对时间人性化："3分钟前" "昨天 21:04" */
export function relTime(ts: number, nowMs = Date.now()): string {
  const diff = Math.max(0, nowMs - ts)
  const min = Math.floor(diff / 60000)
  if (min < 1) return '刚刚'
  if (min < 60) return `${min}分钟前`
  const d = new Date(ts)
  const hh = String(d.getHours()).padStart(2, '0')
  const mm = String(d.getMinutes()).padStart(2, '0')
  if (min < 60 * 24) return `今天 ${hh}:${mm}`
  return `${d.getMonth() + 1}/${d.getDate()} ${hh}:${mm}`
}
