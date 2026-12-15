import test from 'node:test';import assert from 'node:assert/strict';
import {validateImage,visionMessages} from '../src/vision.js';
import {planRequest} from '../src/routing.js';
test('accepts only bounded inline JPEG data',()=>{assert.equal(validateImage('https://example.com/photo.jpg'),false);assert.equal(validateImage('data:image/png;base64,aaaa'),false);assert.equal(validateImage('data:image/jpeg;base64,/9j/AA=='),true);});
test('vision augments only the final user message',()=>{const messages=[{role:'system',content:'test'},{role:'user',content:'describe'}];const result=visionMessages(messages,'data:image/jpeg;base64,/9j/AA==');assert.equal(result[0],messages[0]);assert.equal(result[1].content[0].text,'describe');assert.equal(result[1].content[1].type,'image_url');});
test('developer and research modes select strong reasoning; expert model is explicit',()=>{const messages=[{role:'user',content:'Explain architecture'}];assert.equal(planRequest('developer',messages).selected,'deep');assert.equal(planRequest('research',messages).reasoning,'high');assert.equal(planRequest('expert',messages).selected,'expert');});
