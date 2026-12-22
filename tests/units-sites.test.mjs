import test from 'node:test';
import assert from 'node:assert/strict';
import { addToGroceryList, groceryAmount } from '../js/parse.js';
import { searchWeb, webSearchUrl } from '../js/import.js';
import { websiteMeals } from '../js/discover.js';

test('US shopping quantities match recipes without changing saved amounts', () => {
  for (const [line, us] of [['750 g potatoes', '1⅔ lb'], ['250 g carrots', '8⅞ oz'], ['500 g ground beef', '1⅛ lb'], ['250 ml cream', '1 cup'], ['1 onion', '1']]) {
    const [item] = addToGroceryList([], line);
    const original = structuredClone(item);
    assert.equal(groceryAmount(item, 'us'), us);
    assert.equal(groceryAmount(item, 'metric'), groceryAmount(original));
    assert.deepEqual(item, original);
  }
  const [item] = addToGroceryList(addToGroceryList([], '250 g beef'), '250 g beef');
  assert.equal(groceryAmount(item, 'us'), '1⅛ lb');
  assert.equal(groceryAmount(addToGroceryList([], '1 lb beef')[0], 'metric'), '455 g');
});

test('source filter rejects lookalikes and general searches include known publishers and other sites', async (t) => {
  const queries = [];
  t.mock.method(globalThis, 'fetch', async (url) => {
    if (url.includes('bing.com/search')) {
      queries.push(new URL(url).searchParams.get('q'));
      return new Response(['other.example', 'fakeallrecipes.com', 'www.allrecipes.com', 'www.simplyrecipes.com'].map((site) =>
        `<item><title>Easy chili</title><link>https://${site}/recipe/chili</link></item>`).join(''));
    }
    return new Response(`<script type="application/ld+json">${JSON.stringify({
      '@type': 'Recipe', name: 'Chili', recipeIngredient: ['1 lb beef', '1 onion', '1 cup beans'],
      recipeInstructions: ['Brown beef and onion.', 'Add beans and simmer.'],
    })}</script>`);
  });
  const { results } = await searchWeb('chili', { site: 'allrecipes.com' });
  assert.deepEqual(results.map((r) => r.site), ['allrecipes.com']);
  assert.equal(queries[0], 'chili recipe site:allrecipes.com');
  assert.equal(new URL(webSearchUrl('chili', 'allrecipes.com')).searchParams.get('q'), queries[0]);
  const meals = await websiteMeals('beef', { useProxy: false });
  assert.ok(queries.some((q) => q.includes('site:foodnetwork.com')));
  assert.equal(meals.length, 4);
  assert.match(meals[0].source.url, /www.allrecipes.com/);
  assert.ok(meals.some((r) => r.source.url.includes('other.example')));
});
