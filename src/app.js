/* focus. v0.2.0 — M01 web app UI and local persistence. */
(() => {
  'use strict';
  const C = window.FocusCore;
  const $ = id => document.getElementById(id);
  const ui = {
    timerDisplay: $('timerDisplay'), currentSubject: $('currentSubject'), statusPill: $('statusPill'), statusText: $('statusText'),
    mainAction: $('mainAction'), mainActionLabel: $('mainActionLabel'), mainIcon: $('mainIcon'), finishAction: $('finishAction'), resetAction: $('resetAction'),
    sessionHint: $('sessionHint'), todayStat: $('todayStat'), weekStat: $('weekStat'), todayMiniTotal: $('todayMiniTotal'),
    progressFill: $('progressFill'), progressTrack: $('progressTrack'), progressText: $('progressText'),
    subjectChips: $('subjectChips'), heatmap: $('heatmap'), heatAll: $('heatAll'), heatBySubject: $('heatBySubject'),
    heatSubjects: $('heatSubjects'), heatmapFoot: $('heatmapFoot'), recentList: $('recentList'), recentCount: $('recentCount'),
    todayDate: $('todayDate'), settingsOpen: $('settingsOpen'), bottomSettings: $('bottomSettings'), subjectManage: $('subjectManage'),
    settingsDialog: $('settingsDialog'), settingsClose: $('settingsClose'), settingsDone: $('settingsDone'),
    subjectManager: $('subjectManager'), subjectAddForm: $('subjectAddForm'), newSubjectInput: $('newSubjectInput'),
    confirmDialog: $('confirmDialog'), confirmHeading: $('confirmHeading'), confirmDescription: $('confirmDescription'),
    confirmCancel: $('confirmCancel'), confirmAccept: $('confirmAccept'), notice: $('notice'), noticeTitle: $('noticeTitle'),
    noticeText: $('noticeText'), noticeRetry: $('noticeRetry'), toast: $('toast')
  };

  const LEASE_KEY = 'focus.app.writer.v1';
  const LEASE_TTL = 11000;
  const tabId = `tab-${Date.now()}-${Math.random().toString(36).slice(2)}`;
  let state = C.createDefaultState();
  let fatalStorageProblem = false;
  let readOnly = false;
  let store = null;
  let toastTimer = null;
  let confirmation = null;
  let currentNotice = null;
  let lastRenderedMinute = null;
  let lastRenderedDay = null;
  // Only affects study heatmap display. Never modifies the active timer subject or saved sessions.
  let heatmapMode = 'all';
  let heatmapSubjectId = null;

  const getNow = () => Date.now();
  const createId = () => {
    if (window.crypto && typeof window.crypto.randomUUID === 'function') return window.crypto.randomUUID();
    return `${getNow()}-${Math.random().toString(36).slice(2)}`;
  };
  const isOwner = () => {
    if (!store) return false;
    try {
      const raw = store.getItem(LEASE_KEY);
      const lease = raw && JSON.parse(raw);
      return lease && lease.id === tabId;
    } catch (error) { return false; }
  };

  function claimLease() {
    if (!store) return false;
    try {
      const now = getNow();
      const raw = store.getItem(LEASE_KEY);
      const current = raw ? JSON.parse(raw) : null;
      if (current && current.id !== tabId && now - current.updatedAt < LEASE_TTL && now - current.updatedAt >= -1000) return false;
      store.setItem(LEASE_KEY, JSON.stringify({ id: tabId, updatedAt: now }));
      return isOwner();
    } catch (error) {
      return false;
    }
  }

  function refreshLease() {
    if (!store || fatalStorageProblem) return;
    if (isOwner()) {
      try { store.setItem(LEASE_KEY, JSON.stringify({ id: tabId, updatedAt: getNow() })); }
      catch (error) { showNotice('저장소에 접근할 수 없어', '저장 공간 문제로 다른 탭 충돌을 막을 수 없습니다. 저장소 권한을 확인해 주세요.', true); readOnly = true; }
    } else if (!readOnly) {
      readOnly = true;
      showNotice('다른 탭에서 실행 중', '동시에 여러 탭에서 시간을 기록하면 데이터가 충돌할 수 있습니다. 다른 탭을 닫고 다시 연결해 주세요.', true);
      renderControls();
    }
  }

  function showNotice(title, description, retryable = true) {
    currentNotice = { title, description };
    ui.noticeTitle.textContent = title;
    ui.noticeText.textContent = description;
    ui.noticeRetry.hidden = !retryable;
    ui.notice.hidden = false;
  }
  function clearNotice() {
    currentNotice = null;
    ui.notice.hidden = true;
  }
  function toast(message) {
    if (!message) return;
    ui.toast.textContent = message;
    ui.toast.classList.add('show');
    if (toastTimer) clearTimeout(toastTimer);
    toastTimer = setTimeout(() => ui.toast.classList.remove('show'), 2800);
  }

  function startup() {
    try {
      store = window.localStorage;
      // Reading the storage may throw in private/security-restricted environments.
      const raw = store.getItem(C.STORAGE_KEY);
      const initialLease = claimLease();
      readOnly = !initialLease;
      if (raw) {
        state = C.validateState(JSON.parse(raw));
      } else if (!readOnly) {
        const previous = store.getItem(C.LEGACY_KEY);
        if (previous !== null) {
          const migrated = C.migrateLegacy(JSON.parse(previous), createId);
          state = migrated.state;
          store.setItem(C.STORAGE_KEY, JSON.stringify(state));
          if (migrated.imported) toast(`기존 공부 기록 ${migrated.imported}개를 가져왔습니다.`);
          if (state.legacyDraftNotMigrated) {
            showNotice('이전 임시 세션은 옮기지 않았어', '구버전의 일시정지 정보는 정확하지 않아 완료 기록만 옮겼습니다. 원본 저장 정보는 그대로 남아 있습니다.', false);
          }
        } else {
          state = C.createDefaultState();
          store.setItem(C.STORAGE_KEY, JSON.stringify(state));
        }
      }
      if (readOnly) {
        showNotice('다른 탭에서 사용 중', '이 탭은 읽기 전용입니다. 다른 focus. 탭을 닫고 다시 연결해 주세요.', true);
      }
    } catch (error) {
      fatalStorageProblem = true;
      readOnly = true;
      console.error('focus. storage startup:', error);
      showNotice('공부 기록을 안전하게 불러오지 못했어',
        '기존 저장소를 임의 초기화하거나 덮어쓰지 않았습니다. 브라우저 저장 권한·데이터 형식을 확인해 주세요. 상세: ' + error.message, true);
    }
    renderAll();
    setInterval(() => {
      refreshLease();
      updateLiveUI();
      const now = getNow();
      const minute = Math.floor(now / 60000);
      const day = C.isoLocalDay(now);
      if (lastRenderedMinute !== minute || lastRenderedDay !== day) {
        lastRenderedMinute = minute;
        lastRenderedDay = day;
        renderHeatmap();
        renderRecentList();
        renderDate();
        document.dispatchEvent(new Event('focus:statechange'));
      }
    }, 1000);
    window.addEventListener('storage', onStorageEvent);
    window.addEventListener('pageshow', () => { refreshLease(); updateLiveUI(); });
    window.addEventListener('pagehide', () => {
      if (store && isOwner()) {
        try { store.removeItem(LEASE_KEY); } catch (_) { /* no-op */ }
      }
    });
  }

  function onStorageEvent(event) {
    if (event.storageArea !== store) return;
    if (event.key === LEASE_KEY) {
      if (!isOwner()) {
        readOnly = true;
        showNotice('다른 탭에서 실행 중', '여기서는 실수로 기록을 덮어쓰지 않도록 조작을 잠갔습니다. 다른 탭을 닫은 뒤 다시 연결해 주세요.', true);
        renderControls();
      }
    } else if (event.key === C.STORAGE_KEY) {
      if (!event.newValue) {
        readOnly = true;
        showNotice('저장 데이터가 외부에서 변경됐어', '다른 탭이나 확장 프로그램에서 저장 정보가 변경된 것으로 보입니다. 데이터 손실을 막기 위해 조작을 멈췄습니다.', true);
        renderControls();
        return;
      }
      try {
        const loaded = C.validateState(JSON.parse(event.newValue));
        if (loaded.revision !== state.revision) {
          state = loaded;
          renderAll();
          if (!readOnly) {
            readOnly = true;
            showNotice('다른 탭의 수정 사항을 감지했어', '기존 기록 충돌을 방지하려고 잠시 조작을 잠갔습니다. 다른 탭을 닫고 다시 연결해 주세요.', true);
            renderControls();
          }
        }
      } catch (error) {
        readOnly = true;
        showNotice('저장 데이터 형식이 잘못됐어', '이 탭에서는 기존 정보를 덮어쓰지 않았습니다. 상세: ' + error.message, true);
        renderControls();
      }
    }
  }

  function reconnect() {
    if (!store) {
      try { store = window.localStorage; }
      catch (error) { showNotice('저장소 접근 실패', error.message, true); return; }
    }
    try {
      const raw = store.getItem(C.STORAGE_KEY);
      if (raw) state = C.validateState(JSON.parse(raw));
      else if (fatalStorageProblem) throw new Error('기존 데이터를 찾을 수 없습니다. 안전을 위해 새 데이터로 덮어쓰지 않습니다.');
      else state = C.createDefaultState();
      if (!claimLease()) throw new Error('다른 탭에서 focus.가 사용 중입니다. 해당 탭을 닫고 다시 눌러 주세요.');
      if (!raw) store.setItem(C.STORAGE_KEY, JSON.stringify(state));
      fatalStorageProblem = false;
      readOnly = false;
      clearNotice();
      renderAll();
      toast('저장소 연결을 확인했습니다.');
    } catch (error) {
      readOnly = true;
      showNotice('저장소 재연결에 실패했어', error.message, true);
      renderControls();
    }
  }

  function commitAction(type, data = {}) {
    if (fatalStorageProblem || readOnly || !store) {
      toast('현재는 읽기 전용입니다. 저장소 안내를 확인해 주세요.');
      return;
    }
    if (!isOwner()) {
      readOnly = true;
      showNotice('다른 탭에서 사용 중', '다른 탭과 동시에 수정하지 않도록 잠갔습니다.', true);
      renderControls();
      return;
    }
    try {
      const persistedRaw = store.getItem(C.STORAGE_KEY);
      if (!persistedRaw) throw new Error('저장된 상태를 찾을 수 없습니다.');
      const persisted = C.validateState(JSON.parse(persistedRaw));
      if (persisted.revision !== state.revision) {
        state = persisted;
        readOnly = true;
        renderAll();
        throw new Error('다른 탭에서 기록이 변경되었습니다. 내용을 다시 확인해 주세요.');
      }
      const result = C.action(state, type, data, getNow(), createId);
      if (!result.changed) return;
      // Commit to localStorage FIRST; only then replace in-memory state.
      store.setItem(C.STORAGE_KEY, JSON.stringify(result.state));
      state = result.state;
      if (currentNotice) clearNotice();
      renderAll();
      if (result.message) toast(result.message);
    } catch (error) {
      console.error('focus. action failed:', error);
      if (/저장|storage|quota|version|버전|탭/i.test(error.message)) {
        showNotice('변경 사항을 저장하지 못했어', '기록은 덮어쓰지 않았습니다. 저장 공간을 확인한 뒤 다시 시도해 주세요. ' + error.message, true);
      } else {
        toast(error.message);
      }
    }
  }

  const makeIcon = (symbol, className = 'icon') => {
    const svg = document.createElementNS('http://www.w3.org/2000/svg', 'svg');
    svg.setAttribute('class', className);
    svg.setAttribute('aria-hidden', 'true');
    const use = document.createElementNS('http://www.w3.org/2000/svg', 'use');
    use.setAttribute('href', '#' + symbol);
    svg.append(use);
    return svg;
  };
  const makeTextElement = (tag, className, text) => {
    const el = document.createElement(tag);
    if (className) el.className = className;
    el.textContent = text;
    return el;
  };

  function renderDate() {
    ui.todayDate.textContent = new Intl.DateTimeFormat('ko-KR', { year: 'numeric', month: 'long', day: 'numeric', weekday: 'long' }).format(new Date());
  }

  function renderControls() {
    const status = C.timerStatus(state);
    const canWrite = !fatalStorageProblem && !readOnly;
    const selected = state.subjects.find(s => s.id === state.selectedSubjectId);
    ui.currentSubject.textContent = selected ? selected.name : '선택 없음';
    ui.statusPill.classList.toggle('running', status === 'RUNNING');
    ui.statusPill.classList.toggle('paused', status === 'PAUSED');
    ui.statusText.textContent = status === 'RUNNING' ? '집중 중' : status === 'PAUSED' ? '일시정지' : '대기 중';
    ui.mainActionLabel.textContent = status === 'RUNNING' ? '일시정지' : status === 'PAUSED' ? '다시 집중' : '집중 시작';
    ui.mainIcon.setAttribute('href', status === 'RUNNING' ? '#i-pause' : '#i-play');
    ui.mainAction.disabled = !canWrite;
    ui.finishAction.disabled = !canWrite || status === 'IDLE';
    ui.resetAction.disabled = !canWrite || status === 'IDLE';
    ui.mainAction.style.background = status === 'RUNNING' ? 'var(--yellow)' : 'var(--blue)';
    ui.mainAction.style.color = status === 'RUNNING' ? '#111318' : '#fff';
    ui.sessionHint.textContent = status === 'RUNNING' ? '집중 중에는 시간이 계속 흐릅니다.' : status === 'PAUSED' ? '휴식 시간은 순공에서 제외됩니다.' : '시작하면 자동으로 저장됩니다.';
  }

  function renderSubjects() {
    ui.subjectChips.replaceChildren();
    for (const subject of state.subjects.filter(s => s.active).sort((a, b) => a.order - b.order)) {
      const button = document.createElement('button');
      button.type = 'button';
      button.className = 'subject-chip' + (subject.id === state.selectedSubjectId ? ' active' : '');
      button.setAttribute('aria-pressed', String(subject.id === state.selectedSubjectId));
      button.disabled = readOnly || fatalStorageProblem;
      const dot = makeTextElement('span', 'chip-circle', '');
      dot.setAttribute('aria-hidden', 'true');
      button.append(dot, document.createTextNode(subject.name));
      button.addEventListener('click', () => commitAction('SELECT_SUBJECT', { subjectId: subject.id }));
      ui.subjectChips.appendChild(button);
    }
  }

  function updateLiveUI() {
    const now = getNow();
    const elapsed = C.currentElapsed(state, now);
    const timer = C.formatTimer(elapsed);
    ui.timerDisplay.textContent = timer;
    ui.timerDisplay.classList.toggle('long-duration', timer.length > 8);
    ui.timerDisplay.setAttribute('aria-label', `경과 시간 ${timer}`);
    const today = C.todayTotal(state, now);
    const week = C.weekTotal(state, now);
    ui.todayStat.textContent = C.formatHoursMinutes(today);
    ui.weekStat.textContent = C.formatHoursMinutes(week);
    ui.todayMiniTotal.textContent = `${C.formatHoursMinutes(today)} 기록`;
    const percent = Math.max(0, Math.round(today / (C.DEFAULT_GOAL_MINUTES * 60000) * 100));
    ui.progressText.textContent = `${percent}%`;
    ui.progressTrack.setAttribute('aria-valuenow', String(Math.min(percent, 100)));
    ui.progressFill.style.width = `${Math.min(percent, 100)}%`;
    ui.progressFill.style.background = percent >= 100 ? 'var(--green)' : 'var(--blue)';
  }

  function renderHeatmap() {
    const now = getNow();
    const subjects = state.subjects.filter(subject => subject.active).sort((a, b) => a.order - b.order);
    if (heatmapMode === 'subject' && !subjects.some(subject => subject.id === heatmapSubjectId)) {
      heatmapSubjectId = subjects.some(subject => subject.id === state.selectedSubjectId)
        ? state.selectedSubjectId : (subjects[0] ? subjects[0].id : null);
    }
    const selected = heatmapMode === 'subject'
      ? subjects.find(subject => subject.id === heatmapSubjectId) : null;

    ui.heatAll.classList.toggle('active', heatmapMode === 'all');
    ui.heatBySubject.classList.toggle('active', heatmapMode === 'subject');
    ui.heatAll.setAttribute('aria-pressed', String(heatmapMode === 'all'));
    ui.heatBySubject.setAttribute('aria-pressed', String(heatmapMode === 'subject'));
    ui.heatSubjects.hidden = heatmapMode !== 'subject';

    ui.heatSubjects.replaceChildren();
    if (heatmapMode === 'subject') {
      for (const subject of subjects) {
        const button = document.createElement('button');
        const active = subject.id === heatmapSubjectId;
        button.type = 'button';
        button.className = 'heatmap-subject-button' + (active ? ' active' : '');
        button.setAttribute('aria-pressed', String(active));
        button.textContent = subject.name;
        button.addEventListener('click', () => {
          heatmapSubjectId = subject.id;
          renderHeatmap();
        });
        ui.heatSubjects.appendChild(button);
      }
    }

    // Filter on recorded study segments; never call SELECT_SUBJECT here.
    const displayState = selected ? {
      ...state,
      sessions: state.sessions.filter(session => session.subjectId === selected.id),
      draftSession: state.draftSession && state.draftSession.subjectId === selected.id
        ? state.draftSession : null
    } : state;
    const days = C.heatmapDays(displayState, now, 28);
    const labelPrefix = selected ? selected.name : '전체 과목';
    ui.heatmap.setAttribute('aria-label', `최근 28일 ${labelPrefix} 학습 시간`);
    ui.heatmapFoot.textContent = selected
      ? `${selected.name} 공부 기록만 표시합니다.`
      : '전체 과목의 공부 기록을 표시합니다.';

    ui.heatmap.replaceChildren();
    const thresholds = [0, 30 * 60000, 90 * 60000, 180 * 60000, 300 * 60000];
    for (const day of days) {
      const cell = document.createElement('div');
      cell.className = 'heat-cell';
      let level = 0;
      for (let i = 1; i < thresholds.length; i++) if (day.durationMs >= thresholds[i]) level = i;
      if (day.durationMs > 0 && level === 0) level = 1;
      cell.setAttribute('data-level', String(level));
      const label = `${day.key} · ${labelPrefix} · ${C.formatHoursMinutes(day.durationMs)}`;
      cell.setAttribute('title', label);
      cell.setAttribute('aria-label', label);
      cell.tabIndex = 0;
      ui.heatmap.appendChild(cell);
    }
  }

  function renderRecentList() {
    ui.recentList.replaceChildren();
    const recent = [...state.sessions].sort((a, b) => b.completedAtMs - a.completedAtMs).slice(0, 8);
    ui.recentCount.textContent = `${recent.length}개`;
    if (!recent.length) {
      const empty = makeTextElement('div', 'empty-list', '');
      empty.append(makeIcon('i-book'), makeTextElement('strong', '', '아직 공부 기록이 없습니다.'),
        makeTextElement('span', '', '첫 세션을 끝내면 이곳에 기록이 표시됩니다.'));
      ui.recentList.appendChild(empty);
      return;
    }
    for (const entry of recent) {
      const row = makeTextElement('div', 'recent-item', '');
      const name = C.displaySubjectName(state, entry);
      const icon = makeTextElement('span', 'subject-icon', name.charAt(0));
      const info = makeTextElement('div', 'recent-info', '');
      const created = new Date(entry.createdAtMs);
      const completed = new Date(entry.completedAtMs);
      const date = new Intl.DateTimeFormat('ko-KR', { month: 'numeric', day: 'numeric' }).format(completed);
      const time = new Intl.DateTimeFormat('ko-KR', { hour: '2-digit', minute: '2-digit', hour12: false }).format(created);
      const endTime = new Intl.DateTimeFormat('ko-KR', { hour: '2-digit', minute: '2-digit', hour12: false }).format(completed);
      const suffix = entry.legacyEstimatedRange ? ' · 이전 기록(시간대 추정)' : '';
      info.append(makeTextElement('strong', '', name), makeTextElement('span', '', `${date}  ${time}–${endTime}${suffix}`));
      const duration = C.formatHoursMinutes(C.durationOfSegments(entry.activeSegments));
      const deleteButton = makeTextElement('button', 'recent-delete', '삭제');
      deleteButton.type = 'button';
      deleteButton.disabled = readOnly || fatalStorageProblem || !isOwner();
      deleteButton.setAttribute('aria-label', `${name} ${date} ${duration} 학습 기록 삭제`);
      deleteButton.addEventListener('click', () => openConfirm({
        title: '이 학습 기록을 삭제하시겠습니까?',
        description: `${name} · ${date} · ${duration} 기록을 삭제합니다. 삭제하면 통계에서도 제외되고 되돌릴 수 없습니다.`,
        actionLabel: '기록 삭제',
        onAccept: () => commitAction('DELETE_RECORD', { id: entry.id })
      }));
      row.append(icon, info, makeTextElement('span', 'recent-duration', duration), deleteButton);
      ui.recentList.appendChild(row);
    }
  }

  function renderSubjectManager() {
    ui.subjectManager.replaceChildren();
    for (const subject of state.subjects.filter(s => s.active).sort((a,b) => a.order - b.order)) {
      const row = makeTextElement('div', 'subject-row', '');
      const input = document.createElement('input');
      input.type = 'text'; input.maxLength = 20; input.value = subject.name;
      input.setAttribute('aria-label', `${subject.name} 과목 이름`);
      input.disabled = readOnly;
      const renameBtn = makeTextElement('button', 'rename-subject', '수정');
      renameBtn.type = 'button';renameBtn.disabled = readOnly;
      renameBtn.addEventListener('click', () => {
        commitAction('RENAME_SUBJECT', { subjectId: subject.id, name: input.value });
        renderSubjectManager();
      });
      const defaultBtn = makeTextElement('button', 'default-subject' + (subject.id === state.preferences.defaultSubjectId ? ' active' : ''), subject.id === state.preferences.defaultSubjectId ? '기본 ✓' : '기본 지정');
      defaultBtn.type = 'button';defaultBtn.disabled = readOnly;
      defaultBtn.addEventListener('click', () => { commitAction('SET_DEFAULT_SUBJECT', { subjectId: subject.id }); renderSubjectManager(); });
      const delBtn = makeTextElement('button', 'delete-subject', '삭제');
      delBtn.type = 'button';delBtn.disabled = readOnly || state.subjects.filter(s => s.active).length <= 1;
      delBtn.addEventListener('click', () => openConfirm({
        title: `${subject.name} 과목을 삭제하시겠습니까?`,
        description: '과목 선택 목록에서만 사라집니다. 과거 공부 기록은 계속 남아 있습니다.',
        actionLabel: '과목 삭제',
        onAccept: () => { commitAction('REMOVE_SUBJECT', { subjectId: subject.id }); renderSubjectManager(); }
      }));
      row.append(input, renameBtn, defaultBtn, delBtn);
      ui.subjectManager.appendChild(row);
    }
  }

  function renderAll() {
    renderDate();
    renderControls();
    renderSubjects();
    renderHeatmap();
    renderRecentList();
    updateLiveUI();
    if (ui.settingsDialog.open) renderSubjectManager();
    document.dispatchEvent(new Event('focus:statechange'));
  }

  function openSettings() {
    renderSubjectManager();
    ui.newSubjectInput.value = '';
    ui.settingsDialog.showModal();
  }

  function openConfirm({ title, description, actionLabel, onAccept }) {
    confirmation = onAccept;
    ui.confirmHeading.textContent = title;
    ui.confirmDescription.textContent = description;
    ui.confirmAccept.textContent = actionLabel;
    ui.confirmDialog.showModal();
  }

  ui.heatAll.addEventListener('click', () => {
    heatmapMode = 'all';
    renderHeatmap();
  });
  ui.heatBySubject.addEventListener('click', () => {
    heatmapMode = 'subject';
    renderHeatmap();
  });

  ui.mainAction.addEventListener('click', () => {
    const status = C.timerStatus(state);
    commitAction(status === 'RUNNING' ? 'PAUSE' : status === 'PAUSED' ? 'RESUME' : 'START');
  });
  ui.finishAction.addEventListener('click', () => commitAction('FINISH'));
  ui.resetAction.addEventListener('click', () => {
    if (!state.draftSession) return;
    const subject = C.displaySubjectName(state, state.draftSession);
    const elapsed = C.formatTimer(C.currentElapsed(state));
    openConfirm({ title: '현재 세션을 초기화하시겠습니까?', description: `현재 진행 중인 ${subject} ${elapsed}의 순공 기록을 저장하지 않고 초기화하시겠습니까? 이 작업은 되돌릴 수 없습니다.`,
      actionLabel: '저장하지 않고 초기화', onAccept: () => commitAction('RESET') });
  });
  ui.confirmCancel.addEventListener('click', () => { ui.confirmDialog.close(); confirmation = null; });
  ui.confirmAccept.addEventListener('click', () => { const callback = confirmation; confirmation = null; ui.confirmDialog.close(); if (callback) callback(); });
  ui.confirmDialog.addEventListener('close', () => { if (!ui.confirmDialog.open) confirmation = null; });
  ui.noticeRetry.addEventListener('click', reconnect);
  [ui.settingsOpen, ui.bottomSettings, ui.subjectManage].forEach(btn => btn.addEventListener('click', openSettings));
  [ui.settingsClose, ui.settingsDone].forEach(btn => btn.addEventListener('click', () => ui.settingsDialog.close()));
  ui.subjectAddForm.addEventListener('submit', event => {
    event.preventDefault();
    if (ui.newSubjectInput.value.trim()) {
      const before = state.revision;
      commitAction('ADD_SUBJECT', { name: ui.newSubjectInput.value });
      if (before !== state.revision) ui.newSubjectInput.value = '';
    }
  });

  window.FocusApp = {
    getState: () => JSON.parse(JSON.stringify(state)),
    commitAction,
    confirm: openConfirm,
    canWrite: () => !fatalStorageProblem && !readOnly && isOwner(),
    toast
  };
  startup();
})();
