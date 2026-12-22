// Browser smoke test, using fake inference only. Never consumes Workers AI quota.
import {createServer} from 'node:http';
import {readFile} from 'node:fs/promises';
import {resolve,extname,sep} from 'node:path';
import {chromium} from 'playwright';
import assert from 'node:assert/strict';
const root=resolve('public');
const types={'.html':'text/html','.js':'text/javascript','.css':'text/css','.svg':'image/svg+xml','.woff2':'font/woff2','.wasm':'application/wasm'};
const server=createServer(async(req,res)=>{
  const path=new URL(req.url,'http://localhost').pathname;
  if(path==='/api/status'){
    res.writeHead(200,{'Content-Type':'application/json'});res.end(JSON.stringify({version:'test',ready:true,locked:false,usage:{reserved:20,limit:8500,reset:'2027-01-01T00:00:00Z'}}));return;
  }
  if(path==='/api/chat'){
    for await(const chunk of req){}
    res.writeHead(200,{'Content-Type':'text/event-stream','X-NGP-Model':'Mock model'});
    res.end('data: '+JSON.stringify({response:'## Test answer\n\nInline \\(x^2\\).'})+'\n\ndata: [DONE]\n\n');return;
  }
  const file=resolve(root,'.'+(path==='/'?'/index.html':path));
  if(!file.startsWith(root+sep)){res.writeHead(403);res.end();return;}
  try{const data=await readFile(file);res.writeHead(200,{'Content-Type':types[extname(file)]||'application/octet-stream'});res.end(data);}
  catch{res.writeHead(404);res.end();}
});
await new Promise(resolve=>server.listen(0,'127.0.0.1',resolve));
let browser;
try{
  browser=await chromium.launch({headless:true,executablePath:process.env.PLAYWRIGHT_CHROMIUM_PATH||undefined});
  const page=await browser.newPage({viewport:{width:1280,height:800}});
  const errors=[];page.on('pageerror',e=>errors.push(e.message));
  await page.goto('http://127.0.0.1:'+server.address().port);
  await page.locator('#usagePercent').getByText('99%',{exact:true}).waitFor();
  await page.locator('#prompt').fill('Check the test');
  await page.locator('#send').click();
  await page.locator('#messages').getByText('Test answer',{exact:true}).waitFor();
  await page.locator('#messages .katex').waitFor();
  // An unsuccessful retry must leave the earlier answer intact.
  await page.route('**/api/chat', route=>route.fulfill({status:503,json:{error:'Try again later'}}));
  await page.getByRole('button',{name:'Retry response'}).click();
  await page.locator('#notice').getByText('Try again later').waitFor();
  await page.locator('#messages').getByText('Test answer',{exact:true}).waitFor();
  await page.unroute('**/api/chat');
  await page.locator('#prompt').fill('unfinished draft');
  await page.locator('#newChat').click();
  assert.equal(await page.locator('#prompt').inputValue(),'');
  await page.locator('#history .name').first().click();
  assert.equal(await page.locator('#prompt').inputValue(),'unfinished draft');
  assert.equal(await page.evaluate(()=>localStorage.getItem('ngp.chats').includes('unfinished draft')),false);
  await page.keyboard.press('Control+k');
  await page.locator('#palette').waitFor();
  await page.locator('#commandSearch').fill('Saved prompts');
  await page.locator('#commandSearch').press('Enter');
  await page.locator('#promptLibrary').waitFor();
  await page.locator('#promptName').fill('Example prompt');await page.locator('#promptText').fill('Explain this clearly.');await page.locator('#savePrompt').click();
  const savedPrompt=page.locator('#promptResults').getByRole('button',{name:'Example prompt'});
  page.once('dialog',dialog=>dialog.dismiss());
  await savedPrompt.click();
  assert.equal(await page.locator('#prompt').inputValue(),'unfinished draft');
  await page.keyboard.press('Control+k');
  await page.locator('#commandSearch').fill('Saved prompts');
  await page.locator('#commandSearch').press('Enter');
  page.once('dialog',dialog=>dialog.accept());
  await page.locator('#promptResults').getByRole('button',{name:'Example prompt'}).click();
  assert.equal(await page.locator('#prompt').inputValue(),'Explain this clearly.');
  await page.locator('#settings').click();
  await page.locator('#prefs').waitFor();
  await page.locator('#prefs').getByRole('button',{name:'Done',exact:true}).click();
  await page.reload();
  await page.locator('#history').getByRole('button',{name:'Check the test',exact:true}).click();
  await page.locator('#messages').getByText('Test answer',{exact:true}).waitFor();
  // Editing a prompt must leave the original conversation and local draft intact.
  await page.locator('#prompt').fill('keep this draft');
  await page.getByRole('button',{name:'Edit message',exact:true}).click();
  await page.locator('#editCancel').click();
  assert.equal(await page.locator('#messages .message').count(),2);
  await page.getByRole('button',{name:'Edit message',exact:true}).click();
  await page.locator('#editText').fill('Another question');
  await page.locator('#editSend').click();
  await page.locator('#messages').getByText('Test answer',{exact:true}).waitFor();
  assert.equal(await page.locator('#history .name').count(),2);
  await page.locator('#history .name').filter({hasText:'Check the test'}).click();
  assert.equal(await page.locator('#prompt').inputValue(),'keep this draft');
  await page.locator('#history .name').filter({hasText:'Check the test'}).click();
  assert.equal(await page.locator('#prompt').inputValue(),'keep this draft');
  await page.locator('#temp').click();
  await page.locator('#prompt').fill('temporary draft');
  page.once('dialog',dialog=>dialog.dismiss());
  await page.locator('#history .name').first().click();
  assert.equal(await page.locator('#prompt').inputValue(),'temporary draft');
  page.once('dialog',dialog=>dialog.accept());
  await page.locator('#history .name').first().click();
  await page.locator('#search').fill('test');
  await page.locator('#history .name').filter({hasText:'Check the test'}).click();
  assert.equal(await page.locator('#matchCount').textContent(),'Message 1 of 2');
  await page.locator('#nextMatch').click();
  assert.equal(await page.locator('.match-current').getAttribute('data-position'),'1');
  await page.locator('#closeMatches').click();
  assert.equal(await page.locator('.match-current').count(),0);
  await page.setViewportSize({width:390,height:844});
  await page.locator('#openSide').click();
  await page.locator('#closeSide').waitFor();
  await page.locator('#closeSide').click();
  assert.equal(await page.locator('#sidebar').isVisible(),false);
  assert.equal(await page.evaluate(()=>document.documentElement.scrollWidth<=innerWidth),true);
  // Restore ordinary text after a refresh. Temporary text stays entirely in memory.
  await page.locator('#prompt').fill('write after reload');
  await page.reload();
  await page.locator('#draftStatus').getByText(/Draft restored/).waitFor();
  assert.equal(await page.locator('#prompt').inputValue(),'write after reload');
  assert.equal(await page.evaluate(()=>localStorage.getItem('ngp.chats').includes('write after reload')),false);
  await page.locator('#temp').click();
  await page.locator('#prompt').fill('ephemeral prompt');
  await page.reload();
  await page.locator('#usagePercent').getByText('99%',{exact:true}).waitFor();
  assert.equal(await page.locator('#prompt').inputValue(),'');
  assert.equal(await page.evaluate(()=>JSON.stringify(sessionStorage).includes('ephemeral prompt')),false);
  await page.locator('#openSide').click();
  await page.locator('#folderFilter').selectOption('__drafts');
  await page.locator('#search').fill('write after reload');
  await page.locator('#history .name').first().click();
  assert.equal(await page.locator('#prompt').inputValue(),'write after reload');
  await page.locator('#prompt').fill('');
  await page.locator('#openSide').click();await page.locator('#newChat').click();
  await page.locator('#prompt').fill('another untouched draft');
  await page.locator('#openSide').click();await page.locator('#newChat').click();
  await page.locator('#prompt').fill('first prompt, still unsent');
  await page.reload();
  await page.locator('#draftStatus').getByText(/Draft restored/).waitFor();
  assert.equal(await page.locator('#prompt').inputValue(),'first prompt, still unsent');
  await page.locator('#send').click();
  await page.locator('#messages').getByText('Test answer',{exact:true}).waitFor();
  assert.equal(await page.evaluate(()=>JSON.stringify(sessionStorage).includes('first prompt, still unsent')),false);
  await page.locator('#openSide').click();
  await page.locator('#folderFilter').selectOption('__drafts');
  await page.locator('#history .name').filter({hasText:'another untouched draft'}).click();
  assert.equal(await page.locator('#prompt').inputValue(),'another untouched draft');
  assert.equal(await page.evaluate(()=>localStorage.getItem('ngp.chats').includes('another untouched draft')),false);
  await page.locator('#openSide').click();
  page.once('dialog',dialog=>dialog.accept());
  await page.getByRole('button',{name:'Discard draft another untouched draft'}).click();
  await page.reload();
  assert.equal(await page.evaluate(()=>JSON.stringify(sessionStorage).includes('another untouched draft')),false);
  assert.deepEqual(errors,[]);
  console.log('Browser smoke test passed.');
}finally{await browser?.close();await new Promise(resolve=>server.close(resolve));}
