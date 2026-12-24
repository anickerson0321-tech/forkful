import { fileType } from './video-file.js';
import { assembleLocalEvidence } from './video-local-evidence.js';

const assets=new URL('../assets/video-v1/',import.meta.url);
let localTextReader;
function loadLocalTextReader(){
  if(window.Tesseract)return Promise.resolve(window.Tesseract);
  localTextReader ||= new Promise((resolve,reject)=>{
    const script=document.createElement('script');
    script.src=new URL('tesseract/tesseract.min.js',assets).href;
    script.onload=()=>resolve(window.Tesseract);
    script.onerror=()=>{localTextReader=null;script.remove();reject(new Error('Could not load the local text reader.'))};
    document.head.append(script);
  });
  return localTextReader;
}

export const LOCAL_MAX_BYTES=100_000_000;
export const LOCAL_MAX_SECONDS=90;

function waitFor(video,event,signal,trigger=()=>{},ms=15000){
  return new Promise((resolve,reject)=>{
    let timer;
    const cleanup=()=>{
      clearTimeout(timer);
      video.removeEventListener(event,done);
      video.removeEventListener('error',fail);
      signal.removeEventListener('abort',abort);
    };
    const done=()=>{cleanup();resolve()};
    const fail=()=>{cleanup();reject(new Error('Could not read video frames in this browser.'))};
    const abort=()=>{cleanup();reject(signal.reason||new DOMException('Canceled','AbortError'))};
    if(signal.aborted)return abort();
    video.addEventListener(event,done,{once:true});
    video.addEventListener('error',fail,{once:true});
    signal.addEventListener('abort',abort,{once:true});
    timer=setTimeout(fail,ms);
    try{trigger()}catch{fail()}
  });
}
function deadline(promise,signal,ms,message){
  return new Promise((resolve,reject)=>{
    let timer;
    const cleanup=()=>{clearTimeout(timer);signal.removeEventListener('abort',abort)};
    const abort=()=>{cleanup();reject(signal.reason||new DOMException('Canceled','AbortError'))};
    if(signal.aborted)return abort();
    signal.addEventListener('abort',abort,{once:true});
    timer=setTimeout(()=>{cleanup();reject(new Error(message))},ms);
    promise.then(value=>{cleanup();resolve(value)},err=>{cleanup();reject(err)});
  });
}
async function readFrames(video,signal,report){
  const frames=[];
  let worker,retired=false;
  const abort=()=>{retired=true;void worker?.terminate().catch(()=>{})};
  signal.addEventListener('abort',abort,{once:true});
  try{
    const Tesseract=await deadline(loadLocalTextReader(),signal,60000,'Text reader download timed out.');
    signal.throwIfAborted();
    const creating=Tesseract.createWorker('eng',1,{
      workerPath:new URL('tesseract/worker.min.js',assets).href,
      corePath:new URL('tesseract-core/',assets).href,
      langPath:new URL('language/',assets).href,
      workerBlobURL:false,
    }).then(w=>{
      if(retired){void w.terminate().catch(()=>{});throw new Error('Text reader stopped.')}
      worker=w;return w;
    });
    await deadline(creating,signal,90000,'Text reader startup timed out.');
    const canvas=document.createElement('canvas');
    const scale=Math.min(1,1000/Math.max(video.videoWidth,video.videoHeight));
    canvas.width=Math.max(1,Math.round(video.videoWidth*scale));
    canvas.height=Math.max(1,Math.round(video.videoHeight*scale));
    const ctx=canvas.getContext('2d',{willReadFrequently:true});
    const count=Math.min(30,Math.max(1,Math.ceil(video.duration/2)));
    for(let i=0;i<count;i++){
      signal.throwIfAborted();
      const at=Math.min(video.duration-0.05,(i+0.5)*video.duration/count);
      if(Math.abs(video.currentTime-at)>0.015 || video.readyState<2)
        await waitFor(video,'seeked',signal,()=>{video.currentTime=at});
      report('Reading on-screen text '+(i+1)+' of '+count+'…');
      ctx.drawImage(video,0,0,canvas.width,canvas.height);
      const {data}=await deadline(worker.recognize(canvas),signal,30000,'Frame reading timed out.');
      signal.throwIfAborted();
      if(data.text?.trim())frames.push({at,text:data.text});
    }
    return {frames,partial:false};
  }catch(e){
    signal.throwIfAborted();
    return {frames,partial:true};
  }finally{
    signal.removeEventListener('abort',abort);
    retired=true;await worker?.terminate().catch(()=>{});
  }
}
async function audioSamples(file,signal){
  signal.throwIfAborted();
  // Browser decodes selected local media. No bytes leave this browser.
  const ctx=new AudioContext();
  try{
    const decoded=await ctx.decodeAudioData(await file.arrayBuffer());
    signal.throwIfAborted();
    const sampleRate=16000;
    if(!decoded.duration||decoded.duration>LOCAL_MAX_SECONDS+1)throw new Error('Audio length unavailable or over the local limit.');
    const offline=new OfflineAudioContext(1,Math.ceil(decoded.duration*sampleRate),sampleRate);
    const source=offline.createBufferSource();
    source.buffer=decoded;
    source.connect(offline.destination);
    source.start();
    const result=await offline.startRendering();
    signal.throwIfAborted();
    return result.getChannelData(0).slice();
  }finally{await ctx.close().catch(()=>{})}
}
function transcribe(audio,signal,report){
  if(signal.aborted)return Promise.reject(signal.reason);
  // Silent clips do not need a model download and should not hallucinate speech.
  let max=0;for(const x of audio)max=Math.max(max,Math.abs(x));
  if(max<0.002)return Promise.resolve([]);
  return new Promise((resolve,reject)=>{
    const worker=new Worker(new URL('./video-local-speech.js',import.meta.url),{type:'module'});
    let timer;
    const finish=(err,result)=>{
      worker.terminate();
      clearTimeout(timer);
      signal.removeEventListener('abort',abort);
      if(err)reject(err);else resolve(result);
    };
    const abort=()=>finish(signal.reason||new DOMException('Canceled','AbortError'));
    signal.addEventListener('abort',abort,{once:true});
    worker.onerror=()=>finish(new Error('Could not load local speech recognition.'));
    worker.onmessage=(e)=>{
      if(e.data.type==='progress')report(e.data.message);
      else if(e.data.type==='done')finish(null,e.data.chunks);
      else if(e.data.type==='error')finish(new Error(e.data.message));
    };
    timer=setTimeout(()=>finish(new Error('Local speech recognition timed out.')),300000);
    worker.postMessage({audio},[audio.buffer]);
  });
}
export async function analyzeLocalClip(file,signal,report=()=>{}){
  if(!fileType(file)||!file?.size||file.size>LOCAL_MAX_BYTES)throw new Error('Choose an MP4, MOV or WebM clip under 100 MB for local analysis.');
  const video=document.createElement('video');
  video.playsInline=true;video.preload='auto';video.muted=true;
  const url=URL.createObjectURL(file);
  const warnings=[];
  try{
    report('Opening the clip on this device…');
    await waitFor(video,'loadeddata',signal,()=>{video.src=url});
    if(!Number.isFinite(video.duration)||video.duration<=0||!video.videoWidth||video.duration>LOCAL_MAX_SECONDS)
      throw new Error('Choose a playable video up to 90 seconds for the experimental local reader.');
    let frames=[],speech=[];
    try{
      report('Loading the local text reader…');
      const result=await readFrames(video,signal,report);
      frames=result.frames;
      if(result.partial) warnings.push('On-screen text could not be fully read.');
    }catch(e){
      signal.throwIfAborted();
      warnings.push('On-screen text could not be fully read.');
    }
    try{
      report('Reading the clip’s audio on this device…');
      speech=await transcribe(await audioSamples(file,signal),signal,report);
      if(!speech.length)warnings.push('No speech was detected.');
    }catch(e){
      signal.throwIfAborted();
      warnings.push('Audio could not be decoded or transcribed on this device.');
    }
    signal.throwIfAborted();
    return assembleLocalEvidence({frames,speech,warnings});
  }finally{
    video.pause();video.removeAttribute('src');video.load();URL.revokeObjectURL(url);
  }
}
