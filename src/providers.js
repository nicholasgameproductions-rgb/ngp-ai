// Opt-in, private-workspace fallbacks only. Never accept client-supplied keys or URLs.
const cooldown=new Map();
export function providerHealth(env){return availableProviders(env).map(name=>({name,state:name==='Cloudflare'?'configured':(cooldown.get(name)||0)>Date.now()?'cooldown':'configured'}));}
export function availableProviders(env){
  return [...(env.AI?['Cloudflare']:[]),...(env.ACCESS_TOKEN&&env.GROQ_API_KEY?['Groq']:[]),...(env.ACCESS_TOKEN&&env.OPENROUTER_API_KEY?['OpenRouter Free']:[])];
}
export async function externalFallback(env,plan,messages,enabled,fetcher=fetch){
  if(!enabled||!env.ACCESS_TOKEN)return null;
  const specs=[
    {name:'Groq',key:env.GROQ_API_KEY,url:'https://api.groq.com/openai/v1/chat/completions',model:plan.selected==='deep'?'openai/gpt-oss-120b':'openai/gpt-oss-20b'},
    {name:'OpenRouter Free',key:env.OPENROUTER_API_KEY,url:'https://openrouter.ai/api/v1/chat/completions',model:'openrouter/free'}
  ];
  for(const p of specs){
    if(!p.key||(cooldown.get(p.name)||0)>Date.now())continue;
    try{
      const payload={model:p.model,messages,stream:true,max_tokens:Math.min(plan.maxTokens,4096)};
      if(p.name==='Groq'){payload.reasoning_effort=plan.selected==='deep'?'high':'low';payload.max_completion_tokens=payload.max_tokens;delete payload.max_tokens;}
      const response=await fetcher(p.url,{method:'POST',redirect:'error',headers:{Authorization:'Bearer '+p.key,'Content-Type':'application/json'},body:JSON.stringify(payload),signal:AbortSignal.timeout(90000)});
      if(response.ok&&response.body&&response.headers.get('Content-Type')?.includes('text/event-stream'))return {stream:response.body,model:p.model,provider:p.name};
      await response.body?.cancel();
      cooldown.set(p.name,Date.now()+60000);
    }catch{cooldown.set(p.name,Date.now()+30000);}
  }
  return null;
}
