const CACHE='planify-v12';
const FILES=['./','index.html','extras.js','views.js','features.js','more.js','manifest.webmanifest','icon-192.png','icon-512.png','responsive.css','desktop.js','interface.js','desktop.css','mobile.css','inter.woff2','lucide.js','tailwind.js'];
self.addEventListener('install',e=>e.waitUntil(caches.open(CACHE).then(async c=>{
  await c.addAll(FILES);
  self.skipWaiting();
})));
self.addEventListener('activate',e=>e.waitUntil(caches.keys().then(k=>Promise.all(k.filter(n=>n.startsWith('planify-')&&n!==CACHE).map(n=>caches.delete(n)))).then(()=>clients.claim())));
self.addEventListener('fetch',e=>{
  const r=e.request;if(r.method!=='GET'||!FILES.some(f=>new URL(f,self.registration.scope).pathname===new URL(r.url).pathname)||new URL(r.url).origin!==location.origin)return;
  const save=res=>{if(res.ok||res.type==='opaque'){const c=res.clone();caches.open(CACHE).then(x=>x.put(r,c))}return res};
  const own=new URL(r.url).origin===location.origin;
  e.respondWith(own?fetch(r).then(save).catch(()=>caches.match(r,{ignoreSearch:true})):caches.match(r).then(h=>h||fetch(r).then(save)));
});
self.addEventListener('notificationclick',e=>{e.notification.close();e.waitUntil(clients.matchAll({type:'window'}).then(w=>w[0]?w[0].focus():clients.openWindow('./')))});
