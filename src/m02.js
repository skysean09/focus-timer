/* focus. M02 — history and insights UI; M01 remains the source of truth. */
(() => {
  'use strict';
  const C = window.FocusCore;
  const M = window.FocusMetrics;
  const app = window.FocusApp;
  const $ = id => document.getElementById(id);
  const navLinks = [...document.querySelectorAll('.bottom-nav a[href^="#"]')];
  const history = { page: 1, pageSize: 20 };
  let insightMode = 'month';
  let editingId = null;
  let updating = false;
  const el = {
    historyRange: $('historyRange'), historySubject: $('historySubject'), historySort: $('historySort'),
    customRange: $('customRange'), historyFrom: $('historyFrom'), historyTo: $('historyTo'),
    historyCount: $('historyCount'), historySum: $('historySum'), historyList: $('historyList'),
    historyPrev: $('historyPrev'), historyNext: $('historyNext'), historyPageInfo: $('historyPageInfo'),
    deleteFiltered: $('deleteFiltered'), addRecord: $('addRecord'), recordDialog: $('recordDialog'),
    recordForm: $('recordForm'), recordTitle: $('recordDialogTitle'), recordSubject: $('recordSubject'),
    recordStart: $('recordStart'), recordEnd: $('recordEnd'), recordBreak: $('recordBreak'),
    recordNet: $('recordNet'), recordError: $('recordError'), recordSave: $('recordSave'),
    recordCancel: $('recordCancel'), recordClose: $('recordClose'),
    insightTotal: $('insightTotal'), insightSessionCount: $('insightSessionCount'),
    insightTopSubject: $('insightTopSubject'), insightTopDuration: $('insightTopDuration'),
    trendChart: $('trendChart'), trendDescription: $('trendDescription'),
    subjectBreakdown: $('subjectBreakdown'), weekdayChart: $('weekdayChart'), annualHeatmap: $('annualHeatmap')
  };

  const niceTime = ms => new Date(ms).toLocaleTimeString('ko-KR', { hour: '2-digit', minute: '2-digit', hour12: false });
  const niceDay = ms => new Date(ms).toLocaleDateString('ko-KR', { year: 'numeric', month: '2-digit', day: '2-digit' });
  const msLabel = ms => C.formatHoursMinutes(ms);
  const child = (tag, cls, text) => { const e = document.createElement(tag); if (cls) e.className = cls; if (text !== undefined) e.textContent = text; return e; };
  const put = (parent, ...nodes) => { parent.append(...nodes); return parent; };
  const localInputValue = ms => {
    const d = new Date(ms);
    return `${d.getFullYear()}-${String(d.getMonth()+1).padStart(2,'0')}-${String(d.getDate()).padStart(2,'0')}T${String(d.getHours()).padStart(2,'0')}:${String(d.getMinutes()).padStart(2,'0')}:${String(d.getSeconds()).padStart(2,'0')}.${String(d.getMilliseconds()).padStart(3,'0')}`;
  };

  function navigate() {
    const target = ['timer','history','insights'].includes(location.hash.slice(1)) ? location.hash.slice(1) : 'timer';
    document.querySelector('.dashboard').hidden = target !== 'timer';
    document.querySelector('.headline').hidden = target !== 'timer';
    $('history').hidden = target !== 'history';
    $('insights').hidden = target !== 'insights';
    navLinks.forEach(a => {
      const active = a.getAttribute('href') === '#' + target;
      a.classList.toggle('current', active);
      if (active) a.setAttribute('aria-current', 'page'); else a.removeAttribute('aria-current');
    });
    document.title = `focus. — ${target === 'timer' ? '순공 타이머' : target === 'history' ? '학습 기록' : '학습 통계'}`;
    if (target === 'history') renderHistory();
    if (target === 'insights') renderInsights();
  }

  function filterArgs() {
    const now = Date.now();
    const mode = el.historyRange.value;
    let from = null, to = null;
    if (mode === 'week' || mode === 'month') {
      const start = new Date(); start.setHours(0,0,0,0);
      start.setDate(start.getDate() - (mode === 'week' ? 6 : 29));
      from = C.isoLocalDay(start.getTime());
    } else if (mode === 'custom') {
      from = el.historyFrom.value || null;
      to = el.historyTo.value || null;
    }
    return { from, to, subjectId: el.historySubject.value, sort: el.historySort.value };
  }

  function currentRows() { return M.completedRows(app.getState(), filterArgs()); }

  function refreshSubjectFilters() {
    const state = app.getState();
    const previous = el.historySubject.value;
    el.historySubject.replaceChildren(child('option', '', '전체 과목'));
    el.historySubject.options[0].value = '';
    state.subjects.forEach(s => {
      const o = child('option', '', s.name + (s.active ? '' : ' (보관됨)'));
      o.value = s.id;
      el.historySubject.append(o);
    });
    el.historySubject.value = state.subjects.some(s => s.id === previous) ? previous : '';
  }

  function renderHistory() {
    if ($('history').hidden) return;
    const state = app.getState();
    const args = filterArgs();
    el.customRange.hidden = el.historyRange.value !== 'custom';
    if (args.from && args.to && args.from > args.to) {
      el.historyList.replaceChildren(child('div', 'm02-empty', '시작일이 종료일보다 늦습니다. 날짜를 다시 선택해 주세요.'));
      el.historyCount.textContent = '기간 설정 확인'; el.historySum.textContent = '';
      el.deleteFiltered.disabled = true;
      return;
    }
    const rows = M.completedRows(state, args);
    const totalMs = rows.reduce((acc, s) => acc + C.durationOfSegments(s.activeSegments), 0);
    el.historyCount.textContent = `${rows.length}개 기록`;
    el.historySum.textContent = `순공 ${msLabel(totalMs)}`;
    el.deleteFiltered.disabled = !app.canWrite() || rows.length === 0;
    const maxPage = Math.max(1, Math.ceil(rows.length / history.pageSize));
    history.page = Math.min(maxPage, history.page);
    el.historyPageInfo.textContent = `${history.page} / ${maxPage}`;
    el.historyPrev.disabled = history.page <= 1;
    el.historyNext.disabled = history.page >= maxPage;
    el.historyList.replaceChildren();
    if (!rows.length) {
      el.historyList.append(child('div', 'm02-empty', '이 기간에 저장된 공부 기록이 없습니다. 과목·날짜 필터를 확인하거나 기록을 추가해 보세요.'));
      return;
    }
    rows.slice((history.page - 1) * history.pageSize, history.page * history.pageSize).forEach(session => {
      const row = child('article','history-row');
      const head = child('div','history-row-main');
      const name = C.displaySubjectName(state, session);
      put(head, child('strong','history-subject', name), child('span',`source-badge ${session.source === 'manual' ? 'manual' : ''}`, session.source === 'manual' ? '직접 입력' : '타이머'));
      if (session.editedAtMs) head.append(child('span','source-badge edited','수정됨'));
      const detail = child('div','history-detail',`${niceDay(session.completedAtMs)}  ·  ${niceTime(session.createdAtMs)} ~ ${niceTime(session.completedAtMs)}`);
      const duration = child('strong','history-duration',msLabel(C.durationOfSegments(session.activeSegments)));
      const actions = child('div','history-row-actions');
      const edit = child('button','tiny-button','수정');edit.type='button';edit.disabled=!app.canWrite();
      edit.addEventListener('click',()=>openRecord(session));
      const del = child('button','tiny-danger','삭제');del.type='button';del.disabled=!app.canWrite();
      del.addEventListener('click',()=>confirmDelete(session));
      put(actions,edit,del);
      put(row,put(child('div','history-row-info'),head,detail),duration,actions);
      el.historyList.append(row);
    });
  }

  function confirmDelete(session) {
    app.confirm({ title:'이 기록을 삭제하시겠습니까?',description:`${C.displaySubjectName(app.getState(),session)} ${msLabel(C.durationOfSegments(session.activeSegments))} 기록을 삭제합니다. 되돌릴 수 없습니다.`,actionLabel:'기록 삭제',
      onAccept:()=>app.commitAction('DELETE_RECORD',{id:session.id}) });
  }

  function confirmDeleteFiltered() {
    const ids = currentRows().map(s=>s.id);
    if (!ids.length) return;
    app.confirm({title:`조회된 ${ids.length}개 기록을 삭제하시겠습니까?`,description:'현재 필터에 해당하는 기록만 삭제합니다. 이 작업은 되돌릴 수 없습니다. 첫 번째 확인입니다.',actionLabel:'다음 확인',
      onAccept:()=>app.confirm({title:'정말 모두 삭제하시겠습니까?',description:`마지막 확인입니다. 현재 조회된 ${ids.length}개 학습 기록을 영구 삭제합니다.`,actionLabel:'최종 삭제',onAccept:()=>app.commitAction('DELETE_RECORDS',{ids})})});
  }

  function renderRecordSubjects(selectedId) {
    const state = app.getState();
    el.recordSubject.replaceChildren();
    state.subjects.filter(s => s.active || s.id === selectedId).forEach(s => {
      const option = child('option', '', s.name + (s.active ? '' : ' (보관됨)'));
      option.value=s.id; el.recordSubject.append(option);
    });
    el.recordSubject.value=selectedId;
  }

  function openRecord(session = null) {
    if (!app.canWrite()) { app.toast('지금은 기록을 수정할 수 없습니다.'); return; }
    editingId=session?.id || null;
    el.recordTitle.textContent=session ? '공부 기록 수정' : '공부 기록 추가';
    el.recordSave.textContent=session ? '수정 저장' : '기록 추가';
    const now = new Date(); now.setSeconds(0,0);
    const end = session ? session.completedAtMs : now.getTime();
    const start = session ? session.createdAtMs : end - 3600000;
    const duration = session ? C.durationOfSegments(session.activeSegments) : end-start;
    const rest = Math.max(0,(end-start-duration)/60000);
    renderRecordSubjects(session ? session.subjectId : app.getState().selectedSubjectId);
    el.recordStart.value=localInputValue(start);
    el.recordEnd.value=localInputValue(end);
    el.recordBreak.value=String(Number(rest.toFixed(6)));
    el.recordError.hidden=true;
    updateRecordEstimate();
    el.recordDialog.showModal();
  }

  function updateRecordEstimate() {
    const start=new Date(el.recordStart.value).getTime();
    const end=new Date(el.recordEnd.value).getTime();
    const rest=Number(el.recordBreak.value)*60000;
    const duration=end-start-rest;
    el.recordNet.textContent=Number.isFinite(duration) && duration>=0 ? msLabel(duration) : '입력 확인 필요';
  }

  function recordData() {
    const start = new Date(el.recordStart.value).getTime();
    const end = new Date(el.recordEnd.value).getTime();
    return {subjectId:el.recordSubject.value,startAtMs:start,endAtMs:end,breakMinutes:Number(el.recordBreak.value)};
  }

  function saveRecord(event) {
    event.preventDefault();
    if (!app.canWrite()) return;
    const data=recordData();
    const current=app.getState();
    const type=editingId ? 'EDIT_RECORD' : 'ADD_RECORD';
    if (editingId) data.id=editingId;
    try { C.action(current,type,data,Date.now(),()=> 'preview-new-id'); }
    catch(error) { el.recordError.textContent=error.message;el.recordError.hidden=false; return; }
    const before=current.revision;
    app.commitAction(type,data);
    if (app.getState().revision !== before || (editingId && C.action(current,type,data,Date.now(),()=> 'preview-new-id').changed===false)) {
      el.recordDialog.close(); editingId=null;
    }
  }

  function renderBarChart(target, data, color, compact = false) {
    target.replaceChildren();
    const max=Math.max(1,...data.map(d=>d.durationMs));
    if (data.every(d=>d.durationMs===0)) {target.append(child('div','m02-empty','이 기간에는 학습 기록이 없습니다.'));return;}
    const grid=child('div', 'chart-bars' + (compact ? ' compact' : ''));
    for (const entry of data) {
      const col=child('div','bar-column');
      const track=child('div','bar-track');
      const bar=child('div',`bar-fill ${color}`);
      bar.style.height=`${Math.max(entry.durationMs>0?3:0,entry.durationMs/max*100)}%`;
      bar.title=`${entry.label} · ${msLabel(entry.durationMs)}`;
      bar.setAttribute('aria-label',bar.title);
      bar.setAttribute('role','img');
      put(track,bar);put(col,track,child('span','bar-label',entry.label));grid.append(col);
    }
    target.append(grid);
  }

  function renderInsights() {
    if ($('insights').hidden) return;
    const state=app.getState(), now=Date.now();
    const report=M.insight(state,insightMode,now);
    el.insightTotal.textContent=msLabel(report.totalMs);
    const count=state.sessions.filter(s=>s.completedAtMs>=report.startAtMs && s.completedAtMs<Math.min(report.endAtMs,now)).length;
    el.insightSessionCount.textContent=String(count);
    el.insightTopSubject.textContent=report.subjects[0]?.name || '—';
    el.insightTopDuration.textContent=report.subjects[0] ? msLabel(report.subjects[0].durationMs) : '기록 없음';
    const desc={day:'오늘 시간대별 순공',week:'이번 주 요일별 순공',month:'이번 달 날짜별 순공',year:'올해 월별 순공'};
    el.trendDescription.textContent=desc[insightMode];
    document.querySelectorAll('.range-tabs button').forEach(b=>{b.classList.toggle('active',b.dataset.mode===insightMode);b.setAttribute('aria-pressed',String(b.dataset.mode===insightMode));});
    renderBarChart(el.trendChart,report.bins,'blue-bar',insightMode==='month');
    el.subjectBreakdown.replaceChildren();
    if (!report.subjects.length) el.subjectBreakdown.append(child('div','m02-empty','이 기간에는 공부한 과목이 없습니다.'));
    report.subjects.forEach((s,i)=>{
      const pct=report.totalMs>0 ? s.durationMs/report.totalMs*100 : 0;
      const item=child('div','breakdown-row');
      put(item,put(child('div','breakdown-title'),child('strong','',s.name),child('span','',`${msLabel(s.durationMs)} · ${pct.toFixed(0)}%`)));
      const track=child('div','breakdown-track');
      const fill=child('div',`breakdown-fill color-${i%4}`);fill.style.width=`${pct}%`;
      put(item,put(track,fill));el.subjectBreakdown.append(item);
    });
    renderBarChart(el.weekdayChart,M.weekdays(state,now).map(d=>({label:d.label,durationMs:d.averageMs})),'yellow-bar');
    const annual=M.annualHeatmap(state,now);
    const firstDate=new Date(`${annual[0].key}T00:00:00`);
    const leading=(firstDate.getDay()+6)%7;
    el.annualHeatmap.replaceChildren();
    for(let i=0;i<leading;i++)el.annualHeatmap.append(child('span','annual-placeholder'));
    for (const day of annual) {
      const e=child('span','annual-cell');
      const mins=day.durationMs/60000;
      const level=mins<=0?0:mins<30?1:mins<90?2:mins<180?3:4;
      e.dataset.level=String(level);
      e.title=`${day.key} · ${msLabel(day.durationMs)}`;
      e.setAttribute('aria-label',e.title);e.tabIndex=0;el.annualHeatmap.append(e);
    }
  }

  function refreshAll() {
    if (updating) return;
    updating=true;
    try {
      refreshSubjectFilters();
      if (!$('history').hidden)renderHistory();
      if (!$('insights').hidden)renderInsights();
    } finally {updating=false;}
  }

  el.historyRange.addEventListener('change',()=>{history.page=1;renderHistory();});
  el.historySubject.addEventListener('change',()=>{history.page=1;renderHistory();});
  el.historySort.addEventListener('change',()=>{history.page=1;renderHistory();});
  [el.historyFrom,el.historyTo].forEach(input=>input.addEventListener('change',()=>{history.page=1;renderHistory();}));
  el.historyPrev.addEventListener('click',()=>{history.page--;renderHistory();});
  el.historyNext.addEventListener('click',()=>{history.page++;renderHistory();});
  el.addRecord.addEventListener('click',()=>openRecord());
  el.deleteFiltered.addEventListener('click',confirmDeleteFiltered);
  el.recordForm.addEventListener('submit',saveRecord);
  [el.recordCancel,el.recordClose].forEach(b=>b.addEventListener('click',()=>el.recordDialog.close()));
  [el.recordStart,el.recordEnd,el.recordBreak].forEach(i=>i.addEventListener('input',updateRecordEstimate));
  document.querySelectorAll('.range-tabs button').forEach(b=>b.addEventListener('click',()=>{insightMode=b.dataset.mode;renderInsights();}));
  window.addEventListener('hashchange',navigate);
  document.addEventListener('focus:statechange',refreshAll);
  refreshSubjectFilters();
  navigate();
})();
