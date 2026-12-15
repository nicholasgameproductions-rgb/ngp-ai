// Loaded only for CPU mode. Run inference off the UI thread.
const MODEL='onnx-community/SmolLM2-135M-Instruct-ONNX';
const DIST=new URL('./vendor/cpu/',self.location.href).href;
let generator=null, library=null, busy=false;
self.onmessage=async ({data})=>{
  if(data?.type!=='generate'||busy)return;
  busy=true;
  try{
    if(!library){
      self.postMessage({type:'progress',text:'Loading CPU runtime…'});
      library=await import(DIST+'transformers.min.js');
      library.env.allowLocalModels=false;
      library.env.useBrowserCache=true;
      library.env.backends.onnx.wasm.numThreads=1;
      library.env.backends.onnx.wasm.proxy=false;
      library.env.backends.onnx.wasm.wasmPaths=DIST;
    }
    if(!generator){
      generator=await library.pipeline('text-generation',MODEL,{
        device:'wasm',dtype:'q4',revision:'b8a5c0f',
        progress_callback:p=>{
          if(p.status==='progress'&&Number.isFinite(p.progress)){
            self.postMessage({type:'progress',text:'Downloading CPU model · '+Math.round(p.progress)+'%'});
          }else if(p.status==='initiate'||p.status==='download'){
            self.postMessage({type:'progress',text:'Preparing model files…'});
          }
        }
      });
    }
    self.postMessage({type:'progress',text:'Generating on your CPU…'});
    const limit=128;let emitted='',tokens=0;
    const streamer=new library.TextStreamer(generator.tokenizer,{
      skip_prompt:true,skip_special_tokens:true,
      callback_function:text=>{emitted+=text;self.postMessage({type:'delta',text});},
      token_callback_function:ids=>{tokens+=Array.isArray(ids)?ids.length:1;}
    });
    const output=await generator(data.messages,{max_new_tokens:limit,do_sample:false,return_full_text:false,streamer,repetition_penalty:1.05});
    if(!emitted){
      const text=output?.[0]?.generated_text;
      const result=typeof text==='string'?text:Array.isArray(text)?text.at(-1)?.content:'';
      if(result)self.postMessage({type:'delta',text:result});
    }
    self.postMessage({type:'done',truncated:tokens>=limit});
  }catch(error){
    self.postMessage({type:'error',text:'CPU model could not run. '+String(error?.message||error).slice(0,220)});
  }finally{busy=false;}
};
