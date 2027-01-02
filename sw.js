// Offline support and Android share target.
// App files load from the network when online (so updates show up right away)
// and fall back to the saved copy when offline.
const CACHE = 'forkful-v18';
const VIDEO_CACHE = 'forkful-video-assets-v1';
const SHARE_CACHE = 'forkful-share';
const SHELL = [
  './', './index.html', './css/app.css', './js/app.js', './js/recipe-file.js', './js/schedule.js', './js/parse.js', './js/store.js', './js/samples.js', './js/import.js', './js/kitchen.js', './js/inventory.js', './js/receipt.js', './js/receipt-ui.js', './js/discover.js',
  './js/video.js', './js/video-ui.js', './js/video-file.js', './js/video-key.js', './js/video-local.js', './js/video-local-evidence.js', './js/video-local-speech.js',
  './manifest.webmanifest', './icons/icon.svg', './icons/icon-192.png', './icons/icon-180.png',
];

self.addEventListener('install', (e) => {
  e.waitUntil(caches.open(CACHE).then((c) => c.addAll(SHELL)).then(() => self.skipWaiting()));
});

self.addEventListener('activate', (e) => {
  e.waitUntil(
    caches.keys()
      .then((keys) => Promise.all(keys.filter((k) => (/^forkful-v\d+$/.test(k) && k !== CACHE) || (/^forkful-video-assets-v\d+$/.test(k) && k !== VIDEO_CACHE)).map((k) => caches.delete(k))))
      .then(() => self.clients.claim()),
  );
});

// Use a one-time cache entry so concurrent shares cannot swap a link or file.
// Shared links only auto-start written import; selecting a cloud service is explicit.
async function handleShare(request) {
  const redirect = (query) => Response.redirect(new URL('./?' + query + '#/recipes', self.registration.scope).href, 303);
  const origin = request.headers.get('Origin');
  if (origin && origin !== 'null' && origin !== self.location.origin) return redirect('shareError=source');
  if (['cross-site', 'same-site'].includes(request.headers.get('Sec-Fetch-Site'))) return redirect('shareError=source');
  const id = Date.now() + '-' + crypto.randomUUID();
  try {
    const form = await request.formData();
    const cache = await caches.open(SHARE_CACHE);
    // Clean up abandoned handoffs on the next share.
    const old = (await cache.keys()).filter((req) => {
      const stamp = new URL(req.url).pathname.match(/\/shared-(?:image|text|video)-(\d+)-/);
      return stamp && Date.now() - Number(stamp[1]) > 600000;
    });
    await Promise.all(old.map((req) => cache.delete(req)));
    const kind = form.get('video')?.size ? 'video' : 'image';
    const file = form.get(kind);
    if (file?.size > 300000000) return redirect('shareError=size');
    const text = ['url', 'text', 'title'].map((k) => form.get(k)).filter((v) => typeof v === 'string' && v).join(' ');
    await cache.put('shared-text-' + id, new Response(text));
    if (file?.size) {
      const type = file.type || (kind === 'video' ? 'video/mp4' : 'image/jpeg');
      await cache.put('shared-' + kind + '-' + id, new Response(file, { headers: { 'Content-Type': type } }));
    }
    return redirect('shared=' + id);
  } catch { return redirect('shareError=storage'); }
}

self.addEventListener('fetch', (e) => {
  const url = new URL(e.request.url);
  if (url.origin !== self.location.origin) return;
  if (e.request.method === 'POST' && url.pathname.endsWith('/share-target')) {
    e.respondWith(handleShare(e.request));
    return;
  }
  if (e.request.method !== 'GET') return;
  // Versioned public inference assets are downloaded on demand (not at app install).
  // Cache only immutable full asset responses, never selected media or user data.
  if (url.pathname.startsWith(new URL('./assets/video-v1/', self.registration.scope).pathname)) {
    e.respondWith((async () => {
      const cache = await caches.open(VIDEO_CACHE);
      const cached = await cache.match(e.request);
      if (cached) return cached;
      const result = await fetch(e.request);
      if (result.ok && result.status === 200) {
        try { await cache.put(e.request, result.clone()); } catch { /* storage may be full */ }
      }
      return result;
    })());
    return;
  }
  const key = e.request.mode === 'navigate' ? './index.html' : e.request;
  e.respondWith(
    fetch(e.request)
      .then((res) => {
        if (res.ok) {
          const copy = res.clone();
          caches.open(CACHE).then((c) => c.put(key, copy));
        }
        return res;
      })
      .catch(() => caches.match(key, { ignoreSearch: e.request.mode === 'navigate' })),
  );
});
