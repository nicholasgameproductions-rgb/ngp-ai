// Only provider-reported complete usage can reconcile a reservation. No guessed refunds.
export function meteredCost(usage,model){
  const input=usage?.prompt_tokens??usage?.input_tokens;
  const output=usage?.completion_tokens??usage?.output_tokens;
  if(!Number.isSafeInteger(input)||input<=0||!Number.isSafeInteger(output)||output<=0)return null;
  if(usage.total_tokens!==undefined&&usage.total_tokens!==input+output)return null;
  return Math.max(1,Math.ceil((input*model.inputRate+output*model.outputRate)/1e6*1.15));
}
export function meterStream(stream,model,settle){
  const decoder=new TextDecoder();let buffer='',usage=null,completed=false,invalid=false;
  const inspect=line=>{
    if(!line.startsWith('data:'))return;
    const data=line.slice(5).trim();
    if(data==='[DONE]'){completed=true;return;}
    try{const obj=JSON.parse(data);if(obj.error||obj.type==='response.failed')invalid=true;
      const u=obj.usage??obj.response?.usage;if(u)usage=u;
      if(obj.choices?.some(c=>c.finish_reason)||obj.type==='response.completed')completed=true;
    }catch{}
  };
  return stream.pipeThrough(new TransformStream({
    transform(chunk,controller){
      controller.enqueue(chunk);
      if(invalid)return;
      buffer+=decoder.decode(chunk,{stream:true});
      if(buffer.length>262144){invalid=true;buffer='';return;}
      const lines=buffer.split(/\r?\n/);buffer=lines.pop()||'';for(const line of lines)inspect(line);
    },
    async flush(){
      buffer+=decoder.decode();if(buffer)inspect(buffer);
      try{await settle(!invalid&&completed?meteredCost(usage,model):null);}catch{}
    }
  }));
}
