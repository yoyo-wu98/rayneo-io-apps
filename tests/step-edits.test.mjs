import test from 'node:test'
import assert from 'node:assert/strict'
import { appendManuals, currentFlow, freshBook, parseManuals, restoreBook, rulesFor, shelf } from '../apps/step-cards/src/flows.ts'
import { previewEdit } from '../apps/step-cards/src/voiceEdits.ts'

function example() {
  const manuals = parseManuals('# 桌面测量\n要求：以厘米为单位\n摆好直尺\n读取刻度\n要求：视线垂直\n记录读数\n整理桌面\n\n# 桌面清洁\n擦拭\n收好抹布')
  const book = appendManuals(freshBook(), manuals)
  book.positions[book.active] = 1
  return book
}

test('修改预览不写回，插入和移动后当前步骤及要求保持对应', () => {
  const original = example()
  const preview = previewEdit(original, '在这一步后面加一步，拍下刻度读数。')
  assert.equal(currentFlow(original).steps.length, 4)
  assert.equal(currentFlow(preview.next).steps[2], '拍下刻度读数')
  const moved = previewEdit(preview.next, '把第二步移到第四步后面。').next
  assert.deepEqual(currentFlow(moved).steps, ['摆好直尺','拍下刻度读数','记录读数','读取刻度','整理桌面'])
  assert.equal(moved.positions[moved.active], 3)
  assert.deepEqual(rulesFor(currentFlow(moved), 3), ['视线垂直','以厘米为单位'])
  assert.deepEqual(rulesFor(currentFlow(moved), 1), ['以厘米为单位'])
  const revised = previewEdit(moved, '把第四步改成，再读一次刻度并记录。').next
  assert.equal(currentFlow(revised).steps[3], '再读一次刻度并记录')
  const restored = previewEdit(restoreBook(JSON.stringify(revised)), '撤回刚才的修改。').next
  assert.deepEqual(currentFlow(restored), currentFlow(moved))
  assert.throws(() => previewEdit(restored, '撤回'), /没有/)
})

test('删除后恢复原位置和要求，撤回其他步骤时保留翻页结果', () => {
  const original = example()
  const removed = previewEdit(original, '删除第二步').next
  assert.deepEqual(previewEdit(original, '删除第 2 步。').next,removed)
  assert.equal(currentFlow(removed).steps[1], '记录读数')
  assert.deepEqual(previewEdit(removed, '撤销').next, original)
  removed.positions[removed.active] = 2
  const undone = previewEdit(removed, '撤回').next
  assert.equal(undone.positions[undone.active], 3)
  assert.deepEqual(rulesFor(currentFlow(undone), 1), ['视线垂直','以厘米为单位'])
})

test('跨手册改动只影响指定内容，内置手册重开后仍可撤回', () => {
  const book = example()
  const other = previewEdit(book, '在酸奶燕麦杯里，把第二步改成倒入90克酸奶')
  assert.equal(other.title, '酸奶燕麦杯')
  const saved = restoreBook(JSON.stringify(other.next))
  assert.equal(saved.active, book.active)
  assert.equal(shelf(saved)[1].flow.steps[1], '倒入90克酸奶')
  assert.deepEqual(shelf(previewEdit(saved,'撤回').next), shelf(book))
  assert.throws(() => previewEdit(book, '在桌面里，删除第二步'), /多本/)
})

test('拒绝位置不明、步骤越界、空白、删除唯一一步与超过上限的编辑', () => {
  const book = example()
  for (const text of ['删除第零步','删掉第十一步','把第四步移到第四步前面','删除第二步和第三步','把第一步改成，','在这一步后加一步'+'字'.repeat(49)]) {
    assert.throws(() => previewEdit(book,text), text)
  }
  const one = appendManuals(freshBook(), parseManuals('# 抄表\n记录数值'))
  assert.throws(() => previewEdit(one,'删除第一步'), /至少/)
  const full = appendManuals(freshBook(), parseManuals('# 量具\n'+'读数\n'.repeat(50)))
  assert.throws(() => previewEdit(full,'在第五十步后加一步，收纳'), /最多/)
  assert.equal(currentFlow(previewEdit(full,'把第五十步改为收纳').next).steps[49], '收纳')
})
