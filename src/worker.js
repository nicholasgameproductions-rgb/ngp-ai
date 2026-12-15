const models = { fast: '@cf/openai/gpt-oss-20b', deep: '@cf/openai/gpt-oss-120b' };
const base = 'You are NGP AI, the independent AI assistant provided by Nicholas Game Productions, powered by an OpenAI open-weight GPT-OSS model hosted on Cloudflare. Your product identity is NGP AI, not ChatGPT. When asked who or what you are, state this accurately and distinguish the underlying model from the product. Reply in the language the user uses; default to natural English for short slang or ambiguous greetings such as wsp, yo, or hi. Prefer concise, direct replies for simple questions; expand when requested. Use standard Markdown for headings, lists, tables and fenced code, and LaTeX with \\( ... \\) or \\[ ... \\] for math. Finish the answer within the output budget. Do not invent access to browsing, tools, files, or personal information.';
const buckets = new Map();
const json = (body, status = 200) => Response.json(body, {status, headers:{'Cache-Control':'no-store','X-Content-Type-Options':'nosniff'}});
export default { async fetch(request, env) {
  const url = new URL(request.url);
  if (!url.pathname.startsWith('/api/')) return env.ASSETS.fetch(request);
  if (url.pathname === '/api/status' && request.method === 'GET') return json({ready:!!env.AI, locked:!!env.ACCESS_TOKEN, models:Object.keys(models)});
  if (url.pathname !== '/api/chat') return json({error:'Not found.'},404);
  if (request.method !== 'POST') return json({error:'Use POST.'},405);
  if (request.headers.get('Origin') && request.headers.get('Origin') !== url.origin) return json({error:'Origin not allowed.'},403);
  if (env.ACCESS_TOKEN && request.headers.get('Authorization') !== 'Bearer '+env.ACCESS_TOKEN) return json({error:'Enter the correct access key in Settings.'},401);
  const ip = request.headers.get('CF-Connecting-IP') || 'local';
  const now = Date.now();
  if (buckets.size > 10000) buckets.clear();
  let b = buckets.get(ip); if (!b || b.until < now) b={count:0,until:now+60000};
  if (++b.count > 8) return json({error:'Too many requests. Try again in a minute.'},429);
  buckets.set(ip,b);
  let body;
  try { if (Number(request.headers.get('Content-Length')) > 180000) throw Error(); const raw=await request.text(); if(raw.length>180000) throw Error(); body=JSON.parse(raw); } catch { return json({error:'Invalid or oversized request.'},400); }
  if (!Array.isArray(body?.messages) || !body.messages.length || body.messages.length > 40 || !Object.hasOwn(models,body.model)) return json({error:'Invalid chat or model.'},400);
  if (body.messages.some(m=>!m || !['user','assistant'].includes(m.role)||typeof m.content!=='string'||m.content.length>24000)) return json({error:'Invalid message or attachment too large.'},400);
  if(body.messages.at(-1).role!=='user') return json({error:'Last message must be from the user.'},400);
  if (!env.AI) return json({error:'AI binding is not configured.'},503);
  const instructions = typeof body.instructions==='string' ? body.instructions.slice(0,1200) : '';
  try {
    const stream = await env.AI.run(models[body.model], {messages:[{role:'system',content:base+' Underlying model: '+(body.model==='deep'?'GPT-OSS 120B':'GPT-OSS 20B')+(instructions?'\nUser preferences: '+instructions:'')},...body.messages.map(({role,content})=>({role,content}))], max_tokens:body.model==='deep'?6144:4096, temperature:0.5, stream:true});
    if (!(stream instanceof ReadableStream)) return json({error:'Unexpected inference response.'},502);
    return new Response(stream,{headers:{'Content-Type':'text/event-stream; charset=utf-8','Cache-Control':'no-store','X-Content-Type-Options':'nosniff'}});
  } catch(e) {
    const msg=String(e?.message||'');
    if (/quota|neurons|limit|429|allocation/i.test(msg)) return json({error:'Free AI capacity reached. Try again after the quota resets or later.'},429);
    return json({error:'Inference is temporarily unavailable. Try again or choose another model.'},502);
  }
}};
