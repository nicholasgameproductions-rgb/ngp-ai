import {resetAt} from './routing.js';
export const DAILY_BUDGET=8500;
const PUBLIC_BUDGET=1500;
const MAX_PENDING=64;
const PENDING_TTL=15*60*1000;
export class UsageBudget {
  constructor(state){this.state=state;}
  async fetch(request){
    const now=Date.now(),day=new Date(now).toISOString().slice(0,10),reset=resetAt(now);
    const path=new URL(request.url).pathname;
    if(path==='/hub-session'&&request.method==='POST'){
      let data;try{data=await request.json();}catch{return new Response(null,{status:400});}
      if(!/^[a-f0-9]{64}$/.test(data?.key||'')||!['get','put','delete'].includes(data?.action))return new Response(null,{status:400});
      if(data.action==='put'&&(!/^[a-f0-9]{64}$/.test(data.subject||'')||!/^[a-z0-9][a-z0-9_-]{2,23}$/.test(data.username||'')))return new Response(null,{status:400});
      const result=await this.state.storage.transaction(async txn=>{
        const sessions=await txn.get('hubSessions')||{};
        if(data.action==='get'){const item=sessions[data.key];return item&&item.expires>now?{subject:item.subject,username:item.username}:null;}
        for(const [key,item] of Object.entries(sessions))if(item.expires<=now)delete sessions[key];
        if(data.action==='delete')delete sessions[data.key];
        else{if(Object.keys(sessions).length>=256)return false;sessions[data.key]={subject:data.subject,username:data.username,expires:now+28800000};}
        await txn.put('hubSessions',sessions);return true;
      });
      return Response.json(result||{},{status:result?200:data.action==='put'?429:404});
    }
    if(path==='/sync'&&request.method==='GET'){return Response.json(await this.state.storage.get('encryptedBackup')||{revision:0});}
    if(path==='/sync'&&request.method==='POST'){
      let data;try{data=await request.json();}catch{return new Response(null,{status:400});}
      const valid=typeof data?.ciphertext==='string'&&data.ciphertext.length<=900000&&/^[A-Za-z0-9+/=]+$/.test(data.ciphertext)&&typeof data.salt==='string'&&data.salt.length===24&&typeof data.iv==='string'&&data.iv.length===16&&data.version===1&&Number.isSafeInteger(data.revision)&&data.revision>=0;
      if(!valid)return new Response(null,{status:400});
      const result=await this.state.storage.transaction(async txn=>{const old=await txn.get('encryptedBackup');if((old?.revision||0)!==data.revision)return {conflict:true};const next={version:1,salt:data.salt,iv:data.iv,ciphertext:data.ciphertext,revision:data.revision+1,updated:new Date().toISOString()};await txn.put('encryptedBackup',next);return {revision:next.revision,updated:next.updated};});
      return Response.json(result,{status:result.conflict?409:200});
    }
    if(path==='/status'){
      const value=await this.state.storage.get('day');
      return Response.json({limit:DAILY_BUDGET,reserved:value?.date===day?value.used:0,requests:value?.date===day?value.requests||0:0,reset});
    }
    if(path==='/settle'&&request.method==='POST'){
      let body;try{body=await request.json();}catch{return new Response(null,{status:400});}
      const {id,actual}=body||{};
      if(typeof id!=='string'||!/^[-a-f0-9]{36}$/.test(id)||(actual!==null&&(!Number.isSafeInteger(actual)||actual<1||actual>1000000)))return new Response(null,{status:400});
      await this.state.storage.transaction(async txn=>{
        const value=await txn.get('day');const reservation=value?.date===day?value.pending?.[id]:null;
        if(!reservation)return;
        delete value.pending[id];
        if(actual!==null){const delta=actual-reservation.amount;value.used=Math.max(0,value.used+delta);if(!reservation.privateWorkspace)value.visitors[reservation.visitor]=Math.max(0,(value.visitors[reservation.visitor]||0)+delta);}
        await txn.put('day',value);
      });
      return Response.json({ok:true});
    }
    if(path!=='/reserve'||request.method!=='POST')return new Response(null,{status:404});
    let body;try{body=await request.json();}catch{return new Response(null,{status:400});}
    const {amount,alternatives,visitor,privateWorkspace}=body||{};
    const choices=alternatives??[amount];
    if(!Array.isArray(choices)||choices.length<1||choices.length>3||choices.some(n=>!Number.isSafeInteger(n)||n<1)||typeof privateWorkspace!=='boolean'||typeof visitor!=='string'||!/^[0-9a-f]{32}$/.test(visitor))return new Response(null,{status:400});
    const result=await this.state.storage.transaction(async txn=>{
      let value=await txn.get('day');
      if(value?.date!==day)value={date:day,used:0,visitors:{}};
      const personal=value.visitors[visitor]||0;
      const index=choices.findIndex(n=>value.used+n<=DAILY_BUDGET&&(privateWorkspace||personal+n<=PUBLIC_BUDGET));
      if(index<0)return {ok:false,scope:choices.some(n=>value.used+n<=DAILY_BUDGET)?'visitor':'workspace',reset};
      const amount=choices[index];
      value.used+=amount;value.requests=(value.requests||0)+1;
      if(!privateWorkspace)value.visitors[visitor]=personal+amount;
      value.pending??={};
      // Retain the charge but reclaim abandoned reservation records.
      for(const [key,pending] of Object.entries(value.pending))if(pending.created&&now-pending.created>=PENDING_TTL)delete value.pending[key];
      if(Object.keys(value.pending).length>=MAX_PENDING){
        const oldest=Object.keys(value.pending).sort((a,b)=>(value.pending[a].created||0)-(value.pending[b].created||0))[0];
        delete value.pending[oldest];
      }
      const id=crypto.randomUUID();
      value.pending[id]={amount,visitor,privateWorkspace,created:now};
      await txn.put('day',value);
      return {ok:true,id,index,remaining:DAILY_BUDGET-value.used,reset};
    });
    return Response.json(result);
  }
}
