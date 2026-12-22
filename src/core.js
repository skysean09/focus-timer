/* focus. v0.2.0 — timer + history operations. No DOM or external dependencies. */
(function (root, factory) {
  const api = factory();
  if (typeof module === 'object' && module.exports) module.exports = api;
  if (root) root.FocusCore = api;
})(typeof globalThis !== 'undefined' ? globalThis : this, function () {
  'use strict';

  const APP_VERSION = '0.2.0';
  const SCHEMA_VERSION = 1;
  const STORAGE_KEY = 'focus.app.state.v1';
  const LEGACY_KEY = 'focus_timer_v1';
  const MIN_SESSION_MS = 1000;
  const DEFAULT_GOAL_MINUTES = 300;

  const createDefaultState = () => ({
    schemaVersion: SCHEMA_VERSION,
    appVersion: APP_VERSION,
    revision: 0,
    selectedSubjectId: 'subject-math',
    preferences: { defaultSubjectId: 'subject-math', dailyGoalMinutes: DEFAULT_GOAL_MINUTES },
    subjects: [
      { id: 'subject-math', name: '수학', active: true, order: 0 },
      { id: 'subject-korean', name: '국어', active: true, order: 1 },
      { id: 'subject-english', name: '영어', active: true, order: 2 }
    ],
    draftSession: null,
    sessions: []
  });
  const copy = v => JSON.parse(JSON.stringify(v));
  const assert = (truth, reason) => { if (!truth) throw new Error(reason); };
  const isFiniteTimestamp = n => Number.isFinite(n) && n >= 0 && n <= 8640000000000000;

  function validateState(raw) {
    assert(raw && typeof raw === 'object' && !Array.isArray(raw), '저장 형식이 올바르지 않습니다.');
    assert(raw.schemaVersion === SCHEMA_VERSION, `지원하지 않는 저장 형식(${String(raw.schemaVersion)})입니다. 기록은 덮어쓰지 않았습니다.`);
    assert(Array.isArray(raw.subjects) && raw.subjects.length, '과목 정보가 잘못되었습니다.');
    assert(Array.isArray(raw.sessions) && raw.sessions.length <= 100000, '학습 기록 정보가 잘못되었습니다.');
    assert(Number.isInteger(raw.revision) && raw.revision >= 0, '저장 기록 버전이 잘못되었습니다.');
    const ids = new Set();
    raw.subjects.forEach(s => {
      assert(s && typeof s.id === 'string' && s.id.length > 0, '과목 ID가 잘못되었습니다.');
      assert(!ids.has(s.id), '과목 ID가 중복되었습니다.');
      ids.add(s.id);
      assert(typeof s.name === 'string' && s.name.trim().length > 0 && s.name.length <= 40, '과목 이름이 잘못되었습니다.');
      assert(typeof s.active === 'boolean', '과목 상태가 잘못되었습니다.');
    });
    assert(raw.subjects.some(s => s.active), '활성 과목이 없습니다.');
    assert(ids.has(raw.selectedSubjectId) && raw.subjects.some(s => s.id === raw.selectedSubjectId && s.active), '현재 과목 정보가 잘못되었습니다.');
    assert(raw.preferences && ids.has(raw.preferences.defaultSubjectId), '기본 과목 정보가 잘못되었습니다.');
    assert(Number.isFinite(raw.preferences.dailyGoalMinutes) && raw.preferences.dailyGoalMinutes > 0, '목표 시간 정보가 잘못되었습니다.');

    const sessionIds = new Set();
    const validateSegments = (segments, draftStatus) => {
      assert(Array.isArray(segments) && segments.length <= 50000, '측정 구간 정보가 잘못되었습니다.');
      let prevEnd = -1;
      let open = 0;
      segments.forEach((segment, index) => {
        assert(segment && isFiniteTimestamp(segment.startAtMs), '측정 시작 시각이 잘못되었습니다.');
        assert(segment.startAtMs >= prevEnd, '측정 구간이 겹치거나 역순입니다.');
        const end = segment.endAtMs;
        if (end === null) {
          open++;
          assert(draftStatus === 'RUNNING' && index === segments.length - 1, '열려 있는 측정 구간이 잘못되었습니다.');
        } else {
          assert(isFiniteTimestamp(end) && end >= segment.startAtMs, '측정 종료 시각이 잘못되었습니다.');
          prevEnd = end;
        }
      });
      assert(open === (draftStatus === 'RUNNING' ? 1 : 0), '측정 상태와 측정 구간이 맞지 않습니다.');
    };

    raw.sessions.forEach(s => {
      assert(s && typeof s.id === 'string' && !sessionIds.has(s.id), '완료 기록 ID가 중복되었습니다.');
      sessionIds.add(s.id);
      assert(typeof s.subjectId === 'string' && typeof s.subjectNameSnapshot === 'string', '완료 기록의 과목 정보가 잘못되었습니다.');
      assert(s.source === 'timer' || s.source === 'manual', '지원하지 않는 기록 유형입니다.');
      if (s.editedAtMs !== undefined) assert(isFiniteTimestamp(s.editedAtMs), '수정 시각이 올바르지 않습니다.');
      assert(isFiniteTimestamp(s.createdAtMs) && isFiniteTimestamp(s.completedAtMs) && s.completedAtMs >= s.createdAtMs, '완료 시각 정보가 잘못되었습니다.');
      validateSegments(s.activeSegments, 'COMPLETED');
      assert(s.activeSegments.length > 0 && durationOfSegments(s.activeSegments) >= MIN_SESSION_MS, '학습 기록의 공부 시간이 올바르지 않습니다.');
      assert(s.activeSegments.every(seg => seg.startAtMs >= s.createdAtMs && seg.endAtMs <= s.completedAtMs), '학습 구간이 기록 범위를 벗어났습니다.');
    });
    if (raw.draftSession) {
      const draft = raw.draftSession;
      assert(typeof draft.id === 'string' && !sessionIds.has(draft.id), '진행 중인 세션 ID가 잘못되었습니다.');
      assert(draft.status === 'RUNNING' || draft.status === 'PAUSED', '진행 상태가 잘못되었습니다.');
      assert(ids.has(draft.subjectId) && typeof draft.subjectNameSnapshot === 'string', '진행 과목 정보가 잘못되었습니다.');
      assert(isFiniteTimestamp(draft.createdAtMs), '진행 시작 시각이 잘못되었습니다.');
      validateSegments(draft.activeSegments, draft.status);
    }
    return raw;
  }

  function uniqueId() {
    if (typeof crypto !== 'undefined' && typeof crypto.randomUUID === 'function') return crypto.randomUUID();
    return `session-${Date.now()}-${Math.random().toString(36).slice(2)}`;
  }

  function newDraft(subject, now, id) {
    return {
      id, subjectId: subject.id, subjectNameSnapshot: subject.name,
      status: 'RUNNING', createdAtMs: now,
      activeSegments: [{ startAtMs: now, endAtMs: null }]
    };
  }

  function getSelectedSubject(state) {
    return state.subjects.find(s => s.id === state.selectedSubjectId && s.active);
  }

  function action(state, type, data = {}, now = Date.now(), makeId = uniqueId) {
    validateState(state);
    assert(isFiniteTimestamp(now), '현재 시각이 올바르지 않습니다.');
    const next = copy(state);
    let changed = true;
    let message = '';
    let saved = false;

    const closeOpen = draft => {
      const segment = draft.activeSegments[draft.activeSegments.length - 1];
      assert(segment && segment.endAtMs === null, '진행 중인 구간을 찾을 수 없습니다.');
      segment.endAtMs = Math.max(segment.startAtMs, now);
    };
    const finishDraft = () => {
      const draft = next.draftSession;
      if (!draft) return false;
      if (draft.status === 'RUNNING') closeOpen(draft);
      const duration = durationOfSegments(draft.activeSegments, now);
      if (duration >= MIN_SESSION_MS && !next.sessions.some(s => s.id === draft.id)) {
        next.sessions.push({
          id: draft.id, subjectId: draft.subjectId, subjectNameSnapshot: draft.subjectNameSnapshot,
          source: 'timer', createdAtMs: draft.createdAtMs, completedAtMs: Math.max(draft.createdAtMs, now, ...draft.activeSegments.map(seg => seg.endAtMs === null ? seg.startAtMs : seg.endAtMs)),
          activeSegments: draft.activeSegments
        });
        saved = true;
      }
      next.draftSession = null;
      return saved;
    };
    const draft = next.draftSession;

    // M02 records store active study time in the same interval representation
    // as M01. Manual or time-edited records place breaks at the end of the range.
    const prepareRecord = (input, exceptId = null) => {
      const subject = next.subjects.find(s => s.id === input.subjectId);
      assert(subject, '기록에 지정한 과목을 찾을 수 없습니다.');
      const start = Number(input.startAtMs);
      const end = Number(input.endAtMs);
      const breakMinutes = Number(input.breakMinutes);
      assert(Number.isInteger(start) && Number.isInteger(end) && isFiniteTimestamp(start) && isFiniteTimestamp(end), '시작·종료 시각을 확인해 주세요.');
      assert(start >= new Date(2000, 0, 1).getTime(), '2000년 이전 기록은 추가할 수 없습니다.');
      assert(end > start && end <= now + 1000, '종료 시각은 시작보다 늦고 현재보다 미래일 수 없습니다.');
      assert(end - start <= 24 * 3600000, '한 기록은 24시간 이내로 입력해 주세요.');
      assert(Number.isFinite(breakMinutes) && breakMinutes >= 0 && breakMinutes <= 1440, '휴식 시간은 0~1440분으로 입력해 주세요.');
      const duration = end - start - Math.round(breakMinutes * 60000);
      assert(duration >= MIN_SESSION_MS, '순공 시간은 최소 1초여야 합니다. 휴식 시간이 너무 길지 않은지 확인해 주세요.');
      // Reject overlapping input ranges to avoid accidental double counting.
      const otherSessions = next.sessions.filter(s => s.id !== exceptId);
      if (next.draftSession && next.draftSession.id !== exceptId) otherSessions.push(next.draftSession);
      for (const other of otherSessions) {
        const otherStart = other.createdAtMs;
        const otherEnd = other.status === 'RUNNING' ? now : other.status === 'PAUSED' ? Math.max(...other.activeSegments.map(x => x.endAtMs || x.startAtMs)) : other.completedAtMs;
        assert(!(start < otherEnd && end > otherStart), '기존 공부 기록과 시간이 겹칩니다. 겹치지 않게 입력해 주세요.');
      }
      return { subject, start, end, duration };
    };

    switch (type) {
      case 'START':
        if (draft) { changed = false; break; }
        next.draftSession = newDraft(getSelectedSubject(next), now, makeId());
        message = '집중을 시작했습니다.';
        break;
      case 'PAUSE':
        if (!draft || draft.status !== 'RUNNING') { changed = false; break; }
        closeOpen(draft);
        draft.status = 'PAUSED';
        message = '일시정지했습니다. 쉬는 시간은 순공에 포함되지 않습니다.';
        break;
      case 'RESUME':
        if (!draft || draft.status !== 'PAUSED') { changed = false; break; }
        draft.activeSegments.push({ startAtMs: Math.max(now, draft.activeSegments[draft.activeSegments.length - 1].endAtMs), endAtMs: null });
        draft.status = 'RUNNING';
        message = '다시 집중 중입니다.';
        break;
      case 'FINISH':
        if (!draft) { changed = false; break; }
        finishDraft();
        message = saved ? '순공 기록이 저장되었습니다.' : '1초 미만이라 기록을 저장하지 않았습니다.';
        break;
      case 'RESET':
        if (!draft) { changed = false; break; }
        next.draftSession = null;
        message = '현재 세션을 저장하지 않고 초기화했습니다.';
        break;
      case 'SELECT_SUBJECT': {
        const target = next.subjects.find(s => s.id === data.subjectId && s.active);
        assert(target, '과목을 찾을 수 없습니다.');
        if (target.id === next.selectedSubjectId) { changed = false; break; }
        const wasRunning = draft && draft.status === 'RUNNING';
        if (draft) finishDraft();
        next.selectedSubjectId = target.id;
        if (wasRunning) next.draftSession = newDraft(target, now, makeId());
        message = wasRunning ? `${target.name} 공부를 이어서 시작했습니다.` : `${target.name} 과목으로 변경했습니다.`;
        break;
      }
      case 'ADD_SUBJECT': {
        const name = String(data.name || '').trim();
        assert(name.length > 0 && name.length <= 20, '과목 이름은 1~20자로 입력해 주세요.');
        assert(!next.subjects.some(s => s.active && s.name.toLocaleLowerCase() === name.toLocaleLowerCase()), '같은 이름의 과목이 이미 있습니다.');
        next.subjects.push({ id: makeId(), name, active: true, order: next.subjects.length });
        message = `${name} 과목을 추가했습니다.`;
        break;
      }
      case 'RENAME_SUBJECT': {
        const subject = next.subjects.find(s => s.id === data.subjectId && s.active);
        assert(subject, '수정할 과목을 찾을 수 없습니다.');
        const name = String(data.name || '').trim();
        assert(name.length > 0 && name.length <= 20, '과목 이름은 1~20자로 입력해 주세요.');
        assert(!next.subjects.some(s => s.active && s.id !== subject.id && s.name.toLocaleLowerCase() === name.toLocaleLowerCase()), '같은 이름의 과목이 이미 있습니다.');
        if (name === subject.name) { changed = false; break; }
        subject.name = name;
        if (next.draftSession && next.draftSession.subjectId === subject.id) next.draftSession.subjectNameSnapshot = name;
        message = '과목 이름을 변경했습니다.';
        break;
      }
      case 'REMOVE_SUBJECT': {
        const subject = next.subjects.find(s => s.id === data.subjectId && s.active);
        assert(subject, '삭제할 과목을 찾을 수 없습니다.');
        assert(next.subjects.filter(s => s.active).length > 1, '과목은 최소 한 개 남겨야 합니다.');
        if (next.draftSession && next.draftSession.subjectId === subject.id) {
          // Do not allow a silent loss or completion of live study time.
          throw new Error('현재 공부 중인 과목은 종료·저장 또는 초기화한 뒤 삭제해 주세요.');
        }
        subject.active = false;
        if (next.selectedSubjectId === subject.id) next.selectedSubjectId = next.subjects.find(s => s.active).id;
        if (next.preferences.defaultSubjectId === subject.id) next.preferences.defaultSubjectId = next.selectedSubjectId;
        message = `${subject.name} 과목을 목록에서 숨겼습니다. 이전 기록은 남아 있습니다.`;
        break;
      }
      case 'SET_DEFAULT_SUBJECT': {
        const subject = next.subjects.find(s => s.id === data.subjectId && s.active);
        assert(subject, '기본 과목을 찾을 수 없습니다.');
        if (next.preferences.defaultSubjectId === subject.id) { changed = false; break; }
        next.preferences.defaultSubjectId = subject.id;
        if (!next.draftSession) next.selectedSubjectId = subject.id;
        message = `기본 과목을 ${subject.name}(으)로 설정했습니다.`;
        break;
      }
      case 'ADD_RECORD': {
        const record = prepareRecord(data);
        const id = makeId();
        assert(typeof id === 'string' && id && !next.sessions.some(s => s.id === id), '기록 ID를 만들지 못했습니다.');
        next.sessions.push({
          id, subjectId: record.subject.id, subjectNameSnapshot: record.subject.name,
          source: 'manual', createdAtMs: record.start, completedAtMs: record.end,
          activeSegments: [{ startAtMs: record.start, endAtMs: record.start + record.duration }],
          manualEstimatedRange: true
        });
        message = '직접 입력한 공부 기록을 저장했습니다.';
        break;
      }
      case 'EDIT_RECORD': {
        const target = next.sessions.find(s => s.id === data.id);
        assert(target, '수정할 기록을 찾지 못했습니다.');
        const record = prepareRecord(data, target.id);
        const previousDuration = durationOfSegments(target.activeSegments);
        const sameTiming = target.createdAtMs === record.start && target.completedAtMs === record.end &&
          previousDuration === record.duration;
        const sameSubject = target.subjectId === record.subject.id;
        if (sameTiming && sameSubject) { changed = false; break; }
        target.subjectId = record.subject.id;
        target.subjectNameSnapshot = record.subject.name;
        if (!sameTiming) {
          target.createdAtMs = record.start;
          target.completedAtMs = record.end;
          target.activeSegments = [{ startAtMs: record.start, endAtMs: record.start + record.duration }];
          target.manualEstimatedRange = true;
          delete target.legacyEstimatedRange;
        }
        target.editedAtMs = now;
        message = '학습 기록을 수정했습니다.';
        break;
      }
      case 'DELETE_RECORD': {
        const before = next.sessions.length;
        next.sessions = next.sessions.filter(s => s.id !== data.id);
        if (next.sessions.length === before) { changed = false; break; }
        message = '학습 기록을 삭제했습니다.';
        break;
      }
      case 'DELETE_RECORDS': {
        assert(Array.isArray(data.ids) && data.ids.length > 0, '삭제할 기록을 선택해 주세요.');
        const ids = new Set(data.ids);
        assert(ids.size === data.ids.length && next.sessions.filter(s => ids.has(s.id)).length === ids.size,
          '삭제 목록이 현재 기록과 맞지 않습니다. 다시 확인해 주세요.');
        next.sessions = next.sessions.filter(s => !ids.has(s.id));
        message = `${ids.size}개 기록을 삭제했습니다.`;
        break;
      }
      default:
        throw new Error(`지원하지 않는 동작: ${type}`);
    }
    if (changed) { next.revision += 1; next.appVersion = APP_VERSION; }
    validateState(next);
    return { state: next, changed, message, saved };
  }

  function durationOfSegments(segments, now = Date.now()) {
    return segments.reduce((sum, segment) => sum + Math.max(0, (segment.endAtMs === null ? Math.max(now, segment.startAtMs) : segment.endAtMs) - segment.startAtMs), 0);
  }

  function timerStatus(state) {
    return state.draftSession ? state.draftSession.status : 'IDLE';
  }

  function currentElapsed(state, now = Date.now()) {
    return state.draftSession ? durationOfSegments(state.draftSession.activeSegments, now) : 0;
  }

  function localDayStart(time) {
    const day = new Date(time);
    day.setHours(0, 0, 0, 0);
    return day.getTime();
  }

  function nextLocalDay(time) {
    const next = new Date(time);
    next.setHours(0, 0, 0, 0);
    next.setDate(next.getDate() + 1);
    return next.getTime();
  }

  function isoLocalDay(time) {
    const date = new Date(time);
    return `${date.getFullYear()}-${String(date.getMonth() + 1).padStart(2, '0')}-${String(date.getDate()).padStart(2, '0')}`;
  }

  function periodTotal(state, periodStart, periodEnd, now = Date.now()) {
    let sum = 0;
    const all = [...state.sessions, ...(state.draftSession ? [state.draftSession] : [])];
    for (const session of all) {
      for (const seg of session.activeSegments) {
        const end = seg.endAtMs === null ? Math.max(seg.startAtMs, now) : seg.endAtMs;
        sum += Math.max(0, Math.min(end, periodEnd) - Math.max(seg.startAtMs, periodStart));
      }
    }
    return sum;
  }

  function todayTotal(state, now = Date.now()) {
    return periodTotal(state, localDayStart(now), now, now);
  }

  function weekStart(now = Date.now()) {
    const date = new Date(now);
    date.setHours(0, 0, 0, 0);
    date.setDate(date.getDate() - (date.getDay() + 6) % 7);
    return date.getTime();
  }

  function weekTotal(state, now = Date.now()) {
    return periodTotal(state, weekStart(now), now, now);
  }

  function heatmapDays(state, now = Date.now(), count = 28) {
    assert(count > 0 && count <= 366, '잔디 표시 기간이 올바르지 않습니다.');
    const dates = [];
    const today = new Date(now);
    today.setHours(0, 0, 0, 0);
    today.setDate(today.getDate() - (count - 1));
    for (let i = 0; i < count; i++) {
      const start = today.getTime();
      const end = nextLocalDay(start);
      dates.push({ key: isoLocalDay(start), startAtMs: start, durationMs: periodTotal(state, start, Math.min(end, now), now) });
      today.setDate(today.getDate() + 1);
    }
    return dates;
  }

  function displaySubjectName(state, session) {
    const subject = state.subjects.find(s => s.id === session.subjectId);
    return subject && subject.active ? subject.name : session.subjectNameSnapshot;
  }

  function formatTimer(ms) {
    const seconds = Math.floor(Math.max(0, ms) / 1000);
    const hours = Math.floor(seconds / 3600);
    const minutes = Math.floor((seconds % 3600) / 60);
    const remainder = seconds % 60;
    return `${String(hours).padStart(2, '0')}:${String(minutes).padStart(2, '0')}:${String(remainder).padStart(2, '0')}`;
  }

  function formatHoursMinutes(ms) {
    const minutes = Math.floor(Math.max(0, ms) / 60000);
    return `${Math.floor(minutes / 60)}h ${String(minutes % 60).padStart(2, '0')}m`;
  }

  function migrateLegacy(legacy, makeId = uniqueId) {
    assert(legacy && typeof legacy === 'object' && !Array.isArray(legacy), '이전 버전 저장 데이터가 올바르지 않습니다.');
    assert(Array.isArray(legacy.sessions), '이전 기록 목록이 올바르지 않습니다.');
    const state = createDefaultState();
    let imported = 0;
    const names = Array.isArray(legacy.subjects) ? legacy.subjects.filter(s => typeof s === 'string' && s.trim() && s.length <= 20) : [];
    for (const name of names) {
      if (!state.subjects.some(s => s.name === name)) {
        state.subjects.push({ id: makeId(), name, active: true, order: state.subjects.length });
      }
    }
    for (const old of legacy.sessions) {
      assert(old && typeof old.subject === 'string' && old.subject.trim(), '이전 기록 과목이 올바르지 않습니다.');
      const duration = Number(old.durationMs);
      const ended = Number(old.endedAt);
      assert(Number.isFinite(duration) && duration > 0 && duration <= 365 * 24 * 3600000 && isFiniteTimestamp(ended) && ended >= duration, '이전 기록 시간에 오류가 있습니다. 자동 이관하지 않았습니다.');
      const cleanSubject = old.subject.trim().slice(0, 20);
      if (!state.subjects.some(s => s.name === cleanSubject)) state.subjects.push({ id: makeId(), name: cleanSubject, active: true, order: state.subjects.length });
      const subject = state.subjects.find(s => s.name === cleanSubject);
      state.sessions.push({
        id: makeId(), subjectId: subject.id, subjectNameSnapshot: subject.name, source: 'timer',
        createdAtMs: ended - duration, completedAtMs: ended,
        // Legacy storage contains a single duration, not real running intervals.
        activeSegments: [{ startAtMs: ended - duration, endAtMs: ended }],
        legacyEstimatedRange: true
      });
      imported++;
    }
    const selection = state.subjects.find(s => s.name === legacy.selectedSubject);
    if (selection) state.selectedSubjectId = selection.id;
    if (legacy.timer && (legacy.timer.running || legacy.timer.elapsedMs > 0)) {
      state.legacyDraftNotMigrated = true;
    }
    state.revision = 1;
    validateState(state);
    return { state, imported };
  }

  return {
    APP_VERSION, SCHEMA_VERSION, STORAGE_KEY, LEGACY_KEY, DEFAULT_GOAL_MINUTES,
    createDefaultState, validateState, migrateLegacy, action, timerStatus, currentElapsed,
    durationOfSegments, localDayStart, nextLocalDay, isoLocalDay, periodTotal,
    todayTotal, weekStart, weekTotal, heatmapDays, displaySubjectName,
    formatTimer, formatHoursMinutes
  };
});
