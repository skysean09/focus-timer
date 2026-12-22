/* focus. M02 — shared aggregation layer; uses the exact M01 active study segments. */
(function (root, factory) {
  const api = factory(typeof require === 'function' ? require('./core.js') : root.FocusCore);
  if (typeof module === 'object' && module.exports) module.exports = api;
  if (root) root.FocusMetrics = api;
})(typeof globalThis !== 'undefined' ? globalThis : this, function (C) {
  'use strict';

  function segmentEntries(state, now = Date.now()) {
    const sessions = state.draftSession ? state.sessions.concat(state.draftSession) : state.sessions;
    return sessions.flatMap(session => session.activeSegments.map(seg => ({
      subjectId: session.subjectId,
      subjectNameSnapshot: session.subjectNameSnapshot,
      start: seg.startAtMs,
      end: seg.endAtMs === null ? Math.max(seg.startAtMs, now) : seg.endAtMs
    })));
  }

  function sumInterval(entries, from, to) {
    if (to <= from) return 0;
    return entries.reduce((sum, seg) => sum + Math.max(0, Math.min(seg.end, to) - Math.max(seg.start, from)), 0);
  }

  function periodRange(mode, now = Date.now()) {
    const date = new Date(now);
    let start;
    let end;
    const bins = [];
    const pad = n => String(n).padStart(2, '0');
    if (mode === 'day') {
      start = C.localDayStart(now);
      end = C.nextLocalDay(start);
      for (let h = 0; h < 24; h++) {
        const d = new Date(start);
        d.setHours(h, 0, 0, 0);
        const next = new Date(d); next.setHours(h + 1, 0, 0, 0);
        bins.push({ startAtMs: d.getTime(), endAtMs: next.getTime(), label: pad(h) });
      }
    } else if (mode === 'week') {
      start = C.weekStart(now);
      const d = new Date(start);
      for (let i = 0; i < 7; i++) {
        const from = d.getTime(); d.setDate(d.getDate() + 1);
        bins.push({ startAtMs: from, endAtMs: d.getTime(), label: '월화수목금토일'[i] });
      }
      end = d.getTime();
    } else if (mode === 'month') {
      start = new Date(date.getFullYear(), date.getMonth(), 1).getTime();
      const d = new Date(start);
      while (d.getMonth() === date.getMonth()) {
        const from = d.getTime(), label = String(d.getDate());
        d.setDate(d.getDate() + 1);
        bins.push({ startAtMs: from, endAtMs: d.getTime(), label });
      }
      end = d.getTime();
    } else if (mode === 'year') {
      start = new Date(date.getFullYear(), 0, 1).getTime();
      for (let m = 0; m < 12; m++) {
        bins.push({ startAtMs: new Date(date.getFullYear(), m, 1).getTime(),
          endAtMs: new Date(date.getFullYear(), m + 1, 1).getTime(), label: `${m+1}월` });
      }
      end = new Date(date.getFullYear()+1, 0, 1).getTime();
    } else { throw new Error('지원하지 않는 조회 기간입니다.'); }
    return { start, end, bins };
  }

  function breakdown(state, from, to, now = Date.now()) {
    const entries = segmentEntries(state, now);
    const totals = new Map();
    for (const entry of entries) {
      const durationMs = sumInterval([entry], from, Math.min(to, now));
      if (durationMs <= 0) continue;
      const current = totals.get(entry.subjectId);
      if (current) current.durationMs += durationMs;
      else totals.set(entry.subjectId, { subjectId: entry.subjectId,
        name: state.subjects.find(s => s.id === entry.subjectId)?.name || entry.subjectNameSnapshot,
        durationMs });
    }
    return [...totals.values()].sort((a, b) => b.durationMs - a.durationMs);
  }

  function insight(state, mode, now = Date.now()) {
    const range = periodRange(mode, now);
    const entries = segmentEntries(state, now);
    const bins = range.bins.map(bin => ({ ...bin, durationMs: sumInterval(entries, bin.startAtMs, Math.min(bin.endAtMs, now)) }));
    const total = bins.reduce((sum, bin) => sum + bin.durationMs, 0);
    return { mode, startAtMs: range.start, endAtMs: range.end, totalMs: total,
      bins, subjects: breakdown(state, range.start, range.end, now) };
  }

  function weekdays(state, now = Date.now()) {
    const start = C.localDayStart(now);
    const data = Array.from({ length: 7 }, (_, i) => ({ weekday: i, label: '월화수목금토일'[i], durationMs: 0, days: 0 }));
    const entries = segmentEntries(state, now);
    for (let i = 55; i >= 0; i--) {
      const day = new Date(start); day.setDate(day.getDate() - i);
      const from = day.getTime();
      const dayIndex = (day.getDay() + 6) % 7;
      data[dayIndex].durationMs += sumInterval(entries, from, Math.min(C.nextLocalDay(from), now));
      data[dayIndex].days += 1;
    }
    return data.map(d => ({ ...d, averageMs: d.durationMs / d.days }));
  }

  function annualHeatmap(state, now = Date.now()) {
    return C.heatmapDays(state, now, 365);
  }

  function completedRows(state, { from = null, to = null, subjectId = '', sort = 'newest' } = {}) {
    const fromMs = from ? new Date(`${from}T00:00:00`).getTime() : -Infinity;
    const toMs = to ? C.nextLocalDay(new Date(`${to}T00:00:00`).getTime()) : Infinity;
    return state.sessions
      .filter(s => s.completedAtMs >= fromMs && s.completedAtMs < toMs && (!subjectId || s.subjectId === subjectId))
      .sort((a, b) => (sort === 'oldest' ? 1 : -1) * (a.completedAtMs - b.completedAtMs));
  }

  return { segmentEntries, sumInterval, periodRange, breakdown, insight, weekdays, annualHeatmap, completedRows };
});
