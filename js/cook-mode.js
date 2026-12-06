// Cook mode: one step at a time, timers that keep running, a screen wake lock and an ingredients drawer.
import { esc, hue, formatClock, ingredientListHTML, tickCountHTML } from './shared.js';

let cook = null;        // { recipe, step, root, onExit }
let bySlug = new Map();

/* ======================= Timers ======================= */
// Each timer: { key, slug, step, total, remaining, endAt (ms|null), done }
// endAt is an absolute timestamp so timers stay accurate when the phone sleeps or the tab is backgrounded.

const timers = new Map();
let tickHandle = null;
const STORE = 'cook-timers';

const timerKey = (slug, step) => `${slug}#${step}`;
const remainingOf = (t) => (t.endAt ? Math.max(0, Math.ceil((t.endAt - Date.now()) / 1000)) : t.remaining);

function persistTimers() {
  try { localStorage.setItem(STORE, JSON.stringify([...timers.values()])); } catch { /* ignore */ }
}

export function initTimers(recipesBySlug) {
  bySlug = recipesBySlug;
  try {
    for (const t of JSON.parse(localStorage.getItem(STORE) || '[]')) {
      if (bySlug.has(t.slug)) timers.set(t.key, t);
    }
  } catch { /* ignore */ }
  // Anything that finished while the page was closed is shown as done, without a surprise beep.
  for (const t of timers.values()) {
    if (t.endAt && Date.now() >= t.endAt) { t.endAt = null; t.remaining = 0; t.done = true; }
  }
  ensureTicking();
  renderTray();
}

function ensureTicking() {
  const anyRunning = [...timers.values()].some((t) => t.endAt);
  if (anyRunning && !tickHandle) tickHandle = setInterval(tick, 250);
  if (!anyRunning && tickHandle) { clearInterval(tickHandle); tickHandle = null; }
}

function tick() {
  let changed = false;
  for (const t of timers.values()) {
    if (t.endAt && Date.now() >= t.endAt) {
      t.endAt = null; t.remaining = 0; t.done = true; changed = true;
      alarm();
    }
  }
  document.querySelectorAll('[data-timer-display]').forEach((el) => {
    const t = timers.get(el.dataset.timerDisplay);
    if (t && !t.done) el.textContent = formatClock(remainingOf(t));
  });
  if (changed) { persistTimers(); refreshTimerUI(); ensureTicking(); }
}

function toggleTimer(slug, step) {
  const recipe = bySlug.get(slug);
  const total = recipe?.steps?.[step]?.timer_seconds;
  if (!total) return;
  unlockAudio(); // must happen inside a user gesture for iOS
  const key = timerKey(slug, step);
  let t = timers.get(key);
  if (!t || t.done) {
    t = { key, slug, step, total, remaining: total, endAt: null, done: false };
    timers.set(key, t);
  }
  if (t.endAt) { t.remaining = remainingOf(t); t.endAt = null; }      // pause
  else { t.endAt = Date.now() + t.remaining * 1000; }                 // start / resume
  persistTimers(); ensureTicking(); refreshTimerUI();
}

function resetTimer(key) {
  timers.delete(key);
  persistTimers(); ensureTicking(); refreshTimerUI();
}

/* ---------- Alarm: Web Audio beep + vibration ---------- */

let audioCtx = null;
function unlockAudio() {
  try {
    if (!audioCtx) {
      const AC = window.AudioContext || window.webkitAudioContext;
      if (!AC) return null;
      audioCtx = new AC();
    }
    if (audioCtx.state === 'suspended') audioCtx.resume().catch(() => {});
  } catch { audioCtx = null; }
  return audioCtx;
}

function alarm() {
  const ctx = unlockAudio();
  if (ctx) {
    const t0 = ctx.currentTime + 0.05;
    for (let k = 0; k < 3; k++) {
      const start = t0 + k * 0.45;
      const osc = ctx.createOscillator();
      const gain = ctx.createGain();
      osc.type = 'sine';
      osc.frequency.value = k === 2 ? 1175 : 880;
      gain.gain.setValueAtTime(0.0001, start);
      gain.gain.exponentialRampToValueAtTime(0.5, start + 0.02);
      gain.gain.exponentialRampToValueAtTime(0.0001, start + 0.35);
      osc.connect(gain).connect(ctx.destination);
      osc.start(start);
      osc.stop(start + 0.4);
    }
  }
  try { navigator.vibrate?.([300, 150, 300, 150, 500]); } catch { /* unsupported */ }
}

/* ---------- Timer UI ---------- */

function timerBlockHTML(slug, step, total) {
  const key = timerKey(slug, step);
  const t = timers.get(key);
  const running = !!t?.endAt;
  const done = !!t?.done;
  const remaining = t ? remainingOf(t) : total;
  const label = done ? '↻ Restart' : running ? '❚❚ Pause' : t ? '▶ Resume' : '▶ Start timer';
  return `
    <div class="timer${running ? ' is-running' : ''}${done ? ' is-done' : ''}" data-timer-block="${esc(key)}">
      <div class="timer-display" data-timer-display="${esc(key)}" aria-live="off">${done ? 'Done!' : formatClock(remaining)}</div>
      <div class="timer-btns">
        <button type="button" class="btn btn-primary" data-timer-toggle="${esc(slug)}" data-step="${step}">${label}</button>
        ${t ? `<button type="button" class="btn btn-ghost" data-timer-reset="${esc(key)}">${done ? 'Dismiss' : 'Reset'}</button>` : ''}
      </div>
    </div>`;
}

function renderTray() {
  const tray = document.getElementById('timer-tray');
  if (!tray) return;
  const list = [...timers.values()].sort((a, b) => remainingOf(a) - remainingOf(b));
  // Inside cook mode, the timer for the step on screen is already shown big, so leave it out.
  const visible = list.filter((t) => !(cook && cook.recipe.slug === t.slug && cook.step === t.step && !t.done));
  tray.classList.toggle('in-cook', !!cook);
  tray.hidden = visible.length === 0;
  tray.innerHTML = visible.map((t) => {
    const r = bySlug.get(t.slug);
    const where = cook && cook.recipe.slug === t.slug ? `Step ${t.step + 1}` : `${r?.emoji ?? ''} Step ${t.step + 1}`;
    return `
      <div class="chip${t.done ? ' is-done' : ''}${t.endAt ? ' is-running' : ' is-paused'}">
        <button type="button" class="chip-main" data-goto="${esc(t.slug)}" data-step="${t.step}" aria-label="Go to ${esc(r?.title ?? '')} step ${t.step + 1}">
          <span aria-hidden="true">${t.done ? '⏰' : '⏱'}</span> ${esc(where)} ·
          <strong data-timer-display="${esc(t.key)}">${t.done ? 'Done!' : formatClock(remainingOf(t))}</strong>
        </button>
        ${t.done ? `<button type="button" class="chip-x" data-timer-reset="${esc(t.key)}" aria-label="Dismiss timer">✕</button>` : ''}
      </div>`;
  }).join('');
}

function refreshTimerUI() {
  if (cook) {
    const block = cook.root.querySelector('[data-timer-slot]');
    const s = cook.recipe.steps[cook.step];
    if (block) block.innerHTML = s?.timer_seconds ? timerBlockHTML(cook.recipe.slug, cook.step, s.timer_seconds) : '';
  }
  renderTray();
}

// Timer buttons live in cook mode and in the global tray, so use one delegated listener.
document.addEventListener('click', (e) => {
  const toggle = e.target.closest('[data-timer-toggle]');
  if (toggle) { toggleTimer(toggle.dataset.timerToggle, Number(toggle.dataset.step)); return; }
  const reset = e.target.closest('[data-timer-reset]');
  if (reset) { resetTimer(reset.dataset.timerReset); return; }
  const go = e.target.closest('[data-goto]');
  if (go) {
    const slug = go.dataset.goto, step = Number(go.dataset.step);
    if (cook && cook.recipe.slug === slug) { showStep(step); return; }
    saveStep(slug, step);
    location.hash = `#/cook/${encodeURIComponent(slug)}`;
  }
});

/* ======================= Wake lock ======================= */

let wakeLock = null;
async function requestWakeLock() {
  if (!cook || !('wakeLock' in navigator) || document.visibilityState !== 'visible' || wakeLock) return;
  try {
    wakeLock = await navigator.wakeLock.request('screen');
    wakeLock.addEventListener('release', () => { wakeLock = null; });
    if (!cook) releaseWakeLock(); // left cook mode while the request was pending
  } catch { wakeLock = null; /* unsupported, denied or low battery: fail silently */ }
}
function releaseWakeLock() {
  const lock = wakeLock;
  wakeLock = null;
  lock?.release().catch(() => {});
}
document.addEventListener('visibilitychange', () => {
  if (document.visibilityState === 'visible') {
    if (cook) requestWakeLock();
    tick(); // catch up on timers that finished while hidden
  }
});

/* ======================= Cook mode ======================= */

const stepStore = (slug) => `cook-step:${slug}`;
function saveStep(slug, step) { try { sessionStorage.setItem(stepStore(slug), String(step)); } catch { /* ignore */ } }
function loadStep(slug) {
  try { return Number(sessionStorage.getItem(stepStore(slug))) || 0; } catch { return 0; }
}

export function enterCook(root, recipe, { onExit }) {
  const steps = recipe.steps ?? [];
  const start = Math.min(Math.max(loadStep(recipe.slug), 0), Math.max(steps.length - 1, 0));
  cook = { recipe, step: start, root, onExit };
  document.body.classList.add('cooking');

  root.innerHTML = `
    <div class="cook accented" style="--hue:${hue(recipe)}">
      <header class="cook-top">
        <button type="button" class="icon-btn" data-cook-exit aria-label="Exit cook mode">✕</button>
        <h1 class="cook-title"><span aria-hidden="true">${esc(recipe.emoji)}</span> ${esc(recipe.title)}</h1>
        <button type="button" class="icon-btn icon-btn-wide" data-drawer-open aria-expanded="false" aria-controls="ing-drawer">🧾 <span class="hide-xs">Ingredients</span></button>
      </header>
      <div class="progress" role="progressbar" aria-valuemin="1" aria-valuemax="${steps.length}">
        <div class="progress-bar"></div>
      </div>
      <p class="step-count" aria-live="polite"></p>
      <section class="step-stage">
        <p class="step-text"></p>
        <div data-timer-slot></div>
      </section>
      <nav class="cook-nav" aria-label="Steps">
        <button type="button" class="btn btn-ghost btn-xl" data-prev>‹ Previous</button>
        <button type="button" class="btn btn-primary btn-xl" data-next>Next ›</button>
      </nav>
      <div class="drawer-scrim" data-drawer-close hidden></div>
      <aside class="drawer" id="ing-drawer" aria-label="Ingredients" hidden>
        <div class="drawer-head">
          <h2>Ingredients</h2>
          ${tickCountHTML(recipe)}
          <button type="button" class="icon-btn" data-drawer-close aria-label="Close ingredients">✕</button>
        </div>
        <div class="drawer-body">${ingredientListHTML(recipe)}</div>
      </aside>
    </div>`;

  const el = root.querySelector('.cook');
  el.querySelector('[data-cook-exit]').addEventListener('click', exitCook);
  el.querySelector('[data-prev]').addEventListener('click', () => showStep(cook.step - 1));
  el.querySelector('[data-next]').addEventListener('click', () => {
    if (cook.step >= steps.length - 1) exitCook(); else showStep(cook.step + 1);
  });
  el.querySelector('[data-drawer-open]').addEventListener('click', () => setDrawer(true));
  el.querySelectorAll('[data-drawer-close]').forEach((b) => b.addEventListener('click', () => setDrawer(false)));

  // Swipe left/right to change step (ignored inside the drawer).
  let sx = 0, sy = 0, tracking = false;
  el.addEventListener('touchstart', (e) => {
    if (e.touches.length !== 1 || e.target.closest('.drawer')) { tracking = false; return; }
    tracking = true; sx = e.touches[0].clientX; sy = e.touches[0].clientY;
  }, { passive: true });
  el.addEventListener('touchend', (e) => {
    if (!tracking) return;
    tracking = false;
    const dx = e.changedTouches[0].clientX - sx, dy = e.changedTouches[0].clientY - sy;
    if (Math.abs(dx) > 60 && Math.abs(dx) > Math.abs(dy) * 1.5) showStep(cook.step + (dx < 0 ? 1 : -1));
  }, { passive: true });

  showStep(start);
  requestWakeLock();
  document.title = `Cooking: ${recipe.title}`;
}

function showStep(i) {
  if (!cook) return;
  const steps = cook.recipe.steps ?? [];
  if (!steps.length) {
    cook.root.querySelector('.step-text').textContent = 'This recipe has no steps yet.';
    return;
  }
  const step = Math.min(Math.max(i, 0), steps.length - 1);
  cook.step = step;
  saveStep(cook.recipe.slug, step);
  const r = cook.root;
  const textEl = r.querySelector('.step-text');
  textEl.textContent = steps[step].text;
  textEl.classList.remove('fade-in'); void textEl.offsetWidth; textEl.classList.add('fade-in');
  r.querySelector('.step-count').textContent = `Step ${step + 1} of ${steps.length}`;
  r.querySelector('.progress-bar').style.width = `${((step + 1) / steps.length) * 100}%`;
  r.querySelector('.progress').setAttribute('aria-valuenow', String(step + 1));
  r.querySelector('[data-prev]').disabled = step === 0;
  r.querySelector('[data-next]').textContent = step === steps.length - 1 ? 'Done ✓' : 'Next ›';
  refreshTimerUI();
}

function setDrawer(open) {
  if (!cook) return;
  const drawer = cook.root.querySelector('.drawer');
  drawer.hidden = !open;
  cook.root.querySelector('.drawer-scrim').hidden = !open;
  cook.root.querySelector('[data-drawer-open]').setAttribute('aria-expanded', String(open));
  if (open) drawer.querySelector('[data-drawer-close]').focus();
  else cook.root.querySelector('[data-drawer-open]').focus();
}

function exitCook() {
  const onExit = cook?.onExit;
  onExit?.();
}

/** Called by the router whenever it leaves the cook route. */
export function leaveCook() {
  if (!cook) return;
  cook = null;
  document.body.classList.remove('cooking');
  releaseWakeLock();
  renderTray();
}

document.addEventListener('keydown', (e) => {
  if (!cook || e.altKey || e.ctrlKey || e.metaKey) return;
  if (e.target.closest?.('input, textarea, select')) return;
  const drawerOpen = !cook.root.querySelector('.drawer').hidden;
  if (e.key === 'Escape') { e.preventDefault(); drawerOpen ? setDrawer(false) : exitCook(); }
  else if (drawerOpen) return;
  else if (e.key === 'ArrowRight') { e.preventDefault(); showStep(cook.step + 1); }
  else if (e.key === 'ArrowLeft') { e.preventDefault(); showStep(cook.step - 1); }
});
