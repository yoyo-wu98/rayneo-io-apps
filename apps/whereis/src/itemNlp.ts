/**
 * itemNlp.ts — 中文物品提及/查询的轻量 NLP（纯函数，可单测）。
 *
 * 三类句式：
 *   放置型  "我的笔记本电脑放在包里了" / "车钥匙扔副驾了"
 *   携带型  "身份证带了" / "包里装着充电器"
 *   查询型  "我车钥匙丢哪儿了" / "我的包在哪"
 *
 * 物品识别 = 物品后缀表 + "我的X"结构 + 已知物品全名优先；
 * 语义地点 = 放置动词后面的成分（"放[在]包里" → 包里），作为 GPS 的文字补充。
 */

export interface Mention {
  item: string
  /** 文本里的语义地点提示（可能没有） */
  placeHint: string | null
  kind: 'place' | 'carry'
}

export interface Query {
  item: string
}

/** 物品后缀表：命中即认为是物品；越长越优先 */
export const KNOWN_WHITELIST = [
  '车钥匙', '家门钥匙', '钥匙', '笔记本电脑', '笔记本', '电脑', '平板', '手机',
  '背包', '书包', '手提包', '公文包', '包', '钱包', '卡包', '身份证', '证件', '驾照',
  '护照', '耳机', '眼镜', '雨伞', '阳伞', '伞', '充电器', '充电宝', '数据线', '水杯',
  '保温杯', '手表', '手环', '书', 'Kindle', 'kindle', 'iPad', 'ipad', '药', '口红',
  '纸巾', '工牌', '门禁卡', '银行卡', '交通卡', '相机', '镜头', '硬盘', 'U盘', 'u盘',
]

/** 放置动词：后半截是语义地点 */
const PLACE_RE = /(?:我的|咱的)?([^，。！？\s]{1,12}?)(?:放|搁|丢|扔|塞|挂|存|压|落|忘)(?:在|到|进|回|于)?([^，。！？\s]{1,10}?)(?:了|呢|啦|的)?$/
const CARRY_AFTER_RE = /(?:我的|咱的)?([^，。！？\s]{1,12}?)(?:装着|揣着|背着|收着)([^，。！？\s]{1,10})$/
const CARRY_RE = /(?:我的|咱的)?([^，。！？\s]{1,12}?)(?:带了|拿了|在身上)$/
const QUERY_RE = /(?:我的|咱的)?([^，。！？\s]{1,12}?)(?:放?在?哪儿|放?在?哪里|哪去了|哪儿去了|丢哪|丢哪儿|放在哪|在哪|在哪里|看到没|看到没有|看到哪儿|找不着了|找不到了|带了没|带了吗|带了没有|有没有带|拿了没|拿了吗)/

const QUERY_BAIT = /哪|哪儿|哪里|找不到|找不着|看到没|带了没|带了吗|拿了没|哪去了/

/** 从片段里按"最长后缀优先"识别物品名；识别不出返回 null */
export function pickItem(fragment: string, known: readonly string[] = KNOWN_WHITELIST): string | null {
  const f = fragment.trim()
  if (!f) return null
  const hits = known.filter((s) => f.includes(s))
  if (!hits.length) return null
  hits.sort((a, b) => b.length - a.length)
  const best = hits[0]
  const idx = f.lastIndexOf(best)
  let prefix = f.slice(0, idx)
  // 去 possessive/修饰：我(刚/新)买的、那个、这个、一个、咱/我们的
  prefix = prefix.replace(/^(?:我|咱|我们)?(?:刚|新)?买的/, '').replace(/^(?:那个|这个|一个)/, '')
  // 纯人称前缀直接去掉（我/我的/咱/我们的）
  if (/^(?:我|咱|我们)的?$/.test(prefix)) prefix = ''
  // 修饰词过长直接丢弃，只留物品本名
  if (prefix.length > 4) prefix = ''
  return (prefix + best).slice(-10)
}

export function extractMention(text: string, known: readonly string[] = KNOWN_WHITELIST): Mention | null {
  const t = text.trim()
  if (!t || QUERY_BAIT.test(t)) return null
  const place = t.match(PLACE_RE)
  if (place) {
    const item = pickItem(place[1], known) ?? cleanNoun(place[1])
    if (item) {
      let hint = place[2].trim()
      hint = hint.replace(/^(我的|咱的)/, '')
      return { item, placeHint: hint || null, kind: 'place' }
    }
  }
  const carryAfter = t.match(CARRY_AFTER_RE)
  if (carryAfter) {
    const item = pickItem(carryAfter[2], known) ?? pickItem(carryAfter[1], known)
    if (item) return { item, placeHint: null, kind: 'carry' }
  }
  const carry = t.match(CARRY_RE)
  if (carry) {
    const item = pickItem(carry[1], known)
    if (item) return { item, placeHint: null, kind: 'carry' }
  }
  return null
}

export function detectQuery(text: string, known: readonly string[] = KNOWN_WHITELIST): Query | null {
  const t = text.trim()
  const m = t.match(QUERY_RE)
  if (!m) return null
  const item = pickItem(m[1], known)
  return item ? { item } : null
}

/**
 * 拥有型（首次提及新物品）：
 *   "我买了个升降桌" / "这是我新买的键盘" / "升降桌是我的"
 * 开放式词表：不限后缀，量词/指代/尾助词剥离后取名词。
 */
const OWN_RE = /^(?:我|咱)(?:刚|新|又|才)?(?:买|换|有|多|添|入|收)(?:的|了){1,2}(?:一个|一只|一台|一部|一把|一张|一件|一双|一条|一瓶|一盒|一套|一辆|一本|一支|一根|一块|一袋|一箱|一只|个|只|台|部|把|张|件|双|条|瓶|盒|套|辆|本|支|根|块|袋|箱)?([^，。！？\s]{1,10})$/
const OWN_THIS_RE = /^(?:这|那|这个|那个)(?:是)?(?:我|咱)(?:(?:刚|新)?买的?|的)([^，。！？\s]{1,10})$/
const OWN_SUFFIX_RE = /^([^，。！？\s]{1,10})是(?:我|咱|我们)的$/

const MEASURE_WORDS = /^(?:一个|一只|一台|一部|一把|一张|一件|一双|一条|一瓶|一盒|一套|一辆|一本|一支|一根|一块|一袋|一箱|个|只|台|部|把|张|件|双|条|瓶|盒|套|辆|本|支|根|块|袋|箱)/
const BAD_RESIDUE = /[的了是我你他她这那有在和就都很还又再把被让]/

/** 开放式新物品名词清洗；洗不干净返回 null（宁缺勿滥，误注册比漏注册更烦） */
export function cleanNoun(raw: string): string | null {
  let s = raw.trim()
  // 循环剥离尾部助词/谓词残字（"到了"→"到"→空）
  for (let i = 0; i < 3; i++) {
    const next = s.replace(/[的了了呢啦嘛啊呀哇么吗哦哈到着过]$/, '')
    if (next === s) break
    s = next
  }
  s = s.replace(MEASURE_WORDS, '')
  // 形如"新升降桌"/"旧键盘"的修饰留一字；其余前缀修饰最多留 2 字（"红色升降桌"）
  const core = s.replace(/^(?:新|旧|小|大|老)/, '')
  if (!core || core.length < 1 || core.length > 8) return null
  if (BAD_RESIDUE.test(core)) return null
  return s.length <= core.length + 2 && s.length <= 6 ? s : core
}

export function extractNewItem(text: string): string | null {
  const t = text.trim()
  if (!t || QUERY_BAIT.test(t)) return null
  const m = t.match(OWN_RE) ?? t.match(OWN_THIS_RE) ?? t.match(OWN_SUFFIX_RE)
  if (!m) return null
  return cleanNoun(m[1])
}

export interface Utterance {
  type: 'mention' | 'query'
  item: string
  placeHint: string | null
  kind: 'place' | 'carry'
  /** true = 开放词表新物品，需用户确认入库 */
  isNew: boolean
}

/** 是否命中已知物品（双向子串："红色手提包"≈"手提包"） */
export function matchesKnown(item: string, knownItems: readonly string[]): boolean {
  return knownItems.some((k) => item.includes(k) || k.includes(item))
}

/** 总入口：已知物品（白名单∪已注册）直接记；未知但句式像拥有/放置 → 提议确认 */
export function classifyUtterance(text: string, knownItems: readonly string[]): Utterance | null {
  text = text.trim().replace(/[，。！？.!?]+$/, '')
    .replace(/^(?:请帮我记住|记一下|记住)[，,\s]*/, '')
    .replace(/^(?:我|我们)?(?:刚刚|刚才|刚|已经)?把/, '')
  const query = detectQuery(text, knownItems)
  if (query) return { type: 'query', item: query.item, placeHint: null, kind: 'carry', isNew: false }
  if (/没(?:有)?放|别放|不要放|打算放|准备放|要放|放错|不在|放在.+(?:吗|么)$/.test(text)) return null
  const mention = extractMention(text, knownItems)
  if (mention) {
    return {
      type: 'mention',
      item: mention.item,
      placeHint: mention.placeHint,
      kind: mention.kind,
      isNew: !matchesKnown(mention.item, knownItems),
    }
  }
  const novel = extractNewItem(text)
  if (novel) {
    return { type: 'mention', item: novel, placeHint: null, kind: 'carry', isNew: !matchesKnown(novel, knownItems) }
  }
  return null
}

/** 滚动 15 秒窗口 → 命中时的上下文文本 */
export interface WindowSeg {
  ts: number
  text: string
}

export function windowText(segs: readonly WindowSeg[], nowSec: number, spanSec = 15): string {
  return segs
    .filter((s) => nowSec - s.ts <= spanSec && s.text.trim())
    .map((s) => s.text.trim())
    .join('，')
    .slice(0, 120)
}
