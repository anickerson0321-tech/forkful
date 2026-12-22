import test from 'node:test';
import assert from 'node:assert/strict';
import { youtubeVideoId, parseYouTubePage, parseYouTubeCaption } from '../js/parse.js';
import { importFromUrl, ImportError } from '../js/import.js';

const id = 'ARnRD7k-Oiw';
const short = 'https://youtube.com/shorts/' + id + '?is=example';
const watch = 'https://www.youtube.com/watch?v=' + id;
// Synthetic caption with the same structure as a creator's meal-prep Short.
const title = 'Baked chicken shells (23g protein per meal)';
const caption = [
  '350 cals 23g protein 10g fat 42g carbs', '', 'Cookbook in bio', '',
  'Ingredients: this makes 6 meals', '', '8 oz shell pasta', '1 cup broth',
  '1 lb chicken', '', 'Seasoning blend:', '1 tsp salt', '', 'Directions:',
  '1. Heat oven to 400°F.', '2. Mix and bake for 25 minutes.', '',
  'Follow for more', '#mac&cheese #mealprep',
].join('\n');
const html = (obj) => '<html><script>var data = ' + JSON.stringify(obj) + ';</script>' + ' '.repeat(250) + '</html>';
const panel = html({
  currentVideoEndpoint: { watchEndpoint: { videoId: id } },
  videoPrimaryInfoRenderer: { title: { runs: [{ text: title }] } },
  videoSecondaryInfoRenderer: { owner: { videoOwnerRenderer: { title: { runs: [{ text: 'Recipe creator' }] } } },
    attributedDescription: { content: caption } },
});

test('normalizes a shared Shorts URL, a watch URL, and a youtu.be link without accepting spoofed hosts', () => {
  assert.equal(youtubeVideoId(short), id);
  assert.equal(youtubeVideoId(watch), id);
  assert.equal(youtubeVideoId('https://youtu.be/' + id + '?si=example'), id);
  assert.equal(youtubeVideoId('https://notyoutube.com/shorts/' + id), '');
  assert.equal(youtubeVideoId('https://youtube.com/playlist?list=abc'), '');
});

test('reads 6 servings, distinct ingredient sections, cooking steps, and reported per-meal macros', () => {
  const parsed = parseYouTubeCaption(caption, title);
  assert.equal(parsed.complete, true);
  assert.equal(parsed.servings, 6);
  assert.deepEqual(parsed.ingredients, ['8 oz shell pasta', '1 cup broth', '1 lb chicken', '## Seasoning blend', '1 tsp salt']);
  assert.deepEqual(parsed.instructions, ['Heat oven to 400°F.', 'Mix and bake for 25 minutes.']);
  assert.deepEqual(parsed.nutrition, { calories: 350, protein: 23, fat: 10, carbs: 42 });
});

test('extracts both player details and rendered creator description, only for the requested video', () => {
  const raw = html({ videoDetails: { videoId: id, title, author: 'Recipe creator', shortDescription: caption } });
  assert.deepEqual(parseYouTubePage(raw, id), parseYouTubePage(panel, id));
  assert.equal(parseYouTubePage(raw, 'abcdefghijkl'), null);
  assert.equal(parseYouTubePage(html({ videoDetails: { videoId: 'abcdefghijk', shortDescription: caption } }), id), null);
});

test('never treats a teaser or a description without directions as a complete recipe', () => {
  assert.equal(parseYouTubeCaption('Check my bio for the recipe!', title).complete, false);
  assert.equal(parseYouTubeCaption('Ingredients:\n2 eggs\n1 cup milk', title).complete, false);
});

test('imports the canonical watch page even when a faster relay returns a teaser', async () => {
  const original = globalThis.fetch;
  const calls = [];
  globalThis.fetch = async (url) => {
    calls.push(String(url));
    if (String(url) === watch) throw new TypeError('CORS');
    if (String(url).startsWith('https://r.jina.ai/')) return new Response(panel);
    return new Response(html({ videoDetails: { videoId: id, title, shortDescription: 'See my cookbook!' } }));
  };
  try {
    const found = await importFromUrl(short);
    assert.equal(found.title, title);
    assert.equal(found.servings, 6);
    assert.equal(found.instructions.length, 2);
    assert.equal(found.source.url, short);
    assert.equal(found.source.name, 'Recipe creator');
    assert(calls.includes(watch));
    assert(!calls.includes(short));
  } finally { globalThis.fetch = original; }
});

test('honors disabled relays and leaves partial captions for review instead of saving a false recipe', async () => {
  const original = globalThis.fetch;
  const calls = [];
  globalThis.fetch = async (url) => {
    calls.push(String(url));
    return new Response(html({ videoDetails: { videoId: id, title, shortDescription: 'Ingredients:\n2 eggs\n1 cup milk' } }));
  };
  try {
    await assert.rejects(importFromUrl(short, { useProxy: false }), (err) =>
      err instanceof ImportError && err.partial.caption.includes('2 eggs') && err.partial.title === title);
    assert.deepEqual(calls, [watch]);
  } finally { globalThis.fetch = original; }
});
