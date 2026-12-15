import test from 'node:test';import assert from 'node:assert/strict';
import {hubAuth,hubEnabled,accountBackup} from '../src/hub-auth.js';
const env={NGP_AI_SSO_ENABLED:'1',BUDGET:{idFromName:n=>n,get:n=>n}};
test('Hub authorization is restricted to canonical origin',async()=>{assert.equal(hubEnabled(new Request('https://elsewhere.test'),env),false);const r=await hubAuth(new Request('https://ai.nicholasgp.lol/api/oauth/ngp/start'),env);assert.equal(r.status,303);const u=new URL(r.headers.get('Location'));assert.equal(u.origin,'https://nicholasgp.lol');assert.match(u.searchParams.get('challenge'),/^[a-f0-9]{64}$/);assert.match(r.headers.get('Set-Cookie'),/HttpOnly/);});
test('missing state never redeems a code',async()=>{let called=false;const r=await hubAuth(new Request('https://ai.nicholasgp.lol/api/oauth/ngp/callback?code='+'a'.repeat(64)),env,()=>{called=true});assert.equal(r.status,303);assert.equal(called,false);});
test('backup storage is isolated by stable subject',()=>{assert.notEqual(accountBackup(env,{subject:'a'.repeat(64)}),accountBackup(env,{subject:'b'.repeat(64)}));});
