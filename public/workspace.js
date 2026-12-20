// Browser-owned workspace data. No cross-user or shared response cache.
export function normalizeBackup(data,modes){
  if(!data||data.format!=='ngp-workspace-1'||!Array.isArray(data.chats)||data.chats.length>500)throw Error('Invalid NGP backup.');
  let size=0;
  const chats=data.chats.map(c=>{
    if(!c||typeof c.title!=='string'||!Array.isArray(c.messages)||c.messages.length>2000)throw Error('Invalid conversation.');
    const messages=c.messages.map(m=>{
      if(!['user','assistant'].includes(m?.role)||typeof m.content!=='string'||m.content.length>200000)throw Error('Invalid message.');
      size+=m.content.length;if(size>2000000)throw Error('Backup exceeds the browser storage safety limit.');
      return {role:m.role,content:m.content,display:typeof m.display==='string'?m.display.slice(0,24000):undefined,model:typeof m.model==='string'?m.model.slice(0,100):undefined,incomplete:!!m.incomplete,image:!!m.image,verify:!!m.verify,economy:!!m.economy,provider:typeof m.provider==='string'?m.provider.slice(0,100):undefined,research:typeof m.research==='string'?m.research.slice(0,80):undefined,sources:Array.isArray(m.sources)?m.sources.slice(0,5).filter(s=>safeSourceURL(s?.url)).map(s=>({title:String(s.title||s.url).slice(0,180),url:safeSourceURL(s.url)})):undefined,json:!!m.json,jsonInvalid:!!m.jsonInvalid};
    });
    return {id:crypto.randomUUID(),title:c.title.slice(0,90),messages,model:modes.includes(c.model)?c.model:'auto',updated:Number.isFinite(c.updated)?c.updated:Date.now(),pinned:!!c.pinned,folder:typeof c.folder==='string'?c.folder.slice(0,60):''};
  });
  return {chats,memory:typeof data.memory==='string'?data.memory.slice(0,2400):''};
}
export function compactHistory(messages,limit=30,budget=64000){
  const recent=messages.slice(-limit).filter(m=>m.content).map(({role,content})=>({role,content:content.length>24000?content.slice(-24000):content}));
  while(recent.length>1&&recent.reduce((n,m)=>n+m.content.length,0)>budget)recent.shift();
  while(recent[0]?.role==='assistant'&&recent.length>1)recent.shift();
  // Extract relevant older user requests, not a fabricated AI summary.
  const terms=new Set((recent.at(-1)?.content.toLowerCase().match(/[a-z0-9]{4,}/g)||[]).slice(0,100));
  const older=messages.slice(0,Math.max(0,messages.length-recent.length)).filter(m=>m.role==='user');
  const snippets=older.map((m,i)=>({i,text:m.content.slice(0,450),score:[...new Set((m.content.toLowerCase().match(/[a-z0-9]{4,}/g)||[]).slice(0,300))].filter(t=>terms.has(t)).length})).filter(x=>x.score>=2).sort((a,b)=>b.score-a.score||b.i-a.i).slice(0,4).sort((a,b)=>a.i-b.i);
  return {recent,recall:snippets.map(x=>x.text).join('\n---\n').slice(0,1800)};
}
export function safeSourceURL(value){try{const url=new URL(value);return ['https:','http:'].includes(url.protocol)?url.href:null;}catch{return null;}}
export function downloadFile(name,body,type='text/plain'){
  const url=URL.createObjectURL(new Blob([body],{type})),a=document.createElement('a');a.href=url;a.download=name;a.click();setTimeout(()=>URL.revokeObjectURL(url),1000);
}
export function previewHTML(source){
  // Static HTML/CSS only. No scripts, forms, external resources or same-origin access.
  return '<meta http-equiv="Content-Security-Policy" content="default-src \'none\'; style-src \'unsafe-inline\'; img-src data:; font-src data:; form-action \'none\'; base-uri \'none\'">'+source;
}

// Imports have fresh IDs. Match the saved revision and content, keeping edited variants.
export function newConversations(existing,incoming){
  const signature=c=>JSON.stringify([c.title,c.model||'auto',c.folder||'',!!c.pinned,c.updated,
    c.messages.map(m=>[m.role,m.content,m.display||'',m.model||'',!!m.incomplete,!!m.image,
      !!m.verify,!!m.economy,m.provider||'',m.research||'',!!m.json,!!m.jsonInvalid,
      (m.sources||[]).map(s=>[s.title||s.url,safeSourceURL(s.url)])])]);
  const known=new Set(existing.map(signature));
  return incoming.filter(chat=>{
    const key=signature(chat);
    if(known.has(key))return false;
    known.add(key);
    return true;
  });
}
