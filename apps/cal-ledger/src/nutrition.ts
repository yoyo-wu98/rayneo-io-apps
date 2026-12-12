/**
 * nutrition.ts — 本地食堂菜知识库 + 中文报餐文本估算（纯函数，无网络）。
 *
 * LLM 不可用时的兜底：按菜名子串匹配知识库，默认份量估热量，
 * 支持"三个人/3人"人数解析、"大份/小份"份量系数。
 */

export interface Dish {
  name: string
  grams: number
  kcal: number
  /** 数据来源：知识库 / 大模型 / 兜底猜测 */
  source: 'kb' | 'llm' | 'guess'
}

export interface Estimate {
  rawText: string
  people: number
  dishes: Dish[]
  /** 整桌总量 */
  totalKcal: number
  /** 人均 */
  perPersonKcal: number
  confidence: 'high' | 'low'
}

interface KBEntry {
  name: string
  /** 额外可命中别名 */
  aliases?: string[]
  kcalPer100g: number
  /** 默认一份克重 */
  servingG: number
}

const KB: KBEntry[] = [
  { name: '米饭', aliases: ['饭'], kcalPer100g: 116, servingG: 150 },
  { name: '番茄炒蛋', aliases: ['西红柿炒蛋', '番茄鸡蛋'], kcalPer100g: 85, servingG: 200 },
  { name: '红烧肉', kcalPer100g: 470, servingG: 120 },
  { name: '回锅肉', kcalPer100g: 320, servingG: 120 },
  { name: '糖醋排骨', kcalPer100g: 290, servingG: 150 },
  { name: '宫保鸡丁', kcalPer100g: 180, servingG: 150 },
  { name: '鱼香肉丝', kcalPer100g: 160, servingG: 150 },
  { name: '青椒肉丝', kcalPer100g: 150, servingG: 120 },
  { name: '麻婆豆腐', kcalPer100g: 120, servingG: 150 },
  { name: '酸辣土豆丝', kcalPer100g: 90, servingG: 120 },
  { name: '炒青菜', aliases: ['青菜', '时蔬', '炒时蔬'], kcalPer100g: 45, servingG: 150 },
  { name: '可乐鸡翅', kcalPer100g: 210, servingG: 120 },
  { name: '炸鸡排', kcalPer100g: 290, servingG: 150 },
  { name: '水饺', kcalPer100g: 220, servingG: 250 },
  { name: '面条', aliases: ['汤面', '拉面'], kcalPer100g: 110, servingG: 300 },
  { name: '馒头', kcalPer100g: 223, servingG: 100 },
  { name: '包子', kcalPer100g: 220, servingG: 100 },
  { name: '煎饼', kcalPer100g: 160, servingG: 150 },
  { name: '白粥', aliases: ['粥', '小米粥'], kcalPer100g: 46, servingG: 250 },
  { name: '豆浆', kcalPer100g: 31, servingG: 300 },
  { name: '鸡蛋', aliases: ['煮鸡蛋', '茶叶蛋'], kcalPer100g: 144, servingG: 60 },
  { name: '薯条', kcalPer100g: 298, servingG: 100 },
  { name: '沙拉', aliases: ['蔬菜沙拉'], kcalPer100g: 60, servingG: 150 },
  { name: '苹果', kcalPer100g: 53, servingG: 200 },
  { name: '香蕉', kcalPer100g: 89, servingG: 120 },
  { name: '牛奶', kcalPer100g: 65, servingG: 250 },
]

const FILLER =
  /我吃了|我喝了|我今天吃了|中午吃了|晚上吃了|早上吃了|早餐|午餐|晚餐|宵夜|吃了|喝了|点了|加了|加|一份|一碗|一盘|一杯|一个|和|还有|跟|大概|大约|差不多|左右|请|帮我|记一下|记录|小碗|大碗/g

const PEOPLE_RE = /([一二两三四五六七八九]|十一|十二|十|\d{1,2})\s*(?:个?人)(?:一起)?(?:吃了?)?/

const CN_NUM: Record<string, number> = {
  一: 1, 二: 2, 两: 2, 三: 3, 四: 4, 五: 5, 六: 6, 七: 7, 八: 8, 九: 9, 十: 10, 十一: 11, 十二: 12,
}

export function parsePeople(text: string): number {
  const m = text.match(PEOPLE_RE)
  if (!m) return 1
  const v = CN_NUM[m[1]] ?? Number(m[1])
  return Number.isFinite(v) && v >= 1 && v <= 12 ? v : 1
}

function servingScale(size: string): number {
  if (size === '双倍') return 2
  if (/大|加量/.test(size)) return 1.5
  if (/小|少量/.test(size)) return 0.7
  return 1
}

const PORTION = /([一二两三四五六七八九十]|1[0-2]|[1-9]|半)?\s*(大|小|加量|双倍|少量)?\s*([份碗杯盘个只瓶盒块])?\s*$/

export function estimateLocally(rawText: string): Estimate {
  const text = rawText.trim()
  const people = parsePeople(text)
  const dishes: Dish[] = []
  const menu = text.replace(PEOPLE_RE, ' ')
  const names = KB.flatMap(entry => [entry.name, ...(entry.aliases ?? [])].map(hit => ({entry, hit})))
    .sort((a,b) => b.hit.length - a.hit.length)
  // Read left to right. A serving size applies only to the dish immediately after it.
  let rest = '', previousEnd = 0
  for (let i = 0; i < menu.length;) {
    const match = names.find(({hit}) => menu.startsWith(hit, i))
    if (!match) { i++; continue }
    const {entry, hit} = match
    const prefix = menu.slice(previousEnd, i)
    const portion = prefix.match(PORTION)!
    const [, number, size, unit] = portion
    const count = !number || !unit ? 1 : number === '半' ? .5 : CN_NUM[number] ?? Number(number)
    const grams = Math.round(entry.servingG * count * servingScale(size ?? ''))
    dishes.push({
      name: entry.name,
      grams,
      kcal: Math.round((entry.kcalPer100g * grams) / 100),
      source: 'kb',
    })
    rest += prefix.slice(0, portion.index) + ' '
    i += hit.length
    previousEnd = i
  }
  rest += menu.slice(previousEnd)

  const cleaned = rest.replace(FILLER, '').replace(PEOPLE_RE, '').trim()
  let confidence: 'high' | 'low' = 'high'
  if (dishes.length === 0) {
    dishes.push({ name: `其他（${cleaned.slice(0, 8) || '未识别'}）`, grams: 200, kcal: 300, source: 'guess' })
    confidence = 'low'
  } else if (cleaned.replace(/[\s,，、。.!！?？]/g, '').length >= 2) {
    dishes.push({ name: `其他（${cleaned.slice(0, 8)}）`, grams: 150, kcal: 220, source: 'guess' })
    confidence = 'low'
  }

  const totalKcal = dishes.reduce((s, d) => s + d.kcal, 0)
  return {
    rawText: text,
    people,
    dishes,
    totalKcal,
    perPersonKcal: Math.round(totalKcal / people),
    confidence,
  }
}
