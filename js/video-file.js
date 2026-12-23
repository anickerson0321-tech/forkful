import { MAX_INLINE } from './video.js';

export const MAX_FILE = 300_000_000;
export const VIDEO_TYPES = 'video/mp4,video/webm,video/quicktime,video/mov,.mp4,.webm,.mov';

export function fileType(file) {
  if (['video/mp4', 'video/quicktime', 'video/mov', 'video/webm'].includes(file?.type)) return file.type;
  const extension = file?.name?.split('.').pop().toLowerCase();
  return ({ mp4: 'video/mp4', mov: 'video/quicktime', webm: 'video/webm' })[extension] || '';
}

export async function prepareVideo(file, signal, report) {
  signal.throwIfAborted();
  const type = fileType(file);
  if (!type || !file.size) throw new Error('Choose an MP4, MOV or WebM video.');
  if (file.size > MAX_FILE) throw new Error('Choose a clip under 300 MB or paste its YouTube link.');
  if (file.size <= MAX_INLINE) return file.slice(0, file.size, type);
  // Avoid retaining large uploads on a file server. Re-encode a local, silent-to-the-user
  // copy with the original audio in the recording. This runs at playback speed.
  const unsupported = 'This browser couldn’t shrink the video. Try a clip under 14 MB or a YouTube link.';
  if (!window.MediaRecorder || !window.AudioContext || !HTMLCanvasElement.prototype.captureStream) {
    throw new Error(unsupported);
  }
  const mime = ['video/webm;codecs=vp8,opus', 'video/mp4'].find((m) => MediaRecorder.isTypeSupported(m));
  if (!mime) throw new Error(unsupported);
  const video = document.createElement('video');
  video.playsInline = true;
  video.preload = 'auto';
  const audio = new AudioContext();
  const destination = audio.createMediaStreamDestination();
  const stream = destination.stream;
  const url = URL.createObjectURL(file);
  let recorder, drawTimer, timeout, abort;
  try {
    const ready = audio.resume().catch(() => {});
    audio.createMediaElementSource(video).connect(destination);
    const result = await new Promise((resolve, reject) => {
      abort = () => reject(signal.reason);
      signal.addEventListener('abort', abort, { once: true });
      const fail = () => reject(new Error(unsupported));
      timeout = setTimeout(fail, 20000);
      video.onerror = fail;
      video.onloadeddata = async () => {
        try {
          if (!Number.isFinite(video.duration) || video.duration <= 0 || !video.videoWidth) return fail();
          if (video.duration > 181) return reject(new Error('Trim this video to 3 minutes or less and try again.'));
          await ready;
          signal.throwIfAborted();
          if (audio.state !== 'running') return fail();
          clearTimeout(timeout);
          timeout = setTimeout(fail, (video.duration + 35) * 1000);
          const canvas = document.createElement('canvas');
          const scale = Math.min(1, 896 / Math.max(video.videoWidth, video.videoHeight));
          canvas.width = 2 * Math.round(video.videoWidth * scale / 2);
          canvas.height = 2 * Math.round(video.videoHeight * scale / 2);
          const ctx = canvas.getContext('2d', { alpha: false });
          const draw = () => ctx.drawImage(video, 0, 0, canvas.width, canvas.height);
          draw();
          stream.addTrack(canvas.captureStream(10).getVideoTracks()[0]);
          const chunks = [];
          recorder = new MediaRecorder(stream, {
            mimeType: mime, audioBitsPerSecond: 48000,
            videoBitsPerSecond: Math.min(1300000, Math.floor(80000000 / video.duration) - 48000),
          });
          recorder.onerror = fail;
          recorder.ondataavailable = (e) => { if (e.data.size) chunks.push(e.data); };
          recorder.onstop = () => resolve(new Blob(chunks, { type: mime.split(';')[0] }));
          video.onended = () => { if (recorder.state === 'recording') recorder.stop(); };
          video.ontimeupdate = () => report(Math.round(100 * video.currentTime / video.duration));
          recorder.start(1000);
          drawTimer = setInterval(draw, 100);
          await video.play();
        } catch { fail(); }
      };
      video.src = url;
    });
    if (!video.ended || !result.size || result.size > MAX_INLINE) throw new Error(unsupported);
    return result;
  } finally {
    signal.removeEventListener('abort', abort);
    clearTimeout(timeout);
    clearInterval(drawTimer);
    video.onloadeddata = video.ontimeupdate = video.onerror = video.onended = null;
    if (recorder?.state === 'recording') recorder.stop();
    video.pause();
    video.removeAttribute('src');
    video.load();
    stream.getTracks().forEach((track) => track.stop());
    await audio.close().catch(() => {});
    URL.revokeObjectURL(url);
  }
}
