import test from 'node:test';import assert from 'node:assert/strict';
import {planRequest,resetAt,localReply} from '../src/routing.js';
const msg=content=>({role:'user',content});
test('auto reserves advanced model for technical requests',()=>{
  assert.equal(planRequest('auto',[msg('What is a tree?')]).selected,'fast');
  assert.equal(planRequest('auto',[msg('Derive the differential equation')]).selected,'deep');
  assert.equal(planRequest('fast',[msg('Debug this algorithm')]).selected,'fast');
  assert.equal(planRequest('deep',[msg('Hi there')]).selected,'deep');
});
test('reserves more for bigger requests and bounds old context',()=>{
  const short=planRequest('auto',[msg('What is a tree?')]);
  const long=planRequest('auto',[msg('Write the complete script')]);
  assert.ok(long.maxTokens>short.maxTokens);assert.ok(long.reserved>short.reserved);
  const latest=msg('Explain this');
  const context=planRequest('fast',[...Array.from({length:20},()=>msg('x'.repeat(2000))),latest]).context;
  assert.equal(context.at(-1),latest);assert.ok(context.length<16);
});
test('daily reset and local responses',()=>{
  assert.equal(resetAt(Date.parse('2026-12-15T09:00:00Z')),'2026-12-16T00:00:00.000Z');
  assert.match(localReply([msg('wsp')],''),/up/);assert.equal(localReply([msg('hi')],'Reply in French'),null);
});

test('Auto can spend less without a second inference call',async()=>{
  const {requestOptions}=await import('../src/routing.js');
  const options=requestOptions('auto',[msg('Derive the equation')]);
  assert.equal(options.length,3);assert.equal(options[0].selected,'deep');assert.equal(options[1].selected,'fast');assert.equal(options[2].selected,'economy');assert.ok(options[2].reserved<options[1].reserved&&options[1].reserved<options[0].reserved);
  assert.equal(requestOptions('deep',[msg('Derive the equation')]).length,1);
});

test('economy mode keeps inference reservations smaller than the default model',()=>{const messages=[msg('Write a short explanation of gravity')];const cheap=planRequest('economy',messages);const fast=planRequest('fast',messages);assert.equal(cheap.selected,'economy');assert.ok(cheap.reserved<fast.reserved);});
