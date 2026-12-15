import test from 'node:test';
import assert from 'node:assert/strict';
import {readFile} from 'node:fs/promises';
import {modes} from '../src/routing.js';
const html=await readFile(new URL('../public/index.html',import.meta.url),'utf8');
const app=await readFile(new URL('../public/app.js',import.meta.url),'utf8');
test('all referenced DOM IDs exist exactly once',()=>{
  const ids=[...html.matchAll(/\bid="([^"]+)"/g)].map(m=>m[1]);
  assert.equal(ids.length,new Set(ids).size);
  const refs=[...new Set([...app.matchAll(/\$\('([^']+)'\)/g)].map(m=>m[1]))];
  assert.deepEqual(refs.filter(id=>!ids.includes(id)),[]);
});
test('every cloud model is selectable',()=>{
  for(const mode of modes)assert.ok(html.includes('value="'+mode+'"'),mode);
});
test('keyboard access and user-readable controls remain present',()=>{
  assert.match(html,/href="#prompt"/);
  assert.match(html,/aria-controls="sidebar"/);
  assert.match(html,/aria-labelledby="settingsTitle"/);
  assert.match(html,/id="announcement"[^>]*role="status"/);
});

test('no local inference is loaded by the chat interface',()=>{assert.doesNotMatch(app,/local-chat|cpu-worker|WebGPU/);assert.doesNotMatch(html,/value="local-/);});
