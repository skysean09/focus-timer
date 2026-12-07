/* focus. v0.2.12 — independently randomized, drifting RGB glass lights.
   Only operates in RGB glass mode. Preference is separate from study records. */
(() => {
  'use strict';

  const KEY = 'focus.visual.rgbGlass.v1';
  const root = document.documentElement;
  const toggle = document.getElementById('rgbGlassToggle');
  if (!toggle) return;

  const mainGlows = [...document.querySelectorAll('body > .rgb-ambient > .rgb-glow')];
  const focusGlows = [...document.querySelectorAll('#focusOverlay > .rgb-ambient > .rgb-glow')];
  const reducedMotion = typeof window.matchMedia === 'function'
    ? window.matchMedia('(prefers-reduced-motion: reduce)')
    : null;
  const glowTasks = new Map();
  const random = (min, max) => min + Math.random() * (max - min);
  const clamp = (v, low, high) => Math.min(high, Math.max(low, v));
  let enabled = root.classList.contains('rgb-glass-mode');
  let activeScene = null;
  let pointerFrame = 0;
  let x = 0, y = 0;

  function stopAnimations() {
    for (const [el, task] of glowTasks) {
      if (task.timer !== null) window.clearTimeout(task.timer);
      if (task.animation) task.animation.cancel();
      el.style.removeProperty('width');
      el.style.removeProperty('height');
      el.style.removeProperty('opacity');
      el.style.removeProperty('transform');
    }
    glowTasks.clear();
    activeScene = null;
  }

  function animateOne(el, scene) {
    if (scene !== activeScene || !enabled || document.hidden ||
        (reducedMotion && reducedMotion.matches)) return;

    const task = glowTasks.get(el);
    if (!task) return;
    task.timer = null;

    const w = window.innerWidth || 900;
    const h = window.innerHeight || 650;
    const size = clamp(Math.min(w, h) * random(.87, 1.66), 320, 1160);
    const cx = random(-.08, 1.08) * w;
    const cy = random(-.08, 1.08) * h;
    const dx = clamp(cx + random(-.43, .43) * w, -.15*w, 1.15*w);
    const dy = clamp(cy + random(-.43, .43) * h, -.15*h, 1.15*h);
    const peak = random(.35, .79);
    const duration = random(7600, 14500);
    const startScale = random(.66, .89);
    const endScale = random(1.12, 1.52);
    const tx = (xx, yy, scale) =>
      'translate3d(' + Math.round(xx - size/2) + 'px,' +
      Math.round(yy - size/2) + 'px,0) scale(' + scale.toFixed(3) + ')';

    el.style.width = Math.round(size) + 'px';
    el.style.height = Math.round(size) + 'px';

    if (typeof el.animate !== 'function') {
      el.style.opacity = '.23';
      el.style.transform = tx(cx,cy,1);
      task.timer = window.setTimeout(() => animateOne(el, scene), duration);
      return;
    }

    task.animation = el.animate([
      { offset: 0,    opacity: 0,           transform: tx(cx,cy,startScale) },
      { offset: .20,  opacity: peak*.65,    transform: tx(cx+(dx-cx)*.15,cy+(dy-cy)*.15,(startScale+1)*.5) },
      { offset: .47,  opacity: peak,        transform: tx(cx+(dx-cx)*.46,cy+(dy-cy)*.46,1.05) },
      { offset: .74,  opacity: peak*.54,    transform: tx(cx+(dx-cx)*.78,cy+(dy-cy)*.78,endScale*.92) },
      { offset: 1,    opacity: 0,           transform: tx(dx,dy,endScale) }
    ], { duration, easing: 'ease-in-out', fill: 'none' });

    task.animation.onfinish = () => {
      task.animation = null;
      if (!enabled || activeScene !== scene || document.hidden) return;
      // Each light decides its own next appearance, not tied to the others.
      task.timer = window.setTimeout(() => animateOne(el, scene), random(500, 4300));
    };
  }

  function syncScene() {
    const allowed = enabled && !document.hidden && !(reducedMotion && reducedMotion.matches);
    const scene = allowed ? (root.classList.contains('focus-mode-active') ? 'focus' : 'main') : null;
    if (scene === activeScene) return;
    stopAnimations();
    if (!scene) return;
    const elements = scene === 'focus' ? focusGlows : mainGlows;
    activeScene = scene;
    elements.forEach(el => {
      const task = { timer: null, animation: null };
      glowTasks.set(el, task);
      // Independent randomized arrivals; occasionally several blooms overlap.
      task.timer = window.setTimeout(() => animateOne(el, scene), random(0, 3800));
    });
  }

  function applyMode(on, save = false) {
    enabled = Boolean(on);
    root.classList.toggle('rgb-glass-mode', enabled);
    toggle.checked = enabled;
    if (!enabled && pointerFrame) {
      window.cancelAnimationFrame(pointerFrame);
      pointerFrame = 0;
    }
    if (!enabled) {
      root.style.removeProperty('--glass-light-x');
      root.style.removeProperty('--glass-light-y');
    }
    syncScene();
    if (save) {
      try {
        window.localStorage.setItem(KEY, enabled ? 'on' : 'off');
      } catch (_) { /* Storage permissions never prevent using the visual mode. */ }
    }
  }

  function updatePointerLight(event) {
    if (!enabled || (reducedMotion && reducedMotion.matches)) return;
    x = event.clientX;
    y = event.clientY;
    if (pointerFrame) return;
    pointerFrame = window.requestAnimationFrame(() => {
      pointerFrame = 0;
      if (!enabled) return;
      root.style.setProperty('--glass-light-x', Math.round(x) + 'px');
      root.style.setProperty('--glass-light-y', Math.round(y) + 'px');
    });
  }

  toggle.addEventListener('change', () => applyMode(toggle.checked, true));
  document.addEventListener('pointermove', updatePointerLight, { passive: true });
  document.addEventListener('pointerdown', updatePointerLight, { passive: true });
  document.addEventListener('visibilitychange', syncScene);
  new MutationObserver(syncScene).observe(root, { attributes: true, attributeFilter: ['class'] });
  if (reducedMotion) {
    if (typeof reducedMotion.addEventListener === 'function') {
      reducedMotion.addEventListener('change', syncScene);
    } else if (typeof reducedMotion.addListener === 'function') {
      reducedMotion.addListener(syncScene);
    }
  }
  window.addEventListener('storage', event => {
    if (event.key === KEY) applyMode(event.newValue === 'on');
  });

  applyMode(enabled);
})();
