/* focus. v0.2.18 — stopwatch, countdown timer and saved exam routines.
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
    kindCountdown:$('timerKindCountdown'),kindRoutine:$('timerKindRoutine'),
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
        typeof x.alarm!=='boolean') throw new Error('단계 이름·유형·시간(1~300분)을 확인해줘.');
    return {type:x.type,name:x.name.trim(),minutes:x.minutes,alarm:x.alarm};
  }
  function validateRoutine(x) {
    if (!x || typeof x.id!=='string' || !x.id || typeof x.name!=='string' ||
      !x.name.trim() || x.name.length>36 || !Array.isArray(x.steps) ||
      x.steps.length<1 || x.steps.length>24) throw new Error('루틴 이름과 단계(1~24개)를 확인해줘.');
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
          ? {steps:[{type:'study',name:'일반 타이머',durationMs:manualStep.durationMs,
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
      app.toast('루틴을 저장할 수 없어. 브라우저 저장 공간을 확인해줘.');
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
    for(const field of [els.hours,els.minutes,els.seconds]) field.disabled=live;
    if(!live) {
      els.hours.value=String(Math.floor(data.countdownSeconds/3600));
      els.minutes.value=String(Math.floor(data.countdownSeconds%3600/60));
      els.seconds.value=String(data.countdownSeconds%60);
    }
    els.countdownClock.textContent=seconds(remaining);
    els.countdownStatus.textContent=!run?'시간을 설정하고 시작해줘.'
      :run.status==='running'?'카운트다운 진행 중'
      :run.status==='paused'?'일시정지 중 · 계속할 수 있어.'
      :'타이머가 끝났어! 다시 시작할 수 있어.';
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
    els.kindCountdown.classList.toggle('active',!isRoutine);
    els.kindRoutine.classList.toggle('active',isRoutine);
    els.kindCountdown.setAttribute('aria-pressed',String(!isRoutine));
    els.kindRoutine.setAttribute('aria-pressed',String(isRoutine));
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
    els.progress.textContent=r&&r.status==='complete'?'완료했어! 다시 시작할 수 있어.'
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
        ? {name:'일반 타이머',durationMs:data.countdownSeconds*1000}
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
      app.toast('다른 탭에서 사용 중이거나 저장소를 사용할 수 없어.');
      return;
    }
    if (C.timerStatus(app.getState())!=='IDLE') {
      app.toast('스톱워치 세션을 종료·저장한 다음 타이머를 시작해줘.');
      return;
    }
    const id=data.timerVariant==='countdown'?COUNTDOWN_ID:data.selectedId;
    const previous=selectedRun();
    if (!previous || previous.status==='complete') {
      let steps;
      if (data.timerVariant==='countdown') {
        const time=configuredSeconds();
        if (time===null) {app.toast('타이머는 1초 이상, 최대 23:59:59까지 설정해줘.');return;}
        data.countdownSeconds=time;
        steps=[{type:'study',name:'일반 타이머',durationMs:time*1000,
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
      if (window.FocusAlarm) window.FocusAlarm.notifyRoutine(last.name,last.alarm);
    }
    save();
    drawRoutine();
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
      app.toast('스톱워치를 종료·저장한 뒤 타이머 모드로 전환해줘.');
      return;
    }
    if(mode==='stopwatch' && data.run?.status==='running') pause();
    data.mode=mode;
    save();drawPicker();drawRoutine();
  }

  function setTimerVariant(variant) {
    if(data.timerVariant===variant)return;
    if(hasLiveRun()) {
      app.toast('현재 타이머를 종료하거나 초기화한 뒤 종류를 변경해줘.');
      return;
    }
    data.run=null;
    data.timerVariant=variant;
    save();drawPicker();drawRoutine();
  }

  function addEditorStep(value={type:'study',name:'공부',minutes:30,alarm:true}) {
    if (els.editor.children.length>=24) {showError('한 루틴은 최대 24단계까지 만들 수 있어.');return;}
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
    remove.addEventListener('click',()=>{if(els.editor.children.length>1)row.remove();else showError('최소 한 단계는 남겨야 해.');});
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
    if (hasLiveRun()) {app.toast('루틴을 종료한 뒤 편집해줘.');return;}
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
        if (data.routines.length>=30) throw new Error('루틴은 최대 30개까지 저장할 수 있어.');
        data.routines.push(fresh);
      }
      data.selectedId=id;
      data.run=null;
      if (!save()) throw new Error('저장에 실패했어. 브라우저 저장 공간을 확인해줘.');
      dialog.close();
      drawPicker();drawRoutine();
      app.toast('루틴을 저장했어.');
    } catch (error) {showError(error.message);}
  }

  els.basic.addEventListener('click',()=>setMode('stopwatch'));
  els.routine.addEventListener('click',()=>setMode('timer'));
  els.kindCountdown.addEventListener('click',()=>setTimerVariant('countdown'));
  els.kindRoutine.addEventListener('click',()=>setTimerVariant('routine'));
  [els.hours,els.minutes,els.seconds].forEach(field=>field.addEventListener('change',()=>{
    if (hasLiveRun()) return;
    const time=configuredSeconds();
    if (time===null) {
      app.toast('타이머를 1초 이상, 최대 23:59:59로 설정해줘.');
      drawCountdown();
      return;
    }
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
    if (data.routines.length===1) {app.toast('루틴은 최소 하나 남겨야 해.');return;}
    app.confirm({title:'이 루틴을 삭제할까?',description:selected().name+' 루틴만 지워. 공부 기록에는 영향이 없어.',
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
    app.confirm({title:'루틴을 종료할까?',description:'현재 진행 중인 단계가 끝나고 루틴 진행 상태가 초기화돼. 저장한 루틴 자체는 남아 있어.',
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
  window.setInterval(tick,350);
})();