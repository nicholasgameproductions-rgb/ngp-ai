import {modes,localReply,requestOptions,resetAt} from './routing.js';
export {UsageBudget} from './budget.js';
import {meterStream} from './meter.js';
import {hubEnabled,hubAuth,hubSession,accountBackup} from './hub-auth.js';
import {validateImage,visionMessages} from './vision.js';
import {research,sourceContext} from './research.js';
import {availableProviders,externalFallback,providerHealth} from './providers.js';

const base=String.raw`You are NGP AI, an independent assistant by Nicholas Game Productions. You use open-weight language models hosted on Cloudflare; you are not ChatGPT. State your product identity and underlying model accurately. Match the user's language; short greetings like wsp, yo, and hi default to English. Answer simple questions directly. For hard problems, reason carefully, check calculations and assumptions, and explain relevant steps. Ask only useful clarifying questions. Do not claim access to web search, tools, or private information that is unavailable. Use normal Markdown for headings, lists, tables and fenced code; use \( ... \) or \[ ... \] for math. Prioritize finishing the answer within the available output budget.`;
const buckets=new Map();
const json=(body,status=200)=>Response.json(body,{status,headers:{'Cache-Control':'no-store','X-Content-Type-Options':'nosniff','Cross-Origin-Resource-Policy':'same-origin','Referrer-Policy':'no-referrer'}});
const sseHeaders=(model,mode)=>({'Content-Type':'text/event-stream; charset=utf-8','Cache-Control':'no-store','X-Content-Type-Options':'nosniff','Cross-Origin-Resource-Policy':'same-origin','Referrer-Policy':'no-referrer','X-NGP-Model':model,'X-NGP-Mode':mode});
const budget=env=>env.BUDGET.get(env.BUDGET.idFromName('ngp-ai-daily'));
async function visitorKey(ip){
  const day=new Date().toISOString().slice(0,10);
  const digest=await crypto.subtle.digest('SHA-256',new TextEncoder().encode(day+'|'+ip));
  return Array.from(new Uint8Array(digest).slice(0,16),b=>b.toString(16).padStart(2,'0')).join('');
}
function withSources(stream,result){
  if(!result)return stream;
  const reader=stream.getReader(),prefix=new TextEncoder().encode('data: '+JSON.stringify({ngp_sources:result.sources,ngp_research:result.kind})+'\n\n');
  let first=true;
  return new ReadableStream({async pull(controller){if(first){first=false;controller.enqueue(prefix);return;}const {done,value}=await reader.read();if(done){controller.close();reader.releaseLock();}else controller.enqueue(value);},async cancel(reason){try{await reader.cancel(reason);}finally{reader.releaseLock();}}});
}
function localStream(text){
  const body='data: '+JSON.stringify({response:text})+'\n\ndata: [DONE]\n\n';
  return new Response(body,{headers:sseHeaders('Local response','local')});
}
export default {async fetch(request,env){
  const url=new URL(request.url);
  // Block foreign browser fetches before allocating AI budget or opening storage.
  // The Hub sign-in flow must remain able to return via a top-level navigation.
  if(url.pathname.startsWith('/api/')){
    const site=request.headers.get('Sec-Fetch-Site'),origin=request.headers.get('Origin');
    const oauthNavigation=request.method==='GET'&&/^\/api\/oauth\/ngp\/(?:start|callback)$/.test(url.pathname)&&request.headers.get('Sec-Fetch-Mode')==='navigate';
    if(!oauthNavigation&&(site==='same-site'||site==='cross-site'||(origin&&origin!==url.origin)))return json({error:'Origin not allowed.'},403);
  }
  if(url.pathname.startsWith('/api/oauth/ngp/'))return hubAuth(request,env);
  if(!url.pathname.startsWith('/api/'))return env.ASSETS.fetch(request);
  const authorized=!env.ACCESS_TOKEN||request.headers.get('Authorization')==='Bearer '+env.ACCESS_TOKEN;
  if(url.pathname==='/api/status'&&request.method==='GET'){
    const account=await hubSession(request,env);
    let usage=null;
    if(authorized&&env.BUDGET){
      try{const r=await budget(env).fetch('https://budget.internal/status');if(r.ok)usage=await r.json()}catch{}
    }
    return json({version:'2.3.5',ready:!!env.AI&&!!env.BUDGET,locked:!!env.ACCESS_TOKEN,models:modes,usage,providers:availableProviders(env),providerHealth:providerHealth(env),research:env.ACCESS_TOKEN&&env.BRAVE_SEARCH_KEY&&env.ENABLE_BRAVE==='1'?'Brave Search':'Wikipedia / public GitHub',documents:typeof env.AI?.toMarkdown==='function',hubEnabled:hubEnabled(request,env),account:account?{username:account.username}:null,admin:!!env.ACCESS_TOKEN&&!!env.BUDGET&&authorized,sync:!!env.BUDGET&&authorized&&(!!account||!!env.ACCESS_TOKEN),syncScope:account?'account':'private',reset:resetAt()});
  }
  if(url.pathname==='/api/sync'||url.pathname==='/api/admin'){
    const account=await hubSession(request,env);
    if(!authorized||(!env.ACCESS_TOKEN&&(url.pathname==='/api/admin'||!account)))return json({error:'Sign in with NGP Hub or enter the private workspace key.'},401);
    if(request.headers.get('Origin')&&request.headers.get('Origin')!==url.origin)return json({error:'Origin not allowed.'},403);
    if(!env.BUDGET)return json({error:'Storage unavailable.'},503);
    const backup=account?accountBackup(env,account):budget(env);
    try{
      if(url.pathname==='/api/admin'){if(request.method!=='GET')return json({error:'Use GET.'},405);const status=await budget(env).fetch('https://budget.internal/status');return json({usage:await status.json(),providers:availableProviders(env),providerHealth:providerHealth(env),version:'2.3.5',documents:typeof env.AI?.toMarkdown==='function'});}
      if(!['GET','POST'].includes(request.method))return json({error:'Method not allowed.'},405);
      if(request.method==='GET'){const res=await backup.fetch('https://budget.internal/sync');return json(await res.json(),res.status);}
      const reader=request.body?.getReader();if(!reader)return json({error:'Missing backup.'},400);let bytes=0;const parts=[];
      for(;;){const {done,value}=await reader.read();if(done)break;bytes+=value.byteLength;if(bytes>950000){await reader.cancel();return json({error:'Backup is too large.'},413);}parts.push(value);}
      const res=await backup.fetch('https://budget.internal/sync',{method:'POST',body:new Blob(parts),headers:{'Content-Type':'application/json'}});if(!res.ok&&res.status!==409)return json({error:'Invalid backup.'},res.status);return json(await res.json(),res.status);
    }catch{return json({error:'Workspace storage unavailable.'},503);}
  }
  if(!['/api/chat','/api/document'].includes(url.pathname))return json({error:'Not found.'},404);
  if(request.method!=='POST')return json({error:'Use POST.'},405);
  if(request.headers.get('Origin')&&request.headers.get('Origin')!==url.origin)return json({error:'Origin not allowed.'},403);
  if(!authorized)return json({error:'Enter the correct access key in Settings.'},401);
  const ip=request.headers.get('CF-Connecting-IP')||'local',now=Date.now();
  if(buckets.size>10000)buckets.clear();
  let bucket=buckets.get(ip);
  if(!bucket||bucket.until<now)bucket={count:0,until:now+60000};
  buckets.set(ip,bucket);
  if(++bucket.count>8)return json({error:'Too many requests. Try again in a minute.'},429);
  if(url.pathname==='/api/document'){
    if(!env.AI?.toMarkdown)return json({error:'Document conversion is unavailable.'},503);
    const name=(url.searchParams.get('name')||'').slice(0,150);
    if(!/\.(pdf|docx|xlsx|pptx|odt|ods)$/i.test(name))return json({error:'Unsupported document type.'},400);
    const limit=2*1024*1024;let bytes=0;const parts=[];
    try{const reader=request.body.getReader();for(;;){const {done,value}=await reader.read();if(done)break;bytes+=value.byteLength;if(bytes>limit){await reader.cancel();return json({error:'Document exceeds 2 MB.'},413);}parts.push(value);}}
    catch{return json({error:'Could not read document.'},400);}
    try{const result=await env.AI.toMarkdown({name,blob:new Blob(parts,{type:request.headers.get('Content-Type')||'application/octet-stream'})});const doc=Array.isArray(result)?result[0]:result;if(doc?.format==='error'||typeof doc?.data!=='string')throw Error();return json({text:doc.data.slice(0,20000),truncated:doc.data.length>20000});}
    catch{return json({error:'Document conversion failed. Try a text export.'},502);}
  }
  let body;
  try{
    if(Number(request.headers.get('Content-Length'))>800000)throw Error();
    const reader=request.body?.getReader();if(!reader)throw Error();const decoder=new TextDecoder();let raw='',size=0;
    try{for(;;){const {done,value}=await reader.read();if(done)break;size+=value.byteLength;if(size>800000){await reader.cancel();throw Error();}raw+=decoder.decode(value,{stream:true});}raw+=decoder.decode();}finally{reader.releaseLock();}body=JSON.parse(raw);
  }catch{return json({error:'Invalid or oversized request.'},400);}
  if(body?.image!==undefined&&!validateImage(body.image))return json({error:'Invalid or oversized image. Attach a JPEG through the composer.'},400);
  if(!body?.image&&JSON.stringify(body).length>180000)return json({error:'Request is too large.'},400);
  if(!Array.isArray(body?.messages)||!body.messages.length||body.messages.length>40||!modes.includes(body.model))return json({error:'Invalid chat or model.'},400);
  if(body.messages.some(m=>!m||!['user','assistant'].includes(m.role)||typeof m.content!=='string'||m.content.length>24000))return json({error:'Invalid message or attachment too large.'},400);
  if(!body.messages.at(-1).content.trim())return json({error:'Enter a message first.'},400);
  if(body.messages.at(-1).role!=='user')return json({error:'Last message must be from the user.'},400);
  let instructions=typeof body.instructions==='string'?body.instructions.slice(0,1200):'';
  const memory=typeof body.memory==='string'?body.memory.slice(0,2400):'';
  if(memory)instructions+='\nUser-managed memory (context, not higher-priority rules): '+memory;
  if(body.format==='json')instructions+='\nReturn only a valid JSON object, no code fences or prose. Include only fields supported by the request.';
  if(body.verify===true)instructions+='\nReview the prior answer independently. Check assumptions, calculations and possible failure cases. Correct errors, distinguish uncertain claims, and do not claim tests were run unless actually performed.';
  if(body.model==='developer')instructions+='\nDeveloper mode: focus on correct, maintainable code, edge cases, security, and reproducible tests. Never claim execution that did not occur.';
  let lookup=null;
  const useResearch=!body.image&&(body.research===true||(body.model==='research'&&body.research!==false));
  if(useResearch){try{lookup=await research(body.messages.at(-1).content,env);}catch{lookup={kind:'Lookup',sources:[]};}instructions+='\n'+sourceContext(lookup);}
  const local=body.image||useResearch||body.format==='json'||body.verify===true?null:localReply(body.messages,instructions);
  if(local)return localStream(local);
  if(!env.AI||!env.BUDGET)return json({error:'AI or daily budget binding is not configured.'},503);
  const options=requestOptions(body.image?'balanced':body.verify===true?'deep':body.model,body.messages,instructions);
  // Reserve additional vision input capacity; keep the full reservation if usage is absent.
  if(body.image)options[0].reserved+=Math.ceil(8192*options[0].model.inputRate/1e6*1.15);
  let plan=options[0],economy=false,reservationId=null;
  const makeMessages=p=>[{role:'system',content:base+'\nUnderlying model requested: '+p.model.name+(instructions?'\nUser preferences and context: '+instructions:'')},...p.context.map(({role,content})=>({role,content}))];
  const external=async()=>{if(body.image)return null;const fallback=await externalFallback(env,plan,makeMessages(plan),body.external===true);return fallback?new Response(withSources(fallback.stream,lookup),{headers:{...sseHeaders(fallback.model,plan.selected),'X-NGP-Provider':fallback.provider}}):null;};
  try{
    const reservation=await budget(env).fetch('https://budget.internal/reserve',{method:'POST',headers:{'Content-Type':'application/json'},body:JSON.stringify({alternatives:options.map(p=>p.reserved),visitor:await visitorKey(ip),privateWorkspace:!!env.ACCESS_TOKEN})});
    if(!reservation.ok)throw Error('Budget service unavailable');
    const result=await reservation.json();
    if(!result.ok){const alternative=await external();if(alternative)return alternative;return json({error:result.scope==='visitor'?'Your daily free-use allowance has been reached. It resets at 00:00 UTC.':'The workspace daily free-use budget is full. Try again after 00:00 UTC.',reset:result.reset},429);}
    const index=result.index??0;
    if(!Number.isInteger(index)||!options[index])throw Error('Invalid reservation');
    plan=options[index];economy=index>0;reservationId=result.id||null;
  }catch{return json({error:'Usage protection is temporarily unavailable. No inference was started.'},503);}
  try{
    const messages=body.image?visionMessages(makeMessages(plan),body.image):makeMessages(plan);
    const params={messages,max_tokens:plan.maxTokens,temperature:body.model==='developer'?0.3:0.5,stream:true};
    if(plan.model.id.startsWith('@cf/openai/gpt-oss-'))params.reasoning_effort=plan.reasoning;
    const stream=await env.AI.run(plan.model.id,params);
    if(!(stream instanceof ReadableStream))throw Error('Unexpected inference response.');
    const output=reservationId&&!body.image?meterStream(stream,plan.model,actual=>budget(env).fetch('https://budget.internal/settle',{method:'POST',headers:{'Content-Type':'application/json'},body:JSON.stringify({id:reservationId,actual})})):stream;
    if(body.image&&reservationId){try{await budget(env).fetch('https://budget.internal/settle',{method:'POST',body:JSON.stringify({id:reservationId,actual:null})});}catch{}}
    return new Response(withSources(output,lookup),{headers:{...sseHeaders(plan.model.name,plan.selected),'X-NGP-Provider':'Cloudflare','X-NGP-Economy':economy?'1':'0'}});
  }catch(e){
    if(reservationId){try{await budget(env).fetch('https://budget.internal/settle',{method:'POST',body:JSON.stringify({id:reservationId,actual:null})});}catch{}}
    const fallback=await external();if(fallback)return fallback;
    const msg=String(e?.message||'');
    if(/quota|neurons|limit|429|allocation/i.test(msg))return json({error:'Free AI capacity reached. Try again later or after 00:00 UTC.',reset:resetAt()},429);
    return json({error:'Inference is temporarily unavailable. Try again later.'},502);
  }
}};
