import test from 'node:test';import assert from 'node:assert/strict';import {research,sourceContext} from '../src/research.js';
test('keyless lookup uses Wikipedia and returns actual source urls',async()=>{
 const data=await research('gravity',{},async url=>{assert.equal(new URL(url).hostname,'en.wikipedia.org');return Response.json({query:{pages:[{pageid:123,title:'Gravity',extract:'A force',index:1}]}});});
 assert.equal(data.sources[0].url,'https://en.wikipedia.org/?curid=123');assert.match(sourceContext(data),/untrusted data/);
});
test('GitHub repository lookup cannot fetch arbitrary hosts',async()=>{
 const data=await research('https://github.com/example/project',{},async url=>{assert.equal(new URL(url).hostname,'api.github.com');return Response.json({full_name:'example/project',private:false});});
 assert.equal(data.kind,'GitHub');
});
