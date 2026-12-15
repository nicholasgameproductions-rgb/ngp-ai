import test from 'node:test';import assert from 'node:assert/strict';
import {isLocal,localContext} from '../public/local-chat.js';
test('browser models are explicit and not cloud models',()=>{assert.equal(isLocal('auto'),false);assert.equal(isLocal('local-smart'),true);});
test('local context retains newest prompt and bounds earlier history',()=>{
  const messages=Array.from({length:20},(_,i)=>({role:i%2?'assistant':'user',content:'x'.repeat(1200)}));
  messages.push({role:'user',content:'Latest question'});
  const result=localContext(messages);
  assert.equal(result.at(-1).content,'Latest question');assert.equal(result[0].role,'system');assert.ok(result.length<12);
});
test('does not silently truncate oversized current prompt',()=>assert.throws(()=>localContext([{role:'user',content:'x'.repeat(6000)}]),/too large/));

test('CPU mode is an explicit local model',()=>assert.equal(isLocal('local-cpu'),true));

test('GPU capability detection does not crash when browser GPU is missing',async()=>{const {probeGPU}=await import('../public/local-chat.js');assert.equal(await probeGPU(),undefined);});
