import test from 'node:test'
import assert from 'node:assert/strict'
import { readFileSync } from 'node:fs'
import { runInNewContext } from 'node:vm'

const html=readFileSync(new URL('../lifelog/editor.html',import.meta.url),'utf8')
const script=html.match(/<script>([\s\S]*?)<\/script>/)[1]

function editor() {
  const elements = Object.fromEntries([...html.matchAll(/\bid="([^"]+)"/g)].map(([,id]) =>
    [id,{value:'',focus(){},click(){}}]))
  let blob, filename
  const document = {
    getElementById:id=>elements[id],
    createElement:()=>({click(){filename=this.download}}),
  }
  runInNewContext(script,{
    document, window:{}, TextDecoder, Blob, confirm:()=>true, setTimeout(){},
    URL:{createObjectURL:file=>{blob=file;return 'blob:test'}},
  })
  return {
    ...elements,
    load(name,content) {
      const file={name,size:100,arrayBuffer:async()=>typeof content==='string'?Buffer.from(content):content}
      return elements.file.onchange({target:{files:[file]}})
    },
    async download(){
      elements.save.onclick()
      return {filename,body:Buffer.from(await blob.arrayBuffer()).toString('utf8')}
    },
  }
}

test('智记导出保留 Markdown 扩展名、UTF-8 文件头和原换行，不改变原文',async()=>{
  const e=editor()
  await e.load('会议记录.md','\ufeff# 会议\r\n周五\r\n')
  e.draft.value='# 会议\n周四\n'
  e.draft.oninput()
  assert.deepEqual(await e.download(),{filename:'会议记录-修订.md',body:'\ufeff# 会议\r\n周四\r\n'})
  assert.match(e.source.value,/周五/)
})

test('智记拒绝空白、二进制和错误编码，迟到的读取不会覆盖编辑或新文件',async()=>{
  const e=editor()
  await e.load('首份.txt','保留')
  for(const bad of [' ','NUL\0数据',Uint8Array.of(255,254,48)]){
    await e.load('无效.txt',bad)
    assert.equal(e.draft.value,'保留')
  }
  const first=e.load('迟到.txt','旧')
  e.draft.value='刚刚修改'
  e.draft.oninput()
  await first
  assert.equal(e.draft.value,'刚刚修改')
  await Promise.all([e.load('旧.txt','旧'),e.load('新.txt','新')])
  assert.equal(e.draft.value,'新')
})
