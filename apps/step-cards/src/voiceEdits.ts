import { shelf, spokenManual, type Flow, type FlowId, type Notebook } from './flows.ts'

export interface EditPreview {
  title: string
  action: string
  text: string
  next: Notebook
}

function stepIndex(reference: string, current: number, count: number): number {
  if (reference === '这一步' || reference === '当前步骤' || reference === '当前这一步') {
    if (current >= count) throw Error('手册已完成，请说第几步')
    return current
  }
  if (reference === '最后一步') return count - 1
  const raw = reference.replace(/^第/, '').replace(/步$/, '').replace(/两/g, '二')
  const digits = '零一二三四五六七八九'
  let n = Number(raw)
  if (/^[一二三四五六七八九]$/.test(raw)) n = digits.indexOf(raw)
  const tens = raw.match(/^([一二三四五]?)十([一二三四五六七八九]?)$/)
  if (tens) n = (tens[1] ? digits.indexOf(tens[1]) : 1) * 10 + digits.indexOf(tens[2])
  if (!Number.isInteger(n) || n < 1 || n > count) throw Error('请说第 1 到第 ' + count + ' 步')
  return n - 1
}

function replaceFlow(book: Notebook, id: FlowId, flow: Flow, position: number): Notebook {
  const positions = { ...book.positions, [id]: position }
  if (id === 'lab' || id === 'kitchen') {
    return { ...book, positions, overrides: { ...book.overrides, [id]: flow } }
  }
  const manuals = book.manuals.slice()
  manuals[Number(id.slice('manual-'.length))] = flow
  return { ...book, positions, manuals }
}

function undoPreview(book: Notebook): EditPreview {
  const undo = book.undo
  if (!undo) throw Error('没有可以撤回的修改')
  const { id, before, origins } = undo
  const now = book.positions[id]
  // Undo should follow the user's current step even if they turned pages after editing.
  let position = undo.position
  if (now !== undo.afterPosition) {
    if (now === origins.length) position = before.steps.length
    else position = origins[now] >= 0 ? origins[now] : Math.min(now, before.steps.length - 1)
  }
  const next = replaceFlow(book, id, before, position)
  delete next.undo
  return { title: before.title, action: '撤回' + undo.action, text: undo.text, next }
}

const step = '(这一步|当前这一步|当前步骤|最后一步|第[零一二两三四五六七八九十0-9]+步)'
const insert = new RegExp('^(?:在)?' + step + '(前|后)(?:面|边)?[，,]?(?:插入|添加|加|增加|新增)(?:一步|1步)[，,:：]?(.*)$')
const rewrite = new RegExp('^(?:把|将)?' + step + '(?:改成|改为|修改为|换成)[，,:：]?(.*)$')
const remove = new RegExp('^(?:删除|删掉|去掉)' + step + '$')
const move = new RegExp('^(?:把|将)?' + step + '(?:移动到|移到|放到)' + step + '(前|后)(?:面|边)?$')

function stepText(input: string): string {
  const text = input.trim()
  if (!/[\p{L}\p{N}]/u.test(text) || [...text].length > 48) throw Error('请说出新步骤，最多 48 个字')
  return text
}

export function previewEdit(book: Notebook, transcript: string): EditPreview {
  const command = transcript.trim().replace(/[。！!?？]+$/, '').replace(/^(?:请|帮我|麻烦你)+/, '')
    .replace(/第\s*([0-9]+)\s*步/g, '第$1步').replace(/加\s*1\s*步/g, '加一步')
  if (/^(?:撤销|撤回)(?:刚才的修改|上次修改|上一步操作|修改)?$/.test(command)) return undoPreview(book)
  const target = command.match(/^在(.{1,24}?)(?:里面|里|中)[，,、 ]*(?=在|把|将|第|删|去|这|当前|最后)/)
  const id = target ? spokenManual(book, target[1]) : book.active
  const text = command.slice(target?.[0].length ?? 0).trim()
  const flow = shelf(book).find(entry => entry.id === id)!.flow
  const position = book.positions[id]
  const count = flow.steps.length
  const index = (ref: string) => stepIndex(ref, position, count)
  const rows = flow.steps.map((text, origin) => ({ text, origin }))
  const add = text.match(insert)
  const change = text.match(rewrite)
  const del = text.match(remove)
  const shift = text.match(move)
  let action: string, body: string, undoText: string
  if (add) {
    if (count >= 50) throw Error('每本最多 50 步，请先删掉一步')
    const at = index(add[1]) + Number(add[2] === '后')
    body = undoText = stepText(add[3])
    rows.splice(at, 0, { text: body, origin: -1 })
    action = '新增第 ' + (at + 1) + ' 步'
  } else if (change) {
    const at = index(change[1])
    body = stepText(change[2])
    undoText = rows[at].text
    if (body === undoText) throw Error('这一步的内容没有变化')
    rows[at].text = body
    action = '修改第 ' + (at + 1) + ' 步'
  } else if (del) {
    if (count === 1) throw Error('手册至少要保留一步')
    const at = index(del[1])
    body = undoText = rows.splice(at, 1)[0].text
    action = '删除第 ' + (at + 1) + ' 步'
  } else if (shift) {
    const from = index(shift[1]), anchor = index(shift[2])
    const to = anchor + Number(shift[3] === '后') - Number(from < anchor)
    if (from === anchor || from === to) throw Error('这一步已经在该位置')
    const row = rows.splice(from, 1)[0]
    rows.splice(to, 0, row)
    body = undoText = row.text
    action = '第 ' + (from + 1) + ' 步移到第 ' + (to + 1) + ' 步'
  } else {
    throw Error('请说「删除第二步」或「把这一步改成…」')
  }

  const origins = rows.map(row => row.origin)
  const rules: Record<number, string[]> = {}
  origins.forEach((origin, i) => {
    const previous = flow.stepRequirements?.[origin]
    if (previous) rules[i] = previous
  })
  const edited = { ...flow, steps: rows.map(row => row.text), stepRequirements: rules }
  let afterPosition = origins.indexOf(position)
  if (position === count) afterPosition = rows.length
  else if (afterPosition < 0) afterPosition = Math.min(position, rows.length - 1)
  const next = replaceFlow(book, id, edited, afterPosition)
  next.undo = { id, before: flow, position, afterPosition, origins, action, text: undoText }
  return { title: flow.title, action, text: body, next }
}
