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
  const reader=stream.getReader();
  let finalized=false,cancelled=false;
  async function finish(actual){
    if(finalized)return;
    finalized=true;
    try{await settle(actual);}catch{}
  }
  return new ReadableStream({
    async pull(controller){
      try{
        const {done,value}=await reader.read();
        if(cancelled)return;
        if(done){
          buffer+=decoder.decode();if(buffer&&!invalid)inspect(buffer);
          reader.releaseLock();
          await finish(!invalid&&completed?meteredCost(usage,model):null);
          if(!cancelled)controller.close();
          return;
        }
        if(!invalid){
          buffer+=decoder.decode(value,{stream:true});
          const lines=buffer.split(/\r?\n/);buffer=lines.pop()||'';
          for(const line of lines)inspect(line);
          if(buffer.length>262144){invalid=true;buffer='';}
        }
        controller.enqueue(value);
      }catch(error){
        await finish(null);
        if(!cancelled)controller.error(error);
      }
    },
    async cancel(reason){
      cancelled=true;
      await Promise.allSettled([reader.cancel(reason),finish(null)]);
    }
  });
}
