import { parseRecipeFile, parseRecipeLink, RECIPE_LINK_PREFIX, MAX_RECIPE_FILE } from './recipe-file.js';
import { recipeTiming, timeline, dueEvent, calendar } from './schedule.js';
import * as P from './parse.js';
import * as S from './store.js';
import { videoLink } from './video.js';
import { forgetVideoKey } from './video-key.js';
import { videoPanel } from './video-ui.js';
import { SAMPLE_RECIPES, DISCOVER_CATEGORIES } from './samples.js';
import * as K from './kitchen.js';
import * as I from './inventory.js';
import {openReceiptSheet} from './receipt-ui.js';
import * as D from './discover.js';
import { RECIPE_SITES, importFromUrl, searchRecipes, searchWeb, testServer, webSearchUrl, ocrImage, compressImage, ImportError } from './import.js';

const state = S.state;
const DEPLOY_URL = 'https://deploy.workers.cloudflare.com/?url=https://github.com/anickerson0321-tech/forkful/tree/main/worker';
const $ = (sel, root = document) => root.querySelector(sel);
const view = $('#view');

const ui = {
  search: '', sort: 'recent', discoverCat: 'all', discoverSearch: '', detailTab: 'ingredients',
  servings: {}, have: {}, weekOffset: 0, draft: null,
  rowData: {}, rowLoading: {}, kitchenLoc: 'auto', makeResults: [], prepIdeas: [],
};

// ---------- Utilities ----------

function esc(s) {
  return String(s ?? '').replace(/[&<>"']/g, (c) => ({ '&': '&amp;', '<': '&lt;', '>': '&gt;', '"': '&quot;', "'": '&#39;' }[c]));
}

const ICONS = {
  home: '<path d="M3 10.5 12 3l9 7.5V20a1 1 0 0 1-1 1h-5v-6H9v6H4a1 1 0 0 1-1-1z"/>',
  compass: '<circle cx="12" cy="12" r="9"/><path d="m15.5 8.5-2 5-5 2 2-5z"/>',
  calendar: '<rect x="3" y="4.5" width="18" height="17" rx="2.5"/><path d="M16 2.5v4M8 2.5v4M3 10h18"/>',
  cart: '<circle cx="9" cy="20" r="1.3"/><circle cx="18" cy="20" r="1.3"/><path d="M2 3h3l2.6 12.2a2 2 0 0 0 2 1.6h8.3a2 2 0 0 0 2-1.5L22 7H6"/>',
  plus: '<path d="M12 5v14M5 12h14"/>',
  minus: '<path d="M5 12h14"/>',
  search: '<circle cx="11" cy="11" r="7"/><path d="m20 20-3.5-3.5"/>',
  back: '<path d="m15 18-6-6 6-6"/>',
  fwd: '<path d="m9 18 6-6-6-6"/>',
  heart: '<path d="M20.8 4.6a5.5 5.5 0 0 0-7.8 0L12 5.7l-1-1.1a5.5 5.5 0 0 0-7.8 7.8l1 1.1L12 21l7.8-7.5 1-1.1a5.5 5.5 0 0 0 0-7.8z"/>',
  share: '<path d="M4 12v7a2 2 0 0 0 2 2h12a2 2 0 0 0 2-2v-7M16 6l-4-4-4 4M12 2v13"/>',
  more: '<circle cx="12" cy="12" r="1.2"/><circle cx="19" cy="12" r="1.2"/><circle cx="5" cy="12" r="1.2"/>',
  clock: '<circle cx="12" cy="12" r="9"/><path d="M12 7v5l3 2"/>',
  users: '<path d="M16 21v-2a4 4 0 0 0-4-4H6a4 4 0 0 0-4 4v2"/><circle cx="9" cy="7" r="4"/><path d="M22 21v-2a4 4 0 0 0-3-3.9M16 3.1a4 4 0 0 1 0 7.8"/>',
  play: '<path d="M7 4.5v15l12-7.5z"/>',
  folder: '<path d="M3 7a2 2 0 0 1 2-2h4l2 2h8a2 2 0 0 1 2 2v9a2 2 0 0 1-2 2H5a2 2 0 0 1-2-2z"/>',
  edit: '<path d="M12 20h9"/><path d="M16.5 3.5a2.1 2.1 0 0 1 3 3L7 19l-4 1 1-4z"/>',
  trash: '<path d="M3 6h18M8 6V4h8v2M19 6l-1 14a2 2 0 0 1-2 2H8a2 2 0 0 1-2-2L5 6"/>',
  x: '<path d="M18 6 6 18M6 6l12 12"/>',
  check: '<path d="M20 6 9 17l-5-5"/>',
  timer: '<circle cx="12" cy="13" r="8"/><path d="M12 9v4l2 2M9 2h6"/>',
  link: '<path d="M10 13a5 5 0 0 0 7.5.5l3-3a5 5 0 0 0-7-7l-1.7 1.7"/><path d="M14 11a5 5 0 0 0-7.5-.5l-3 3a5 5 0 0 0 7 7l1.7-1.7"/>',
  text: '<path d="M4 6h16M4 12h16M4 18h10"/>',
  camera: '<path d="M23 19a2 2 0 0 1-2 2H3a2 2 0 0 1-2-2V8a2 2 0 0 1 2-2h4l2-3h6l2 3h4a2 2 0 0 1 2 2z"/><circle cx="12" cy="13" r="4"/>',
  star: '<path d="m12 2.5 2.9 6 6.6 1-4.8 4.6 1.1 6.6L12 17.6l-5.8 3.1 1.1-6.6-4.8-4.6 6.6-1z"/>',
  bookmark: '<path d="M19 21l-7-5-7 5V5a2 2 0 0 1 2-2h10a2 2 0 0 1 2 2z"/>',
  user: '<path d="M20 21v-2a4 4 0 0 0-4-4H8a4 4 0 0 0-4 4v2"/><circle cx="12" cy="7" r="4"/>',
  download: '<path d="M21 15v4a2 2 0 0 1-2 2H5a2 2 0 0 1-2-2v-4M7 10l5 5 5-5M12 15V3"/>',
  upload: '<path d="M21 15v4a2 2 0 0 1-2 2H5a2 2 0 0 1-2-2v-4M17 8l-5-5-5 5M12 3v12"/>',
  list: '<path d="M8 6h13M8 12h13M8 18h13M3 6h.01M3 12h.01M3 18h.01"/>',
  pause: '<path d="M7 4h3v16H7zM14 4h3v16h-3z"/>',
  sparkle: '<path d="M12 3l1.9 5.8L20 10l-6.1 1.2L12 17l-1.9-5.8L4 10l6.1-1.2z"/>',
  book: '<path d="M4 19.5A2.5 2.5 0 0 1 6.5 17H20V3H6.5A2.5 2.5 0 0 0 4 5.5z"/><path d="M4 19.5A2.5 2.5 0 0 0 6.5 22H20v-5"/>',
  flame: '<path d="M12 22a7 7 0 0 0 7-7c0-2-1-3.9-3-5.5s-3.5-4-4-6.5c-3 2-4.1 5.4-3 7.5.5 1 1 1.6 1 3a2.5 2.5 0 0 1-5 0c-.6.7-1 1.9-1 3a7 7 0 0 0 7 7z"/>',
  grid: '<rect x="3" y="3" width="7" height="7" rx="1.5"/><rect x="14" y="3" width="7" height="7" rx="1.5"/><rect x="3" y="14" width="7" height="7" rx="1.5"/><rect x="14" y="14" width="7" height="7" rx="1.5"/>',
};

function icon(name, cls = '') {
  return `<svg class="ic ${cls}" viewBox="0 0 24 24" aria-hidden="true" fill="none" stroke="currentColor" stroke-width="2" stroke-linecap="round" stroke-linejoin="round">${ICONS[name] || ''}</svg>`;
}

function hashHue(str) {
  let h = 0;
  for (const c of String(str)) h = (h * 31 + c.codePointAt(0)) % 360;
  return h;
}

const EMOJI_GUESS = [
  [/pasta|spaghetti|linguine|penne|orzo|carbonara|lasagn/i, '🍝'], [/noodle|ramen|pho|udon|lo mein/i, '🍜'], [/pizza/i, '🍕'],
  [/burger/i, '🍔'], [/taco|burrito|quesadilla|enchilada|fajita/i, '🌮'], [/salad|bowl/i, '🥗'], [/soup|stew|chili|broth/i, '🍲'],
  [/curry|dal|tikka|masala/i, '🍛'], [/sushi/i, '🍣'], [/shrimp|prawn/i, '🍤'], [/salmon|fish|cod|tuna/i, '🐟'], [/chicken|wings/i, '🍗'],
  [/steak|beef|brisket/i, '🥩'], [/pork|bacon|ham/i, '🥓'], [/egg|omelet|frittata|shakshuka/i, '🍳'], [/pancake|waffle|crepe/i, '🥞'],
  [/cookie/i, '🍪'], [/cake|cupcake|brownie/i, '🍰'], [/pie|tart/i, '🥧'], [/bread|loaf|focaccia|sourdough/i, '🍞'], [/smoothie|shake|latte|drink/i, '🥤'],
  [/oat|granola|porridge/i, '🥣'], [/potato|fries/i, '🥔'], [/avocado|guac/i, '🥑'], [/sandwich|toast|wrap/i, '🥪'], [/rice|risotto|paella/i, '🍚'],
  [/ice cream|gelato/i, '🍨'], [/chocolate/i, '🍫'], [/banana/i, '🍌'], [/dumpling|gyoza/i, '🥟'],
];

function emojiFor(r) {
  if (r.emoji) return r.emoji;
  const hit = EMOJI_GUESS.find(([re]) => re.test(r.title || ''));
  return hit ? hit[1] : '🍽️';
}

function thumb(r, cls = '') {
  const hue = hashHue(r.title || r.id || 'x');
  const img = r.image ? `<img src="${esc(r.image)}" alt="" loading="lazy" referrerpolicy="no-referrer" onerror="this.remove()">` : '';
  return `<div class="thumb ${cls}" style="--h:${hue}"><span class="thumb-emoji">${emojiFor(r)}</span>${img}</div>`;
}

const PLATFORM_LABEL = { instagram: 'Instagram', tiktok: 'TikTok', youtube: 'YouTube', pinterest: 'Pinterest', facebook: 'Facebook', forkful: 'Forkful', photo: 'Scanned', text: 'Pasted', video: 'Video' };

function sourceLabel(r) {
  const s = r.source || {};
  if (s.platform && s.platform !== 'web') return PLATFORM_LABEL[s.platform] || s.platform;
  return s.name || (s.url ? P.hostFromUrl(s.url) : '');
}

function totalTime(r) {
  return (r.prepTime || 0) + (r.cookTime || 0);
}

function unitSelector(size = 'sm') {
  const units = currentUnits();
  return `<div class="seg ${size}" role="group" aria-label="Measurement units">${[['original', 'Original'], ['us', 'US'], ['metric', 'Metric']].map(([v, l]) => `<button class="${units === v ? 'on' : ''}" aria-pressed="${units === v}" data-action="units" data-u="${v}">${l}</button>`).join('')}</div>`;
}

function currentUnits() {
  return state.settings.units || 'original';
}

function ymd(d) {
  return `${d.getFullYear()}-${String(d.getMonth() + 1).padStart(2, '0')}-${String(d.getDate()).padStart(2, '0')}`;
}

function addDays(d, n) {
  const x = new Date(d);
  x.setDate(x.getDate() + n);
  return x;
}

function weekStart(offset = 0) {
  const d = new Date();
  d.setHours(0, 0, 0, 0);
  d.setDate(d.getDate() - ((d.getDay() + 6) % 7) + offset * 7);
  return d;
}

function fromYmd(s) {
  const [y, m, d] = s.split('-').map(Number);
  return new Date(y, m - 1, d);
}

const fmtDay = (d, opts) => d.toLocaleDateString(undefined, opts);

function greeting() {
  const h = new Date().getHours();
  const g = h < 5 ? 'Late night cravings' : h < 12 ? 'Good morning' : h < 17 ? 'Good afternoon' : 'Good evening';
  return state.settings.name ? `${g}, ${esc(state.settings.name)}` : g;
}

// ---------- Toasts, sheets, dialogs ----------

let toastTimer;
function toast(msg, { action, onAction } = {}) {
  let el = $('#toast');
  if (!el) {
    el = document.createElement('div');
    el.id = 'toast';
    el.setAttribute('role', 'status');
    document.body.append(el);
  }
  el.innerHTML = `<span>${esc(msg)}</span>${action ? `<button type="button">${esc(action)}</button>` : ''}`;
  if (action) el.querySelector('button').onclick = () => { el.classList.remove('show'); onAction?.(); };
  el.classList.add('show');
  clearTimeout(toastTimer);
  toastTimer = setTimeout(() => el.classList.remove('show'), action ? 5000 : 2600);
}

// ---------- Back button for panels ----------
// While any panel (sheet or Cook mode) is open there is one extra history entry, so the
// phone's back button closes the top panel instead of changing the page underneath.
// When the last panel closes from the UI, that entry is removed; a panel opened right
// away (e.g. a menu item that opens another sheet) reuses it. Navigation requested in
// the meantime waits until the history is settled.
const overlayClosers = [];
let overlayEntry = false;
let removeTimer = null;
let popsPending = 0;
const afterPops = [];

function settleHistory() {
  popsPending = 0;
  afterPops.splice(0).forEach((f) => f());
}

function pushOverlay(closer) {
  overlayClosers.push(closer);
  if (removeTimer) {
    clearTimeout(removeTimer);
    removeTimer = null;
    settleHistory();
    return;
  }
  if (!overlayEntry) {
    history.pushState({ forkfulOverlay: true }, '');
    overlayEntry = true;
  }
}

function dropOverlay(closer) {
  const i = overlayClosers.lastIndexOf(closer);
  if (i < 0) return;
  overlayClosers.splice(i, 1);
  if (overlayClosers.length || !overlayEntry) return;
  popsPending = 1;
  removeTimer = setTimeout(() => {
    removeTimer = null;
    overlayEntry = false;
    history.back();
    // Safety net: if the browser drops the back step, don't hold navigation forever.
    setTimeout(() => { if (popsPending) settleHistory(); }, 700);
  }, 0);
}

function whenHistorySettled(fn) {
  if (popsPending) afterPops.push(fn);
  else fn();
}

window.addEventListener('popstate', () => {
  if (popsPending && !removeTimer) {
    settleHistory();
    return;
  }
  if (!overlayEntry) return; // ordinary page back/forward
  overlayEntry = false;
  overlayClosers.pop()?.(true);
  if (overlayClosers.length) {
    history.pushState({ forkfulOverlay: true }, '');
    overlayEntry = true;
  }
});

function openSheet(html, { onClose, className = '' } = {}) {
  const el = document.createElement('div');
  el.className = 'sheet-backdrop';
  el.innerHTML = `<div class="sheet ${className}" role="dialog" aria-modal="true"><div class="grabber"></div><button type="button" class="sheet-x" data-close aria-label="Close">${icon('x')}</button><div class="sheet-content">${html}</div></div>`;
  document.body.append(el);
  document.body.classList.add('noscroll');
  requestAnimationFrame(() => el.classList.add('open'));
  let closed = false;
  const close = (fromHistory = false) => {
    if (closed) return;
    closed = true;
    if (!fromHistory) dropOverlay(close);
    el.classList.remove('open');
    setTimeout(() => {
      el.remove();
      if (!document.querySelector('.sheet-backdrop') && !cook) document.body.classList.remove('noscroll');
    }, 220);
    document.removeEventListener('keydown', onKey);
    onClose?.();
  };
  const onKey = (e) => { if (e.key === 'Escape') close(); };
  document.addEventListener('keydown', onKey);
  el.addEventListener('click', (e) => {
    if (e.target === el || e.target.closest('[data-close]')) close();
  });
  pushOverlay(close);
  const content = el.querySelector('.sheet-content');
  return { el: content, close: () => close(), set: (h) => { content.innerHTML = h; } };
}

function confirmSheet(title, message, { confirm = 'Delete', danger = true } = {}) {
  return new Promise((resolve) => {
    let result = false;
    const s = openSheet(`
      <h2 class="sheet-title">${esc(title)}</h2>
      <p class="muted">${esc(message)}</p>
      <div class="sheet-actions">
        <button class="btn ghost" data-close>Cancel</button>
        <button class="btn ${danger ? 'danger' : 'primary'}" id="confirmBtn">${esc(confirm)}</button>
      </div>`, { onClose: () => resolve(result) });
    s.el.querySelector('#confirmBtn').onclick = () => { result = true; s.close(); };
  });
}

const COOKBOOK_EMOJI = ['📒', '🌙', '🧁', '🥗', '🍝', '🌮', '🍲', '🥘', '🍳', '🎉', '💪', '🌱', '🔥', '❤️', '🍪', '🐟'];

function cookbookSheet(existing = null) {
  return new Promise((resolve) => {
    let result = null;
    let emoji = existing?.emoji || '📒';
    const s = openSheet(`
      <h2 class="sheet-title">${existing ? 'Edit cookbook' : 'New cookbook'}</h2>
      <form id="cbForm" class="stack">
        <label class="field"><span>Name</span><input id="cbName" required maxlength="40" placeholder="e.g. Meal prep" value="${esc(existing?.name || '')}"></label>
        <div class="emoji-grid">${COOKBOOK_EMOJI.map((e) => `<button type="button" class="emoji-opt ${e === emoji ? 'on' : ''}" data-emoji="${e}">${e}</button>`).join('')}</div>
        <div class="sheet-actions"><button type="button" class="btn ghost" data-close>Cancel</button><button class="btn primary">${existing ? 'Save' : 'Create'}</button></div>
      </form>`, { onClose: () => resolve(result) });
    s.el.querySelectorAll('.emoji-opt').forEach((b) => {
      b.onclick = () => {
        emoji = b.dataset.emoji;
        s.el.querySelectorAll('.emoji-opt').forEach((x) => x.classList.toggle('on', x === b));
      };
    });
    s.el.querySelector('#cbForm').onsubmit = (e) => {
      e.preventDefault();
      const name = s.el.querySelector('#cbName').value.trim();
      if (!name) return;
      result = S.saveCookbook({ ...(existing || {}), name, emoji });
      s.close();
    };
    setTimeout(() => s.el.querySelector('#cbName').focus(), 250);
  });
}

// ---------- Routing ----------

const navStack = [];

function route() {
  const h = location.hash.replace(/^#\/?/, '');
  const [name = 'recipes', ...params] = h.split('/');
  return { name: name || 'recipes', params: params.map(decodeURIComponent), key: h };
}

let lastKey = null;
function render() {
  const r = route();
  const active = document.activeElement;
  const focusId = active && view.contains(active) ? active.id : null;
  const sel = focusId && 'selectionStart' in active ? [active.selectionStart, active.selectionEnd] : null;
  const sameRoute = r.key === lastKey;
  const scrollY = window.scrollY;

  const fn = VIEWS[r.name] || VIEWS.recipes;
  view.innerHTML = fn(...r.params);
  view.dataset.view = r.name;
  updateNav(r.name);

  if (focusId) {
    const el = document.getElementById(focusId);
    if (el) {
      el.focus({ preventScroll: true });
      if (sel) try { el.setSelectionRange(...sel); } catch { /* not a text input */ }
    }
  }
  if (sameRoute) window.scrollTo(0, scrollY);
  else window.scrollTo(0, 0);
  lastKey = r.key;
  mountHooks.splice(0).forEach((f) => f());
}

const mountHooks = [];
const onMount = (f) => mountHooks.push(f);

function updateNav(name) {
  const tab = { recipes: 'recipes', cookbook: 'recipes', recipe: 'recipes', edit: 'recipes', discover: 'discover', sample: 'discover', plan: 'plan', groceries: 'groceries', kitchen: 'groceries', make: 'groceries', stretch: 'groceries', profile: 'recipes' }[name];
  document.querySelectorAll('.tabbar [data-tab]').forEach((a) => a.classList.toggle('active', a.dataset.tab === tab));
  const count = state.groceries.filter((g) => !g.checked).length;
  const badge = $('#groceryBadge');
  if (badge) {
    badge.textContent = count > 99 ? '99+' : count;
    badge.hidden = !count;
  }
  document.body.classList.toggle('hide-tabbar', name === 'edit');
}

function go(hash) {
  whenHistorySettled(() => {
    if (location.hash === hash) render();
    else location.hash = hash;
  });
}

function replaceRoute(hash) {
  whenHistorySettled(() => location.replace(hash));
}

window.addEventListener('hashchange', () => {
  const h = location.hash;
  if (h.startsWith(RECIPE_LINK_PREFIX)) { handleRecipeLink(h); return; }
  if (navStack.length > 1 && navStack[navStack.length - 2] === h) navStack.pop();
  else navStack.push(h);
  render();
});

// ---------- Shared pieces ----------

function topbar(title, { back, eyebrow, right = '' } = {}) {
  return `<header class="topbar">
    ${back ? `<button class="icon-btn" data-action="back" data-fallback="${esc(back)}" aria-label="Back">${icon('back')}</button>` : ''}
    <div class="topbar-title">${eyebrow ? `<p class="eyebrow">${eyebrow}</p>` : ''}<h1>${title}</h1></div>
    <div class="topbar-right">${right}</div>
  </header>`;
}

function recipeCard(r, { sample = false } = {}) {
  const href = sample ? `#/sample/${r.id}` : `#/recipe/${r.id}`;
  const t = totalTime(r);
  const saved = sample && state.recipes.some((x) => x.sampleId === r.id);
  const corner = sample
    ? `<button class="card-fab ${saved ? 'on' : ''}" data-action="save-sample" data-id="${r.id}" aria-label="${saved ? 'Saved' : 'Save'}">${icon(saved ? 'check' : 'bookmark')}</button>`
    : `<button class="card-fab ${r.favorite ? 'on fav' : ''}" data-action="fav" data-id="${r.id}" aria-label="Favorite">${icon('heart')}</button>`;
  return `<a class="rcard" href="${href}">
    <div class="rcard-media">${thumb(r)}${corner}${t ? `<span class="time-pill">${icon('clock')}${P.formatMinutes(t)}</span>` : ''}</div>
    <div class="rcard-body"><h3>${esc(r.title)}</h3><p>${esc(r.savedLinkOnly ? 'Saved link · recipe needed' : sourceLabel(r) || `${r.ingredients.length} ingredients`)}</p></div>
  </a>`;
}

function emptyState(emoji, title, text, actions = '') {
  return `<div class="empty"><div class="empty-emoji">${emoji}</div><h3>${title}</h3><p>${text}</p>${actions}</div>`;
}

function filterRecipes(list, q) {
  const terms = q.toLowerCase().split(/\s+/).filter(Boolean);
  if (!terms.length) return list;
  return list.filter((r) => {
    const hay = [r.title, r.description, sourceLabel(r), ...(r.tags || []), ...(r.ingredients || [])].join(' ').toLowerCase();
    return terms.every((t) => hay.includes(t));
  });
}

function sortRecipes(list, sort) {
  const l = [...list];
  if (sort === 'az') l.sort((a, b) => a.title.localeCompare(b.title));
  else if (sort === 'quick') l.sort((a, b) => (totalTime(a) || 999) - (totalTime(b) || 999));
  else if (sort === 'cooked') l.sort((a, b) => (b.cookedCount || 0) - (a.cookedCount || 0));
  else l.sort((a, b) => (b.createdAt || 0) - (a.createdAt || 0));
  return l;
}

// ---------- Kitchen & Discover helpers ----------

function findSample(id) {
  const sample = SAMPLE_RECIPES.find((x) => x.id === id);
  if (sample) return sample;
  const preview = D.findPreview(id);
  return preview?.ingredients?.length ? preview : null;
}

function recipeHref(r) {
  return S.getRecipe(r.id) ? `#/recipe/${r.id}` : `#/sample/${encodeURIComponent(r.id)}`;
}

// Recipes "What can I make?" and plan suggestions choose from: yours, Forkful's and Discover's.
function kitchenCandidates() {
  const mine = state.recipes.filter(r => !r.savedLinkOnly);
  const titles = new Set(mine.map((r) => r.title.toLowerCase()));
  const others = [...SAMPLE_RECIPES, ...D.cachedRecipes(), ...D.cachedMeals()]
    .filter((r) => !titles.has(r.title.toLowerCase()) && !mine.some((x) => x.sampleId === r.id));
  return [...mine, ...new Map(others.map((r) => [r.id, r])).values()];
}

// Looks up more recipes that use the main things in the kitchen (once per session per item),
// then calls `done` so the screen can refresh.
const lookedUp = new Set();
function fetchKitchenRecipes(done) {
  const stock = K.availableStock(state.pantry);
  const soon = K.useSoon(stock, { within: 5 }).map((it) => it.name);
  const proteins = stock.filter((it) => P.categorize(it.name) === 'Meat & Seafood').map((it) => it.name);
  const produce = stock.filter((it) => P.categorize(it.name) === 'Produce').map((it) => it.name);
  const names = [...new Set([...proteins, ...soon, ...produce, ...stock.map((it) => it.name)])].slice(0, 4).filter((n) => !lookedUp.has(n));
  if (!names.length) return false;
  names.forEach((n) => lookedUp.add(n));
  const options = { useProxy: state.settings.useProxy !== false, server: state.settings.importServer || '' };
  const tasks = [D.mealsUsing(names), D.websiteMeals(names[0], options)];
  let pending = tasks.length;
  for (const task of tasks) {
    task.catch(() => []).then((found) => {
      pending--;
      if (found.length || !pending) done();
    });
  }
  return true;
}

function groceryModeSeg(mode) {
  return `<div class="seg mode-seg"><a class="${mode === 'list' ? 'on' : ''}" href="#/groceries">${icon('cart')} Shopping list</a><a class="${mode === 'kitchen' ? 'on' : ''}" href="#/kitchen">${icon('home')} My kitchen</a></div>`;
}

function useBadge(it) {
  const d = K.daysLeft(it.useBy);
  if (d == null) return '<span class="use-badge">no date</span>';
  if (!Number.isFinite(d)) return '<span class="use-badge bad">check date</span>';
  const cls = d <= 1 ? 'bad' : d <= 3 ? 'warn' : '';
  const txt = d < 0 ? 'past date' : d === 0 ? 'use today' : d === 1 ? '1 day' : d < 14 ? `${d} days` : `${Math.round(d / 7)} wks`;
  return `<span class="use-badge ${cls}">${txt}</span>`;
}

function kitchenRow(it) {
  const amount = it.qty == null ? '' : I.amountText(it.qty, it.unit);
  const secondary = I.labelVolume(it);
  return `<li class="kitem"><button class="ktext" data-action="kitchen-item" data-id="${it.id}"><span>${amount ? `<b>${esc(amount)}</b> ` : ''}${esc(it.name)}${it.qty == null ? ' <small class="muted">amount unknown</small>' : ''}${secondary ? ` <small class="muted">${esc(secondary)}</small>` : ''}</span>${it.qty === 0 ? '<span class="use-badge bad">out of stock</span>' : useBadge(it)}</button>
    <button class="icon-btn sm ghost" data-action="kitchen-remove" data-id="${it.id}" aria-label="Used up ${esc(it.name)}">${icon('check')}</button></li>`;
}

function rowCards(row) {
  const items = ui.rowData[row.id];
  if (!items) return Array.from({ length: 4 }, () => '<div class="dcard"><div class="thumb skeleton"></div><span class="dline"></span></div>').join('');
  if (!items.length) {
    return `<p class="muted small drow-empty">${row.web && !state.settings.importServer ? 'Couldn\'t reach cooking websites right now. Setting up your import server (Profile) fixes this.' : 'Nothing to show right now. Tap “New picks” to try again.'}</p>`;
  }
  return items.map((r) => {
    const t = totalTime(r);
    const saved = state.recipes.some((x) => x.sampleId === r.id);
    const meta = [r.sourceRating ? `★ ${r.sourceRating}` : '', t ? P.formatMinutes(t) : '', r.source?.url && !r.mealdbId ? P.hostFromUrl(r.source.url) : ''].filter(Boolean).join(' · ');
    return `<button class="dcard" data-action="open-preview" data-id="${esc(r.id)}">${thumb(r)}${saved ? `<span class="saved-dot">${icon('check')}</span>` : ''}
      <strong>${esc(r.title)}</strong>${meta ? `<small>${esc(meta)}</small>` : ''}</button>`;
  }).join('');
}

let rowObserver = null;
function mountDiscoverRows() {
  rowObserver?.disconnect();
  const load = (row) => {
    if (ui.rowData[row.id] || ui.rowLoading[row.id]) return;
    ui.rowLoading[row.id] = true;
    const paint = () => {
      const el = document.querySelector(`.drow[data-row="${row.id}"] .drow-items`);
      if (el) el.innerHTML = rowCards(row);
    };
    D.loadRow(row, {
      useProxy: state.settings.useProxy !== false,
      server: state.settings.importServer || '',
      onUpdate: (items) => { if (items.length) { ui.rowData[row.id] = items; paint(); } },
    }).then((items) => { ui.rowData[row.id] = items; paint(); })
      .catch(() => { ui.rowData[row.id] = []; paint(); })
      .finally(() => { ui.rowLoading[row.id] = false; });
  };
  const rows = Object.fromEntries(D.ROWS.map((r) => [r.id, r]));
  if (!('IntersectionObserver' in window)) { D.ROWS.forEach(load); return; }
  rowObserver = new IntersectionObserver((entries) => {
    entries.forEach((e) => { if (e.isIntersecting) { load(rows[e.target.dataset.row]); rowObserver.unobserve(e.target); } });
  }, { rootMargin: '300px' });
  document.querySelectorAll('.drow').forEach((el) => { if (!ui.rowData[el.dataset.row]) rowObserver.observe(el); });
}

function kitchenItemSheet(id) {
  const it = state.pantry.find((x) => x.id === id);
  if (!it) return;
  let loc = it.location;
  let dateTouched = false;
  let amountTouched = false;
  const s = openSheet(`
    <h2 class="sheet-title">${esc(it.name)}</h2>
    <form id="kiForm" class="stack">
      <label class="field"><span>Food name</span><input id="kiName" required maxlength="120" value="${esc(it.name)}"></label>
      <label class="field"><span>Amount remaining</span><input id="kiAmt" value="${esc(it.qty == null ? '' : I.amountText(it.qty,it.unit))}" placeholder="e.g. 20 tbsp or 12 oz" autocomplete="off"></label>
      <div class="field"><span>Where it is</span><div class="seg" id="kiLoc">${K.LOCATIONS.map((l) => `<button type="button" class="${l.id === loc ? 'on' : ''}" data-loc="${l.id}">${l.emoji} ${l.label.split(' ')[0]}</button>`).join('')}</div></div>
      <label class="field"><span>Use by <small>Estimate only. Refrigerated cooked leftovers: usually 3–4 days from cooking, not entry.</small></span><input id="kiDate" type="date" value="${esc(it.useBy || '')}"></label>
      <details class="stock-convert" ${it.labelGrams && it.labelTsp ? 'open' : ''}><summary>Convert weight to spoon measurements (optional)</summary>
        <p class="muted small">Use the serving size printed on this package. Example: if it says ¼ tsp (0.3 g), enter 0.25 teaspoons and 0.3 grams. This is label-based, not a universal conversion.</p>
        <div class="stock-fields"><label class="field"><span>Teaspoons</span><input id="kiTsp" type="number" min="0.000001" step="any" inputmode="decimal" value="${esc(it.labelTsp ?? '')}"></label>
        <label class="field"><span>Grams</span><input id="kiGrams" type="number" min="0.000001" step="any" inputmode="decimal" value="${esc(it.labelGrams ?? '')}"></label></div></details>
      <div class="sheet-actions"><button type="button" class="btn ghost" id="kiUsed">${icon('check')} Used it up</button><button class="btn primary">Save</button></div>
    </form>`);
  const date = s.el.querySelector('#kiDate');
  date.oninput = () => { dateTouched = true; };
  s.el.querySelector('#kiAmt').oninput = () => { amountTouched = true; };
  s.el.querySelectorAll('[data-loc]').forEach((b) => {
    b.onclick = () => {
      loc = b.dataset.loc;
      s.el.querySelectorAll('[data-loc]').forEach((x) => x.classList.toggle('on', x === b));
      if (!dateTouched) {
        const candidate = loc === it.location ? it.useBy : K.estimateUseBy(it.name, loc);
        date.value = K.needsDateReview(it) ? (it.useBy || '') : ([it.useBy, candidate].filter(Boolean).sort()[0] || '');
      }
    };
  });
  s.el.querySelector('#kiUsed').onclick = () => { s.close(); removeKitchenItem(id); };
  s.el.querySelector('#kiForm').onsubmit = (e) => {
    e.preventDefault();
    const name = s.el.querySelector('#kiName').value.trim();
    if (!name) {toast('Enter the food name');return;}
    const amt = s.el.querySelector('#kiAmt').value.trim();
    const p = !amountTouched ? it : amt ? P.parseIngredient(`${amt} ingredient`) : { qty: null, unit: null, unitText: '' };
    if (amountTouched && amt && (p.qty == null || p.qtyMax != null || p.name !== 'ingredient' || !Number.isFinite(p.qty) || p.qty < 0)) {
      toast('Enter a measured amount such as 20 tbsp, 12 oz, or 6');
      return;
    }
    const tsp = +s.el.querySelector('#kiTsp').value || null;
    const grams = +s.el.querySelector('#kiGrams').value || null;
    if (!!tsp !== !!grams || (tsp != null && (!Number.isFinite(tsp) || tsp <= 0 || !Number.isFinite(grams) || grams <= 0))) {
      toast('Enter both label measurements, or leave both blank');
      return;
    }
    S.updatePantryItem(id, { name,key:P.normalizeName(name), qty: p.qty, unit: p.unit, unitText: p.unitText, labelTsp:tsp, labelGrams:grams, location: loc, useBy: !dateTouched && K.needsDateReview(it) ? it.useBy : (date.value || null) });
    s.close();
  };
}


function purchasedStockSheet() {
  const items = state.groceries.filter(g=>g.checked);
  if (!items.length) {toast('Check off the groceries you bought first'); return;}
  const s = openSheet(`<h2 class="sheet-title">Put away actual groceries</h2>
    <p class="muted small">The shopping list is the recipe amount, not necessarily the package you bought. Enter the actual total amount purchased (e.g. 24 oz, 20 tbsp, 6). Leave blank to record stock with unknown amount.</p>
    <form id="purchaseForm" class="stack">${items.map((g,i)=>`<div class="stock-review-row">
      <label class="check-row"><input type="checkbox" data-pick="${i}" checked> <strong>${esc(g.name)}</strong></label>
      <p class="muted small">Shopping list: ${esc(P.groceryAmount(g) || 'No amount')}</p>
      <label class="field"><span>Actual amount purchased</span><input data-amount="${i}" placeholder="e.g. 12 oz" autocomplete="off"></label>
      <label class="field"><span>Storage</span><select data-storage="${i}">${K.LOCATIONS.map(l=>`<option value="${l.id}" ${K.guessLocation(g.name)===l.id?'selected':''}>${esc(l.label)}</option>`).join('')}</select></label>
    </div>`).join('')}<button class="btn primary full">Add reviewed groceries</button></form>`,{className:'tall'});
  s.el.querySelector('#purchaseForm').onsubmit = e => {
    e.preventDefault();
    const rows=[], ids=[];
    for (let i=0;i<items.length;i++) {
      if (!s.el.querySelector(`[data-pick="${i}"]`).checked) continue;
      const amt=s.el.querySelector(`[data-amount="${i}"]`).value.trim();
      const p=amt ? P.parseIngredient(amt+' ingredient') : {qty:null,unit:null};
      if (amt && (!(p.qty>0) || !Number.isFinite(p.qty) || p.qtyMax!=null || p.name!=='ingredient')) {toast('Check the actual amount for '+items[i].name); return;}
      rows.push({name:items[i].name,qty:p.qty,unit:p.unit,location:s.el.querySelector(`[data-storage="${i}"]`).value}); ids.push(items[i].id);
    }
    if (!rows.length) {toast('Select at least one grocery');return;}
    const n=S.addReviewedReceipt(rows,ids);
    if (n===false) {toast('Could not save groceries. Nothing was changed.');return;}
    s.close();toast(`Added ${n} reviewed groceries`,{action:'View',onAction:()=>go('#/kitchen')});
  };
}


function currentStockSheet(recipe,ref) {
  const needs=I.recipeNeeds(recipe);
  const lots=[...state.pantry].sort((a,b)=>{
    const related=it=>needs.some(n=>I.sameIngredient(it,n) || K.covers(P.normalizeName(it.name),P.normalizeName(n.name)));
    return Number(related(b))-Number(related(a))||a.name.localeCompare(b.name);
  });
  const snapshots=new Map(lots.map(it=>[it.id,JSON.stringify(it)]));
  const previous=(recipe.stockCorrections||[]).find(c=>c.cookId===ref.id);
  const s=openSheet(`<h2 class="sheet-title">Set amount I have now</h2>
    <p><strong>${esc(recipe.title)}</strong> · ${ref.cookedOn?esc(ref.cookedOn):'Cook date unknown'}</p>
    <p class="muted small">For an earlier or already logged cook, enter what is actually left today. We won't subtract the old recipe again or assume when an item was purchased.</p>
    ${previous?'<p class="muted small">Current balances were previously reviewed for this cook. Enter only amounts you need to correct.</p>':''}
    <form id="currentStockForm" class="stack">
    ${lots.map((it,i)=>`<div class="stock-review-row" data-balance="${i}">
      <strong>${esc(it.name)}</strong>
      <p class="muted small">Recorded: ${esc(I.amountText(it.qty,it.unit))} · ${esc(it.location)}${it.added?' · recorded '+esc(K.ymd(new Date(it.added))):''}</p>
      <label class="field"><span>Actual remaining amount</span><input data-actual placeholder="Leave blank to keep unchanged" inputmode="text" autocomplete="off"></label>
      <small class="muted">Include unit, e.g. 19 tbsp, 0.25 oz or 6.</small>
    </div>`).join('')}
    ${lots.length?'':'<p class="muted">No stock recorded. Add your current groceries in My Kitchen.</p>'}
    <button class="btn primary full" ${lots.length?'':'disabled'}>Save current amounts</button>
    <button type="button" class="btn ghost full" data-close>Cancel</button></form>`,{className:'tall'});
  let saving=false;
  s.el.querySelector('#currentStockForm').onsubmit=e=>{
    e.preventDefault();if(saving)return;
    const edits=[];
    for(let i=0;i<lots.length;i++){
      const actual=s.el.querySelector(`[data-balance="${i}"] [data-actual]`).value.trim();
      if(!actual)continue;
      const p=P.parseIngredient(actual+' ingredient');
      if(!Number.isFinite(p.qty)||p.qty<0||p.qtyMax!=null||p.name!=='ingredient'){
        toast('Check the amount for '+lots[i].name);return;
      }
      edits.push({id:lots[i].id,qty:p.qty,unit:p.unit,expected:snapshots.get(lots[i].id)});
    }
    if(!edits.length){toast('Enter a current amount first');return;}
    saving=true;
    const result=S.setCurrentStock(recipe.id,ref,edits);
    if(!result.ok){saving=false;toast(result.reason==='changed'?'Stock changed. Reopen this review to avoid replacing newer amounts.':'Could not save current amounts. Nothing changed.');return;}
    s.close();
    if(!result.changed){toast('Those amounts already match your kitchen');return;}
    toast('Current kitchen amounts saved',{action:'Undo',onAction:()=>toast(result.undo()?'Stock correction undone':'Stock changed again; undo unavailable')});
  };
}

function cookInventorySheet(recipe,factor) {
  const needs=I.recipeNeeds(recipe,factor);
  const eventId=P.uid('cook');
  const latest=S.latestCookRef(recipe);
  const refs=[latest,...[...(recipe.cookRecords||[])].reverse().filter(c=>c.id!==latest.id)];
  const stock=()=>K.availableStock(state.pantry);
  const s=openSheet(`<h2 class="sheet-title">Update kitchen after cooking</h2>
    <p><strong>${esc(recipe.title)}</strong> · ${esc(I.amountText((recipe.servings || 1)*factor,null))} ${recipe.servings?'servings':'batches'}</p>
    <p class="muted small">Check the actual amount used. Only measured, matching stock is subtracted; uncertain amounts or unmatched foods are not guessed. Select another item if you used a substitute.</p>
    <form id="cookStockForm" class="stack">
    <label class="field"><span>Date you cooked <small>Choose actual date for earlier meals</small></span><input id="cookOn" type="date" max="${K.ymd(new Date())}" value="${K.ymd(new Date())}" required></label>
    ${recipe.cookedCount ? `<label class="field"><span>Already logged? Pick the cook</span><select id="loggedCookRef">${refs.map((ref,i)=>`<option value="${i}">${esc(ref.cookedOn||'Cook date unknown')}${ref.recordedAt?' · logged '+esc(new Date(ref.recordedAt).toLocaleTimeString([], {hour:'numeric',minute:'2-digit'})):''}</option>`).join('')}</select></label><button type="button" class="btn soft full" id="stockOnly">I already logged this cook; set current stock</button>` : ''}
    <p id="previousCookHint" class="muted small" hidden>Earlier cooking may have used different groceries. Log its date, then set today's actual remaining amounts instead of subtracting the recipe again.</p>
    <div id="cookMeasuredRows" class="stack">
    ${needs.map(n=>`<div class="stock-review-row" data-row="${n.index}">
      <label class="check-row"><input type="checkbox" data-deduct checked> <strong>${esc(n.name)}</strong></label>
      <p class="muted small">${esc(n.line)}</p>
      <div class="stock-fields"><label class="field"><span>Actually used</span><input type="number" min="0" step="any" inputmode="decimal" data-qty value="${esc(n.qty ?? '')}" placeholder="Unmeasured"></label>
      <label class="field"><span>Unit</span><select data-unit>${I.unitChoices.map(u=>`<option value="${u.value}" ${(n.unit||'')===u.value?'selected':''}>${esc(u.label)}</option>`).join('')}</select></label></div>
      <label class="field"><span>Stock used</span><select data-item><option value="">Match ingredient automatically</option>${stock().map(it=>`<option value="${esc(it.id)}">${esc(it.name)} · ${esc(I.amountText(it.qty,it.unit))}${it.useBy?' · '+esc(it.useBy):''}</option>`).join('')}</select></label>
      <div class="stock-result" data-result></div></div>`).join('')}
      <p class="muted small" id="stockCount"></p></div>
      <button class="btn primary full" id="cookStockSave">Confirm &amp; update kitchen</button>
      <button type="button" class="btn ghost full" id="cookLogOnly">Log cook without changing stock</button>
    </form>`,{className:'tall'});
  let preview;
  function read() {
    return Object.fromEntries([...s.el.querySelectorAll('[data-row]')].map(el=>{
      const amount=el.querySelector('[data-qty]').value;
      return [el.dataset.row,{qty:amount===''?null:Number(amount),unit:el.querySelector('[data-unit]').value,
        itemId:el.querySelector('[data-item]').value,skip:!el.querySelector('[data-deduct]').checked}];
    }));
  }
  function recalc() {
    const past=s.el.querySelector('#cookOn').value!==K.ymd(new Date());
    s.el.querySelector('#previousCookHint').hidden=!past;
    s.el.querySelector('#cookMeasuredRows').hidden=past;
    s.el.querySelector('#cookStockSave').textContent=past?'Log past cook & review current amounts':'Confirm & update kitchen';
    preview=I.planConsumption(needs,stock(),read());
    for(const row of preview.rows){
      const target=s.el.querySelector(`[data-row="${row.index}"] [data-result]`);
      const allocations=row.allocations.map(a=>`<div>${esc(a.name)}: −${esc(I.amountText(a.take,a.unit))} → <b>${esc(I.amountText(a.after,a.unit))} left</b>${a.labelBased?' (label estimate)':''}</div>`).join('');
      target.innerHTML=`<div class="${row.status==='covered'?'stock-ok':'muted small'}">${esc(row.reason)}</div>${allocations}${row.missing>1e-7&&row.allocations.length?`<small>Not covered: ${esc(I.amountText(row.missing,row.unit))}</small>`:''}`;
    }
    s.el.querySelector('#stockCount').textContent=`${preview.changes.length} measured stock lot${preview.changes.length===1?'':'s'} will change. No negative amounts.`;
  }
  const form=s.el.querySelector('#cookStockForm');
  form.addEventListener('input',recalc);
  form.addEventListener('change',recalc);
  recalc();
  let saving=false;
  function finish(logOnly) {
    if (saving) return;
    saving=true;
    const cookedOn=s.el.querySelector('#cookOn').value;
    const past=cookedOn!==K.ymd(new Date());
    const reviewAfter=past&&!logOnly;
    const result=S.recordCook(recipe.id,needs,read(),eventId,preview.changes,{logOnly:logOnly||past,cookedOn});
    if (!result.ok) {
      saving=false;
      if(result.reason==='changed'){recalc();toast('Stock changed. Review the updated amounts before confirming.');}
      else toast(result.reason==='already'?'This cook is already recorded.':result.reason==='date'?'Choose a valid cook date, today or earlier.':'Could not save. No stock was changed.');
      return;
    }
    s.close();
    if(reviewAfter){whenHistorySettled(()=>currentStockSheet(recipe,result.ref));return;}
    toast(logOnly||past?'Cook logged — stock unchanged':`Kitchen updated: ${result.changed} stock lot${result.changed===1?'':'s'}`,
      {action:'Undo',onAction:()=>toast(result.undo()?'Cook and stock update undone':'Stock changed again; undo unavailable')});
  }
  form.onsubmit=e=>{e.preventDefault();finish(false);};
  s.el.querySelector('#cookLogOnly').onclick=()=>finish(true);
  s.el.querySelector('#stockOnly')?.addEventListener('click',()=>{const ref=refs[+s.el.querySelector('#loggedCookRef').value]||latest;s.close();whenHistorySettled(()=>currentStockSheet(recipe,ref));});
}

function removeKitchenItem(id) {
  const it = state.pantry.find((x) => x.id === id);
  if (!it) return;
  S.removePantryItem(id);
  toast(`Removed ${it.name}`, { action: 'Undo', onAction: () => { state.pantry.push(it); S.save(); } });
}

function staplesSheet() {
  const have = new Set(K.availableStock(state.pantry).map((p) => p.key));
  const picked = new Set();
  const s = openSheet('', { className: 'tall' });
  const draw = () => {
    s.set(`<h2 class="sheet-title">Quick-add staples</h2>
      <p class="muted small">Tap what you have. You can change amounts and dates later.</p>
      ${Object.entries(K.STAPLES).map(([group, names]) => `<h3 class="results-head">${group}</h3><div class="chips wrap">${names.map((n) => {
        const key = P.normalizeName(n);
        const owned = have.has(key);
        return `<button type="button" class="chip ${picked.has(n) || owned ? 'on' : ''}" data-n="${esc(n)}" data-g="${group}" ${owned ? 'disabled' : ''}>${esc(n)}</button>`;
      }).join('')}</div>`).join('')}
      <button class="btn primary full staples-go" id="stGo" ${picked.size ? '' : 'disabled'}>Add ${picked.size || ''} item${picked.size === 1 ? '' : 's'}</button>`);
    s.el.querySelectorAll('[data-n]').forEach((b) => {
      b.onclick = () => { const n = b.dataset.n; if (picked.has(n)) picked.delete(n); else picked.add(n); draw(); };
    });
    s.el.querySelector('#stGo').onclick = () => {
      const loc = { Pantry: 'pantry', Fridge: 'fridge', Freezer: 'freezer' };
      Object.entries(K.STAPLES).forEach(([group, names]) => {
        const chosen = names.filter((n) => picked.has(n));
        if (chosen.length) S.addPantryText(chosen.join('\n'), loc[group]);
      });
      s.close();
      toast(`Added ${picked.size} item${picked.size === 1 ? '' : 's'} to your kitchen`);
    };
  };
  draw();
}

function kitchenPlanSheet() {
  if (!state.pantry.length) {
    toast('Add what you have in My Kitchen first');
    go('#/kitchen');
    return;
  }
  let days = 5;
  const s = openSheet('', { className: 'tall' });
  const today = new Date();
  today.setHours(0, 0, 0, 0);
  const dayLabel = (i) => (i === 0 ? 'Today' : i === 1 ? 'Tomorrow' : fmtDay(addDays(today, i), { weekday: 'short' }));
  let searching = fetchKitchenRecipes(() => { searching = false; if (s.el.isConnected) draw(); });
  const draw = () => {
    const keepMissing = s.el.querySelector('#kpMissing')?.checked ?? true;
    const picks = K.suggestPlan(kitchenCandidates(), state.pantry, { days, assumeBasics: state.settings.assumeBasics !== false });
    s.set(`<h2 class="sheet-title">Meals from your kitchen</h2>
      <p class="muted small">Dinners use recorded stock within its date on the planned day. Check freshness and quantities before cooking.</p>
      <div class="seg">${[3, 5, 7].map((n) => `<button class="${n === days ? 'on' : ''}" data-days="${n}">${n} days</button>`).join('')}</div>
      ${picks.length ? `<ol class="kplan">${picks.map((m, i) => `<li><span class="kday">${dayLabel(i)}</span>${thumb(m.recipe, 'mini')}<div><strong>${esc(m.recipe.title)}</strong>
        <small>${m.missing.length ? `Missing ${m.missing.length}: ${esc(m.missing.map((l) => P.parseIngredient(l).name).join(', '))}` : 'You have everything'}${m.usesSoon ? ' · uses food to use soon' : ''}</small></div></li>`).join('')}</ol>
        ${picks.some((m) => m.missing.length) ? `<label class="check-row"><input type="checkbox" id="kpMissing" ${keepMissing ? 'checked' : ''}> Add the missing ingredients to my shopping list</label>` : ''}
        <button class="btn primary full" id="kpGo">${icon('calendar')} Add to meal plan</button>`
        : searching ? '<div class="loading center-load"><span class="spinner"></span> Looking for recipes that use what you have…</div>'
          : emptyState('🧺', 'No dinner matches yet', 'Add more of what you have (especially meat, fish or veg), or save a few dinner recipes, and try again.')}`);
    s.el.querySelectorAll('[data-days]').forEach((b) => { b.onclick = () => { days = +b.dataset.days; draw(); }; });
    s.el.querySelector('#kpGo')?.addEventListener('click', () => {
      const addMissing = s.el.querySelector('#kpMissing')?.checked;
      picks.forEach((m, i) => {
        const r = S.getRecipe(m.recipe.id) || S.saveSample(m.recipe);
        S.planAdd(ymd(addDays(today, i)), { recipeId: r.id, meal: 'dinner', servings: r.servings });
        if (addMissing && m.missing.length) S.addLinesToGroceries(m.missing, r);
      });
      s.close();
      toast(`Planned ${picks.length} dinners`, { action: 'View', onAction: () => go('#/plan') });
    });
  };
  draw();
}

// ---------- Views ----------

const VIEWS = {
  recipes() {
    const all = state.recipes;
    const list = sortRecipes(filterRecipes(all, ui.search), ui.sort);
    const initial = (state.settings.name || '').trim()[0];
    const covers = (ids) => ids.slice(0, 4).map((r) => `<span style="--h:${hashHue(r.title)}">${r.image ? `<img src="${esc(r.image)}" alt="" referrerpolicy="no-referrer" onerror="this.remove()">` : ''}<i>${emojiFor(r)}</i></span>`).join('');
    const favs = all.filter((r) => r.favorite);
    const cbs = state.cookbooks.map((c) => {
      const rs = all.filter((r) => (r.cookbookIds || []).includes(c.id));
      return `<a class="cb-card" href="#/cookbook/${c.id}"><div class="cb-cover">${rs.length ? covers(rs) : `<b>${c.emoji || '📒'}</b>`}</div><h4>${c.emoji || ''} ${esc(c.name)}</h4><p>${rs.length} recipe${rs.length === 1 ? '' : 's'}</p></a>`;
    }).join('');
    const sorts = [['recent', 'Recent'], ['az', 'A–Z'], ['quick', 'Quickest'], ['cooked', 'Most cooked']];

    return `
      ${topbar('My Recipes', { eyebrow: greeting(), right: `<a class="avatar" href="#/profile" aria-label="Profile">${initial ? esc(initial.toUpperCase()) : icon('user')}</a>` })}
      <label class="search">${icon('search')}<input id="search" type="search" data-input="search" placeholder="Search recipes, ingredients, tags…" value="${esc(ui.search)}" autocomplete="off"></label>
      ${ui.search ? '' : `
      <section>
        <div class="section-head"><h2>Cookbooks</h2><button class="link-btn" data-action="new-cookbook">${icon('plus')} New</button></div>
        <div class="hscroll">
          <a class="cb-card" href="#/cookbook/all"><div class="cb-cover">${all.length ? covers(all) : '<b>📚</b>'}</div><h4>All recipes</h4><p>${all.length} recipe${all.length === 1 ? '' : 's'}</p></a>
          <a class="cb-card" href="#/cookbook/favorites"><div class="cb-cover">${favs.length ? covers(favs) : '<b>❤️</b>'}</div><h4>❤️ Favorites</h4><p>${favs.length} recipe${favs.length === 1 ? '' : 's'}</p></a>
          ${cbs}
          <button class="cb-card cb-new" data-action="new-cookbook"><div class="cb-cover"><b>${icon('plus')}</b></div><h4>New cookbook</h4><p>Organize your way</p></button>
        </div>
      </section>`}
      <section>
        <div class="section-head"><h2>${ui.search ? `${list.length} result${list.length === 1 ? '' : 's'}` : 'Recently saved'}</h2></div>
        <div class="chips">${sorts.map(([k, l]) => `<button class="chip ${ui.sort === k ? 'on' : ''}" data-action="sort" data-sort="${k}">${l}</button>`).join('')}</div>
        ${list.length ? `<div class="grid">${list.map((r) => recipeCard(r)).join('')}</div>`
          : all.length ? emptyState('🔎', 'No matches', `Nothing matches “${esc(ui.search)}”. Try an ingredient like “chicken”.`)
            : emptyState('📲', 'Save your first recipe', 'Import from Instagram, TikTok, YouTube, any website, a photo, or write your own.', `<button class="btn primary" data-action="import">${icon('plus')} Add a recipe</button>`)}
      </section>`;
  },

  cookbook(id) {
    const special = { all: { name: 'All recipes', emoji: '📚' }, favorites: { name: 'Favorites', emoji: '❤️' } }[id];
    const cb = special || S.getCookbook(id);
    if (!cb) return notFound();
    let list = id === 'all' ? state.recipes : id === 'favorites' ? state.recipes.filter((r) => r.favorite) : state.recipes.filter((r) => (r.cookbookIds || []).includes(id));
    list = sortRecipes(list, ui.sort);
    const right = special ? '' : `<button class="icon-btn" data-action="cookbook-menu" data-id="${id}" aria-label="Cookbook options">${icon('more')}</button>`;
    return `
      ${topbar(`${cb.emoji || ''} ${esc(cb.name)}`, { back: '#/recipes', eyebrow: `${list.length} recipe${list.length === 1 ? '' : 's'}`, right })}
      ${!special ? `<button class="btn soft full" data-action="cookbook-add" data-id="${id}">${icon('plus')} Add recipes</button>` : ''}
      ${list.length ? `<div class="grid">${list.map((r) => recipeCard(r)).join('')}</div>`
        : emptyState(cb.emoji || '📒', 'Nothing here yet', id === 'favorites' ? 'Tap the heart on any recipe to keep it here.' : 'Add recipes to this cookbook to find them faster.')}`;
  },

  recipe(id) {
    const r = S.getRecipe(id);
    if (!r) return notFound();
    return detail(r, { sample: false });
  },

  sample(id) {
    const saved = state.recipes.find((x) => x.sampleId === id);
    if (saved) return detail(saved, { sample: false });
    const r = findSample(id);
    if (r) return detail(r, { sample: true });
    const stub = D.findPreview(id);
    if (!stub) return notFound();
    D.fullPreview(id)
      .then(() => { if (route().name === 'sample') render(); })
      .catch(() => toast('Couldn\'t load that recipe — check your connection'));
    return `${topbar(esc(stub.title), { back: '#/discover' })}<div class="loading center-load"><span class="spinner"></span> Loading recipe…</div>`;
  },

  discover() {
    const q = ui.discoverSearch;
    const inCategory = (r) => ui.discoverCat === 'all'
      || (ui.discoverCat === 'quick' ? totalTime(r) > 0 && totalTime(r) <= 30 : r.categories.includes(ui.discoverCat));
    let list = SAMPLE_RECIPES.filter(inCategory);
    list = filterRecipes(list, q);
    const featured = !q ? SAMPLE_RECIPES[new Date().getDate() % SAMPLE_RECIPES.length] : null;
    const samples = `
      <section>
        <div class="section-head"><h2>From the Forkful kitchen</h2></div>
        <div class="chips scroll">${DISCOVER_CATEGORIES.map((c) => `<button class="chip ${ui.discoverCat === c.id ? 'on' : ''}" data-action="discover-cat" data-cat="${c.id}">${c.label}</button>`).join('')}</div>
        ${list.length ? `<div class="grid">${list.map((r) => recipeCard(r, { sample: true })).join('')}</div>` : emptyState('🥄', 'No ideas found', 'Try another category.')}
      </section>`;
    if (q) {
      return `
        ${topbar('Discover', { eyebrow: 'New picks every week' })}
        <label class="search">${icon('search')}<input id="dsearch" type="search" data-input="discoverSearch" placeholder="Search ideas…" value="${esc(q)}" autocomplete="off"></label>
        <button class="btn soft full web-search-btn" data-action="web-search" data-q="${esc(q)}">${icon('search')} Search recipe websites for “${esc(q)}”</button>
        ${list.length ? `<div class="grid">${list.map((r) => recipeCard(r, { sample: true })).join('')}</div>` : ''}`;
    }
    onMount(mountDiscoverRows);
    return `
      ${topbar('Discover', { eyebrow: 'New picks every week' })}
      <label class="search">${icon('search')}<input id="dsearch" type="search" data-input="discoverSearch" placeholder="Search ideas…" value="${esc(q)}" autocomplete="off"></label>
      <button class="btn soft full web-search-btn" data-action="web-search">${icon('search')} Search Allrecipes &amp; more</button>
      <a class="feature" href="#/sample/${featured.id}">
        ${thumb(featured, 'feature-img')}
        <div class="feature-body"><span class="kicker">${icon('sparkle')} Recipe of the day</span><h2>${esc(featured.title)}</h2><p>${esc(featured.description)}</p>
        <span class="meta">${icon('clock')} ${P.formatMinutes(totalTime(featured))} · ${featured.servings} servings</span></div>
      </a>
      <div class="section-head"><h2>Browse by category</h2><button class="link-btn" data-action="discover-refresh">↻ New picks</button></div>
      ${D.ROWS.map((row) => `<section class="drow" data-row="${row.id}">
        <h3 class="drow-title">${row.emoji} ${esc(row.title)}</h3>
        <div class="hscroll drow-items">${rowCards(row)}</div>
      </section>`).join('')}
      <div class="promo">
        <div><h3>Save recipes from anywhere</h3><p>Share a recipe link and Forkful checks its written recipe. For a saved video clip, the on-device reader can extract readable text and speech.</p></div>
        <button class="btn primary sm" data-action="import">${icon('link')} Import</button>
      </div>
      ${samples}`;
  },

  kitchen() {
    const items = state.pantry;
    const soon = K.useSoon(items);
    const past = items.filter((it) => K.needsDateReview(it));
    const checked = state.groceries.filter((g) => g.checked).length;
    const byLoc = (loc) => items.filter((it) => it.location === loc)
      .sort((a, b) => (K.daysLeft(a.useBy) ?? 9999) - (K.daysLeft(b.useBy) ?? 9999) || a.name.localeCompare(b.name));
    const locSeg = [['auto', 'Auto'], ...K.LOCATIONS.map((l) => [l.id, l.label.split(' ')[0]])]
      .map(([v, l]) => `<button type="button" class="${ui.kitchenLoc === v ? 'on' : ''}" data-action="kitchen-loc" data-loc="${v}">${l}</button>`).join('');
    return `
      ${topbar('My Kitchen', { eyebrow: items.length ? `${items.length} item${items.length === 1 ? '' : 's'}${soon.length ? ` · ${soon.length} to use soon` : ''}` : 'What you have at home', right: `<button class="icon-btn" data-action="kitchen-menu" aria-label="Kitchen options">${icon('more')}</button>` })}
      ${groceryModeSeg('kitchen')}
      <form class="add-bar" data-submit="kitchen-add">
        <input id="kadd" placeholder="Add what you have: 2 lb chicken, milk, eggs" autocomplete="off" enterkeyhint="done">
        <button class="btn primary sm" aria-label="Add">${icon('plus')}</button>
      </form>
      <button class="btn soft full" data-action="receipt-stock">📷 Scan receipt / grocery order</button>
      <div class="seg sm kloc">${locSeg}</div>
      ${items.length ? `
        <div class="kitchen-actions">
          <a class="kaction" href="#/make"><span>🍳</span><strong>What can I make?</strong><small>Recipes from what you have</small></a>
          <button class="kaction" data-action="kitchen-plan"><span>📅</span><strong>Plan my meals</strong><small>A few days from your kitchen</small></button>
          <a class="kaction" href="#/stretch"><span>🫙</span><strong>Stretch & prep</strong><small>${soon.length ? `${soon.length} to use soon` : 'Make food last longer'}</small></a>
        </div>
        ${past.length ? `<section class="ggroup review-group"><h3>⚠️ Review dates <span>${past.length}</span></h3><p class="muted small">Excluded from recipe and prep suggestions. Check the package and storage history; discard unsafe food. Estimates alone do not establish safety.</p><ul>${past.map(kitchenRow).join('')}</ul></section>` : ''}
        ${soon.length ? `<section class="ggroup soon-group"><h3>⏰ Use soon <span>${soon.length}</span></h3><ul>${soon.map(kitchenRow).join('')}</ul></section>` : ''}
        ${K.LOCATIONS.map((l) => { const list = byLoc(l.id); return list.length ? `<section class="ggroup"><h3>${l.emoji} ${l.label} <span>${list.length}</span></h3><ul>${list.map(kitchenRow).join('')}</ul></section>` : ''; }).join('')}`
        : emptyState('🧺', 'What\'s in your kitchen?', 'Add what you have and Forkful will suggest meals, prep projects and ways to make food last.',
          `<div class="stack center-stack"><button class="btn primary" data-action="kitchen-staples">${icon('plus')} Quick-add staples</button>
          ${checked ? `<button class="btn soft" data-action="put-away">${icon('cart')} Put away ${checked} checked groceries</button>` : ''}</div>`)}`;
  },

  make() {
    if (!state.pantry.length) {
      return `${topbar('What can I make?', { back: '#/kitchen' })}${emptyState('🧺', 'Add what you have first', 'Tell Forkful what\'s in your fridge, freezer and pantry and it will find recipes you can make.', '<a class="btn primary" href="#/kitchen">Go to My Kitchen</a>')}`;
    }
    const assumeBasics = state.settings.assumeBasics !== false;
    const searching = fetchKitchenRecipes(() => { if (route().name === 'make') render(); });
    const results = K.whatCanIMake(kitchenCandidates(), state.pantry, { assumeBasics, maxMissing: 5, minScore: 0.3 });
    ui.makeResults = results;
    const card = (m, i) => {
      const r = m.recipe;
      const missingNames = m.missing.map((l) => P.parseIngredient(l).name);
      return `<div class="mcard">
        <a class="mlink" href="${recipeHref(r)}">${thumb(r, 'mini')}<div class="mtext"><strong>${esc(r.title)}</strong>
          <small>Have ${m.have.length} of ${m.total}${m.usesSoon ? ' · uses food to use soon' : ''}</small>
          <div class="mbar"><div class="p" style="width:${Math.round(m.score * 100)}%"></div></div></div></a>
        ${m.missing.length ? `<p class="missing">Missing: ${esc(missingNames.join(', '))}</p>
          <button class="btn soft sm" data-action="add-missing" data-i="${i}">${icon('cart')} Add ${m.missing.length} to shopping list</button>` : '<p class="ready">✓ You have everything</p>'}
      </div>`;
    };
    const groups = [
      ['✅ Ready to cook', results.map((m, i) => [m, i]).filter(([m]) => !m.missing.length)],
      ['🛒 Missing 1–2 things', results.map((m, i) => [m, i]).filter(([m]) => m.missing.length >= 1 && m.missing.length <= 2)],
      ['📝 Missing a few', results.map((m, i) => [m, i]).filter(([m]) => m.missing.length > 2)],
    ];
    const stock = K.availableStock(state.pantry);
    const main = K.useSoon(stock, { within: 5 }).map((it) => it.name);
    stock.filter((it) => P.categorize(it.name) === 'Meat & Seafood').forEach((it) => main.push(it.name));
    stock.forEach((it) => main.push(it.name));
    const ideas = [...new Set(main)].slice(0, 4);
    return `
      ${topbar('What can I make?', { back: '#/kitchen', eyebrow: `Matching ${stock.length} recorded items` })}
      <p class="muted small">Past dates are excluded. Check freshness, storage and quantities before cooking; missing dates are not a safety guarantee.</p>
      ${searching ? '<div class="loading small-load"><span class="spinner"></span> Looking for more recipes that use what you have…</div>' : ''}
      <div class="setting basics"><div><strong>Assume I have the basics</strong><small>Salt, pepper, oil, sugar, spices and baking soda/powder</small></div>
        <button class="switch ${assumeBasics ? 'on' : ''}" role="switch" aria-checked="${assumeBasics}" data-action="toggle-basics"><span></span></button></div>
      ${results.length ? groups.filter(([, l]) => l.length).map(([h, l]) => `<section><div class="section-head"><h2>${h}</h2></div>${l.map(([m, i]) => card(m, i)).join('')}</section>`).join('')
        : emptyState('🤔', 'No close matches yet', 'Save a few more recipes, add more of what you have, or search online below.')}
      <section class="find-more">
        <div class="section-head"><h2>🔎 Find more online</h2></div>
        <p class="muted small">Search cooking websites for recipes using:</p>
        <div class="chips wrap">${ideas.map((n) => `<button class="chip" data-action="web-search" data-q="${esc(n)}">${esc(n)}</button>`).join('')}
          ${ideas.length > 1 ? `<button class="chip on" data-action="web-search" data-q="${esc(ideas.slice(0, 2).join(' '))}">${esc(ideas.slice(0, 2).join(' + '))}</button>` : ''}</div>
      </section>`;
  },

  stretch() {
    if (!state.pantry.length) {
      return `${topbar('Stretch & prep', { back: '#/kitchen' })}${emptyState('🫙', 'Add what you have first', 'Tips and prep projects are built from what\'s in your kitchen.', '<a class="btn primary" href="#/kitchen">Go to My Kitchen</a>')}`;
    }
    const soon = K.useSoon(state.pantry, { within: 4 });
    const past = state.pantry.filter((it) => K.needsDateReview(it));
    const ideas = K.prepIdeas(state.pantry);
    ui.prepIdeas = ideas;
    const soonIds = new Set(soon.map((it) => it.id));
    return `
      ${topbar('Stretch & prep', { back: '#/kitchen', eyebrow: 'Waste less, make it last' })}
      ${past.length ? `<section><div class="section-head"><h2>⚠️ Review dates</h2></div>${past.map((it) => `<div class="tipcard"><div class="tiphead"><strong>${esc(it.name)}</strong>${useBadge(it)}</div><p>Excluded from use and freeze suggestions. Check its storage history and date; discard unsafe food. Freezing does not make unsafe food safe.</p><div class="tipbtns"><button class="btn soft sm" data-action="kitchen-item" data-id="${it.id}">Review item</button><button class="btn ghost sm" data-action="kitchen-remove" data-id="${it.id}">Remove item</button></div></div>`).join('')}</section>` : ''}
      <section>
        <div class="section-head"><h2>⏰ Use it up</h2></div>
        ${soon.length ? soon.map((it) => {
          const tip = K.useItUpTip(it.name);
          return `<div class="tipcard"><div class="tiphead"><strong>${esc(it.name)}</strong>${useBadge(it)}</div><p>${esc(tip.tip)}</p>
            <div class="tipbtns"><button class="btn soft sm" data-action="web-search" data-q="${esc(tip.search)}">${icon('search')} Find recipes</button>
            ${it.location !== 'freezer' ? `<button class="btn ghost sm" data-action="kitchen-freeze" data-id="${it.id}">❄️ Freeze it</button>` : ''}
            <button class="btn ghost sm" data-action="kitchen-remove" data-id="${it.id}">${icon('check')} Used it</button></div></div>`;
        }).join('') : '<div class="all-good">✓ Nothing needs using up right now.</div>'}
      </section>
      <section>
        <div class="section-head"><h2>🥡 Prep projects</h2></div>
        ${ideas.length ? ideas.map((idea, i) => {
          const p = idea.project;
          return `<div class="prepcard"><div class="prephead"><span class="prep-emoji">${p.emoji}</span><div><strong>${esc(p.title)}</strong><small>${esc(p.makes)} · ${esc(p.keeps)}</small></div></div>
            <p>${esc(p.why)}</p>
            <div class="uses">${idea.uses.map((u) => `<span class="${soonIds.has(u.id) ? 'soon' : ''}">${esc(u.name)}</span>`).join('')}</div>
            <details><summary>How to do it</summary><ol>${p.steps.map((st) => `<li>${esc(st)}</li>`).join('')}</ol></details>
            <button class="btn soft sm" data-action="save-project" data-i="${i}">${icon('bookmark')} Save as recipe</button></div>`;
        }).join('') : '<p class="muted">Add a few more things to your kitchen and prep ideas will show up here.</p>'}
      </section>`;
  },

  edit(id) {
    let r;
    if (id === 'new') r = ui.draft || S.emptyRecipe();
    else r = S.getRecipe(id);
    if (!r) return notFound();
    return editForm(r, id === 'new');
  },

  plan() {
    const start = weekStart(ui.weekOffset);
    const end = addDays(start, 6);
    const today = ymd(new Date());
    const days = Array.from({ length: 7 }, (_, i) => addDays(start, i));
    const entries = days.flatMap((d) => state.plan[ymd(d)] || []);
    const recipeCount = entries.filter((e) => e.recipeId && S.getRecipe(e.recipeId)).length;
    const mealOrder = { breakfast: 0, lunch: 1, dinner: 2, snack: 3 };
    const range = `${fmtDay(start, { month: 'short', day: 'numeric' })} – ${fmtDay(end, start.getMonth() === end.getMonth() ? { day: 'numeric' } : { month: 'short', day: 'numeric' })}`;

    const dayCards = days.map((d) => {
      const key = ymd(d);
      const list = [...(state.plan[key] || [])].sort((a, b) => mealOrder[a.meal] - mealOrder[b.meal]);
      const items = list.map((e) => {
        const rec = e.recipeId ? S.getRecipe(e.recipeId) : null;
        const title = rec ? rec.title : e.title || 'Removed recipe';
        const body = `${rec ? thumb(rec, 'mini') : `<div class="thumb mini note-thumb">📝</div>`}<div class="plan-text"><span class="meal-tag ${e.meal}">${e.meal}</span><strong>${esc(title)}</strong>${rec && e.servings ? `<small>${e.servings} ${(rec.fromVideo || rec.linkedRecipe || rec.captionReview || rec.textReview) && !rec.servings ? (e.servings === 1 ? 'batch' : 'batches') : 'servings'}</small>` : ''}</div>`;
        return `<div class="plan-item">${rec ? `<a href="#/recipe/${rec.id}" class="plan-link">${body}</a>` : `<div class="plan-link">${body}</div>`}
          <button class="icon-btn sm" data-action="plan-item-menu" data-date="${key}" data-id="${e.id}" aria-label="Options">${icon('more')}</button></div>`;
      }).join('');
      return `<div class="day ${key === today ? 'today' : ''} ${key < today ? 'past' : ''}">
        <div class="day-head"><div><span class="dow">${fmtDay(d, { weekday: 'long' })}</span><span class="dnum">${fmtDay(d, { month: 'short', day: 'numeric' })}</span></div>
        ${key === today ? '<span class="today-pill">Today</span>' : ''}
        <button class="icon-btn sm add" data-action="plan-add" data-date="${key}" aria-label="Add meal">${icon('plus')}</button></div>
        ${items || `<button class="day-empty" data-action="plan-add" data-date="${key}">Plan a meal</button>`}
      </div>`;
    }).join('');

    return `
      ${topbar('Meal Plan', { eyebrow: `${entries.length} meal${entries.length === 1 ? '' : 's'} planned` })}
      <div class="week-nav">
        <button class="icon-btn" data-action="week" data-d="-1" aria-label="Previous week">${icon('back')}</button>
        <div><strong>${range}</strong>${ui.weekOffset ? `<button class="link-btn" data-action="week" data-d="0">Back to this week</button>` : '<span class="muted">This week</span>'}</div>
        <button class="icon-btn" data-action="week" data-d="1" aria-label="Next week">${icon('fwd')}</button>
      </div>
      <button class="btn soft full" data-action="kitchen-plan">🧺 Suggest meals from my kitchen</button>
      ${recipeCount ? `<button class="btn soft full" data-action="plan-to-groceries">${icon('cart')} Add ${recipeCount} recipe${recipeCount === 1 ? '' : 's'} to grocery list</button>` : ''}
      <div class="days">${dayCards}</div>`;
  },

  groceries() {
    const items = state.groceries;
    const open = items.filter((g) => !g.checked);
    const done = items.filter((g) => g.checked);
    const byRecipe = state.settings.groceryGroup === 'recipe';
    const groups = new Map();
    for (const g of open) {
      const keys = byRecipe ? (g.recipes.length ? g.recipes.map((r) => r.title) : ['Other items']) : [g.aisle || 'Other'];
      for (const k of keys) {
        if (!groups.has(k)) groups.set(k, []);
        groups.get(k).push(g);
      }
    }
    const order = byRecipe ? [...groups.keys()].sort((a, b) => (a === 'Other items') - (b === 'Other items') || a.localeCompare(b)) : P.AISLE_ORDER.filter((a) => groups.has(a));
    const row = (g) => `<li class="gitem ${g.checked ? 'done' : ''}">
      <button class="gcheck" data-action="grocery-toggle" data-id="${g.id}" aria-label="${g.checked ? 'Uncheck' : 'Check'} ${esc(g.name)}">${icon('check')}</button>
      <button class="gtext" data-action="grocery-toggle" data-id="${g.id}"><span class="gname">${P.groceryAmount(g, currentUnits()) ? `<b>${esc(P.groceryAmount(g, currentUnits()))}</b> ` : ''}${esc(g.name)}</span>
      ${!byRecipe && g.recipes.length ? `<small>${esc(g.recipes.map((r) => r.title).join(', '))}</small>` : ''}</button>
      <button class="icon-btn sm ghost" data-action="grocery-remove" data-id="${g.id}" aria-label="Remove">${icon('x')}</button></li>`;
    const pct = items.length ? Math.round((done.length / items.length) * 100) : 0;
    return `
      ${topbar('Groceries', { eyebrow: items.length ? `${open.length} to buy · ${done.length} in cart` : 'Your shopping list', right: items.length ? `<button class="icon-btn" data-action="grocery-menu" aria-label="List options">${icon('more')}</button>` : '' })}
      ${groceryModeSeg('list')}
      ${unitSelector('')}
      <form class="add-bar" data-submit="grocery-add">
        <input id="gadd" placeholder="Add an item, e.g. 2 lemons" autocomplete="off" enterkeyhint="done">
        <button class="btn primary sm" aria-label="Add item">${icon('plus')}</button>
      </form>
      ${items.length ? `
        <div class="progress"><div style="width:${pct}%"></div></div>
        <div class="seg sm"><button class="${!byRecipe ? 'on' : ''}" data-action="grocery-group" data-g="aisle">By aisle</button><button class="${byRecipe ? 'on' : ''}" data-action="grocery-group" data-g="recipe">By recipe</button></div>
        ${order.map((k) => `<section class="ggroup"><h3>${byRecipe ? '🍽️' : P.AISLE_EMOJI[k] || '🛒'} ${esc(k)} <span>${groups.get(k).length}</span></h3><ul>${groups.get(k).map(row).join('')}</ul></section>`).join('')}
        ${!open.length ? `<div class="all-done">🎉 All done! Everything's in the cart.</div>` : ''}
        ${done.length ? `<section class="ggroup done-group"><h3>✅ In cart <span>${done.length}</span><button class="link-btn" data-action="put-away">Put away</button><button class="link-btn" data-action="grocery-clear-checked">Clear</button></h3><ul>${done.map(row).join('')}</ul></section>` : ''}`
        : emptyState('🛒', 'Your list is empty', 'Add ingredients from any recipe or your meal plan. Matching items are combined automatically.', `<a class="btn soft" href="#/plan">${icon('calendar')} Open meal plan</a>`)}`;
  },

  profile() {
    const s = state.settings;
    const cooked = state.recipes.reduce((n, r) => n + (r.cookedCount || 0), 0);
    const wk = weekStart(0);
    const planned = Array.from({ length: 7 }, (_, i) => (state.plan[ymd(addDays(wk, i))] || []).length).reduce((a, b) => a + b, 0);
    const seg = (key, opts) => `<div class="seg">${opts.map(([v, l]) => `<button class="${s[key] === v ? 'on' : ''}" data-action="setting" data-key="${key}" data-value="${v}">${l}</button>`).join('')}</div>`;
    const toggle = (key) => `<button class="switch ${s[key] ? 'on' : ''}" role="switch" aria-checked="${!!s[key]}" data-action="toggle-setting" data-key="${key}"><span></span></button>`;
    return `
      ${topbar('Profile', { back: '#/recipes' })}
      <div class="profile-card">
        <div class="avatar lg">${s.name ? esc(s.name.trim()[0].toUpperCase()) : icon('user')}</div>
        <input id="pname" class="name-input" data-change="name" placeholder="Your name" value="${esc(s.name)}" maxlength="30">
      </div>
      <div class="stats">
        <div><b>${state.recipes.length}</b><span>Recipes</span></div>
        <div><b>${state.cookbooks.length}</b><span>Cookbooks</span></div>
        <div><b>${cooked}</b><span>Times cooked</span></div>
        <div><b>${planned}</b><span>Planned</span></div>
      </div>
      <section class="settings">
        <h2>Preferences</h2>
        <div class="setting"><div><strong>Measurements</strong><small>How ingredient amounts are shown</small></div></div>
        ${seg('units', [['original', 'As written'], ['us', 'US'], ['metric', 'Metric']])}
        <div class="setting"><div><strong>Appearance</strong></div></div>
        ${seg('theme', [['system', 'System'], ['light', 'Light'], ['dark', 'Dark']])}
        <div class="setting"><div><strong>Keep screen on in Cook Mode</strong><small>So your phone doesn't lock mid-recipe</small></div>${toggle('wakeLock')}</div>
        <div class="setting"><div><strong>Video imports</strong><small>Read saved clips locally, or manage your optional developer video connection.</small></div>
          <button class="btn soft sm" data-action="video-settings">Manage</button></div>
        <div class="server-box">
          <div class="setting"><div><strong>Your import server ${s.importServer ? '<span class="ok-pill">On</span>' : ''}</strong>
            <small>${s.importServer ? 'Recipes load through your own server first.' : 'Not set up yet. This is what makes Allrecipes, Instagram and Facebook imports and recipe search work reliably.'}</small></div></div>
          <div class="paste-row">
            <input id="importServer" type="url" inputmode="url" autocapitalize="off" data-change="import-server" placeholder="https://forkful-import.yourname.workers.dev" value="${esc(s.importServer || '')}">
            <button class="btn soft sm" data-action="test-server">Test</button>
          </div>
          <div id="serverStatus"></div>
          <details class="server-guide" ${s.importServer ? '' : 'open'}><summary>How to set it up (free, about 10 minutes)</summary>
            <ol>
              <li>Tap <a href="${DEPLOY_URL}" target="_blank" rel="noopener"><b>Deploy to Cloudflare</b></a>. Sign up or log in (free), connect GitHub when asked, and tap <b>Deploy</b>.</li>
              <li>When it finishes, Cloudflare shows the server's address ending in <b>.workers.dev</b>. Copy it.</li>
              <li>Paste it in the box above and tap <b>Test</b>.</li>
            </ol>
            <p class="muted small">If the button gives you trouble: in Cloudflare go to <b>Workers & Pages → Create → Create Worker</b>, tap <b>Deploy</b>, then <b>Edit code</b>, replace everything with the server code and tap <b>Deploy</b> again.</p>
            <button type="button" class="btn ghost sm" data-action="copy-server-code">${icon('download')} Copy server code</button>
          </details>
        </div>
        <div class="setting"><div><strong>Import helper</strong><small>Uses a public relay to read sites that block direct access. The relay sees the link you import, nothing else.</small></div>${toggle('useProxy')}</div>
      </section>
      <section class="settings">
        <h2>Your data</h2>
        <p class="muted small">Recipes and plans are stored on this device. Backups exclude your Gemini key and video files.</p>
        <button class="row-btn" data-action="export">${icon('download')} Export backup</button>
        <label class="row-btn">${icon('upload')} Import backup<input type="file" accept="application/json,.json" data-change="import-file" hidden></label>
        <button class="row-btn" data-action="install" id="installBtn" ${deferredInstall ? '' : 'hidden'}>${icon('sparkle')} Install app</button>
        <button class="row-btn danger" data-action="reset">${icon('trash')} Reset everything</button>
      </section>
      <p class="about">Forkful · a recipe keeper inspired by ReciMe.<br>Works offline · No account needed.</p>`;
  },
};

function notFound() {
  return `${topbar('Not found', { back: '#/recipes' })}${emptyState('🤷', 'Recipe not found', 'It may have been deleted.', '<a class="btn soft" href="#/recipes">Back to recipes</a>')}`;
}

// ---------- Recipe detail ----------

function detail(r, { sample }) {
  const key = r.id;
  const batch = (r.fromVideo || r.linkedRecipe || r.captionReview || r.textReview) && !r.servings;
  const baseServ = r.servings || 1;
  const serv = ui.servings[key] ?? baseServ;
  const factor = serv / baseServ;
  const units = currentUnits();
  const parsed = r.ingredients.map(P.parseIngredient);
  const have = ui.have[key] || new Set();
  const stockPreview = I.planConsumption(I.recipeNeeds(r,factor), K.availableStock(state.pantry));
  const stockByIndex = new Map(stockPreview.rows.map(row=>[row.index,row]));
  const tab = ui.detailTab;
  const t = totalTime(r);
  const src = r.source || {};

  const ingList = parsed.map((p, i) => {
    if (p.isHeader) return `<li class="ing-head">${esc(p.name)}</li>`;
    const d = P.displayIngredient(p, factor, units);
    const balance = stockByIndex.get(i);
    const stockHint = balance?.allocations?.length ? balance.allocations.map(a=>`${I.amountText(a.after,a.unit)} left after cooking${a.labelBased ? ' (label estimate)' : ''}`).join(' · ') : balance?.status === 'review' && state.pantry.length ? 'Check amount in My Kitchen' : '';
    return `<li class="ing ${have.has(i) ? 'have' : ''}" data-action="toggle-have" data-key="${key}" data-i="${i}">
      <span class="tick">${icon('check')}</span><span class="ing-text">${d.amount ? `<b>${esc(d.amount)}</b> ` : ''}${esc(d.name)}${d.note ? `<span class="note">, ${esc(d.note)}</span>` : ''}${stockHint ? `<small class="stock-hint">${esc(stockHint)}</small>` : ''}</span></li>`;
  }).join('');

  let stepN = 0;
  const steps = r.instructions.map((s) => {
    if (P.isHeaderLine(s) && s.trim().startsWith('#')) return `<li class="step-head">${esc(P.headerText(s))}</li>`;
    stepN++;
    return `<li class="step"><span class="step-n">${stepN}</span><p>${stepHtml(s, units, r.title)}</p></li>`;
  }).join('');

  const nut = r.nutrition && r.nutrition.calories ? { ...r.nutrition, estimated: false } : batch ? null : P.estimateNutrition(r.ingredients, baseServ);
  const nutHtml = nut ? (() => {
    const kcal = (nut.protein || 0) * 4 + (nut.carbs || 0) * 4 + (nut.fat || 0) * 9 || 1;
    const bar = (label, g, mult, cls) => `<div class="macro"><div class="macro-top"><span>${label}</span><b>${g ?? '–'} g</b></div><div class="mbar"><div class="${cls}" style="width:${Math.round((((g || 0) * mult) / kcal) * 100)}%"></div></div></div>`;
    return `<div class="nutrition">
      <div class="kcal"><b>${nut.calories}</b><span>calories per serving</span></div>
      ${bar('Protein', nut.protein, 4, 'p')}${bar('Carbs', nut.carbs, 4, 'c')}${bar('Fat', nut.fat, 9, 'f')}
      <p class="muted small">${nut.estimated ? 'Estimated from the ingredient list — actual values vary by brand and portion.' : 'Nutrition provided by the recipe source.'}</p></div>`;
  })() : emptyState('🥦', 'No nutrition info', batch ? 'Add a serving count to estimate nutrition per serving.' : 'We couldn\'t recognise enough ingredients to estimate this one.');

  const tabs = [['ingredients', `Ingredients`], ['steps', 'Steps'], ['nutrition', 'Nutrition'], ...(sample ? [] : [['notes', 'Notes']])];
  const tabBody = {
    ingredients: `
      <div class="ing-tools">
        <div class="stepper"><button data-action="serv" data-key="${key}" data-d="-1" aria-label="${batch ? 'Fewer batches' : 'Fewer servings'}">${icon('minus')}</button><span><b>${serv}</b> ${batch ? (serv === 1 ? 'batch' : 'batches') : (serv === 1 ? 'serving' : 'servings')}</span><button data-action="serv" data-key="${key}" data-d="1" aria-label="${batch ? 'More batches' : 'More servings'}">${icon('plus')}</button></div>
        ${unitSelector()}
      </div>
      ${parsed.length ? `<ul class="ings">${ingList}</ul>
      ${sample ? '' : `<p class="muted small center">Tap what you already have — we'll add the rest.</p>
      <button class="btn soft full" data-action="to-groceries" data-id="${r.id}">${icon('cart')} Add ${Math.max(0, parsed.filter((p, i) => !p.isHeader && !have.has(i)).length)} to grocery list</button>`}`
        : emptyState('🧺', 'No ingredients yet', 'Edit the recipe to add some.')}`,
    steps: steps ? `<ol class="steps">${steps}</ol>` : emptyState('👩‍🍳', 'No steps yet', 'Edit the recipe to add instructions.'),
    nutrition: nutHtml,
    notes: `<label class="field"><span>Your notes</span><textarea id="notes" rows="5" data-change="notes" data-id="${r.id}" placeholder="Swaps, tweaks, what the family thought…">${esc(r.notes || '')}</textarea></label>
      <div class="cook-log">${icon('flame')} Cooked ${r.cookedCount || 0} time${r.cookedCount === 1 ? '' : 's'}${r.lastCooked ? ` · last on ${fmtDay(new Date(r.lastCooked), { month: 'short', day: 'numeric' })}` : ''}</div>
      `,
  }[tab] || '';

  const stars = [1, 2, 3, 4, 5].map((n) => `<button class="star ${n <= (r.rating || 0) ? 'on' : ''}" ${sample ? 'disabled' : `data-action="rate" data-id="${r.id}" data-n="${n}"`} aria-label="${n} star">${icon('star')}</button>`).join('');

  return `
    <div class="hero">
      ${thumb(r, 'hero-img')}
      <div class="hero-bar">
        <button class="icon-btn glass" data-action="back" data-fallback="${sample ? '#/discover' : '#/recipes'}" aria-label="Back">${icon('back')}</button>
        <div class="hero-actions">
          ${sample ? '' : `<button class="icon-btn glass ${r.favorite ? 'fav' : ''}" data-action="fav" data-id="${r.id}" aria-label="Favorite">${icon('heart')}</button>`}
          <button class="icon-btn glass" data-action="share" data-id="${r.id}" data-sample="${sample ? 1 : ''}" aria-label="Share">${icon('share')}</button>
          ${sample ? '' : `<button class="icon-btn glass" data-action="recipe-menu" data-id="${r.id}" aria-label="More">${icon('more')}</button>`}
        </div>
      </div>
    </div>
    <article class="detail">
      ${r.needsReview ? `<div class="review-banner">${icon('sparkle')}<div><strong>Imported!</strong> Give it a quick check.</div><a class="btn sm primary" href="#/edit/${r.id}">Review</a><button class="icon-btn sm ghost" data-action="dismiss-review" data-id="${r.id}" aria-label="Dismiss">${icon('x')}</button></div>` : ''}
      ${sourceLabel(r) ? `<div class="source">${src.url ? `<a href="${esc(src.url)}" target="_blank" rel="noopener">${icon('link')} ${esc(sourceLabel(r))}${src.name && src.platform !== 'web' && !src.name.includes('.') && src.name !== sourceLabel(r) ? ` · ${esc(src.name)}` : ''}</a>` : `<span>${esc(sourceLabel(r))}</span>`}</div>` : ''}
      <h1 class="detail-title">${esc(r.title)}</h1>
      <div class="stars">${stars}</div>
      ${r.description ? `<p class="desc">${esc(r.description)}</p>` : ''}
      ${r.tags?.length ? `<div class="tags">${r.tags.map((x) => `<button class="tag" data-action="tag-search" data-tag="${esc(x)}">#${esc(x)}</button>`).join('')}</div>` : ''}
      ${r.transcriptDraft ? '<p class="muted small">Spoken transcript draft · check uncertain amounts and times against the source.</p>' : ''}
      ${r.yieldText ? `<p class="muted small">Source yield: ${esc(r.yieldText)}</p>` : ''}
      ${r.savedLinkOnly ? `<div class="video-review"><strong>Saved link only</strong><p>The recipe hasn't been recovered. Open the source above or edit this entry to add ingredients and steps.</p><a class="btn soft full" href="#/edit/${r.id}">Add recipe details</a></div>` : ''}
      <div class="facts">
        <div><span>Prep</span><b>${r.prepTime ? P.formatMinutes(r.prepTime) : '–'}</b></div>
        <div><span>Cook</span><b>${r.cookTime ? P.formatMinutes(r.cookTime) : '–'}</b></div>
        <div><span>Total</span><b>${t ? P.formatMinutes(t) : '–'}</b></div>
        <div><span>${batch ? 'Batch' : 'Serves'}</span><b>${batch ? '1' : baseServ}</b></div>
      </div>
      ${r.savedLinkOnly ? '' : `<div class="cta">
        ${sample ? `<button class="btn primary" data-action="save-sample" data-id="${r.id}" data-open="1">${icon('bookmark')} Save recipe</button>` : ''}
        <button class="btn ${sample ? 'soft' : 'primary'}" data-action="cook" data-id="${r.id}" data-sample="${sample ? 1 : ''}" ${r.instructions.length ? '' : 'disabled'}>${icon('play')} Start cooking</button>
        <button class="btn soft" data-action="ready-by" data-id="${esc(r.id)}">${icon('timer')} Ready by${r.schedule?.active && r.schedule.ready > Date.now() ? ' · ' + esc(mealTime(r.schedule.ready)) : ''}</button>
        ${sample ? '' : `<div class="cta-row">
          <button class="btn soft" data-action="plan-recipe" data-id="${r.id}">${icon('calendar')} Plan</button>
          <button class="btn soft" data-action="to-groceries" data-id="${r.id}">${icon('cart')} Shop</button>
          <button class="btn soft" data-action="recipe-cookbooks" data-id="${r.id}">${icon('folder')} Save to</button>
        </div>`}
      </div>
      ${sample ? '' : `<button class="btn soft full" data-action="mark-cooked" data-id="${r.id}">${icon('check')} I made this · update kitchen</button>`}`}
      <div class="tabs" role="tablist">${tabs.map(([k, l]) => `<button role="tab" aria-selected="${tab === k}" class="${tab === k ? 'on' : ''}" data-action="detail-tab" data-tab="${k}">${l}</button>`).join('')}</div>
      <div class="tab-body">${tabBody}</div>
    </article>`;
}

function stepHtml(text, units, recipeTitle = '') {
  const t = P.convertTemperatures(text, units);
  const timers = P.findTimers(t);
  let out = '';
  let pos = 0;
  for (const m of timers) {
    out += esc(t.slice(pos, m.index));
    out += `<button class="timer-chip" data-action="timer" data-seconds="${m.seconds}" data-label="${esc(m.label)}" data-recipe="${esc(recipeTitle)}">${icon('timer')}${esc(m.label)}</button>`;
    pos = m.index + m.length;
  }
  return out + esc(t.slice(pos));
}

// ---------- Edit form ----------

function editForm(r, isNew) {
  const cbIds = new Set(r.cookbookIds || []);
  return `
    <form class="edit" data-submit="save-recipe" data-id="${isNew ? '' : r.id}">
      <header class="topbar sticky">
        <button type="button" class="btn ghost sm" data-action="back" data-fallback="${isNew ? '#/recipes' : `#/recipe/${r.id}`}">Cancel</button>
        <div class="topbar-title center"><h1 class="sm">${isNew ? (ui.draft ? 'Review recipe' : 'New recipe') : 'Edit recipe'}</h1></div>
        <button class="btn primary sm">Save</button>
      </header>
      ${r.textReview && isNew ? `<div class="video-review"><strong>${r.fileReview ? 'Recipe file · review before saving' : r.transcriptDraft ? 'Spoken transcript draft' : 'Pasted recipe draft'}</strong><p>Review ingredients, quantities and instructions before saving. Missing amounts and cooking details are not guessed.</p>${r.servings ? '' : '<p>People served is unknown. Leave Servings blank to save one batch.</p>'}</div>` : ''}
      ${r.captionReview && isNew ? `<div class="video-review"><strong>Written description draft</strong><p>Review the ingredients, quantities and instructions recovered from the creator’s description. The video itself was not analyzed. Fill any missing details before cooking.</p>${r.servings ? '' : '<p>Serving count unknown. Leave blank to save one batch.</p>'}</div>` : ''}
      ${r.linkedRecipe && isNew ? `<div class="video-review"><strong>Creator-linked written recipe</strong><p>This is from the creator’s recipe page, not video analysis. Review the recipe before saving.</p>${r.servings ? '' : '<p>Serving count unknown. Leave blank to save one batch.</p>'}</div>` : ''}
      ${r.fromVideo && isNew ? `<div class="video-review">
        <strong>${icon('play')} ${r.localVideo ? 'Local clip draft (text and speech)' : 'Recipe from video'}</strong>
        <p>Check quantities, times and temperatures before cooking. Quick cuts can hide details.</p>
        ${r.localVideo && Array.isArray(r.localVideoChecks) && r.localVideoChecks.length ? `<strong>Check these details before saving</strong><ul class="video-checks">${r.localVideoChecks.map(check=>`<li>${esc(check)}</li>`).join('')}</ul>` : ''}
        ${r.notes ? (r.localVideo ? `<details><summary>Show source evidence</summary><p>${esc(r.notes)}</p></details>` : `<p>${esc(r.notes)}</p>`) : ''}
        ${r.servings ? '' : '<p>Serving count unknown. Leave it blank to save one batch.</p>'}
      </div>` : ''}
      <div class="photo-edit">
        <div id="photoPreview">${thumb(r, 'edit-img')}</div>
        <input type="hidden" name="image" value="${esc(r.image || '')}">
        <div class="photo-actions">
          <label class="btn soft sm">${icon('camera')} ${r.image ? 'Change photo' : 'Add photo'}<input type="file" accept="image/*" data-change="photo" hidden></label>
          <button type="button" class="btn ghost sm" data-action="photo-remove" ${r.image ? '' : 'hidden'}>Remove</button>
        </div>
      </div>
      <label class="field"><span>Title</span><input name="title" required maxlength="120" value="${esc(r.title)}" placeholder="e.g. Grandma's lasagna"></label>
      <label class="field"><span>Description</span><textarea name="description" rows="2" placeholder="What makes it great?">${esc(r.description || '')}</textarea></label>
      ${r.yieldText ? `<label class="field"><span>Source yield <small>as written, not necessarily people served</small></span><input name="yieldText" maxlength="200" value="${esc(r.yieldText)}"></label>` : ''}
      <div class="row3">
        <label class="field"><span>Servings</span><input name="servings" type="number" min="1" max="100" inputmode="numeric" value="${esc(r.servings || '')}"></label>
        <label class="field"><span>Prep (min)</span><input name="prepTime" type="number" min="0" inputmode="numeric" value="${esc(r.prepTime ?? '')}"></label>
        <label class="field"><span>Cook (min)</span><input name="cookTime" type="number" min="0" inputmode="numeric" value="${esc(r.cookTime ?? '')}"></label>
      </div>
      <label class="field"><span>Ingredients <small>one per line · start a line with # for a section</small></span>
        <textarea name="ingredients" rows="9" placeholder="2 cups flour&#10;1 tsp salt&#10;# For the glaze&#10;1 cup powdered sugar">${esc(r.ingredients.join('\n'))}</textarea></label>
      <label class="field"><span>Steps <small>one per line</small></span>
        <textarea name="instructions" rows="9" placeholder="Preheat the oven to 350°F.&#10;Mix the dry ingredients…">${esc(r.instructions.join('\n'))}</textarea></label>
      <label class="field"><span>Tags <small>comma separated</small></span><input name="tags" value="${esc((r.tags || []).join(', '))}" placeholder="dinner, vegetarian"></label>
      ${state.cookbooks.length ? `<div class="field"><span>Cookbooks</span><div class="chips wrap" id="cbChips">${state.cookbooks.map((c) => `<button type="button" class="chip ${cbIds.has(c.id) ? 'on' : ''}" data-action="edit-cb" data-id="${c.id}">${c.emoji || ''} ${esc(c.name)}</button>`).join('')}</div></div>` : ''}
      <label class="field"><span>Source link</span><input name="sourceUrl" type="url" inputmode="url" value="${esc(r.source?.url || '')}" placeholder="https://"></label>
      <label class="field"><span>Notes</span><textarea name="notes" rows="3">${esc(r.notes || '')}</textarea></label>
      ${isNew ? '' : `<button type="button" class="row-btn danger" data-action="delete-recipe" data-id="${r.id}">${icon('trash')} Delete recipe</button>`}
    </form>`;
}

function collectForm(form, base) {
  const fd = new FormData(form);
  const lines = (v) => String(v || '').split('\n').map((l) => l.trim()).filter(Boolean)
    .map((l) => (/^#\s*/.test(l) ? `## ${l.replace(/^#+\s*/, '')}` : l));
  const num = (v) => (v === '' || v == null ? null : Math.max(0, Math.round(+v)) || null);
  const url = String(fd.get('sourceUrl') || '').trim();
  const cookbookIds = [...form.querySelectorAll('#cbChips .chip.on')].map((b) => b.dataset.id);
  const platform = url ? (base.source?.url === url ? base.source.platform : P.platformFromUrl(url)) : base.source?.platform || '';
  return {
    ...base,
    title: String(fd.get('title')).trim(),
    description: String(fd.get('description') || '').trim(),
    image: String(fd.get('image') || ''),
    servings: num(fd.get('servings')) || ((base.fromVideo || base.linkedRecipe || base.captionReview || base.textReview) ? null : 1),
    prepTime: num(fd.get('prepTime')),
    cookTime: num(fd.get('cookTime')),
    ingredients: lines(fd.get('ingredients')),
    instructions: lines(fd.get('instructions')),
    tags: String(fd.get('tags') || '').split(',').map((t) => t.trim().replace(/^#/, '').toLowerCase()).filter(Boolean),
    cookbookIds,
    notes: String(fd.get('notes') || '').trim(),
    yieldText: String(fd.get('yieldText') ?? base.yieldText ?? '').trim(),
    savedLinkOnly: !!base.savedLinkOnly && !(lines(fd.get('ingredients')).length && lines(fd.get('instructions')).length),
    source: { ...(base.source || {}), url, platform, name: url && base.source?.url !== url ? P.hostFromUrl(url) : base.source?.name || '' },
    needsReview: false,
  };
}

// ---------- Import ----------

function importSheet(mode = 'menu', prefill = {}) {
  const life = new AbortController();
  let videoSession;
  const s = openSheet('', { className: 'import-sheet', onClose: () => {
    life.abort();
    videoSession?.abort();
  } });
  const menu = () => {
    videoSession?.abort();
    s.set(`
      <h2 class="sheet-title">Add a recipe</h2>
      ${navigator.clipboard?.readText ? `<button class="btn primary full paste-smart" id="smartPaste">${icon('sparkle')} Paste what you copied</button>
      <p class="muted small center paste-hint">Works with a copied link or a copied caption.</p>` : ''}
      <div class="import-options">
        <button class="import-opt" data-mode="link"><span class="io-ic">${icon('link')}</span><span><strong>Paste a link</strong><small>YouTube Shorts, TikTok, Facebook, Instagram or recipe sites</small></span>${icon('fwd')}</button>
        <button class="import-opt" data-mode="video"><span class="io-ic">${icon('play')}</span><span><strong>Analyze video</strong><small>Saved clips: read on-screen text and speech privately</small></span>${icon('fwd')}</button>
        <button class="import-opt" data-mode="search"><span class="io-ic">${icon('search')}</span><span><strong>Search recipes</strong><small>Recipes from cooking websites, saved in one tap</small></span>${icon('fwd')}</button>
        <button class="import-opt" data-mode="scan"><span class="io-ic">${icon('camera')}</span><span><strong>Scan a screenshot or photo</strong><small>Best for Instagram & Facebook: screenshot the caption</small></span>${icon('fwd')}</button>
        <button class="import-opt" data-mode="text"><span class="io-ic">${icon('text')}</span><span><strong>Paste text</strong><small>A caption, a message from a friend, your notes</small></span>${icon('fwd')}</button>
        <button class="import-opt" data-mode="file"><span class="io-ic">${icon('upload')}</span><span><strong>Import recipe file</strong><small>Add one recipe with its photo; keep all your saved recipes</small></span>${icon('fwd')}</button>
        <button class="import-opt" data-mode="manual"><span class="io-ic">${icon('edit')}</span><span><strong>Write from scratch</strong><small>Type in your own creation</small></span>${icon('fwd')}</button>
      </div>`);
    s.el.querySelectorAll('.import-opt').forEach((b) => { b.onclick = () => show(b.dataset.mode); });
    s.el.querySelector('#smartPaste')?.addEventListener('click', async () => {
      let clip = '';
      try { clip = (await navigator.clipboard.readText()).trim(); } catch { /* blocked */ }
      if (!clip) { toast('Nothing to paste — copy a link or caption first'); return; }
      const url = clip.match(/https?:\/\/\S+/)?.[0];
      // A short text with a link is a shared link; a long text is a caption (even if it has a link in it).
      const watch = videoLink(clip);
      if (watch && !P.sharedRecipeIsText(clip)) link(watch, true);
      else if (url && !P.sharedRecipeIsText(clip)) link(url, true);
      else text(clip);
    });
  };

  const backBtn = `<button type="button" class="link-btn back-link" data-back>${icon('back')} Back</button>`;
  const bindBack = () => { const b = s.el.querySelector('[data-back]'); if (b) b.onclick = menu; };

  const finishImport = (data, extra = {}) => {
    const saved = S.saveRecipe({ ...S.emptyRecipe(), ...data, servings: data.servings || 2, ...extra, needsReview: true });
    s.close();
    ui.detailTab = 'ingredients';
    go(`#/recipe/${saved.id}`);
    toast('Recipe saved 🎉');
  };

  const video = (options = {}) => {
    videoSession?.abort();
    videoSession = new AbortController();
    videoPanel({
      sheet: s, icon, esc, signal: videoSession.signal, back: menu, ...options,
      readDescription: (url) => link(url, true),
      review: (data) => {
        ui.draft = { ...S.emptyRecipe(), ...data };
        ui.detailTab = 'ingredients';
        s.close();
        go('#/edit/new');
      },
    });
  };

  const link = (value = '', autostart = false) => {
    videoSession?.abort();
    s.set(`${backBtn}
      <h2 class="sheet-title">Import from a link</h2>
      <form id="linkForm" class="stack">
        <div class="paste-row"><input id="linkInput" type="text" inputmode="url" autocapitalize="off" autocorrect="off" spellcheck="false" placeholder="Paste a YouTube Short or recipe link" value="${esc(value)}" required>
        ${navigator.clipboard?.readText ? `<button type="button" class="btn ghost sm" id="pasteBtn">Paste</button>` : ''}</div>
        <div class="platforms"><span>YouTube Shorts</span><span>TikTok</span><span>Facebook</span><span>Instagram</span><span>Pinterest</span><span>Blogs & sites</span></div>
        <p class="video-hint">For YouTube links, Forkful checks the creator’s description and linked recipe first. Nothing is sent to Gemini automatically.</p>
        <button type="button" class="link-btn" id="openVideo">${icon('play')} Read a saved video clip</button>
        <div id="linkStatus"></div>
        <button class="btn primary full" id="linkGo">${icon('sparkle')} Import recipe</button>
      </form>`);
    bindBack();
    const input = s.el.querySelector('#linkInput');
    const status = s.el.querySelector('#linkStatus');
    const btn = s.el.querySelector('#linkGo');
    let attempt = 0;
    const active = (id) => id === attempt && !life.signal.aborted && s.el.contains(btn);
    s.el.querySelector('#openVideo').onclick = () => video({ url: videoLink(input.value) });
    s.el.querySelector('#pasteBtn')?.addEventListener('click', async () => {
      try { input.value = (await navigator.clipboard.readText()).trim(); input.oninput(); } catch { toast('Clipboard access was blocked — long-press to paste'); }
    });
    s.el.querySelector('#linkForm').onsubmit = async (e) => {
      e.preventDefault();
      if (btn.disabled) return;
      btn.disabled = true;
      const id = ++attempt;
      const target = input.value;
      const watch = videoLink(target);
      if (!active(id)) return;
      status.innerHTML = `<div class="loading"><span class="spinner"></span> ${watch ? 'Checking the written description…' : 'Finding the recipe…'}</div>`;
      try {
        const data = await importFromUrl(watch || target, { useProxy: state.settings.useProxy !== false, server: state.settings.importServer || '' });
        if (active(id)) {
          if (data.linkedRecipe || data.captionReview) {
            ui.draft = { ...S.emptyRecipe(), ...data };
            ui.detailTab = 'ingredients';
            s.close();
            go('#/edit/new');
          } else finishImport(data);
        }
      } catch (err) {
        if (!active(id)) return;
        btn.disabled = false;
        const partial = err instanceof ImportError ? err.partial : {};
        const social = ['instagram', 'facebook', 'youtube'].includes(partial.source?.platform);
        const log = partial.log || [];
        status.innerHTML = `<div class="error">${esc(err.message || 'Import failed')}</div>
          <div class="stack">
            ${watch && partial.title ? `<strong>Found: ${esc(partial.title)}</strong>` : ''}
            ${watch ? `<button type="button" class="btn soft full" id="saveShortLink">${icon('bookmark')} Save this Short for later</button>` : ''}
            ${social || partial.source?.platform === 'tiktok' ? `<button type="button" class="btn primary full" id="toVideo">${icon('play')} Choose a saved video file</button>` : ''}
            ${watch ? '<p class="muted small">YouTube shared a link, not the actual video file. Choose a clip you have access to for private, on-device text and speech reading.</p><button type="button" class="btn ghost full" id="toCloud">Optional Gemini analysis (developer)</button>' : ''}
            ${partial.caption ? `<button type="button" class="btn soft full" id="toCaption">${icon('text')} ${watch ? 'Review recovered description' : 'Use the caption we found'}</button>` : ''}
            ${social ? `<button type="button" class="btn soft full" id="toScan">${icon('camera')} Scan a screenshot of the caption</button>
            <p class="muted small">Open the post or Short, expand its description, then copy the recipe or scan a screenshot of the written instructions.</p>` : ''}
            <button type="button" class="btn ${social || partial.caption ? 'soft' : 'primary'} full" id="toSearch">${icon('search')} ${watch ? 'Search for a similar written recipe' : 'Find a matching recipe'}</button>
            ${partial.caption ? '' : `<button type="button" class="btn soft full" id="toText">${icon('text')} Paste the caption instead</button>`}
            ${log.length ? `<details class="import-log"><summary>Details</summary><ol>${log.map((l) => `<li>${esc(l)}</li>`).join('')}</ol>
              <button type="button" class="btn ghost sm" id="copyLog">Copy details</button></details>` : ''}
          </div>`;
        btn.hidden = true;
        const origin = partial.source?.url || input.value;
        const extra = { source: partial.source, image: partial.image || '', title: partial.title || '' };
        s.el.querySelector('#saveShortLink')?.addEventListener('click', () => {
          const existing = state.recipes.find(r => r.savedLinkOnly && videoLink(r.source?.url) === watch);
          const saved = existing || S.saveRecipe({ ...S.emptyRecipe(), title: partial.title || 'Saved YouTube Short',
            source: { url: watch, platform: 'youtube', name: partial.source?.name || 'YouTube' },
            servings: null, textReview: true, savedLinkOnly: true, notes: 'Saved for later; the video recipe was not recovered.' });
          s.close();
          go(`#/recipe/${saved.id}`);
          toast('Short saved for later');
        });
        s.el.querySelector('#toVideo')?.addEventListener('click', () => video({ url: watch }));
        s.el.querySelector('#toCloud')?.addEventListener('click', () => video({ url: watch, cloud: true }));
        s.el.querySelector('#toSearch').onclick = () => search(partial.query || partial.title || '', origin);
        s.el.querySelector('#toText')?.addEventListener('click', () => text('', extra));
        s.el.querySelector('#toCaption')?.addEventListener('click', () => {
          if (!watch) return text(partial.caption, extra);
          const parsed = P.parseYouTubeCaption(partial.caption, partial.title || '');
          ui.draft = { ...S.emptyRecipe(), ...parsed, ...extra, title: partial.title || parsed.title || 'Recipe from Short',
            servings: parsed.servings || null, captionReview: true,
            notes: [parsed.notes, 'Incomplete written description; video not analyzed.'].filter(Boolean).join('\n') };
          s.close();
          go('#/edit/new');
        });
        s.el.querySelector('#toScan')?.addEventListener('click', () => scan(null, extra));
        s.el.querySelector('#copyLog')?.addEventListener('click', async () => {
          const report = [`Link: ${origin}`, `Error: ${err.message}`, ...log.map((l, i) => `${i + 1}. ${l}`)].join('\n');
          try { await navigator.clipboard.writeText(report); toast('Details copied'); } catch { toast('Couldn\'t copy — take a screenshot instead'); }
        });
      }
    };
    input.oninput = () => { attempt++; btn.disabled = false; btn.hidden = false; status.textContent = ''; };
    if (!value) setTimeout(() => input.focus(), 250);
    else if (autostart) s.el.querySelector('#linkForm').requestSubmit();
  };

  // Recipe search: real recipe websites (each loads in the background; one tap saves it)
  // plus a small database of classics. Also offered when a link can't be read, so the
  // person can pick the one whose photo looks like the post they saw.
  const search = (query = '', originUrl = '') => {
    const server = state.settings.importServer || '';
    const useProxy = state.settings.useProxy !== false;
    s.set(`${backBtn}
      <h2 class="sheet-title">Find a recipe</h2>
      <form id="searchForm" class="paste-row">
        <input id="searchInput" type="search" placeholder="e.g. chicken alfredo" value="${esc(query)}" autocomplete="off" enterkeyhint="search">
        <button class="btn primary sm" aria-label="Search">${icon('search')}</button>
      </form>
      ${server ? '' : `<p class="muted small search-tip">Tip: set up your import server in Profile and more sites will load, faster.</p>`}
      <div class="chips wrap" role="group" aria-label="Recipe source">
        ${[['', 'All sites'], ...Object.entries(RECIPE_SITES)].map(([site, name]) =>
          `<button type="button" class="chip ${site ? '' : 'on'}" data-site="${site}" aria-pressed="${!site}">${name}</button>`).join('')}
      </div>
      <div id="webResults"></div>
      <div id="dbResults"></div>
      <div class="web-fallback">
        <p class="muted small"><strong>Found a recipe somewhere else?</strong> On the recipe page in Chrome, tap <b>Share → Forkful</b> and it's saved for you. Or paste its link here:</p>
        <form id="foundForm" class="paste-row">
          <input id="foundInput" type="text" inputmode="url" autocapitalize="off" autocorrect="off" spellcheck="false" placeholder="Paste a recipe link">
          <button class="btn primary sm">Import</button>
        </form>
        <a class="link-btn" id="webSearch" target="_blank" rel="noopener">${icon('search')} Search Google instead</a>
      </div>`);
    bindBack();
    const input = s.el.querySelector('#searchInput');
    const web = s.el.querySelector('#webResults');
    const db = s.el.querySelector('#dbResults');
    const google = s.el.querySelector('#webSearch');
    let site = '';
    const syncGoogle = () => {
      google.href = webSearchUrl(input.value.trim() || 'dinner', site);
      google.textContent = site ? `Search ${RECIPE_SITES[site]} via Google ↗` : 'Search Google instead ↗';
    };
    input.addEventListener('input', syncGoogle);
    syncGoogle();
    const extra = originUrl ? { notes: `Matched from: ${originUrl}` } : {};
    const fmtCount = (n) => (n >= 1000 ? `${Math.round(n / 100) / 10}k` : String(n));
    let seq = 0;

    const run = async () => {
      const q = input.value.trim();
      if (!q) { input.focus(); return; }
      input.blur();
      const mine = ++seq;
      web.innerHTML = `<div class="loading"><span class="spinner"></span> Searching recipe websites…</div>`;
      db.innerHTML = '';

      if (!site) searchRecipes(q).then((found) => {
        if (mine !== seq || !found.length) return;
        db.innerHTML = `<h3 class="results-head">Classic recipes</h3><div class="result-grid">${found.slice(0, 6).map((r, i) => `<button type="button" class="result" data-d="${i}">
          ${thumb(r)}<span><strong>${esc(r.title)}</strong><small>${esc(r.description)}</small></span></button>`).join('')}</div>`;
        db.querySelectorAll('[data-d]').forEach((b) => { b.onclick = () => finishImport(found[+b.dataset.d], extra); });
      }).catch(() => {});

      let list = [];
      const loaded = [];
      const leftover = () => {
        if (mine !== seq || web.querySelector('[data-w]')) return;
        web.innerHTML = `<p class="muted small center">Couldn't open any recipe websites for “${esc(q)}”${server ? '' : ' — the free relays may be busy. Try again in a minute, or set up your import server in Profile'}.</p>`;
      };
      try {
        await searchWeb(q, {
          site,
          useProxy,
          server,
          onResults: (results) => {
            if (mine !== seq) return;
            list = results;
            if (!results.length) { leftover(); return; }
            web.innerHTML = `<h3 class="results-head">From recipe websites</h3><div class="result-grid">${results.map((r, i) => `<button type="button" class="result loading" data-w="${i}">
              <div class="thumb skeleton"></div><span><strong>${esc(r.title)}</strong><small>${esc(r.site)}</small></span></button>`).join('')}</div>`;
            web.querySelectorAll('[data-w]').forEach((b) => {
              b.onclick = () => {
                const i = +b.dataset.w;
                if (loaded[i]) finishImport(loaded[i], extra);
                else link(list[i].url, true);
              };
            });
          },
          onRecipe: (i, recipe) => {
            if (mine !== seq) return;
            const b = web.querySelector(`[data-w="${i}"]`);
            if (!b) return;
            if (!recipe) {
              b.classList.remove('loading');
              b.querySelector('.thumb')?.remove();
              b.querySelector('small').textContent = list[i].site + ' · Open website ↗';
              b.onclick = () => window.open(list[i].url, '_blank', 'noopener,noreferrer');
              return;
            }
            loaded[i] = recipe;
            const t = (recipe.prepTime || 0) + (recipe.cookTime || 0);
            const meta = [
              recipe.sourceRating ? `★ ${recipe.sourceRating}${recipe.sourceRatingCount ? ` (${fmtCount(recipe.sourceRatingCount)})` : ''}` : '',
              t ? P.formatMinutes(t) : '',
              list[i].site,
            ].filter(Boolean).join(' · ');
            b.classList.remove('loading');
            b.innerHTML = `${thumb(recipe)}<span><strong>${esc(recipe.title)}</strong><small>${esc(meta)}</small></span>`;
          },
        });
      } catch {
        leftover();
      }
    };
    const sources = s.el.querySelectorAll('[data-site]');
    sources.forEach((button) => {
      button.onclick = () => {
        site = button.dataset.site;
        sources.forEach((b) => {
          b.classList.toggle('on', b === button);
          b.setAttribute('aria-pressed', String(b === button));
        });
        seq++;
        web.innerHTML = db.innerHTML = '';
        syncGoogle();
        run();
      };
    });
    s.el.querySelector('#searchForm').onsubmit = (e) => { e.preventDefault(); run(); };
    s.el.querySelector('#foundForm').onsubmit = (e) => {
      e.preventDefault();
      const v = s.el.querySelector('#foundInput').value.trim();
      if (v) link(v, true);
    };
    if (query) run();
    else setTimeout(() => input.focus(), 250);
  };

  const text = (value = '', partial = {}) => {
    s.set(`${backBtn}
      <h2 class="sheet-title">Paste recipe text</h2>
      <form id="textForm" class="stack">
        <textarea id="textInput" rows="10" placeholder="Paste a caption or recipe here. We'll find the title, ingredients and steps.">${esc(value)}</textarea>
        <div id="textStatus"></div>
        <button class="btn primary full">${icon('sparkle')} Extract recipe</button>
      </form>`);
    bindBack();
    const ta = s.el.querySelector('#textInput');
    s.el.querySelector('#textForm').onsubmit = (e) => {
      e.preventDefault();
      const parsed = parseInto(ta.value, partial);
      if (!parsed) {
        s.el.querySelector('#textStatus').innerHTML = `<div class="error">Paste some recipe text first.</div>`;
        return;
      }
      if (!parsed.ingredients.length && !parsed.instructions.length) {
        s.close();
        ui.draft = parsed;
        go('#/edit/new');
        toast('Couldn\'t spot ingredients — fill them in below');
        return;
      }
      s.close();
      ui.draft = parsed;
      go('#/edit/new');
    };
    setTimeout(() => ta.focus(), 250);
  };

  const scan = (sharedFile = null, origin = {}) => {
    s.set(`${backBtn}
      <h2 class="sheet-title">Scan a recipe</h2>
      <p class="muted">Pick a screenshot of a post's caption, or snap a cookbook page or recipe card. Text is read on your device.</p>
      <div class="stack">
        <label class="btn primary full">${icon('upload')} Choose a screenshot or photo<input type="file" accept="image/*" id="scanLib" hidden></label>
        <label class="btn soft full">${icon('camera')} Take a photo<input type="file" accept="image/*" capture="environment" id="scanCam" hidden></label>
        <div id="scanStatus"></div>
      </div>`);
    bindBack();
    const status = s.el.querySelector('#scanStatus');
    const handle = async (file) => {
      if (!file) return;
      const preview = URL.createObjectURL(file);
      status.innerHTML = `<img class="scan-preview" src="${preview}" alt=""><div class="loading"><span class="spinner"></span> <span id="ocrMsg">Loading scanner…</span></div><div class="progress"><div id="ocrBar" style="width:0%"></div></div>`;
      try {
        const [textOut, image] = await Promise.all([
          ocrImage(file, (p) => {
            const bar = s.el.querySelector('#ocrBar');
            const msg = s.el.querySelector('#ocrMsg');
            if (bar) bar.style.width = `${Math.round(p * 100)}%`;
            if (msg) msg.textContent = `Reading text… ${Math.round(p * 100)}%`;
          }),
          compressImage(file),
        ]);
        URL.revokeObjectURL(preview);
        const cleaned = P.cleanScreenshotText(textOut);
        const parsed = parseInto(cleaned, {
          image: origin.image || image,
          source: origin.source?.url ? origin.source : { platform: 'photo', name: 'Scanned photo', url: '' },
        });
        if (!parsed) throw new Error('No text found in that picture. Try a sharper screenshot or photo.');
        if (!parsed.ingredients.length && !parsed.instructions.length) {
          s.close();
          ui.draft = { ...parsed, notes: textOut.trim() };
          go('#/edit/new');
          toast('We read the text but couldn\'t split it — tidy it up below');
          return;
        }
        s.close();
        ui.draft = parsed;
        go('#/edit/new');
      } catch (err) {
        status.innerHTML = `<div class="error">${esc(err.message || 'Scan failed')}</div>`;
      }
    };
    s.el.querySelector('#scanCam').onchange = (e) => handle(e.target.files[0]);
    s.el.querySelector('#scanLib').onchange = (e) => handle(e.target.files[0]);
    if (sharedFile) handle(sharedFile);
  };

  const recipeFile = () => {
    s.set(`${backBtn}
      <h2 class="sheet-title">Import recipe file</h2>
      <p class="muted">Choose the downloaded Forkful recipe file from your Downloads. All file types are shown on Android; Forkful checks the contents before review. This will not restore or replace your existing library.</p>
      <label class="btn primary full">${icon('upload')} Choose recipe file<input type="file" id="recipeFile" hidden></label>
      <div id="recipeFileStatus"></div>`);
    bindBack();
    const picker = s.el.querySelector('#recipeFile');
    picker.onchange = async () => {
      const file = picker.files[0]; if (!file) return;
      const status = s.el.querySelector('#recipeFileStatus');
      try {
        if (file.size > MAX_RECIPE_FILE) throw new Error('Recipe file is too large. Choose a file under 2 MB.');
        const data = parseRecipeFile(await file.text());
        if (data.image) {
          const encoded = data.image.slice(data.image.indexOf(',') + 1);
          const bytes = Uint8Array.from(atob(encoded), c => c.charCodeAt(0));
          data.image = await compressImage(new Blob([bytes], { type: 'image/jpeg' }));
        }
        if (life.signal.aborted || !picker.isConnected) return;
        ui.draft = { ...S.emptyRecipe(), ...data };
        ui.detailTab = 'ingredients';
        s.close(); go('#/edit/new');
      } catch (err) {
        if (!life.signal.aborted && picker.isConnected) status.innerHTML = `<div class="error">${esc(err.message || 'Could not read the recipe file')}</div>`;
      } finally { picker.value = ''; }
    };
  };

  const show = (m) => {
    if (m === 'video') video(prefill);
    else if (m === 'link') link(prefill.url || '', !!prefill.autostart);
    else if (m === 'search') search(prefill.query || '');
    else if (m === 'text') text(prefill.text || '', prefill.partial || {});
    else if (m === 'scan') scan(prefill.file || null);
    else if (m === 'file') recipeFile();
    else if (m === 'manual') { s.close(); ui.draft = null; go('#/edit/new'); }
    else menu();
  };
  show(mode);
}

function parseInto(text, partial = {}) {
  if (!text || !text.trim()) return null;
  const p = P.reviewTextRecipe(text, partial.source);
  return {
    ...S.emptyRecipe(),
    title: p.title || partial.title || 'Untitled recipe',
    description: p.description,
    image: partial.image || '',
    servings: p.servings,
    yieldText: p.yieldText,
    textReview: true,
    transcriptDraft: p.transcriptDraft,
    prepTime: p.prepTime,
    cookTime: p.cookTime || (p.totalTime && p.prepTime ? p.totalTime - p.prepTime : p.totalTime) || null,
    ingredients: p.ingredients,
    instructions: p.instructions,
    tags: p.tags,
    notes: p.notes,
    source: p.source,
  };
}

// ---------- Planner sheets ----------

const MEALS = ['breakfast', 'lunch', 'dinner', 'snack'];

function defaultMeal() {
  const h = new Date().getHours();
  return h < 10 ? 'breakfast' : h < 15 ? 'lunch' : 'dinner';
}

function planPickerSheet(date) {
  let meal = 'dinner';
  let q = '';
  const s = openSheet('', { className: 'tall' });
  const d = fromYmd(date);
  const draw = () => {
    const list = sortRecipes(filterRecipes(state.recipes.filter(r => !r.savedLinkOnly), q), 'recent');
    s.set(`
      <h2 class="sheet-title">${fmtDay(d, { weekday: 'long', month: 'short', day: 'numeric' })}</h2>
      <div class="seg">${MEALS.map((m) => `<button class="${m === meal ? 'on' : ''}" data-meal="${m}">${m[0].toUpperCase() + m.slice(1)}</button>`).join('')}</div>
      <label class="search">${icon('search')}<input id="pq" type="search" placeholder="Search your recipes" value="${esc(q)}" autocomplete="off"></label>
      <ul class="pick-list">${list.map((r) => `<li><button data-rid="${r.id}">${thumb(r, 'mini')}<span><strong>${esc(r.title)}</strong><small>${totalTime(r) ? P.formatMinutes(totalTime(r)) : ''}</small></span>${icon('plus')}</button></li>`).join('') || '<li class="muted small center">No recipes match.</li>'}</ul>
      <form id="noteForm" class="add-bar"><input id="noteIn" placeholder="Or add a note: leftovers, eating out…" maxlength="60"><button class="btn soft sm">Add</button></form>`);
    s.el.querySelectorAll('[data-meal]').forEach((b) => { b.onclick = () => { meal = b.dataset.meal; draw(); }; });
    const pq = s.el.querySelector('#pq');
    pq.oninput = () => {
      q = pq.value;
      const pos = pq.selectionStart;
      draw();
      const n = s.el.querySelector('#pq');
      n.focus();
      n.setSelectionRange(pos, pos);
    };
    s.el.querySelectorAll('[data-rid]').forEach((b) => {
      b.onclick = () => {
        const r = S.getRecipe(b.dataset.rid);
        S.planAdd(date, { recipeId: r.id, meal, servings: r.servings ?? 1 });
        s.close();
        toast(`Added to ${fmtDay(d, { weekday: 'long' })}`);
      };
    });
    s.el.querySelector('#noteForm').onsubmit = (e) => {
      e.preventDefault();
      const v = s.el.querySelector('#noteIn').value.trim();
      if (!v) return;
      S.planAdd(date, { title: v, meal });
      s.close();
    };
  };
  draw();
}

function planRecipeSheet(recipe) {
  if (!recipe || recipe.savedLinkOnly) { toast('Add recipe details before planning this meal'); return; }
  let meal = defaultMeal();
  const today = new Date();
  today.setHours(0, 0, 0, 0);
  const days = Array.from({ length: 14 }, (_, i) => addDays(today, i));
  const s = openSheet('');
  const draw = () => {
    s.set(`
      <h2 class="sheet-title">Add to meal plan</h2>
      <div class="seg">${MEALS.map((m) => `<button class="${m === meal ? 'on' : ''}" data-meal="${m}">${m[0].toUpperCase() + m.slice(1)}</button>`).join('')}</div>
      <div class="day-pick">${days.map((d, i) => {
        const k = ymd(d);
        const n = (state.plan[k] || []).length;
        return `<button data-date="${k}"><span>${i === 0 ? 'Today' : i === 1 ? 'Tmrw' : fmtDay(d, { weekday: 'short' })}</span><b>${d.getDate()}</b>${n ? `<i>${n}</i>` : ''}</button>`;
      }).join('')}</div>`);
    s.el.querySelectorAll('[data-meal]').forEach((b) => { b.onclick = () => { meal = b.dataset.meal; draw(); }; });
    s.el.querySelectorAll('[data-date]').forEach((b) => {
      b.onclick = () => {
        const servings = ui.servings[recipe.id] ?? recipe.servings ?? 1;
        S.planAdd(b.dataset.date, { recipeId: recipe.id, meal, servings });
        s.close();
        toast(`Planned for ${fmtDay(fromYmd(b.dataset.date), { weekday: 'long', month: 'short', day: 'numeric' })}`, { action: 'View', onAction: () => go('#/plan') });
      };
    });
  };
  draw();
}

function recipeCookbooksSheet(recipe) {
  const s = openSheet('');
  const draw = () => {
    const ids = new Set(recipe.cookbookIds || []);
    s.set(`
      <h2 class="sheet-title">Save to cookbook</h2>
      <ul class="pick-list">${state.cookbooks.map((c) => `<li><button data-cb="${c.id}" class="${ids.has(c.id) ? 'on' : ''}"><span class="cb-emoji">${c.emoji || '📒'}</span><span><strong>${esc(c.name)}</strong></span><span class="tickbox">${icon('check')}</span></button></li>`).join('')}</ul>
      <button class="btn soft full" id="newCb">${icon('plus')} New cookbook</button>`);
    s.el.querySelectorAll('[data-cb]').forEach((b) => { b.onclick = () => { S.toggleRecipeInCookbook(recipe.id, b.dataset.cb); draw(); }; });
    s.el.querySelector('#newCb').onclick = async () => {
      const cb = await cookbookSheet();
      if (cb) { S.toggleRecipeInCookbook(recipe.id, cb.id); draw(); }
    };
  };
  draw();
}

function menuSheet(items) {
  const s = openSheet(`<div class="menu">${items.map((it, i) => `<button class="menu-item ${it.danger ? 'danger' : ''}" data-i="${i}">${icon(it.icon)} ${esc(it.label)}</button>`).join('')}<button class="menu-item cancel" data-close>Cancel</button></div>`);
  s.el.querySelectorAll('[data-i]').forEach((b) => { b.onclick = () => { s.close(); items[+b.dataset.i].run(); }; });
}

// ---------- Cook mode ----------

let cook = null;
let wakeLock = null;

async function requestWake() {
  if (!state.settings.wakeLock || !('wakeLock' in navigator)) return;
  try { wakeLock = await navigator.wakeLock.request('screen'); } catch { /* not allowed */ }
}

document.addEventListener('visibilitychange', () => {
  if (cook && document.visibilityState === 'visible') requestWake();
});

function openCook(recipe, factor) {
  const steps = [];
  let section = '';
  for (const s of recipe.instructions) {
    if (P.isHeaderLine(s) && s.trim().startsWith('#')) section = P.headerText(s);
    else steps.push({ text: s, section });
  }
  if (!steps.length) return;
  const el = document.createElement('div');
  el.className = 'cook';
  el.setAttribute('role', 'dialog');
  el.setAttribute('aria-label', `Cook mode: ${recipe.title}`);
  document.body.append(el);
  document.body.classList.add('noscroll', 'cooking');
  cook = { recipe, steps, step: 0, factor, el, parsed: recipe.ingredients.map(P.parseIngredient), showIngs: false };
  pushOverlay(closeCook);
  renderCook();
  requestWake();
  document.addEventListener('keydown', cookKeys);
  let x0 = null;
  el.addEventListener('touchstart', (e) => { x0 = e.touches[0].clientX; }, { passive: true });
  el.addEventListener('touchend', (e) => {
    if (x0 == null || cook.showIngs) return;
    const dx = e.changedTouches[0].clientX - x0;
    if (Math.abs(dx) > 60) cookStep(dx < 0 ? 1 : -1);
    x0 = null;
  });
}

function closeCook(fromHistory = false) {
  if (!cook) return;
  if (fromHistory !== true) dropOverlay(closeCook);
  cook.el.remove();
  cook = null;
  document.body.classList.remove('noscroll', 'cooking');
  document.removeEventListener('keydown', cookKeys);
  wakeLock?.release?.().catch(() => {});
  wakeLock = null;
}

function cookKeys(e) {
  if (e.key === 'ArrowRight' || e.key === ' ') { e.preventDefault(); cookStep(1); }
  else if (e.key === 'ArrowLeft') cookStep(-1);
  else if (e.key === 'Escape') closeCook();
}

function cookStep(d) {
  if (!cook) return;
  cook.step = Math.max(0, Math.min(cook.steps.length, cook.step + d));
  renderCook();
}

function renderCook() {
  const { recipe, steps, step, factor, parsed } = cook;
  const units = currentUnits();
  const done = step >= steps.length;
  const progress = steps.map((_, i) => `<span class="${i < step ? 'past' : i === step ? 'cur' : ''}"></span>`).join('');
  let body;
  if (done) {
    const saved = !!S.getRecipe(recipe.id);
    body = `<div class="cook-done">
      <div class="big-emoji">🎉</div><h2>Bon appétit!</h2><p>You made ${esc(recipe.title)}.</p>
      ${saved ? `<div class="stars lg">${[1, 2, 3, 4, 5].map((n) => `<button class="star ${n <= (recipe.rating || 0) ? 'on' : ''}" data-action="rate" data-id="${recipe.id}" data-n="${n}" aria-label="${n} star">${icon('star')}</button>`).join('')}</div>
      <button class="btn primary full" data-action="cook-finish">${icon('check')} Mark as cooked</button>` : ''}
      <button class="btn ghost full" data-action="cook-close">Close</button></div>`;
  } else {
    const s = steps[step];
    const ingIdx = P.ingredientsInStep(s.text, parsed);
    const chips = ingIdx.map((i) => {
      const d = P.displayIngredient(parsed[i], factor, units);
      return `<li>${d.amount ? `<b>${esc(d.amount)}</b> ` : ''}${esc(d.name)}</li>`;
    }).join('');
    body = `<div class="cook-step">
      ${s.section ? `<p class="cook-section">${esc(s.section)}</p>` : ''}
      <p class="cook-count">Step ${step + 1} of ${steps.length}</p>
      <p class="cook-text">${stepHtml(s.text, units, recipe.title)}</p>
      ${chips ? `<div class="cook-ings"><h4>You'll need</h4><ul>${chips}</ul></div>` : ''}
    </div>`;
  }
  const ingPanel = cook.showIngs ? `<div class="cook-panel"><div class="cook-panel-head"><h3>Ingredients</h3><button class="icon-btn" data-action="cook-ings" aria-label="Close ingredients">${icon('x')}</button></div>
    <ul class="ings">${parsed.map((p) => {
      if (p.isHeader) return `<li class="ing-head">${esc(p.name)}</li>`;
      const d = P.displayIngredient(p, factor, units);
      return `<li class="ing static"><span class="ing-text">${d.amount ? `<b>${esc(d.amount)}</b> ` : ''}${esc(d.name)}${d.note ? `<span class="note">, ${esc(d.note)}</span>` : ''}</span></li>`;
    }).join('')}</ul></div>` : '';
  cook.el.innerHTML = `
    <header class="cook-head">
      <button class="icon-btn" data-action="cook-close" aria-label="Exit cook mode">${icon('x')}</button>
      <div class="cook-title">${esc(recipe.title)}</div>
      <button class="btn soft sm" data-action="cook-ings">${icon('list')} Ingredients</button>
    </header>
    <div class="cook-progress">${progress}</div>
    <main class="cook-main">${body}</main>
    ${done ? '' : `<footer class="cook-foot">
      <button class="btn soft" data-action="cook-prev" ${step === 0 ? 'disabled' : ''}>${icon('back')} Back</button>
      <button class="btn primary" data-action="cook-next">${step === steps.length - 1 ? `Finish ${icon('check')}` : `Next ${icon('fwd')}`}</button>
    </footer>`}
    ${ingPanel}`;
}

// ---------- Ready by ----------
const mealTime = ms => new Date(ms).toLocaleString(undefined, {
  weekday: 'short', month: 'short', day: 'numeric', hour: 'numeric', minute: '2-digit',
});

function scheduleSheet(recipe, date) {
  if (!recipe) return;
  const saved = recipe.schedule;
  const now = new Date();
  const target = new Date(now);
  target.setHours(18, 0, 0, 0);
  if (target <= now) target.setDate(target.getDate() + 1);
  if (saved?.ready > now && (!date || date === ymd(new Date(saved.ready)))) target.setTime(saved.ready);
  const timing = recipeTiming(recipe);
  const { variants } = timing;
  const active = saved?.active && saved.ready > now && (!date || date === ymd(new Date(saved.ready)));
  let selected = variants.find(v => active && v.mode === saved.mode) || variants[0];
  let automatic = !active;
  const prep = active ? saved.prep : timing.prep;
  const cook = active ? saved.cook : selected.cook;
  const number = (name, title, value, max = 10080) => `<label class="field"><span>${title}</span>
    <input type="number" inputmode="numeric" min="0" max="${max}" required name="${name}" value="${esc(value ?? '')}"></label>`;
  const sheet = openSheet(`<h2 class="sheet-title">Ready by</h2>
    <p class="muted small">${esc(recipe.title)}</p>
    <form class="ready-form">
      <div class="ready-fields">
        <label class="field"><span>Serve on</span><input required name="day" type="date" value="${esc(date || ymd(target))}"></label>
        <label class="field"><span>Serve at</span><input required name="clock" type="time" value="${target.toTimeString().slice(0,5)}"></label>
      </div>
      ${selected.mode ? `<div class="seg" aria-label="Slow cooker setting">${variants.map(v =>
        `<button type="button" data-heat="${v.mode}">${v.mode === 'low' ? 'Low' : 'High'} · ${P.formatMinutes(v.main)}</button>`).join('')}</div>` : ''}
      <p class="small muted" id="timingSource"></p>
      <div class="ready-preview" aria-live="polite"></div>
      <details class="ready-edit" ${cook ? '' : 'open'}>
        <summary>Adjust times &amp; reminders</summary>
        <button type="button" class="link-btn" id="useSteps">Use recipe times</button>
      <div class="ready-fields">
        ${number('prep','Prep · min',prep)}
        ${number('rest','Rest · min',active ? saved.rest : timing.rest)}
        ${number('hours','Cook · hours',cook ? Math.floor(cook / 60) : 0,168)}
        ${number('mins','Cook · min',cook ? cook % 60 : 0,59)}
      </div>
      <label class="check-row"><input type="checkbox" name="half" ${saved?.halfway ? 'checked' : ''}> Remind me halfway through cooking</label>
      <label class="field"><span>Extra check · minutes before cooking ends</span>
        <input name="before" type="number" min="0" max="10080" inputmode="numeric" placeholder="Optional" value="${esc(saved?.before || '')}"></label>
      <label class="field" hidden id="checkLabel"><span>Reminder</span><input name="note" maxlength="64" placeholder="Check the potatoes" value="${esc(saved?.note || '')}"></label>
      </details>
      <p class="small muted">Keep Forkful open for alerts. For a locked phone, import the calendar file and check that alerts are enabled. Calendar reminders must be changed or removed separately.</p>
      <button class="btn primary full" type="submit">${saved?.active ? 'Replace reminders' : S.getRecipe(recipe.id) ? 'Set reminders' : 'Save recipe & set reminders'}</button>
      <button class="btn soft full" type="button" id="exportTimes">${icon('calendar')} Download calendar (.ics)</button>
      ${saved?.active ? `<button type="button" class="link-btn" id="stopSchedule">Cancel Forkful reminders · ${esc(mealTime(saved.ready))}</button>` : ''}
    </form>`, { className: 'tall' });
  const form = sheet.el.querySelector('form');
  const fields = form.elements;
  const preview = form.querySelector('.ready-preview');
  const id = P.uid('meal');
  const heatButtons = form.querySelectorAll('[data-heat]');
  const source = form.querySelector('#timingSource');
  let usingSaved = active;
  function fill(v) {
    selected = v;
    usingSaved = false;
    fields.prep.value = timing.prep;
    fields.rest.value = timing.rest;
    fields.hours.value = Math.floor(v.cook / 60);
    fields.mins.value = v.cook % 60;
  }
  heatButtons.forEach(b => { b.onclick = () => {
    automatic = false;
    fill(variants.find(v => v.mode === b.dataset.heat));
    draw();
  }; });
  form.querySelector('#useSteps').onclick = () => {
    automatic = true;
    fill(selected);
    draw();
  };
  function draw() {
    const ready = new Date(fields.day.value + 'T' + fields.clock.value);
    if (automatic && variants.length > 1) {
      fill(variants.find(v => ready - (timing.prep + timing.rest + v.cook) * 60000 > Date.now()) || variants.at(-1));
    }
    const plan = { id, ready: ready.getTime(), prep: fields.prep.valueAsNumber,
      cook: fields.hours.valueAsNumber * 60 + fields.mins.valueAsNumber, rest: fields.rest.valueAsNumber,
      halfway: fields.half.checked, before: Number(fields.before.value), note: fields.note.value.trim() };
    const matches = plan.cook === selected.cook;
    plan.mode = usingSaved ? saved.mode : matches ? selected.mode : '';
    plan.alerts = usingSaved ? saved.alerts : matches ? selected.alerts : [];
    plan.startLabel = usingSaved ? saved.startLabel : matches ? selected.startLabel : '';
    heatButtons.forEach(b => {
      const on = b.dataset.heat === plan.mode;
      b.classList.toggle('on', on);
      b.setAttribute('aria-pressed', String(on));
    });
    const parts = [];
    if (usingSaved) parts.push('Saved reminders');
    if (plan.prep) parts.push(P.formatMinutes(plan.prep) + ' prep' + (timing.estimated && timing.prep === plan.prep ? ' (estimate)' : ''));
    if (matches && plan.mode) {
      if (selected.lead) parts.push(P.formatMinutes(selected.lead) + ' initial cooking');
      parts.push(P.formatMinutes(selected.main) + ' on ' + plan.mode.toUpperCase());
      if (selected.tail) parts.push(P.formatMinutes(selected.tail) + ' finishing');
    } else if (plan.cook) parts.push(P.formatMinutes(plan.cook) + ' cooking');
    if (plan.rest) parts.push(P.formatMinutes(plan.rest) + ' rest');
    source.textContent = parts.join(' · ') + (matches && timing.ranged && !usingSaved ? '. Includes the longer end of time ranges.' : '') +
      (automatic && variants.length > 1 && selected.mode === 'high' ? ' Low would start in the past.' : '');
    form.querySelector('#checkLabel').hidden = !plan.before;
    const events = timeline(plan);
    const time = Date.now();
    let error = '';
    if (!form.checkValidity() || !events.length) error = plan.cook && plan.before >= plan.cook
      ? 'Set the extra check inside the cooking time.' : !plan.cook && !selected.cook ? 'No clear cooking duration found. Add it under Adjust times.' : 'Check the times under Adjust times.';
    else if (ready.toTimeString().slice(0,5) !== fields.clock.value) error = 'Choose a valid local time on this date.';
    else if (plan.ready <= time) error = 'Choose a future serving time.';
    else if (events[0].at <= time) error = 'The start time has passed. If you haven’t started, serve at ' +
      mealTime(Math.ceil(time / 60000) * 60000 + plan.ready - events[0].at) + ' or later. Only future alerts will be set.';
    preview.innerHTML = events.map(e => `<div><span>${esc(e.label)}</span><b>${esc(mealTime(e.at))}</b></div>`).join('') +
      (error ? `<p class="small">${esc(error)}</p>` : '');
    const valid = events.length && form.checkValidity() && ready.toTimeString().slice(0,5) === fields.clock.value && plan.ready > time;
    form.querySelectorAll('button[type=submit], #exportTimes').forEach(b => { b.disabled = !valid; });
    return valid ? plan : null;
  }
  form.oninput = e => {
    if (['prep', 'rest', 'hours', 'mins'].includes(e.target.name)) {
      automatic = false;
      usingSaved = false;
    }
    draw();
  };
  form.onsubmit = e => {
    e.preventDefault();
    const plan = draw();
    if (!plan) return;
    const r = S.getRecipe(recipe.id) || S.saveSample(recipe);
    const old = r.schedule;
    r.schedule = { ...plan, active: true, last: Date.now() };
    if (!S.save()) { r.schedule = old; return; }
    enableAlerts();
    sheet.close();
    toast('Next reminder · ' + mealTime(timeline(plan).find(e => e.at > r.schedule.last)?.at || plan.ready));
  };
  form.querySelector('#exportTimes').onclick = () => {
    const plan = draw();
    if (plan) download('Forkful.ics', calendar(plan, recipe.title), 'text/calendar;charset=utf-8');
  };
  const stop = form.querySelector('#stopSchedule');
  if (stop) stop.onclick = () => {
    saved.active = false;
    if (!S.save()) { saved.active = true; return; }
    sheet.close();
    toast('Forkful reminders canceled');
  };
  draw();
}

function checkSchedules() {
  const now = Date.now();
  for (const r of state.recipes) {
    const plan = r.schedule;
    const event = dueEvent(plan, now);
    if (!event) continue;
    plan.last = event.at;
    if (now >= plan.ready) plan.active = false;
    S.save({ silent: true });
    if (now - event.at > 300000) {
      toast('Missed reminder · ' + event.label + ' · ' + r.title);
      continue;
    }
    const alarm = { id: P.uid('t'), label: event.label, recipeTitle: r.title, done: true, scheduled: true };
    timers.push(alarm);
    ring(alarm);
    renderTimers();
  }
}


// ---------- Timers ----------

const timers = [];
let tickHandle = null;
let audioCtx = null;
let alarmHandle = null;

function enableAlerts() {
  try {
    audioCtx ||= new (window.AudioContext || window.webkitAudioContext)();
    audioCtx.resume?.();
  } catch { /* audio unavailable */ }
  if ('Notification' in window && Notification.permission === 'default') Notification.requestPermission().catch(() => {});
}

function startTimer(seconds, label, recipeTitle) {
  enableAlerts();
  timers.push({ id: P.uid('t'), label, recipeTitle, total: seconds, end: Date.now() + seconds * 1000, remaining: seconds, paused: false, done: false });
  if (!tickHandle) tickHandle = setInterval(tick, 500);
  tick();
  toast(`Timer started · ${P.formatClock(seconds)}`);
}

function tick() {
  const now = Date.now();
  for (const t of timers) {
    if (t.paused || t.done) continue;
    t.remaining = (t.end - now) / 1000;
    if (t.remaining <= 0) {
      t.done = true;
      t.remaining = 0;
      ring(t);
    }
  }
  if (!timers.length) { clearInterval(tickHandle); tickHandle = null; }
  renderTimers();
}

function beep() {
  if (!audioCtx) return;
  const t0 = audioCtx.currentTime;
  [0, 0.25, 0.5].forEach((off) => {
    const o = audioCtx.createOscillator();
    const g = audioCtx.createGain();
    o.frequency.value = 880;
    o.type = 'sine';
    g.gain.setValueAtTime(0.0001, t0 + off);
    g.gain.exponentialRampToValueAtTime(0.3, t0 + off + 0.02);
    g.gain.exponentialRampToValueAtTime(0.0001, t0 + off + 0.2);
    o.connect(g).connect(audioCtx.destination);
    o.start(t0 + off);
    o.stop(t0 + off + 0.22);
  });
}

function ring(t) {
  navigator.vibrate?.([400, 200, 400, 200, 400]);
  if ('Notification' in window && Notification.permission === 'granted' && document.visibilityState !== 'visible') {
    try { new Notification('⏰ Timer done', { body: `${t.label}${t.recipeTitle ? ` · ${t.recipeTitle}` : ''}` }); } catch { /* ignore */ }
  }
  beep();
  if (!alarmHandle) alarmHandle = setInterval(() => { if (timers.some((x) => x.done)) beep(); else { clearInterval(alarmHandle); alarmHandle = null; } }, 1500);
}

// Updates timer rows in place so taps on their buttons are never lost to a re-render.
function renderTimers() {
  let tray = $('#timers');
  if (!tray) {
    tray = document.createElement('div');
    tray.id = 'timers';
    tray.className = 'timer-tray';
    document.body.append(tray);
  }
  const ids = new Set(timers.map((t) => t.id));
  tray.querySelectorAll('.timer').forEach((n) => { if (!ids.has(n.dataset.tid)) n.remove(); });
  for (const t of timers) {
    let row = tray.querySelector(`[data-tid="${t.id}"]`);
    const mode = t.done ? 'done' : t.paused ? 'paused' : 'running';
    if (!row || row.dataset.mode !== mode) {
      const html = `${icon('timer')}<div class="timer-info"><b></b><small>${esc(t.label)}${t.recipeTitle ? ` · ${esc(t.recipeTitle)}` : ''}</small></div>
        ${t.done ? '' : `<button class="icon-btn sm" data-action="timer-pause" data-id="${t.id}" aria-label="${t.paused ? 'Resume' : 'Pause'}">${icon(t.paused ? 'play' : 'pause')}</button>`}
        <button class="icon-btn sm" data-action="timer-cancel" data-id="${t.id}" aria-label="Dismiss timer">${icon('x')}</button>`;
      if (!row) {
        row = document.createElement('div');
        row.dataset.tid = t.id;
        tray.append(row);
      }
      row.innerHTML = html;
      row.dataset.mode = mode;
      row.className = `timer ${t.scheduled ? 'scheduled' : ''} ${t.done ? 'ringing' : ''} ${t.paused ? 'paused' : ''}`;
    }
    const label = t.done ? (t.scheduled ? 'Reminder' : 'Done!') : P.formatClock(t.remaining);
    const b = row.querySelector('b');
    if (b.textContent !== label) b.textContent = label;
  }
}

// ---------- Actions ----------

function shareText(r) {
  const parsed = r.ingredients.map(P.parseIngredient);
  let n = 0;
  return [
    r.title, '',
    r.servings ? `Serves ${r.servings}${totalTime(r) ? ` · ${P.formatMinutes(totalTime(r))}` : ''}` : '',
    '', 'INGREDIENTS',
    ...parsed.map((p) => (p.isHeader ? `\n${p.name}:` : `• ${P.ingredientToString(p)}`)),
    '', 'STEPS',
    ...r.instructions.map((s) => (s.startsWith('#') ? `\n${P.headerText(s)}:` : `${++n}. ${s}`)),
    r.source?.url ? `\nSource: ${r.source.url}` : '',
    '\nSaved with Forkful',
  ].filter((l, i, a) => l !== '' || a[i - 1] !== '').join('\n');
}

async function shareOrCopy(title, text) {
  if (navigator.share) {
    try { await navigator.share({ title, text }); return; } catch (e) { if (e.name === 'AbortError') return; }
  }
  try {
    await navigator.clipboard.writeText(text);
    toast('Copied to clipboard');
  } catch {
    toast('Sharing isn\'t available here');
  }
}

function download(name, text, type = 'application/json') {
  const a = document.createElement('a');
  a.href = URL.createObjectURL(new Blob([text], { type }));
  a.download = name;
  a.click();
  setTimeout(() => URL.revokeObjectURL(a.href), 1000);
}

const actions = {
  'ready-by'(el) { scheduleSheet(S.getRecipe(el.dataset.id) || findSample(el.dataset.id)); },
  back(el) {
    if (route().name === 'edit' && ui.draft) ui.draft = null;
    if (navStack.length > 1) history.back();
    else replaceRoute(el.dataset.fallback || '#/recipes');
  },
  import() { importSheet(); },
  'video-settings'() { importSheet('video', { settings: true }); },
  'web-search'(el) { importSheet('search', { query: el.dataset.q }); },
  'open-preview'(el) { go(`#/sample/${encodeURIComponent(el.dataset.id)}`); },
  'discover-refresh'() {
    D.clearDiscoverCache();
    ui.rowData = {};
    ui.rowLoading = {};
    render();
    toast('Finding new picks…');
  },
  'put-away'() { purchasedStockSheet(); },
  'receipt-stock'() { openReceiptSheet({openSheet,onSave:rows=>S.addReviewedReceipt(rows),toast}); },
  'kitchen-loc'(el) { ui.kitchenLoc = el.dataset.loc; render(); },
  'kitchen-item'(el) { kitchenItemSheet(el.dataset.id); },
  'kitchen-remove'(el) { removeKitchenItem(el.dataset.id); },
  'kitchen-freeze'(el) {
    const it = state.pantry.find((x) => x.id === el.dataset.id);
    if (!it || K.needsDateReview(it) || !it.useBy || it.location === 'freezer') {
      toast('Review the date and storage history first');
      return;
    }
    S.updatePantryItem(el.dataset.id, { location: 'freezer' });
    toast('Recorded in freezer. Freeze only food still safe to eat.');
  },
  'kitchen-staples'() { staplesSheet(); },
  'kitchen-plan'() { kitchenPlanSheet(); },
  'kitchen-menu'() {
    const checked = state.groceries.filter((g) => g.checked).length;
    menuSheet([
      { icon: 'plus', label: 'Quick-add staples', run: () => staplesSheet() },
      ...(checked ? [{ icon: 'cart', label: `Put away ${checked} checked groceries`, run: () => actions['put-away']() }] : []),
      { icon: 'trash', label: 'Clear my kitchen', danger: true, run: async () => { if (await confirmSheet('Clear your kitchen?', 'Everything in My Kitchen will be removed.', { confirm: 'Clear' })) S.clearPantry(); } },
    ]);
  },
  'toggle-basics'() { S.setSetting('assumeBasics', state.settings.assumeBasics === false); },
  'add-missing'(el) {
    const m = ui.makeResults[+el.dataset.i];
    if (!m) return;
    const n = S.addLinesToGroceries(m.missing, { id: m.recipe.id, title: m.recipe.title });
    toast(`Added ${n} item${n === 1 ? '' : 's'} to your shopping list`, { action: 'View', onAction: () => go('#/groceries') });
  },
  'save-project'(el) {
    const idea = ui.prepIdeas[+el.dataset.i];
    if (!idea) return;
    if (!K.prepIdeas(state.pantry).some((current) => current.project.id === idea.project.id &&
      idea.uses.every((u) => current.uses.some((v) => v.id === u.id)))) {
      toast('Your kitchen dates changed. Review the updated prep ideas.');
      render();
      return;
    }
    const saved = S.saveRecipe({ ...S.emptyRecipe(), ...K.projectToRecipe(idea) });
    go(`#/recipe/${saved.id}`);
    toast('Saved to your recipes');
  },
  async 'test-server'() {
    const input = $('#importServer');
    const status = $('#serverStatus');
    const v = input.value.trim().replace(/\/+$/, '');
    if (!/^https:\/\/[^\s/]+\.[^\s]+$/i.test(v)) { status.innerHTML = '<div class="error">Paste the server address first (it starts with https://).</div>'; return; }
    if (v !== state.settings.importServer) S.setSetting('importServer', v, { silent: true });
    const box = status;
    box.innerHTML = '<div class="loading"><span class="spinner"></span> Testing…</div>';
    try {
      await testServer(v);
      box.innerHTML = '<div class="success">✓ Connected. Imports and recipe search will use your server.</div>';
    } catch (e) {
      box.innerHTML = `<div class="error">Couldn't reach your server (${esc(e.message)}). Check the address, and that the server code was deployed.</div>`;
    }
  },
  async 'copy-server-code'() {
    try {
      const code = await (await fetch('worker/import-server.js')).text();
      await navigator.clipboard.writeText(code);
      toast('Server code copied');
    } catch {
      window.open('https://github.com/anickerson0321-tech/forkful/blob/main/worker/import-server.js', '_blank', 'noopener');
    }
  },
  sort(el) { ui.sort = el.dataset.sort; render(); },
  fav(el) {
    const r = S.getRecipe(el.dataset.id);
    if (!r) return;
    S.updateRecipe(r.id, { favorite: !r.favorite });
    toast(r.favorite ? 'Added to Favorites ❤️' : 'Removed from Favorites');
  },
  'save-sample'(el) {
    const sample = findSample(el.dataset.id);
    const existing = state.recipes.find((x) => x.sampleId === el.dataset.id);
    if (existing) {
      if (el.dataset.open) go(`#/recipe/${existing.id}`);
      else toast('Already in your recipes', { action: 'Open', onAction: () => go(`#/recipe/${existing.id}`) });
      return;
    }
    const r = S.saveSample(sample);
    toast('Saved to My Recipes', { action: 'Open', onAction: () => go(`#/recipe/${r.id}`) });
  },
  async 'new-cookbook'() {
    const cb = await cookbookSheet();
    if (cb) toast(`Created ${cb.name}`);
  },
  'cookbook-menu'(el) {
    const cb = S.getCookbook(el.dataset.id);
    menuSheet([
      { icon: 'edit', label: 'Edit cookbook', run: () => cookbookSheet(cb) },
      { icon: 'plus', label: 'Add recipes', run: () => actions['cookbook-add'](el) },
      { icon: 'trash', label: 'Delete cookbook', danger: true, run: async () => {
        if (await confirmSheet('Delete cookbook?', `"${cb.name}" will be removed. Your recipes stay in your library.`)) {
          S.deleteCookbook(cb.id);
          go('#/recipes');
        }
      } },
    ]);
  },
  'cookbook-add'(el) {
    const id = el.dataset.id;
    const s = openSheet('', { className: 'tall' });
    const draw = () => {
      s.set(`<h2 class="sheet-title">Add recipes</h2>
        <ul class="pick-list">${sortRecipes(state.recipes, 'az').map((r) => `<li><button data-rid="${r.id}" class="${(r.cookbookIds || []).includes(id) ? 'on' : ''}">${thumb(r, 'mini')}<span><strong>${esc(r.title)}</strong></span><span class="tickbox">${icon('check')}</span></button></li>`).join('')}</ul>
        <button class="btn primary full" data-close>Done</button>`);
      s.el.querySelectorAll('[data-rid]').forEach((b) => { b.onclick = () => { S.toggleRecipeInCookbook(b.dataset.rid, id); draw(); }; });
    };
    draw();
  },
  'detail-tab'(el) { ui.detailTab = el.dataset.tab; render(); },
  serv(el) {
    const r = S.getRecipe(el.dataset.key) || findSample(el.dataset.key);
    const cur = ui.servings[el.dataset.key] ?? r.servings ?? 1;
    ui.servings[el.dataset.key] = Math.max(1, Math.min(99, cur + +el.dataset.d));
    render();
  },
  units(el) { S.setSetting('units', el.dataset.u); },
  'toggle-have'(el) {
    const set = (ui.have[el.dataset.key] ||= new Set());
    const i = +el.dataset.i;
    if (set.has(i)) set.delete(i);
    else set.add(i);
    render();
  },
  'to-groceries'(el) {
    const r = S.getRecipe(el.dataset.id);
    const have = ui.have[r.id] || new Set();
    const idx = r.ingredients.map((_, i) => i).filter((i) => !have.has(i));
    const n = S.addRecipeToGroceries(r, ui.servings[r.id] ?? r.servings, idx);
    toast(n ? `Added ${n} item${n === 1 ? '' : 's'} to your list` : 'Nothing to add', n ? { action: 'View', onAction: () => go('#/groceries') } : {});
  },
  'plan-recipe'(el) { planRecipeSheet(S.getRecipe(el.dataset.id)); },
  'recipe-cookbooks'(el) { recipeCookbooksSheet(S.getRecipe(el.dataset.id)); },
  'recipe-menu'(el) {
    const r = S.getRecipe(el.dataset.id);
    menuSheet([
      { icon: 'edit', label: 'Edit recipe', run: () => go(`#/edit/${r.id}`) },
      { icon: 'folder', label: 'Save to cookbook', run: () => recipeCookbooksSheet(r) },
      ...(r.savedLinkOnly ? [] : [{ icon: 'calendar', label: 'Add to meal plan', run: () => planRecipeSheet(r) }]),
      { icon: 'share', label: 'Share recipe', run: () => shareOrCopy(r.title, shareText(r)) },
      { icon: 'trash', label: 'Delete recipe', danger: true, run: () => actions['delete-recipe']({ dataset: { id: r.id } }) },
    ]);
  },
  async 'delete-recipe'(el) {
    const r = S.getRecipe(el.dataset.id);
    if (await confirmSheet('Delete recipe?', `"${r.title}" will be removed from your library and meal plan.`)) {
      S.deleteRecipe(r.id);
      replaceRoute('#/recipes');
      toast('Recipe deleted');
    }
  },
  share(el) {
    const r = el.dataset.sample ? findSample(el.dataset.id) : S.getRecipe(el.dataset.id);
    shareOrCopy(r.title, shareText(r));
  },
  rate(el) {
    const r = S.getRecipe(el.dataset.id);
    const n = +el.dataset.n;
    S.updateRecipe(r.id, { rating: r.rating === n ? 0 : n });
    if (cook) { cook.recipe = S.getRecipe(r.id); renderCook(); }
  },
  'tag-search'(el) { ui.search = el.dataset.tag; go('#/recipes'); },
  'dismiss-review'(el) { S.updateRecipe(el.dataset.id, { needsReview: false }); },
  'mark-cooked'(el) {
    const r = S.getRecipe(el.dataset.id);
    if (r) cookInventorySheet(r,(ui.servings[r.id] ?? r.servings ?? 1)/(r.servings || 1));
  },
  cook(el) {
    const r = el.dataset.sample ? findSample(el.dataset.id) : S.getRecipe(el.dataset.id);
    const serv = ui.servings[r.id] ?? r.servings ?? 1;
    openCook(r, serv / (r.servings || 1));
  },
  'cook-next'() { cookStep(1); },
  'cook-prev'() { cookStep(-1); },
  'cook-close'() { closeCook(); },
  'cook-ings'() { cook.showIngs = !cook.showIngs; renderCook(); },
  'cook-finish'() {
    if (!cook) return;
    const r = S.getRecipe(cook.recipe.id), factor = cook.factor;
    closeCook();
    if (r) whenHistorySettled(() => cookInventorySheet(r,factor));
  },
  timer(el) { startTimer(+el.dataset.seconds, el.dataset.label, el.dataset.recipe); },
  'timer-pause'(el) {
    const t = timers.find((x) => x.id === el.dataset.id);
    if (!t) return;
    if (t.paused) { t.end = Date.now() + t.remaining * 1000; t.paused = false; } else { t.paused = true; }
    renderTimers();
  },
  'timer-cancel'(el) {
    const i = timers.findIndex((x) => x.id === el.dataset.id);
    if (i >= 0) timers.splice(i, 1);
    renderTimers();
  },
  'discover-cat'(el) { ui.discoverCat = el.dataset.cat; render(); },
  week(el) { ui.weekOffset = el.dataset.d === '0' ? 0 : ui.weekOffset + +el.dataset.d; render(); },
  'plan-add'(el) { planPickerSheet(el.dataset.date); },
  'plan-item-menu'(el) {
    const { date, id } = el.dataset;
    const entry = (state.plan[date] || []).find((e) => e.id === id);
    const r = entry?.recipeId ? S.getRecipe(entry.recipeId) : null;
    const items = [];
    if (r) {
      items.push({ icon: 'timer', label: 'Ready by', run: () => scheduleSheet(r, date) });
      items.push({ icon: 'play', label: 'Start cooking', run: () => openCook(r, (entry.servings || r.servings || 1) / (r.servings || 1)) });
      items.push({ icon: 'cart', label: 'Add to grocery list', run: () => { const n = S.addRecipeToGroceries(r, entry.servings || r.servings); toast(`Added ${n} items`); } });
    }
    items.push({ icon: 'calendar', label: 'Move to tomorrow', run: () => S.planMove(date, id, ymd(addDays(fromYmd(date), 1))) });
    items.push({ icon: 'trash', label: 'Remove from plan', danger: true, run: () => S.planRemove(date, id) });
    menuSheet(items);
  },
  'plan-to-groceries'() {
    const start = weekStart(ui.weekOffset);
    let n = 0;
    let recipes = 0;
    for (let i = 0; i < 7; i++) {
      for (const e of state.plan[ymd(addDays(start, i))] || []) {
        const r = e.recipeId && S.getRecipe(e.recipeId);
        if (!r) continue;
        recipes++;
        n += S.addRecipeToGroceries(r, e.servings || r.servings);
      }
    }
    toast(`Added ${n} ingredients from ${recipes} recipe${recipes === 1 ? '' : 's'}`, { action: 'View', onAction: () => go('#/groceries') });
  },
  'grocery-toggle'(el) { S.toggleGrocery(el.dataset.id); },
  'grocery-remove'(el) { S.removeGrocery(el.dataset.id); },
  'grocery-clear-checked'() { S.clearGroceries(true); },
  'grocery-group'(el) { S.setSetting('groceryGroup', el.dataset.g); },
  'grocery-menu'() {
    menuSheet([
      { icon: 'share', label: 'Share list', run: () => {
        const open = state.groceries.filter((g) => !g.checked);
        const byAisle = P.AISLE_ORDER.map((a) => [a, open.filter((g) => g.aisle === a)]).filter(([, l]) => l.length);
        const text = ['🛒 Grocery list', ...byAisle.flatMap(([a, l]) => ['', `${P.AISLE_EMOJI[a]} ${a}`, ...l.map((g) => `☐ ${[P.groceryAmount(g, currentUnits()), g.name].filter(Boolean).join(' ')}`)])].join('\n');
        shareOrCopy('Grocery list', text);
      } },
      { icon: 'check', label: 'Clear checked items', run: () => S.clearGroceries(true) },
      { icon: 'trash', label: 'Clear entire list', danger: true, run: async () => { if (await confirmSheet('Clear list?', 'All items will be removed.', { confirm: 'Clear' })) S.clearGroceries(false); } },
    ]);
  },
  setting(el) { S.setSetting(el.dataset.key, el.dataset.value); if (el.dataset.key === 'theme') applyTheme(); },
  'toggle-setting'(el) {
    const k = el.dataset.key;
    const cur = k === 'useProxy' ? state.settings.useProxy !== false : !!state.settings[k];
    S.setSetting(k, !cur);
  },
  export() { download(`forkful-backup-${ymd(new Date())}.json`, S.exportData()); },
  async reset() {
    if (await confirmSheet('Reset everything?', 'All recipes, cookbooks, plans and lists on this device will be erased.', { confirm: 'Reset' })) {
      const removed = await forgetVideoKey().then(() => true, () => false);
      S.resetAll();
      applyTheme();
      go('#/recipes');
      toast(removed ? 'Fresh start ✨' : 'Recipes reset. Couldn’t confirm clearing video settings.');
    }
  },
  async install() {
    if (!deferredInstall) return;
    deferredInstall.prompt();
    await deferredInstall.userChoice.catch(() => {});
    deferredInstall = null;
    render();
  },
  'photo-remove'(el) {
    const form = el.closest('form');
    form.elements.image.value = '';
    $('#photoPreview').innerHTML = thumb({ title: form.elements.title.value }, 'edit-img');
    el.hidden = true;
  },
  'edit-cb'(el) { el.classList.toggle('on'); },
};

document.addEventListener('click', (e) => {
  const el = e.target.closest('[data-action]');
  if (!el || el.disabled) return;
  const fn = actions[el.dataset.action];
  if (!fn) return;
  e.preventDefault();
  e.stopPropagation();
  fn(el, e);
});

document.addEventListener('input', (e) => {
  const key = e.target.dataset?.input;
  if (key === 'search' || key === 'discoverSearch') {
    ui[key] = e.target.value;
    render();
  }
});

document.addEventListener('change', async (e) => {
  const el = e.target;
  const kind = el.dataset?.change;
  if (!kind) return;
  if (kind === 'notes') S.updateRecipe(el.dataset.id, { notes: el.value });
  else if (kind === 'name') S.setSetting('name', el.value.trim());
  else if (kind === 'import-server') {
    const v = el.value.trim().replace(/\/+$/, '');
    if (v && !/^https:\/\/[^\s/]+\.[^\s]+$/i.test(v)) { toast('That should be a link starting with https://'); return; }
    S.setSetting('importServer', v, { silent: true });
    toast(v ? 'Import server saved' : 'Import server removed');
  }
  else if (kind === 'photo') {
    const file = el.files[0];
    if (!file) return;
    try {
      const data = await compressImage(file);
      const form = el.closest('form');
      form.elements.image.value = data;
      $('#photoPreview').innerHTML = thumb({ title: form.elements.title.value, image: data }, 'edit-img');
      form.querySelector('[data-action="photo-remove"]').hidden = false;
    } catch (err) {
      toast(err.message);
    }
  } else if (kind === 'import-file') {
    const file = el.files[0];
    if (!file) return;
    try {
      const text = await file.text();
      if (await confirmSheet('Restore backup?', 'This replaces everything currently on this device.', { confirm: 'Restore', danger: false })) {
        S.importData(text);
        applyTheme();
        toast('Backup restored');
      }
    } catch (err) {
      toast(err.message || 'Could not read that file');
    }
    el.value = '';
  }
});

document.addEventListener('submit', (e) => {
  const form = e.target;
  const kind = form.dataset?.submit;
  if (!kind) return;
  e.preventDefault();
  if (kind === 'grocery-add') {
    const input = form.querySelector('input');
    const v = input.value.trim();
    if (!v) return;
    v.split(/\s*,\s*(?=\d)|\n/).forEach((t) => S.addGroceryText(t));
    $('#gadd')?.focus();
  } else if (kind === 'kitchen-add') {
    const input = form.querySelector('input');
    const v = input.value.trim();
    if (!v) return;
    const n = S.addPantryText(v, ui.kitchenLoc === 'auto' ? null : ui.kitchenLoc);
    toast(`Added ${n} item${n === 1 ? '' : 's'}`);
    $('#kadd')?.focus();
  } else if (kind === 'save-recipe') {
    const id = form.dataset.id;
    const base = id ? S.getRecipe(id) : ui.draft || S.emptyRecipe();
    const data = collectForm(form, base);
    if (!data.title) { toast('Give your recipe a title'); return; }
    const saved = S.saveRecipe(id ? data : { ...data, id: null });
    ui.draft = null;
    replaceRoute(`#/recipe/${saved.id}`);
    toast(id ? 'Changes saved' : 'Recipe saved 🎉');
  }
});

// ---------- Boot ----------

function applyTheme() {
  const t = state.settings.theme;
  if (t === 'light' || t === 'dark') document.documentElement.dataset.theme = t;
  else delete document.documentElement.dataset.theme;
  const dark = t === 'dark' || (t !== 'light' && matchMedia('(prefers-color-scheme: dark)').matches);
  $('meta[name="theme-color"]')?.setAttribute('content', dark ? '#16120f' : '#fbf6f0');
}

let deferredInstall = null;
window.addEventListener('beforeinstallprompt', (e) => {
  e.preventDefault();
  deferredInstall = e;
  const b = $('#installBtn');
  if (b) b.hidden = false;
});

S.subscribe((evt) => {
  if (evt.error === 'storage') {
    toast('Storage is full — try removing some photos or exporting a backup');
    return;
  }
  render();
});

matchMedia('(prefers-color-scheme: dark)').addEventListener?.('change', applyTheme);

async function takeSharedFromServiceWorker(id) {
  if (id !== '1' && !/^\d{13}-[a-f0-9-]{36}$/.test(id)) return {};
  try {
    const cache = await caches.open('forkful-share');
    const keys = ['video', 'image', 'text'].map((kind) => 'shared-' + kind + (id === '1' ? '' : '-' + id));
    const [video, image, text] = await Promise.all(keys.map((name) => cache.match(name)));
    await Promise.all(keys.map((name) => cache.delete(name)));
    const blob = await (video || image)?.blob();
    const file = blob?.size ? new File([blob], video ? 'Shared video' : 'shared-image', { type: blob.type }) : null;
    return { file, isVideo: !!video, text: text ? await text.text() : '' };
  } catch { return {}; }
}

async function handleShareTarget() {
  const params = new URLSearchParams(location.search);
  let shared = [params.get('title'), params.get('text'), params.get('url')].filter(Boolean).join('\n');
  const id = params.get('shared');
  if (!id && !shared && !params.has('video') && !params.has('recipeFile') && !params.has('shareError')) return;
  history.replaceState(null, '', location.pathname + location.hash);
  if (params.has('shareError')) {
    toast(params.get('shareError') === 'size' ? 'Choose a clip under 300 MB.' : 'Couldn’t receive the share. Choose a file or paste a link in Forkful.');
    return;
  }
  if (params.has('recipeFile')) { importSheet('file'); return; }
  if (params.has('video')) {
    importSheet('video', { settings: params.get('video') === 'setup', url: videoLink(shared) });
    return;
  }
  if (id) {
    const result = await takeSharedFromServiceWorker(id);
    shared = result.text;
    if (result.isVideo && result.file) {
      importSheet('video', { file: result.file, url: videoLink(shared) });
      return;
    }
    if (result.file) { importSheet('scan', { file: result.file }); return; }
  }
  if (!shared) { toast('Nothing came through from that share — try again'); return; }
  const url = videoLink(shared) || shared.match(/https?:\/\/\S+/)?.[0];
  // A normal URL can be opened by any website. Shares only auto-start written import.
  if (url && ((!id && params.has('url') && !params.get('text')) || !P.sharedRecipeIsText(shared))) importSheet('link', { url, autostart: !!id || !videoLink(url) });
  else importSheet('text', { text: !id && params.get('text') ? [params.get('title'), params.get('text')].filter(Boolean).join('\n') : shared, partial: { source: { url: params.get('source') || params.get('url') || '' } } });
}

async function handleRecipeLink(hash) {
  // Remove payload from visible URL immediately; no recipe saved until Save.
  history.replaceState(null, '', location.pathname + '#/recipes');
  if (navStack[navStack.length - 1] !== '#/recipes') navStack.push('#/recipes');
  render();
  try {
    const data = await parseRecipeLink(hash.slice(RECIPE_LINK_PREFIX.length));
    ui.draft = { ...S.emptyRecipe(), ...data };
    ui.detailTab = 'ingredients';
    go('#/edit/new');
  } catch (err) { toast(err.message || 'Could not read that recipe link'); }
}
const openingRecipeLink = location.hash.startsWith(RECIPE_LINK_PREFIX) ? location.hash : '';
if (openingRecipeLink) history.replaceState(null, '', location.pathname + '#/recipes');
applyTheme();
navStack.push(location.hash || '#/recipes');
render();
const openingImport = !!openingRecipeLink || ['shared', 'shareError', 'url', 'title', 'text', 'video', 'recipeFile'].some((param) => new URLSearchParams(location.search).has(param));
if (openingRecipeLink) handleRecipeLink(openingRecipeLink);
else handleShareTarget();
checkSchedules();
setInterval(checkSchedules, 5000);
document.addEventListener('visibilitychange', checkSchedules);

if (!state.settings.onboarded && !openingImport) {
  S.setSetting('onboarded', true);
  setTimeout(() => {
    const s = openSheet(`
      <div class="welcome">
        <div class="big-emoji">🍳</div>
        <h2>Welcome to Forkful</h2>
        <p>All your recipes in one place — saved from social media, websites, photos or your own head.</p>
        <ul class="welcome-list">
          <li>${icon('link')}<span><strong>Import from anywhere</strong> Share a link or a screenshot of a post's caption to Forkful</span></li>
          <li>${icon('play')}<span><strong>Cook mode</strong> Step-by-step with built-in timers</span></li>
          <li>${icon('calendar')}<span><strong>Plan your week</strong> and get a grocery list sorted by aisle</span></li>
        </ul>
        <button class="btn primary full" data-close>Let's cook</button>
      </div>`);
    s.el.querySelector('.btn').focus();
  }, 400);
}

if ('serviceWorker' in navigator && location.protocol !== 'file:') {
  navigator.serviceWorker.register('./sw.js').catch(() => {});
}
