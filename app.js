'use strict';
// Clé publique : elle ne donne accès à rien sans connexion. Les droits sont appliqués par la base.
const URL_BASE='https://fycmhjjvungovkvnllei.supabase.co',CLE_PUBLIQUE='sb_publishable_vZZ7_trn7i5RCCFqBYJKaQ_cuIHsKiL';
const sb=supabase.createClient(URL_BASE,CLE_PUBLIQUE);
const $=i=>document.getElementById(i);
function el(t,c,x){const e=document.createElement(t);if(c)e.className=c;if(x!=null)e.textContent=x;return e}
function card(title,sub,tag,btn){const c=el(btn?'button':'div','card row'+(btn?' open':'')),l=el('div');l.append(el('b','',title),el('div','mut',sub));c.append(l);if(tag)c.append(el('span','tag',tag));return c}
const TABS=['sem','add','plan','sea','par','pro','obj'];
let tab='sem',retour=0;
function show(t){document.querySelectorAll('section').forEach(s=>s.hidden=s.id!=='s-'+t);document.querySelector('nav').hidden=t==='login';if(TABS.includes(t)){tab=t;document.querySelectorAll('nav button').forEach(b=>{const on=b.dataset.t===t;b.setAttribute('aria-selected',on);if(on)b.scrollIntoView({inline:'center',block:'nearest'})})}scrollTo(0,0)}
document.querySelectorAll('nav button').forEach(b=>b.onclick=()=>show(b.dataset.t));

const iso=x=>x.getFullYear()+'-'+String(x.getMonth()+1).padStart(2,'0')+'-'+String(x.getDate()).padStart(2,'0');
const fr=(d,an)=>new Date(d+'T12:00').toLocaleDateString('fr-BE',{weekday:'short',day:'numeric',month:'short',...(an&&{year:'numeric'})});
const dur=s=>{const m=Math.round(s/60);return Math.floor(m/60)+' h '+String(m%60).padStart(2,'0')};
const chrono=s=>s>=3600?Math.floor(s/3600)+':'+String(Math.floor(s%3600/60)).padStart(2,'0')+':'+String(Math.round(s%60)).padStart(2,'0'):Math.floor(s/60)+':'+String(Math.floor(s%60)).padStart(2,'0');
const dec=(x,n=1)=>Number(x).toFixed(n).replace('.',',');
const kms=x=>dec(x,2).replace(/,?0+$/,'');
const allure=(s,km)=>{const p=Math.round(s/km);return Math.floor(p/60)+':'+String(p%60).padStart(2,'0')+' /km'};

let user=null,D={fiche:null,sync:null,sorties:[]},visibles=30,charge=0;
const CACHE='carnet.cache',LOCAL='carnet.sorties';
const ftp=()=>D.fiche?.ftp||null;
function zone(r){const w=r.w_norm||r.w_moy;if(r.sport!=='Vélo'||!w||!ftp())return'';const p=w/ftp();return p<.56?'Récup':p<.76?'Endurance':p<.91?'Tempo':'Seuil et plus'}

// Une sortie saisie à la main disparaît quand la même arrive de Garmin.
function sansDoublons(l){const g=l.filter(r=>r.source==='garmin');return l.filter(r=>r.source==='garmin'||!g.some(x=>x.d===r.d&&x.sport===r.sport&&Math.abs(x.km-r.km)<=Math.max(.5,r.km*.05)))}

function ride(r,an){const bits=[];if(r.km>0)bits.push(kms(r.km)+' km');bits.push(dur(r.duree_s));if(r.w_moy)bits.push(r.w_moy+' W');
 const c=card(fr(r.d,an)+' · '+r.sport,bits.join(' · '),zone(r)||null,true);c.type='button';c.onclick=()=>ouvrir(r);return c}

function page(id,p){const s=$(id);s.replaceChildren();if(!p)return;s.append(el('h1','',p.titre));let grille=null;
 for(const b of p.blocs||[]){if(b.grand){if(!grille){grille=el('div','grid');s.append(grille)}const c=el('div','card');c.append(el('div','mut',b.grand),el('div','big',b.valeur));grille.append(c);continue}
  grille=null;if(b.h2)s.append(el('h2','',b.h2));else if(b.info)s.append(el('div','card mut',b.info));else{const c=el('div','card');c.append(el('b','',b.t),el('div','mut',b.s));s.append(c)}}
 if(p.note)s.append(el('p','mut',p.note))}

function draw(){
 const now=new Date(),mon=new Date(now);mon.setDate(now.getDate()-(now.getDay()+6)%7);const end=new Date(mon);end.setDate(mon.getDate()+6);
 const all=sansDoublons(D.sorties),dans=r=>r.d>=iso(mon)&&r.d<=iso(end);
 const cle=r=>r.debut||r.d,week=all.filter(dans).sort((a,b)=>cle(a)<cle(b)?-1:1),others=all.filter(r=>!dans(r)).sort((a,b)=>cle(a)<cle(b)?1:-1);
 $('total').textContent=week.length+(week.length>1?' sorties · ':' sortie · ')+dur(week.reduce((s,r)=>s+r.duree_s,0))+' · '+dec(week.reduce((s,r)=>s+ +r.km,0))+' km';
 $('rides').replaceChildren(...week.map(r=>ride(r)));
 $('old').hidden=!others.length;$('old-t').textContent='Autres semaines ('+others.length+')';
 $('others').replaceChildren(...others.slice(0,visibles).map(r=>ride(r,true)));$('more').hidden=others.length<=visibles;
 const c=D.fiche?.contenu||{},plan=(c.avenir||[]).filter(p=>p.d>=iso(now));
 $('plan').replaceChildren(...plan.map(p=>card(fr(p.d)+' · '+p.t,p.s)));
 if(!plan.length)$('plan').append(el('div','card mut','Rien de prévu pour le moment.'));
 page('s-plan',c.plan);page('s-sea',c.seances);page('s-par',c.parcours);page('pro',c.profil);page('s-obj',c.objectifs);
 const s=D.sync;$('sync').hidden=!s;
 if(s){const m=s.dernier_succes?Math.round((Date.now()-new Date(s.dernier_succes))/6e4):null;
  const quand=m==null?'':m<1?"à l'instant":m<60?'il y a '+m+' min':m<1440?'il y a '+Math.round(m/60)+' h':'il y a '+Math.round(m/1440)+' j';
  const att=D.sorties.filter(r=>r.detail_etat==='attente').length;
  $('sync-t').textContent=(s.erreur?s.erreur+(quand?' Dernière réussite '+quand+'.':''):quand?'Garmin actualisé '+quand:'Garmin : en attente')+(!s.erreur&&!s.historique_fini&&quand?' · historique en cours':'')+(att?' · '+att+' à analyser':'')}
}

async function tout(){const l=[];for(let i=0;;i+=1000){const{data,error}=await sb.from('sorties').select('id,source,d,debut,sport,nom,km,duree_s,deplus,w_moy,w_norm,w_max,cadence,detail_etat').order('d',{ascending:false}).order('id').range(i,i+999);if(error)throw error;l.push(...data);if(data.length<1000)return l}}
async function refresh(){if(!user)return;const n=++charge,qui=user.id;
 try{const[a,b,c]=await Promise.all([sb.from('sportifs').select('ftp,contenu').maybeSingle(),sb.from('garmin_sync').select('historique_fini,dernier_succes,erreur').maybeSingle(),tout()]);
  if(a.error||b.error)throw a.error||b.error;if(n!==charge||user?.id!==qui)return;
  D={fiche:a.data,sync:b.data,sorties:c};
  try{localStorage.setItem(CACHE,JSON.stringify({qui,D}))}catch{}
  draw();if(!a.data)$('total').textContent="Ton compte n'est pas encore activé."}
 catch(e){if(n===charge){$('sync').hidden=false;$('sync-t').textContent='Hors ligne : dernières données enregistrées.'}}}

// Les sorties saisies avant la connexion étaient sur l'appareil : on les envoie une seule fois.
async function reprendre(){let l;try{l=JSON.parse(localStorage.getItem(LOCAL)||'[]')}catch{return}if(!Array.isArray(l)||!l.length)return;
 const{error}=await sb.from('sorties').upsert(l.map(r=>({local_id:String(r.id),d:r.d,sport:r.sp,km:r.km,duree_s:Math.round(r.min*60),w_moy:r.w?Math.round(r.w):null})),{onConflict:'user_id,local_id',ignoreDuplicates:true});
 if(!error)localStorage.removeItem(LOCAL)}

async function entrer(u){if(user?.id===u.id)return;user=u;visibles=30;D={fiche:null,sync:null,sorties:[]};
 try{const c=JSON.parse(localStorage.getItem(CACHE));if(c?.qui===u.id)D=c.D}catch{}
 $('d').value=iso(new Date());draw();if(!D.fiche)$('total').textContent='Chargement…';show('sem');await reprendre();await refresh()}
function sortir(){user=null;D={fiche:null,sync:null,sorties:[]};localStorage.removeItem(CACHE);draw();$('det').replaceChildren();show('login')}
// setTimeout : supabase-js déconseille d'appeler la base depuis ce rappel.
sb.auth.onAuthStateChange((e,s)=>setTimeout(()=>s?.user?entrer(s.user):(e==='SIGNED_OUT'||e==='INITIAL_SESSION')&&sortir(),0));

$('lf').onsubmit=async e=>{e.preventDefault();const b=e.submitter;if(b)b.disabled=true;$('lmsg').textContent='';
 const{error}=await sb.auth.signInWithPassword({email:$('em').value.trim(),password:$('pw').value});if(b)b.disabled=false;
 if(error)$('lmsg').textContent=error.status===400?'Adresse ou mot de passe incorrect.':'Connexion impossible. Vérifie ta connexion internet.';else $('pw').value=''};
$('out').onclick=()=>sb.auth.signOut({scope:'local'});
$('more').onclick=()=>{visibles+=30;draw()};

$('f').onsubmit=async e=>{e.preventDefault();const n=id=>Number($(id).value.trim().replace(',','.')),sport=$('sp').value,km=n('km'),min=n('min'),w=sport==='Vélo'?Math.round(n('w')||0):0,b=e.submitter;
 if(!(km>0&&min>0)){$('msg').textContent='Vérifie la distance et la durée.';return}
 if(b)b.disabled=true;const{error}=await sb.from('sorties').insert({d:$('d').value,sport,km,duree_s:Math.round(min*60),w_moy:w||null});if(b)b.disabled=false;
 if(error){$('msg').textContent="La sortie n'a pas été enregistrée. Réessaie.";return}
 $('f').reset();$('d').value=iso(new Date());$('msg').textContent='';show('sem');refresh()};

$('sync-b').onclick=async()=>{const b=$('sync-b');b.disabled=true;$('sync-t').textContent='Recherche de nouvelles sorties…';
 const{error}=await sb.functions.invoke('garmin-sync',{method:'POST'});let m='';
 if(error)try{m=(await error.context.json()).erreur}catch{m='Actualisation impossible pour le moment.'}
 await refresh();if(m)$('sync-t').textContent=m;b.disabled=false};

// ---- Détail d'une sortie ----
$('back').onclick=()=>{const y=retour;show(tab);scrollTo(0,y)};
async function ouvrir(r){retour=scrollY;const z=$('det');z.replaceChildren();
 z.append(el('h1','',r.nom||r.sport),el('div','mut',new Date(r.d+'T12:00').toLocaleDateString('fr-BE',{weekday:'long',day:'numeric',month:'long',year:'numeric'})+(r.debut?' à '+r.debut.slice(11,16):'')));
 const t=el('div','tiles'),tuile=(n,v)=>{if(v==null||v==='')return;const c=el('div','card');c.append(el('div','mut',n),el('div','big',v));t.append(c)};
 if(r.km>0)tuile('Distance',kms(r.km)+' km');tuile('Durée',dur(r.duree_s));
 if(r.km>0&&r.sport==='Vélo')tuile('Vitesse',dec(r.km/r.duree_s*3600)+' km/h');if(r.km>0&&r.sport==='Course')tuile('Allure',allure(r.duree_s,r.km));
 tuile('Dénivelé',r.deplus&&r.deplus+' m');z.append(t);show('det');
 const suite=el('div');z.append(suite);
 if(r.source==='manuel'){tuile('Puissance',r.w_moy&&r.w_moy+' W');const b=el('button','alt','Supprimer cette sortie');let arme=false;b.type='button';b.onclick=async()=>{if(!arme){arme=true;b.textContent='Confirmer la suppression';return}const{error}=await sb.from('sorties').delete().eq('id',r.id);if(error){b.textContent='Échec, réessaie';return}show('sem');refresh()};suite.append(b);return}
 suite.append(el('p','mut','Chargement…'));
 const{data,error}=await sb.from('sorties').select('detail,detail_etat').eq('id',r.id).maybeSingle();suite.replaceChildren();
 const a=data?.detail;
 tuile('Cadence',r.cadence&&r.cadence+' tr/min');
 if(error){suite.append(el('p','mut','Analyse indisponible hors ligne.'));return}
 if(!a?.puissance){tuile('Watts moy.',r.w_moy&&r.w_moy+' W');tuile('Normalisés',r.w_norm&&r.w_norm+' W')}
 if(!a){suite.append(el('p','mut',data?.detail_etat==='attente'?"L'analyse détaillée arrive à une prochaine actualisation.":"Pas de fichier détaillé pour cette sortie."));return}
 if(a.puissance){tuile('Watts moy.',a.moy+' W');tuile('Normalisés',a.np&&a.np+' W');tuile('Maximum',a.max+' W');
  if(a.if){tuile('Intensité',Math.round(a.if*100)+' %');tuile('Charge (TSS)',a.tss)}tuile('Travail',a.kj+' kJ');
  const l=lecture(a);if(l.length){suite.append(el('h2','','Analyse'));const c=el('div','card'),u=el('ul');l.forEach(x=>u.append(el('li','',x)));c.append(u);suite.append(c)}
  suite.append(el('h2','','Puissance (W)'));const c=el('div','card');c.append(courbe(a));suite.append(c);
  if(a.zones){suite.append(el('h2','','Temps par zone'));const c=el('div','card'),tot=a.zones.reduce((s,x)=>s+x,0),mx=Math.max(...a.zones);
   ['Récup','Endurance','Tempo','Seuil','VO₂max','Anaérobie'].forEach((n,i)=>{const d=el('div','zone'),b=el('i');b.style.width=a.zones[i]/mx*100+'%';const w=el('span');w.append(b);d.append(el('span','',n),w,el('span','',chrono(a.zones[i])+' · '+Math.round(a.zones[i]/tot*100)+' %'));c.append(d)});c.append(el('p','mut','Zones calculées avec une FTP de '+a.ftp+' W.'));suite.append(c)}
  const noms={5:'5 s',60:'1 min',300:'5 min',1200:'20 min',3600:'1 h'},be=Object.entries(a.best||{});
  if(be.length){suite.append(el('h2','','Meilleurs efforts'));suite.append(table(['Durée','Watts',...(a.ftp?['% FTP']:[])],be.map(([k,v])=>[noms[k],v,...(a.ftp?[Math.round(v/a.ftp*100)+' %']:[])])))}}
 if(a.tours?.length>1){const W=a.tours.some(x=>x.w),course=r.sport==='Course';suite.append(el('h2','','Tours'));
  suite.append(table(['Tour','Durée','km',...(course?['Allure']:[]),...(W?['Watts']:[]),...(W&&!course?['Norm.']:[])],a.tours.map((x,i)=>[i+1,chrono(x.s),dec(x.km,2),...(course?[x.km>.02?allure(x.s,x.km).replace(' /km',''):'–']:[]),...(W?[x.w??'–']:[]),...(W&&!course?[x.np??'–']:[])])))}}
function table(h,l){const c=el('div','card'),t=el('table'),a=el('tr');h.forEach(x=>a.append(el('th','',x)));t.append(a);l.forEach(r=>{const y=el('tr');r.forEach(x=>y.append(el('td','',x)));t.append(y)});c.append(t);return c}

function lecture(a){const l=[];
 if(a.if){const p=Math.round(a.if*100);l.push((a.if<.56?'Récupération':a.if<.76?'Endurance':a.if<.88?'Tempo':a.if<.96?'Sortie soutenue, juste sous le seuil':a.if<=1.05?'Sortie au seuil':'Sortie au-dessus du seuil')+' : puissance normalisée à '+p+' % de ta FTP.');
  if(a.if>1.05&&a.s>=3000)l.push('Tenir plus de 105 % pendant '+dur(a.s)+' est inhabituel : ta FTP est peut-être sous-estimée, ou le capteur mal calibré.');
  l.push('Charge de '+a.tss+' TSS : '+(a.tss<150?'normalement récupérée en un jour.':a.tss<300?'une fatigue peut rester le lendemain.':a.tss<450?'compte environ deux jours de fatigue.':'sortie très lourde, plusieurs jours de récupération.'))}
 if(a.vi)l.push(a.vi<=1.05?'Effort très régulier.':a.vi<=1.13?'Effort assez variable, typique d\'un parcours vallonné.':'Effort très irrégulier : bosses, relances ou intervalles.');
 if(a.s>=3600&&a.moitie1){const d=Math.round((a.moitie2/a.moitie1-1)*100);l.push(Math.abs(d)<5?'Puissance stable entre les deux moitiés ('+a.moitie1+' puis '+a.moitie2+' W).':d<0?'Deuxième moitié plus faible de '+-d+' % ('+a.moitie1+' puis '+a.moitie2+' W).':'Deuxième moitié plus forte de '+d+' % ('+a.moitie1+' puis '+a.moitie2+' W).')}
 return l}

function courbe(a){const L=320,H=150,g=30,bas=18,v=a.courbe,ns='http://www.w3.org/2000/svg',S=(t,o,x)=>{const e=document.createElementNS(ns,t);for(const k in o)e.setAttribute(k,o[k]);if(x!=null)e.textContent=x;return e};
 const mx=Math.max(100,...v,a.ftp||0),pas=mx>400?200:mx>200?100:50,haut=Math.ceil(mx/pas)*pas,X=i=>g+i/Math.max(1,v.length-1)*(L-g-4),Y=w=>6+(1-w/haut)*(H-bas-6);
 const d=el('div','plot'),s=S('svg',{viewBox:`0 0 ${L} ${H}`,role:'img','aria-label':`Puissance dans le temps : moyenne ${a.moy} W, maximum ${a.max} W`});
 for(let w=0;w<=haut;w+=pas)s.append(S('line',{x1:g,x2:L-4,y1:Y(w),y2:Y(w),stroke:'var(--line)','stroke-width':1}),S('text',{x:g-5,y:Y(w)+3.5,'text-anchor':'end','font-size':10,fill:'var(--mut)'},w));
 const pts=v.map((w,i)=>X(i).toFixed(1)+','+Y(w).toFixed(1)).join(' ');
 s.append(S('polygon',{points:`${X(0)},${Y(0)} ${pts} ${X(v.length-1)},${Y(0)}`,fill:'var(--acc)','fill-opacity':.12}),S('polyline',{points:pts,fill:'none',stroke:'var(--acc)','stroke-width':1.6,'stroke-linejoin':'round'}));
 if(a.ftp)s.append(S('line',{x1:g,x2:L-4,y1:Y(a.ftp),y2:Y(a.ftp),stroke:'var(--mut)','stroke-width':1,'stroke-dasharray':'4 3'}),S('text',{x:L-4,y:Y(a.ftp)-3,'text-anchor':'end','font-size':10,fill:'var(--ink)',stroke:'var(--card)','stroke-width':3,'paint-order':'stroke'},'FTP'));
 [0,.5,1].forEach((p,i)=>s.append(S('text',{x:X(p*(v.length-1)),y:H-4,'text-anchor':['start','middle','end'][i],'font-size':10,fill:'var(--mut)'},dur(a.s*p))));
 const trait=S('line',{y1:6,y2:H-bas,stroke:'var(--ink)','stroke-width':1,visibility:'hidden'}),tip=el('div','tip');tip.hidden=true;s.append(trait);d.append(s,tip);
 d.onpointermove=d.onpointerdown=e=>{const b=s.getBoundingClientRect(),x=(e.clientX-b.left)/b.width*L,i=Math.max(0,Math.min(v.length-1,Math.round((x-g)/(L-g-4)*(v.length-1))));trait.setAttribute('x1',X(i));trait.setAttribute('x2',X(i));trait.setAttribute('visibility','visible');tip.hidden=false;tip.textContent=chrono(i*a.pas)+' · '+v[i]+' W';tip.style.left=Math.max(50,Math.min(b.width-50,X(i)/L*b.width))+'px'};
 d.onpointerleave=()=>{tip.hidden=true;trait.setAttribute('visibility','hidden')};return d}

addEventListener('online',refresh);document.addEventListener('visibilitychange',()=>{if(!document.hidden)refresh()});
if('serviceWorker'in navigator)navigator.serviceWorker.register('sw.js').catch(()=>{});
