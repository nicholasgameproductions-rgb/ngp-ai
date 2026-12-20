import test from 'node:test';import assert from 'node:assert/strict';import {compactHistory,normalizeBackup,safeSourceURL,previewHTML} from '../public/workspace.js';
test('backup imports create independent chat ids and reject invalid roles',()=>{const data=normalizeBackup({format:'ngp-workspace-1',chats:[{id:'old',title:'Test',messages:[{role:'user',content:'hi'}],model:'bad'}]},['auto']);assert.notEqual(data.chats[0].id,'old');assert.equal(data.chats[0].model,'auto');assert.throws(()=>normalizeBackup({format:'ngp-workspace-1',chats:[{title:'bad',messages:[{role:'system',content:'x'}]}]},['auto']));});
test('recall preserves the newest prompt',()=>{const messages=Array.from({length:40},(_,i)=>({role:'user',content:'database indexing '+i}));const result=compactHistory(messages,10);assert.equal(result.recent.at(-1).content,'database indexing 39');assert.match(result.recall,/database indexing/);});
test('sources reject dangerous schemes and previews restrict network access',()=>{assert.equal(safeSourceURL('javascript:alert(1)'),null);assert.match(previewHTML('<h1>hi</h1>'),/default-src 'none'/);});

test('backup preserves image attachment and verification markers',()=>{
 const data=normalizeBackup({format:'ngp-workspace-1',chats:[{title:'Test',messages:[{role:'user',content:'Analyze this',image:true,verify:true}]}]},['auto']);assert.equal(data.chats[0].messages[0].image,true);assert.equal(data.chats[0].messages[0].verify,true);
});

test('repeated restores skip unchanged copies and preserve edits',async()=>{
 const {newConversations}=await import('../public/workspace.js');
 const original={id:'one',title:'Notes',model:'auto',updated:123,messages:[{role:'user',content:'Hello'}]};
 const data={format:'ngp-workspace-1',chats:[original,original]};
 const copies=normalizeBackup(data,['auto']).chats;
 assert.equal(newConversations([],copies).length,1);
 assert.equal(newConversations([original],copies).length,0);
 copies[0].messages[0].content='Updated';
 assert.deepEqual(newConversations([original],copies),[copies[0]]);
});
