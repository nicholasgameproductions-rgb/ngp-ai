// Browser inference is opt-in. Nothing in this module sends a chat to our server.
import {cpuStatus,startCPU,endCPU} from './cpu-safety.js';
export const localModes={
  'local-cpu':{name:'SmolLM2 135M (CPU)',size:'a 181 MB model download plus runtime and working memory'},
  'local-light':{name:'Qwen2.5 1.5B (on device)',size:'roughly 1.6–1.8 GB of GPU memory',base:'Qwen2.5-1.5B-Instruct'},
  'local-smart':{name:'Qwen2.5 3B (on device)',size:'roughly 2.4–2.8 GB of GPU memory',base:'Qwen2.5-3B-Instruct'}
};
export const isLocal=mode=>Object.hasOwn(localModes,mode);
let engine=null, worker=null, loaded=null, cpuWorker=null;
const accepted=new Set();
let gpuProbe;
export function probeGPU(){
  if(!gpuProbe)gpuProbe=Promise.resolve().then(()=>globalThis.navigator?.gpu?.requestAdapter()).catch(()=>null);
  return gpuProbe;
}
const abortError=()=>new DOMException('Generation stopped','AbortError');
function release(){
  worker?.terminate();worker=null;engine=null;loaded=null;cpuWorker?.terminate();cpuWorker=null;
}
export function releaseLocal(){release();}
function abortable(promise,signal){
  if(signal.aborted)return Promise.reject(abortError());
  return new Promise((resolve,reject)=>{
    const abort=()=>reject(abortError());
    signal.addEventListener('abort',abort,{once:true});
    Promise.resolve(promise).then(value=>{
      signal.removeEventListener('abort',abort);resolve(value);
    },error=>{signal.removeEventListener('abort',abort);reject(error);});
  });
}
// Keep the latest exchanges and leave space for a reply in the 4k-token context.
// Do not silently chop the user's newest prompt or an attachment.
export function localContext(messages,instructions=''){
  const bytes=s=>new TextEncoder().encode(s).length;
  const system='You are NGP AI running privately on this device using a Qwen2.5 model. Be clear and accurate. You are not ChatGPT. You cannot browse or access external tools. Use Markdown and LaTeX when helpful. '+instructions.slice(0,800);
  const context=messages.slice(-12).map(({role,content})=>({role,content}));
  const budget=5200;
  if(bytes(context.at(-1)?.content||'')+bytes(system)>budget)throw Error('This message is too large for the on-device model. Shorten it or choose a cloud model.');
  while(context.length>1&&context.reduce((n,m)=>n+bytes(m.content)+24,bytes(system))>budget)context.shift();
  while(context.length>1&&context[0].role==='assistant')context.shift();
  return [{role:'system',content:system},...context];
}
async function load(mode,signal,progress,adapter){
  if(!accepted.has(mode)){
    if(!confirm('On-device AI downloads model files (potentially multiple GB), then uses '+localModes[mode].size+'. Your messages stay in the browser. Continue?'))throw Error('Model download cancelled. Choose another mode or retry.');
    accepted.add(mode);
  }
  if(engine&&loaded===mode)return engine;
  release();
  const precision=adapter.features.has('shader-f16')?'q4f16_1':'q4f32_1';
  const id=localModes[mode].base+'-'+precision+'-MLC';
  const {CreateWebWorkerMLCEngine}=await abortable(import('./vendor/browser-client.js'),signal);
  worker=new Worker(new URL('./vendor/browser-worker.js',import.meta.url),{type:'module'});
  try{
    engine=await abortable(CreateWebWorkerMLCEngine(worker,id,{
      initProgressCallback:report=>{
        if(!signal.aborted)progress('Loading model · '+Math.max(0,Math.min(100,Math.round((report.progress||0)*100)))+'%');
      }
    }),signal);
    loaded=mode;return engine;
  }catch(e){release();if(e.name==='AbortError')throw e;throw Error('Could not load the on-device model. Check WebGPU, available memory, storage and network access.');}
}
async function runCPU(context,signal,onFrame,onProgress){
  if(!cpuStatus().allowed)throw Error(cpuStatus().reason);
  if(!accepted.has('local-cpu')){
    if(!confirm('Use CPU mode? No WebGPU needed. The first run downloads about 181 MB of model weights plus the runtime. Replies may be slow on a Chromebook. Your chat stays on this device.'))throw Error('CPU model download cancelled.');
    accepted.add('local-cpu');
  }
  startCPU();
  if(!cpuWorker){
    release();
    cpuWorker=new Worker(new URL('./cpu-worker.js',import.meta.url),{type:'module'});
  }
  const active=cpuWorker;
  try{await new Promise((resolve,reject)=>{
    let timer;
    const watchdog=()=>{clearTimeout(timer);timer=setTimeout(()=>{cleanup();release();reject(Error('CPU model stopped responding. Check memory and network access, then retry.'));},180000);};
    function cleanup(){
      clearTimeout(timer);
      signal.removeEventListener('abort',onAbort);
      active.removeEventListener('message',onMessage);
      active.removeEventListener('error',onError);
      active.removeEventListener('messageerror',onError);
    }
    function onAbort(){cleanup();reject(abortError());}
    function onError(){cleanup();reject(Error('CPU runtime failed to load. Check browser memory and whether model downloads are allowed on your network.'));}
    function onMessage({data}){
      watchdog();
      if(data.type==='progress')onProgress(data.text);
      else if(data.type==='delta'){onProgress('');onFrame({text:data.text});}
      else if(data.type==='done'){cleanup();onProgress('');onFrame({done:true,truncated:data.truncated});resolve();}
      else if(data.type==='error'){cleanup();reject(Error(data.text));}
    }
    if(signal.aborted){reject(abortError());return;}
    signal.addEventListener('abort',onAbort,{once:true});
    active.addEventListener('message',onMessage);
    active.addEventListener('error',onError);
    active.addEventListener('messageerror',onError);
    watchdog();
    try{active.postMessage({type:'generate',messages:context});}catch(error){cleanup();reject(error);}
  });}finally{release();endCPU();}
}
export async function generateLocal(mode,messages,instructions,signal,onFrame,onProgress,onModel=()=>{}){

  if(!isLocal(mode))throw Error('Unknown on-device model.');
  const context=localContext(messages,instructions);
  if(mode==='local-cpu'){
    // Restrict the CPU context separately; smaller KV cache and generation cost.
    context[0].content='You are NGP AI using a small local SmolLM2 model. Answer briefly and accurately. '+instructions.slice(0,240);
    while(context.length>2&&context.reduce((n,m)=>n+m.content.length,0)>1400)context.splice(1,1);
    while(context.length>2&&context[1].role==='assistant')context.splice(1,1);
    if(context.at(-1).content.length>1200)throw Error('CPU mode supports short messages only. Choose a cloud model for longer questions.');
  }
  const cancel=()=>release(); // Also cancels model download; no background GPU work.
  signal.addEventListener('abort',cancel,{once:true});
  try{
    let adapter=null;
    if(mode!=='local-cpu'&&navigator.gpu){
      try{adapter=await abortable(probeGPU(),signal);}
      catch(e){if(e.name==='AbortError')throw e;}
    }
    if(mode!=='local-cpu'&&!adapter)throw Error('No compatible WebGPU adapter. Choose Auto or Granite cloud mode. CPU fallback is disabled to protect your browser.');
    if(mode==='local-cpu'){
      onModel(localModes['local-cpu'].name);
      await runCPU(context,signal,onFrame,onProgress);
      return;
    }
    onModel(localModes[mode].name);
    const client=await load(mode,signal,onProgress,adapter);
    onProgress('');
    const stream=await abortable(client.chat.completions.create({messages:context,stream:true,temperature:0.5,max_tokens:1024}),signal);
    const iterator=stream[Symbol.asyncIterator]();
    while(true){
      const next=await abortable(iterator.next(),signal);
      if(next.done)break;
      const choice=next.value.choices?.[0];
      onFrame({text:choice?.delta?.content||'',done:!!choice?.finish_reason,truncated:choice?.finish_reason==='length'});
    }
  }catch(e){release();throw e;}finally{signal.removeEventListener('abort',cancel);}
}
