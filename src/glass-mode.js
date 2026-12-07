/* focus. v0.2.13 — visible independent RGB light paths and randomized blooming.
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
    // Smaller, brighter, mobile-friendly pools of light make drifting observable.
    const size = clamp(Math.min(w, h) * random(.72, 1.32), 280, 910);
    const cx = random(-.05, 1.05) * w;
    const cy = random(-.05, 1.05) * h;
    // Make each light visibly travel instead of wandering a few pixels.
    let dx = cx, dy = cy;
    for (let attempts = 0; attempts < 8; attempts++) {
      const candidateX = random(-.08, 1.08) * w;
      const candidateY = random(-.08, 1.08) * h;
      if (Math.hypot(candidateX - cx, candidateY - cy) > Math.min(w, h) * .55) {
        dx = candidateX;
        dy = candidateY;
        break;
      }
    }
    if (dx === cx && dy === cy) {
      dx = cx > w / 2 ? .12 * w : .88 * w;
      dy = cy > h / 2 ? .15 * h : .85 * h;
    }
    const bendX = random(-.10, .10) * w;
    const bendY = random(-.12, .12) * h;
    const peak = random(.68, 1);
    const duration = random(6900, 11900);
    const startScale = random(.64, .87);
    const endScale = random(1.17, 1.46);
    const tx = (xx, yy, scale) =>
      'translate3d(' + Math.round(xx - size/2) + 'px,' +
      Math.round(yy - size/2) + 'px,0) scale(' + scale.toFixed(3) + ')';

    el.style.width = Math.round(size) + 'px';
    el.style.height = Math.round(size) + 'px';

    if (typeof el.animate !== 'function') {
      // Show a static glow on browsers without the Web Animations API.
      el.style.opacity = '.34';
      el.style.transform = tx(cx,cy,1);
      task.timer = window.setTimeout(() => animateOne(el, scene), duration);
      return;
    }

    task.animation = el.animate([
      { offset: 0,   opacity: 0,         transform: tx(cx,cy,startScale) },
      { offset: .12, opacity: peak*.64,  transform: tx(cx+(dx-cx)*.1,cy+(dy-cy)*.1,startScale+.13) },
      { offset: .35, opacity: peak,      transform: tx(cx+(dx-cx)*.32+bendX,cy+(dy-cy)*.32+bendY,1.02) },
      { offset: .60, opacity: peak*.84,  transform: tx(cx+(dx-cx)*.62+bendX*.6,cy+(dy-cy)*.62+bendY*.6,1.18) },
      { offset: .82, opacity: peak*.44,  transform: tx(cx+(dx-cx)*.85,cy+(dy-cy)*.85,endScale*.96) },
      { offset: 1,   opacity: 0,         transform: tx(dx,dy,endScale) }
    ], { duration, easing: 'ease-in-out', fill: 'none' });

    task.animation.onfinish = () => {
      task.animation = null;
      if (!enabled || activeScene !== scene || document.hidden) return;
      // Each light decides its own next appearance, not tied to the others.
      task.timer = window.setTimeout(() => animateOne(el, scene), random(200, 1700));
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
    // Shuffle colors for every scene entry so the first glow isn't a fixed color.
    const arrivalOrder = elements.map(el => ({ el, order: Math.random() }))
      .sort((a, b) => a.order - b.order);
    arrivalOrder.forEach(({ el }, index) => {
      const task = { timer: null, animation: null };
      glowTasks.set(el, task);
      // Gradually stagger the first appearances; every subsequent cycle is independent.
      task.timer = window.setTimeout(() => animateOne(el, scene), index * 450 + random(0, 900));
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
