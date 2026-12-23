import { videoLink, checkVideoKey, analyzeVideo, MAX_INLINE } from './video.js';
import { prepareVideo, VIDEO_TYPES, fileType, MAX_FILE } from './video-file.js';
import { videoKey, setVideoKey, forgetVideoKey } from './video-key.js';

// Shared by the Add menu, a failed description import, Android shares and Profile.
// No video, URL or key is sent on file selection or when opening settings.
export async function videoPanel({ sheet, icon, esc, signal, back, readDescription, review,
  url = '', file = null, auto = false, settings = false }) {
  let key = await videoKey();
  if (signal.aborted) return;
  let job;
  const root = sheet.el;
  const get = (selector) => root.querySelector(selector);
  sheet.set(`
    ${settings ? '' : `<button type="button" class="link-btn back-link" id="videoBack">${icon('back')} Back</button>`}
    <h2 class="sheet-title">${settings ? 'Video imports' : 'Analyze video'}</h2>
    <form id="videoForm" class="stack video-form">
      <p>Forkful uses the visuals and audio to build a recipe you can edit.</p>
      <fieldset class="stack">
        <div class="stack" ${settings ? 'hidden' : ''}>
          <div class="stack" id="videoLinkRow">
            <label for="videoUrl">Public YouTube video or Short</label>
            <div class="paste-row">
              <input id="videoUrl" type="text" inputmode="url" autocomplete="off" autocapitalize="off" spellcheck="false" placeholder="Paste a YouTube link" value="${esc(url)}">
              ${navigator.clipboard?.readText ? '<button type="button" class="btn soft sm" id="videoPaste">Paste</button>' : ''}
            </div>
          </div>
          <button type="button" class="btn soft full" id="pickVideo">${icon('upload')} Choose a video file</button>
          <input type="file" id="videoFile" accept="${VIDEO_TYPES}" hidden>
          <div id="selectedVideo" class="video-selected" hidden>
            ${icon('play')}<span></span><button type="button" class="icon-btn sm" id="clearVideo" aria-label="Remove video">${icon('x')}</button>
          </div>
          <p class="video-hint" id="videoHint"></p>
        </div>
        <div class="video-connection stack">
          <div id="videoConnected" class="video-selected">
            ${icon('sparkle')}<span>Gemini connected</span>
            <button type="button" id="forgetVideo" class="link-btn">Disconnect</button>
          </div>
          <div id="videoSetup" class="stack">
            <strong>Connect Google Gemini</strong>
            <p>Get a dedicated key in <a href="https://aistudio.google.com/apikey" target="_blank" rel="noopener noreferrer">Google AI Studio</a>. Choose a free-tier project with billing off to avoid charges.</p>
            <label class="field"><span>Gemini API key</span>
              <input id="videoKey" type="password" autocomplete="off" autocapitalize="off" autocorrect="off" spellcheck="false" maxlength="512" placeholder="Paste your key here">
            </label>
            <label class="remember-key"><input type="checkbox" id="rememberVideo"> Keep connected on this device</label>
            <p class="video-hint">Check this for automatic imports from the Android share menu.</p>
            <details>
              <summary>Setup & privacy</summary>
              <p>In AI Studio, choose Create API key and select or create a project. Use a Gemini-only key. Google may require project verification. A new key can take a minute to work.</p>
              <p>For adult developers. Use a trusted device. If you keep the key here, Forkful stores it encrypted in this browser, outside recipe backups. Scripts on this site can still use it. Otherwise it lasts until this page closes or reloads.</p>
              <p>Google may use free-tier inputs and responses to improve its products. Avoid sensitive clips. Paid projects may incur charges. <a href="https://ai.google.dev/gemini-api/terms" target="_blank" rel="noopener noreferrer">Google terms</a></p>
            </details>
          </div>
          <p class="video-hint">Google analyzes imported YouTube links automatically and files only when you tap Analyze. Free-tier clips may be reviewed.</p>
        </div>
      </fieldset>
      <div id="videoStatus" role="status" aria-live="polite"></div>
      <button type="submit" class="btn primary full" id="videoGo"></button>
      <button type="button" class="btn soft full" id="stopVideo" hidden>Cancel</button>
      <button type="button" class="btn ghost full" id="descriptionOnly" hidden>Read the written description only</button>
    </form>`);
  root.parentElement.scrollTop = 0;
  const form = get('#videoForm');
  const input = get('#videoUrl');
  const secret = get('#videoKey');
  const submit = get('#videoGo');
  const status = get('#videoStatus');
  const description = get('#descriptionOnly');
  const stop = get('#stopVideo');

  function refresh() {
    get('#videoConnected').hidden = !key;
    get('#videoSetup').hidden = !!key;
    secret.required = !key;
    get('#videoLinkRow').hidden = !!file;
    get('#pickVideo').hidden = !!file;
    get('#selectedVideo').hidden = !file;
    if (file) get('#selectedVideo span').textContent = file.name + ' · ' + (file.size / 1e6).toFixed(1) + ' MB';
    get('#videoHint').textContent = file
      ? (file.size > MAX_INLINE ? 'Keep Forkful open as it shrinks the clip on this device. This takes about as long as the video.' : 'The clip will be sent with its original audio.')
      : 'For other apps, choose an MP4, MOV or WebM clip. Up to 3 minutes and 300 MB.';
    description.hidden = settings || !!file || !videoLink(input.value) || !!job;
    get('fieldset').disabled = !!job;
    submit.hidden = !!job;
    submit.textContent = settings ? (key ? 'Done' : 'Connect Gemini') : key ? 'Analyze video' : 'Connect & analyze';
    stop.hidden = !job;
  }
  function error(message) {
    status.innerHTML = `<div class="error" role="alert">${esc(message)}</div>`;
  }
  function progress(message) {
    status.innerHTML = `<div class="loading"><span class="spinner"></span>${esc(message)}</div>`;
  }
  const cancel = () => { job?.abort(); };
  signal.addEventListener('abort', cancel, { once: true });
  get('#videoBack')?.addEventListener('click', () => { cancel(); back(); });
  stop.onclick = cancel;
  description.onclick = () => readDescription(videoLink(input.value));
  input.oninput = () => { status.textContent = ''; refresh(); };
  get('#videoPaste')?.addEventListener('click', async () => {
    try { input.value = (await navigator.clipboard.readText()).trim(); input.oninput(); }
    catch { error('Long-press the link field and paste your link.'); }
  });
  get('#pickVideo').onclick = () => get('#videoFile').click();
  get('#videoFile').onchange = (event) => {
    const selected = event.target.files[0];
    if (!selected) return;
    file = selected;
    event.target.value = '';
    status.textContent = '';
    refresh();
  };
  get('#clearVideo').onclick = () => { file = null; input.oninput(); };
  get('#forgetVideo').onclick = async () => {
    try {
      await forgetVideoKey();
      key = '';
      status.textContent = 'Disconnected. You can connect a different key here.';
      refresh();
    } catch { error('Couldn’t clear browser storage. Clear this site’s video connection in your browser.'); }
  };

  form.onsubmit = async (event) => {
    event.preventDefault();
    if (job || signal.aborted) return;
    if (settings && key) return sheet.close();
    const link = videoLink(input.value);
    if (!settings && !file && !link) return error('Paste a public YouTube link or choose a video file.');
    if (file && (!file.size || !fileType(file) || file.size > MAX_FILE)) return error('Choose an MP4, MOV or WebM clip up to 300 MB.');
    job = new AbortController();
    const task = job.signal;
    refresh();
    try {
      if (!key) {
        progress('Checking your connection…');
        const candidate = secret.value.trim();
        await checkVideoKey(candidate, task);
        task.throwIfAborted();
        try { await setVideoKey(candidate, get('#rememberVideo').checked); }
        catch { throw new Error('Couldn’t remember the key. Uncheck “Keep connected” and try again.'); }
        key = candidate;
        secret.value = '';
        task.throwIfAborted();
        refresh();
        if (settings) {
          status.textContent = 'Connected. Share a YouTube Short to Forkful or paste its link.';
          return;
        }
      }
      let clip;
      if (file) {
        progress('Preparing your clip…');
        clip = await prepareVideo(file, task, (percent) => progress('Shrinking video on this device… ' + percent + '%'));
      }
      task.throwIfAborted();
      progress('Analyzing video and audio…');
      const data = await analyzeVideo({ link, file: clip, key, signal: task });
      task.throwIfAborted();
      review(data);
    } catch (err) {
      if (!task.aborted) error(err.message || 'Couldn’t analyze this video.');
      else status.textContent = 'Canceled. No recipe was saved.';
    } finally {
      job = null;
      if (!signal.aborted) {
        refresh();
        if (status.textContent) status.scrollIntoView({ block: 'nearest' });
      }
    }
  };
  refresh();
  if (auto && key && !file && videoLink(url)) form.requestSubmit();
}
