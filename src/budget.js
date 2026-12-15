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
    const {amount,alternatives,visitor,privateWorkspace}=await request.json();
    const choices=alternatives??[amount];
    if(!Array.isArray(choices)||choices.length<1||choices.length>2||choices.some(n=>!Number.isSafeInteger(n)||n<1||n>DAILY_BUDGET)||typeof visitor!=='string'||!/^[0-9a-f]{32}$/.test(visitor))return new Response(null,{status:400});
    const result=await this.state.storage.transaction(async txn=>{
      let value=await txn.get('day');
      if(value?.date!==day)value={date:day,used:0,visitors:{}};
      const personal=value.visitors[visitor]||0;
      const index=choices.findIndex(n=>value.used+n<=DAILY_BUDGET&&(privateWorkspace||personal+n<=PUBLIC_BUDGET));
      if(index<0)return {ok:false,scope:choices.some(n=>value.used+n<=DAILY_BUDGET)?'visitor':'workspace',reset};
      const amount=choices[index];
      value.used+=amount;
      if(!privateWorkspace)value.visitors[visitor]=personal+amount;
      await txn.put('day',value);
      return {ok:true,index,remaining:DAILY_BUDGET-value.used,reset};
    });
    return Response.json(result);
  }
}
