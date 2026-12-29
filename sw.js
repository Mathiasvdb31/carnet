// Réseau d'abord (toujours la dernière version), copie locale si hors ligne.
// À chaque publication : changer ce numéro ici et dans app.js (VERSION).
const C='carnet-v13',F=['./','style.css','graphes.js','app.js','chat.js','coach.js','trainer.js','supabase-js.js','manifest.webmanifest','apple-touch-icon.png','icon-192.png','icon-512.png'];
self.addEventListener('install',e=>e.waitUntil(caches.open(C).then(c=>c.addAll(F.map(x=>new Request(x,{cache:'no-cache'})))).then(()=>self.skipWaiting())));
self.addEventListener('activate',e=>e.waitUntil(caches.keys().then(k=>Promise.all(k.filter(x=>x.startsWith('carnet-')&&x!==C).map(x=>caches.delete(x)))).then(()=>self.clients.claim())));
self.addEventListener('fetch',e=>{const r=e.request;if(r.method!=='GET'||!r.url.startsWith(self.registration.scope))return;
 e.respondWith(fetch(r,{cache:'no-cache'}).then(s=>{if(s.ok){const k=s.clone();e.waitUntil(caches.open(C).then(c=>c.put(r,k)))}return s}).catch(async()=>await caches.match(r)||(r.mode==='navigate'&&await caches.match('./'))||Response.error()))});
