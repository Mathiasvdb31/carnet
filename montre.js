'use strict';
// Séance pour une montre ou un compteur Garmin : un fichier d'entraînement .fit, à copier dans l'appareil avec le câble.
// L'envoi sans câble demande un accord de Garmin. Cibles : watts à vélo, allure en course ; sans repère, l'effort est guidé par son nom.
const pourMontre=p=>(p.sport==='Vélo'||p.sport==='Course')&&!p.masquee&&p.blocs?.length>0;
const FIT_T=[0x0000,0xCC01,0xD801,0x1400,0xF001,0x3C00,0x2800,0xE401,0xA001,0x6C00,0x7800,0xB401,0x5000,0x9C01,0x8801,0x4400];
const crcFit=o=>{let c=0;for(const x of o){let t=FIT_T[c&15];c=(c>>4)&0xFFF;c=c^t^FIT_T[x&15];t=FIT_T[c&15];c=(c>>4)&0xFFF;c=c^t^FIT_T[(x>>4)&15]}return c};
// Bornes d'allure en part de la vitesse au seuil, comme dans les séances de Carnet.
const BORNES_C=[.735,.86,.96,1.035,1.11,1.2];
function cibleFit(b,sport,test){if(test&&b.z>3&&b.min>=5)return null; // effort libre pendant un test
 const T=seuilC(),F=ftp();let bas,haut;
 if(sport==='Vélo'){if(b.p&&b.z>2){bas=b.p*.95;haut=b.p*1.05}else if(b.p){bas=b.z===1?.3:b.p*.88;haut=b.z===1?BORNES[0]:Math.min(b.p*1.12,.78)}else{bas=b.z===1?.3:BORNES[b.z-2];haut=b.z===7?2:BORNES[b.z-1]}return F?{t:4,bas:Math.round(bas*F)+1000,haut:Math.round(haut*F)+1000}:{t:4,bas:Math.round(bas*100),haut:Math.round(haut*100)}}
 if(!T||b.z===1)return null;if(b.p){const e=b.z>2?.03:.06;bas=b.p*(1-e);haut=b.p*(1+e)}else{bas=BORNES_C[b.z-2];haut=b.z===7?1.5:BORNES_C[b.z-1]}
 return{t:0,bas:Math.round(bas*1e6/T),haut:Math.round(haut*1e6/T)}}
// Les étapes : les répétitions restent des répétitions, la montre les compte.
function etapesFit(p){const l=versLignes(p.blocs),out=[],test=estTest(p),marche=/^marche/i.test(p.titre),dernierDur=l.reduce((m,x,i)=>x.z>2?i:m,-1);let n=0;
 l.forEach((x,i)=>{const seul=b=>({nom:b.nom,ms:Math.max(1,Math.round(b.min*60))*1000,c:cibleFit(b,p.sport,test),i:b.i});
  if(x.n>1){const d=out.length;out.push(seul({min:x.min,z:x.z,p:x.p,nom:marche?'Cours':'Effort',i:0}),seul({min:x.rec,z:x.zr,p:x.pr,nom:marche?'Marche':'Récup',i:1}),{rep:d,n:x.n});n++}
  else{const debut=i===0&&dernierDur>0,fin=i===l.length-1&&dernierDur>=0&&dernierDur<i;out.push(seul({...x,nom:marche?(x.z===1?'Marche':'Cours'):debut?'Échauffement':fin?'Retour calme':x.z>2?'Effort':x.z===1?'Récup':'Endurance',i:debut?2:fin?3:x.z===1?1:0}))}});return out}
function fitSeance(p){const o=[],enc=new TextEncoder(),u8=v=>o.push(v&255),u16=v=>{u8(v);u8(v>>8)},u32=v=>{u16(v&0xFFFF);u16(v>>>16)},txt=(t,n)=>{let r='';for(const x of simple(t)){if(enc.encode(r+x).length>n-1)break;r+=x}const b=enc.encode(r);for(let i=0;i<n;i++)u8(b[i]||0)};
 const def=(k,g,f)=>{u8(0x40|k);u8(0);u8(0);u16(g);u8(f.length);for(const[a,b,c]of f){u8(a);u8(b);u8(c)}},E=etapesFit(p),t=Math.floor(Date.now()/1000)-631065600;
 def(0,0,[[0,1,0],[1,2,0x84],[2,2,0x84],[3,4,0x8C],[4,4,0x86]]);u8(0);u8(5);u16(255);u16(1);u32((t^(p.id*2654435761))>>>0||1);u32(t);
 def(1,26,[[4,1,0],[6,2,0x84],[8,40,7]]);u8(1);u8(p.sport==='Vélo'?2:1);u16(E.length);txt(p.d.slice(8)+'/'+p.d.slice(5,7)+' '+p.titre,40);
 def(2,27,[[254,2,0x84],[0,18,7],[1,1,0],[2,4,0x86],[3,1,0],[4,4,0x86],[5,4,0x86],[6,4,0x86],[7,1,0]]);
 E.forEach((e,i)=>{u8(2);u16(i);if(e.n){txt('Répéter',18);u8(6);u32(e.rep);u8(2);u32(e.n);u32(0xFFFFFFFF);u32(0xFFFFFFFF);u8(0);return}
  txt(e.nom,18);u8(0);u32(e.ms);u8(e.c?e.c.t:2);u32(0);u32(e.c?e.c.bas:0xFFFFFFFF);u32(e.c?e.c.haut:0xFFFFFFFF);u8(e.i)});
 const h=[14,0x10,2132&255,2132>>8,o.length&255,(o.length>>8)&255,(o.length>>16)&255,0,0x2E,0x46,0x49,0x54],a=crcFit(h),c=[...h,a&255,a>>8,...o],z=crcFit(c);return new Uint8Array([...c,z&255,z>>8])}
function carteMontre(p){if(D.montre&&!D.montre.erreur)return carte('Sur la montre',el('p','mut',p.d<plusJ(auj(),8)?'Cette séance part toute seule vers la montre, avec chaque étape.':'Cette séance partira toute seule vers la montre une semaine avant.'));
 const c=el('div','card trainer'),m=el('div','mut'),b=el('button','noir'),d=el('details'),u=el('ol'),velo=p.sport==='Vélo';m.setAttribute('role','status');c.append(el('h2','',velo?'Montre ou compteur Garmin':'Montre Garmin'));
 c.append(el('p','mut',`La ${velo?'montre ou le compteur':'montre'} guide chaque étape : durée, ${velo?'watts':seuilC()?'allure':'effort'} et répétitions. Il faut un ordinateur et le câble.`));
 b.type='button';b.append(icone('fichier'),'Télécharger pour Garmin');b.onclick=async()=>{b.disabled=true;m.textContent=await donner(new File([fitSeance(p)],nomZwo(p).replace(/zwo$/,'fit'),{type:'application/octet-stream'}));b.disabled=false};c.append(b,m);
 d.append(el('summary','','Mettre la séance dans l\'appareil'));for(const t of['Télécharge la séance sur l\'ordinateur.','Branche la montre ou le compteur avec son câble. Il apparaît comme une clé USB.','Ouvre-le, puis le dossier GARMIN, puis NewFiles, et mets-y le fichier. Pas de dossier NewFiles ? Mets-le dans Workouts.',`Débranche. Sur la montre : choisis ${velo?'Vélo':'Course'}, ouvre le menu, puis Entraînements. La séance y est.`])u.append(el('li','',t));d.append(u,el('p','mut','Sur Mac, les montres récentes demandent l\'application gratuite OpenMTP pour apparaître.'));c.append(d);
 if(!velo&&!seuilC())c.append(el('p','mut','Avec ton allure au seuil dans le profil, la montre afficherait aussi l\'allure à tenir.'));return c}

// ---- Envoi sans câble : la montre est reliée par intervals.icu (Garmin, COROS et d'autres) ----
let montreOuverte=null;
async function carteLiaison(){const z=$('syn-montre');if(vu||!D.fiche||D.sync){z.replaceChildren();z.cle=null;return}
 if(montreOuverte===null&&!D.montre){const r=await fonction('montre',{action:'ouvert'});if('ouvert'in r)montreOuverte=r.ouvert}
 const M=D.montre;if(!change(z,M&&[M.relie_le,M.dernier_succes,M.erreur,M.envoyees],montreOuverte)||!M&&!montreOuverte)return;
 const m=el('div','mut');m.setAttribute('role','status');z.append(el('h2','','Ma montre'));
 if(M){const b=bouton('noir','Envoyer maintenant',async()=>{b.disabled=true;m.textContent='Un instant…';const r=await fonction('montre',{action:'maintenant'});b.disabled=false;await refresh();const x=$('syn-montre').querySelector('[role=status]');if(x)x.textContent=r.erreur||'C\'est à jour.'}),x=bouton('alt','Couper la liaison');
  confirmer(x,'Confirmer : couper la liaison',async()=>{x.disabled=true;const r=await fonction('montre',{action:'couper'});if(r.erreur){x.disabled=false;x.textContent='Échec, réessaie';return}refresh()});
  z.append(carte(null,el('b','',M.erreur?'Reliée, avec un souci':'Reliée'),el('div',M.erreur?'':'mut',M.erreur||`${M.envoyees} séance${M.envoyees>1?'s':''} envoyée${M.envoyees>1?'s':''}${M.dernier_succes?', à jour '+ilya(M.dernier_succes):''}.`),el('p','mut','Les séances vélo et course des 7 prochains jours arrivent sur la montre à sa prochaine synchro. Sur Garmin : choisis Vélo ou Course, ouvre le menu, puis Entraînements. Sur COROS : choisis le sport, puis l\'entraînement du jour. Tes sorties reviennent ici toutes seules.'),b,...(M.erreur?[bouton('alt','Relier à nouveau',relier)]:[]),x,m));return}
 async function relier(e){const b=e.currentTarget;b.disabled=true;m.textContent='Ouverture d\'intervals.icu…';const r=await fonction('montre',{action:'lien'});b.disabled=false;if(!r.url){m.textContent=r.erreur;return}m.textContent='';location.href=r.url}
 const u=el('ol'),lien=(t,h)=>{const a=el('a','',t);a.href=h;a.target='_blank';a.rel='noopener';return a},pas=(...x)=>{const l=el('li');l.append(...x);u.append(l)};
 pas('Crée un compte gratuit sur ',lien('intervals.icu','https://intervals.icu/'),', le site qui parle aux montres.');pas('Dans ses réglages (',lien('Settings','https://intervals.icu/settings'),'), relie Garmin ou COROS, et coche l\'envoi des séances : « Upload planned workouts ».');pas('Reviens ici, touche le bouton, et laisse tout coché.');
 z.append(carte(null,el('b','','Reçois tes séances sur ta montre'),el('p','mut','Garmin ou COROS, sans câble. À faire une seule fois.'),u,bouton('noir','Relier ma montre',relier),m,el('p','mut',`Carnet recevra tes sorties, ton poids, ton cœur au repos, ta VFC et ton sommeil${D.fiche.coach_id?', que ton coach verra aussi':''}. Il enverra tes séances, et réglera ta FTP et ton allure au seuil sur intervals.icu si elles y sont vides. Tu peux couper quand tu veux.`)))}
// Après un changement de plan : la montre est prévenue tout de suite, sans attendre la synchro suivante.
let pousse=null;function pousserMontre(a){const qui=a||vu?.id;if((!a||a===vu?.id)&&!D.montre)return;const corps={action:'maintenant',...(qui&&{athlete:qui})};clearTimeout(pousse);pousse=setTimeout(()=>fonction('montre',corps).then(()=>{if(!document.hidden)refresh()}).catch(()=>{}),4000)}
