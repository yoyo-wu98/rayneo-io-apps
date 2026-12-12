export type FlowId = 'lab' | 'kitchen' | `manual-${number}`
export interface Flow { title: string; steps: string[]; requirements?: string[]; stepRequirements?: Record<number, string[]> }
export interface Notebook {
  version: 2
  active: FlowId
  positions: Record<string, number>
  manuals: Flow[]
  overrides?: Partial<Record<'lab' | 'kitchen', Flow>>
  undo?: {
    id: FlowId
    before: Flow
    position: number
    afterPosition: number
    origins: number[]
    action: string
    text: string
  }
}

const builtins: Record<'lab' | 'kitchen', Flow> = {
  lab: {
    title: '纸桥承重对比',
    steps: [
      '把两本等高的书相隔 10 厘米放好。',
      '把一张纸平铺在两本书上，搭成纸桥。',
      '在桥中央一枚枚放硬币，记下纸桥下垂前放了多少枚。',
      '把另一张同样的纸沿长边来回折叠，搭在原来的两本书上。',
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
  version:2, active:'lab', positions:{lab:0,kitchen:0}, manuals:[],
})

export function shelf(book: Notebook): {id:FlowId, flow:Flow}[] {
  return [{id:'lab',flow:book.overrides?.lab ?? builtins.lab},{id:'kitchen',flow:book.overrides?.kitchen ?? builtins.kitchen},
    ...book.manuals.map((flow,i)=>({id:`manual-${i}` as const,flow}))]
}

export function currentFlow(book: Notebook): Flow {
  return shelf(book).find(entry=>entry.id===book.active)!.flow
}

export function rulesFor(flow: Flow,step: number): string[] {
  return [...(flow.stepRequirements?.[step] ?? []),...(flow.requirements ?? [])]
}

function shortText(value: unknown,max: number): value is string {
  return typeof value==='string' && !!value.trim() && [...value].length<=max
}

export function parseFlow(text: string): Flow {
  const lines=text.trim().split(/\r?\n/).map(s=>s.trim()).filter(Boolean)
  const title=lines[0]?.startsWith('#') ? lines.shift()!.replace(/^#+\s*/,'').trim() : '我的流程'
  if (!shortText(title,18)) throw Error('标题请输入 1 至 18 个字')
  const steps:string[]=[], requirements:string[]=[], stepRequirements:Record<number,string[]>={}
  for (const line of lines) {
    if (/^要求\s*[：:]/.test(line)) {
      const rule=line.replace(/^要求\s*[：:]\s*/,'')
      if (!shortText(rule,48)) throw Error('每条要求请输入 1 至 48 个字')
      const group=steps.length ? (stepRequirements[steps.length-1] ??= []) : requirements
      group.push(rule)
    } else {
      const step=line.replace(/^(?:[-*]\s+|\d{1,2}(?:[)）、]|[.．](?!\d))\s*)/,'').trim()
      if (!shortText(step,48)) throw Error('每步请输入 1 至 48 个字')
      steps.push(step)
    }
  }
  if (!steps.length || steps.length>50) throw Error('每行一步，每本支持 1 至 50 步')
  return {title,steps,requirements,stepRequirements}
}

export function parseManuals(text: string): Flow[] {
  if (text.length>120000) throw Error('请将这批手册分两次导入')
  return text.trim().split(/\r?\n(?=[ \t]*#[ \t]*[^#\s])/).map(parseFlow)
}

const normal = (s:string) => s.toLowerCase().replace(/[\s\p{P}]/gu,'')
export function appendManuals(book: Notebook, manuals: Flow[]): Notebook {
  const titles=new Set(shelf(book).map(e=>normal(e.flow.title)))
  const positions={...book.positions}
  for (const [i,flow] of manuals.entries()) {
    const key=normal(flow.title)
    if (!key || titles.has(key)) throw Error('手册重名，请改标题：'+flow.title)
    titles.add(key);positions['manual-'+(book.manuals.length+i)]=0
  }
  return {...book,active:`manual-${book.manuals.length}`,positions,manuals:[...book.manuals,...manuals]}
}

export function spokenManual(book:Notebook, transcript:string): FlowId {
  const all=shelf(book)
  const query=normal(transcript).replace(/^(?:请|帮我|我要|我想)*(?:打开|选择|切换到|切换|查看|进入)?/,'')
  if (!query) throw Error('没听清，请再说一次手册名')
  const exact=all.find(e=>normal(e.flow.title)===query)
  if (exact) return exact.id
  const ordinal=query.match(/^第([一二两三四五六七八九十零\d]+)本(?:手册)?$/)
  if (ordinal) {
    const n=ordinal[1].replace(/两/g,'二'), digits='零一二三四五六七八九'
    const parts=n.split('十')
    const value=/^\d+$/.test(n)?Number(n):parts.length===2 ? (parts[0]?digits.indexOf(parts[0]):1)*10+(parts[1]?digits.indexOf(parts[1]):0) : digits.indexOf(n)
    if (all[value-1]) return all[value-1].id
  }
  const hits=all.filter(e=>normal(e.flow.title).includes(query) || (e.id==='lab' && query==='纸桥试验'))
  if (hits.length===1) return hits[0].id
  throw Error(hits.length ? '多本手册的名称相近，请说全名或第几本' : '没有找到，请说手册名或第几本')
}

function validFlow(f:Flow): boolean {
  const rules=(v:unknown)=>Array.isArray(v)&&v.every(s=>shortText(s,48))
  return !!f && shortText(f.title,18) && Array.isArray(f.steps) && f.steps.length>0 && f.steps.length<=50 &&
    f.steps.every(s=>shortText(s,48)) && (f.requirements===undefined || rules(f.requirements)) &&
    (f.stepRequirements===undefined || (!!f.stepRequirements && typeof f.stepRequirements==='object' &&
    Object.entries(f.stepRequirements).every(([i,rs])=>/^\d+$/.test(i) && +i<f.steps.length && rules(rs))))
}

export function restoreBook(raw: unknown): Notebook {
  if (raw==null) return freshBook()
  if (typeof raw!=='string') throw Error('invalid notebook')
  const old=JSON.parse(raw)
  if (!old || !old.positions) throw Error('invalid notebook')
  let book:Notebook
  if (old.version===2) book=old
  else {
    if (old.version!==undefined || !['lab','kitchen','custom'].includes(old.active) ||
      (old.custom!==null && !validFlow(old.custom)) || (old.active==='custom' && !old.custom)) throw Error('invalid legacy notebook')
    book={version:2,active:old.active==='custom'?'manual-0':old.active,
      manuals:old.custom?[old.custom]:[],positions:{lab:old.positions.lab,kitchen:old.positions.kitchen}}
    if (old.custom) book.positions['manual-0']=old.positions.custom
  }
  if (!Array.isArray(book.manuals) || !book.manuals.every(validFlow)) throw Error('invalid manuals')
  if (book.overrides) {
    for (const id of ['lab','kitchen'] as const) {
      const flow = book.overrides[id]
      if (flow !== undefined && (!validFlow(flow) || flow.title !== builtins[id].title)) throw Error('invalid built-in manual')
    }
  }
  const entries=shelf(book)
  if (!entries.some(e=>e.id===book.active) || entries.some(({id,flow})=>{
    const i=book.positions[id];return !Number.isInteger(i) || i<0 || i>flow.steps.length
  })) throw Error('invalid progress')
  // An unreadable undo record must never prevent access to the saved manuals.
  const undo = book.undo
  if (undo) {
    const target = entries.find(e => e.id === undo.id)?.flow
    if (!target || !validFlow(undo.before) || target.title !== undo.before.title ||
        !Number.isInteger(undo.position) || undo.position < 0 || undo.position > undo.before.steps.length ||
        !Number.isInteger(undo.afterPosition) || undo.afterPosition < 0 || undo.afterPosition > target.steps.length ||
        !Array.isArray(undo.origins) || undo.origins.length !== target.steps.length ||
        undo.origins.some(i => !Number.isInteger(i) || i < -1 || i >= undo.before.steps.length) ||
        !shortText(undo.action, 32) || !shortText(undo.text, 48)) delete book.undo
  }
  return book
}
