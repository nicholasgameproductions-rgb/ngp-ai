import test from 'node:test';import assert from 'node:assert/strict';
import {meteredCost,meterStream} from '../src/meter.js';
import {models} from '../src/routing.js';
test('only valid full usage can be reconciled',()=>{assert.equal(meteredCost({prompt_tokens:100},models.fast),null);assert.equal(meteredCost({prompt_tokens:100,completion_tokens:100,total_tokens:200},models.fast),6);});
test('stream forwards original bytes and settles final usage',async()=>{
 const source='data: {"choices":[{"delta":{"content":"hi"}}]}\n\ndata: {"usage":{"prompt_tokens":100,"completion_tokens":100},"choices":[{"finish_reason":"stop"}]}\n\ndata: [DONE]\n\n';
 let settled;const stream=new Blob([source]).stream();const result=await new Response(meterStream(stream,models.fast,n=>{settled=n})).text();
 assert.equal(result,source);assert.equal(settled,6);
});
test('missing usage keeps full reservation',async()=>{let settled=42;await new Response(meterStream(new Blob(['data: [DONE]\n\n']).stream(),models.fast,n=>{settled=n})).text();assert.equal(settled,null);});

test('cancelling a stream settles once without a guessed refund',async()=>{
 let cancelled=false;const settlements=[];
 const upstream=new ReadableStream({pull(){},cancel(){cancelled=true;}});
 const reader=meterStream(upstream,models.fast,n=>settlements.push(n)).getReader();
 await reader.cancel('stopped');assert.equal(cancelled,true);assert.deepEqual(settlements,[null]);
});
