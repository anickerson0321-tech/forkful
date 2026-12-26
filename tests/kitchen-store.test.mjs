import test from 'node:test';
import assert from 'node:assert/strict';

test('adding new stock and moving a past-date batch preserve its old deadline and identity', async () => {
  const storage = new Map();
  globalThis.localStorage = { getItem: (k) => storage.get(k) || null, setItem: (k, v) => storage.set(k, v) };
  const K = await import('../js/kitchen.js');
  const S = await import('../js/store.js');
  const date = new Date();
  date.setDate(date.getDate() - 6);
  const old = K.makePantryItem('1 lb cooked chicken', 'fridge', date);
  S.state.pantry = [old];
  const original = structuredClone(old);
  S.addPantryText('2 lb cooked chicken', 'fridge');
  assert.equal(S.state.pantry.length, 2);
  assert.deepEqual(old, original);
  S.updatePantryItem(old.id, {location:'freezer'});
  assert.equal(old.useBy, original.useBy);
  assert.equal(old.location, 'freezer');
  assert.equal(K.availableStock(S.state.pantry).length, 1);
  const saved = JSON.parse(storage.get('forkful:v1'));
  assert.equal(saved.pantry.length, 2);
  assert.equal(saved.pantry.find(p => p.id === old.id).useBy, original.useBy);
  S.removePantryItem(old.id);
  assert.equal(S.state.pantry.length, 1);
});
