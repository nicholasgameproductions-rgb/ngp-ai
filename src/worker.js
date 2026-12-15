import {modes,localReply,requestOptions,resetAt} from './routing.js';
export {UsageBudget} from './budget.js';
import {meterStream} from './meter.js';

const base=String.raw`You are NGP AI, an independent assistant by Nicholas Game Productions. You use open-weight language models hosted on Cloudflare; you are not ChatGPT. State your product identity and underlying model accurately. Match the user's language; short greetings like wsp, yo, and hi default to English. Answer simple questions directly. For hard problems, reason carefully, check calculations and assumptions, and explain relevant steps. Ask only useful clarifying questions. Do not claim access to web search, tools, or private information that is unavailable. Use normal Markdown for headings, lists, tables and fenced code; use \( ... \) or \[ ... \] for math. Prioritize finishing the answer within the available output budget.`;
const buckets=new Map();
const json=(body,status=200)=>Response.json(body,{status,headers:{'Cache-Control':'no-store','X-Content-Type-Options':'nosniff'}});
const sseHeaders=(model,mode)=>({'Content-Type':'text/event-stream; charset=utf-8','Cache-Control':'no-store','X-Content-Type-Options':'nosniff','X-NGP-Model':model,'X-NGP-Mode':mode});
const budget=env=>env.BUDGET.get(env.BUDGET.idFromName('ngp-ai-daily'));
async function visitorKey(ip){
  const day=new Date().toISOString().slice(0,10);
  const digest=await crypto.subtle.digest('SHA-256',new TextEncoder().encode(day+'|'+ip));
  return Array.from(new Uint8Array(digest).slice(0,16),b=>b.toString(16).padStart(2,'0')).join('');
}
function localStream(text){
  const body='data: '+JSON.stringify({response:text})+'\n\ndata: [DONE]\n\n';
  return new Response(body,{headers:sseHeaders('Local response','local')});
}
export default {async fetch(request,env){
  const url=new URL(request.url);
  if(!url.pathname.startsWith('/api/'))return env.ASSETS.fetch(request);
  const authorized=!env.ACCESS_TOKEN||request.headers.get('Authorization')==='Bearer '+env.ACCESS_TOKEN;
  if(url.pathname==='/api/status'&&request.method==='GET'){
    let usage=null;
    if(authorized&&env.BUDGET){
      try{const r=await budget(env).fetch('https://budget.internal/status');if(r.ok)usage=await r.json()}catch{}
    }
    return json({version:'1.8.0',ready:!!env.AI&&!!env.BUDGET,locked:!!env.ACCESS_TOKEN,models:modes,usage,reset:resetAt()});
  }
  if(url.pathname!=='/api/chat')return json({error:'Not found.'},404);
  if(request.method!=='POST')return json({error:'Use POST.'},405);
  if(request.headers.get('Origin')&&request.headers.get('Origin')!==url.origin)return json({error:'Origin not allowed.'},403);
  if(!authorized)return json({error:'Enter the correct access key in Settings.'},401);
  const ip=request.headers.get('CF-Connecting-IP')||'local',now=Date.now();
  if(buckets.size>10000)buckets.clear();
  let bucket=buckets.get(ip);
  if(!bucket||bucket.until<now)bucket={count:0,until:now+60000};
  if(++bucket.count>8)return json({error:'Too many requests. Try again in a minute.'},429);
  buckets.set(ip,bucket);
  let body;
  try{
    if(Number(request.headers.get('Content-Length'))>180000)throw Error();
    const reader=request.body?.getReader();if(!reader)throw Error();const decoder=new TextDecoder();let raw='',size=0;
    try{for(;;){const {done,value}=await reader.read();if(done)break;size+=value.byteLength;if(size>180000){await reader.cancel();throw Error();}raw+=decoder.decode(value,{stream:true});}raw+=decoder.decode();}finally{reader.releaseLock();}body=JSON.parse(raw);
  }catch{return json({error:'Invalid or oversized request.'},400);}
  if(!Array.isArray(body?.messages)||!body.messages.length||body.messages.length>40||!modes.includes(body.model))return json({error:'Invalid chat or model.'},400);
  if(body.messages.some(m=>!m||!['user','assistant'].includes(m.role)||typeof m.content!=='string'||m.content.length>24000))return json({error:'Invalid message or attachment too large.'},400);
  if(!body.messages.at(-1).content.trim())return json({error:'Enter a message first.'},400);
  if(body.messages.at(-1).role!=='user')return json({error:'Last message must be from the user.'},400);
  const instructions=typeof body.instructions==='string'?body.instructions.slice(0,1200):'';
  const local=localReply(body.messages,instructions);
  if(local)return localStream(local);
  if(!env.AI||!env.BUDGET)return json({error:'AI or daily budget binding is not configured.'},503);
  const options=requestOptions(body.model,body.messages,instructions);
  let plan=options[0],economy=false,reservationId=null;
  try{
    const reservation=await budget(env).fetch('https://budget.internal/reserve',{method:'POST',headers:{'Content-Type':'application/json'},body:JSON.stringify({alternatives:options.map(p=>p.reserved),visitor:await visitorKey(ip),privateWorkspace:!!env.ACCESS_TOKEN})});
    if(!reservation.ok)throw Error('Budget service unavailable');
    const result=await reservation.json();
    if(!result.ok)return json({error:result.scope==='visitor'?'Your daily free-use allowance has been reached. It resets at 00:00 UTC.':'The workspace daily free-use budget is full. Try again after 00:00 UTC.',reset:result.reset},429);
    const index=result.index??0;
    if(!Number.isInteger(index)||!options[index])throw Error('Invalid reservation');
    plan=options[index];economy=index>0;reservationId=result.id||null;
  }catch{return json({error:'Usage protection is temporarily unavailable. No inference was started.'},503);}
  try{
    const messages=[{role:'system',content:base+'\nUnderlying model: '+plan.model.name+(instructions?'\nUser preferences: '+instructions:'')},...plan.context.map(({role,content})=>({role,content}))];
    const stream=await env.AI.run(plan.model.id,{messages,max_tokens:plan.maxTokens,temperature:0.5,stream:true});
    if(!(stream instanceof ReadableStream))return json({error:'Unexpected inference response.'},502);
    const output=reservationId?meterStream(stream,plan.model,actual=>budget(env).fetch('https://budget.internal/settle',{method:'POST',headers:{'Content-Type':'application/json'},body:JSON.stringify({id:reservationId,actual})})):stream;
    return new Response(output,{headers:{...sseHeaders(plan.model.name,plan.selected),'X-NGP-Economy':economy?'1':'0'}});
  }catch(e){
    if(reservationId){try{await budget(env).fetch('https://budget.internal/settle',{method:'POST',body:JSON.stringify({id:reservationId,actual:null})});}catch{}}
    const msg=String(e?.message||'');
    if(/quota|neurons|limit|429|allocation/i.test(msg))return json({error:'Free AI capacity reached. Try again later or after 00:00 UTC.',reset:resetAt()},429);
    return json({error:'Inference is temporarily unavailable. Try again later.'},502);
  }
}};
