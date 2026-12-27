// Measured kitchen stock. No generic grams-to-spoons conversion: only a
// label-confirmed conversion on that particular item can cross dimensions.
import { UNITS, parseIngredient, normalizeName, unitLabel } from './parse.js';
const ML = { tsp: 4.92892159375, tbsp: 14.78676478125, floz: 29.5735295625, cup: 236.5882365, pint: 473.176473, quart: 946.352946, gallon: 3785.411784, ml: 1, cl: 10, l: 1000 };
const GRAMS = { g: 1, kg: 1000, oz: 28.349523125, lb: 453.59237 };
const countUnit = u => u == null || u === '' || u === 'piece' ? 'each' : u;
const goodQty = n => typeof n === 'number' && Number.isFinite(n) && n >= 0;
export const roundQty = n => Math.round(n * 1e9) / 1e9;
export function convertAmount(qty, from, to, item = {}) {
  if (!goodQty(qty)) return null;
  if (countUnit(from) === countUnit(to)) return qty;
  if (ML[from] && ML[to]) return qty * ML[from] / ML[to];
  if (GRAMS[from] && GRAMS[to]) return qty * GRAMS[from] / GRAMS[to];
  const density = item.labelGrams > 0 && item.labelTsp > 0 ? item.labelGrams / (item.labelTsp * ML.tsp) : null;
  if (Number.isFinite(density) && density > 0) {
    if (GRAMS[from] && ML[to]) return qty * GRAMS[from] / density / ML[to];
    if (ML[from] && GRAMS[to]) return qty * ML[from] * density / GRAMS[to];
  }
  return null;
}
export function amountText(qty, unit) {
  if (!goodQty(qty)) return 'Amount not recorded';
  const n = Number(qty.toFixed(6));
  return [String(n || (qty > 0 ? qty.toPrecision(3) : 0)), unitLabel(unit, qty)].filter(Boolean).join(' ');
}
export function labelVolume(item) {
  if (!GRAMS[item.unit]) return null;
  const tsp = convertAmount(item.qty, item.unit, 'tsp', item);
  return tsp == null ? null : `~${amountText(roundQty(tsp / 3), 'tbsp')}`;
}
// Retain cooking state and form for deductions rather than relying on the
// deliberately loose recipe-discovery matcher.
export function inventoryKey(name) {
  const raw = String(name || '').toLowerCase();
  const form = /\b(cooked|leftover)\b/.test(raw) ? 'cooked:' : '';
  const ground = /\bground\b/.test(raw) ? 'ground:' : '';
  const herb = raw.match(/^(?:dried\s+)?(parsley|thyme|basil|oregano)\s+(?:flakes?|leaves)$/);
  const normalized = herb && (/\bdried\b|\bflakes?\b/.test(raw)) ? 'dried '+herb[1] : normalizeName(raw);
  return form + ground + normalized;
}
function incompatibleForms(a,b) {
  return (/\bfresh\b/i.test(a) && /\b(dried|flakes?)\b/i.test(b)) || (/\bfresh\b/i.test(b) && /\b(dried|flakes?)\b/i.test(a));
}
export function sameIngredient(item, p) {
  return inventoryKey(item.name) === inventoryKey(p.name) && !incompatibleForms(item.name,p.name);
}
export function recipeNeeds(recipe, factor = 1) {
  return (recipe.ingredients || []).map((line,index) => {
    const p = parseIngredient(line);
    if (p.isHeader || !p.name) return null;
    let quantity = p.qtyMax == null && goodQty(p.qty) && p.qty > 0 ? p.qty * factor : null;
    let unit = p.unit;
    // An explicitly printed package weight is usable; never infer a can or bag's size.
    if (quantity != null && ['can','jar','package','bag','bottle'].includes(unit) && p.note) {
      const size = parseIngredient(p.note + ' package contents');
      if (size.qty > 0 && size.qtyMax == null && (GRAMS[size.unit] || ML[size.unit]) &&
          /^(?:\d|[½¼¾⅓⅔⅛])/.test(p.note.trim())) {
        quantity *= size.qty;
        unit = size.unit;
      }
    }
    return { index, name:p.name, line:p.raw, qty:quantity == null ? null : roundQty(quantity), unit, uncertain: p.qtyMax != null || p.qty == null };
  }).filter(Boolean);
}
function sortStock(stock) {
  return [...stock].sort((a,b) => (a.useBy || '9999').localeCompare(b.useBy || '9999') || (a.added || 0)-(b.added || 0));
}
// A preview on a copy means repeated lines compete for the same stock. Only
// explicitly eligible lots provided by the caller participate.
export function planConsumption(needs, stock, edits = {}) {
  const work = sortStock(stock).map(it => ({...it}));
  const rows = [];
  const changes = new Map();
  for (const need of needs) {
    const edit = edits[need.index] || {};
    const qty = 'qty' in edit ? edit.qty : need.qty;
    const unit = 'unit' in edit ? edit.unit || null : need.unit;
    const label = amountText(qty, unit);
    const row = {...need, qty, unit, label, allocations:[], status:'review', missing:null, reason:''};
    rows.push(row);
    if (edit.skip) { row.status='skipped'; row.reason='Not deducted'; continue; }
    if (!goodQty(qty) || qty <= 0) { row.reason='Enter the actual amount used or skip'; continue; }
    const candidates = edit.itemId ? work.filter(it => it.id === edit.itemId) : work.filter(it => sameIngredient(it, need));
    if (!candidates.length) { row.status='missing'; row.reason='No exact stock match — choose an item if you used a substitute'; continue; }
    let remaining = qty;
    let unknown = false;
    for (const it of candidates) {
      if (!goodQty(it.qty)) { unknown=true; continue; }
      const requested = convertAmount(remaining, unit, it.unit, it);
      if (requested == null) { unknown=true; continue; }
      if (it.qty <= 0) continue;
      const take = Math.min(it.qty,requested);
      const before = it.qty;
      const taken = convertAmount(take,it.unit,unit,it);
      it.qty = roundQty(Math.max(0,before-take));
      remaining = roundQty(Math.max(0,remaining-taken));
      const existing = changes.get(it.id);
      changes.set(it.id,{id:it.id,before:existing?.before ?? before,after:it.qty});
      row.allocations.push({id:it.id,name:it.name,take:roundQty(take),unit:it.unit,after:it.qty,labelBased: Boolean((GRAMS[unit] && ML[it.unit]) || (ML[unit] && GRAMS[it.unit]))});
      if (remaining <= 1e-7) { remaining=0; break; }
    }
    row.missing=remaining;
    if (remaining <= 1e-7) { row.status='covered'; row.reason='Measured quantity matched'; }
    else if (unknown) { row.status='review'; row.reason='Unmeasured stock or incompatible units. Check the package label or enter the actual amount in its unit.'; }
    else if (row.allocations.length) { row.status='partial'; row.reason='Only the measured available stock can be deducted'; }
    else { row.status='missing'; row.reason='Not enough measured stock'; }
  }
  return {rows, changes:[...changes.values()]};
}
export function availableAmount(stock, need) {
  let qty = 0, known = false, unknown = false;
  for (const it of stock.filter(it=>sameIngredient(it,need))) {
    if (!goodQty(it.qty)) { unknown=true; continue; }
    const converted = convertAmount(it.qty,it.unit,need.unit,it);
    if (converted == null) { unknown=true; continue; }
    qty += converted; known=true;
  }
  return {qty:roundQty(qty),known,unknown};
}
export const unitChoices = [{value:'',label:'each'},...Object.entries(UNITS).map(([value,u])=>({value,label:u.label}))];
