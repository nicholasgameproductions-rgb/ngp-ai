import {resetAt} from './routing.js';
export const DAILY_BUDGET=8500;
const PUBLIC_BUDGET=1500;
export class UsageBudget {
  constructor(state){this.state=state;}
  async fetch(request){
    const now=Date.now(),day=new Date(now).toISOString().slice(0,10),reset=resetAt(now);
    const path=new URL(request.url).pathname;
    if(path==='/status'){
      const value=await this.state.storage.get('day');
      return Response.json({limit:DAILY_BUDGET,reserved:value?.date===day?value.used:0,reset});
    }
    if(path!=='/reserve'||request.method!=='POST')return new Response(null,{status:404});
    const {amount,visitor,privateWorkspace}=await request.json();
    if(!Number.isSafeInteger(amount)||amount<1||amount>DAILY_BUDGET||typeof visitor!=='string'||!/^[0-9a-f]{32}$/.test(visitor))return new Response(null,{status:400});
    const result=await this.state.storage.transaction(async txn=>{
      let value=await txn.get('day');
      if(value?.date!==day)value={date:day,used:0,visitors:{}};
      const personal=value.visitors[visitor]||0;
      if(value.used+amount>DAILY_BUDGET)return {ok:false,scope:'workspace',reset};
      if(!privateWorkspace&&personal+amount>PUBLIC_BUDGET)return {ok:false,scope:'visitor',reset};
      value.used+=amount;
      if(!privateWorkspace)value.visitors[visitor]=personal+amount;
      await txn.put('day',value);
      return {ok:true,remaining:DAILY_BUDGET-value.used,reset};
    });
    return Response.json(result);
  }
}
