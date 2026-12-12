import test from 'node:test'
import assert from 'node:assert/strict'
import { MotionFilter } from '../apps/motion-cues/src/motionFilter.ts'
import { drawDotField } from '../apps/motion-cues/src/cueRenderer.ts'
import { paginate, wrapArticle } from '../apps/motion-cues/src/readerContent.ts'
import { PATTERNS } from '../apps/eye-gym/src/eyeGymPatterns.ts'
import { estimateLocally, parsePeople } from '../apps/cal-ledger/src/nutrition.ts'
import { GestureDetector, defaultGestureConfig } from '../apps/spend-ledger/src/gestureDetect.ts'
import { classifyUtterance, KNOWN_WHITELIST, windowText } from '../apps/whereis/src/itemNlp.ts'
import { parseReceipt, relation, decide, totals, fromClipboard } from '../apps/spend-ledger/src/book.ts'

test('IMU 静止归零，运动点在弱档绘制，关档清空', () => {
  const f = new MotionFilter()
  assert.deepEqual(f.push(0, 0, 9.8), {x: 0, y: 0})
  for (let i = 0; i < 40; i++) {
    const p = f.push(5, 0, 9.8)
    assert.ok(p.x > 0 && p.x <= 84)
  }
  let dots = 0
  const frame = {width: 540, height: 180, offset: {x: 0, y: 0}, intensity: 0}
  for (const factor of [0, 0.6]) {
    drawDotField({drawCircle() { dots++ }}, {...frame, levelFactor: factor})
    assert.equal(dots, factor ? 8 : 0)
  }
})
test('短文分页均衡，换行避开行首标点和英文单词中间', () => {
  const canvas = {measureText:s=>({width:[...s].length})}
  const lines=wrapArticle(canvas,'渡船进港了，猫也来了。',5)
  assert.equal(lines.join(''),'渡船进港了，猫也来了。')
  assert.ok(lines.every(line=>line.length<=5 && !/^[，。]/.test(line)))
  assert.deepEqual(wrapArticle(canvas,'The first boat',7),['The','first','boat'])
  assert.deepEqual(paginate(['a','b','c','d','e','f'],5).map(p=>p.lines.length),[3,3])
  assert.deepEqual(wrapArticle(canvas,'abc',1),['a','b','c'])
})
test('强档急转时八个提示点仍在可视边带内，且不进入正文', () => {
  for (const [width,height] of [[540,186],[338,146],[320,72]]) {
    for (const x of [-84, 0, 84]) for (const y of [-84, 0, 84]) {
      const dots = []
      drawDotField({drawCircle(_,cx,cy,r){dots.push([cx,cy,r])}},
        {width,height,offset:{x,y},intensity:1,levelFactor:1})
      assert.equal(dots.length,8)
      for (const [cx,cy,r] of dots) {
        assert.ok(cx-r >= 0 && cx+r <= width && cy-r >= 0 && cy+r <= height)
        assert.ok(cx+r <= 56 || cx-r >= width-56)
      }
    }
  }
})
test('搭档四段共 120 秒，轨迹平滑进出并留足剪影边距', () => {
  assert.deepEqual(PATTERNS.map(p => p.key), ['circle','eight','sweep','free'])
  assert.equal(PATTERNS.reduce((n, p) => n + p.duration, 0), 120)
  for (const pattern of PATTERNS) for (let t = 0; t <= pattern.duration; t += 0.1) {
    const p = pattern.at(t, 540, 180)
    assert.ok(p.x >= 27 && p.x <= 513 && p.y >= 27 && p.y <= 153 && p.scale > 0)
  }
})
test('热量按人数均分，菜品个数不改变用餐人数', () => {
  assert.equal(parsePeople('两个鸡蛋'), 1)
  const e = estimateLocally('三个人吃了番茄炒蛋和米饭')
  assert.equal(e.people, 3)
  assert.equal(e.dishes.length, 2)
  assert.equal(e.perPersonKcal, Math.round(e.totalKcal / 3))
})
test('每道菜独立计算份量，半碗、重复菜名和人数互不影响', () => {
  const meal = estimateLocally('两个人吃了大碗米饭、半碗米饭、两个鸡蛋')
  assert.equal(meal.people,2)
  assert.deepEqual(meal.dishes.map(d=>d.grams),[225,75,120])
  assert.deepEqual(estimateLocally('一份番茄鸡蛋和一小份青菜').dishes.map(d=>d.grams),[200,105])
  assert.deepEqual(['十','十一','十二'].map(n=>parsePeople(n+'个人吃饭')),[10,11,12])
})
test('否定或计划中的位置不会覆盖已记录的地点', () => {
  const placed = classifyUtterance('记一下，我刚把钥匙放在门口了。',KNOWN_WHITELIST)
  assert.equal(placed.item,'钥匙')
  assert.equal(placed.placeHint,'门口')
  for(const s of ['钥匙没放在桌上','钥匙不在门口','钥匙准备放在沙发上','钥匙放在门口吗？'])
    assert.equal(classifyUtterance(s,KNOWN_WHITELIST),null,s)
})
test('自定义物品从提议、放置到查询，问句不会成为位置记录', () => {
  const name = '洗碗机'
  assert.equal(classifyUtterance('我买了个洗碗机。', KNOWN_WHITELIST).isNew, true)
  const known = [...KNOWN_WHITELIST, name]
  const put = classifyUtterance('我的洗碗机放在阳台了。', known)
  assert.equal(put.item, name); assert.equal(put.placeHint, '阳台'); assert.equal(put.isNew, false)
  assert.equal(classifyUtterance('我的洗碗机在哪？', known).type, 'query')
  assert.equal(classifyUtterance('我吃了个苹果', known), null)
  assert.equal(windowText([{ts:1,text:'前天'}, {ts:22,text:'阳台'}], 25), '阳台')
})
test('合成 IMU 可区分点头、摇头、静止', () => {
  for (const axis of ['nod', 'shake', 'still']) {
    const det = new GestureDetector(defaultGestureConfig())
    const events = []
    for (let i = 0; i < 80; i++) {
      const t = i / 50, v = 2 * Math.sin(4 * Math.PI * t)
      const g = det.push(axis === 'shake' ? v : 0, 0, 9.8 + (axis === 'nod' ? v : 0), t)
      if (g) events.push(g)
    }
    assert.deepEqual(events, axis === 'still' ? [] : [axis])
  }
})
const now = new Date(2026, 11, 11, 13).getTime()
const sms = parseReceipt('在食堂消费18.80元，订单号：AB123456，余额200.00元', '短信', now, 'sms-1')
test('三源交易解析，金额以分计，剔除非交易与含糊多金额', () => {
  assert.equal(sms.cents, 1880); assert.equal(sms.merchant, '食堂')
  assert.equal(parseReceipt('我在食堂花了十八点八元', '语音', now).cents, 1880)
  assert.equal(parseReceipt('支付18元 收款方：食堂', '通知', now).flow, '支出')
  assert.equal(parseReceipt('退款到账18元', '通知', now).flow, '退款')
  for (const s of ['可用余额18元','验证码1234，支付18元','待付款18元','支付失败18元','消费10美元', '消费12.345元', '消费10元和16元']) {
    assert.equal(parseReceipt(s, '通知', now), null, s)
  }
})
test('口述角分只生成一笔候选，金额小数超过两位时拒绝导入', () => {
  for(const [text,cents] of [['十八块五',1850],['三元五角六分',356],['八元五分',805],['18块5',1850]])
    assert.equal(parseReceipt('午饭花了'+text,'语音',now)?.cents,cents,text)
  assert.equal(parseReceipt('支付¥12.345','通知',now),null)
  assert.equal(parseReceipt('支付成功，18元','通知',now)?.cents,1800)
  assert.equal(parseReceipt('收入待到账12.00元','通知',now),null)
  assert.equal(parseReceipt('消费1,23元','通知',now),null)
})
test('点头才入账；跨源同单和重复导入只算一次', () => {
  assert.equal(decide([], sms, 'shake').length, 0)
  const entries = decide([], sms, 'nod')
  const notice = {...sms, source: '通知', event: 'pay-1', time: now + 5000}
  assert.equal(relation(notice, entries), 'same')
  assert.equal(decide(entries, notice, 'nod').length, 1)
  assert.equal(relation({...notice, event: '', order: ''}, entries), 'possible')
  assert.equal(relation({...notice, order: 'BB123456'}, entries), 'new')
  assert.equal(relation({...notice, flow: '退款'}, entries), 'new')
})
test('Android 批量格式保留时间与来源；按交易日期统计', () => {
  const batch = [{text: '收入0.01元', id: 'a', time: now, source: '通知'},
                 {text: '支出3元', id: 'b', time: now - 86400000, source: '短信'}]
  const receipts = fromClipboard('NOD1\n' + JSON.stringify(batch), '通知', now)
  const entries = receipts.reduce((acc,r) => decide(acc,r,'nod'), [])
  assert.deepEqual(totals(entries, new Date(now), 'day'), {支出:0, 收入:1, 退款:0, count:1})
  assert.deepEqual(totals(entries, new Date(now), 'month'), {支出:300, 收入:1, 退款:0, count:2})
})
