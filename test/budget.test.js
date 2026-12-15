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
