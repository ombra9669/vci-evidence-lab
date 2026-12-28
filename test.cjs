const test=require('node:test');
const assert=require('node:assert/strict');
const {sample}=require('./demo.cjs');
function setup(t){const lab=sample();t.after(lab.close);return lab}
test('排名与增幅分开计算，零基线和单快照不计算增幅',t=>{
  const rows=setup(t).report();
  assert.deepEqual(rows.map(r=>r.value),[220,160,90]);
  assert.deepEqual(rows.map(r=>r.growth),[null,'60.0%',null]);
  assert.match(rows[0].reason,/baseline/);
  assert.match(rows[2].reason,/insufficient/);
});
test('最新快照缺失的指标不沿用历史值',t=>{
  const lab=setup(t);lab.capture('plant',4,300,null);
  assert.deepEqual(lab.report('likes').map(r=>r.value),[12]);
  assert.throws(()=>lab.report('impressions'),/unknown metric/);
});
test('冲突快照阻断计算',t=>{
  const lab=setup(t);lab.capture('plant',3,175);
  const row=lab.report().find(r=>r.title==='阳台花园');
  assert.equal(row.growth,null);assert.match(row.reason,/conflicting/);
});
test('引文必须有原始记录，拒绝空引文和跨记录拼接',t=>{
  const lab=setup(t);
  assert.equal(lab.source('plant','接水盘'),1);
  assert.throws(()=>lab.source('plant',' '),/empty quote/);
  assert.throws(()=>lab.source('plant','花盆底部加了一个书桌'),/not contained/);
});
test('文本被改写后停止引用',t=>{
  const lab=setup(t);
  lab.db.exec("UPDATE content SET description='改写内容' WHERE id='plant'");
  assert.throws(()=>lab.source('plant','改写'),/origin unverified/);
});
test('来源许可变化后重新验证',t=>{
  const lab=setup(t);
  lab.db.exec("UPDATE content SET source_record_id=2 WHERE id='plant';UPDATE raw_record SET license='changed' WHERE id=2");
  assert.throws(()=>lab.source('plant','接水盘'),/authorization changed/);
});
