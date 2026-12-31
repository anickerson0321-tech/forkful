// App state persisted to localStorage.
import { uid, addToGroceryList, groceryAmount, normalizeName, UNITS } from './parse.js';
import { makePantryItem, splitItems, estimateUseBy, needsDateReview, guessLocation, availableStock, LOCATIONS, ymd } from './kitchen.js';
import { inventoryKey, planConsumption } from './inventory.js';
import { SAMPLE_RECIPES, STARTER_IDS, STARTER_COOKBOOKS } from './samples.js';

const KEY = 'forkful:v1';
const listeners = new Set();

function defaults() {
  const now = Date.now();
  const recipes = SAMPLE_RECIPES.filter((r) => STARTER_IDS.includes(r.id)).map((r, i) => ({
    ...structuredClone(r),
    id: uid('r'),
    sampleId: r.id,
    createdAt: now - i * 60000,
    cookbookIds: STARTER_COOKBOOKS.filter((c) => c.sampleIds.includes(r.id)).map((c) => c.id),
  }));
  return {
    version: 1,
    recipes,
    cookbooks: STARTER_COOKBOOKS.map(({ sampleIds, ...c }) => c),
    plan: {},
    groceries: [],
    pantry: [],
    settings: { name: '', units: 'original', theme: 'system', wakeLock: true, useProxy: true, importServer: '', assumeBasics: true, onboarded: false, groceryGroup: 'aisle' },
  };
}

function load() {
  try {
    const raw = localStorage.getItem(KEY);
    if (raw) {
      const data = JSON.parse(raw);
      const base = defaults();
      return { ...base, ...data, settings: { ...base.settings, ...(data.settings || {}) } };
    }
  } catch (e) {
    console.warn('Could not load saved data', e);
  }
  return defaults();
}

export const state = load();

// `silent` skips re-rendering, for changes made while the person is still using the screen.
export function save({ silent = false } = {}) {
  try {
    localStorage.setItem(KEY, JSON.stringify(state));
  } catch (e) {
    console.error(e);
    listeners.forEach((fn) => fn({ error: 'storage' }));
    return false;
  }
  if (!silent) listeners.forEach((fn) => fn({}));
  return true;
}

export function subscribe(fn) {
  listeners.add(fn);
  return () => listeners.delete(fn);
}

// ---------- Recipes ----------

export function getRecipe(id) {
  return state.recipes.find((r) => r.id === id) || null;
}

export function emptyRecipe() {
  return {
    id: null, title: '', description: '', image: '', emoji: '', servings: 2, prepTime: null, cookTime: null,
    ingredients: [], instructions: [], tags: [], cookbookIds: [], notes: '', nutrition: null,
    source: { url: '', name: '', platform: '' }, favorite: false, rating: 0, cookedCount: 0, lastCooked: null,
  };
}

export function saveRecipe(recipe) {
  const existing = recipe.id && getRecipe(recipe.id);
  if (existing) Object.assign(existing, recipe, { updatedAt: Date.now() });
  else {
    recipe = { ...emptyRecipe(), ...recipe, id: uid('r'), createdAt: Date.now() };
    state.recipes.unshift(recipe);
  }
  save();
  return existing || recipe;
}

export function updateRecipe(id, patch) {
  const r = getRecipe(id);
  if (!r) return null;
  Object.assign(r, patch);
  save();
  return r;
}

export function deleteRecipe(id) {
  state.recipes = state.recipes.filter((r) => r.id !== id);
  for (const day of Object.keys(state.plan)) {
    state.plan[day] = state.plan[day].filter((e) => e.recipeId !== id);
    if (!state.plan[day].length) delete state.plan[day];
  }
  save();
}

export function saveSample(sample) {
  const existing = state.recipes.find((r) => r.sampleId === sample.id);
  if (existing) return existing;
  const r = { ...emptyRecipe(), ...structuredClone(sample), id: uid('r'), sampleId: sample.id, createdAt: Date.now(), cookbookIds: [] };
  state.recipes.unshift(r);
  save();
  return r;
}

// ---------- Cookbooks ----------

export function getCookbook(id) {
  return state.cookbooks.find((c) => c.id === id) || null;
}

export function saveCookbook(cb) {
  const existing = cb.id && getCookbook(cb.id);
  if (existing) Object.assign(existing, cb);
  else state.cookbooks.push({ ...cb, id: uid('cb') });
  save();
  return existing || state.cookbooks[state.cookbooks.length - 1];
}

export function deleteCookbook(id) {
  state.cookbooks = state.cookbooks.filter((c) => c.id !== id);
  state.recipes.forEach((r) => { r.cookbookIds = (r.cookbookIds || []).filter((c) => c !== id); });
  save();
}

export function toggleRecipeInCookbook(recipeId, cookbookId) {
  const r = getRecipe(recipeId);
  if (!r) return;
  const ids = new Set(r.cookbookIds || []);
  if (ids.has(cookbookId)) ids.delete(cookbookId);
  else ids.add(cookbookId);
  r.cookbookIds = [...ids];
  save();
}

// ---------- Meal plan ----------

export function planAdd(date, entry) {
  if (entry.recipeId && getRecipe(entry.recipeId)?.savedLinkOnly) return;
  (state.plan[date] ||= []).push({ id: uid('p'), meal: 'dinner', servings: null, ...entry });
  save();
}

export function planRemove(date, entryId) {
  state.plan[date] = (state.plan[date] || []).filter((e) => e.id !== entryId);
  if (!state.plan[date].length) delete state.plan[date];
  save();
}

export function planMove(fromDate, entryId, toDate) {
  const entry = (state.plan[fromDate] || []).find((e) => e.id === entryId);
  if (!entry || fromDate === toDate) return;
  planRemove(fromDate, entryId);
  (state.plan[toDate] ||= []).push(entry);
  save();
}

// ---------- Groceries ----------

export function addRecipeToGroceries(recipe, servings, lineIndexes = null) {
  if (recipe.savedLinkOnly) return 0;
  const base = recipe.servings || ((recipe.fromVideo || recipe.linkedRecipe || recipe.captionReview || recipe.textReview) ? 1 : null);
  const factor = servings && base ? servings / base : 1;
  let list = state.groceries;
  let added = 0;
  recipe.ingredients.forEach((line, i) => {
    if (lineIndexes && !lineIndexes.includes(i)) return;
    const before = list;
    list = addToGroceryList(list, line, { factor, recipeId: recipe.id, recipeTitle: recipe.title });
    if (list !== before) added++;
  });
  state.groceries = list;
  save();
  return added;
}

export function addGroceryText(text) {
  state.groceries = addToGroceryList(state.groceries, text);
  save();
}

export function toggleGrocery(id) {
  const g = state.groceries.find((x) => x.id === id);
  if (g) g.checked = !g.checked;
  save();
}

export function removeGrocery(id) {
  state.groceries = state.groceries.filter((g) => g.id !== id);
  save();
}

export function clearGroceries(onlyChecked) {
  state.groceries = onlyChecked ? state.groceries.filter((g) => !g.checked) : [];
  save();
}

export function addLinesToGroceries(lines, recipe = null) {
  let list = state.groceries;
  let added = 0;
  for (const line of lines) {
    const before = list;
    list = addToGroceryList(list, line, { recipeId: recipe?.id || null, recipeTitle: recipe?.title || '' });
    if (list !== before) added++;
  }
  state.groceries = list;
  save();
  return added;
}

// ---------- My Kitchen (pantry, fridge, freezer) ----------

function upsertPantry(item) {
  const same = state.pantry.find((p) => inventoryKey(p.name) === inventoryKey(item.name) && p.location === item.location && p.useBy === item.useBy && !needsDateReview(p) && (p.unit || null) === (item.unit || null) && (p.qty == null) === (item.qty == null) && !p.labelGrams && !p.labelTsp);
  if (!same) {
    state.pantry.push(item);
    return;
  }
  // Combine only matching date batches; a new purchase must not renew older stock.
  if (same.qty != null && item.qty != null && (same.unit || '') === (item.unit || '')) same.qty = Math.round((same.qty + item.qty) * 1e9) / 1e9;

}

export function addPantryText(text, location = null) {
  let n = 0;
  for (const line of splitItems(text)) {
    const item = makePantryItem(line, location);
    if (item) { upsertPantry(item); n++; }
  }
  save();
  return n;
}


export function addReviewedReceipt(rows, groceryIds = []) {
  if (!Array.isArray(rows) || !rows.length || rows.some(r => !String(r.name || '').trim() ||
    (r.qty != null && (!Number.isFinite(r.qty) || r.qty <= 0)) || (r.unit && !UNITS[r.unit]))) return false;
  const beforePantry = state.pantry;
  const beforeGroceries = state.groceries;
  const now = new Date();
  const items = rows.map(r => {
    const name = String(r.name).trim();
    const location = LOCATIONS.some(l => l.id === r.location) ? r.location : guessLocation(name);
    return {id:uid('k'), name, key:normalizeName(name), qty:r.qty == null ? null : +r.qty,
      unit:r.unit || null, unitText:r.unit ? UNITS[r.unit].label : '', location, added:now.getTime(),
      useBy:estimateUseBy(name, location, now)};
  });
  state.pantry = [...beforePantry,...items];
  state.groceries = state.groceries.filter(g => !(g.checked && groceryIds.includes(g.id)));
  if (!save()) { state.pantry=beforePantry; state.groceries=beforeGroceries; return false; }
  return items.length;
}

// Legacy logs only had lastCooked; use that stable reference, not a new
// subtraction ID every time the old recipe is opened.
export function latestCookRef(recipe) {
  const records = Array.isArray(recipe.cookRecords) ? recipe.cookRecords : [];
  const last = Number(recipe.lastCooked);
  const date = last > 0 && Number.isFinite(last) ? ymd(new Date(last)) : null;
  const recorded = [...records].reverse().find(r=>r.cookedOn===date);
  return recorded || {id:`legacy:${recipe.id}:${date || 'unknown'}`,cookedOn:date};
}

export function setCurrentStock(recipeId, ref, edits) {
  const r=getRecipe(recipeId);
  if (!r || !ref?.id) return {ok:false,reason:'changed'};
  const latest=latestCookRef(r);
  const knownRef=latest.id===ref.id?latest:(r.cookRecords||[]).find(c=>c.id===ref.id);
  if (!knownRef) return {ok:false,reason:'changed'};
  if (!Array.isArray(edits) || !edits.length || new Set(edits.map(e=>e.id)).size!==edits.length) return {ok:false,reason:'invalid'};
  for (const edit of edits) {
    const it=state.pantry.find(i=>i.id===edit.id);
    if (!it || JSON.stringify(it)!==edit.expected) return {ok:false,reason:'changed'};
    if (!Number.isFinite(edit.qty) || edit.qty<0 || (edit.unit && !UNITS[edit.unit])) return {ok:false,reason:'invalid'};
  }
  const changed=edits.filter(e=>{const it=state.pantry.find(i=>i.id===e.id);return e.qty!==it.qty || (e.unit||null)!==(it.unit||null)});
  if (!changed.length) return {ok:true,changed:0};
  const before=state.pantry, prior=r.stockCorrections;
  const ids=new Map(changed.map(e=>[e.id,e]));
  state.pantry=before.map(it=>{const e=ids.get(it.id);return e?{...it,qty:e.qty,unit:e.unit||null,unitText:e.unit?UNITS[e.unit].label:''}:it});
  const snapshots=new Map(changed.map(e=>[e.id,JSON.stringify(state.pantry.find(i=>i.id===e.id))]));
  const priorBalances=(prior||[]).find(c=>c.cookId===ref.id)?.balances||[];
  const mergedBalances=new Map(priorBalances.map(b=>[b.id,b]));
  for(const {id,qty,unit} of changed)mergedBalances.set(id,{id,qty,unit:unit||null});
  const correction={cookId:knownRef.id,cookedOn:knownRef.cookedOn||null,updatedAt:Date.now(),balances:[...mergedBalances.values()]};
  r.stockCorrections=[...(prior||[]).filter(c=>c.cookId!==ref.id).slice(-49),correction];
  if(!save()){state.pantry=before;r.stockCorrections=prior;return {ok:false,reason:'storage'};}
  return {ok:true,changed:changed.length,undo:()=>{
    if (r.stockCorrections?.at(-1)!==correction || changed.some(e=>JSON.stringify(state.pantry.find(i=>i.id===e.id))!==snapshots.get(e.id))) return false;
    const current=state.pantry,cur=r.stockCorrections;
    state.pantry=current.map(it=>ids.has(it.id)?before.find(x=>x.id===it.id):it);
    r.stockCorrections=prior;
    if(!save()){state.pantry=current;r.stockCorrections=cur;return false;}
    return true;
  }};
}

// The review and the actual write share the same calculation. A session ID
// prevents a double-click or repeated confirmation from subtracting twice.
export function recordCook(id, needs, edits, eventId, expectedChanges, {logOnly=false,stockOnly=false,cookedOn=ymd(new Date())} = {}) {
  const r = getRecipe(id);
  if (!r || !eventId || (r.cookEventIds || []).includes(eventId)) return {ok:false, reason:'already'};
  const today=ymd(new Date());
  const date=new Date(cookedOn+'T12:00:00');
  if (typeof cookedOn!=='string' || !/^\d{4}-\d{2}-\d{2}$/.test(cookedOn) || !Number.isFinite(date.getTime()) || ymd(date)!==cookedOn || cookedOn>today) return {ok:false,reason:'date'};
  // Old or already logged cooks never subtract today's stock; updating
  // absolute current balances is a separate explicit operation.
  if (stockOnly || (!logOnly && cookedOn!==today)) return {ok:false,reason:'historical'};
  const preview = logOnly ? {changes:[], rows:[]} : planConsumption(needs, availableStock(state.pantry), edits);
  if (!logOnly && JSON.stringify(preview.changes) !== JSON.stringify(expectedChanges)) return {ok:false, reason:'changed'};
  const before = state.pantry;
  const prior = {cookedCount:r.cookedCount, lastCooked:r.lastCooked, cookEventIds:r.cookEventIds,cookRecords:r.cookRecords};
  const changes = new Map(preview.changes.map(c=>[c.id,c]));
  state.pantry = before.map(it=>changes.has(it.id) ? {...it,qty:changes.get(it.id).after} : it);
  const after = new Map(preview.changes.map(c=>[c.id,JSON.stringify(state.pantry.find(i=>i.id===c.id))]));
  r.cookedCount=(r.cookedCount||0)+1;
  const stamp=cookedOn===today?Date.now():date.getTime();
  r.lastCooked=Math.max(Number(r.lastCooked)||0,stamp);
  const ref={id:eventId,cookedOn,recordedAt:Date.now(),stockUpdated:!logOnly};
  r.cookRecords=[...(r.cookRecords||[]).slice(-49),ref];
  r.cookEventIds = [...(r.cookEventIds || []).slice(-49),eventId];
  const recordedCount = r.cookedCount;
  if (!save()) { state.pantry=before; Object.assign(r,prior); return {ok:false,reason:'storage'}; }
  return {ok:true, ref, changed:changes.size, undo:() => {
    // Don't overwrite a later edit or cook.
    if (r.cookedCount !== recordedCount || (r.cookEventIds || []).at(-1) !== eventId ||
      preview.changes.some(c=>JSON.stringify(state.pantry.find(i=>i.id===c.id))!==after.get(c.id))) return false;
    const current = state.pantry; const cur = {cookedCount:r.cookedCount,lastCooked:r.lastCooked,cookEventIds:r.cookEventIds,cookRecords:r.cookRecords};
    state.pantry = current.map(it=>changes.has(it.id) ? before.find(x=>x.id===it.id) : it);
    Object.assign(r,prior);
    if (!save()) {state.pantry=current; Object.assign(r,cur); return false;}
    return true;
  }};
}

export function updatePantryItem(id, patch) {
  const it = state.pantry.find((p) => p.id === id);
  if (!it) return;
  // Moving a row does not revive food already past its recorded date.
  if (patch.location && patch.location !== it.location && !('useBy' in patch)) {
    if (!needsDateReview(it)) patch.useBy = estimateUseBy(it.name, patch.location);
  }
  Object.assign(it, patch);
  save();
}

export function removePantryItem(id) {
  state.pantry = state.pantry.filter((p) => p.id !== id);
  save();
}

export function clearPantry() {
  state.pantry = [];
  save();
}

// Moves checked-off shopping items into the kitchen.
export function putAwayGroceries() {
  const bought = state.groceries.filter((g) => g.checked);
  for (const g of bought) {
    const item = makePantryItem([groceryAmount(g), g.name].filter(Boolean).join(' '));
    if (item) upsertPantry(item);
  }
  state.groceries = state.groceries.filter((g) => !g.checked);
  save();
  return bought.length;
}

// ---------- Settings & data ----------

export function setSetting(key, value, opts) {
  state.settings[key] = value;
  save(opts);
}

export function exportData() {
  return JSON.stringify({ app: 'forkful', exportedAt: new Date().toISOString(), ...state }, null, 2);
}

export function importData(json) {
  const data = JSON.parse(json);
  if (!Array.isArray(data.recipes)) throw new Error('This file does not look like a Forkful backup.');
  state.recipes = data.recipes;
  state.cookbooks = data.cookbooks || [];
  state.plan = data.plan || {};
  state.groceries = data.groceries || [];
  state.pantry = data.pantry || [];
  state.settings = { ...state.settings, ...(data.settings || {}) };
  save();
}

export function resetAll() {
  const fresh = defaults();
  Object.keys(state).forEach((k) => delete state[k]);
  Object.assign(state, fresh);
  save();
}
