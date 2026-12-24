// Dedicated worker: cancellation terminates the entire local inference task.
// The only network requests are for pinned library/model assets; PCM is not uploaded.
import { pipeline, env } from '../assets/video-v1/transformers/transformers.min.js';
env.allowLocalModels = true;
env.allowRemoteModels = false;
env.localModelPath = new URL('../assets/video-v1/models/',import.meta.url).href;
env.useBrowserCache = false;
env.backends.onnx.wasm.numThreads = 1;
env.backends.onnx.wasm.wasmPaths = new URL('../assets/video-v1/transformers/',import.meta.url).href;
self.onmessage = async (e) => {
  let transcriber;
  try {
    transcriber=await pipeline('automatic-speech-recognition','Xenova/whisper-tiny.en',{
      device:'wasm',dtype:'q8',revision:'79fb389fc764e7c395bd330e9531d9d32ada7049',
      progress_callback: (p)=> {if(p.status==='progress') self.postMessage({type:'progress',message:'Downloading the local speech model…'});},
    });
    self.postMessage({type:'progress',message:'Listening to the clip locally…'});
    const result=await transcriber(e.data.audio,{return_timestamps:true,chunk_length_s:25,stride_length_s:4});
    const chunks=(result.chunks?.length?result.chunks:[{text:result.text,timestamp:[0]}]).map(c=>({at:c.timestamp?.[0]||0,text:c.text||''}));
    self.postMessage({type:'done',chunks});
  } catch(e) {
    self.postMessage({type:'error',message:e?.message||'Speech model unavailable.'});
  } finally { await transcriber?.dispose?.().catch(()=>{}); }
};
