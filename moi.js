'use strict';
// La personne : sa photo, ses meilleurs temps, et ses zones à vélo, en course, en natation et au cœur.

// ---- Photos ----
// Gardées sur l'appareil pour s'afficher tout de suite ; la base ne renvoie que celles qui ont changé.
const PHOTOS='carnet.photos';let photos={},photosLues=false;
function lirePhotos(){try{const c=JSON.parse(localStorage.getItem(PHOTOS));photos=c?.qui===user?.id?c.l||{}:{}}catch{photos={}}}
function viderPhotos(){photos={};photosLues=false;try{localStorage.removeItem(PHOTOS)}catch{}}
async function chargerPhotos(){const qui=user?.id;if(!qui)return;const{data,error}=await sb.rpc('photos_visibles',{p_connues:Object.fromEntries(Object.entries(photos).map(([k,x])=>[k,x.v]))});if(error||user?.id!==qui)return;
 const l={};let neuf=data.length!==Object.keys(photos).length;for(const x of data){const img=x.image||photos[x.user_id]?.img;if(x.image)neuf=true;if(img)l[x.user_id]={v:x.v,img}}
 const premiere=!photosLues;photosLues=true;if(!neuf){if(premiere)draw();return}photos=l;try{localStorage.setItem(PHOTOS,JSON.stringify({qui,l}))}catch{}
 document.querySelectorAll('[data-photo]').forEach(peindre);draw()}
// Un rond avec la photo, sinon les initiales sur une couleur propre à la personne.
function peindre(i){const x=photos[i.dataset.photo];i.replaceChildren();if(x){const m=el('img');m.src=x.img;m.alt='';i.append(m)}else i.append(i.dataset.initiales)}
function avatar(id,prenom,nom,cl=''){const i=el('i','rondnom '+cl);i.dataset.photo=id||'';i.dataset.initiales=((prenom||'?')[0]+(nom||'').slice(0,1)).toUpperCase();let h=0;for(const c of String(id))h=(h*31+c.charCodeAt(0))>>>0;i.style.setProperty('--teinte',`var(--z${2+h%6})`);peindre(i);return i}

// Choisir, cadrer avec le doigt, puis garder un petit carré de 320 points. Le lieu et la date cachés dans la photo sont perdus au passage.
function choisirPhoto(f){const i=el('input');i.type='file';i.accept='image/*';i.hidden=true;i.onchange=()=>{const x=i.files[0];i.remove();if(x)cadrer(x,f)};document.body.append(i);i.click()}
function cadrer(fichier,f){const url=URL.createObjectURL(fichier),img=new Image(),z=$('feuille-l'),m=el('div','mut'),c=el('canvas','cadre'),g=el('input'),lg=el('label','','Zoom'),b=bouton('noir','Garder cette photo'),T=640;
 $('feuille-t').textContent='Cadrer la photo';m.setAttribute('role','status');m.textContent='Un instant…';z.replaceChildren(m);feuille.showModal();
 img.onerror=()=>{m.textContent='Cette image ne peut pas être lue. Choisis une autre photo.';URL.revokeObjectURL(url)};
 img.onload=()=>{URL.revokeObjectURL(url);const W=img.naturalWidth,H=img.naturalHeight,base=T/Math.min(W,H);let k=1,x=W/2,y=H>W?Math.min(H/2,W*.62):H/2;
  c.width=c.height=T;c.setAttribute('role','img');c.setAttribute('aria-label','Aperçu de ta photo');g.type='range';g.min=1;g.max=4;g.step=.01;g.value=1;lg.append(g);
  const dessiner=()=>{const s=base*k,d=T/2/s;x=Math.max(d,Math.min(W-d,x));y=Math.max(d,Math.min(H-d,y));const q=c.getContext('2d');q.fillStyle='#fff';q.fillRect(0,0,T,T);q.imageSmoothingQuality='high';q.drawImage(img,T/2-x*s,T/2-y*s,W*s,H*s)};
  const doigts=new Map();let ecart=0;c.onpointerdown=e=>{c.setPointerCapture(e.pointerId);doigts.set(e.pointerId,[e.clientX,e.clientY]);ecart=0};c.onpointerup=c.onpointercancel=e=>{doigts.delete(e.pointerId);ecart=0};
  c.onpointermove=e=>{const a=doigts.get(e.pointerId);if(!a)return;const n=[e.clientX,e.clientY],r=T/c.clientWidth/(base*k)/doigts.size;x-=(n[0]-a[0])*r;y-=(n[1]-a[1])*r;doigts.set(e.pointerId,n);
   if(doigts.size===2){const[p,q]=[...doigts.values()],l=Math.hypot(p[0]-q[0],p[1]-q[1]);if(ecart)k=Math.max(1,Math.min(4,k*l/ecart));ecart=l;g.value=k}dessiner()};
  g.oninput=()=>{k=+g.value;dessiner()};dessiner();m.textContent='Glisse la photo pour la centrer.';z.replaceChildren(c,lg,b,m);
  b.onclick=async()=>{const p=el('canvas');p.width=p.height=320;p.getContext('2d').drawImage(c,0,0,320,320);let t='',q=.86;do{t=p.toDataURL('image/jpeg',q);q-=.12}while(t.length>88e3&&q>.2);b.disabled=true;m.textContent='Un instant…';const r=await f(t);b.disabled=false;if(r===false){m.textContent='Photo non enregistrée. Vérifie ta connexion et réessaie.';return}feuille.close()}};
 img.src=url}
async function envoyerPhoto(t){const{error}=await sb.rpc('photo_mettre',{p_image:t});if(error)return false;await chargerPhotos();return true}
function changerPhoto(){if(!photos[user.id]){choisirPhoto(envoyerPhoto);return}
 $('feuille-t').textContent='Ta photo';const m=el('div','mut'),r=ligne('poubelle','Retirer ma photo',{danger:1,f:async()=>{r.disabled=true;if(await envoyerPhoto(null))feuille.close();else{r.disabled=false;m.textContent='Échec, réessaie.'}}});m.setAttribute('role','status');$('feuille-l').replaceChildren(ligne('photo','Changer de photo',{f:()=>{feuille.close();choisirPhoto(envoyerPhoto)}}),r,m);feuille.showModal()}
// Sur la page d'inscription : la photo attend que le compte existe.
let photoNeuve=null;
function photoInscription(z){const b=el('button','avecphoto'),i=el('i','rondnom grand'),t=el('span','','Ajouter ta photo (facultatif)');b.type='button';i.append(icone('photo'));b.append(i,t);photoNeuve=null;b.onclick=()=>choisirPhoto(async x=>{photoNeuve=x;const m=el('img');m.src=x;m.alt='';i.replaceChildren(m);t.textContent='Changer la photo'});z.replaceChildren(b)}

// ---- La carte d'identité, en haut du profil ----
const ageDe=n=>{const a=auj();return+a.slice(0,4)-+n.slice(0,4)-(a.slice(5)<n.slice(5)?1:0)};
// Jours avant le prochain anniversaire (« MM-JJ »).
function avantAnniv(mj){const a=auj(),fait=y=>{const d=`${y}-${mj}`;return mj==='02-29'&&new Date(y,1,29).getMonth()!==1?`${y}-02-28`:d};let d=fait(+a.slice(0,4));if(d<a)d=fait(+a.slice(0,4)+1);return Math.round((midi(d)-midi(a))/864e5)}
const direAnniv=(mj,max)=>{const n=mj?avantAnniv(mj):99;return n>max?'':n?n===1?'Anniversaire demain':`Anniversaire dans ${n} jours`:'Anniversaire aujourd\'hui'};
// Semaines de suite avec au moins une sortie. La semaine en cours compte dès sa première sortie.
function regularite(){const s=new Set(faites.map(r=>lundi(r.d)));let l=lundi(auj()),n=0;if(!s.has(l))l=plusJ(l,-7);while(s.has(l)){n++;l=plusJ(l,-7)}return n}
function identite(){const f=D.fiche,i=f.infos||{},qui=vu?.id||user.id,h=el('div','identite'),x=el('div'),p=avatar(qui,f.prenom,f.nom,'grand'),l=[];let photo=p;
 if(!vu){photo=el('button','portrait');photo.type='button';photo.setAttribute('aria-label',photos[qui]?'Changer ma photo':'Ajouter ma photo');const s=el('i','crayon');s.append(icone('photo'));photo.append(p,s);photo.onclick=changerPhoto}
 x.append(el('h2','',complet(f)));if(i.naissance)l.push(ageDe(i.naissance)+' ans');if(i.club)l.push(i.club);if(!vu&&D.coach)l.push('coaché par '+D.coach);if(l.length)x.append(el('div','mut',l.join(' · ')));
 const u=el('div','etiquettes');for(const s of i.sports||[]){const e=el('span','');e.append(icone(ICONES[s]||'autre'),s);u.append(e)}const r=regularite();if(r>2)u.append(el('span','serie',`${r} semaines de suite`));const a=direAnniv(i.naissance?.slice(5),vu?14:0);if(a)u.append(el('span','serie',a));if(u.childNodes.length)x.append(u);
 h.append(photo,x);if(!vu){const b=el('button','rond nu');b.type='button';b.setAttribute('aria-label','Modifier mon profil');b.append(icone('reglages'));b.onclick=()=>pageAna('infos');h.append(b)}return h}

// ---- Meilleurs temps : la personne les donne, son coach les voit et règle ses allures avec ----
const RECORDS=[['5','5 km','22:30',720,3600],['10','10 km','47:00',1500,7200],['21','Semi-marathon','1:45:00',3400,14400],['42','Marathon','3:45:00',7200,28800],['n200','200 m nage','3:20',90,600],['n400','400 m nage','7:10',200,1200]];
function pageRecords(n){const f=el('form','card'),m=el('div','mut'),b=el('button','go','Enregistrer'),r=D.fiche.infos?.records||{},g=el('div','grid'),X=RECORDS.map(([k,t,ex,mn,mx])=>{const l=el('label','',t),x=el('input');x.value=r[k]?mmss(r[k]):'';x.placeholder=ex;x.maxLength=12;x.autocomplete='off';l.append(x);g.append(l);return{k,t,ex,mn,mx,x}});m.setAttribute('role','status');
 f.append(el('p','mut',suivi()?'Tes meilleurs temps récents, ou ce que tu penses pouvoir faire aujourd\'hui. Ton coach les reçoit et règle tes allures avec. Laisse vide ce que tu ne connais pas.':'Tes meilleurs temps récents. Laisse vide ce que tu ne connais pas.'),g,b,m);
 f.onsubmit=async e=>{e.preventDefault();const p={};for(const q of X){const v=q.x.value.trim(),s=v?lireDans(v,q.mn,q.mx):null;if(v&&!s){m.textContent=`${q.t} : écris le temps comme ${q.ex}.`;q.x.focus();return}p[q.k]=s}
  b.disabled=true;const{error}=await sb.rpc('noter_records',{p_user:user.id,p});b.disabled=false;m.textContent=error?'Pas enregistré. Réessaie.':suivi()?'Enregistré ✓ Ton coach le voit.':'Enregistré ✓';if(!error)refresh()};n.push(f)}

// ---- Les zones, par sport ----
let ongletZ=null;
const choixZones=()=>[['Course','Course'],['Vélo','Vélo'],['Natation','Natation'],['coeur','Cœur']];
function ongletDe(){if(ongletZ?.qui===(vu?.id||user.id))return ongletZ.o;const s=D.fiche.infos?.sports||[];return s.length?s.includes('Course')?'Course':s.includes('Vélo')?'Vélo':s.includes('Natation')?'Natation':'coeur':seuilC()||!ftp()?'Course':'Vélo'}
function listeZones(l){const u=el('div','zw zc');l.forEach(([n,sens,v],i)=>{const d=el('div'),p=el('i'),q=el('span','',n);p.style.background=`var(--z${i+1})`;if(sens)q.append(el('small','',sens));d.append(p,el('b','','Z'+(i+1)),q,el('span','',v));u.append(d)});return u}
// Un formulaire à une valeur : la zone se redessine pendant la saisie.
function carteZone(o){const c=el('form','card allures'),m=el('div','mut'),z=el('div'),b=el('button','go','Enregistrer'),l=el('label','',o.champ),x=el('input'),autres=(o.autres||[]).map(([t,ex])=>{const l=el('label','',t),x=el('input');x.placeholder=ex;x.maxLength=12;x.autocomplete='off';l.append(x);return x}),g=el('div','grid');m.setAttribute('role','status');x.maxLength=8;x.autocomplete='off';if(o.num)x.inputMode='numeric';x.placeholder=o.ex;x.value=o.v?o.dire(o.v):'';l.append(x);
 c.append(el('h2','',o.titre),el('p','mut',o.aide));if(autres.length){g.append(...autres.map(x=>x.parentNode));c.append(g)}c.append(l,z,m,b);
 const lu=()=>o.lire(x.value.trim(),autres.map(x=>x.value.trim())),voir=()=>{const r=lu(),v=r.e?null:r.v||o.v;z.replaceChildren();m.textContent=r.e||'';b.hidden=!r.v||r.v===o.v;if(v)z.append(el('div','big',o.resume(v)),listeZones(o.zones(v)))};
 x.oninput=()=>{autres.forEach(a=>a.value='');voir()};autres.forEach(a=>a.oninput=()=>{x.value='';voir()});voir();
 c.onsubmit=async e=>{e.preventDefault();const r=lu();if(!r.v){m.textContent=r.e||'Écris une valeur.';return}b.disabled=true;const{error}=await o.garder(r.v);b.disabled=false;if(error){m.textContent='Pas enregistré. Réessaie.';return}pousserMontre();await refresh()};return c}
const carteVelo=()=>carteZone({titre:vu?'Ses watts à vélo':'Mes watts à vélo',champ:'FTP (W)',ex:'250',num:1,v:ftp(),dire:String,aide:'La FTP : les watts tenus environ une heure. Un test de 20 minutes la mesure.',lire:t=>{if(!t)return{};const v=Math.round(Number(t.replace(',','.')));return v>=50&&v<=700?{v}:{e:'La FTP doit être entre 50 et 700 W.'}},resume:v=>`FTP : ${v} W`,
 zones:F=>NOMS_Z.map((n,i)=>[n,'',i===0?`moins de ${Math.round(BORNES[0]*F)} W`:i===6?`plus de ${Math.round(BORNES[5]*F)} W`:`${Math.round(BORNES[i-1]*F)} à ${Math.round(BORNES[i]*F)} W`]),garder:v=>sb.rpc('noter_seuils',{p_user:vu?.id||user.id,p_ftp:v})});
// Natation : la vitesse critique se déduit d'un 400 m et d'un 200 m nagés à fond. Bornes en part de cette vitesse.
const ZNAT=[.88,.94,.98,1.02],plageNat=(z,T)=>{const a=p=>mmss(T/p);return z<=1?`plus lent que ${a(ZNAT[0])}`:z>=5?`plus vite que ${a(ZNAT[3])}`:`${a(ZNAT[z-1])} à ${a(ZNAT[z-2])}`};
const carteNatation=()=>carteZone({titre:vu?'Ses allures en natation':'Mes allures en natation',champ:'Ou directement l\'allure au seuil (pour 100 m)',ex:D.fiche.infos?.seuil_natation?mmss(D.fiche.infos.seuil_natation):'1:45',v:D.fiche.infos?.seuil_natation,dire:mmss,aide:'Deux temps nagés à fond, le même jour ou presque : 200 m et 400 m. Carnet en déduit l\'allure au seuil, pour 100 m.',autres:[['Temps sur 200 m','3:20'],['Temps sur 400 m','7:10']],
 lire:(t,[a,b])=>{if(t){const v=lireAllure(t);return v>=55&&v<=240?{v}:{e:'Écris l\'allure comme 1:45, pour 100 m.'}}if(!a&&!b)return{};if(!a||!b)return{e:a?'Ajoute le temps sur 400 m.':'Ajoute le temps sur 200 m.'};const x=lireAllure(a),y=lireAllure(b),v=Math.round((y-x)/2);return x&&y&&y>x*2&&v>=55&&v<=240?{v}:{e:'Vérifie les deux temps : le 400 m doit durer un peu plus du double du 200 m.'}},
 resume:v=>`Seuil : ${mmss(v)} /100 m`,zones:T=>NOMS_C.map((n,i)=>[n,SENS_C[i],plageNat(i+1,T)]),garder:v=>sb.rpc('noter_natation',{p_user:vu?.id||user.id,p_seuil:v})});
// Cœur : les mêmes 5 zones que Garmin par défaut, en part du maximum.
const carteCoeur=()=>carteZone({titre:vu?'Son cœur':'Mon cœur',champ:'Fréquence cardiaque maximum (bpm)',ex:'185',num:1,v:D.fiche.infos?.fc_max,dire:String,aide:'La plus haute valeur vue par la montre lors d\'un effort à fond. L\'âge seul donne une estimation trop imprécise.',lire:t=>{if(!t)return{};const v=Math.round(Number(t.replace(',','.')));return v>=120&&v<=230?{v}:{e:'Le maximum doit être entre 120 et 230 bpm.'}},resume:v=>`Maximum : ${v} bpm`,
 zones:M=>[['Très facile',.5],['Endurance',.6],['Tempo',.7],['Seuil',.8],['Maximum',.9]].map(([n,p],i)=>[n,'',i===4?`plus de ${Math.round(M*p)} bpm`:`${Math.round(M*p)} à ${Math.round(M*(p+.1))} bpm`]),
 garder:v=>{const f=D.fiche,i=f.infos||{};return sb.rpc('enregistrer_profil',{p_user:vu?.id||user.id,p_ftp:f.ftp??null,p_infos:{objectif:i.objectif||'',heures:i.heures||'',experience:i.experience||'',contraintes:i.contraintes||'',fc_max:v}})}});
// Les réglages des zones appartiennent au coach : une personne suivie donne ses temps, elle ne règle pas ses allures.
function dessinerZones(z){if(suivi()||!D.fiche){z.replaceChildren();z.cle=null;return}const o=ongletDe(),i=D.fiche.infos||{};if(!change(z,vu?.id,o,i.seuil_course,i.temps_5,i.temps_10,i.records,i.seuil_natation,i.fc_max,ftp(),seuilC()?0:seuilEstime(),miles))return;
 z.append(segments(choixZones(),o,v=>{ongletZ={qui:vu?.id||user.id,o:v};dessinerZones(z)}),({Course:carteAllures,'Vélo':carteVelo,Natation:carteNatation,coeur:carteCoeur})[o]())}
function ouvrirZones(o){ongletZ={qui:vu?.id||user.id,o};if(vu){const z=$('s-obj').querySelector('.zones');if(z){dessinerZones(z);z.scrollIntoView({behavior:'smooth',block:'start'})}}else{dessinerZones($('pro-allures'));pageAna('allures')}}
