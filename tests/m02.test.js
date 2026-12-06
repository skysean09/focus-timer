const test = require('node:test');
const assert = require('node:assert/strict');
const C = require('../src/core.js');
const M = require('../src/metrics.js');
let serial=0;const makeId=()=>`new-id-${++serial}`;
const now = new Date(2026,11,6,20,0,0).getTime();
const at=(d,h=0,m=0)=>new Date(2026,11,d,h,m).getTime();
function add(s,{subjectId='subject-math',startAtMs=at(6,10),endAtMs=at(6,11),breakMinutes=0}={}){
  return C.action(s,'ADD_RECORD',{subjectId,startAtMs,endAtMs,breakMinutes},now,makeId).state;
}
const duration=(s)=>C.durationOfSegments(s.sessions[0].activeSegments);
test('M01 schema and storage key remain compatible with M02',()=>{
  const state=C.createDefaultState();
  assert.equal(C.SCHEMA_VERSION,1);assert.equal(C.STORAGE_KEY,'focus.app.state.v1');
  state.appVersion='0.1.0';
  assert.deepEqual(C.validateState(JSON.parse(JSON.stringify(state))),state);
});
test('new manual record stores correct duration/source and revision',()=>{
  const s=add(C.createDefaultState(),{breakMinutes:15});
  assert.equal(s.sessions.length,1);
  assert.equal(s.sessions[0].source,'manual');
  assert.equal(duration(s),45*60000);
  assert.equal(s.revision,1);
});
test('subject-only edit preserves precise original paused segments',()=>{
  let s=C.createDefaultState();
  s=C.action(s,'START',{},at(6,12),makeId).state;
  s=C.action(s,'PAUSE',{},at(6,12,20),makeId).state;
  s=C.action(s,'RESUME',{},at(6,12,30),makeId).state;
  s=C.action(s,'FINISH',{},at(6,12,50),makeId).state;
  const before=JSON.stringify(s.sessions[0].activeSegments);
  const record=s.sessions[0];
  const data={id:record.id,subjectId:'subject-korean',startAtMs:record.createdAtMs,endAtMs:record.completedAtMs,breakMinutes:10};
  s=C.action(s,'EDIT_RECORD',data,now,makeId).state;
  assert.equal(s.sessions[0].subjectId,'subject-korean');
  assert.equal(JSON.stringify(s.sessions[0].activeSegments),before);
  assert.equal(M.breakdown(s,at(6),at(7),now)[0].name,'국어');
});
test('time edit changes duration and all aggregate totals',()=>{
  let s=add(C.createDefaultState());
  const id=s.sessions[0].id;
  s=C.action(s,'EDIT_RECORD',{id,subjectId:'subject-english',startAtMs:at(6,10),endAtMs:at(6,12),breakMinutes:30},now,makeId).state;
  assert.equal(C.todayTotal(s,now),90*60000);
  assert.equal(M.insight(s,'day',now).totalMs,90*60000);
  assert.equal(M.insight(s,'month',now).subjects[0].name,'영어');
  assert.equal(s.sessions[0].source,'manual');
  assert.equal(s.sessions[0].manualEstimatedRange,true);
});
test('delete records changes chart, heatmap and totals immediately',()=>{
  let s=add(C.createDefaultState());
  const id=s.sessions[0].id;
  s=C.action(s,'DELETE_RECORD',{id},now,makeId).state;
  assert.equal(C.todayTotal(s,now),0);
  assert.equal(M.insight(s,'month',now).totalMs,0);
  assert.ok(M.annualHeatmap(s,now).every(day=>day.durationMs===0));
});
test('cannot add overlapping record',()=>{
  const s=add(C.createDefaultState());
  assert.throws(()=>add(s,{startAtMs:at(6,10,30),endAtMs:at(6,11,30)}),/겹쳐/);
});
test('adjacent records are allowed',()=>{
  let s=add(C.createDefaultState());
  s=add(s,{startAtMs:at(6,11),endAtMs:at(6,12)});
  assert.equal(s.sessions.length,2);
});
test('future end time rejected',()=>{
  assert.throws(()=>add(C.createDefaultState(),{startAtMs:now-60000,endAtMs:now+60000}),/미래/);
});
test('negative break and oversized break rejected',()=>{
  assert.throws(()=>add(C.createDefaultState(),{breakMinutes:-1}),/휴식/);
  assert.throws(()=>add(C.createDefaultState(),{breakMinutes:61}),/순공/);
});
test('no zero second study record',()=>{
  assert.throws(()=>add(C.createDefaultState(),{breakMinutes:60}),/순공/);
});
test('one record limited to 24 hour wall clock',()=>{
  assert.throws(()=>add(C.createDefaultState(),{startAtMs:at(4,10),endAtMs:at(6,10)}),/24시간/);
});
test('manual study cannot overlap active draft session',()=>{
  let s=C.action(C.createDefaultState(),'START',{},at(6,12),makeId).state;
  assert.throws(()=>add(s,{startAtMs:at(6,13),endAtMs:at(6,14)}),/겹쳐/);
});
test('double delete without matching IDs fails atomically',()=>{
  const s=add(C.createDefaultState());
  assert.throws(()=>C.action(s,'DELETE_RECORDS',{ids:['not-present']},now,makeId),/삭제 목록/);
  assert.equal(s.sessions.length,1);
});
test('bulk delete matching records only',()=>{
  let s=add(C.createDefaultState());
  s=add(s,{startAtMs:at(6,12),endAtMs:at(6,13)});
  const keep=s.sessions[1].id;
  s=C.action(s,'DELETE_RECORDS',{ids:[s.sessions[0].id]},now,makeId).state;
  assert.deepEqual(s.sessions.map(x=>x.id),[keep]);
});
test('completed rows filters by date, subject, order',()=>{
  let s=add(C.createDefaultState(),{startAtMs:at(5,10),endAtMs:at(5,11)});
  s=add(s,{subjectId:'subject-english',startAtMs:at(6,10),endAtMs:at(6,11)});
  assert.equal(M.completedRows(s,{from:'2026-12-06'}).length,1);
  assert.equal(M.completedRows(s,{to:'2026-12-05'}).length,1);
  assert.equal(M.completedRows(s,{subjectId:'subject-english'}).length,1);
  assert.equal(M.completedRows(s,{sort:'oldest'})[0].completedAtMs,at(5,11));
});
test('study across midnight allocates duration by study segments',()=>{
  let s=add(C.createDefaultState(),{startAtMs:at(5,23,30),endAtMs:at(6,0,30)});
  assert.equal(C.periodTotal(s,at(5),at(6),now),30*60000);
  assert.equal(C.periodTotal(s,at(6),at(7),now),30*60000);
  const y=M.annualHeatmap(s,now);
  assert.equal(y.at(-2).durationMs,30*60000);
  assert.equal(y.at(-1).durationMs,30*60000);
});
test('monthly chart bins sum equals period totals',()=>{
  let s=add(C.createDefaultState(),{startAtMs:at(5,23,30),endAtMs:at(6,0,30)});
  s=add(s,{startAtMs:at(6,11),endAtMs:at(6,12)});
  for (const mode of ['day','week','month','year']) {
    const report=M.insight(s,mode,now);
    assert.equal(report.totalMs,report.bins.reduce((acc,b)=>acc+b.durationMs,0));
    assert.equal(report.totalMs,report.subjects.reduce((acc,b)=>acc+b.durationMs,0));
  }
});
test('subject mix percentage derives from actual intervals',()=>{
  let s=add(C.createDefaultState(),{startAtMs:at(6,9),endAtMs:at(6,10)});
  s=add(s,{subjectId:'subject-korean',startAtMs:at(6,10),endAtMs:at(6,11)});
  const report=M.insight(s,'day',now);
  assert.equal(report.totalMs,120*60000);
  assert.deepEqual(report.subjects.map(x=>x.durationMs),[3600000,3600000]);
});
test('zero state charts are safe',()=>{
  const s=C.createDefaultState();
  for (const mode of ['day','week','month','year']) {
    const report=M.insight(s,mode,now);assert.equal(report.totalMs,0);
    assert.equal(report.subjects.length,0);
  }
  assert.equal(M.weekdays(s,now).length,7);
  assert.equal(M.annualHeatmap(s,now).length,365);
});
test('day/week/month/year bin counts match calendar',()=>{
  const s=C.createDefaultState();
  assert.equal(M.insight(s,'day',now).bins.length,24);
  assert.equal(M.insight(s,'week',now).bins.length,7);
  assert.equal(M.insight(s,'month',now).bins.length,31);
  assert.equal(M.insight(s,'year',now).bins.length,12);
});
test('ongoing study added to charts but not completed list',()=>{
  const s=C.action(C.createDefaultState(),'START',{},at(6,19),makeId).state;
  assert.equal(M.insight(s,'day',now).totalMs,3600000);
  assert.equal(M.completedRows(s,{}).length,0);
});
test('invalid session duration rejected by validation',()=>{
  const s=add(C.createDefaultState());
  s.sessions[0].activeSegments[0].endAtMs=s.sessions[0].activeSegments[0].startAtMs;
  assert.throws(()=>C.validateState(s),/공부 시간/);
});
test('existing M01 timer session remains valid',()=>{
  let s=C.createDefaultState();
  s=C.action(s,'START',{},at(6,11),makeId).state;
  s=C.action(s,'PAUSE',{},at(6,11,30),makeId).state;
  s=C.action(s,'FINISH',{},at(6,12),makeId).state;
  s.appVersion='0.1.0';
  assert.ok(C.validateState(s));
  assert.equal(M.insight(s,'month',now).totalMs,30*60000);
});
test('inactive legacy subject keeps study history',()=>{
  let s=add(C.createDefaultState());
  s=C.action(s,'REMOVE_SUBJECT',{subjectId:'subject-math'},now,makeId).state;
  assert.equal(M.insight(s,'month',now).subjects[0].name,'수학');
});
