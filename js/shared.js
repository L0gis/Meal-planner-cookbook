// Helpers shared by the router (app.js) and cook mode (cook-mode.js).

const ESC = { '&': '&amp;', '<': '&lt;', '>': '&gt;', '"': '&quot;', "'": '&#39;' };
export const esc = (s) => String(s ?? '').replace(/[&<>"']/g, (c) => ESC[c]);

/** Stable hue (0–359) for a recipe's card accent. Override with "hue" in recipes.json. */
export function hue(recipe) {
  if (Number.isFinite(recipe?.hue)) return recipe.hue;
  let h = 7;
  for (const c of recipe?.slug ?? '') h = (h * 31 + c.charCodeAt(0)) % 360;
  return h;
}

export function formatMinutes(m) {
  if (!Number.isFinite(m)) return '';
  if (m < 60) return `${m} min`;
  const h = Math.floor(m / 60), r = m % 60;
  return r ? `${h} hr ${r} min` : `${h} hr`;
}

export function formatClock(totalSeconds) {
  const s = Math.max(0, Math.round(totalSeconds));
  const h = Math.floor(s / 3600), m = Math.floor((s % 3600) / 60), sec = s % 60;
  const mm = String(m).padStart(h ? 2 : 1, '0'), ss = String(sec).padStart(2, '0');
  return h ? `${h}:${mm}:${ss}` : `${mm}:${ss}`;
}

export function formatDuration(seconds) {
  if (seconds < 60) return `${seconds} sec`;
  const m = Math.floor(seconds / 60), s = seconds % 60;
  return s ? `${m} min ${s} sec` : `${m} min`;
}

/* ---------- Ingredient ticks (saved per browser, reset each plan week) ---------- */

let weekKey = 'any';
export function setWeekKey(k) { weekKey = k || 'any'; }
const tickKey = (slug) => `ticks:${weekKey}:${slug}`;

export function getTicks(slug) {
  try { return new Set(JSON.parse(localStorage.getItem(tickKey(slug)) || '[]')); }
  catch { return new Set(); }
}

function saveTicks(slug, set) {
  try {
    if (set.size) localStorage.setItem(tickKey(slug), JSON.stringify([...set]));
    else localStorage.removeItem(tickKey(slug));
  } catch { /* storage unavailable (private mode) — ticks just won't persist */ }
}

export function clearTicks(slug) {
  saveTicks(slug, new Set());
  document.querySelectorAll(`.ingredients[data-slug="${CSS.escape(slug)}"] input[type=checkbox]`)
    .forEach((cb) => { cb.checked = false; });
  updateTickCounts(slug);
}

export function ingredientListHTML(recipe) {
  const ticks = getTicks(recipe.slug);
  const items = (recipe.ingredients ?? []).map((ing, i) => `
    <li>
      <label class="ing">
        <input type="checkbox" data-i="${i}" ${ticks.has(i) ? 'checked' : ''}>
        <span class="ing-text">
          <span class="ing-item">${esc(ing.item)}</span>
          ${ing.qty ? `<span class="ing-qty">${esc(ing.qty)}</span>` : ''}
        </span>
      </label>
    </li>`).join('');
  return `<ul class="ingredients" data-slug="${esc(recipe.slug)}">${items}</ul>`;
}

export function tickCountHTML(recipe) {
  const n = (recipe.ingredients ?? []).length;
  const done = [...getTicks(recipe.slug)].filter((i) => i < n).length;
  return `<span class="tick-count" data-tick-count="${esc(recipe.slug)}">${done}/${n} ticked</span>`;
}

function updateTickCounts(slug) {
  const lists = document.querySelectorAll(`.ingredients[data-slug="${CSS.escape(slug)}"]`);
  const n = lists[0]?.querySelectorAll('input').length ?? 0;
  const done = getTicks(slug).size;
  document.querySelectorAll(`[data-tick-count="${CSS.escape(slug)}"]`)
    .forEach((el) => { el.textContent = `${Math.min(done, n)}/${n} ticked`; });
}

// One listener for every ingredient list on any page (recipe page + cook-mode drawer).
document.addEventListener('change', (e) => {
  const cb = e.target;
  if (!(cb instanceof HTMLInputElement) || cb.type !== 'checkbox') return;
  const list = cb.closest('.ingredients');
  if (!list) return;
  const slug = list.dataset.slug, i = Number(cb.dataset.i);
  const set = getTicks(slug);
  cb.checked ? set.add(i) : set.delete(i);
  saveTicks(slug, set);
  // Keep any other copy of the same list in sync.
  document.querySelectorAll(`.ingredients[data-slug="${CSS.escape(slug)}"] input[data-i="${i}"]`)
    .forEach((other) => { other.checked = cb.checked; });
  updateTickCounts(slug);
});
