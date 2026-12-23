import test from 'node:test';
import assert from 'node:assert/strict';
import { readFile } from 'node:fs/promises';
import { analyzeVideo, videoLink, videoRecipe, checkVideoKey, MAX_INLINE } from '../js/video.js';
import { prepareVideo, MAX_FILE } from '../js/video-file.js';
import { videoKey, setVideoKey, forgetVideoKey } from '../js/video-key.js';

const key = 'test-only-placeholder';
const id = 'clip123ABcd';
const link = 'https://youtube.com/shorts/' + id + '?si=exampleToken';
const canonical = 'https://www.youtube.com/watch?v=' + id;
// Deliberately synthetic. These are transport and parsing tests, not the contents of the Short.
const example = {
  isRecipe: true, title: 'Roast potato wedges',
  ingredients: [{ amount: '3', name: 'potatoes' }, { amount: '', name: 'pepper' }],
  instructions: ['Slice the potatoes.', 'Bake at 425°F for 30 minutes.'],
  checks: ['Check the oven setting at 0:18.'], cookTime: 30, prepTime: null, servings: null,
};
const result = (body = example) => Response.json({ candidates: [{ finishReason: 'STOP',
  content: { parts: [{ thought: true, text: 'skip' }, { text: JSON.stringify(body) }] } }] });

test('public YouTube links are normalized without tracking, lookalikes or playlist URLs', () => {
  assert.equal(videoLink('See this ' + link), canonical);
  assert.equal(videoLink('youtu.be/' + id + '.'), canonical);
  assert.equal(videoLink('https://m.youtube.com/watch?v=' + id + '&t=20'), canonical);
  for (const url of ['https://notyoutube.com/shorts/' + id, 'https://youtube.com.evil.test/watch?v=' + id,
    'https://youtube.com@other.test/' + id, 'https://youtube.com/playlist?list=example', 'https://youtu.be/short', '']) {
    assert.equal(videoLink(url), '');
  }
});

test('both Shorts go directly to the video model as media, never via an HTML or caption relay', async (t) => {
  const wanted = [id, 'clip_456-ab'];
  const requests = [];
  t.mock.method(globalThis, 'fetch', async (url, options) => {
    requests.push({ url, options });
    return result();
  });
  for (const video of wanted) {
    const item = await analyzeVideo({ link: link.replace(id, video), key });
    assert.equal(item.source.url, canonical.replace(id, video));
    assert.equal(item.source.platform, 'youtube');
    assert.equal(item.fromVideo, true);
  }
  assert.equal(requests.length, 2);
  for (const [i, { url, options }] of requests.entries()) {
    assert.match(url, /^https:\/\/generativelanguage\.googleapis\.com\/v1beta\/models\/gemini-[\w.-]+:generateContent$/);
    assert.equal(options.method, 'POST');
    assert.equal(options.headers['x-goog-api-key'], key);
    assert.equal(options.redirect, 'error');
    assert.equal(options.credentials, 'omit');
    assert.equal(options.body.includes(key), false);
    assert.equal(options.body.includes('exampleToken'), false);
    const req = JSON.parse(options.body);
    const [media, instruction] = req.contents[0].parts;
    assert.deepEqual(media.fileData, { fileUri: canonical.replace(id, wanted[i]) });
    assert.equal(media.videoMetadata.fps, 2);
    assert.match(instruction.text, /narration/);
    assert.ok(req.generationConfig.responseJsonSchema.required.includes('instructions'));
  }
});

test('a clip sends the original media bytes and no local filename or secondary source', async (t) => {
  const bytes = new Uint8Array(49951).map((_, i) => i % 249);
  const file = new File([bytes], 'personal name.mp4', { type: 'video/mp4' });
  let sent;
  t.mock.method(globalThis, 'fetch', async (_, request) => { sent = request.body; return result(); });
  const media = await prepareVideo(file, new AbortController().signal);
  const draft = await analyzeVideo({ file: media, key, link });
  const part = JSON.parse(sent).contents[0].parts[0];
  assert.equal(part.inlineData.mimeType, file.type);
  assert.equal(part.inlineData.data, Buffer.from(bytes).toString('base64'));
  assert.ok(!part.fileData && !sent.includes('personal name') && !sent.includes(id));
  assert.equal(draft.source.url, canonical);
  assert.equal(videoRecipe(example).source.platform, 'video');
});

test('QuickTime videos use the MOV media type accepted by the video model', async (t) => {
  let part;
  t.mock.method(globalThis, 'fetch', async (_, request) => {
    part = JSON.parse(request.body).contents[0].parts[0];
    return result();
  });
  const file = new File(['synthetic'], 'testing.mov', { type: 'video/quicktime' });
  await analyzeVideo({ key, file });
  assert.equal(part.inlineData.mimeType, 'video/mov');
});

test('unknown quantities stay blank, times are validated, and generated text cannot inject settings, URLs or images', () => {
  const r = videoRecipe({ ...example, id: 'bad', image: 'http://bad.test', source: { url: 'javascript:bad' },
    servings: 200, settings: {}, prepTime: '4', instructions: ['Mix.\nServe.', null, {}] });
  assert.deepEqual(r.ingredients, ['3 potatoes', 'pepper']);
  assert.match(r.notes, /pepper/);
  assert.match(r.notes, /0:18/);
  assert.deepEqual(r.instructions, ['Mix. Serve.']);
  assert.equal(r.prepTime, null);
  assert.equal(r.cookTime, 30);
  assert.equal(r.servings, null);
  assert.equal(r.image, '');
  assert.equal(r.source.url, '');
  assert.equal(r.id, undefined);
  assert.equal(r.settings, undefined);
});

test('no recipe, incomplete output and empty results never become recipes', async (t) => {
  for (const data of [null, {}, { ...example, isRecipe: false }, { ...example, ingredients: [null] }, { ...example, instructions: [] }]) {
    assert.throws(() => videoRecipe(data), /enough of a recipe/);
  }
  const queue = [Response.json({}), Response.json({ candidates: [{ finishReason: 'MAX_TOKENS' }] }),
    Response.json({ candidates: [{ content: { parts: [{ text: 'not json' }] } }] })];
  t.mock.method(globalThis, 'fetch', async () => queue.shift());
  while (queue.length) await assert.rejects(analyzeVideo({ key, link }), /complete analysis|recipe result/);
});

test('no network for a bad link, missing key, disallowed file, over-limit file, or canceled analysis', async (t) => {
  const fn = t.mock.method(globalThis, 'fetch', async () => result());
  await assert.rejects(analyzeVideo({ key, link: 'https://other.test/recipe' }), /YouTube/);
  await assert.rejects(analyzeVideo({ key: '', link }), /API key/);
  await assert.rejects(analyzeVideo({ key, file: new Blob(['hello'], { type: 'text/html' }) }), /MP4/);
  await assert.rejects(analyzeVideo({ key, file: { type: 'video/mp4', size: MAX_INLINE + 1 } }), /smaller/);
  await assert.rejects(prepareVideo({ type: 'video/mp4', size: MAX_FILE + 1 }, new AbortController().signal), /300 MB/);
  await assert.rejects(analyzeVideo({ key, link, signal: AbortSignal.abort() }), { name: 'AbortError' });
  assert.equal(fn.mock.callCount(), 0);
});

test('auth check is a model metadata request and errors do not display secrets', async (t) => {
  const requests = [];
  const errors = [401, 403, 429, 503];
  t.mock.method(globalThis, 'fetch', async (url, opts) => {
    requests.push([url, opts]);
    return opts.method === 'GET' ? Response.json({ name: 'models/test', supportedGenerationMethods: ['generateContent'] })
      : Response.json({ error: { message: key } }, { status: errors.shift() });
  });
  await checkVideoKey(key);
  assert.equal(requests[0][1].body, undefined);
  assert.equal(requests[0][1].method, 'GET');
  for (const re of [/authorize/, /authorize/, /limit/, /unavailable/]) {
    await assert.rejects(analyzeVideo({ key, link }), (err) => !err.message.includes(key) && re.test(err.message));
  }
});

test('canceling an in-flight analysis stops the provider request', async (t) => {
  const stop = new AbortController();
  t.mock.method(globalThis, 'fetch', (_, { signal }) => new Promise((resolve, reject) => {
    signal.addEventListener('abort', () => reject(signal.reason));
  }));
  const pending = analyzeVideo({ key, link, signal: stop.signal });
  stop.abort();
  await assert.rejects(pending, { name: 'AbortError' });
});

test('session key works when device storage is unavailable and is excluded from Forkful backup', async (t) => {
  Object.defineProperty(globalThis, 'localStorage', { configurable: true, value: { getItem: () => null, setItem: () => {} } });
  t.after(() => { delete globalThis.localStorage; });
  const { exportData, state, addRecipeToGroceries } = await import('../js/store.js');
  addRecipeToGroceries(videoRecipe(example), 2);
  assert.equal(state.groceries[0].qty, 6);
  await setVideoKey(key, false);
  assert.equal(await videoKey(), key);
  assert.equal(exportData().includes(key), false);
  await forgetVideoKey().catch(() => {});
  assert.equal(await videoKey(), '');
});

test('Android share target accepts clips alongside images, with offline modules cached', async () => {
  const manifest = JSON.parse(await readFile(new URL('../manifest.webmanifest', import.meta.url)));
  const files = manifest.share_target.params.files;
  assert.ok(files.some((p) => p.name === 'image'));
  assert.ok(files.some((p) => p.name === 'video' && p.accept.includes('video/mp4')));
  const worker = await readFile(new URL('../sw.js', import.meta.url), 'utf8');
  for (const name of ['video', 'video-key', 'video-file', 'video-ui']) assert.ok(worker.includes("./js/" + name + ".js"));
});
