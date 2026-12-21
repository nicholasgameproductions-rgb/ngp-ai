// Only public application assets are cached. No chats, backups, keys or API responses.
const CACHE='ngp-shell-2.3.3-drafts';
const SHELL=['/','/app.js?v=2.3.3-drafts','/style.css?v=2.3.2','/mark.svg','/manifest.webmanifest','/stream.js','/workspace.js','/encrypted-sync.js','/vendor/format.js','/vendor/katex.min.css'];
const allow=new Set(SHELL);
self.addEventListener('install',event=>event.waitUntil(caches.open(CACHE).then(cache=>cache.addAll(SHELL))));
self.addEventListener('activate',event=>event.waitUntil(caches.keys().then(keys=>Promise.all(keys.filter(k=>k.startsWith('ngp-shell-')&&k!==CACHE).map(k=>caches.delete(k))))));
self.addEventListener('fetch',event=>{
  const req=event.request,url=new URL(req.url);
  if(req.method!=='GET'||url.origin!==self.location.origin||url.pathname.startsWith('/api/'))return;
  if(req.mode==='navigate'&&(url.pathname==='/'||url.pathname==='/index.html')){
    event.respondWith(fetch(req).catch(()=>caches.match('/')));return;
  }
  const key=url.pathname+url.search;
  if(!allow.has(key))return;
  // Network first: do not lock a visitor into an outdated release.
  event.respondWith(fetch(req).catch(()=>caches.match(req)));
});
