let renderMarkdown=null;
import('./vendor/format.js').then(m=>{renderMarkdown=m.renderMarkdown;if(current){renderedCount=-1;render();}}).catch(()=>{});
import {readSSE} from './stream.js';
import {encryptBackup,decryptBackup} from './encrypted-sync.js';
import {newConversations,normalizeBackup,compactHistory,safeSourceURL,downloadFile,previewHTML} from './workspace.js';
const cloudModes=['auto','economy','fast','deep','balanced','code','expert','research','developer'];
let imageForChat=null,visibleFrom=0,recognition=null,reading=false;
const personalityInstructions={concise:'Be concise; prioritize the answer.',friendly:'Use a natural friendly tone without excessive praise.',technical:'Use precise technical language and concrete implementation details.',teacher:'Explain concepts clearly with examples and relevant steps.'};
const normalizeModel=mode=>cloudModes.includes(mode)?mode:'auto';
const $=id=>document.getElementById(id), read=(key,fallback)=>{try{return JSON.parse(localStorage.getItem(key))??fallback}catch{return fallback}}, write=(key,value)=>{
  try{localStorage.setItem(key,JSON.stringify(value));return true}
  catch{$('notice').textContent='Unable to save on this device. Export a backup before closing this tab.';return false}
};
let chats=read('ngp.chats',[]), prefs=read('ngp.prefs',{theme:'system',instructions:''}), current=null, temporary=false, running=null, attachment=null;
if(!Array.isArray(chats))chats=[];if(!prefs||typeof prefs!=='object')prefs={theme:'system'};
let cache=new Map();
let tabKey;
function accessKey(){
  if(tabKey!==undefined)return tabKey;
  try{return sessionStorage.getItem('ngp.access')||''}catch{return ''}
}
function setAccessKey(value){
  tabKey=value;
  try{if(value)sessionStorage.setItem('ngp.access',value);else sessionStorage.removeItem('ngp.access')}
  catch{$('notice').textContent='Session storage unavailable. Your key will last until this tab reloads.'}
}
// Keep unsent text in this tab only. Drafts never enter backups or model context.
const drafts=new Map();
const draftKey='ngp.tab-drafts.v1';
let draftTimer;
// First prompts stay outside the saved conversation list and all backup exports.
const firstPrompts=new Map();
function rememberDrafts(){
  clearTimeout(draftTimer);
  const text=temporary?'':$('prompt').value;
  if(current&&!temporary){
    if(text.trim()){
      drafts.set(current.id,text);
      if(!current.messages.length){
        current.updated=Date.now();firstPrompts.set(current.id,current);
      }
    }else drafts.delete(current.id);
    if(current.messages.length||!text.trim())firstPrompts.delete(current.id);
  }
  const active=current&&text.trim()?current.id:null;
  const pending=[...firstPrompts.values()].map(({id,model,updated})=>({id,model,updated}));
  try{
    if(!drafts.size)sessionStorage.removeItem(draftKey);
    else sessionStorage.setItem(draftKey,JSON.stringify({active,pending,entries:[...drafts]}));
  }catch{
    if(active)$('draftStatus').textContent='Draft in memory only. Keep this tab open.';
  }
}
function restoreTab(){
  let record;
  try{record=JSON.parse(sessionStorage.getItem(draftKey))}catch{}
  const known=new Map(chats.map(c=>[c.id,c]));
  const entries=new Map();
  if(Array.isArray(record?.entries))for(const pair of record.entries){
    if(Array.isArray(pair)&&typeof pair[0]==='string'&&typeof pair[1]==='string'&&pair[1].trim())entries.set(pair[0],pair[1].slice(0,24000));
  }
  if(Array.isArray(record?.pending))for(const item of record.pending){
    if(!entries.has(item?.id)||known.has(item.id))continue;
    const c={...create(),id:item.id,model:normalizeModel(item.model),updated:Number(item.updated)||Date.now()};
    firstPrompts.set(c.id,c);known.set(c.id,c);
  }
  for(const [id,text] of entries)if(known.has(id))drafts.set(id,text);
  const resume=record?.active==='new'&&typeof record.unsent==='string'?record.unsent.slice(0,24000):'';
  const next=resume?create():(drafts.has(record?.active)&&known.get(record.active))||create();
  if(resume)drafts.set(next.id,resume);
  const restored=drafts.has(next.id);
  changeConversation(next);
  if(restored)$('draftStatus').textContent='Draft restored in this tab. Reattach any files before sending.';
}
function updateDraftStatus(){
  const n=$('prompt').value.length;
  $('draftStatus').textContent=n>=18000?n.toLocaleString()+' / 24,000 characters':'';
  clearTimeout(draftTimer);
  if(!temporary)draftTimer=setTimeout(()=>{rememberDrafts();if(!current.messages.length)history()},220);
}
let attachmentVersion=0,readingFile=0;
function changeConversation(next,temp=false,discard=false){
  if(running)return;
  if(next===current)return;
  if(current&&!discard){
    if(temporary&&(current.messages.length||$('prompt').value||attachment)){
      if(!confirm('Leave this temporary chat? Its messages and draft will be lost.'))return;
    }else if(!temporary){
      if(attachment&&!confirm('Leave this chat and discard its attachment? Your text stays in this tab.'))return;
      rememberDrafts();
    }
  }
  if(recognition){
    const previous=recognition;recognition=null;
    $('voiceInput').setAttribute('aria-pressed','false');
    try{previous.abort()}catch{}
  }
  closeMatches();
  readingFile=0;
  attachmentVersion++;
  temporary=temp;current=next;switchChat();rememberDrafts();
}
let usageRequest=0;
const create=()=>({id:crypto.randomUUID(),title:'New conversation',messages:[],model:normalizeModel(prefs.defaultModel),updated:Date.now()});
const el=(tag,text,cls)=>{const n=document.createElement(tag);if(text!==undefined)n.textContent=text;if(cls)n.className=cls;return n};
function persist(){if(current?.messages.length)firstPrompts.delete(current.id);if(!temporary&&current&&!current.messages.length){chats=chats.filter(c=>c.id!==current.id);write('ngp.chats',chats)}if(!temporary&&current?.messages.length){current.updated=Date.now();const i=chats.findIndex(c=>c.id===current.id);if(i<0)chats.unshift(current);else chats[i]=current;write('ngp.chats',chats)} history()}
const mobile=matchMedia('(max-width: 760px)');
const systemTheme=matchMedia('(prefers-color-scheme: light)');
let sidebarOpen=!mobile.matches&&!prefs.autoSidebar;
function setSidebar(open, restore=false){
  sidebarOpen=open;
  $('sidebar').hidden=!open;
  $('openSide').setAttribute('aria-expanded',String(open));
  $('openSide').setAttribute('aria-label',open?'Hide sidebar':'Show sidebar');
  $('scrim').hidden=!(open&&mobile.matches);
  $('workspace').inert=open&&mobile.matches;
  if(open&&mobile.matches)$('closeSide').focus();
  else if(restore)$('openSide').focus();
}
function announce(message){$('announcement').textContent=message}
function history(){
  const q=$('search').value.trim().toLowerCase(), root=$('history');
  const focused=document.activeElement, focusId=focused?.dataset?.chat, focusAction=focused?.dataset?.action;
  root.replaceChildren();
  const folder=$('folderFilter').value;
  const folders=[...new Set(chats.map(c=>c.folder).filter(Boolean))].sort();
  $('folderFilter').replaceChildren(new Option('All chats',''),new Option('Pinned','__pinned'),new Option('Drafts','__drafts'),...folders.map(x=>new Option(x,x)));
  $('folderFilter').value=[...$('folderFilter').options].some(x=>x.value===folder)?folder:'';
  const activeFolder=$('folderFilter').value;
  const hits=new Map();
  const matches=[...firstPrompts.values(),...chats].sort((a,b)=>Number(!!b.pinned)-Number(!!a.pinned)||b.updated-a.updated).filter(c=>{
    if(activeFolder==='__drafts'){
      if(!(c===current?$('prompt').value.trim():drafts.has(c.id)))return false;
    }else if(activeFolder&&!(activeFolder==='__pinned'?c.pinned:c.folder===activeFolder))return false;
    if(!q)return true;
    const indices=[];
    c.messages.forEach((m,i)=>{if((m.display||m.content).toLowerCase().includes(q))indices.push(i)});
    if(indices.length)hits.set(c,indices);
    return indices.length||c.title.toLowerCase().includes(q)||(c===current?$('prompt').value:drafts.get(c.id)||'').toLowerCase().includes(q);
  });
  if(!matches.length){root.append(el('li',q?'No matching chats.':activeFolder==='__drafts'?'No drafts in this tab.':'No saved chats yet.','history-empty'));return}
  for(const c of matches){
    const row=el('li',undefined,'chatrow'+(c.id===current?.id?' active':''));
    const first=firstPrompts.has(c.id);
    const title=first?(drafts.get(c.id)||'').trim().replace(/\s+/g,' ').slice(0,55):c.title;
    const name=el('button',title,'name'),more=el('button','…','more');if(c.pinned)name.classList.add('pinned');more.title='Chat options';
    name.title=title;name.dataset.chat=c.id;name.dataset.action='open';
    if(c.id===current?.id&&!temporary)name.setAttribute('aria-current','true');
    name.disabled=!!running;more.disabled=!!running;
    const indices=hits.get(c);
    if(indices){
      const m=c.messages[indices[0]],text=m.display||m.content;
      const start=Math.max(0,text.toLowerCase().indexOf(q)-24);
      name.append(el('span',(start?'…':'')+text.slice(start,start+130).replace(/\s+/g,' '),'match-snippet'));
      name.title=c.title+' · '+indices.length+' matching messages';
    }
    if(first||c!==current&&drafts.has(c.id)){
      name.prepend(el('span','Draft','draft-label'));
    }
    name.onclick=()=>{
      if(running)return;
      changeConversation(c);
      if(current!==c)return;
      if(mobile.matches||prefs.autoSidebar)setSidebar(false);
      if(indices)jumpToMatch(indices,0);
      else closeMatches();
    };
    more.dataset.chat=c.id;more.dataset.action='options';
    if(first){
      more.textContent='×';more.title='Discard draft';
      more.setAttribute('aria-label','Discard draft '+title);
      more.onclick=()=>{
        if(running||!confirm('Discard this unsent draft?'))return;
        firstPrompts.delete(c.id);drafts.delete(c.id);
        if(c===current)changeConversation(create(),false,true);
        else{rememberDrafts();history();$('search').focus()}
        announce('Draft discarded.');
      };
      row.append(name,more);root.append(row);continue;
    }
    more.setAttribute('aria-label','Options for '+c.title);
    more.onclick=()=>{
      if(running)return;
      $('chatName').value=c.title;$('chatFolder').value=c.folder||'';$('pinChat').checked=!!c.pinned;
      $('chatOptions').showModal();
      $('renameChat').onclick=()=>{
        const n=$('chatName').value.trim();
        if(!n){$('chatName').focus();return}
        c.title=n.slice(0,90);c.folder=$('chatFolder').value.trim().slice(0,60);c.pinned=$('pinChat').checked;write('ngp.chats',chats);$('chatOptions').close();if(c.id===current.id){renderedCount=-1;render();}history();announce('Chat updated.');
      };
      $('deleteChat').onclick=()=>{
        if(!confirm('Delete "'+c.title+'"?'))return;
        $('chatOptions').close();chats=chats.filter(x=>x.id!==c.id);write('ngp.chats',chats);
        drafts.delete(c.id);if(current.id===c.id)changeConversation(create(),false,true);else{rememberDrafts();history();$('search').focus()}
        announce('Chat deleted.');
      };
    };
    row.append(name,more);root.append(row);
    if(c.id===focusId)(focusAction==='open'?name:more).focus();
  }
}

// Result positions are message indexes, including older messages outside the rendered window.
let matchList=[],matchIndex=0;
function closeMatches(){
  matchList=[];
  $('matches').hidden=true;
  $('messages').querySelector('.match-current')?.classList.remove('match-current');
}
function jumpToMatch(indices,index){
  if(!indices.length||running)return;
  closeMatches();
  matchList=indices;
  matchIndex=(index+indices.length)%indices.length;
  const position=indices[matchIndex];
  if(position<visibleFrom){
    visibleFrom=Math.max(0,position-8);
    renderedCount=-1;render();
  }
  const target=$('messages').querySelector('[data-position="'+position+'"]');
  if(!target)return closeMatches();
  $('matches').hidden=false;
  $('matchCount').textContent='Message '+(matchIndex+1)+' of '+indices.length;
  $('previousMatch').disabled=$('nextMatch').disabled=indices.length===1;
  target.classList.add('match-current');
  target.scrollIntoView({block:'center'});
  if(!$('matches').contains(document.activeElement))$('closeMatches').focus({preventScroll:true});
}
$('previousMatch').onclick=()=>jumpToMatch(matchList,matchIndex-1);
$('nextMatch').onclick=()=>jumpToMatch(matchList,matchIndex+1);
$('closeMatches').onclick=()=>{closeMatches();$('scroll').focus({preventScroll:true})};
$('search').addEventListener('input',closeMatches);
$('search').addEventListener('keydown',e=>{
  if(e.key==='Enter'&&!e.isComposing){e.preventDefault();$('history').querySelector('button.name')?.click()}
});
document.addEventListener('keydown',e=>{
  if(e.key==='Escape'&&!$('matches').hidden&&!document.querySelector('dialog[open]')&&!(mobile.matches&&sidebarOpen))$('closeMatches').click();
});

function editMessage(i){
  if(running)return;
  const source=current,message=source.messages[i];
  const editor=$('editText');
  editor.value=message.content;
  $('editHelp').textContent=(temporary?'Sending replaces this turn and later replies in this temporary chat.':'Sending starts a new chat. The original and its replies stay in your history.')+
    (message.image?' The image is not included.':'');
  $('editSend').textContent=temporary?'Replace and send':'Send in new chat';
  $('editForm').onsubmit=e=>{
    e.preventDefault();
    const text=editor.value.trim();
    if(!text||running||current!==source){editor.focus();return}
    if(!navigator.onLine){$('editHelp').textContent='Reconnect to send this edit.';return}
    const turns=source.messages.slice(0,i);
    if(temporary){
      if(!confirm('Replace this turn and all later replies?'))return;
      current.messages=turns;
      visibleFrom=Math.max(0,i-60);
    }else{
      const fork={...create(),model:source.model,folder:source.folder||'',title:text.slice(0,55),messages:structuredClone(turns)};
      changeConversation(fork);
      if(current!==fork)return;
    }
    $('editDialog').close();
    imageForChat=null;
    current.messages.push({role:'user',content:text});
    persist();generate();
  };
  $('editDialog').showModal();editor.focus();
}
$('editCancel').onclick=()=>$('editDialog').close();
$('editDialog').onclose=()=>{$('editText').value='';$('editForm').onsubmit=null};
function switchChat(){ $('model').value=normalizeModel(current.model);if(!$('model').value)$('model').value='auto';renderedCount=-1;visibleFrom=Math.max(0,current.messages.length-60);imageForChat=null;$('temp').setAttribute('aria-pressed',String(temporary));$('temp').textContent=temporary?'Exit temporary':'Temporary';$('temp').setAttribute('aria-label',temporary?'Exit temporary chat':'Start temporary chat');$('temporaryNote').hidden=!temporary;$('notice').textContent='';$('prompt').value=drafts.get(current.id)||'';$('draftStatus').textContent='';$('prompt').style.height='';if($('prompt').value)$('prompt').dispatchEvent(new Event('input'));attachment=null;showAttachment();render();history();setModel();if(mobile.matches||prefs.autoSidebar)setSidebar(false);$('prompt').focus() }
function newChat(temp=false){changeConversation(create(),temp)}
function markdown(parent,source){
  // Model HTML is disabled by the Markdown parser; KaTeX is rendered with trust off.
  if(!renderMarkdown){parent.textContent=source;parent.style.whiteSpace='pre-wrap';return;}
  parent.style.whiteSpace='';parent.innerHTML=renderMarkdown(source);
  for(const pre of parent.querySelectorAll('pre')){pre.tabIndex=0;pre.setAttribute('aria-label','Code block');}
}
$('messages').addEventListener('click',async e=>{
  const button=e.target.closest('[data-copy-code]');
  if(!button)return;
  const code=button.closest('.codebox')?.querySelector('code');
  if(!code)return;
  try{await navigator.clipboard.writeText(code.textContent);button.textContent='Copied';announce('Code copied.');}
  catch{$('notice').textContent='Clipboard unavailable.';}
});

// Keep the message list in place while streaming so selection and keyboard focus survive.
let renderedChat=null, renderedCount=-1, renderedRunning=null;
function render(){
  const root=$('messages'), viewport=$('scroll');
  const atBottom=viewport.scrollHeight-viewport.scrollTop-viewport.clientHeight<100;
  const changedChat=renderedChat!==current.id;
  const rebuild=changedChat||renderedCount!==current.messages.length||renderedRunning!==!!running;
  $('empty').hidden=!!current.messages.length;
  root.hidden=!current.messages.length;
  $('chatTitle').textContent=current.messages.length?current.title:'New chat';$('headerTitle').textContent=current.messages.length?current.title:'New chat';
  $('export').disabled=!current.messages.length||!!running;
  if(!rebuild){
    const last=current.messages.at(-1);
    if(last?.role==='assistant'&&running){
      const content=root.lastElementChild?.querySelector('.content');
      if(content){content.textContent=last.content||'Writing a response…';content.style.whiteSpace='pre-wrap';}
    }
    if(atBottom)viewport.scrollTop=viewport.scrollHeight;
    return;
  }
  root.replaceChildren();
  renderedChat=current.id;renderedCount=current.messages.length;renderedRunning=!!running;
  if(visibleFrom>0){const older=el('button','Load earlier messages','load-older');older.onclick=()=>{const previousHeight=viewport.scrollHeight;visibleFrom=Math.max(0,visibleFrom-60);renderedCount=-1;render();viewport.scrollTop+=viewport.scrollHeight-previousHeight;};root.append(older);}
  current.messages.slice(visibleFrom).forEach((m,index)=>{const i=index+visibleFrom;
    const row=el('article',undefined,'message '+m.role),content=el('div',undefined,'content');
    const who=el('div',m.role==='assistant'?'NGP AI':'You','who');
    if(m.role==='assistant'&&m.model&&m.model!=='Local response')who.append(el('span',m.model,'model-caption'));
    row.setAttribute('aria-label',(m.role==='assistant'?'Assistant':'Your')+' message '+(i+1));
    row.dataset.position=String(i);row.append(who);
    if(m.role==='assistant'){if(running&&i===current.messages.length-1){content.textContent=m.content||'Writing a response…';content.style.whiteSpace='pre-wrap';}else markdown(content,m.content||'Writing a response…');}
    else content.textContent=m.display||m.content;
    row.append(content);
    if(m.economy&&!running)row.append(el('p','Auto selected a lower-cost model to conserve free usage.','response-note'));
    if(m.jsonInvalid&&!running)row.append(el('p','The model did not produce a valid JSON object. Retry or use the workspace to correct it.','response-note'));
    if(m.provider&&!running)row.append(el('p',m.provider,'response-note'));
    if(m.incomplete&&!running)row.append(el('p','Response may be incomplete.','response-note'));
    if(m.sources?.length){const details=el('details',undefined,'sources');details.append(el('summary',(m.research||'Research')+' · '+m.sources.length+' sources'));const list=el('ol');for(const source of m.sources){const url=safeSourceURL(source.url);if(!url)continue;const item=el('li'),link=el('a',String(source.title||url).slice(0,180));link.href=url;link.target='_blank';link.rel='noopener noreferrer';item.append(link);list.append(item);}details.append(list);row.append(details);}
    if(!running){
      const actions=el('div',undefined,'actions');
      if(m.role==='assistant'&&m.content){
        const copy=el('button','Copy');copy.title='Copy response';copy.setAttribute('aria-label','Copy response');
        copy.onclick=async()=>{try{await navigator.clipboard.writeText(m.content);announce('Response copied.');copy.textContent='Copied'}catch{$('notice').textContent='Clipboard unavailable.'}};
        actions.append(copy);
        const extras=el('details',undefined,'message-menu');const summary=el('summary','More');summary.setAttribute('aria-label','More response actions');extras.append(summary);const extraActions=el('div',undefined,'message-menu-items');extras.append(extraActions);const branch=el('button','Branch chat');branch.onclick=()=>{if(temporary){$('notice').textContent='Temporary chats cannot be branched into saved chats.';return;}const fork={...create(),title:current.title+' (branch)',messages:structuredClone(current.messages.slice(0,i+1)),model:current.model,folder:current.folder||''};changeConversation(fork);if(current===fork)persist();};extraActions.append(branch);
        const connectShare=el('button','Share to Connect');connectShare.onclick=()=>shareToConnect(m.content);extraActions.append(connectShare);
        const work=el('button','Open workspace');work.onclick=()=>openWorkspace(m.content);extraActions.append(work);actions.append(extras);
        if('speechSynthesis' in window){const speak=el('button','Read aloud');speak.onclick=()=>readAloud(m.content,speak);extraActions.append(speak);}
        if(m.json){const save=el('button','Download JSON');save.onclick=()=>downloadFile('ngp-result.json',m.content,'application/json');actions.append(save);}
        if(i===current.messages.length-1){
          const verify=el('button','Check answer');verify.onclick=()=>{current.messages.push({role:'user',content:'Independently check your previous answer. Correct mistakes and identify uncertainty.',verify:true});persist();generate();};extraActions.append(verify);
          const regen=el('button','Retry');regen.title='Retry response';regen.setAttribute('aria-label','Retry response');
          regen.onclick=()=>generate(true);actions.append(regen);if(m.incomplete){const next=el('button','Continue response');next.onclick=()=>{current.messages.push({role:'user',content:'Continue from where you left off, without repeating the previous answer.'});persist();generate()};actions.append(next)}
        }
      }else if(m.role==='user'){
        const edit=el('button','Edit');edit.setAttribute('aria-label','Edit message');
        edit.onclick=()=>editMessage(i);
        actions.append(edit);
        if(i===current.messages.length-1){
          const retry=el('button','Retry');
          retry.onclick=()=>generate();actions.append(retry);
        }
      }
      if(actions.children.length)row.append(actions);
    }
    root.append(row);
  });
  if(atBottom||changedChat)viewport.scrollTop=viewport.scrollHeight;
}

function setModel(){current.model=normalizeModel($('model').value);$('modeNote').textContent=({auto:'Automatic model selection',economy:'Granite 4.0 Micro',fast:'GPT-OSS 20B',deep:'GPT-OSS 120B',balanced:'Gemma 4 26B',code:'GLM 4.7 Flash',expert:'Nemotron 120B',research:'Research',developer:'Developer'})[current.model];if(current.messages.length)persist()}
function showAttachment(){const box=$('attachment');box.replaceChildren();if(attachment){const b=el('button','Remove '+attachment.name);b.type='button';b.onclick=()=>{attachmentVersion++;attachment=null;showAttachment();$('attach').focus()};box.append(b)}}
async function generate(bypassCache=false){
  if(running)return;
  closeMatches();
  const chat=current, ctrl=new AbortController(), previousFocus=document.activeElement;
  if(!navigator.onLine){$('notice').textContent='You are offline. Reconnect to send a message.';return;}
  const original=bypassCache&&chat.messages.at(-1)?.role==='assistant'?chat.messages.pop():null;
  attachmentVersion++;
  running=ctrl;
  $('send').hidden=true;$('stop').hidden=false;$('model').disabled=true;
  $('newChat').disabled=true;$('temp').disabled=true;history();
  announce('Generating response.');
  if(previousFocus===$('send')||previousFocus?.closest('#messages'))$('stop').focus();
  $('notice').textContent='';
  const assistant={role:'assistant',content:''};
  chat.messages.push(assistant);render();
  let lastPaint=0, lastSave=Date.now(), ended=false, limited=false;
  const checkpoint=()=>{if(!temporary&&assistant.content){assistant.incomplete=true;write('ngp.chats',chats);}};
  try{
    const headers={'Content-Type':'application/json'};
    const key=accessKey();
    if(key)headers.Authorization='Bearer '+key;
    const historyData=compactHistory(chat.messages.slice(0,-1));
    const messages=historyData.recent;
    const memory=temporary?'':[(prefs.memory||''),historyData.recall?'Relevant earlier user messages:\n'+historyData.recall:''].filter(Boolean).join('\n').slice(0,2400);
    const useResearch=!chat.messages.at(-2)?.image&&($('researchToggle').checked||chat.model==='research'||!!prefs.autoTools&&/^(?:search (?:the web|online|for)|look up|research|find (?:sources|recent news))\b/i.test(messages.at(-1)?.content||''));
    const image=imageForChat?.chat===chat.id?imageForChat.data:undefined;
    if(chat.messages.at(-2)?.image&&!image)throw Error('Attach the image again to retry. Image bytes are not saved in history.');
    const requestBody={model:chat.model,instructions:[prefs.instructions,personalityInstructions[prefs.personality]].filter(Boolean).join('\n').slice(0,1200),memory,messages,research:useResearch,external:!image&&!!prefs.external,format:$('jsonMode').checked?'json':'text',verify:!!chat.messages.at(-2)?.verify,image};
    const cacheKey=!image&&!temporary&&prefs.cache&&!useResearch&&!requestBody.verify&&requestBody.format!=='json'?JSON.stringify(requestBody):null;
    const onFrame=frame=>{
      if(frame.error)throw Error(frame.error);
      if(frame.sources){assistant.sources=frame.sources;assistant.research=frame.research;}
      if(frame.text)assistant.content+=frame.text;
      if(frame.truncated)limited=true;
      if(frame.done)ended=true;
      if(frame.text&&!document.hidden&&Date.now()-lastPaint>160){render();lastPaint=Date.now()}
      if(frame.text&&Date.now()-lastSave>2500){checkpoint();lastSave=Date.now();}
    };
    const saved=!bypassCache&&cacheKey&&cache.get(cacheKey);
    if(saved&&Date.now()-saved.time<300000){
      Object.assign(assistant,saved.message,{provider:'Private session cache'});ended=true;
    }else{
      const maxParts=image||prefs.autoContinue===false||requestBody.format==='json'?1:3;
      for(let part=0;part<maxParts;part++){
        limited=false;ended=false;
        const payload=part===0?requestBody:{...requestBody,research:false,messages:[...messages.slice(-25),{role:'assistant',content:assistant.content.slice(-24000)},{role:'user',content:'Continue exactly where the previous reply stopped. Do not repeat previous text. Finish the answer.'}]};
        const response=await fetch('/api/chat',{method:'POST',headers,body:JSON.stringify(payload),signal:ctrl.signal});
        if(!response.ok){const err=await response.json().catch(()=>({}));throw Error(err.error||'Request failed ('+response.status+')');}
        if(!response.body)throw Error('Empty response stream.');
        assistant.model=response.headers.get('X-NGP-Model')||assistant.model||'';
        assistant.provider=response.headers.get('X-NGP-Provider')||assistant.provider||'Cloudflare';
        assistant.economy=assistant.economy||response.headers.get('X-NGP-Economy')==='1';
        const previousLength=assistant.content.length;
        await readSSE(response.body,onFrame);
        if(assistant.economy||!limited||!ended||assistant.content.length===previousLength||assistant.content.length>60000||ctrl.signal.aborted)break;
        if(part+1<maxParts){$('notice').textContent='Continuing response…';}
      }
      $('notice').textContent='';
      if(cacheKey&&ended&&!limited&&assistant.content&&assistant.content.length<20000&&requestBody.format!=='json'&&!requestBody.verify){
        if(cache.size>=12)cache.delete(cache.keys().next().value);
        cache.set(cacheKey,{time:Date.now(),message:structuredClone(assistant)});
      }
    }
    if(!assistant.content)throw Error('No answer was received. Try again.');
    if(image)imageForChat=null;
    assistant.incomplete=limited||!ended;
    if(requestBody.format==='json'){try{const value=JSON.parse(assistant.content);if(!value||Array.isArray(value)||typeof value!=='object')throw Error();assistant.json=true;}catch{assistant.jsonInvalid=true;}}
    if(assistant.incomplete)$('notice').textContent=limited?'The model reached its output limit. You can continue below.':'The stream ended without a completion signal. You can continue if needed.';
  }catch(e){
    if(e.name!=='AbortError')$('notice').textContent=e.message;
    else $('notice').textContent='Generation stopped.';
    if(!assistant.content){
      chat.messages.pop();
      if(original)chat.messages.push(original);
    }
    else assistant.incomplete=true;
  }finally{
    const restore=document.activeElement===$('stop');
    running=null;$('send').hidden=false;$('stop').hidden=true;$('model').disabled=false;
    $('newChat').disabled=false;$('temp').disabled=false;
    render();persist();void refreshStatus();
    if(!$('notice').textContent)announce('Response ready.');
    if(restore)$('prompt').focus();
  }
}

$('composer').onsubmit=e=>{e.preventDefault();if(running)return;if(readingFile){$('notice').textContent='Wait for the attachment to finish loading.';return}const v=$('prompt').value.trim();if(!v&&!attachment){if(current.messages.at(-1)?.role==='user')generate();return}const display=v+(attachment?'\n[Attached: '+attachment.name+']':''), content=(v||'Describe and analyze this attachment.')+(attachment&&!attachment.image?'\n\nAttached text file ('+attachment.name+'):\n'+attachment.text:'');if(content.length>24000){$('notice').textContent='Message is too large.';return}if(!current.messages.length)current.title=(v||attachment.name).slice(0,55);if(current.messages.at(-1)?.role==='user'&&!confirm('Replace the unanswered message?'))return;if(current.messages.at(-1)?.role==='user')current.messages.pop();imageForChat=attachment?.image?{chat:current.id,data:attachment.image}:null;current.messages.push({role:'user',content,display,image:!!imageForChat});$('prompt').value='';$('draftStatus').textContent='';rememberDrafts();$('prompt').style.height='';attachment=null;showAttachment();persist();render();generate()};
$('prompt').onkeydown=e=>{if(e.key==='Enter'&&!e.shiftKey&&!e.isComposing){e.preventDefault();$('composer').requestSubmit()}};$('prompt').oninput=()=>{updateDraftStatus();if($('folderFilter').value==='__drafts')history();$('prompt').style.height='auto';$('prompt').style.height=Math.min($('prompt').scrollHeight,180)+'px'};
$('stop').onclick=()=>running?.abort();$('newChat').onclick=()=>newChat();$('search').oninput=history;$('folderFilter').onchange=history;$('openSide').onclick=()=>setSidebar(!sidebarOpen,true);$('closeSide').onclick=()=>setSidebar(false,true);$('scrim').onclick=()=>setSidebar(false,true);mobile.addEventListener('change',()=>setSidebar(!mobile.matches));$('model').onchange=()=>{prefs.defaultModel=$('model').value;write('ngp.prefs',prefs);setModel();};$('temp').onclick=()=>{newChat(!temporary)};$('attach').onclick=()=>$('file').click();$('file').onchange=()=>{const file=$('file').files[0];$('file').value='';if(file)attachFile(file);};
async function attachFile(file){
  if(!file||running)return;
  const chatId=current.id,version=++attachmentVersion;
  readingFile=version;
  const outdated=()=>current.id!==chatId||running||attachmentVersion!==version;
  try{
    let text;
    if(['image/png','image/jpeg','image/webp'].includes(file.type)){
      if(file.size>4*1024*1024)throw Error('Images must be under 4 MB.');
      if(!confirm('Analyze this image with Cloudflare? The image will be sent to the model and not saved in chat history.'))return;
      const image=await prepareImage(file);if(outdated())return;
      attachment={name:file.name,image};showAttachment();$('notice').textContent='Image ready · Gemma vision';return;
    }
    if(/\.(pdf|docx|xlsx|pptx|odt|ods)$/i.test(file.name)){
      if(file.size>2*1024*1024)throw Error('Documents must be under 2 MB.');
      if(!confirm('Convert this document using Cloudflare? Its contents will be sent to the service.'))return;
      $('notice').textContent='Extracting document text…';
      const key=accessKey(),headers={'Content-Type':file.type||'application/octet-stream'};
      if(key)headers.Authorization='Bearer '+key;
      const res=await fetch('/api/document?name='+encodeURIComponent(file.name),{method:'POST',headers,body:file});
      const data=await res.json();
      if(!res.ok)throw Error(data.error||'Document conversion failed.');
      text=data.text;if(data.truncated)text+='\n[Document text truncated]';
    }else{
      if(file.size>20000)throw Error('Text files must be under 20 KB.');
      text=await file.text();if(text.includes('\0'))throw Error('Unsupported binary file.');
    }
    if(outdated())return;
    attachment={name:file.name,text:text.slice(0,20000)};showAttachment();$('notice').textContent='';
  }catch(e){if(!outdated())$('notice').textContent=e.message||'Could not read file.';}
  finally{if(readingFile===version)readingFile=0}
}
function usePrompt(text){
  const field=$('prompt');
  if(field.value.trim()&&field.value!==text&&!confirm('Replace your unsent draft?'))return;
  field.value=text;field.dispatchEvent(new Event('input'));field.focus();
}
document.querySelectorAll('[data-prompt]').forEach(b=>b.onclick=()=>usePrompt(b.dataset.prompt));
$('export').onclick=()=>{if(!current.messages.length)return;const data=new Blob([current.messages.map(m=>'## '+(m.role==='user'?'You':'NGP AI')+'\n\n'+m.content).join('\n\n')],{type:'text/markdown'}),url=URL.createObjectURL(data),a=el('a');a.href=url;a.download='ngp-conversation.md';a.click();setTimeout(()=>URL.revokeObjectURL(url),1000)};
function theme(){document.body.dataset.accent=['neutral','blue','rose','green'].includes(prefs.accent)?prefs.accent:'neutral';document.body.classList.toggle('comfortable',prefs.density==='comfortable');document.body.classList.toggle('light',prefs.theme==='light'||(prefs.theme==='system'&&systemTheme.matches));document.body.classList.toggle('large-text',!!prefs.largeText);document.body.classList.toggle('high-contrast',!!prefs.contrast)}systemTheme.addEventListener('change',theme);$('settings').onclick=()=>{$('theme').value=prefs.theme||'system';$('density').value=prefs.density||'compact';$('accent').value=prefs.accent||'neutral';$('autoSidebar').checked=!!prefs.autoSidebar;$('personality').value=prefs.personality||'default';$('autoTools').checked=!!prefs.autoTools;$('instructions').value=prefs.instructions||'';$('memory').value=prefs.memory||'';$('autoContinue').checked=prefs.autoContinue!==false;$('privateCache').checked=!!prefs.cache;$('external').checked=!!prefs.external;$('largeText').checked=!!prefs.largeText;$('contrast').checked=!!prefs.contrast;$('access').value=accessKey()||'';$('prefs').showModal();refreshStatus()};$('prefs').onclose=()=>{prefs={...prefs,theme:$('theme').value,density:$('density').value,accent:$('accent').value,autoSidebar:$('autoSidebar').checked,personality:$('personality').value,autoTools:$('autoTools').checked,instructions:$('instructions').value,memory:$('memory').value,autoContinue:$('autoContinue').checked,cache:$('privateCache').checked,external:$('external').checked,largeText:$('largeText').checked,contrast:$('contrast').checked};if(!prefs.cache)cache.clear();write('ngp.prefs',prefs);if(accessKey()!==$('access').value)cache.clear();setAccessKey($('access').value);theme();refreshStatus()};$('density').onchange=()=>{prefs.density=$('density').value;theme()};$('accent').onchange=()=>{prefs.accent=$('accent').value;theme()};$('theme').onchange=()=>{prefs.theme=$('theme').value;theme()};$('largeText').onchange=()=>{prefs.largeText=$('largeText').checked;theme()};$('contrast').onchange=()=>{prefs.contrast=$('contrast').checked;theme()};$('clear').onclick=()=>{if(!running&&confirm('Permanently remove all saved conversations from this browser?')){if(!write('ngp.chats',[]))return;chats=[];drafts.clear();rememberDrafts();cache.clear();if(!temporary)changeConversation(create(),false,true)}};document.addEventListener('keydown',e=>{if(document.querySelector('dialog[open]'))return;if(e.key==='Escape'&&mobile.matches&&sidebarOpen){e.preventDefault();setSidebar(false,true)}if((e.ctrlKey||e.metaKey)&&e.shiftKey&&e.key.toLowerCase()==='o'){e.preventDefault();newChat()}});theme();setSidebar(!mobile.matches&&!prefs.autoSidebar);restoreTab();$('prompt').blur();refreshStatus(true);
async function refreshStatus(initial=false){
  const requestId=++usageRequest;
  try{
    const key=accessKey();
    const res=await fetch('/api/status',{signal:AbortSignal.timeout(10000),headers:key?{Authorization:'Bearer '+key}:{}});
    if(!res.ok)throw Error();
    const s=await res.json();if(requestId!==usageRequest)return;
    updateUsageCorner(s.usage,s.locked);
    $('releaseStatus').textContent=s.version?'Server v'+s.version:'Server online';$('providerStatus').textContent='Configured providers: '+(s.providers||['Cloudflare']).join(', ')+' · Lookup: '+(s.research||'Unavailable');$('hubAccount').textContent=s.account?'Signed in as @'+s.account.username:s.hubEnabled?'NGP Hub account not linked':'NGP Hub account linking unavailable';$('hubLogin').hidden=!s.hubEnabled||!!s.account;$('hubLogout').hidden=!s.account;$('syncState').textContent=s.sync?(s.syncScope==='account'?'Your account’s encrypted backup is available.':'Private workspace encrypted backup available.'):'Sign in with NGP Hub or enter the private workspace key.';$('syncUpload').disabled=!s.sync;$('syncRestore').disabled=!s.sync;$('adminOpen').disabled=!(s.admin??s.sync);
    $('usageStatus').textContent=s.usage
      ?Math.max(0,Math.round(100*(1-s.usage.reserved/s.usage.limit)))+'% of estimated workspace budget remaining. Resets daily at '+new Date(s.usage.reset).toLocaleTimeString([],{hour:'numeric',minute:'2-digit'})+' local time.'
      :s.locked?'Enter your access key to view the budget.':'Usage estimate unavailable.';
    if(initial&&!s.ready)$('notice').textContent='AI or usage protection is not configured.';
    else if(initial&&s.locked&&!key)$('notice').textContent='This workspace requires an access key. Open Settings.';
    // A Control Center link asks for the existing admin view, not a new credential.
    if(initial&&new URLSearchParams(location.search).get('admin')==='1'){
      const url=new URL(location.href);url.searchParams.delete('admin');history.replaceState(null,'',url.pathname+url.search+url.hash);
      if(s.admin===true)$('adminOpen').click();
      else{
        if(!$('prefs').open)$('settings').click();
        const details=$('adminOpen').closest('details');if(details)details.open=true;
        $('notice').textContent='Enter your existing workspace access key in Settings to open administration.';
      }
    }
  }catch{if(requestId!==usageRequest)return;$('releaseStatus').textContent='Server unreachable';$('providerStatus').textContent='Provider status unavailable.';updateUsageCorner(null,false);$('usageStatus').textContent='Backend status unavailable.';if(initial)$('notice').textContent='Cloud backend unavailable. Saved chats are still available.';}
}

window.addEventListener('pagehide',()=>{rememberDrafts();running?.abort()});
document.addEventListener('visibilitychange',()=>{if(document.hidden)rememberDrafts()});
window.addEventListener('offline',()=>{$('notice').textContent='You are offline. Saved chats are still available.';});
window.addEventListener('online',()=>{if($('notice').textContent.startsWith('You are offline'))$('notice').textContent='';refreshStatus();});

function openWorkspace(text){
  $('workText').value=text;$('workPreview').hidden=true;$('workPreview').srcdoc='';$('workDialog').showModal();
}
$('workDownload').onclick=()=>downloadFile('ngp-workspace.md',$('workText').value,'text/markdown');
$('workCopy').onclick=async()=>{try{await navigator.clipboard.writeText($('workText').value);announce('Workspace copied.');}catch{$('notice').textContent='Clipboard unavailable.';}};
$('workRender').onclick=()=>{
  const code=$('workText').value.match(/\x60\x60\x60html\s*\n([\s\S]*?)\x60\x60\x60/i)?.[1]||$('workText').value;
  $('workPreview').srcdoc=previewHTML(code);$('workPreview').hidden=false;
};
$('workText').addEventListener('input',()=>{if(!$('workPreview').hidden)$('workRender').click();});$('workDialog').onclose=()=>{$('workPreview').srcdoc='';$('workPreview').hidden=true;};
$('backup').onclick=()=>downloadFile('ngp-backup.json',JSON.stringify({format:'ngp-workspace-1',chats,memory:$('memory').value},null,2),'application/json');
$('importBackup').onclick=()=>$('backupFile').click();
$('backupFile').onchange=async()=>{
  const file=$('backupFile').files[0];$('backupFile').value='';if(!file||running)return;
  try{if(file.size>4*1024*1024)throw Error('Backup is too large.');const data=normalizeBackup(JSON.parse(await file.text()),cloudModes);
    const result=restoreBackup(data);if(result)announce(result);
  }catch(e){alert(e.message);}
};

function restoreBackup(data){
  if(running)throw Error('Finish the current response before importing.');
  const added=newConversations(chats,data.chats);
  const duplicateCount=data.chats.length-added.length;
  if(added.length){
    if(!confirm('Import '+added.length+' new conversations? Your existing chats will be kept.'))return;
    const merged=[...added,...chats];
    if(!write('ngp.chats',merged))throw Error('Could not save this backup. Existing chats are unchanged.');
    chats=merged;
    history();
  }
  if(data.memory&&data.memory!==$('memory').value&&confirm('Replace your saved memory with the backup copy?'))$('memory').value=data.memory;
  return 'Added '+added.length+' chats. Skipped '+duplicateCount+' duplicates.';
}
function authHeaders(){const key=$('access').value||accessKey();return key?{Authorization:'Bearer '+key}:{};}
async function syncRequest(method='GET',data){
  const response=await fetch('/api/sync',{method,headers:{...authHeaders(),...(data?{'Content-Type':'application/json'}:{})},body:data?JSON.stringify(data):undefined});
  const result=await response.json();
  if(!response.ok)throw Error(response.status===409?'Another device changed the backup. Reload it before uploading.':result.error||'Sync unavailable.');
  return result;
}
async function syncAction(restore){
  if(running)return;
  const pass=$('syncPass').value;
  $('syncUpload').disabled=true;$('syncRestore').disabled=true;
  try{
    const previous=await syncRequest();
    if(restore){
      if(!previous.revision)throw Error('No cloud backup exists.');
      const plain=await decryptBackup(previous,pass);
      const data=normalizeBackup(plain,cloudModes);
      const result=restoreBackup(data);if(result)$('syncState').textContent=result;
    }else{
      if(previous.revision&&!confirm('Replace the existing encrypted cloud backup with this browser’s saved chats?'))return;
      if(previous.revision)await decryptBackup(previous,pass);
      const encrypted=await encryptBackup({format:'ngp-workspace-1',chats,memory:$('memory').value},pass);
      const result=await syncRequest('POST',{...encrypted,revision:previous.revision||0});
      $('syncState').textContent='Encrypted backup saved · revision '+result.revision;
    }
  }catch(e){$('syncState').textContent=e.message;}finally{$('syncPass').value='';$('syncUpload').disabled=false;$('syncRestore').disabled=false;}
}
$('syncUpload').onclick=()=>syncAction(false);
$('syncRestore').onclick=()=>syncAction(true);
$('adminOpen').onclick=async()=>{
  try{const response=await fetch('/api/admin',{headers:authHeaders()});const data=await response.json();if(!response.ok)throw Error(data.error||'Admin unavailable.');
    $('adminVersion').textContent=data.version;$('adminUsage').textContent=data.usage.reserved+' / '+data.usage.limit+' estimated neurons';
    $('adminRequests').textContent=String(data.usage.requests||0);$('adminProviders').textContent=data.providerHealth?.map(p=>p.name+' ('+p.state+')').join(', ')||data.providers.join(', ');$('adminReset').textContent=new Date(data.usage.reset).toLocaleString();$('adminDialog').showModal();
  }catch(e){$('syncState').textContent=e.message;}
};

// The shell can reopen offline; inference always requires a network connection.
try{if(location.protocol==='https:')navigator.serviceWorker?.register('/sw.js').catch(()=>{})}catch{}

async function prepareImage(file){
  const bitmap=await createImageBitmap(file);
  try{
    if(bitmap.width*bitmap.height>24000000)throw Error('Image is too large. Resize it before uploading.');
    const scale=Math.min(1,1280/Math.max(bitmap.width,bitmap.height));
    const canvas=document.createElement('canvas');canvas.width=Math.max(1,Math.round(bitmap.width*scale));canvas.height=Math.max(1,Math.round(bitmap.height*scale));
    const ctx=canvas.getContext('2d');ctx.fillStyle='#fff';ctx.fillRect(0,0,canvas.width,canvas.height);ctx.drawImage(bitmap,0,0,canvas.width,canvas.height);
    let data=canvas.toDataURL('image/jpeg',.8);
    if(data.length>600000)data=canvas.toDataURL('image/jpeg',.55);
    if(data.length>600000)throw Error('Image is too complex. Resize it before uploading.');
    return data;
  }finally{bitmap.close();}
}
const composer=$('composer');
composer.addEventListener('dragover',e=>{if(e.dataTransfer.types.includes('Files')){e.preventDefault();$('dropHint').hidden=false;composer.classList.add('dragging');}});
composer.addEventListener('dragleave',e=>{if(!composer.contains(e.relatedTarget)){$('dropHint').hidden=true;composer.classList.remove('dragging');}});
composer.addEventListener('drop',e=>{e.preventDefault();$('dropHint').hidden=true;composer.classList.remove('dragging');const file=e.dataTransfer.files[0];if(file)attachFile(file);});
$('prompt').addEventListener('paste',e=>{const image=Array.from(e.clipboardData?.files||[]).find(f=>f.type.startsWith('image/'));if(image){e.preventDefault();attachFile(image);}});
const Speech=window.SpeechRecognition||window.webkitSpeechRecognition;
$('voiceInput').hidden=!Speech;
$('voiceInput').onclick=()=>{
  if(recognition){recognition.stop();return;}
  if(!confirm('Use browser speech recognition? Your browser may send audio to its speech service.'))return;
  const r=new Speech();recognition=r;r.lang=navigator.language||'en-US';r.interimResults=false;
  $('voiceInput').setAttribute('aria-pressed','true');
  r.onresult=e=>{if(recognition!==r)return;const words=Array.from(e.results).map(x=>x[0].transcript).join(' ');$('prompt').value=[$('prompt').value,words].filter(Boolean).join(' ');$('prompt').dispatchEvent(new Event('input'));};
  r.onerror=()=>{if(recognition!==r)return;$('notice').textContent='Speech recognition unavailable or permission denied.';};
  r.onend=()=>{if(recognition!==r)return;recognition=null;$('voiceInput').setAttribute('aria-pressed','false');};
  try{r.start();}catch{r.onend();}
};
function readAloud(text,button){
  if(reading){speechSynthesis.cancel();reading=false;return;}
  const utterance=new SpeechSynthesisUtterance(text.slice(0,12000));utterance.lang=navigator.language||'en-US';reading=true;button.textContent='Stop reading';
  const end=()=>{reading=false;button.textContent='Read aloud';};utterance.onend=end;utterance.onerror=end;speechSynthesis.speak(utterance);
}
function shareConversation(){
  if(temporary||!current.messages.length){$('notice').textContent='Open a saved conversation to share.';return;}
  const text=current.messages.map(m=>(m.role==='user'?'You':'NGP AI')+'\n'+m.content).join('\n\n');
  if(!confirm('Share the full conversation? Check it for private information first.'))return;
  if(navigator.share)navigator.share({title:current.title,text}).catch(()=>{});
  else downloadFile('ngp-shared-chat.md',text,'text/markdown');
}
function renderPromptLibrary(){
  const root=$('promptResults');root.replaceChildren();const prompts=Array.isArray(prefs.prompts)?prefs.prompts:[];
  prompts.forEach((item,i)=>{const row=el('div',undefined,'prompt-row'),use=el('button',item.name),remove=el('button','Remove');use.onclick=()=>{$('promptLibrary').close();usePrompt(item.text);};remove.onclick=()=>{if(confirm('Remove this saved prompt?')){prefs.prompts.splice(i,1);write('ngp.prefs',prefs);renderPromptLibrary();}};row.append(use,remove);root.append(row);});
}
$('savePrompt').onclick=()=>{const name=$('promptName').value.trim(),text=$('promptText').value.trim();if(!name||!text)return;const items=Array.isArray(prefs.prompts)?prefs.prompts:[];if(items.length>=30){alert('Remove an older prompt before adding another.');return;}prefs.prompts=[...items,{name,text}];write('ngp.prefs',prefs);$('promptName').value='';$('promptText').value='';renderPromptLibrary();};
function openPromptLibrary(){$('promptText').value=$('prompt').value;renderPromptLibrary();$('promptLibrary').showModal();}
function paletteCommands(){
  return [
    ['New chat',()=>newChat()],['Temporary chat',()=>newChat(true)],['Settings',()=>$('settings').click()],['Saved prompts',openPromptLibrary],['Share conversation',shareConversation],['Toggle sidebar',()=>setSidebar(!sidebarOpen)],['Developer mode',()=>{$('model').value='developer';setModel();}],['Research mode',()=>{$('model').value='research';setModel();}],['Smart mode',()=>{$('model').value='auto';setModel();}],
    ...chats.slice(0,100).map(c=>[c.title,()=>{changeConversation(c);}])
  ];
}
function renderCommands(){
  const q=$('commandSearch').value.trim().toLowerCase(),root=$('commandResults');root.replaceChildren();
  for(const [name,action] of paletteCommands().filter(x=>x[0].toLowerCase().includes(q)).slice(0,12)){const b=el('button',name);b.onclick=()=>{$('palette').close();if(!running)action();};root.append(b);}
}
function openPalette(){if(running||document.querySelector('dialog[open]'))return;$('commandSearch').value='';renderCommands();$('palette').showModal();$('commandSearch').focus();}
$('paletteOpen').onclick=openPalette;$('commandSearch').oninput=renderCommands;$('commandSearch').onkeydown=e=>{if(e.key==='Enter'){e.preventDefault();$('commandResults').querySelector('button')?.click();}};
document.addEventListener('keydown',e=>{if((e.ctrlKey||e.metaKey)&&e.key.toLowerCase()==='k'){e.preventDefault();openPalette();}});

$('hubLogin').onclick=()=>{if(running)return;if((temporary||attachment)&&!confirm('Sign in now? Temporary messages and attached files will be lost.'))return;location.assign('/api/oauth/ngp/start');};
$('hubLogout').onclick=async()=>{try{const response=await fetch('/api/oauth/ngp/logout',{method:'POST'});if(!response.ok)throw Error('Could not sign out.');cache.clear();await refreshStatus();}catch(e){$('hubAccount').textContent=e.message;}};
const hubResult=new URL(location.href).searchParams.get('ngp');
if(hubResult){const clean=new URL(location.href);clean.searchParams.delete('ngp');window.history.replaceState(null,'',clean.href);$('notice').textContent=hubResult==='linked'?'NGP Hub account linked. Open Settings to manage your encrypted backup.':'NGP Hub sign-in was not completed. Try again from Settings.';}

function updateUsageCorner(usage,locked){
  const button=$('usageCorner'),fill=$('usageFill'),label=$('usagePercent');
  const valid=usage&&Number.isFinite(usage.limit)&&usage.limit>0&&Number.isFinite(usage.reserved)&&usage.reserved>=0;
  if(!valid){label.textContent='—';fill.style.width='0%';button.dataset.level='unknown';button.title=locked?'Enter the workspace key to view shared usage':'Shared usage unavailable';button.setAttribute('aria-label',button.title);return;}
  const percent=Math.max(0,Math.min(100,100*(1-usage.reserved/usage.limit)));
  const display=percent>0&&percent<1?'<1%':Math.floor(percent)+'%';
  label.textContent=display;fill.style.width=percent+'%';button.dataset.level=percent<=10?'critical':percent<=25?'low':'normal';
  const reset=new Date(usage.reset);
  button.title='Site-wide estimated daily AI allowance: '+Math.round(usage.reserved).toLocaleString()+' / '+usage.limit.toLocaleString()+' neurons used'+(Number.isFinite(reset.getTime())?' · Resets '+reset.toLocaleString():'');
  button.setAttribute('aria-label','Site-wide daily AI allowance: '+display+' remaining. Click for details.');
}
$('usageCorner').onclick=()=>{
  if($('prefs').open)return;
  $('settings').click();
  const details=$('usageStatus').closest('details');
  if(details)details.open=true;
  $('usageStatus').scrollIntoView({block:'nearest'});
};
// A single low-frequency poll while visible; no model inference is involved.
setInterval(()=>{if(!document.hidden&&navigator.onLine)void refreshStatus();},60000);
document.addEventListener('visibilitychange',()=>{if(!document.hidden&&navigator.onLine)void refreshStatus();});

function shareToConnect(text){
  if(temporary){$('notice').textContent='Temporary chat responses are not shared through Connect.';return;}
  if(text.length>2000){if(confirm('Connect messages are limited to 2,000 characters. Download this response instead?'))downloadFile('ngp-response.md',text,'text/markdown');return;}
  if(!confirm('Share this response as an unsent draft with NGP Connect? Review the contents first.'))return;
  const target=window.open('https://chat.nicholasgp.lol/?from=ngp-ai','_blank');
  if(!target){$('notice').textContent='Popup blocked. Copy the answer into Connect.';return;}
  let sent=false;const origin='https://chat.nicholasgp.lol';
  const cleanup=()=>{clearTimeout(timer);window.removeEventListener('message',receive);};
  const receive=e=>{
    if(e.origin!==origin||e.source!==target)return;
    if(e.data?.type==='ngp-connect-ready'&&!sent){sent=true;target.postMessage({type:'ngp-ai-draft',text},origin);}
    if(e.data?.type==='ngp-ai-received'&&sent){cleanup();$('notice').textContent='Draft received in Connect. Choose a conversation and insert it from Composer options.';}
  };
  const timer=setTimeout(()=>{cleanup();$('notice').textContent='Connect draft transfer was not confirmed. Copy manually if needed.';},12000);
  window.addEventListener('message',receive);
}
