import test from 'node:test';import assert from 'node:assert/strict';
import {UsageBudget,DAILY_BUDGET} from '../src/budget.js';
test('persistent budget rejects excessive reservations and resets the next UTC day',async()=>{
  const map=new Map(),storage={get:async k=>map.get(k),put:async(k,v)=>map.set(k,v),transaction:async cb=>cb(storage)};
  const b=new UsageBudget({storage});
  const reserve=(amount,visitor='a'.repeat(32),privateWorkspace=false)=>b.fetch(new Request('https://budget.internal/reserve',{method:'POST',body:JSON.stringify({amount,visitor,privateWorkspace})})).then(r=>r.json());
  assert.equal((await reserve(1000)).ok,true);
  assert.equal((await reserve(501)).scope,'visitor');
  assert.equal((await reserve(DAILY_BUDGET-1000,'b'.repeat(32),true)).ok,true);
  assert.equal((await reserve(1,'c'.repeat(32),true)).scope,'workspace');
  map.get('day').date='2000-01-01';
  assert.equal((await reserve(100)).ok,true);
});

test('reserves cheaper option atomically when preferred plan does not fit',async()=>{
  const map=new Map(),storage={get:async k=>map.get(k),put:async(k,v)=>map.set(k,v),transaction:async cb=>cb(storage)};
  const b=new UsageBudget({storage});
  const req=alternatives=>b.fetch(new Request('https://budget.internal/reserve',{method:'POST',body:JSON.stringify({alternatives,visitor:'a'.repeat(32),privateWorkspace:true})})).then(r=>r.json());
  assert.equal((await req([DAILY_BUDGET-100])).index,0);
  const result=await req([200,80]);assert.equal(result.index,1);assert.equal(result.remaining,20);
  assert.equal((await req([50,25])).ok,false);
});

test('reconciliation refunds only once',async()=>{
 const map=new Map(),storage={get:async k=>map.get(k),put:async(k,v)=>map.set(k,v),transaction:async cb=>cb(storage)};
 const b=new UsageBudget({storage});
 const call=(path,body)=>b.fetch(new Request('https://budget.internal/'+path,{method:'POST',body:JSON.stringify(body)})).then(r=>r.json());
 const res=await call('reserve',{amount:100,visitor:'a'.repeat(32),privateWorkspace:false});
 await call('settle',{id:res.id,actual:20});await call('settle',{id:res.id,actual:20});
 const status=await b.fetch(new Request('https://budget.internal/status')).then(r=>r.json());
 assert.equal(status.reserved,20);
});

test('an oversized preferred estimate still permits a cheaper alternative',async()=>{
 const map=new Map(),storage={get:async k=>map.get(k),put:async(k,v)=>map.set(k,v),transaction:async cb=>cb(storage)};
 const b=new UsageBudget({storage});const res=await b.fetch(new Request('https://budget.internal/reserve',{method:'POST',body:JSON.stringify({alternatives:[DAILY_BUDGET+1,10],visitor:'a'.repeat(32),privateWorkspace:true})}));
 assert.equal(res.status,200);assert.equal((await res.json()).index,1);
});
test('stale pending reservations do not prevent new requests from being metered',async()=>{
 const map=new Map(),storage={get:async k=>map.get(k),put:async(k,v)=>map.set(k,v),transaction:async cb=>cb(storage)};
 const b=new UsageBudget({storage});const reserve=()=>b.fetch(new Request('https://budget.internal/reserve',{method:'POST',body:JSON.stringify({amount:1,visitor:'a'.repeat(32),privateWorkspace:true})})).then(r=>r.json());
 for(let i=0;i<65;i++)assert.ok((await reserve()).id);
 assert.equal(Object.keys(map.get('day').pending).length,64);assert.equal(map.get('day').used,65);
});
