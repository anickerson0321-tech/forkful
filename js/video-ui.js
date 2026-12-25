import { videoLink, checkVideoKey, analyzeVideo } from './video.js';
import { VIDEO_TYPES } from './video-file.js';
import { analyzeLocalClip } from './video-local.js';
import { videoKey, setVideoKey, forgetVideoKey } from './video-key.js';

// Shared by the Add menu, a failed description import, Android shares and Profile.
// No video, URL or key is sent on file selection or when opening settings.
export async function videoPanel({ sheet, icon, esc, signal, back, readDescription, review,
  url = '', file = null, cloud = false, settings = false }) {
  // Local clip reading does not need to load the remembered developer key.
  let key = settings || cloud ? await videoKey() : '';
  if (signal.aborted) return;
  let job;
  let showCloud = settings || cloud;
  const root = sheet.el;
  const get = (selector) => root.querySelector(selector);
  sheet.set(`
    ${settings ? '' : `<button type="button" class="link-btn back-link" id="videoBack">${icon('back')} Back</button>`}
    <h2 class="sheet-title">${settings ? 'Video imports' : 'Analyze video'}</h2>
    <form id="videoForm" class="stack video-form">
      <p>Choose a saved clip to read on-screen text and speech without a key, or use the written-description import for links.</p>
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
        <div class="stack" id="localVideoPanel" hidden><p class="video-hint">Experimental local reader: up to 90 seconds and 100 MB. First use downloads roughly 75 MB of models; Wi-Fi recommended. Video stays on this device. Unlabelled visual actions may be missed.</p><button type="button" class="btn primary full" id="localVideoGo">Read clip on this device</button></div>
        <div class="video-connection stack" id="cloudVideoPanel">
          <div id="videoConnected" class="video-selected">
            ${icon('sparkle')}<span>Gemini connected</span>
            <button type="button" id="forgetVideo" class="link-btn">Disconnect</button>
          </div>
          <div id="videoSetup" class="stack">
            <strong>Optional developer connection</strong>
            <p>Optional developer connection only. Read <a href="https://aistudio.google.com/docs/terms#use-restrictions" target="_blank" rel="noopener noreferrer">Google’s eligibility and privacy terms</a> before using a key. Personal users can use the local file reader instead. Keep billing off.</p>
            <label class="field"><span>Gemini API key</span>
              <input id="videoKey" type="password" autocomplete="off" autocapitalize="off" autocorrect="off" spellcheck="false" maxlength="512" placeholder="Paste your key here">
            </label>
            <label class="remember-key"><input type="checkbox" id="rememberVideo"> Keep connected on this device</label>
            <p class="video-hint">Remembering a key makes an optional, explicit analysis easier. Ordinary shares always check the written recipe first.</p>
            <details>
              <summary>Setup & privacy</summary>
              <p>Only eligible adult professional or business developers should connect a Gemini-only key. Do not send sensitive, confidential or personal information on the free tier.</p>
              <p>For adult developers. Use a trusted device. If you keep the key here, Forkful stores it encrypted in this browser, outside recipe backups. Scripts on this site can still use it. Otherwise it lasts until this page closes or reloads.</p>
              <p>Google may use free-tier inputs and responses to improve its products. Avoid sensitive clips. Paid projects may incur charges. <a href="https://ai.google.dev/gemini-api/terms" target="_blank" rel="noopener noreferrer">Google terms</a></p>
            </details>
          </div>
          <p class="video-hint">Only an explicit Gemini analysis sends the public YouTube link to Google. Google’s developer terms limit eligibility; personal users should use written import or the local clip reader. Free-tier submissions may be reviewed.</p>
        </div>
      </fieldset>
      <div id="videoStatus" role="status" aria-live="polite"></div>
      <button type="submit" class="btn primary full" id="videoGo"></button>
      <button type="button" class="btn soft full" id="stopVideo" hidden>Cancel</button>
      <button type="button" class="btn soft full" id="descriptionOnly" hidden>Check the written recipe</button>
      <button type="button" class="btn ghost full" id="openCloud" hidden>Optional Gemini analysis (developer)</button>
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
    secret.required = showCloud && !key && !file;
    get('#localVideoPanel').hidden=!!settings || !file;
    get('#cloudVideoPanel').hidden = !showCloud || (!!file && !settings);
    get('#videoLinkRow').hidden = !!file;
    get('#pickVideo').hidden = !!file;
    get('#selectedVideo').hidden = !file;
    if (file) get('#selectedVideo span').textContent = file.name + ' · ' + (file.size / 1e6).toFixed(1) + ' MB';
    get('#videoHint').textContent = file
      ? 'The local reader uses sampled text and spoken English; keep Forkful open.'
      : 'For saved clips, choose an MP4, MOV or WebM up to 90 seconds and 100 MB.';
    description.hidden = settings || !!file || !videoLink(input.value) || !!job;
    get('fieldset').disabled = !!job;
    get('#openCloud').hidden = settings || !!file || !videoLink(input.value) || showCloud || !!job;
    submit.hidden = !!job || !showCloud || (!!file && !settings);
    submit.textContent = settings ? (key ? 'Done' : 'Connect Gemini') : key ? 'Analyze with Gemini' : 'Connect & analyze with Gemini';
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
  get('#openCloud').onclick = async () => {
    get('#openCloud').disabled = true;
    key = await videoKey();
    if (signal.aborted) return;
    showCloud = true;
    refresh();
  };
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

  get('#localVideoGo').onclick = async () => {
    if (!file || job || signal.aborted) return;
    job = new AbortController();
    const task = job.signal;
    refresh();
    try {
      const data=await analyzeLocalClip(file,task,progress);
      task.throwIfAborted();
      review(data);
    } catch(err) {
      if (!task.aborted) error(err.message || 'Could not read this clip locally.');
      else status.textContent='Canceled. No recipe was saved.';
    } finally {
      job=null;
      if (!signal.aborted) refresh();
    }
  };

  form.onsubmit = async (event) => {
    event.preventDefault();
    if (job || signal.aborted || !showCloud || (file && !settings)) return;
    if (settings && key) return sheet.close();
    const link = videoLink(input.value);
    if (!settings && !file && !link) return error('Paste a public YouTube link or choose a video file.');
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
          status.textContent = 'Connected. Optional Gemini analysis is available when you explicitly choose it.';
          return;
        }
      }
      task.throwIfAborted();
      progress('Analyzing public YouTube video and audio…');
      const data = await analyzeVideo({ link, key, signal: task });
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
}
