// Currency amounts are integer CNY fen. A proposal becomes an entry only at decide('nod').
export type Source = '语音' | '短信' | '通知'
export type Flow = '支出' | '收入' | '退款'
export interface Receipt {
  source: Source
  time: number
  cents: number
  flow: Flow
  merchant: string
  order: string
  event: string
}
export interface Decision extends Receipt { accepted: boolean }

function amountInFen(raw: string): number {
  const [yuan, fraction = ''] = raw.replace(/,/g, '').split('.')
  return Number(yuan) * 100 + Number(fraction.padEnd(2, '0'))
}

function spokenAmount(text: string): string {
  const digits = '零一二三四五六七八九'
  const normalized = text.replace(/([零一二两三四五六七八九十百千]+)(?:点([零一二三四五六七八九]{1,2}))?(?=元|块)/g,
    (_, whole: string, decimals?: string) => {
      let sum = 0, n = 0
      for (const ch of whole.replace(/两/g, '二')) {
        const digit = digits.indexOf(ch)
        if (digit >= 0) n = digit
        else { sum += (n || 1) * ({十: 10, 百: 100, 千: 1000}[ch] ?? 0); n = 0 }
      }
      return String(sum + n) + (decimals ? '.' + [...decimals].map(ch => digits.indexOf(ch)).join('') : '')
    })
  // Resolve spoken tenths and hundredths before accepting a whole-yuan match.
  const fraction = (c: string) => /[0-9]/.test(c) ? c : String(digits.indexOf(c.replace('两', '二')))
  return normalized.replace(/(?<![\d.])(\d+)(?:块|元)([零一二两三四五六七八九\d])([角毛分]?)(?:([零一二两三四五六七八九\d])分?)?(?=钱|了|[，。,.!！?？\s]|$)/g,
    (_, whole: string, digit: string, unit: string, fen?: string) => {
      const decimal = unit === '分' ? '0' + fraction(digit) : fraction(digit) + (fen ? fraction(fen) : '0')
      return whole + '.' + decimal + '元'
    })
}

export function parseReceipt(raw: string, source: Source, time: number, event = ''): Receipt | null {
  const text = spokenAmount(raw.slice(0, 1500).normalize('NFKC'))
  if (/未付款|收款码|待收款|请支付|支付密码|未扣款|验证码|动态码|校验码|失败|未支付|待支付|待付款|优惠券|待入账|待到账|退款中|申请退款|将退款|未到账|USD|HKD|美元|港币|港元|欧元|日元|美金/i.test(text)) return null
  const flow: Flow | null = /退款|退回/.test(text) ? '退款'
    : /收入|收款(?!方|人|商户|账户|银行|卡)|收到了?|入账|工资到账|转入/.test(text) ? '收入'
    : /消费|支出|扣款|付款|支付|花了|付了|花费|转出|买了/.test(text) ? '支出' : null
  if (!flow) return null
  // Only parse a single transaction amount. A balance or a credit limit is not a transaction.
  const portion = text.split(/(?:账户|可用|当前)?余额|可用额度/)[0]
  const values = [...portion.matchAll(/(?:[¥￥]\s*(\d+(?:,\d{3})*(?:\.\d{1,2})?)(?!\d|[.,]\d)|(?<![\d.])(?<!\d,)(\d[\d,]*(?:\.\d{1,2})?)\s*(?:元|块钱|块))/g)]
  if (values.length !== 1) return null
  const amount = values[0][1] || values[0][2]
  if (!/^(?:\d+|\d{1,3}(?:,\d{3})+)(?:\.\d{1,2})?$/.test(amount)) return null
  const cents = amountInFen(amount)
  if (!Number.isSafeInteger(cents) || cents <= 0 || cents > 1e10) return null
  const merchant = (text.match(/(?:商户|商家|对方)\s*[:：]\s*([^\s，。；,;]{1,24})/)?.[1]
    ?? text.match(/(?:我在|在|向)([^，。；\s]{1,20}?)(?:消费|付款|支付|花了|付了)/)?.[1] ?? '')
  const order = text.match(/(?:交易单号|交易号|订单号)\s*[:：#]?\s*([\w-]{6,48})/i)?.[1] ?? ''
  return { time, source, flow, cents, merchant, order, event }
}

export function relation(receipt: Receipt, previous: readonly Receipt[]): 'same' | 'possible' | 'new' {
  const similar = previous.filter(p => p.flow === receipt.flow && p.cents === receipt.cents)
  if (similar.some(p => (receipt.event && p.event === receipt.event && p.source === receipt.source) ||
      (receipt.order && p.order === receipt.order))) return 'same'
  if (similar.some(p => Math.abs(p.time - receipt.time) <= 180000 &&
      (!p.order || !receipt.order || p.order === receipt.order) &&
      (!p.merchant || !receipt.merchant || p.merchant === receipt.merchant))) return 'possible'
  return 'new'
}

export function decide(history: readonly Decision[], receipt: Receipt, gesture: 'nod' | 'shake'): Decision[] {
  if (gesture !== 'nod' || relation(receipt, history) === 'same') return [...history]
  return [...history, { ...receipt, accepted: true }]
}

export function totals(history: readonly Decision[], now: Date, period: 'day' | 'month') {
  const sums = { 支出: 0, 收入: 0, 退款: 0, count: 0 }
  for (const r of history) {
    const d = new Date(r.time)
    if (!r.accepted || d.getFullYear() !== now.getFullYear() || d.getMonth() !== now.getMonth()) continue
    if (period === 'day' && d.getDate() !== now.getDate()) continue
    sums[r.flow] += r.cents
    sums.count++
  }
  return sums
}

// Android exports one bounded batch after a user tap. Plain messages can also be pasted directly.
export function fromClipboard(raw: string, source: Source, time: number): Receipt[] {
  if (!raw.startsWith('NOD1\n')) {
    const one = parseReceipt(raw, source, time)
    return one ? [one] : []
  }
  if (raw.length > 65536) return []
  const batch: unknown = JSON.parse(raw.slice(5))
  if (!Array.isArray(batch)) return []
  const result: Receipt[] = []
  for (const item of batch.slice(0, 80)) {
    if (!item || !['短信', '通知'].includes(item.source) || typeof item.text !== 'string' ||
        typeof item.id !== 'string' || !item.id || item.id.length > 128 ||
        !Number.isSafeInteger(item.time) || item.time <= 0 || item.time > time + 60000) continue
    const receipt = parseReceipt(item.text, item.source, item.time, item.id)
    if (receipt) result.push(receipt)
  }
  return result
}
