/* focus. v0.2.20 — stopwatch, countdown timer and saved exam routines.
   Separately saved from stopwatch records; no automatic fabricated study history. */
(() => {
  'use strict';
  const $ = id => document.getElementById(id);
  const app = window.FocusApp;
  const C = window.FocusCore;
  const card = document.querySelector('.timer-card');
  const runtime = $('routineRuntime');
  const dialog = $('routineDialog');
  if (!app || !C || !card || !runtime || !dialog) return;

  const KEY = 'focus.timer.routines.v1';
  const COUNTDOWN_ID = '__manual_countdown__';
  const root = document.documentElement;
  const els = {
    basic:$('timerModeBasic'),routine:$('timerModeRoutine'),
    timerPanel:$('timerPanel'),countdownRuntime:$('countdownRuntime'),
    kindSelect:$('timerKindSelect'),
    hours:$('countdownHours'),minutes:$('countdownMinutes'),seconds:$('countdownSeconds'),
    countdownClock:$('countdownClock'),countdownStatus:$('countdownStatus'),
    countdownPlay:$('countdownStartPause'),countdownReset:$('countdownReset'),
    picker:$('routineSelect'),create:$('routineCreate'),edit:$('routineEdit'),delete:$('routineDelete'),
    title:$('routineStepName'),clock:$('routineClock'),tag:$('routineStepTag'),
    progress:$('routineProgress'),steps:$('routineSteps'),
    play:$('routineStartPause'),next:$('routineNext'),stop:$('routineStop'),
    form:$('routineForm'),dialogTitle:$('routineDialogTitle'),name:$('routineName'),
    editor:$('routineEditorSteps'),addStep:$('routineAddStep'),error:$('routineError'),
    cancel:$('routineCancel'),close:$('routineDialogClose')
  };
  const example = {
    id:'example-exam-v1',name:'시험 연습 예시 · 수정 가능',
    steps:[
      {type:'study',name:'국어',minutes:80,alarm:true},
      {type:'break',name:'휴식',minutes:30,alarm:true},
      {type:'study',name:'수학',minutes:100,alarm:true},
      {type:'break',name:'점심',minutes:50,alarm:true},
      {type:'study',name:'영어',minutes:70,alarm:true},
      {type:'break',name:'휴식',minutes:20,alarm:true},
      {type:'study',name:'탐구 1',minutes:30,alarm:true},
      {type:'break',name:'휴식',minutes:5,alarm:true},
      {type:'study',name:'탐구 2',minutes:30,alarm:true}
    ]
  };
  let data = {
    mode:'stopwatch',timerVariant:'countdown',countdownSeconds:1500,
    selectedId:example.id,routines:[example],run:null
  };
  let editingId = null;

  function validateStep(x) {
    if (!x || !['study','break'].includes(x.type) ||
        typeof x.name!=='string' || !x.name.trim() || x.name.length>32 ||
        !Number.isInteger(x.minutes) || x.minutes<1 || x.minutes>300 ||
        typeof x.alarm!=='boolean') throw new Error('단계 이름·유형·시간(1~300분)을 확인해 주세요.');
    return {type:x.type,name:x.name.trim(),minutes:x.minutes,alarm:x.alarm};
  }
  function validateRoutine(x) {
    if (!x || typeof x.id!=='string' || !x.id || typeof x.name!=='string' ||
      !x.name.trim() || x.name.length>36 || !Array.isArray(x.steps) ||
      x.steps.length<1 || x.steps.length>24) throw new Error('루틴 이름과 단계(1~24개)를 확인해 주세요.');
    return {id:x.id,name:x.name.trim(),steps:x.steps.map(validateStep)};
  }
  function load() {
    try {
      const raw=JSON.parse(localStorage.getItem(KEY));
      if (!raw || !Array.isArray(raw.routines) || raw.routines.length>30) return;
      const routines=raw.routines.map(validateRoutine);
      if (!routines.length) return;
      const selectedId=routines.some(x=>x.id===raw.selectedId)?raw.selectedId:routines[0].id;
      // Retain saved routines and continue old v0.2.17 mode selection.
      const mode=raw.mode==='routine'||raw.mode==='timer'?'timer':'stopwatch';
      const timerVariant=raw.timerVariant==='routine'||raw.timerVariant==='countdown'
        ? raw.timerVariant : raw.mode==='routine'?'routine':'countdown';
      const countdownSeconds=Number.isInteger(raw.countdownSeconds) &&
        raw.countdownSeconds>=1 && raw.countdownSeconds<=86399 ? raw.countdownSeconds : 1500;
      data={mode,timerVariant,countdownSeconds,selectedId,routines,run:null};
      if (raw.run && raw.run.status && ['running','paused','complete'].includes(raw.run.status)) {
        const id=raw.run.routineId;
        const manualStep=Array.isArray(raw.run.steps)?raw.run.steps[0]:null;
        const manualValid=id===COUNTDOWN_ID && raw.run.steps.length===1 &&
          manualStep && Number.isInteger(manualStep.durationMs) &&
          manualStep.durationMs>=1000 && manualStep.durationMs<=86399000;
        const definition=manualValid
          ? {steps:[{type:'study',name:examName()||'일반 타이머',durationMs:manualStep.durationMs,
              minutes:manualStep.durationMs/60000,alarm:true}]}
          : routines.find(x=>x.id===id);
        const idx=Number(raw.run.index);
        const elapsed=Number(raw.run.elapsedMs);
        const since=Number(raw.run.since);
        if (definition && Number.isInteger(idx) && idx>=0 && idx<definition.steps.length &&
            Number.isFinite(elapsed) && elapsed>=0 && elapsed<4*24*3600000 &&
            (raw.run.status!=='running' || (Number.isFinite(since) && since>0 && since<Date.now()+5000))) {
          data.run={routineId:id,steps:definition.steps.map(x=>({...x})),
            index:idx,status:raw.run.status,elapsedMs:elapsed,
            since:raw.run.status==='running'?since:null};
          // On reload the saved countdown remains accurate based on wall-clock time.
        }
      }
    } catch (_) { /* Invalid routine data never destroys the regular timer. */ }
  }
  function save() {
    try {
      localStorage.setItem(KEY,JSON.stringify(data));
      return true;
    } catch (_) {
      app.toast('루틴을 저장할 수 없습니다. 브라우저 저장 공간을 확인해 주세요.');
      return false;
    }
  }
  const selected = () => data.routines.find(r=>r.id===data.selectedId);
  const hasLiveRun = () => data.run && ['running','paused'].includes(data.run.status);
  const seconds = ms => {
    const s=Math.max(0,Math.ceil(ms/1000));
    return String(Math.floor(s/3600)).padStart(2,'0')+':'+
      String(Math.floor(s%3600/60)).padStart(2,'0')+':'+String(s%60).padStart(2,'0');
  };
  function elapsedInStep(now=Date.now()) {
    const r=data.run;
    if (!r) return 0;
    return r.elapsedMs + (r.status==='running'?Math.max(0,now-r.since):0);
  }
  function syncRootClass() {
    root.classList.toggle('routine-mode-running', data.mode==='timer' &&
      data.run && data.run.status==='running');
  }

  function drawPicker() {
    els.picker.replaceChildren();
    data.routines.forEach(r=>{
      const option=document.createElement('option');
      option.value=r.id;
      option.textContent=r.name;
      els.picker.append(option);
    });
    els.picker.value=data.selectedId;
  }
  const stepMs = step => step.durationMs || step.minutes*60000;
  const inTimer = () => data.mode==='timer';
  const inRoutine = () => inTimer() && data.timerVariant==='routine';
  const selectedRun = () => data.run && data.run.routineId===
    (data.timerVariant==='countdown'?COUNTDOWN_ID:data.selectedId) ? data.run : null;

  function configuredSeconds() {
    const h=Number(els.hours.value), m=Number(els.minutes.value), sec=Number(els.seconds.value);
    if (![h,m,sec].every(Number.isInteger) || h<0 || h>23 ||
        m<0 || m>59 || sec<0 || sec>59 || h+m+sec===0) return null;
    return h*3600+m*60+sec;
  }

  function drawCountdown() {
    const run=selectedRun();
    const live=!!run && ['running','paused'].includes(run.status);
    const remaining=run && run.status==='complete'?0:run
      ? Math.max(0,stepMs(run.steps[0])-elapsedInStep()):data.countdownSeconds*1000;
    // While counting down, leave only the large time display visible.
    $('countdownSet').hidden=live;
    for(const field of [els.hours,els.minutes,els.seconds]) field.disabled=live;
    if(!live) {
      els.hours.value=String(Math.floor(data.countdownSeconds/3600));
      els.minutes.value=String(Math.floor(data.countdownSeconds%3600/60));
      els.seconds.value=String(data.countdownSeconds%60);
    }
    els.countdownClock.textContent=seconds(remaining);
    els.countdownStatus.textContent=!run?'시간을 설정하고 시작해 주세요.'
      :run.status==='running'?'카운트다운 진행 중'
      :run.status==='paused'?'일시정지 중 · 계속할 수 있습니다.'
      :'타이머가 종료되었습니다. 다시 시작할 수 있습니다.';
    els.countdownPlay.textContent=!run||run.status==='complete'?'타이머 시작'
      :run.status==='running'?'일시정지':'계속';
    els.countdownReset.disabled=!run||run.status==='complete';
  }

  function drawRoutine() {
    const active=inTimer(),isRoutine=inRoutine();
    card.classList.toggle('routine-active',active);
    els.timerPanel.hidden=!active;
    runtime.hidden=!isRoutine;
    els.countdownRuntime.hidden=!active||isRoutine;
    els.basic.classList.toggle('active',!active);
    els.routine.classList.toggle('active',active);
    els.basic.setAttribute('aria-pressed',String(!active));
    els.routine.setAttribute('aria-pressed',String(active));
    els.kindSelect.value=data.timerVariant;
    els.kindSelect.disabled=!!hasLiveRun();
    $('timerHeading').textContent=active?'타이머':'스톱워치';
    // Both timer kinds share the same immersive fullscreen clock.
    $('focusOpen').disabled=false;
    syncRootClass();
    if(!active) { emitTimerChange();return; }
    if(!isRoutine) { drawCountdown();emitTimerChange();return; }
    if (els.picker.options.length!==data.routines.length ||
      els.picker.value!==data.selectedId) drawPicker();
    const chosen=selected(),r=selectedRun();
    const steps=r?r.steps:chosen.steps;
    const index=r?r.index:0;
    const step=steps[index];
    els.picker.disabled=!!hasLiveRun();
    els.create.disabled=!!hasLiveRun();
    els.edit.disabled=!!hasLiveRun();
    els.delete.disabled=!!hasLiveRun();
    els.title.textContent=(r&&r.status==='complete')?'모든 단계 완료!':step.name;
    els.tag.textContent='단계 ' + (index+1) + ' / ' + steps.length +
      (r&&r.status==='paused'?' · 일시정지':r&&r.status==='running'?' · 진행 중'
        :r&&r.status==='complete'?' · 종료':' · 준비');
    els.clock.textContent=r&&r.status==='complete'?'00:00:00':seconds(stepMs(step)-(r?elapsedInStep():0));
    els.progress.textContent=r&&r.status==='complete'?'완료했습니다. 다시 시작할 수 있습니다.'
      :chosen.name+' · 총 '+steps.reduce((a,x)=>a+x.minutes,0)+'분';
    els.play.textContent=!r||r.status==='complete'?'루틴 시작'
      :r.status==='running'?'일시정지':'계속';
    els.next.disabled=!hasLiveRun();
    els.stop.disabled=!hasLiveRun() && !(r&&r.status==='complete');
    els.steps.replaceChildren();
    steps.forEach((st,i)=>{
      const row=document.createElement('div');
      row.className='routine-step-line'+(i===index?' current':'')+(i<index?' finished':'');
      const label=document.createElement('span');
      label.textContent=(i+1)+'. '+st.name+(st.type==='break'?' · 휴식':' · 공부');
      const meta=document.createElement('small');
      meta.textContent=st.minutes+'분'+(st.alarm?' · 🔔':' · 무음');
      row.append(label,meta);
      els.steps.append(row);
    });
    emitTimerChange();
  }

  function emitTimerChange() {
    document.dispatchEvent(new Event('focus:timerchange'));
  }

  function fullscreenView() {
    if(!inTimer()) return null;
    const r=selectedRun(),step=r?r.steps[r.index]
      :data.timerVariant==='countdown'
        ? {name:examName()||'일반 타이머',durationMs:data.countdownSeconds*1000}
        :selected().steps[0];
    const done=r?.status==='complete';
    return {
      clock:done?'00:00:00':seconds(stepMs(step)-(r?elapsedInStep():0)),
      subject:done?'완료':step.name,
      status:done?'완료':r?.status==='running'?'진행 중'
        :r?.status==='paused'?'일시정지':'준비',
      state:r?.status==='running'?'running':r?.status==='paused'?'paused':'idle',
      primary:data.timerVariant==='routine'?
        (!r||done?'루틴 시작':r.status==='running'?'일시정지':'계속')
        :(!r||done?'타이머 시작':r.status==='running'?'일시정지':'계속'),
      finish:data.timerVariant==='routine'?'종료':'초기화',
      finishDisabled:!r||done,
      primaryDisabled:false,
      kind:data.timerVariant
    };
  }

  function commitElapsed() {
    const r=data.run;
    if (r && r.status==='running') {
      r.elapsedMs=elapsedInStep();
      r.since=null;
    }
  }
  function pause() {
    if (!data.run || data.run.status!=='running') return;
    commitElapsed();
    data.run.status='paused';
    save();
    drawRoutine();
  }
  function startOrResume() {
    if (!app.canWrite()) {
      app.toast('다른 탭에서 사용 중이거나 저장소를 사용할 수 없습니다.');
      return;
    }
    if (C.timerStatus(app.getState())!=='IDLE') {
      app.toast('스톱워치 세션을 종료·저장한 다음 타이머를 시작해 주세요.');
      return;
    }
    const id=data.timerVariant==='countdown'?COUNTDOWN_ID:data.selectedId;
    const previous=selectedRun();
    if (!previous || previous.status==='complete') {
      let steps;
      if (data.timerVariant==='countdown') {
        const time=configuredSeconds();
        if (time===null) {app.toast('타이머는 1초 이상, 최대 23:59:59까지 설정해 주세요.');return;}
        data.countdownSeconds=time;
        steps=[{type:'study',name:examName()||'일반 타이머',durationMs:time*1000,
          minutes:time/60,alarm:true}];
      } else {
        steps=selected().steps.map(st=>({...st}));
      }
      data.run={routineId:id,steps,index:0,elapsedMs:0,since:Date.now(),status:'running'};
    } else if (previous.status==='paused') {
      data.run.status='running';
      data.run.since=Date.now();
    }
    if (!save()) {
      data.run.status='paused';data.run.since=null;
    }
    drawRoutine();
  }
  function advance(now=Date.now(),skipped=false) {
    const r=data.run;
    if (!r || !['running','paused'].includes(r.status)) return;
    let elapsed=elapsedInStep(now);
    const manuallySkipped=skipped;
    let delayAtBoundary=Infinity;
    let finished=[];
    let guard=0;
    while (guard++<r.steps.length) {
      const length=stepMs(r.steps[r.index]);
      if (!skipped && elapsed<length) break;
      const previous=r.steps[r.index];
      const overshoot=skipped?0:Math.max(0,elapsed-length);
      delayAtBoundary=skipped?Infinity:overshoot;
      finished.push(previous);
      if (r.index===r.steps.length-1) {
        r.status='complete';
        r.elapsedMs=0;r.since=null;
        elapsed=0;
        break;
      }
      r.index++;
      r.elapsedMs=overshoot;
      if (r.status==='running') r.since=now;
      elapsed=overshoot;
      skipped=false;
    }
    if (!finished.length) return;
    // Wake only on prompt transitions, never on late returns from sleeping tabs.
    const onTime=!document.hidden && !manuallySkipped &&
      delayAtBoundary<12000 && finished.length===1;
    if (onTime) {
      const last=finished[finished.length-1];
      // In fullscreen, transition seamlessly: just update the same clock and subject.
      if ($('focusOverlay').hidden) {
        app.toast(last.name+' 완료'+(r.status==='complete'?' · 타이머 종료':''));
      }
      if (!prefs.silent && window.FocusAlarm) window.FocusAlarm.notifyRoutine(last.name,last.alarm);
    }
    save();
    drawRoutine();
    if(!manuallySkipped && delayAtBoundary<12000)signal(r.status==='complete'?'시간 종료':'단계 종료');
  }
  function tick() {
    if (!inTimer() || !data.run || data.run.status!=='running') return;
    advance(Date.now());
    if (data.run.status!=='running') return;
    const remaining=seconds(stepMs(data.run.steps[data.run.index])-elapsedInStep());
    if (data.timerVariant==='routine') els.clock.textContent=remaining;
    else els.countdownClock.textContent=remaining;
    emitTimerChange();
  }

  function setMode(mode) {
    if(mode===data.mode) return;
    if(mode==='timer' && C.timerStatus(app.getState())!=='IDLE') {
      app.toast('스톱워치를 종료·저장한 뒤 타이머 모드로 전환해 주세요.');
      return;
    }
    if(mode==='stopwatch' && data.run?.status==='running') pause();
    data.mode=mode;
    save();drawPicker();drawRoutine();
  }

  function setTimerVariant(variant) {
    if(data.timerVariant===variant)return;
    if(hasLiveRun()) {
      app.toast('현재 타이머를 종료하거나 초기화한 뒤 종류를 변경해 주세요.');
      return;
    }
    data.run=null;
    data.timerVariant=variant;
    save();drawPicker();drawRoutine();
  }

  function addEditorStep(value={type:'study',name:'공부',minutes:30,alarm:true}) {
    if (els.editor.children.length>=24) {showError('한 루틴은 최대 24단계까지 만들 수 있습니다.');return;}
    const row=document.createElement('div');
    row.className='routine-edit-row';
    const select=document.createElement('select');
    select.setAttribute('aria-label','단계 유형');
    [['study','공부'],['break','휴식']].forEach(([id,label])=>{
      const opt=document.createElement('option');opt.value=id;opt.textContent=label;select.append(opt);
    });
    select.value=value.type;
    const name=document.createElement('input');
    name.type='text';name.maxLength=32;name.required=true;name.value=value.name;
    name.placeholder='단계 이름';name.setAttribute('aria-label','단계 이름');
    const minutes=document.createElement('input');
    minutes.type='number';minutes.min='1';minutes.max='300';minutes.step='1';
    minutes.required=true;minutes.value=String(value.minutes);minutes.setAttribute('aria-label','단계 시간 분');
    const label=document.createElement('label');
    label.className='routine-alarm-check';
    const alarm=document.createElement('input');alarm.type='checkbox';alarm.checked=value.alarm;
    label.append(alarm,document.createTextNode(' 알람'));
    const up=document.createElement('button');up.type='button';up.textContent='↑';up.title='위로 이동';up.setAttribute('aria-label','단계 위로 이동');
    const down=document.createElement('button');down.type='button';down.textContent='↓';down.title='아래로 이동';down.setAttribute('aria-label','단계 아래로 이동');
    const remove=document.createElement('button');remove.type='button';remove.textContent='×';remove.title='단계 삭제';remove.setAttribute('aria-label','단계 삭제');
    up.addEventListener('click',()=>{if(row.previousElementSibling)row.parentNode.insertBefore(row,row.previousElementSibling);});
    down.addEventListener('click',()=>{if(row.nextElementSibling)row.parentNode.insertBefore(row.nextElementSibling,row);});
    remove.addEventListener('click',()=>{if(els.editor.children.length>1)row.remove();else showError('최소 한 단계는 남겨야 합니다.');});
    row.append(select,name,minutes,label,up,down,remove);
    els.editor.append(row);
  }
  function getEditorSteps() {
    return [...els.editor.children].map(row=>{
      const inputs=row.querySelectorAll('input');
      const type=row.querySelector('select').value;
      return validateStep({type,name:inputs[0].value,minutes:Number(inputs[1].value),alarm:inputs[2].checked});
    });
  }
  function showError(message) {els.error.textContent=message;els.error.hidden=false;}
  function openEditor(id) {
    if (hasLiveRun()) {app.toast('루틴을 종료한 뒤 편집해 주세요.');return;}
    editingId=id;
    els.error.hidden=true;
    els.editor.replaceChildren();
    const routine=id?data.routines.find(r=>r.id===id):null;
    els.dialogTitle.textContent=routine?'루틴 편집':'새 루틴 만들기';
    els.name.value=routine?routine.name:'';
    (routine?routine.steps:[{type:'study',name:'공부',minutes:30,alarm:true},
      {type:'break',name:'쉬는 시간',minutes:10,alarm:true}]).forEach(addEditorStep);
    dialog.showModal();
  }
  function saveEditor(event) {
    event.preventDefault();
    els.error.hidden=true;
    try {
      const name=els.name.value.trim();
      const steps=getEditorSteps();
      const id=editingId || 'routine-'+Date.now()+'-'+Math.random().toString(36).slice(2,10);
      const fresh=validateRoutine({id,name,steps});
      if (editingId) data.routines=data.routines.map(r=>r.id===editingId?fresh:r);
      else {
        if (data.routines.length>=30) throw new Error('루틴은 최대 30개까지 저장할 수 있습니다.');
        data.routines.push(fresh);
      }
      data.selectedId=id;
      data.run=null;
      if (!save()) throw new Error('저장에 실패했습니다. 브라우저 저장 공간을 확인해 주세요.');
      dialog.close();
      drawPicker();drawRoutine();
      app.toast('루틴을 저장했습니다.');
    } catch (error) {showError(error.message);}
  }

  els.basic.addEventListener('click',()=>setMode('stopwatch'));
  els.routine.addEventListener('click',()=>setMode('timer'));
  els.kindSelect.addEventListener('change',()=>{
    if (hasLiveRun()) {
      els.kindSelect.value=data.timerVariant;
      return;
    }
    setTimerVariant(els.kindSelect.value);
  });
  [els.hours,els.minutes,els.seconds].forEach(field=>field.addEventListener('change',()=>{
    if (hasLiveRun()) return;
    const time=configuredSeconds();
    if (time===null) {
      app.toast('타이머를 1초 이상, 최대 23:59:59로 설정해 주세요.');
      drawCountdown();
      return;
    }
    prefs.subject='';persistExam();
    data.countdownSeconds=time;
    data.run=null;
    save();drawRoutine();
  }));
  els.countdownPlay.addEventListener('click',()=>{
    if(data.run?.status==='running') pause();
    else startOrResume();
  });
  els.countdownReset.addEventListener('click',()=>{
    if(!data.run||data.run.routineId!==COUNTDOWN_ID)return;
    data.run=null;save();drawRoutine();
  });
  els.picker.addEventListener('change',()=>{
    if (hasLiveRun()) return;
    data.selectedId=els.picker.value;data.run=null;save();drawRoutine();
  });
  els.create.addEventListener('click',()=>openEditor(null));
  els.edit.addEventListener('click',()=>openEditor(data.selectedId));
  els.delete.addEventListener('click',()=>{
    if (hasLiveRun()) return;
    if (data.routines.length===1) {app.toast('루틴은 최소 하나 남겨야 합니다.');return;}
    app.confirm({title:'이 루틴을 삭제하시겠습니까?',description:selected().name+' 루틴만 삭제합니다. 공부 기록에는 영향이 없습니다.',
      actionLabel:'루틴 삭제',onAccept:()=>{
        data.routines=data.routines.filter(r=>r.id!==data.selectedId);
        data.selectedId=data.routines[0].id;data.run=null;
        save();drawPicker();drawRoutine();
      }});
  });
  els.play.addEventListener('click',()=>data.run?.status==='running'?pause():startOrResume());
  els.next.addEventListener('click',()=>advance(Date.now(),true));
  els.stop.addEventListener('click',()=>{
    if (!data.run) return;
    if (data.run.status==='complete') {data.run=null;save();drawRoutine();return;}
    app.confirm({title:'루틴을 종료하시겠습니까?',description:'현재 진행 중인 단계가 끝나고 루틴 진행 상태가 초기화됩니다. 저장한 루틴 자체는 남아 있습니다.',
      actionLabel:'루틴 종료',onAccept:()=>{data.run=null;save();drawRoutine();}});
  });
  els.addStep.addEventListener('click',()=>addEditorStep());
  els.form.addEventListener('submit',saveEditor);
  [els.cancel,els.close].forEach(el=>el.addEventListener('click',()=>dialog.close()));
  window.addEventListener('storage',event=>{
    if (event.key===KEY && event.newValue) {
      // Another tab changed the routine collection. Reload only when not executing.
      if (hasLiveRun()) {pause();return;}
      load();drawPicker();drawRoutine();
    }
  });
  document.addEventListener('visibilitychange',()=>{
    if (!document.hidden) {advance(Date.now());drawRoutine();}
  });
  const exams = new Map([['국어',80],['수학',100],['영어',70],['한국사',30],
    ['통합사회',40],['통합과학',40],['직업탐구',40],['제2외국어/한문',30]]);
  const examKey='focus.exam.v1';
  let prefs={subject:'',marks:[10],every:0,silent:false};
  try {
    const saved=JSON.parse(localStorage.getItem(examKey));
    if(saved && Array.isArray(saved.marks)) Object.assign(prefs,saved);
  } catch {}
  function persistExam(){
    try {localStorage.setItem(examKey,JSON.stringify(prefs));}
    catch {app.toast('알림 설정은 이번 창에서만 적용됩니다.');}
  }
  function examName(){
    return exams.get(prefs.subject)*60===data.countdownSeconds ? prefs.subject : '';
  }
  els.timerPanel.querySelector('.timer-type-row').insertAdjacentHTML('afterend',`
    <style>
      #examBar{display:flex;align-items:center;gap:8px;margin:12px 0}
      #examBar select,#examOpts input:not([type=checkbox]),#examBar button,#examTest{
        font:inherit;font-size:13px;font-weight:650;border:1px solid #ffffff24;border-radius:12px;
        background:#192130;color:#f3f6ff;padding:11px;min-width:0;color-scheme:dark}
      #examBar select{flex:1;width:0}
      #examBar button,#examTest{cursor:pointer;color:#adc4ff;background:#4b71ff22;border-color:#4b71ff66}
      #examBar button{margin-left:auto;display:flex;align-items:center;gap:7px}
      #examOpts{text-align:left;color:#b7c5de;font-size:13px;line-height:1.6;margin:8px 0 16px}
      #examOpts summary{cursor:pointer;padding:5px 0}
      #examOpts label{display:flex;align-items:center;justify-content:space-between;margin:8px 0;gap:6px}
      #examOpts input:not([type=checkbox]){width:40%;box-sizing:border-box}
      #examOpts input[type=checkbox]{accent-color:#4b71ff;width:18px;height:18px}
      #examHelp{color:#ffabb0;font-size:12px}
      @keyframes focusSignal{50%{background:#94243a;color:white;box-shadow:inset 0 0 0 3px #ff6877}}
      .focusSignal{animation:focusSignal 1.2s ease-in-out 5;border-radius:12px}
      @media(prefers-reduced-motion:reduce){.focusSignal{animation:none;background:#94243a!important;color:white!important}}
    </style>
    <div id="examBar">
      <select id="examPreset" aria-label="2028 수능 과목별 시간"><option value="">직접 설정</option><optgroup label="2028 수능"></optgroup></select>
      <button type="button" id="examPop"><svg width="17" height="15" fill="none" stroke="currentColor" stroke-width="1.5" aria-hidden="true"><rect x="1" y="1" width="15" height="13" rx="2"/><path fill="currentColor" d="M8 8h6v4H8z"/></svg>팝업 모드</button>
    </div>
    <details id="examOpts"><summary id="examSummary"></summary>
      <label>남은 시간 (분)<input id="examMarks" placeholder="30, 10, 5"></label>
      <label>반복 간격 (분)<input type="number" min="0" max="1439" id="examEvery"></label>
      알림을 받을 잔여 시간을 쉼표로 구분해 주세요. 비워 두면 잔여 시간 알림이 꺼집니다. 반복 간격은 시작 시점부터 계산하며, 0으로 설정하면 반복 알림이 꺼집니다.
      <label>종료음 끄기<input type="checkbox" id="examMute"></label>
      <button type="button" id="examTest">빨간 알림 미리보기</button>
    </details><div id="examHelp" role="status"></div>`);
  const preset=$('examPreset'), help=$('examHelp');
  for(const [name,min] of exams) preset.querySelector('optgroup').append(new Option(name+' · '+min+'분',name));
  $('examMarks').value=prefs.marks.join(', ');
  $('examEvery').value=prefs.every;
  $('examMute').checked=prefs.silent;
  function summary(){
    $('alarmPanel').hidden=prefs.silent;
    $('examSummary').textContent=['무음 알림',prefs.marks.length?prefs.marks.join(', ')+'분 전':'',
      prefs.every?prefs.every+'분마다':'',prefs.silent?'종료 무음':''].filter(Boolean).join(' · ');
  }
  summary();
  $('examOpts').addEventListener('change',()=>{
    const values=$('examMarks').value.trim().split(/[,\s]+/).filter(Boolean).map(Number);
    const every=Number($('examEvery').value);
    if(![...values,every].every(n=>Number.isInteger(n)&&n>=0&&n<1440)||values.includes(0)){
      help.textContent='1~1439 사이의 정수로 입력해 주세요. 반복 간격은 0도 가능합니다.';
      $('examMarks').value=prefs.marks.join(', ');$('examEvery').value=prefs.every;
    }else{
      help.textContent='';
      prefs.marks=[...new Set(values)].sort((a,b)=>b-a);
      prefs.every=every;
    }
    prefs.silent=$('examMute').checked;
    persistExam();summary();
  });
  preset.onchange=()=>{
    if(hasLiveRun())return;
    prefs.subject=preset.value;
    if(preset.value){data.countdownSeconds=exams.get(preset.value)*60;prefs.silent=true;$('examMute').checked=true;}
    data.run=null;persistExam();summary();save();drawRoutine();
  };
  let mini=null, lastRun, lastIndex, lastElapsed=0, signalUntil=0, signalText='';
  function signal(msg){
    signalUntil=Date.now()+6000;signalText=msg;
    paintMini();
  }
  $('examTest').onclick=()=>signal('알림 미리보기');
  function paintMini(){
    const v=fullscreenView();
    if(!v){signalUntil=0;$('focusClock').classList.remove('focusSignal');if(mini&&!mini.closed)mini.close();return;}
    const flashing=Date.now()<signalUntil;
    for(const node of [els.clock,els.countdownClock,$('focusOverlay').querySelector('[role=timer]')])
      node?.classList.toggle('focusSignal',flashing);
    if(!mini||mini.closed)return;
    const doc=mini.document;
    if(!doc.getElementById('digits'))return;
    doc.body.classList.toggle('focusSignal',flashing);
    doc.getElementById('digits').textContent=v.clock;
    doc.getElementById('caption').textContent=flashing?signalText:v.subject+' · '+v.status;
    doc.getElementById('play').textContent=v.primary;
  }
  function checkAlerts(){
    preset.hidden=inRoutine();preset.disabled=!!hasLiveRun();preset.value=examName();
    const r=selectedRun();
    if(r!==lastRun||r?.index!==lastIndex){
      lastRun=r;lastIndex=r?.index;lastElapsed=r?elapsedInStep():0;
      signalUntil=0;
    }
    if(r?.status==='running'){
      const elapsed=elapsedInStep(),length=stepMs(r.steps[r.index]);
      const crossed=ms=>ms>0&&lastElapsed<ms&&ms<=elapsed&&elapsed<length&&elapsed-ms<12000;
      const gap=prefs.every*60000;
      const mark=prefs.marks.find(m=>crossed(length-m*60000));
      if(mark)signal(mark+'분 남음');
      else if(gap&&crossed(Math.floor(elapsed/gap)*gap))signal(Math.floor(elapsed/60000)+'분 경과');
      lastElapsed=elapsed;
    }
    paintMini();
  }
  document.addEventListener('focus:timerchange',checkAlerts);
  const pop=$('examPop');
  pop.onclick=async()=>{
    if(mini&&!mini.closed){mini.focus();return;}
    help.textContent='';
    try{
      if(!window.documentPictureInPicture) throw Error();
      mini=await window.documentPictureInPicture.requestWindow({width:316,height:166});
    }catch{
      mini=window.open('','_blank','popup,width=316,height=175');
      help.textContent=mini?'일반 창으로 열렸습니다. 항상 위에 고정하려면 PC Chrome 또는 Edge에서 열어 주세요.':'팝업을 허용하거나 PC Chrome 또는 Edge에서 열어 주세요.';
    }
    if(!mini)return;
    prefs.silent=true;$('examMute').checked=true;summary();persistExam();
    const w=mini,doc=w.document;
    doc.title='focus. · 실모';
    doc.head.append($('examBar').previousElementSibling.cloneNode(true));
    doc.body.innerHTML=`<style>
      body{margin:0;background:#101522;color:#f7f9ff;display:grid;justify-items:center;align-content:center;height:100dvh;gap:4vh;font:600 min(5vw,9vh) system-ui}
      #digits{font:700 min(17vw,34vh)/1 ui-monospace,monospace;letter-spacing:-.045em}
      #caption{max-width:95vw;white-space:nowrap;overflow:hidden;text-overflow:ellipsis}
      #play{background:#ffffff20;color:inherit;border:1px solid #ffffff26;border-radius:30px;padding:4px 22px;font:inherit;cursor:pointer}
    </style><span id="caption"></span><strong id="digits" role="timer"></strong><button id="play"></button>`;
    doc.getElementById('play').onclick=()=>window.FocusRoutines.primaryClick();
    const pulse=w.setInterval(()=>{if(data.run?.status==='running')tick();else if(signalUntil&&Date.now()>=signalUntil){signalUntil=0;paintMini();}},250);
    w.addEventListener('pagehide',()=>{w.clearInterval(pulse);if(mini===w)mini=null;},{once:true});
    paintMini();
  };
  window.setInterval(()=>{if(signalUntil&&Date.now()>=signalUntil){signalUntil=0;paintMini();}},300);
  load();
  if (data.mode==='timer' && C.timerStatus(app.getState())!=='IDLE') {
    if (data.run?.status==='running') {
      data.run.elapsedMs=elapsedInStep();
      data.run.since=null;
      data.run.status='paused';
    }
    data.mode='stopwatch';
  }
  if (data.mode==='stopwatch' && data.run?.status==='running') {
    data.run.elapsedMs=elapsedInStep();
    data.run.since=null;
    data.run.status='paused';
  }
  // The timer controls and immersive clock share a single source of truth.
  window.FocusRoutines={
    isRunning:()=>inTimer()&&data.run?.status==='running',
    getState:()=>JSON.parse(JSON.stringify(data)),
    fullscreenView,
    primaryClick:()=>{
      if (!inTimer()) return;
      if (data.run?.status==='running') pause();
      else startOrResume();
    },
    finishClick:()=>{
      if (!inTimer()) return;
      if (data.timerVariant==='countdown') els.countdownReset.click();
      else els.stop.click();
    }
  };
  drawPicker();drawRoutine();
  window.setInterval(()=>{if(!mini||mini.closed)tick();},350);
})();
