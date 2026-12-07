/* focus. v0.2.18 — Alarm for stopwatch milestones and saved routine steps.
   Audio is fail-closed: never use the system default speakers. */
(() => {
  'use strict';
  const $ = id => document.getElementById(id);
  const C = window.FocusCore;
  const app = window.FocusApp;
  const toggle = $('alarmToggle');
  const options = $('alarmOptions');
  const minutesSelect = $('alarmMinutes');
  const outputButton = $('alarmOutput');
  const testButton = $('alarmTest');
  const status = $('alarmStatus');
  if (!C || !app || !toggle || !options || !minutesSelect || !outputButton || !testButton || !status) return;

  const KEY = 'focus.alarm.preference.v1';
  const MILESTONE_KEY = 'focus.alarm.milestone.v1';
  const allowedMinutes = new Set([5,10,15,20,25,30,45,60,90,120]);
  const earphones = /(headphones?|headsets?|earbuds?|earphones?|airpods?|earpods?|galaxy[\s-]*buds?|\bbuds?(?:\d|\s|\+|$)|버즈|이어폰|헤드폰|헤드셋|인이어|\b(?:wh|wf)-[a-z\d]+)/i;
  const speakers = /(speakers?|스피커|built-in|내장\s*출력)/i;
  const media = navigator.mediaDevices;
  const sound = document.createElement('audio');
  sound.volume = .26;
  sound.preload = 'auto';
  sound.setAttribute('aria-hidden','true');
  const canRoute = !!(media && typeof media.selectAudioOutput === 'function' &&
    typeof media.enumerateDevices === 'function' && typeof sound.setSinkId === 'function' &&
    window.isSecureContext !== false);
  let output = null;
  let prefs = { enabled: false, minutes: 25 };
  let lastSessionId = null;
  let lastBucket = 0;
  let lastTickAt = Date.now();
  let busy = false;

  function getSaved(key) {
    try { return JSON.parse(window.localStorage.getItem(key)); }
    catch (_) { return null; }
  }
  function putSaved(key, data) {
    try { window.localStorage.setItem(key, JSON.stringify(data)); }
    catch (_) { /* Preferences are best-effort and never affect study records. */ }
  }
  function validEarphones(label) {
    return typeof label === 'string' && earphones.test(label) && !speakers.test(label);
  }

  function wavBeep() {
    const sampleRate = 16000;
    const count = 10000;
    const bytes = new Uint8Array(44 + count*2);
    const view = new DataView(bytes.buffer);
    const write = (offset, text) => {
      for (let i=0; i<text.length; i++) view.setUint8(offset+i,text.charCodeAt(i));
    };
    write(0,'RIFF');view.setUint32(4,36+count*2,true);
    write(8,'WAVE');write(12,'fmt ');view.setUint32(16,16,true);
    view.setUint16(20,1,true);view.setUint16(22,1,true);
    view.setUint32(24,sampleRate,true);view.setUint32(28,sampleRate*2,true);
    view.setUint16(32,2,true);view.setUint16(34,16,true);
    write(36,'data');view.setUint32(40,count*2,true);
    for (let i=0;i<count;i++) {
      const time=i/sampleRate;
      const phase=time<.27 ? 660 : 880;
      const envelope = Math.min(1,time/.022,Math.max(0,(.62-time)/.075));
      const gap = time>.25&&time<.31 ? 0 : 1;
      const sample=Math.sin(2*Math.PI*phase*time)*envelope*gap*.42;
      view.setInt16(44+i*2,Math.round(sample*32767),true);
    }
    let data='';
    for(let i=0;i<bytes.length;i++) data+=String.fromCharCode(bytes[i]);
    return 'data:audio/wav;base64,' + window.btoa(data);
  }
  sound.src = wavBeep();

  function render() {
    toggle.checked = prefs.enabled;
    options.hidden = !prefs.enabled;
    minutesSelect.value = String(prefs.minutes);
    outputButton.disabled = !prefs.enabled || !canRoute;
    testButton.disabled = !prefs.enabled || !output || !canRoute;
    if (!prefs.enabled) status.textContent = '알람 꺼짐';
    else if (!canRoute) status.textContent = '이 브라우저는 이어폰 출력 지정이 안 돼서 소리가 울리지 않아.';
    else if (!output) status.textContent = '소리 재생 전 이어폰/버즈 출력을 직접 선택해야 해.';
    else status.textContent = '선택된 출력: ' + output.label + ' · 연결 상태를 다시 확인한 뒤 울려.';
    outputButton.textContent = output ? '이어폰 출력 변경' : '이어폰 출력 선택';
  }

  function forgetOutput() {
    output = null;
    sound.pause();
    try { sound.currentTime = 0; } catch (_) {}
    render();
  }

  async function verifyOutput() {
    if (!canRoute || !output) return false;
    try {
      const devices=await media.enumerateDevices();
      const match=devices.find(d=>d.kind==='audiooutput' && d.deviceId===output.id);
      if (!match || !validEarphones(match.label)) {
        forgetOutput();
        return false;
      }
      await sound.setSinkId(output.id);
      return sound.sinkId===output.id;
    } catch (_) {
      forgetOutput();
      return false;
    }
  }

  async function playSafeSound() {
    if (!prefs.enabled || busy) return false;
    busy=true;
    try {
      if (!(await verifyOutput()) || !prefs.enabled || document.hidden) return false;
      sound.pause();
      sound.currentTime=0;
      await sound.play();
      return true;
    } catch (_) {
      return false;
    } finally {
      busy=false;
    }
  }

  async function notifyRoutine(label, stepAlarm) {
    if (!stepAlarm || !prefs.enabled) return;
    const played = await playSafeSound();
    if (!played) {
      // Keep the immersive timer completely uninterrupted between routine steps.
      const overlay=document.getElementById('focusOverlay');
      if (overlay && !overlay.hidden) {
        status.textContent=label + ' 완료 · 이어폰 출력 미확인으로 소리 생략';
      } else {
        app.toast(label + ' 완료 · 이어폰 출력을 확인할 수 없어 소리는 생략했어.');
      }
    }
  }

  outputButton.addEventListener('click', async () => {
    if (!canRoute || !prefs.enabled || busy) return;
    busy=true;
    try {
      // selectAudioOutput requires a user gesture; do not insert other awaits before it.
      const device = await media.selectAudioOutput();
      if (!device || device.kind!=='audiooutput' || !device.deviceId ||
          !validEarphones(device.label)) {
        forgetOutput();
        status.textContent = '이어폰/버즈로 확인되는 출력 장치만 선택할 수 있어.';
        return;
      }
      await sound.setSinkId(device.deviceId);
      if (sound.sinkId !== device.deviceId) {
        forgetOutput();
        return;
      }
      output={id:device.deviceId,label:device.label};
      render();
    } catch (_) {
      forgetOutput();
      status.textContent='출력 선택이 취소됐거나 브라우저에서 허용하지 않았어.';
    } finally {
      busy=false;
    }
  });
  testButton.addEventListener('click', async () => {
    if (!(await playSafeSound())) app.toast('이어폰 출력을 확인할 수 없어 테스트 소리를 재생하지 않았어.');
  });

  toggle.addEventListener('change', () => {
    prefs.enabled=toggle.checked;
    if (!prefs.enabled) forgetOutput();
    putSaved(KEY,prefs);
    render();
    resetMilestone();
  });
  minutesSelect.addEventListener('change', () => {
    const minutes=Number(minutesSelect.value);
    if (!allowedMinutes.has(minutes)) return;
    prefs.minutes=minutes;
    putSaved(KEY,prefs);
    resetMilestone();
  });

  function resetMilestone() {
    const state=app.getState();
    const id=state.draftSession && state.draftSession.id;
    lastSessionId=id || null;
    lastBucket=id ? Math.floor(C.currentElapsed(state)/(prefs.minutes*60000)) : 0;
    putSaved(MILESTONE_KEY,{id:lastSessionId,bucket:lastBucket,minutes:prefs.minutes});
    lastTickAt=Date.now();
  }

  function checkMilestone() {
    const now=Date.now();
    const state=app.getState();
    const session=state.draftSession;
    const id=session && session.id;
    if (!id) {
      lastSessionId=null;
      lastBucket=0;
      lastTickAt=now;
      return;
    }
    const bucket=Math.floor(C.currentElapsed(state)/(prefs.minutes*60000));
    if (id!==lastSessionId) {
      const saved=getSaved(MILESTONE_KEY);
      lastSessionId=id;
      lastBucket=(saved && saved.id===id && saved.minutes===prefs.minutes)
        ? saved.bucket : bucket;
    }
    if (bucket>lastBucket) {
      const onTime=now-lastTickAt<12000;
      lastBucket=bucket;
      putSaved(MILESTONE_KEY,{id,bucket,minutes:prefs.minutes});
      // Never play a delayed sound on return from sleep/background.
      if (prefs.enabled && session.status==='RUNNING' && !document.hidden && onTime) {
        app.toast('순공 ' + (bucket*prefs.minutes) + '분 달성');
        playSafeSound().then(played => {
          if (!played) status.textContent='순공 알람 · 이어폰 출력 미확인으로 소리는 생략했어.';
        });
      }
    }
    lastTickAt=now;
  }

  if (media && typeof media.addEventListener==='function') {
    media.addEventListener('devicechange', () => {
      // Disconnects can re-route output; stop playback immediately and demand re-selection.
      if (output) {
        forgetOutput();
        if (prefs.enabled) status.textContent='오디오 장치가 변경됐어. 이어폰 출력을 다시 선택해줘.';
      }
    });
  }
  window.addEventListener('pagehide', () => sound.pause());
  document.addEventListener('visibilitychange', () => {
    if (document.hidden) sound.pause();
  });
  const stored=getSaved(KEY);
  if (stored) {
    prefs.enabled=stored.enabled===true;
    if (allowedMinutes.has(Number(stored.minutes))) prefs.minutes=Number(stored.minutes);
  }
  render();
  resetMilestone();
  window.setInterval(checkMilestone,1000);
  window.FocusAlarm={notifyRoutine,isEnabled:()=>prefs.enabled,playSafeSound};
})();