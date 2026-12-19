import test from 'node:test';
import assert from 'node:assert/strict';
import {parseFrame,readSSE} from '../public/stream.js';
test('handles completion, reasoning-only chunks and length limits',()=>{
  assert.equal(parseFrame('{"choices":[{"delta":{"content":"hi"}}]}').text,'hi');
  assert.equal(parseFrame('{"choices":[{"delta":{"reasoning_content":"hidden"}}]}').text,'');
  assert.equal(parseFrame('{"choices":[{"finish_reason":"length"}]}').truncated,true);
  assert.equal(parseFrame('[DONE]').done,true);
});
test('handles chunk boundaries and CRLF',async()=>{
  const enc=new TextEncoder(),stream=new ReadableStream({start(c){for(const part of ['data: {"res','ponse":"hi"}\r','\n\r\ndata: [DONE]\n\n'])c.enqueue(enc.encode(part));c.close()}});
  const frames=[];await readSSE(stream,x=>frames.push(x));assert.equal(frames[0].text,'hi');assert.equal(frames[1].done,true);
});

test('frame callback failures cancel the upstream stream',async()=>{
 let cancelled=false;const stream=new ReadableStream({start(c){c.enqueue(new TextEncoder().encode('data: {"error":"bad"}\\n\\n'.replaceAll('\\n','\n')));},cancel(){cancelled=true;}});
 await assert.rejects(readSSE(stream,()=>{throw Error('bad')}),/bad/);assert.equal(cancelled,true);
});
