// Read both Cloudflare legacy response chunks and OpenAI-compatible SSE.
export function parseFrame(data) {
  if(data==='[DONE]')return {done:true};
  let obj;try{obj=JSON.parse(data)}catch{return {}}
  if(Array.isArray(obj.ngp_sources))return {sources:obj.ngp_sources,research:obj.ngp_research};
  if(obj.error)return {error:typeof obj.error==='string'?obj.error:obj.error.message||'Inference failed.'};
  if(obj.type==='error'||obj.type==='response.failed')return {error:obj.message||obj.response?.error?.message||'Inference failed.'};
  const choice=obj.choices?.[0];
  const text=choice?.delta?.content??obj.response??(obj.type==='response.output_text.delta'?obj.delta:undefined);
  const reason=choice?.finish_reason??obj.finish_reason;
  const truncated=reason==='length'||reason==='max_tokens'||obj.type==='response.incomplete'||obj.response?.status==='incomplete';
  return {text:typeof text==='string'?text:'',truncated,done:!!reason||obj.type==='response.completed'||obj.type==='response.incomplete'};
}
export async function readSSE(stream,onFrame){
  const reader=stream.getReader(),decoder=new TextDecoder();
  let pending='',event=[];
  function dispatch(){if(event.length){onFrame(parseFrame(event.join('\n')));event=[];}}
  function line(value){
    if(!value){dispatch();return}
    if(value.startsWith('data:'))event.push(value.slice(5).replace(/^ /,''));
  }
  try{
    for(;;){
      const {done,value}=await reader.read();
      pending+=decoder.decode(value,{stream:!done});
      const lines=pending.split(/\r?\n/);pending=lines.pop()||'';
      for(const l of lines)line(l);
      if(pending.length>1048576||event.reduce((n,l)=>n+l.length,0)>1048576)throw Error('Inference event is too large.');
      if(done){if(pending)line(pending);dispatch();break}
    }
  }catch(error){
    try{await reader.cancel(error);}catch{}
    throw error;
  }finally{reader.releaseLock()}
}
