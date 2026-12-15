import {resetAt} from './routing.js';
export const DAILY_BUDGET=8500;
const PUBLIC_BUDGET=1500;
const MAX_PENDING=64;
export class UsageBudget {
  constructor(state){this.state=state;}
  async fetch(request){
    const now=Date.now(),day=new Date(now).toISOString().slice(0,10),reset=resetAt(now);
    const path=new URL(request.url).pathname;
    if(path==='/status'){
      const value=await this.state.storage.get('day');
      return Response.json({limit:DAILY_BUDGET,reserved:value?.date===day?value.used:0,reset});
    }
    if(path==='/settle'&&request.method==='POST'){
      const {id,actual}=await request.json();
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
    const {amount,alternatives,visitor,privateWorkspace}=await request.json();
    const choices=alternatives??[amount];
    if(!Array.isArray(choices)||choices.length<1||choices.length>3||choices.some(n=>!Number.isSafeInteger(n)||n<1||n>DAILY_BUDGET)||typeof visitor!=='string'||!/^[0-9a-f]{32}$/.test(visitor))return new Response(null,{status:400});
    const result=await this.state.storage.transaction(async txn=>{
      let value=await txn.get('day');
      if(value?.date!==day)value={date:day,used:0,visitors:{}};
      const personal=value.visitors[visitor]||0;
      const index=choices.findIndex(n=>value.used+n<=DAILY_BUDGET&&(privateWorkspace||personal+n<=PUBLIC_BUDGET));
      if(index<0)return {ok:false,scope:choices.some(n=>value.used+n<=DAILY_BUDGET)?'visitor':'workspace',reset};
      const amount=choices[index];
      value.used+=amount;
      if(!privateWorkspace)value.visitors[visitor]=personal+amount;
      value.pending??={};
      const id=Object.keys(value.pending).length<MAX_PENDING?crypto.randomUUID():null;
      if(id)value.pending[id]={amount,visitor,privateWorkspace};
      await txn.put('day',value);
      return {ok:true,id,index,remaining:DAILY_BUDGET-value.used,reset};
    });
    return Response.json(result);
  }
}
