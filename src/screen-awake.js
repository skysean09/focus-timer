/* focus. v0.2.17 — Screen Wake Lock for active study sessions/fullscreen clock.
   Screen Wake Lock is best-effort and may be unavailable or revoked by the OS. */
(() => {
  'use strict';

  const statusPill = document.getElementById('statusPill');
  const fullscreen = document.getElementById('focusOverlay');
  if (!statusPill || !fullscreen) return;

  let sentinel = null;
  let requesting = false;
  let generation = 0;
  let retryTimer = null;

  function isNeeded() {
    return !document.hidden &&
      (statusPill.classList.contains('running') ||
       document.documentElement.classList.contains('focus-mode-active') ||
       document.documentElement.classList.contains('routine-mode-running'));
  }

  function releaseLock() {
    generation++;
    window.clearTimeout(retryTimer);
    retryTimer = null;
    const previous = sentinel;
    sentinel = null;
    if (previous) {
      try { Promise.resolve(previous.release()).catch(() => {}); } catch (_) {}
    }
  }

  function scheduleReacquire() {
    if (retryTimer !== null || !isNeeded()) return;
    retryTimer = window.setTimeout(() => {
      retryTimer = null;
      synchronize();
    }, 2000);
  }

  async function synchronize() {
    if (!isNeeded()) {
      if (sentinel || requesting || retryTimer !== null) releaseLock();
      return;
    }
    if (sentinel || requesting || !navigator.wakeLock ||
        typeof navigator.wakeLock.request !== 'function') return;

    requesting = true;
    const token = ++generation;
    try {
      const acquired = await navigator.wakeLock.request('screen');
      if (token !== generation || !isNeeded()) {
        try { await acquired.release(); } catch (_) {}
        return;
      }

      sentinel = acquired;
      acquired.addEventListener('release', () => {
        if (sentinel !== acquired) return;
        sentinel = null;
        // The browser may revoke a wake lock on a still-visible page.
        scheduleReacquire();
      });
    } catch (_) {
      // Browser/OS may deny the request. Retry on a new user gesture or visibility event.
    } finally {
      requesting = false;
      // If the desired mode changed while awaiting the old request, reconcile now.
      if (token !== generation && isNeeded()) synchronize();
    }
  }

  document.addEventListener('focus:statechange', synchronize);
  document.addEventListener('visibilitychange', synchronize);
  document.addEventListener('pointerdown', synchronize, { passive: true });
  window.addEventListener('focus', synchronize);
  window.addEventListener('pageshow', synchronize);
  window.addEventListener('pagehide', releaseLock);

  // Opening the clock adds focus-mode-active; dismissing removes it.
  new MutationObserver(synchronize).observe(document.documentElement, {
    attributes: true,
    attributeFilter: ['class']
  });
  // Pausing or resuming toggles the existing status pill class.
  new MutationObserver(synchronize).observe(statusPill, {
    attributes: true,
    attributeFilter: ['class']
  });

  synchronize();
})();
