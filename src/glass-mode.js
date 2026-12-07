/* focus. v0.2.9 — optional RGB frosted-glass visual mode.
   Preference is stored independently from the study data schema. */
(() => {
  'use strict';

  const KEY = 'focus.visual.rgbGlass.v1';
  const root = document.documentElement;
  const toggle = document.getElementById('rgbGlassToggle');
  if (!toggle) return;

  let enabled = root.classList.contains('rgb-glass-mode');
  let animationFrame = 0;
  let x = 0;
  let y = 0;
  const reducedMotion = typeof window.matchMedia === 'function'
    ? window.matchMedia('(prefers-reduced-motion: reduce)')
    : null;

  function applyMode(on, save = false) {
    enabled = Boolean(on);
    root.classList.toggle('rgb-glass-mode', enabled);
    toggle.checked = enabled;
    if (!enabled) {
      if (animationFrame) {
        window.cancelAnimationFrame(animationFrame);
        animationFrame = 0;
      }
      root.style.removeProperty('--glass-light-x');
      root.style.removeProperty('--glass-light-y');
    }
    if (save) {
      try {
        window.localStorage.setItem(KEY, enabled ? 'on' : 'off');
      } catch (_) {
        // Storage restrictions should not disable the visual toggle for this tab.
      }
    }
  }

  function updateLight(event) {
    if (!enabled || (reducedMotion && reducedMotion.matches)) return;
    // The nearest light halo follows the pointer without handling every pixel synchronously.
    x = event.clientX;
    y = event.clientY;
    if (animationFrame) return;
    animationFrame = window.requestAnimationFrame(() => {
      animationFrame = 0;
      if (!enabled) return;
      root.style.setProperty('--glass-light-x', Math.round(x) + 'px');
      root.style.setProperty('--glass-light-y', Math.round(y) + 'px');
    });
  }

  toggle.addEventListener('change', () => applyMode(toggle.checked, true));
  document.addEventListener('pointermove', updateLight, { passive: true });
  document.addEventListener('pointerdown', updateLight, { passive: true });

  // Keep visual preferences aligned across tabs without writing timer/record storage.
  window.addEventListener('storage', event => {
    if (event.key === KEY) applyMode(event.newValue === 'on');
  });

  applyMode(enabled);
})();
