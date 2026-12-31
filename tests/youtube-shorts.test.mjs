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

const creatorPage = 'https://www.chefadora.com/recipe/baked-chicken-shells';
const creatorTitle = 'Baked Chicken Shells';
const shortTeaser = (caption) => html({videoDetails: {videoId:id, title:creatorTitle, shortDescription:caption}});
const written = (name = creatorTitle, instructions = ['Mix the shells and chicken.','Bake 25 minutes.']) => '<html><script type="application/ld+json">' + JSON.stringify({
  '@context':'https://schema.org','@type':'Recipe',name,
  recipeYield:'4 servings', recipeIngredient:['8 oz shells','1 lb chicken'],
  recipeInstructions:instructions, author:{name:'Recipe creator'},
}) + '</script></html>';

test('previews a complete title-matched written recipe explicitly linked from the creator', async () => {
  const original = globalThis.fetch, calls = [];
  globalThis.fetch = async (raw) => {
    const url = String(raw); calls.push(url);
    if (url === watch) return new Response(shortTeaser('Full recipe: '+creatorPage));
    if (url === creatorPage) return new Response(written());
    throw new Error('unexpected URL: '+url);
  };
  try {
    const r = await importFromUrl(short,{useProxy:false});
    assert.equal(r.title,creatorTitle);
    assert.equal(r.source.url,creatorPage);
    assert.equal(r.source.name,'Recipe creator');
    assert.equal(r.servings,4);
    assert.equal(r.linkedRecipe,true);
    assert.equal(r.fromVideo,undefined);
    assert.match(r.notes,/Video was not analyzed/);
    assert.match(r.notes,/youtube\.com\/shorts/);
    assert.deepEqual(calls,[watch,creatorPage]);
  } finally {globalThis.fetch=original}
});

test('rejects unrelated recipe, missing steps and promotions; no speculative searches', async () => {
  const original = globalThis.fetch;
  for (const [caption,page,expected] of [
    ['Full recipe: '+creatorPage,written('Chocolate Chip Cookies'),[watch,creatorPage]],
    ['Full recipe: '+creatorPage,written(creatorTitle,[]),[watch,creatorPage]],
    ['Buy my cookbook for the full recipe: https://www.chefadora.com/shop/item',written(),[watch]],
    ['Full recipe: https://127.0.0.1/private',written(),[watch]],
    ['Full recipe: https://youtube.com/shorts/ABCDEFGHIJK',written(),[watch]],
    ['Full recipe: https://bit.ly/example',written(),[watch]],
    ['Full recipe: https://www.chefadora.com/recipe/abc?token=private',written(),[watch]],
    ['Follow me at '+creatorPage,written(),[watch]],
  ]) {
    const calls=[];
    globalThis.fetch=async (url)=>{calls.push(String(url));return new Response(String(url)===watch?shortTeaser(caption):page)};
    try {
      await assert.rejects(importFromUrl(short,{useProxy:false}),ImportError);
      assert.deepEqual(calls,expected,caption);
    } finally {globalThis.fetch=original}
  }
});

test('a complete description wins over linked recipe pages',async()=>{
  const original=globalThis.fetch, calls=[];
  globalThis.fetch=async (url)=>{calls.push(String(url));return new Response(shortTeaser(caption+'\nFull recipe: '+creatorPage));};
  try{
    const r=await importFromUrl(short,{useProxy:false});
    assert.equal(r.source.url,short);
    assert.equal(r.linkedRecipe,undefined);
    assert.deepEqual(calls,[watch]);
  } finally {globalThis.fetch=original}
});

test('recognizes emoji headings and instructions without a formal method heading', () => {
  const parsed = parseYouTubeCaption('🥣 Ingredients:\n• 1 lb chicken\n• 1 cup broth\n• 2 tsp paprika\n🍳 Heat the oven to 400°F.\nBake for 25 minutes.\n#dinner', 'Chicken bake');
  assert.equal(parsed.complete,true);
  assert.equal(parsed.captionReview,true);
  assert.deepEqual(parsed.ingredients,['1 lb chicken','1 cup broth','2 tsp paprika']);
  assert.deepEqual(parsed.instructions,['Heat the oven to 400°F.','Bake for 25 minutes.']);
  assert.equal(parseYouTubeCaption('1 lb chicken\n1 cup broth\nFollow for more!', 'Chicken bake').complete,false);
});

test('reads a headerless measured list followed by actual cooking actions for review', () => {
  const r=parseYouTubeCaption('1 lb chicken\n1 cup broth\nMix together.\nBake for 25 minutes.', 'Chicken bake');
  assert.equal(r.complete,true);
  assert.equal(r.captionReview,true);
  assert.deepEqual(r.ingredients,['1 lb chicken','1 cup broth']);
  assert.deepEqual(r.instructions,['Mix together.','Bake for 25 minutes.']);
});

test('verified public page metadata supplies a caption; unrelated or truncated metadata cannot', () => {
  const content = 'Ingredients:&#10;1 lb chicken&#10;1 cup broth&#10;Directions:&#10;Mix together.';
  const page = (url,desc=content) => '<meta property="og:url" content="'+url+'"><meta property="og:title" content="Chicken bake"><meta name="description" content="'+desc+'">'+' '.repeat(250);
  assert.equal(parseYouTubePage(page(watch),id).complete,true);
  assert.equal(parseYouTubePage(page('https://www.youtube.com/watch?v=abcdefghijk'),id),null);
  assert.equal(parseYouTubePage(page(watch,content+'...'),id).complete,false);
});

test('uses the canonical Shorts layout when the watch page is unreachable', async () => {
  const original=globalThis.fetch, calls=[];
  const shortsUrl='https://www.youtube.com/shorts/'+id;
  globalThis.fetch=async raw=>{
    const url=String(raw); calls.push(url);
    if(url===shortsUrl) return new Response(panel);
    throw new TypeError('blocked');
  };
  try {
    const r=await importFromUrl(short);
    assert.equal(r.title,title);
    assert.equal(r.ingredients.length,5);
    assert(calls.includes(shortsUrl));
  } finally {globalThis.fetch=original;}
});

test('oEmbed title helps find a written alternative but never claims to analyze the video', async () => {
  const original=globalThis.fetch;
  globalThis.fetch=async raw=>{
    if(String(raw).startsWith('https://www.youtube.com/oembed?')) return Response.json({provider_name:'YouTube',title:'Crispy Chicken Bake',author_name:'Creator'});
    throw new TypeError('blocked');
  };
  try{
    await assert.rejects(importFromUrl(short),err=>err instanceof ImportError &&
      err.partial.title==='Crispy Chicken Bake' && err.partial.source.name==='Creator' && !err.partial.ingredients);
  } finally {globalThis.fetch=original;}
});

test('creator recipe links accept known marketing tracking only, and strip it from requests', async () => {
  const original=globalThis.fetch, calls=[];
  globalThis.fetch=async raw=>{const url=String(raw); calls.push(url); return new Response(url===watch ? shortTeaser('Full recipe: '+creatorPage+'?utm_source=youtube&fbclid=example') : written());};
  try{
    const r=await importFromUrl(short,{useProxy:false});
    assert.equal(r.source.url,creatorPage);
    assert.deepEqual(calls,[watch,creatorPage]);
  } finally {globalThis.fetch=original;}
});
