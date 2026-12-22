/* focus. v0.2.20 — timer-only switchable sounds through the device's ordinary audio output.
   Uses Web Audio where available, with HTML audio fallback. */
(() => {
  'use strict';
  const $ = id => document.getElementById(id);
  const app = window.FocusApp;
  const toggle = $('alarmToggle');
  const options = $('alarmOptions');
  const testButton = $('alarmTest');
  const status = $('alarmStatus');
  if (!app || !toggle || !options || !testButton || !status) return;

  const KEY='focus.alarm.preference.v1';
  let prefs={enabled:false};
  let context=null;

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
  function getSaved() {
    try {return JSON.parse(localStorage.getItem(KEY));}
    catch (_) {return null;}
  }
  function savePreference(){
    try {localStorage.setItem(KEY,JSON.stringify(prefs));}
    catch (_) {}
  }
  function render(){
    toggle.checked=prefs.enabled;
    options.hidden=!prefs.enabled;
    testButton.disabled=!prefs.enabled;
    status.textContent=prefs.enabled?
      '알람 켜짐 · 타이머가 끝나면 현재 출력 장치로 재생됩니다.':'알람 꺼짐';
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
      status.textContent='알람 소리가 브라우저에서 차단되었습니다. 소리 테스트를 눌러 확인해 주세요.';
      // Do not interrupt the immersive clock or auto-advance with a toast.
      if ($('focusOverlay')?.hidden) app.toast(label+' 완료 · 알람 소리 재생이 차단되었습니다.');
    }
  }
  toggle.addEventListener('change',()=>{
    prefs.enabled=toggle.checked;
    if (!prefs.enabled) fallback.pause();
    else {
      // A direct user gesture makes browser audio playback more reliable.
      ensureAudio();
    }
    savePreference();
    render();
  });
  // If enabled was restored from storage, unlock audio on the next timer interaction.
  document.addEventListener('pointerdown',event=>{
    if (!prefs.enabled || $('timerPanel')?.hidden) return;
    if (event.target?.closest?.(
      '#countdownStartPause, #routineStartPause, #focusPrimary'
    )) ensureAudio();
  },{passive:true});
  testButton.addEventListener('click',async()=>{
    if (!(await playSafeSound())) {
      status.textContent='알람 소리가 차단되었습니다. 기기 볼륨과 브라우저 재생 권한을 확인해 주세요.';
    }
  });
  window.addEventListener('pagehide',()=>fallback.pause());
  const stored=getSaved();
  if (stored) prefs.enabled=stored.enabled===true;
  render();
  window.FocusAlarm={
    notifyRoutine,
    isEnabled:()=>prefs.enabled,
    playSafeSound
  };
})();