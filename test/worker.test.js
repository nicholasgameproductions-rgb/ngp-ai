import test from 'node:test';import assert from 'node:assert/strict';import worker from '../src/worker.js';
const req=(body,headers={})=>new Request('https://ngp.test/api/chat',{method:'POST',headers:{'Content-Type':'application/json','CF-Connecting-IP':crypto.randomUUID(),...headers},body:JSON.stringify(body)});
const valid={model:'fast',messages:[{role:'user',content:'Write a sentence about trees.'}]};
const BUDGET={idFromName:()=>1,get:()=>({fetch:async()=>Response.json({ok:true})})};
test('streams binding output and applies model allowlist',async()=>{let args;const env={BUDGET,AI:{run:async(...a)=>{args=a;return new ReadableStream({start(c){c.enqueue(new TextEncoder().encode('data: {"response":"hi"}\n\n'));c.close()}})}}};const r=await worker.fetch(req(valid),env);assert.equal(r.status,200);assert.match(await r.text(),/hi/);assert.equal(args[0],'@cf/openai/gpt-oss-20b');assert.equal(args[1].stream,true)});
test('rejects arbitrary models and malformed messages',async()=>{assert.equal((await worker.fetch(req({...valid,model:'bad'}),{})).status,400);assert.equal((await worker.fetch(req({...valid,messages:[{role:'system',content:'bad'}]}),{})).status,400)});
test('protects configured access key',async()=>{assert.equal((await worker.fetch(req(valid),{ACCESS_TOKEN:'test'})).status,401);assert.equal((await worker.fetch(req(valid,{Authorization:'Bearer test'}),{ACCESS_TOKEN:'test'})).status,503)});
test('rejects foreign origins',async()=>assert.equal((await worker.fetch(req(valid,{Origin:'https://other.test'}),{})).status,403));
test('quota error does not trigger paid fallback',async()=>assert.equal((await worker.fetch(req(valid),{BUDGET,AI:{run:async()=>{throw Error('quota exceeded')}}})).status,429));
test('requires budget binding before AI call',async()=>{let called=false;const r=await worker.fetch(req(valid),{AI:{run:()=>{called=true}}});assert.equal(r.status,503);assert.equal(called,false)});
test('blocks inference after budget reservation is denied',async()=>{let called=false;const denied={idFromName:()=>1,get:()=>({fetch:async()=>Response.json({ok:false,scope:'workspace'})})};const r=await worker.fetch(req(valid),{BUDGET:denied,AI:{run:()=>{called=true}}});assert.equal(r.status,429);assert.equal(called,false)});
test('greeting and brand identity can be answered locally',async()=>{const r=await worker.fetch(req({model:'auto',messages:[{role:'user',content:'what are you'}]}),{});assert.equal(r.status,200);assert.match(await r.text(),/NGP AI/);assert.equal(r.headers.get('X-NGP-Mode'),'local')});

test('uses compact plan when preferred reservation does not fit',async()=>{
  const BUDGET={idFromName:()=>1,get:()=>({fetch:async()=>Response.json({ok:true,index:2})})};
  let model;const AI={run:async(id)=>{model=id;return new ReadableStream({start(c){c.close()}})}};
  const response=await worker.fetch(req({model:'auto',messages:[{role:'user',content:'Derive an equation'}]}),{BUDGET,AI});
  assert.equal(response.status,200);assert.equal(model,'@cf/ibm-granite/granite-4.0-h-micro');assert.equal(response.headers.get('X-NGP-Economy'),'1');
});

test('foreign browser metadata cannot consume API budget',async()=>{
  for(const site of ['same-site','cross-site']){
    const r=await worker.fetch(req(valid,{'Sec-Fetch-Site':site}),{});
    assert.equal(r.status,403);
    assert.equal(r.headers.get('Cross-Origin-Resource-Policy'),'same-origin');
  }
});
