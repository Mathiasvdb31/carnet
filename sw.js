// Réseau d'abord (toujours la dernière version), copie locale si hors ligne.
// À chaque publication : changer ce numéro ici et dans app.js (VERSION).
const C='carnet-v29',F=['./','style.css','graphes.js','app.js','sortie.js','renfo-donnees.js','renfo.js','forme.js','analyse.js','chat.js','coach.js','trainer.js','montre.js','sante.js','zones.js','moi.js','mots.js','confidentialite.html','relie.html','reglages.js','supabase-js.js','manifest.webmanifest','apple-touch-icon.png','icon-192.png','icon-512.png','apple-touch-icon-sombre.png'];
self.addEventListener('install',e=>e.waitUntil(caches.open(C).then(c=>c.addAll(F.map(x=>new Request(x,{cache:'no-cache'})))).then(()=>self.skipWaiting())));
self.addEventListener('activate',e=>e.waitUntil(caches.keys().then(k=>Promise.all(k.filter(x=>x.startsWith('carnet-')&&x!==C).map(x=>caches.delete(x)))).then(()=>self.clients.claim())));
self.addEventListener('fetch',e=>{const r=e.request;if(r.method!=='GET'||!r.url.startsWith(self.registration.scope))return;
 e.respondWith(fetch(r,{cache:'no-cache'}).then(s=>{if(s.ok){const k=s.clone();e.waitUntil(caches.open(C).then(c=>c.put(r,k)))}return s}).catch(async()=>await caches.match(r)||(r.mode==='navigate'&&await caches.match('./'))||Response.error()))});

// Notifications : le serveur envoie un titre, un texte et l'endroit à ouvrir.
self.addEventListener('push',e=>{let m={};try{m=e.data.json()}catch{}e.waitUntil(Promise.all([self.registration.showNotification(m.titre||'Carnet',{body:m.texte||'',icon:'icon-192.png',badge:'icon-192.png',lang:'fr',tag:m.lien||undefined,data:{lien:m.lien||''}}),self.clients.matchAll({type:'window'}).then(l=>l.forEach(c=>c.postMessage({neuf:true})))]))});
self.addEventListener('notificationclick',e=>{e.notification.close();const lien=/^#[a-z]+(=[0-9a-f-]+)?$/.test(e.notification.data?.lien||'')?e.notification.data.lien:'';
 e.waitUntil(self.clients.matchAll({type:'window',includeUncontrolled:true}).then(async l=>{const c=l.find(x=>x.url.startsWith(self.registration.scope));if(c){await c.focus().catch(()=>{});c.postMessage({lien});return}return self.clients.openWindow('./'+lien)}))});
