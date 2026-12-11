// 'steps.length' is the completion screen. Each flow owns its own saved position.
export type FlowId = 'lab' | 'kitchen' | 'custom'
export interface Flow { title: string; steps: string[] }
export interface Notebook {
  active: FlowId
  positions: Record<FlowId, number>
  custom: Flow | null
}

const builtins: Record<'lab' | 'kitchen', Flow> = {
  lab: {
    title: '纸桥承重对比',
    steps: [
      '把两本等高的书相隔 10 厘米放好。',
      '把一张纸平铺在两本书上，搭成纸桥。',
      '在桥中央逐枚放硬币，记下纸桥下垂前的枚数。',
      '取另一张同样的纸，沿长边折成手风琴状，保持桥跨相同。',
      '在相同位置逐枚放入同样的硬币，记录枚数并比较两座纸桥。',
    ],
  },
  kitchen: {
    title: '酸奶燕麦杯',
    steps: [
      '取一个干净的杯子，倒入 30 克即食燕麦。',
      '加入 120 克酸奶，把杯底的燕麦也搅拌均匀。',
      '切半根香蕉，铺在燕麦上。',
      '撒上喜欢的果仁或果干，即可食用。',
    ],
  },
}

export const freshBook = (): Notebook => ({
  active: 'lab', positions: {lab: 0, kitchen: 0, custom: 0}, custom: null,
})

export function currentFlow(book: Notebook): Flow {
  if (book.active === 'custom' && book.custom) return book.custom
  return builtins[book.active === 'kitchen' ? 'kitchen' : 'lab']
}

const MAX_TITLE = 18
const MAX_STEP = 48
const MAX_STEPS = 50

export function parseFlow(text: string): Flow {
  if (text.length > 8000) throw new Error('文本过长，请拆成几套流程')
  const lines = text.trim().split(/\r?\n/).map(line => line.trim()).filter(Boolean)
  let title = '我的流程'
  if (lines[0]?.startsWith('#')) title = (lines.shift() ?? '').replace(/^#+\s*/, '').trim()
  if (!title || [...title].length > MAX_TITLE) throw new Error('标题请输入 1 至 18 个字')
  if (!lines.length || lines.length > MAX_STEPS) throw new Error('每行一步，支持 1 至 50 步')
  const steps = lines.map((line, i) => {
    const step = line.replace(/^(?:[-*]\s+|\d{1,2}(?:[)）、]|[.．](?!\d))\s*)/, '').trim()
    if (!step || [...step].length > MAX_STEP) throw new Error('第 ' + (i + 1) + ' 步请输入 1 至 48 个字')
    return step
  })
  return {title, steps}
}

export function restoreBook(raw: unknown): Notebook {
  if (raw == null) return freshBook()
  if (typeof raw !== 'string') throw new Error('invalid notebook')
  const value = JSON.parse(raw) as Notebook
  if (!value || !value.positions || !['lab','kitchen','custom'].includes(value.active))
    throw new Error('invalid notebook')
  if (value.custom !== null) {
    const f = value.custom
    if (!f || typeof f.title !== 'string' || !f.title.trim() || [...f.title].length > MAX_TITLE ||
        !Array.isArray(f.steps) || !f.steps.length || f.steps.length > MAX_STEPS ||
        !f.steps.every(s => typeof s === 'string' && s.trim() && [...s].length <= MAX_STEP)) throw new Error('invalid custom flow')
  }
  if (value.active === 'custom' && !value.custom) throw new Error('missing flow')
  for (const id of ['lab', 'kitchen', 'custom'] as const) {
    const limit = id === 'custom' ? value.custom?.steps.length ?? 0 : builtins[id].steps.length
    const index = value.positions[id]
    if (!Number.isInteger(index) || index < 0 || index > limit) throw new Error('invalid position')
  }
  return value
}
