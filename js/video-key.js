// A visitor's own developer key never goes in app state, exports or share links.
// Default lifetime is the open app. Opt-in storage encrypts the key at rest using
// a non-exportable browser key. Same-origin scripts can still use this connection.
let temporary = '';

function record(mode, action) {
  return new Promise((resolve, reject) => {
    const open = indexedDB.open('forkful-video', 1);
    open.onupgradeneeded = () => open.result.createObjectStore('connection');
    open.onerror = open.onblocked = () => reject(new Error('Browser storage is unavailable.'));
    open.onsuccess = () => {
      const db = open.result;
      const transaction = db.transaction('connection', mode);
      transaction.onabort = () => reject(new Error('Video settings could not be changed.'));
      const operation = action(transaction.objectStore('connection'));
      transaction.oncomplete = () => resolve(operation.result);
      db.close();
    };
  });
}

export async function forgetVideoKey() {
  const wasTemporary = !!temporary;
  temporary = '';
  try { await record('readwrite', (store) => store.clear()); }
  catch (error) { if (!wasTemporary) throw error; }
}

export async function setVideoKey(value, remember) {
  if (!remember) {
    await forgetVideoKey().catch(() => {});
    temporary = value;
    return;
  }
  const key = await crypto.subtle.generateKey({ name: 'AES-GCM', length: 256 }, false, ['encrypt', 'decrypt']);
  const iv = crypto.getRandomValues(new Uint8Array(12));
  const bytes = await crypto.subtle.encrypt({ name: 'AES-GCM', iv }, key, new TextEncoder().encode(value));
  await record('readwrite', (store) => store.put({ key, iv, bytes }, 'gemini'));
  temporary = '';
}

export async function videoKey() {
  if (temporary) return temporary;
  try {
    const entry = await record('readonly', (store) => store.get('gemini'));
    if (entry) {
      const bytes = await crypto.subtle.decrypt({ name: 'AES-GCM', iv: entry.iv }, entry.key, entry.bytes);
      return new TextDecoder().decode(bytes);
    }
  } catch { /* Private browsing or an inaccessible key means video import needs setup. */ }
  return '';
}
