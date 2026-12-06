'use strict';
const { test } = require('node:test');
const assert = require('node:assert/strict');
const C = require('../src/core.js');
const hours = n => n * 3600000;
const minutes = n => n * 60000;
const local = (year, month, day, h=0, m=0, s=0) => new Date(year, month - 1, day, h, m, s).getTime();
let idNo = 0;
const makeId = () => `test-${++idNo}`;
const step = (s, t, time, args = {}) => C.action(s, t, args, time, makeId).state;
const seed = () => C.createDefaultState();

test('T-001: first launch has empty data and IDLE 00:00:00', () => {
  const s = seed();
  assert.equal(C.timerStatus(s), 'IDLE');
  assert.equal(C.formatTimer(C.currentElapsed(s)), '00:00:00');
  assert.equal(s.sessions.length, 0);
  assert.equal(C.todayTotal(s), 0);
  assert.equal(C.weekTotal(s), 0);
});

test('T-002: pause excludes 10min, total 40+30=70min', () => {
  const at = local(2026,12,6,9);
  let s = step(seed(), 'START', at);
  s = step(s,'PAUSE',at + minutes(40));
  assert.equal(C.currentElapsed(s,at + minutes(50)),minutes(40));
  s = step(s,'RESUME',at + minutes(50));
  s = step(s,'FINISH',at + minutes(80));
  assert.equal(s.sessions.length,1);
  assert.equal(C.durationOfSegments(s.sessions[0].activeSegments),minutes(70));
  assert.equal(s.sessions[0].activeSegments.length,2);
});

test('T-003: PAUSED timer does not advance', () => {
  const at = local(2026,12,6,12);
  let s = step(seed(),'START',at);
  s = step(s,'PAUSE',at+minutes(3));
  assert.equal(C.currentElapsed(s,at+minutes(90)),minutes(3));
});

test('T-004/005: serialized reload restores both running and paused', () => {
  const at = local(2026,12,6,12);
  let s = step(seed(),'START',at);
  s = C.validateState(JSON.parse(JSON.stringify(s)));
  assert.equal(C.currentElapsed(s,at+minutes(42)),minutes(42));
  s = step(s,'PAUSE',at+minutes(42));
  s = C.validateState(JSON.parse(JSON.stringify(s)));
  assert.equal(C.currentElapsed(s,at+minutes(120)),minutes(42));
});

test('T-006: finish twice creates only one completed record', () => {
  const at = local(2026,12,6,12);
  let s = step(seed(),'START',at);
  s = step(s,'FINISH',at+minutes(5));
  const revision = s.revision;
  s = step(s,'FINISH',at+minutes(6));
  assert.equal(s.sessions.length,1);
  assert.equal(s.revision,revision);
});

test('T-008: reset discards only draft, never history', () => {
  const at = local(2026,12,6,12);
  let s = step(seed(),'START',at);
  s = step(s,'FINISH',at+minutes(10));
  s = step(s,'START',at+minutes(20));
  s = step(s,'RESET',at+minutes(50));
  assert.equal(s.draftSession,null);
  assert.equal(s.sessions.length,1);
  assert.equal(C.durationOfSegments(s.sessions[0].activeSegments),minutes(10));
});

test('T-009: switching while running ends old session and starts new one at exactly same ms', () => {
  const at = local(2026,12,6,12);
  let s = step(seed(),'START',at);
  s = step(s,'SELECT_SUBJECT',at+minutes(40),{subjectId:'subject-english'});
  assert.equal(s.sessions.length,1);
  assert.equal(s.sessions[0].subjectId,'subject-math');
  assert.equal(s.sessions[0].completedAtMs,at+minutes(40));
  assert.equal(s.draftSession.subjectId,'subject-english');
  assert.equal(s.draftSession.activeSegments[0].startAtMs,at+minutes(40));
  assert.equal(C.currentElapsed(s,at+minutes(60)),minutes(20));
});

test('T-010: switching while paused saves old and selects new but stays idle', () => {
  const at = local(2026,12,6,12);
  let s = step(seed(),'START',at);
  s = step(s,'PAUSE',at+minutes(18));
  s = step(s,'SELECT_SUBJECT',at+minutes(60),{subjectId:'subject-korean'});
  assert.equal(s.sessions.length,1);
  assert.equal(C.durationOfSegments(s.sessions[0].activeSegments),minutes(18));
  assert.equal(s.draftSession,null);
  assert.equal(s.selectedSubjectId,'subject-korean');
});

test('T-011: midnight running session splits 10min / 20min by local day', () => {
  const start = local(2026,12,6,23,50);
  let s = step(seed(),'START',start);
  s = step(s,'FINISH',start+minutes(30));
  const d1 = C.localDayStart(start);
  const d2 = C.nextLocalDay(start);
  const d3 = C.nextLocalDay(d2);
  assert.equal(C.periodTotal(s,d1,d2,start+minutes(30)),minutes(10));
  assert.equal(C.periodTotal(s,d2,d3,start+minutes(30)),minutes(20));
  assert.equal(C.todayTotal(s,start+minutes(30)),minutes(20));
});

test('T-012: Sunday to Monday applies Monday weekly boundary', () => {
  // 2026-12-06 is Sunday.
  const sunday = local(2026,12,6,23,50);
  let s = step(seed(),'START',sunday);
  s = step(s,'FINISH',sunday+minutes(30));
  assert.equal(C.weekTotal(s,sunday+minutes(30)),minutes(20));
  assert.equal(C.weekStart(sunday+minutes(30)),local(2026,12,7));
});

test('T-013: sessions shorter than a second are not recorded', () => {
  const start = local(2026,12,6,12);
  let s = step(seed(),'START',start);
  s = step(s,'FINISH',start+400);
  assert.equal(s.sessions.length,0);
});

test('T-014: core returns new state, source unchanged for safe storage transaction', () => {
  const old = seed();
  const result = C.action(old,'START',{},local(2026,12,6,12),makeId);
  assert.equal(old.draftSession,null);
  assert(result.state.draftSession);
});

test('T-015: duplicate completed ID or overlapping segments rejected', () => {
  const at = local(2026,12,6,12);
  let s = step(seed(),'START',at);
  s = step(s,'FINISH',at+minutes(10));
  s.sessions.push(JSON.parse(JSON.stringify(s.sessions[0])));
  assert.throws(() => C.validateState(s),/중복/);
});

test('T-016: throttled tab resumes based on wall clock without interval ticks', () => {
  const at = local(2026,12,6,12);
  const s = step(seed(),'START',at);
  assert.equal(C.currentElapsed(s,at+minutes(75)),minutes(75));
});

test('T-017: 28 days with empty history have no fake data', () => {
  assert.equal(C.heatmapDays(seed(),local(2026,12,6,12)).length,28);
  assert(C.heatmapDays(seed(),local(2026,12,6,12)).every(d => d.durationMs===0));
});

test('T-018: schema mismatch rejects without resetting data', () => {
  const s = seed(); s.schemaVersion = 999;
  assert.throws(() => C.validateState(s),/지원하지 않는 저장 형식/);
});

test('U-001: renamed subject preserves ID and draft keeps new displayed name', () => {
  const at = local(2026,12,6,12);
  let s = step(seed(),'START',at);
  s = step(s,'RENAME_SUBJECT',at+minutes(3),{subjectId:'subject-math',name:'미적분'});
  assert.equal(s.draftSession.subjectId,'subject-math');
  assert.equal(s.draftSession.subjectNameSnapshot,'미적분');
  assert.equal(s.subjects.find(x=>x.id==='subject-math').name,'미적분');
});

test('U-002: markup-looking subject name is stored as plain string', () => {
  const malicious = '<svg/onload=alert>'; 
  let s = step(seed(),'ADD_SUBJECT',local(2026,12,6,12),{name:malicious});
  assert.equal(s.subjects.find(x=>x.name===malicious).name,malicious);
});

test('U-003: removed subject retains completed sessions and snapshots', () => {
  const at = local(2026,12,6,12);
  let s = step(seed(),'START',at);
  s = step(s,'FINISH',at+minutes(12));
  s = step(s,'REMOVE_SUBJECT',at+minutes(13),{subjectId:'subject-math'});
  assert.equal(s.sessions.length,1);
  assert.equal(C.displaySubjectName(s,s.sessions[0]),'수학');
  assert.equal(C.weekTotal(s,at+minutes(13)),minutes(12));
});

test('U-004: whitespace, duplicates, overlong names are rejected', () => {
  assert.throws(()=>step(seed(),'ADD_SUBJECT',1,{name:' '}),/1~20/);
  assert.throws(()=>step(seed(),'ADD_SUBJECT',1,{name:'영어'}),/이미/);
  assert.throws(()=>step(seed(),'ADD_SUBJECT',1,{name:'가'.repeat(21)}),/1~20/);
});

test('UI data: draft time included in summary only once', () => {
  const at = local(2026,12,6,12);
  let s = step(seed(),'START',at);
  assert.equal(C.todayTotal(s,at+minutes(15)),minutes(15));
  s = step(s,'FINISH',at+minutes(15));
  assert.equal(C.todayTotal(s,at+minutes(15)),minutes(15));
});

test('legacy migration retains old completed entries, does not invent paused segments', () => {
  const end = local(2026,12,6,12);
  const migrated = C.migrateLegacy({
    subjects:['수학','탐구'], selectedSubject:'탐구',
    sessions:[{subject:'탐구',durationMs:minutes(31),endedAt:end}],
    timer:{running:true,startedAt:end,elapsedMs:0}
  }, makeId);
  assert.equal(migrated.imported,1);
  assert.equal(migrated.state.sessions[0].legacyEstimatedRange,true);
  assert.equal(migrated.state.selectedSubjectId,migrated.state.subjects.find(s=>s.name==='탐구').id);
  assert.equal(migrated.state.draftSession,null);
  assert.equal(migrated.state.legacyDraftNotMigrated,true);
});

test('hour display never wraps mathematically at 100 hours', () => {
  assert.equal(C.formatTimer(hours(101)+minutes(2)), '101:02:00');
});

test('invalid draft segments with multiple running entries rejected', () => {
  const s = seed();
  s.draftSession = { id:'bad',status:'RUNNING',subjectId:'subject-math',subjectNameSnapshot:'수학',createdAtMs:10,activeSegments:[{startAtMs:10,endAtMs:null},{startAtMs:20,endAtMs:null}]};
  assert.throws(()=>C.validateState(s));
});

test('subject switch after <1s does not leave a phantom completed record', () => {
  const at = local(2026,12,6,12);
  let s = step(seed(),'START',at);
  s = step(s,'SELECT_SUBJECT',at+400,{subjectId:'subject-english'});
  assert.equal(s.sessions.length,0);
  assert.equal(s.draftSession.subjectId,'subject-english');
});

test('paused session after midnight attributes study to correct day', () => {
  const at = local(2026,12,6,23,50);
  let s = step(seed(),'START',at);
  s = step(s,'PAUSE',at+minutes(7));
  s = step(s,'RESUME',at+minutes(22));
  s = step(s,'FINISH',at+minutes(43));
  assert.equal(C.periodTotal(s,C.localDayStart(at),C.nextLocalDay(at),at+minutes(43)),minutes(7));
  assert.equal(C.todayTotal(s,at+minutes(43)),minutes(21));
});

test('deleted subject cannot be removed while its draft is active', () => {
  const at = local(2026,12,6,12);
  const s = step(seed(),'START',at);
  assert.throws(() => step(s,'REMOVE_SUBJECT',at+minutes(1),{subjectId:'subject-math'}),/종료·저장/);
});

test('trying to delete the last subject is rejected', () => {
  const at = local(2026,12,6,12);
  let s = step(seed(),'REMOVE_SUBJECT',at,{subjectId:'subject-math'});
  s = step(s,'REMOVE_SUBJECT',at,{subjectId:'subject-korean'});
  assert.throws(()=>step(s,'REMOVE_SUBJECT',at,{subjectId:'subject-english'}),/최소/);
});

test('renamed completed subject uses its current name, deleted one uses snapshot', () => {
  const at = local(2026,12,6,12);
  let s = step(seed(),'START',at);
  s = step(s,'FINISH',at+minutes(4));
  s = step(s,'RENAME_SUBJECT',at+minutes(5),{subjectId:'subject-math',name:'미적'});
  assert.equal(C.displaySubjectName(s,s.sessions[0]),'미적');
  s = step(s,'REMOVE_SUBJECT',at+minutes(6),{subjectId:'subject-math'});
  assert.equal(C.displaySubjectName(s,s.sessions[0]),'수학');
});


test('default subject can be changed and becomes active when idle', () => {
  const at = local(2026,12,6,12);
  const s = step(seed(),'SET_DEFAULT_SUBJECT',at,{subjectId:'subject-english'});
  assert.equal(s.preferences.defaultSubjectId,'subject-english');
  assert.equal(s.selectedSubjectId,'subject-english');
});
