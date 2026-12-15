let renderMarkdown=null;
import('./vendor/format.js').then(m=>{renderMarkdown=m.renderMarkdown;if(current){renderedCount=-1;render();}}).catch(()=>{});
import {readSSE} from './stream.js';
import {cpuStatus,setCPUEnabled} from './cpu-safety.js';
import {isLocal,localModes,generateLocal,releaseLocal,probeGPU} from './local-chat.js';
const $=id=>document.getElementById(id), read=(key,fallback)=>{try{return JSON.parse(localStorage.getItem(key))??fallback}catch{return fallback}}, write=(key,value)=>{try{localStorage.setItem(key,JSON.stringify(value))}catch{$('notice').textContent='Browser storage is full; changes may not persist.'}};
let chats=read('ngp.chats',[]), prefs=read('ngp.prefs',{theme:'system',instructions:''}), current=null, temporary=false, running=null, attachment=null;
const create=()=>({id:crypto.randomUUID(),title:'New conversation',messages:[],model:isLocal(prefs.defaultModel)?'auto':prefs.defaultModel||'auto',updated:Date.now()});
const el=(tag,text,cls)=>{const n=document.createElement(tag);if(text!==undefined)n.textContent=text;if(cls)n.className=cls;return n};
function persist(){if(!temporary&&current&&!current.messages.length){chats=chats.filter(c=>c.id!==current.id);write('ngp.chats',chats)}if(!temporary&&current?.messages.length){current.updated=Date.now();const i=chats.findIndex(c=>c.id===current.id);if(i<0)chats.unshift(current);else chats[i]=current;write('ngp.chats',chats)} history()}
const mobile=matchMedia('(max-width: 760px)');
const systemTheme=matchMedia('(prefers-color-scheme: light)');
let sidebarOpen=!mobile.matches;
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
  const matches=[...chats].sort((a,b)=>b.updated-a.updated).filter(c=>!q||(c.title+' '+c.messages.map(m=>m.content).join(' ')).toLowerCase().includes(q));
  if(!matches.length){root.append(el('li',q?'No matching chats.':'No saved chats yet.','history-empty'));return}
  for(const c of matches){
    const row=el('li',undefined,'chatrow'+(c.id===current?.id?' active':''));
    const name=el('button',c.title,'name'),more=el('button','…','more');more.title='Chat options';
    name.title=c.title;name.dataset.chat=c.id;name.dataset.action='open';
    if(c.id===current?.id&&!temporary)name.setAttribute('aria-current','true');
    name.disabled=!!running;more.disabled=!!running;
    name.onclick=()=>{if(running)return;temporary=false;current=c;switchChat()};
    more.dataset.chat=c.id;more.dataset.action='options';
    more.setAttribute('aria-label','Options for '+c.title);
    more.onclick=()=>{
      if(running)return;
      $('chatName').value=c.title;
      $('chatOptions').showModal();
      $('renameChat').onclick=()=>{
        const n=$('chatName').value.trim();
        if(!n){$('chatName').focus();return}
        c.title=n.slice(0,90);write('ngp.chats',chats);$('chatOptions').close();if(c.id===current.id)render();history();announce('Chat renamed.');
      };
      $('deleteChat').onclick=()=>{
        if(!confirm('Delete "'+c.title+'"?'))return;
        $('chatOptions').close();chats=chats.filter(x=>x.id!==c.id);write('ngp.chats',chats);
        if(current.id===c.id)newChat();else{history();$('search').focus()}
        announce('Chat deleted.');
      };
    };
    row.append(name,more);root.append(row);
    if(c.id===focusId)(focusAction==='open'?name:more).focus();
  }
}

function switchChat(){ $('model').value=current.model==='local-cpu'&&!cpuStatus().allowed?'auto':current.model||'auto';if(!$('model').value)$('model').value='auto';renderedCount=-1;$('temp').setAttribute('aria-pressed',String(temporary));$('temp').textContent=temporary?'Exit temporary chat':'Temporary chat';$('temporaryNote').hidden=!temporary;$('notice').textContent='';$('prompt').value='';attachment=null;showAttachment();render();history();setModel();if(mobile.matches)setSidebar(false);$('prompt').focus() }
function newChat(temp=false){if(running)return;temporary=temp;current=create();switchChat()}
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
  current.messages.forEach((m,i)=>{
    const row=el('article',undefined,'message '+m.role),content=el('div',undefined,'content');
    const who=el('div',m.role==='assistant'?'NGP AI':'You','who');
    if(m.role==='assistant'&&m.model&&m.model!=='Local response')who.append(el('span',m.model,'model-caption'));
    row.setAttribute('aria-label',(m.role==='assistant'?'Assistant':'Your')+' message '+(i+1));
    row.append(who);
    if(m.role==='assistant'){if(running&&i===current.messages.length-1){content.textContent=m.content||'Writing a response…';content.style.whiteSpace='pre-wrap';}else markdown(content,m.content||'Writing a response…');}
    else content.textContent=m.display||m.content;
    row.append(content);
    if(m.economy&&!running)row.append(el('p','Auto selected the economy model to conserve free usage.','response-note'));
    if(m.incomplete&&!running)row.append(el('p','Response may be incomplete.','response-note'));
    if(!running){
      const actions=el('div',undefined,'actions');
      if(m.role==='assistant'&&m.content){
        const copy=el('button','Copy response');
        copy.onclick=async()=>{try{await navigator.clipboard.writeText(m.content);announce('Response copied.');copy.textContent='Copied'}catch{$('notice').textContent='Clipboard unavailable.'}};
        actions.append(copy);
        if(i===current.messages.length-1){
          const regen=el('button','Retry response');
          regen.onclick=()=>{current.messages.pop();generate()};actions.append(regen);if(m.incomplete){const next=el('button','Continue response');next.onclick=()=>{current.messages.push({role:'user',content:'Continue from where you left off, without repeating the previous answer.'});persist();generate()};actions.append(next)}
        }
      }else if(m.role==='user'){
        const edit=el('button','Edit message');
        edit.onclick=()=>{
          if(i<current.messages.length-1&&!confirm('Editing this message will remove the replies after it. Continue?'))return;
          $('prompt').value=m.content;current.messages=current.messages.slice(0,i);
          renderedCount=-1;render();persist();$('prompt').focus();
        };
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

function setModel(){current.model=$('model').value;if(!isLocal(current.model))releaseLocal();$('localNote').hidden=!isLocal(current.model);$('localNote').textContent=current.model==='local-cpu'?'Experimental CPU inference · Short replies only. No cloud quota.':'On-device AI · No cloud quota. Model download required.';$('modeNote').textContent=isLocal(current.model)?localModes[current.model].name:current.model==='auto'?'Auto model selection':current.model==='deep'?'GPT-OSS 120B':current.model==='economy'?'Granite 4.0 Micro':'GPT-OSS 20B';if(current.messages.length)persist()}
function showAttachment(){const box=$('attachment');box.replaceChildren();if(attachment){const b=el('button','Remove '+attachment.name);b.type='button';b.onclick=()=>{attachment=null;showAttachment();$('attach').focus()};box.append(b)}}
async function generate(){
  if(running)return;
  const chat=current, ctrl=new AbortController(), previousFocus=document.activeElement;
  if(!navigator.onLine&&!isLocal(chat.model)){$('notice').textContent='You are offline. Reconnect or use a downloaded local model.';return;}
  running=ctrl;
  $('send').hidden=true;$('stop').hidden=false;$('model').disabled=true;
  $('newChat').disabled=true;$('temp').disabled=true;history();
  announce('Generating response.');
  if(previousFocus===$('send')||previousFocus?.closest('#messages'))$('stop').focus();
  $('notice').textContent='';
  const assistant={role:'assistant',content:''};
  chat.messages.push(assistant);render();
  let lastPaint=0, ended=false, limited=false;
  try{
    const headers={'Content-Type':'application/json'};
    const key=sessionStorage.getItem('ngp.access');
    if(key)headers.Authorization='Bearer '+key;
    const messages=chat.messages.slice(0,-1).filter(m=>m.content).slice(-30).map(({role,content})=>({role,content:role==='assistant'&&content.length>24000?content.slice(-24000):content}));
    // Keep recent context, but avoid using the free allowance on huge old threads.
    while(messages.reduce((n,m)=>n+m.content.length,0)>64000&&messages.length>1)messages.shift();
    while(messages[0]?.role==='assistant'&&messages.length>1)messages.shift();
    const onFrame=frame=>{
      if(frame.error)throw Error(frame.error);
      if(frame.text)assistant.content+=frame.text;
      if(frame.truncated)limited=true;
      if(frame.done)ended=true;
      if(frame.text&&Date.now()-lastPaint>160){render();lastPaint=Date.now()}
    };
    if(isLocal(chat.model)){
      assistant.model=localModes[chat.model].name;
      await generateLocal(chat.model,messages,prefs.instructions||'',ctrl.signal,onFrame,message=>{$('notice').textContent=message;},name=>{assistant.model=name;});
    }else{
      const response=await fetch('/api/chat',{method:'POST',headers,body:JSON.stringify({model:chat.model,instructions:prefs.instructions,messages}),signal:ctrl.signal});
      if(!response.ok){
        const err=await response.json().catch(()=>({}));
        throw Error((err.error||'Request failed ('+response.status+')')+(response.status===429?' Try an on-device model from the model menu; it has no cloud inference quota.':''));
      }
      if(!response.body)throw Error('Empty response stream.');
      assistant.model=response.headers.get('X-NGP-Model')||'';
      assistant.economy=response.headers.get('X-NGP-Economy')==='1';
      await readSSE(response.body,onFrame);
    }
    if(!assistant.content)throw Error('No answer was received. Try again.');
    assistant.incomplete=limited||!ended;
    if(assistant.incomplete)$('notice').textContent=limited?'The model reached its output limit. You can continue below.':'The stream ended without a completion signal. You can continue if needed.';
  }catch(e){
    if(e.name!=='AbortError')$('notice').textContent=e.message;
    else $('notice').textContent='Generation stopped.';
    if(!assistant.content)chat.messages.pop();
    else assistant.incomplete=true;
  }finally{
    const restore=document.activeElement===$('stop');
    running=null;$('send').hidden=false;$('stop').hidden=true;$('model').disabled=false;
    $('newChat').disabled=false;$('temp').disabled=false;
    render();persist();
    if(!$('notice').textContent)announce('Response ready.');
    if(restore)$('prompt').focus();
  }
}

$('composer').onsubmit=e=>{e.preventDefault();if(running)return;const v=$('prompt').value.trim();if(!v&&!attachment){if(current.messages.at(-1)?.role==='user')generate();return}const display=v+(attachment?'\n[Attached: '+attachment.name+']':''), content=v+(attachment?'\n\nAttached text file ('+attachment.name+'):\n'+attachment.text:'');if(content.length>24000){$('notice').textContent='Message is too large.';return}if(!current.messages.length)current.title=(v||attachment.name).slice(0,55);if(current.messages.at(-1)?.role==='user'&&!confirm('Replace the unanswered message?'))return;if(current.messages.at(-1)?.role==='user')current.messages.pop();current.messages.push({role:'user',content,display});$('prompt').value='';$('prompt').style.height='';attachment=null;showAttachment();persist();generate()};
$('prompt').onkeydown=e=>{if(e.key==='Enter'&&!e.shiftKey&&!e.isComposing){e.preventDefault();$('composer').requestSubmit()}};$('prompt').oninput=()=>{$('prompt').style.height='auto';$('prompt').style.height=Math.min($('prompt').scrollHeight,180)+'px'};
$('stop').onclick=()=>running?.abort();$('newChat').onclick=()=>newChat();$('search').oninput=history;$('openSide').onclick=()=>setSidebar(!sidebarOpen,true);$('closeSide').onclick=()=>setSidebar(false,true);$('scrim').onclick=()=>setSidebar(false,true);mobile.addEventListener('change',()=>setSidebar(!mobile.matches));$('model').onchange=()=>{prefs.defaultModel=$('model').value;if(isLocal(prefs.defaultModel))prefs.defaultModel='auto';write('ngp.prefs',prefs);setModel();if(isLocal(current.model))checkDevice();};$('temp').onclick=()=>{if(temporary&&current.messages.length&&!confirm('Leave this temporary chat? It will not be saved.'))return;newChat(!temporary)};$('attach').onclick=()=>$('file').click();$('file').onchange=async()=>{const f=$('file').files[0];$('file').value='';if(!f)return;if(f.size>20000){$('notice').textContent='Text attachments must be under 20 KB.';return}try{const text=await f.text();if(text.includes('\0'))throw Error('Binary file');attachment={name:f.name,text};showAttachment()}catch{$('notice').textContent='Could not read the file as text.';}};document.querySelectorAll('[data-prompt]').forEach(b=>b.onclick=()=>{$('prompt').value=b.dataset.prompt;$('prompt').focus()});
$('export').onclick=()=>{if(!current.messages.length)return;const data=new Blob([current.messages.map(m=>'## '+(m.role==='user'?'You':'NGP AI')+'\n\n'+m.content).join('\n\n')],{type:'text/markdown'}),url=URL.createObjectURL(data),a=el('a');a.href=url;a.download='ngp-conversation.md';a.click();setTimeout(()=>URL.revokeObjectURL(url),1000)};
function theme(){document.body.classList.toggle('light',prefs.theme==='light'||(prefs.theme==='system'&&systemTheme.matches));document.body.classList.toggle('large-text',!!prefs.largeText);document.body.classList.toggle('high-contrast',!!prefs.contrast)}systemTheme.addEventListener('change',theme);$('settings').onclick=()=>{$('theme').value=prefs.theme||'system';$('instructions').value=prefs.instructions||'';$('largeText').checked=!!prefs.largeText;$('contrast').checked=!!prefs.contrast;$('access').value=sessionStorage.getItem('ngp.access')||'';$('prefs').showModal();refreshStatus();checkDevice()};$('prefs').onclose=()=>{prefs={...prefs,theme:$('theme').value,instructions:$('instructions').value,largeText:$('largeText').checked,contrast:$('contrast').checked};write('ngp.prefs',prefs);sessionStorage.setItem('ngp.access',$('access').value);theme();refreshStatus()};$('theme').onchange=()=>{prefs.theme=$('theme').value;theme()};$('largeText').onchange=()=>{prefs.largeText=$('largeText').checked;theme()};$('contrast').onchange=()=>{prefs.contrast=$('contrast').checked;theme()};$('clear').onclick=()=>{if(!running&&confirm('Permanently remove all saved conversations from this browser?')){chats=[];write('ngp.chats',chats);newChat()}};document.addEventListener('keydown',e=>{if(document.querySelector('dialog[open]'))return;if(e.key==='Escape'&&mobile.matches&&sidebarOpen){e.preventDefault();setSidebar(false,true)}if((e.ctrlKey||e.metaKey)&&e.shiftKey&&e.key.toLowerCase()==='o'){e.preventDefault();newChat()}});theme();setSidebar(!mobile.matches);newChat();$('prompt').blur();refreshStatus(true);updateCPUControls();if(isLocal(current.model))checkDevice();
async function refreshStatus(initial=false){
  try{
    const key=sessionStorage.getItem('ngp.access');
    const res=await fetch('/api/status',{headers:key?{Authorization:'Bearer '+key}:{}});
    if(!res.ok)throw Error();
    const s=await res.json();
    $('releaseStatus').textContent=s.version?'Server v'+s.version:'Server online';
    $('usageStatus').textContent=s.usage
      ?Math.max(0,Math.round(100*(1-s.usage.reserved/s.usage.limit)))+'% of estimated workspace budget remaining. Resets daily at '+new Date(s.usage.reset).toLocaleTimeString([],{hour:'numeric',minute:'2-digit'})+' local time.'
      :s.locked?'Enter your access key to view the budget.':'Usage estimate unavailable.';
    if(initial&&!s.ready&&!isLocal(current.model))$('notice').textContent='AI or usage protection is not configured.';
    else if(initial&&s.locked&&!key&&!isLocal(current.model))$('notice').textContent='This workspace requires an access key. Open Settings.';
  }catch{$('usageStatus').textContent='Backend status unavailable.';if(initial&&!isLocal(current.model))$('notice').textContent='Cloud backend unavailable. You can still use a compatible local model.';}
}

async function checkDevice(){
  $('deviceStatus').textContent='Checking browser compatibility…';
  const adapter=await probeGPU();
  const wasm=typeof WebAssembly!=='undefined';
  $('deviceStatus').textContent=adapter?'WebGPU available. GPU models still need sufficient memory.':'WebGPU unavailable. Use a cloud model for normal chatting.';
  for(const option of $('model').options){
    if(option.value==='local-light'||option.value==='local-smart'){
      option.disabled=!adapter&&option.value!==current.model;
      option.title=adapter?'':'WebGPU unavailable on this device';
    }
  }
  updateCPUControls();
  if(!adapter&&isLocal(current.model)&&current.model!=='local-cpu')$('localNote').textContent='WebGPU unavailable. Choose a cloud model; automatic CPU fallback is disabled.';
}
window.addEventListener('pagehide',()=>{running?.abort();releaseLocal();});

window.addEventListener('offline',()=>{if(!isLocal(current.model))$('notice').textContent='You are offline. Saved chats are still available.';});
window.addEventListener('online',()=>{if($('notice').textContent.startsWith('You are offline'))$('notice').textContent='';refreshStatus();});

function updateCPUControls(){
  const status=cpuStatus();
  $('cpuStatus').textContent=status.reason;
  $('enableCPU').disabled=!status.canEnable||!!running;
  $('enableCPU').checked=status.allowed;
  const option=$('model').querySelector('option[value="local-cpu"]');
  option.disabled=!status.allowed;
  if(current?.model==='local-cpu'&&!status.allowed&&!running){
    $('model').value='auto';setModel();
  }
}
$('enableCPU').onchange=()=>{
  if($('enableCPU').checked&&!confirm('Experimental CPU mode can still crash the browser. Enable it only on a device with sufficient free memory?')){$('enableCPU').checked=false;return;}
  setCPUEnabled($('enableCPU').checked);
  if(!$('enableCPU').checked&&!running)releaseLocal();
  updateCPUControls();
};
