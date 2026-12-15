import test from 'node:test';import assert from 'node:assert/strict';import {calculatePrompt} from '../src/calculator.js';
test('arithmetic precedence and powers',()=>{assert.match(calculatePrompt('calculate (2+3)^2 - 4/2'),/\*\*23\*\*/);assert.match(calculatePrompt('-2^2'),/\*\*-4\*\*/);assert.match(calculatePrompt('2^3^2'),/\*\*512\*\*/);});
test('rejects arbitrary code, malformed math and division by zero',()=>{for(const p of ['process.exit()','1/0','1+','2 cats + 3 cats','(1+2'])assert.equal(calculatePrompt(p),null);});

test('does not mistake a date for subtraction',()=>assert.equal(calculatePrompt('2026-12-15'),null));
