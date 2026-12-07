/* focus. v0.2.18 — shared minimalist fullscreen for stopwatch/countdown/routine.
   The existing M01 timer and localStorage remain the single source of truth. */
(() => {
  'use strict';
  const byId = id => document.getElementById(id);
  const overlay = byId('focusOverlay');
  const openBtn = byId('focusOpen');
  const clock = byId('focusClock');
  const subject = byId('focusSubject');
  const stateText = byId('focusState');
  const primary = byId('focusPrimary');
  const finish = byId('focusFinish');
  const actions = overlay && overlay.querySelector('.focus-overlay-actions');
  const hint = overlay && overlay.querySelector('.focus-overlay-bottom');
  const app = document.querySelector('.app');
  const original = {
    clock: byId('timerDisplay'), subject: byId('currentSubject'),
    state: byId('statusText'), pill: byId('statusPill'),
    primary: byId('mainAction'), primaryLabel: byId('mainActionLabel'),
    finish: byId('finishAction')
  };
  if (!overlay || !openBtn || !original.clock || !original.primary) return;

  let nativeFullscreenUsed = false;
  let closing = false;
  let pointerDrag = null;
  let wheelDistance = 0;
  let wheelResetTimer = null;
  let closeTimer = null;
  let hintTimer = null;
  let actionsTimer = null;
  let tapPointer = null;
  const HINT_VISIBLE_MS = 2500;
  const ACTIONS_VISIBLE_MS = 5000;

  function hideActions() {
    window.clearTimeout(actionsTimer);
    actionsTimer = null;
    if (actions) {
      actions.classList.remove('is-visible');
      actions.inert = true;
      actions.setAttribute('aria-hidden', 'true');
    }
  }

  function showActions() {
    if (!actions || overlay.hidden || closing) return;
    window.clearTimeout(actionsTimer);
    actions.classList.add('is-visible');
    actions.inert = false;
    actions.setAttribute('aria-hidden', 'false');
    actionsTimer = window.setTimeout(hideActions, ACTIONS_VISIBLE_MS);
  }

  function showHint() {
    if (!hint || overlay.hidden || closing) return;
    window.clearTimeout(hintTimer);
    hint.classList.add('is-visible');
    hintTimer = window.setTimeout(() => {
      hint.classList.remove('is-visible');
      hintTimer = null;
    }, HINT_VISIBLE_MS);
  }

  function resetHint() {
    window.clearTimeout(hintTimer);
    hintTimer = null;
    if (hint) hint.classList.remove('is-visible');
  }

  const dismissThreshold = () => Math.min(170, Math.max(105, window.innerHeight * 0.17));

  function sync() {
    const timerView=window.FocusRoutines?.fullscreenView();
    if (timerView) {
      clock.textContent=timerView.clock;
      clock.setAttribute('aria-label','남은 시간 '+timerView.clock);
      clock.classList.toggle('long-duration',timerView.clock.length>8);
      subject.textContent=timerView.subject;
      stateText.textContent=timerView.status;
      overlay.dataset.state=timerView.state;
      primary.textContent=timerView.primary;
      primary.disabled=timerView.primaryDisabled;
      finish.textContent=timerView.finish;
      finish.disabled=timerView.finishDisabled;
      return;
    }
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

  function pullDown(distance) {
    const amount = Math.max(0, Math.min(window.innerHeight * 0.95, distance * 0.88));
    overlay.classList.add('is-dragging');
    overlay.style.setProperty('--pull-y', amount + 'px');
  }

  function bounceBack() {
    overlay.classList.remove('is-dragging');
    overlay.style.removeProperty('--pull-y');
    wheelDistance = 0;
  }

  function dismiss() {
    if (overlay.hidden || closing) return;
    closing = true;
    resetHint();
    hideActions();
    tapPointer = null;
    pointerDrag = null;
    window.clearTimeout(wheelResetTimer);
    wheelResetTimer = null;
    overlay.classList.remove('is-dragging');
    overlay.style.removeProperty('--pull-y');
    overlay.classList.add('is-closing');

    let settled = false;
    function complete() {
      if (settled) return;
      settled = true;
      window.clearTimeout(closeTimer);
      overlay.removeEventListener('transitionend', onTransitionEnd);
      overlay.hidden = true;
      overlay.classList.remove('is-closing');
      document.documentElement.classList.remove('focus-mode-active');
      if (app) app.inert = false;
      nativeFullscreenUsed = false;
      if (document.fullscreenElement === document.documentElement && document.exitFullscreen) {
        try { Promise.resolve(document.exitFullscreen()).catch(() => {}); } catch (_) {}
      }
      openBtn.focus({ preventScroll: true });
      closing = false;
    }
    function onTransitionEnd(event) {
      if (event.target === overlay && event.propertyName === 'transform') complete();
    }
    overlay.addEventListener('transitionend', onTransitionEnd);
    const reducedMotion = window.matchMedia &&
      window.matchMedia('(prefers-reduced-motion: reduce)').matches;
    if (reducedMotion) complete();
    else closeTimer = window.setTimeout(complete, 480);
  }

  function enter() {
    if (!overlay.hidden || closing || document.querySelector('dialog[open]')) return;
    sync();
    pointerDrag = null;
    wheelDistance = 0;
    hideActions();
    tapPointer = null;
    overlay.classList.remove('is-closing', 'is-dragging');
    overlay.style.removeProperty('--pull-y');
    overlay.hidden = false;
    showHint();
    document.documentElement.classList.add('focus-mode-active');
    if (app) app.inert = true;
    overlay.focus({ preventScroll: true });

    // Fullscreen the document, not the overlay: the dashboard is visible
    // behind the clock as the user physically pulls the clock sheet down.
    const root = document.documentElement;
    if (root.requestFullscreen) {
      try {
        const result = root.requestFullscreen({ navigationUI: 'hide' });
        if (result && typeof result.catch === 'function') result.catch(() => {});
      } catch (_) { /* Embedded browsers can deny native fullscreen. */ }
    }
  }

  openBtn.addEventListener('click', enter);
  primary.addEventListener('click', () => {
    if (closing || primary.disabled) return;
    if (window.FocusRoutines?.fullscreenView()) window.FocusRoutines.primaryClick();
    else {
      if (original.primary.disabled) return;
      original.primary.click();
    }
    sync();
  });
  finish.addEventListener('click', () => {
    if (closing || finish.disabled) return;
    const isTimer=!!window.FocusRoutines?.fullscreenView();
    if (!isTimer && original.finish.disabled) return;
    dismiss();
    if (isTimer) window.FocusRoutines.finishClick();
    else original.finish.click();
  });

  // A tap anywhere reveals the instruction again, even on the timer controls.
  // Repeated taps restart the 2.5-second visibility window.
  overlay.addEventListener('pointerdown', showHint);

  // Only a short tap reveals the controls; dragging the sheet should not.
  overlay.addEventListener('pointerdown', event => {
    if (overlay.hidden || closing || !event.isPrimary) return;
    if (event.pointerType === 'mouse' && event.button !== 0) return;
    tapPointer = { id: event.pointerId, x: event.clientX, y: event.clientY };
  });

  // Drag any non-control area downward with a mouse, stylus or finger.
  overlay.addEventListener('pointerdown', event => {
    if (overlay.hidden || closing || pointerDrag || !event.isPrimary) return;
    if (event.pointerType === 'mouse' && event.button !== 0) return;
    if (event.target.closest('button,a,input,select,textarea,[contenteditable="true"]')) return;
    pointerDrag = { id: event.pointerId, startY: event.clientY, distance: 0 };
    try { overlay.setPointerCapture(event.pointerId); } catch (_) {}
  });
  overlay.addEventListener('pointermove', event => {
    if (!pointerDrag || event.pointerId !== pointerDrag.id || closing) return;
    pointerDrag.distance = Math.max(0, event.clientY - pointerDrag.startY);
    if (pointerDrag.distance > 5) {
      event.preventDefault();
      pullDown(pointerDrag.distance);
    }
  });
  function finishDrag(event, cancelled = false) {
    if (!pointerDrag || event.pointerId !== pointerDrag.id) return;
    const distance = pointerDrag.distance;
    pointerDrag = null;
    try { if (overlay.hasPointerCapture(event.pointerId)) overlay.releasePointerCapture(event.pointerId); } catch (_) {}
    if (!cancelled && distance >= dismissThreshold()) dismiss();
    else bounceBack();
  }
  overlay.addEventListener('pointerup', event => finishDrag(event));
  overlay.addEventListener('pointerup', event => {
    if (!tapPointer || event.pointerId !== tapPointer.id) return;
    const distance = Math.hypot(event.clientX - tapPointer.x, event.clientY - tapPointer.y);
    tapPointer = null;
    if (distance <= 12) showActions();
  });
  overlay.addEventListener('pointercancel', event => {
    tapPointer = null;
    finishDrag(event, true);
  });
  overlay.addEventListener('lostpointercapture', event => {
    if (pointerDrag && event.pointerId === pointerDrag.id) {
      pointerDrag = null;
      bounceBack();
    }
  });

  // Wheel/trackpad scrolling down also gradually pulls and dismisses the sheet.
  overlay.addEventListener('wheel', event => {
    if (overlay.hidden || closing || pointerDrag) return;
    event.preventDefault();
    const multiplier = event.deltaMode === 1 ? 16 : event.deltaMode === 2 ? window.innerHeight : 1;
    const distance = event.deltaY * multiplier;
    window.clearTimeout(wheelResetTimer);
    if (distance < 0) {
      bounceBack();
      return;
    }
    if (distance === 0) return;
    wheelDistance = Math.min(500, wheelDistance + distance);
    if (wheelDistance >= 110) dismiss();
    else {
      pullDown(wheelDistance);
      wheelResetTimer = window.setTimeout(bounceBack, 700);
    }
  }, { passive: false });

  // A native browser Escape may leave fullscreen before our keyboard listener fires.
  document.addEventListener('fullscreenchange', () => {
    if (document.fullscreenElement === document.documentElement) nativeFullscreenUsed = true;
    else if (nativeFullscreenUsed && !overlay.hidden && !closing) dismiss();
  });
  document.addEventListener('keydown', event => {
    if (event.key === 'Escape' && !overlay.hidden) {
      event.preventDefault();
      dismiss();
      return;
    }
    // Keyboard-only users can reveal the actions too.
    if (event.key === 'Tab' && !overlay.hidden && !closing) showActions();
    const target = event.target;
    const editing = target instanceof Element &&
      !!target.closest('input,textarea,select,[contenteditable="true"]');
    if (editing || event.ctrlKey || event.metaKey || event.altKey || event.repeat || closing) return;
    if (event.key.toLowerCase() === 'f') {
      event.preventDefault();
      overlay.hidden ? enter() : dismiss();
    }
  });

  for (const el of [original.clock, original.subject, original.state, original.pill,
    original.primary, original.primaryLabel, original.finish]) {
    new MutationObserver(sync).observe(el, {
      subtree: true, childList: true, characterData: true,
      attributes: true, attributeFilter: ['class','disabled','aria-label']
    });
  }
  document.addEventListener('focus:statechange', sync);
  document.addEventListener('focus:timerchange', sync);
  sync();
})();
