import {calculatePrompt} from './calculator.js';
export const models = {
  expert:{id:'@cf/nvidia/nemotron-3-120b-a12b',name:'Nemotron 120B',inputRate:45455,outputRate:136364},
  balanced:{id:'@cf/google/gemma-4-26b-a4b-it',name:'Gemma 4 26B',inputRate:9091,outputRate:27273},
  code:{id:'@cf/zai-org/glm-4.7-flash',name:'GLM 4.7 Flash',inputRate:5500,outputRate:36400},
  economy:{id:'@cf/ibm-granite/granite-4.0-h-micro',name:'Granite 4.0 Micro',inputRate:1542,outputRate:10158},
  fast:{id:'@cf/openai/gpt-oss-20b',name:'GPT-OSS 20B',inputRate:18182,outputRate:27273},
  deep:{id:'@cf/openai/gpt-oss-120b',name:'GPT-OSS 120B',inputRate:31818,outputRate:68182}
};
export const modes=['auto','fast','deep','economy','balanced','code','expert','research','developer'];
export const resetAt=(now=Date.now())=>new Date(Math.floor(now/86400000)*86400000+86400000).toISOString();
export function localReply(messages,instructions){
  if(instructions)return null;
  const arithmetic=calculatePrompt(messages.at(-1).content);
  if(arithmetic)return arithmetic;
  if(messages.length!==1)return null;
  const text=messages[0].content.trim().toLowerCase().replace(/[!?.,]+$/,'');
  if(/^(what are you|who are you|what is ngp ai|are you chatgpt)$/.test(text))
    return 'I’m NGP AI, an independent assistant by Nicholas Game Productions. I use open-weight AI models hosted on Cloudflare. I’m not the ChatGPT service.';
  if(/^(hi|hey|hello|yo|wsp|sup|what's up|whats up)$/.test(text))
    return /^(yo|wsp|sup|what's up|whats up)$/.test(text)?'Hey! What’s up?':'Hey! How can I help?';
  if(/^(thanks|thank you|thx|ty)$/.test(text))return 'You’re welcome!';
  return null;
}
export function planRequest(mode,messages,instructions='',compact=false){
  const last=messages.at(-1).content;
  const recent=messages.slice(-4).map(m=>m.content).join('\n').slice(-12000);
  const substantial=/\b(prove|derive|debug|refactor|algorithm|architecture|calculus|differential equation|step.by.step|reasoning|solve|audit|optimize|proof|complex|equation|troubleshoot|security|concurrency|mathematics|integral|matrix|statistics|diagnose|compare tradeoffs|why does)\b/i.test(last);
  const detailed=/\b(complete|full|long|detailed|comprehensive|thorough|entire|continue|expand|essay|script|code|implement)\b/i.test(last);
  const technical=substantial||last.length>1800||/```|\b(stack trace|exception|race condition|typeerror)\b/i.test(last)||(/^(continue|fix it|try again|why|explain more)\b/i.test(last)&&/\b(code|equation|algorithm|error|debug|proof)\b/i.test(recent));
  const selected=['balanced','code','economy','expert'].includes(mode)?mode:mode==='developer'?'deep':mode==='research'?'deep':mode==='deep'||(mode==='auto'&&technical)?'deep':'fast';
  const model=models[selected];
  const maxTokens=selected==='expert'?4096:compact?(detailed||technical?1536:512):selected==='deep'?(detailed||technical?6144:3072):(detailed||technical||last.length>1200?3072:last.length>240?1536:768);
  const contextLimit=compact?6000:['deep','expert'].includes(selected)?40000:18000;
  const context=messages.slice(compact?-8:selected==='deep'?-30:-20);
  let chars=context.reduce((n,m)=>n+m.content.length,0);
  while(context.length>1&&chars>contextLimit)chars-=context.shift().content.length;
  while(context.length>1&&context[0].role==='assistant')context.shift();
  // One estimate, not a second inference request. Include a margin for prompt framing.
  const bytes=new TextEncoder().encode(context.map(m=>m.content).join('\n')+instructions).length;
  const inputTokens=Math.ceil(bytes/2)+450+context.length*12;
  const reserved=Math.max(1,Math.ceil((inputTokens*model.inputRate+maxTokens*model.outputRate)/1000000*1.15));
  return {selected,model,maxTokens,context,reserved,reasoning:technical||mode==='developer'||mode==='research'?'high':detailed||selected==='deep'?'medium':'low'};
}

// Try the preferred plan first; when the daily allowance is low, Auto can use
// the smaller model and a compact context without paying for a classifier.
export function requestOptions(mode,messages,instructions=''){
  const preferred=planRequest(mode,messages,instructions);
  if(!['auto','research','developer'].includes(mode))return [preferred];
  const candidates=[preferred];
  if(preferred.selected==='deep')candidates.push(planRequest('fast',messages,instructions));
  candidates.push(planRequest('economy',messages,instructions,true));
  return candidates.filter((p,i)=>i===0||p.reserved<candidates[i-1].reserved);
}
