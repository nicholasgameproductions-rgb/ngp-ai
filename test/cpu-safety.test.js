import test from 'node:test';import assert from 'node:assert/strict';import {cpuAllowed} from '../public/cpu-safety.js';
test('low or unknown memory, no opt-in, and unfinished CPU runs are blocked',()=>{
  assert.equal(cpuAllowed(4,true,true,false),false);
  assert.equal(cpuAllowed(undefined,true,true,false),false);
  assert.equal(cpuAllowed(8,true,false,false),false);
  assert.equal(cpuAllowed(8,true,true,true),false);
  assert.equal(cpuAllowed(8,false,true,false),false);
  assert.equal(cpuAllowed(8,true,true,false),true);
});
