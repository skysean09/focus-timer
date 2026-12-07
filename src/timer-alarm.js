/* focus. v0.2.19 — switchable timer sounds through the device's ordinary audio output.
   Uses Web Audio where available, with HTML audio fallback. */
(() => {
  'use strict';
  const $ = id => document.getElementById(id);
  const C = window.FocusCore;
  const app = window.FocusApp;
  const toggle = $('alarmToggle');
  const options = $('alarmOptions');
  const minutesSelect = $('alarmMinutes');
  const testButton = $('alarmTest');
  const status = $('alarmStatus');
  if (!C || !app || !toggle || !options || !minutesSelect || !testButton || !status) return;

  const KEY='focus.alarm.preference.v1';
  const MILESTONE_KEY='focus.alarm.milestone.v1';
  const allowedMinutes=new Set([5,10,15,20,25,30,45,60,90,120]);
  let prefs={enabled:false,minutes:25};
  let context=null;
  let lastSessionId=null;
  let lastBucket=0;
  let lastTickAt=Date.now();

  const AudioContextCtor=window.AudioContext || window.webkitAudioContext;
  // Used when Web Audio is not supported.
  const fallback=document.createElement('audio');
  fallback.preload='auto';
  fallback.volume=.48;

  function makeWav() {
    const rate=16000,count=11520;
    const bytes=new Uint8Array(44+count*2);
    const v=new DataView(bytes.buffer);
    const put=(p,s)=>{for(let i=0;i<s.length;i++)v.setUint8(p+i,s.charCodeAt(i));};
    put(0,'RIFF');v.setUint32(4,36+count*2,true);put(8,'WAVE');
    put(12,'fmt ');v.setUint32(16,16,true);
    v.setUint16(20,1,true);v.setUint16(22,1,true);
    v.setUint32(24,rate,true);v.setUint32(28,rate*2,true);
    v.setUint16(32,2,true);v.setUint16(34,16,true);
    put(36,'data');v.setUint32(40,count*2,true);
    for(let i=0;i<count;i++){
      const t=i/rate;
      const part=t<.29?t:t-.36;
      const on=t<.29||(t>=.36&&t<.65);
      const envelope=on?Math.min(1,part/.022,Math.max(0,(.29-part)/.05)):0;
      const hz=t<.29?660:880;
      v.setInt16(44+i*2,Math.round(Math.sin(2*Math.PI*hz*t)*envelope*11000),true);
    }
    let binary='';
    for(let i=0;i<bytes.length;i++)binary+=String.fromCharCode(bytes[i]);
    return 'data:audio/wav;base64,'+window.btoa(binary);
  }

  fallback.src=makeWav();
  function getSaved(key) {
    try {return JSON.parse(localStorage.getItem(key));}
    catch (_) {return null;}
  }
  function save(key,obj){
    try {localStorage.setItem(key,JSON.stringify(obj));}
    catch (_) {}
  }
  function render(){
    toggle.checked=prefs.enabled;
    options.hidden=!prefs.enabled;
    minutesSelect.value=String(prefs.minutes);
    testButton.disabled=!prefs.enabled;
    status.textContent=prefs.enabled?
      '알람 켜짐 · 휴대폰/노트북의 현재 소리 출력으로 재생돼.':'알람 꺼짐';
  }
  async function ensureAudio() {
    if (!AudioContextCtor) return null;
    try {
      if (!context || context.state==='closed') context=new AudioContextCtor();
      if (context.state!=='running') await context.resume();
      return context.state==='running'?context:null;
    } catch (_) {return null;}
  }
  function chime(ctx) {
    const at=ctx.currentTime+.012;
    for(const [offset,hz] of [[0,660],[.32,880]]) {
      const osc=ctx.createOscillator();
      const gain=ctx.createGain();
      const start=at+offset;
      osc.type='sine';
      osc.frequency.setValueAtTime(hz,start);
      gain.gain.setValueAtTime(.0001,start);
      gain.gain.exponentialRampToValueAtTime(.24,start+.024);
      gain.gain.exponentialRampToValueAtTime(.0001,start+.265);
      osc.connect(gain);
      gain.connect(ctx.destination);
      osc.start(start);
      osc.stop(start+.29);
      osc.onended=()=>{osc.disconnect();gain.disconnect();};
    }
  }
  async function playSafeSound() {
    if (!prefs.enabled) return false;
    try {
      const ctx=await ensureAudio();
      if (!prefs.enabled) return false;
      if (ctx) {chime(ctx);return true;}
      fallback.pause();
      fallback.currentTime=0;
      await fallback.play();
      return true;
    } catch (_) {return false;}
  }
  async function notifyRoutine(label,stepAlarm){
    if (!stepAlarm || !prefs.enabled) return;
    if (!(await playSafeSound())) {
      status.textContent='알람 소리가 브라우저에서 차단됐어. 소리 테스트를 눌러 확인해줘.';
      // Do not interrupt the immersive clock or auto-advance with a toast.
      if ($('focusOverlay')?.hidden) app.toast(label+' 완료 · 알람 소리 재생이 차단됐어.');
    }
  }
  toggle.addEventListener('change',()=>{
    prefs.enabled=toggle.checked;
    if (!prefs.enabled) fallback.pause();
    else {
      // Start/resume within this user gesture to unlock mobile browser audio.
      ensureAudio();
    }
    save(KEY,prefs);
    render();
    resetMilestone();
  });
  minutesSelect.addEventListener('change',()=>{
    const minutes=Number(minutesSelect.value);
    if (!allowedMinutes.has(minutes))return;
    prefs.minutes=minutes;
    save(KEY,prefs);
    resetMilestone();
  });
  testButton.addEventListener('click',async()=>{
    if (!(await playSafeSound())) {
      status.textContent='알람 소리가 차단됐어. 기기 볼륨과 브라우저 재생 권한을 확인해줘.';
    }
  });
  function resetMilestone(){
    const state=app.getState();
    const id=state.draftSession?.id;
    lastSessionId=id||null;
    lastBucket=id?Math.floor(C.currentElapsed(state)/(prefs.minutes*60000)):0;
    save(MILESTONE_KEY,{id:lastSessionId,bucket:lastBucket,minutes:prefs.minutes});
    lastTickAt=Date.now();
  }
  function checkMilestone(){
    const now=Date.now();
    const session=app.getState().draftSession;
    const id=session?.id;
    if (!id) {lastSessionId=null;lastBucket=0;lastTickAt=now;return;}
    const bucket=Math.floor(C.currentElapsed(app.getState())/(prefs.minutes*60000));
    if (id!==lastSessionId) {
      const prev=getSaved(MILESTONE_KEY);
      lastSessionId=id;
      lastBucket=prev?.id===id&&prev.minutes===prefs.minutes?prev.bucket:bucket;
    }
    if (bucket>lastBucket) {
      const onTime=now-lastTickAt<12000;
      lastBucket=bucket;
      save(MILESTONE_KEY,{id,bucket,minutes:prefs.minutes});
      if (prefs.enabled && session.status==='RUNNING' && !document.hidden && onTime) {
        app.toast('순공 '+bucket*prefs.minutes+'분 달성');
        playSafeSound().then(played=>{
          if (!played)status.textContent='알람이 차단됐어. 소리 테스트를 눌러줘.';
        });
      }
    }
    lastTickAt=now;
  }
  window.addEventListener('pagehide',()=>fallback.pause());
  const stored=getSaved(KEY);
  if (stored) {
    prefs.enabled=stored.enabled===true;
    if (allowedMinutes.has(Number(stored.minutes))) prefs.minutes=Number(stored.minutes);
  }
  render();
  resetMilestone();
  window.setInterval(checkMilestone,1000);
  window.FocusAlarm={
    notifyRoutine,
    isEnabled:()=>prefs.enabled,
    playSafeSound
  };
})();