/* focus. v0.2.2 — dedicated fullscreen clock (no timer data changes). */
(() => {
  'use strict';
  const byId = id => document.getElementById(id);
  const overlay = byId('focusOverlay');
  const openBtn = byId('focusOpen');
  const exitBtn = byId('focusExit');
  const clock = byId('focusClock');
  const subject = byId('focusSubject');
  const stateText = byId('focusState');
  const primary = byId('focusPrimary');
  const finish = byId('focusFinish');
  const app = document.querySelector('.app');
  const original = {
    clock: byId('timerDisplay'), subject: byId('currentSubject'),
    state: byId('statusText'), pill: byId('statusPill'),
    primary: byId('mainAction'), primaryLabel: byId('mainActionLabel'),
    finish: byId('finishAction')
  };
  if (!overlay || !openBtn || !original.clock || !original.primary) return;
  let usedNativeFullscreen = false;

  function sync() {
    const value = original.clock.textContent.trim() || '00:00:00';
    clock.textContent = value;
    clock.setAttribute('aria-label', original.clock.getAttribute('aria-label') || '경과 시간');
    clock.classList.toggle('long-duration', value.length > 8);
    subject.textContent = original.subject.textContent.trim() || '선택한 과목 없음';
    stateText.textContent = original.state.textContent.trim() || '대기 중';
    overlay.dataset.state = original.pill.classList.contains('running')
      ? 'running' : original.pill.classList.contains('paused') ? 'paused' : 'idle';
    primary.textContent = original.primaryLabel.textContent.trim() || '집중 시작';
    primary.disabled = original.primary.disabled;
    finish.disabled = original.finish.disabled;
  }

  function exit() {
    if (overlay.hidden) return;
    overlay.hidden = true;
    document.documentElement.classList.remove('focus-mode-active');
    if (app) app.inert = false;
    usedNativeFullscreen = false;
    if (document.fullscreenElement === overlay && document.exitFullscreen) {
      try { Promise.resolve(document.exitFullscreen()).catch(() => {}); } catch (_) {}
    }
    openBtn.focus({preventScroll:true});
  }

  function enter() {
    if (!overlay.hidden || document.querySelector('dialog[open]')) return;
    sync();
    overlay.hidden = false;
    document.documentElement.classList.add('focus-mode-active');
    if (app) app.inert = true;
    exitBtn.focus({preventScroll:true});
    // In-app browsers may block native fullscreen. The fullscreen-sized overlay still works.
    if (overlay.requestFullscreen) {
      try {
        const result = overlay.requestFullscreen({navigationUI:'hide'});
        if (result && typeof result.catch === 'function') result.catch(() => {});
      } catch (_) {}
    }
  }

  openBtn.addEventListener('click', enter);
  exitBtn.addEventListener('click', exit);
  primary.addEventListener('click', () => {
    if (original.primary.disabled) return;
    original.primary.click();
    sync();
  });
  finish.addEventListener('click', () => {
    if (original.finish.disabled) return;
    exit();
    original.finish.click();
  });

  document.addEventListener('fullscreenchange', () => {
    if (document.fullscreenElement === overlay) usedNativeFullscreen = true;
    else if (!overlay.hidden && usedNativeFullscreen) exit();
  });
  document.addEventListener('keydown', event => {
    if (event.key === 'Escape' && !overlay.hidden) {
      event.preventDefault();
      exit();
      return;
    }
    const target = event.target;
    const editing = target instanceof Element && !!target.closest('input,textarea,select,[contenteditable="true"]');
    if (editing || event.ctrlKey || event.metaKey || event.altKey || event.repeat) return;
    if (event.key.toLowerCase() === 'f') {
      event.preventDefault();
      overlay.hidden ? enter() : exit();
    }
  });
  for (const el of [original.clock, original.subject, original.state, original.pill,
    original.primary, original.primaryLabel, original.finish]) {
    new MutationObserver(sync).observe(el, {
      subtree:true, childList:true, characterData:true,
      attributes:true, attributeFilter:['class','disabled','aria-label']
    });
  }
  document.addEventListener('focus:statechange', sync);
  sync();
})();
