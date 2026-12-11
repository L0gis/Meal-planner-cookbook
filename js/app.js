// Router + page rendering. Data comes from data/recipes.json and data/weeks/<sunday>.json.
import {
  esc, hue, formatMinutes, formatDuration, setWeekKey,
  ingredientListHTML, tickCountHTML, clearTicks,
} from './shared.js';
import { enterCook, leaveCook, initTimers } from './cook-mode.js';

const app = document.getElementById('app');
// plan = the week containing today (null if not planned yet); weeks caches every week file fetched.
const state = { recipes: [], bySlug: new Map(), plan: null, today: null, weeks: new Map() };
let currentRoute = null;
let previousRoute = null;
let lastListRoute = 'home'; // where a recipe page's back link should go
let renderToken = 0;          // ignores slow week loads after the user has moved on

/* ---------------- Data ---------------- */

async function loadJSON(path) {
  const res = await fetch(path, { cache: 'no-cache' });
  if (!res.ok) throw new Error(`${path}: HTTP ${res.status}`);
  try { return await res.json(); }
  catch (err) { throw new Error(`${path} is not valid JSON (${err.message}). Check for a missing comma or quote.`); }
}

/** Load data/weeks/<sunday>.json. Resolves to null when that week hasn't been planned yet. */
function loadWeek(sunday) {
  if (!state.weeks.has(sunday)) {
    const path = `data/weeks/${sunday}.json`;
    const p = fetch(path, { cache: 'no-cache' }).then(async (res) => {
      if (res.status === 404) return null;
      if (!res.ok) throw new Error(`${path}: HTTP ${res.status}`);
      let plan;
      try { plan = await res.json(); }
      catch (err) { throw new Error(`${path} is not valid JSON (${err.message}). Check for a missing comma or quote.`); }
      plan.days = [...(plan.days ?? [])].sort((a, b) => a.date.localeCompare(b.date));
      return plan;
    }).catch((err) => { state.weeks.delete(sunday); throw err; });
    state.weeks.set(sunday, p);
  }
  return state.weeks.get(sunday);
}

/** Point "today" and "this week" at the current date. Re-run when the date rolls over. */
async function syncToday() {
  state.today = todayISO();
  const sunday = sundayOf(state.today);
  state.plan = await loadWeek(sunday);
  setWeekKey(sunday); // ingredient ticks reset each week
}

async function loadData() {
  const recipes = await loadJSON('data/recipes.json');
  state.recipes = Array.isArray(recipes) ? recipes : [];
  state.bySlug = new Map(state.recipes.map((r) => [r.slug, r]));
  await syncToday();
}

/* ---------------- Dates ---------------- */

const isoOf = (d) => `${d.getFullYear()}-${String(d.getMonth() + 1).padStart(2, '0')}-${String(d.getDate()).padStart(2, '0')}`;
const todayISO = () => isoOf(new Date());

function parseISO(iso) {
  const [y, m, d] = iso.split('-').map(Number);
  return new Date(y, m - 1, d); // local midnight, avoids UTC off-by-one
}

function addDays(iso, n) {
  const d = parseISO(iso);
  d.setDate(d.getDate() + n);
  return isoOf(d);
}

/** Weeks run Sunday to Saturday; a week is identified by its Sunday. */
const sundayOf = (iso) => addDays(iso, -parseISO(iso).getDay());

const fmt = (iso, opts) => parseISO(iso).toLocaleDateString('en-GB', opts);

/* ---------------- Components ---------------- */

function mealCardHTML(day, { big = false } = {}) {
  const recipe = day.dinner ? state.bySlug.get(day.dinner) : null;
  if (recipe) {
    return `
      <a class="meal accented${big ? ' meal-big' : ''}" href="#/recipe/${esc(recipe.slug)}" style="--hue:${hue(recipe)}">
        <span class="meal-emoji" aria-hidden="true">${esc(recipe.emoji)}</span>
        <span class="meal-body">
          <span class="meal-kind">Dinner</span>
          <span class="meal-title">${esc(recipe.title)}</span>
          <span class="meal-meta">${formatMinutes(recipe.time_minutes)} · serves ${esc(recipe.servings)}</span>
        </span>
        <span class="meal-go" aria-hidden="true">›</span>
      </a>`;
  }
  if (day.dinner) {
    return `<div class="meal meal-none meal-missing${big ? ' meal-big' : ''}">
      <span class="meal-body"><span class="meal-kind">Dinner</span>
      <span class="meal-title">${esc(day.dinner)}</span>
      <span class="meal-meta">⚠️ No recipe with this slug in recipes.json yet</span></span></div>`;
  }
  return `<div class="meal meal-none${big ? ' meal-big' : ''}">
    <span class="meal-body"><span class="meal-kind">Dinner</span>
    <span class="meal-title">${esc(day.dinner_label || 'Nothing planned')}</span></span></div>`;
}

function dayExtrasHTML(day) {
  let html = '';
  if (day.lunch) html += `<p class="day-line lunch"><span aria-hidden="true">🥡</span> <span><strong>Hayley's lunch:</strong> ${esc(day.lunch)}</span></p>`;
  if (day.lewis_lunch) html += `<p class="day-line lunch"><span aria-hidden="true">🥪</span> <span><strong>Lewis's lunch:</strong> ${esc(day.lewis_lunch)}</span></p>`;
  if (day.note) html += `<p class="day-line note"><span aria-hidden="true">📝</span> <span>${esc(day.note)}</span></p>`;
  return html;
}

/* ---------------- Pages ---------------- */

async function renderWeek(sunday) {
  const token = ++renderToken;
  const [plan, prevPlan, nextPlan] = await Promise.all(
    [sunday, addDays(sunday, -7), addDays(sunday, 7)].map((w) => loadWeek(w).catch(() => null)),
  );
  if (token !== renderToken) return; // the user has already navigated elsewhere

  const today = state.today;
  const thisSunday = sundayOf(today);
  const relative = sunday === thisSunday ? 'This week'
    : sunday === addDays(thisSunday, 7) ? 'Next week'
    : sunday === addDays(thisSunday, -7) ? 'Last week' : '';
  const weekLabel = `Week of ${fmt(sunday, { day: 'numeric', month: 'long', year: 'numeric' })}`;

  const weekNav = `
    <nav class="week-nav" aria-label="Other weeks">
      ${prevPlan ? `<a class="btn btn-ghost btn-small" href="#/week/${addDays(sunday, -7)}">‹ ${sunday === addDays(thisSunday, 7) ? 'This week' : 'Previous week'}</a>` : '<span></span>'}
      ${relative ? '' : '<a class="btn btn-ghost btn-small" href="#/">Today</a>'}
      ${nextPlan ? `<a class="btn btn-ghost btn-small" href="#/week/${addDays(sunday, 7)}">${sunday === addDays(thisSunday, -7) ? 'This week' : 'Next week'} ›</a>` : '<span></span>'}
    </nav>`;

  if (!plan) {
    app.innerHTML = `
      <div class="page">
        ${relative ? `<p class="eyebrow">${relative}</p>` : ''}
        <h1 class="page-title">${weekLabel}</h1>
        ${weekNav}
        <section class="today-hero muted-hero"><p>No meal plan for this week yet. Browse <a href="#/recipes">all recipes</a> for ideas.</p></section>
      </div>`;
    document.title = `${relative || weekLabel} · Lewis & Hayley's Kitchen`;
    return;
  }

  const days = plan.days;
  const todayDay = days.find((d) => d.date === today);
  let hero = '';
  if (todayDay) {
    hero = `
      <section class="today-hero" aria-labelledby="today-h">
        <h2 id="today-h" class="eyebrow">Today · ${fmt(today, { weekday: 'long', day: 'numeric', month: 'long' })}</h2>
        ${mealCardHTML(todayDay, { big: true })}
        ${dayExtrasHTML(todayDay)}
        ${todayDay.dinner && state.bySlug.has(todayDay.dinner)
          ? `<a class="btn btn-primary btn-block" href="#/cook/${esc(todayDay.dinner)}">▶ Start cooking</a>` : ''}
      </section>`;
  } else if (sunday === thisSunday) {
    hero = `<section class="today-hero muted-hero"><p>Nothing planned for today.</p></section>`;
  }

  const prep = (plan.prep_notes ?? []).length ? `
    <section class="prep" aria-labelledby="prep-h">
      <h2 id="prep-h" class="prep-title">🧑‍🍳 Prep notes</h2>
      <ul>${plan.prep_notes.map((n) => `<li>${esc(n)}</li>`).join('')}</ul>
    </section>` : '';

  const dayCards = days.map((day) => {
    const isToday = day.date === today;
    const past = day.date < today;
    return `
      <article class="day${isToday ? ' is-today' : ''}${past ? ' is-past' : ''}" ${isToday ? 'aria-current="date"' : ''}>
        <header class="day-head">
          <span class="dow">${fmt(day.date, { weekday: 'short' })}</span>
          <span class="date">${fmt(day.date, { day: 'numeric', month: 'short' })}</span>
          ${isToday ? '<span class="badge">Today</span>' : ''}
        </header>
        ${mealCardHTML(day)}
        ${dayExtrasHTML(day)}
      </article>`;
  }).join('');

  app.innerHTML = `
    <div class="page">
      ${relative ? `<p class="eyebrow">${relative}</p>` : ''}
      <h1 class="page-title">${weekLabel}</h1>
      ${hero}
      ${prep}
      <section aria-label="Week plan"><div class="week">${dayCards}</div></section>
      ${weekNav}
    </div>`;
  document.title = `${relative || weekLabel} · Lewis & Hayley's Kitchen`;
}

function plannedDaysFor(slug) {
  return (state.plan?.days ?? []).filter((d) => d.dinner === slug).map((d) => fmt(d.date, { weekday: 'short' }));
}

function renderCatalogue() {
  const sorted = [...state.recipes].sort((a, b) => a.title.localeCompare(b.title));
  app.innerHTML = `
    <div class="page">
      <h1 class="page-title">All recipes <span class="count">${sorted.length}</span></h1>
      <p class="lede">Every recipe we've ever planned. Nothing gets deleted, so reuse anything here in a future week.</p>
      <label class="search">
        <span class="visually-hidden">Search recipes</span>
        <input type="search" id="recipe-search" placeholder="Search by name or ingredient…" autocomplete="off">
      </label>
      <div class="catalogue" id="catalogue">
        ${sorted.map((r) => {
          const days = plannedDaysFor(r.slug);
          const haystack = [r.title, r.description, ...(r.ingredients ?? []).map((i) => i.item)].join(' ').toLowerCase();
          return `
          <a class="meal accented" href="#/recipe/${esc(r.slug)}" style="--hue:${hue(r)}" data-search="${esc(haystack)}">
            <span class="meal-emoji" aria-hidden="true">${esc(r.emoji)}</span>
            <span class="meal-body">
              <span class="meal-title">${esc(r.title)}</span>
              <span class="meal-meta">${formatMinutes(r.time_minutes)} · serves ${esc(r.servings)}</span>
              ${days.length ? `<span class="pill">On this week: ${esc(days.join(', '))}</span>` : ''}
            </span>
            <span class="meal-go" aria-hidden="true">›</span>
          </a>`;
        }).join('')}
      </div>
      <p class="empty" id="no-results" hidden>No recipes match that search.</p>
    </div>`;
  const input = document.getElementById('recipe-search');
  input.addEventListener('input', () => {
    const q = input.value.trim().toLowerCase();
    let shown = 0;
    document.querySelectorAll('#catalogue > .meal').forEach((el) => {
      const match = !q || el.dataset.search.includes(q);
      el.hidden = !match;
      if (match) shown++;
    });
    document.getElementById('no-results').hidden = shown > 0;
  });
  document.title = "All recipes · Lewis & Hayley's Kitchen";
}

function renderRecipe(slug) {
  const r = state.bySlug.get(slug);
  if (!r) return renderNotFound(`No recipe called “${slug}”.`);
  const days = plannedDaysFor(slug);
  const backToCatalogue = lastListRoute === 'recipes';
  app.innerHTML = `
    <article class="page recipe accented" style="--hue:${hue(r)}">
      <a class="back" href="${backToCatalogue ? '#/recipes' : '#/'}">‹ ${backToCatalogue ? 'All recipes' : 'This week'}</a>
      <header class="recipe-head">
        <div class="recipe-emoji" aria-hidden="true">${esc(r.emoji)}</div>
        <h1>${esc(r.title)}</h1>
        <p class="lede">${esc(r.description)}</p>
        <ul class="facts">
          <li><span aria-hidden="true">⏱</span> ${formatMinutes(r.time_minutes)}</li>
          <li><span aria-hidden="true">🍽</span> Serves ${esc(r.servings)}</li>
          ${days.length ? `<li><span aria-hidden="true">📅</span> ${esc(days.join(', '))}</li>` : ''}
        </ul>
      </header>
      <a class="btn btn-primary btn-block btn-xl" href="#/cook/${esc(r.slug)}">▶ Start cooking</a>

      <div class="recipe-cols">
        <section class="card" aria-labelledby="ing-h">
          <div class="section-head">
            <h2 id="ing-h">Ingredients</h2>
            ${tickCountHTML(r)}
          </div>
          ${ingredientListHTML(r)}
          <button type="button" class="btn btn-ghost btn-small" data-clear-ticks>Untick all</button>
        </section>

        <section class="card" aria-labelledby="method-h">
          <h2 id="method-h">Method</h2>
          <ol class="steps">
            ${(r.steps ?? []).map((s) => `
              <li>
                <span>${esc(s.text)}</span>
                ${s.timer_seconds ? `<span class="pill timer-pill">⏱ ${formatDuration(s.timer_seconds)}</span>` : ''}
              </li>`).join('')}
          </ol>
        </section>
      </div>

      ${(r.notes ?? []).length ? `
        <section class="card notes" aria-labelledby="notes-h">
          <h2 id="notes-h">Notes</h2>
          <ul>${r.notes.map((n) => `<li>${esc(n)}</li>`).join('')}</ul>
        </section>` : ''}
    </article>`;
  app.querySelector('[data-clear-ticks]').addEventListener('click', () => clearTicks(r.slug));
  document.title = `${r.title} · Lewis & Hayley's Kitchen`;
}

function renderNotFound(msg = 'That page does not exist.') {
  app.innerHTML = `<div class="page"><h1 class="page-title">Not found</h1><p class="lede">${esc(msg)}</p><p><a class="btn btn-primary" href="#/">Back to this week</a></p></div>`;
  document.title = "Not found · Lewis & Hayley's Kitchen";
}

/* ---------------- Router ---------------- */

function parseRoute() {
  const path = decodeURIComponent(location.hash.replace(/^#/, '')).replace(/\/+$/, '') || '/';
  let m;
  if (path === '/' ) return { name: 'home' };
  if (path === '/recipes') return { name: 'recipes' };
  if ((m = path.match(/^\/week\/(\d{4}-\d{2}-\d{2})$/))) return { name: 'week', date: m[1] };
  if ((m = path.match(/^\/recipe\/([^/]+)$/))) return { name: 'recipe', slug: m[1] };
  if ((m = path.match(/^\/cook\/([^/]+)$/))) return { name: 'cook', slug: m[1] };
  return { name: 'notfound' };
}

function route() {
  const r = parseRoute();
  previousRoute = currentRoute;
  currentRoute = r;

  renderToken++;
  if (r.name === 'home' || r.name === 'recipes') lastListRoute = r.name;
  if (r.name !== 'cook') leaveCook();
  document.querySelectorAll('[data-nav]').forEach((a) => {
    const active = (a.dataset.nav === 'home' && r.name === 'home') || (a.dataset.nav === 'recipes' && r.name === 'recipes');
    if (active) a.setAttribute('aria-current', 'page');
    else a.removeAttribute('aria-current');
  });

  switch (r.name) {
    case 'home': renderWeek(sundayOf(state.today)).catch(showError); break;
    case 'week': renderWeek(sundayOf(r.date)).catch(showError); break;
    case 'recipes': renderCatalogue(); break;
    case 'recipe': renderRecipe(r.slug); break;
    case 'cook': {
      const recipe = state.bySlug.get(r.slug);
      if (!recipe) { renderNotFound(`No recipe called “${r.slug}”.`); break; }
      const cameFromRecipe = previousRoute?.name === 'recipe' && previousRoute.slug === r.slug;
      enterCook(app, recipe, {
        onExit: () => {
          if (cameFromRecipe) history.back();
          else location.replace(`#/recipe/${encodeURIComponent(r.slug)}`);
        },
      });
      break;
    }
    default: renderNotFound();
  }
  if (r.name !== 'cook') window.scrollTo(0, 0);
}

function showError(err) {
  app.innerHTML = `<div class="page"><div class="error-box"><h1>Couldn't load the meal plan</h1><p>${esc(err.message)}</p>
    <p class="small">If you opened index.html straight from your files, run a local server instead (see README).</p></div></div>`;
}

/** If the page was left open past midnight, move on to the new day (and the new week on Sunday). */
async function checkNewDay() {
  if (todayISO() === state.today) return;
  state.weeks.clear(); // pick up any plan published since the page was opened
  try { await syncToday(); } catch (err) { showError(err); return; }
  if (currentRoute?.name !== 'cook') route();
}

async function start() {
  try {
    await loadData();
  } catch (err) {
    showError(err);
    return;
  }
  initTimers(state.bySlug);
  window.addEventListener('hashchange', route);
  document.addEventListener('visibilitychange', () => { if (document.visibilityState === 'visible') checkNewDay(); });
  setInterval(checkNewDay, 60 * 1000);
  route();
}

start();

if ('serviceWorker' in navigator && (location.protocol === 'https:' || location.hostname === 'localhost' || location.hostname === '127.0.0.1')) {
  window.addEventListener('load', () => {
    navigator.serviceWorker.register('sw.js').catch(() => { /* offline support is optional */ });
  });
}
