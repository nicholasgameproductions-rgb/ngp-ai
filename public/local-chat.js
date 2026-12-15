// Browser inference is opt-in. Nothing in this module sends a chat to our server.
export const localModes={
  'local-light':{name:'Qwen2.5 1.5B (on device)',size:'roughly 1.6–1.8 GB of GPU memory',base:'Qwen2.5-1.5B-Instruct'},
  'local-smart':{name:'Qwen2.5 3B (on device)',size:'roughly 2.4–2.8 GB of GPU memory',base:'Qwen2.5-3B-Instruct'}
};
export const isLocal=mode=>Object.hasOwn(localModes,mode);
let engine=null, worker=null, loaded=null;
const accepted=new Set();
const abortError=()=>new DOMException('Generation stopped','AbortError');
function release(){
  worker?.terminate();worker=null;engine=null;loaded=null;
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
async function load(mode,signal,progress){
  if(!navigator.gpu)throw Error('On-device AI needs WebGPU. This browser or Chromebook may not support it.');
  if(!accepted.has(mode)){
    if(!confirm('On-device AI downloads model files (potentially multiple GB), then uses '+localModes[mode].size+'. Your messages stay in the browser. Continue?'))throw Error('Model download cancelled. Choose another mode or retry.');
    accepted.add(mode);
  }
  if(engine&&loaded===mode)return engine;
  release();
  const adapter=await abortable(navigator.gpu.requestAdapter(),signal);
  if(!adapter)throw Error('No compatible WebGPU adapter. Use a supported device or select a cloud model.');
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
export async function generateLocal(mode,messages,instructions,signal,onFrame,onProgress){
  if(!isLocal(mode))throw Error('Unknown on-device model.');
  const context=localContext(messages,instructions);
  const cancel=()=>release(); // Also cancels model download; no background GPU work.
  signal.addEventListener('abort',cancel,{once:true});
  try{
    const client=await load(mode,signal,onProgress);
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
