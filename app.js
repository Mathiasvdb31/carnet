'use strict';
// Clé publique : elle ne donne accès à rien sans connexion. Les droits sont appliqués par la base.
const URL_BASE='https://fycmhjjvungovkvnllei.supabase.co',CLE_PUBLIQUE='sb_publishable_vZZ7_trn7i5RCCFqBYJKaQ_cuIHsKiL';
const sb=supabase.createClient(URL_BASE,CLE_PUBLIQUE);

// ---- Navigation ----
const CAL=['sem','dispo','add','obj'],MENU=[...CAL,'chat','ath','pro','reg'];
let page_='login',avant='sem',hauteur=0;
// Sur un grand écran : menu à gauche et semaine en 7 colonnes. Le téléphone garde sa présentation.
const PC=matchMedia('(min-width:1100px)');PC.onchange=()=>{draw();show(page_)};
function show(t){if(MENU.includes(page_)&&!MENU.includes(t)){avant=page_;hauteur=scrollY}page_=t;
 document.querySelectorAll('main>section').forEach(s=>s.hidden=s.id!=='s-'+t);$('tete').hidden=!CAL.includes(t);
 const seul=['login','inv'].includes(t);document.querySelector('nav').hidden=seul||(!PC.matches&&['det','prev'].includes(t));$('flotte').hidden=seul||(!PC.matches&&t==='prev');document.body.classList.toggle('menu',PC.matches&&!seul);$('analyser').hidden=t!=='det'||!$('analyser').onclick||!!vu;$('ch-f').hidden=t!=='chat';
 document.querySelectorAll('nav button').forEach(b=>b.toggleAttribute('aria-current',b.dataset.n===(vu?'ath':CAL.includes(t)?'cal':t==='conv'?'chat':t==='sous'?'reg':t==='ana'?'pro':t)));
 document.querySelectorAll('#puces button').forEach(b=>{const on=b.dataset.t===t;b.toggleAttribute('aria-current',on);if(on)$('puces').scrollTo({left:b.offsetLeft-120})});if(t!=='chat'&&window.annulerDictee)annulerDictee();scrollTo(0,0)}
let dernierCal='sem';
document.querySelectorAll('#puces button').forEach(b=>b.onclick=()=>show(dernierCal=b.dataset.t));
document.querySelectorAll('nav button').forEach(b=>b.onclick=()=>{const n=b.dataset.n,dans=CAL.includes(page_)&&!vu;if(vu)fermerAthlete();if(n==='ath')chargerAthletes();show(n==='cal'?(dans?dernierCal='sem':dernierCal):n)});
$('back').onclick=()=>{const y=hauteur;show(avant);scrollTo(0,y)};

// ---- Dates et textes ----
const iso=x=>x.getFullYear()+'-'+String(x.getMonth()+1).padStart(2,'0')+'-'+String(x.getDate()).padStart(2,'0');
const midi=d=>new Date(d+'T12:00'),plusJ=(d,n)=>{const x=midi(d);x.setDate(x.getDate()+n);return iso(x)};
const lundi=d=>plusJ(d,-((midi(d).getDay()+6)%7)),auj=()=>iso(new Date());
const kms=x=>dec(enKm(x),2).replace(/,?0+$/,'')+UK();
const allure=(s,km)=>{const p=Math.round(s/enKm(km));return Math.floor(p/60)+':'+String(p%60).padStart(2,'0')+' /'+UK().trim()};
const longue=d=>midi(d).toLocaleDateString('fr-BE',{weekday:'long',day:'numeric',month:'long',...(d.slice(0,4)!==auj().slice(0,4)&&{year:'numeric'})});

// ---- Données ----
const VIDE=()=>({fiche:null,sync:null,nolio:null,coach:null,suivi:null,sorties:[],prevues:[],dispos:[],retours:[],mots:[],sante:[],montre:null,minis:{}});
// vu : l'athlète regardé par son coach. Ses données passent par des fonctions qui vérifient ce lien.
let vu=null;const lire=(t,c)=>vu?sb.rpc('athlete_'+t,{p:vu.id}).select(c):sb.from(t).select(c);
let user=null,D=VIDE(),semaines=8,charge=0;
const ouvertes=new Map(),CACHE='carnet.cache2',LOCAL='carnet.sorties';
// Une personne suivie par un coach dans Carnet ne change pas son plan elle-même (la base le refuse aussi).
const suivi=()=>!vu&&!!D.fiche?.coach_id;
const ftp=()=>D.fiche?.ftp||null;
const prevSec=p=>p.blocs?p.blocs.reduce((s,b)=>s+b.min*60,0):0;
const prevCharge=p=>p.blocs?Math.round(p.blocs.reduce((s,b)=>s+b.min/60*part(b)**2*100,0)):0;

// Une sortie en double n'est montrée qu'une fois : Garmin d'abord, puis le fichier, puis la saisie à la main.
const RANG={garmin:2,fichier:1,manuel:0};
function sansDoublons(l){if(!vu&&regl('doublons')===false)return l;const g=l.filter(r=>RANG[r.source]);return l.filter(r=>!g.some(x=>RANG[x.source]>RANG[r.source]&&x.d===r.d&&x.sport===r.sport&&Math.abs(x.km-r.km)<=Math.max(.5,r.km*.05)&&(r.source==='manuel'||Math.abs(x.duree_s-r.duree_s)<=Math.max(300,r.duree_s*.1))))}

const dispo=d=>D.dispos.find(x=>x.d===d)?.minutes;
// Relie chaque séance prévue à la sortie du même jour et du même sport.
let faites=[],lien=new Map(),realisee=new Map(),seancesLa=new Set();
function relier(){faites=sansDoublons(D.sorties);lien=new Map();realisee=new Map();
 for(const p of D.prevues){if(p.masquee)continue;const r=faites.filter(r=>r.d===p.d&&r.sport===p.sport&&!lien.has(r.id)).sort((a,b)=>b.duree_s-a.duree_s)[0];if(r){lien.set(r.id,p);realisee.set(p.id,r)}}seancesLa=new Set([...faites,...D.prevues].map(x=>x.id))}

// Score : durée à ±10 % et intensité à ±7 points = 100, puis des points en moins selon l'écart.
function score(r){const p=lien.get(r.id),s=p&&prevSec(p);if(!s)return null;const e=r.duree_s/s-1;let n=100-Math.min(60,Math.max(0,Math.abs(e)-.1)*100);
 const t=[`Durée : ${dur(r.duree_s)} pour ${dur(s)} ${s>=7200||s<3600?'prévues':'prévue'}${Math.abs(e)<=.1?', dans la cible':''}.`];
 if(r.sport==='Vélo'&&r.fi){const v=Math.sqrt(prevCharge(p)/100/(s/3600)),x=r.fi-v;n-=Math.min(40,Math.max(0,Math.abs(x)-.07)*200);t.push(`Intensité : ${Math.round(r.fi*100)} % de la FTP pour environ ${Math.round(v*100)} % prévus${Math.abs(x)<=.07?', dans la cible':x>0?', plus dur que prévu':', plus facile que prévu'}.`)}
 return{n:Math.round(n),t:t.join(' ')}}

// ---- Cartes ----
const ETIQ={coach:'Coach',nolio:'Coach'};
function carteSortie(r,action){const c=el('button','card sortie'),a=el('div','l1'),b=el('div','l2');c.type='button';const n=score(r);
 a.append(icone(ICONES[r.sport]||'autre'),el('b','',r.nom||r.sport));if(n)a.append(el('span','note-sur',n.n+'/100'));
 const t=el('span','',r.km>0?kms(r.km):dur(r.duree_s));if(r.km>0)t.append(el('i','',' · '+dur(r.duree_s)));b.append(t);
 const m=D.minis[r.id];if(m?.length)b.append(barres(blocsFaits(m,r.sport==='Vélo'&&r.fi?ftp():null),150,26,'Déroulé de la sortie'));
 c.append(a,b,...reperes(lien.get(r.id),r));c.onclick=action||(()=>ouvrir(r));return c}
function cartePrevue(p,action){const c=el(action===null?'div':'button','card sortie prevu'),a=el('div','l1'),b=el('div','l2'),s=prevSec(p);if(action!==null){c.type='button';c.onclick=action||(()=>ouvrirPrevue(p))}
 if(p.d<auj()&&!realisee.has(p.id))c.classList.add('passee');
 c.append(el('span','etiq',p.masquee?'Retirée':ETIQ[p.origine]||'Plan'));if(p.masquee)c.classList.add('passee');a.append(icone(ICONES[p.sport]||'autre'),el('b','',p.titre));c.append(a);
 if(s){const t=el('span','',dur(s)),q=prevCharge(p);if(q&&p.sport==='Vélo')t.append(el('i','',' · Charge ≈ '+q));b.append(t,barres(blocsPrevus(p.blocs),150,12,'Déroulé prévu'))}else if(p.detail)b.append(el('span','txt',p.detail.length>140?p.detail.slice(0,140)+'…':p.detail));
 if(b.childNodes.length)c.append(b);c.append(...reperes(p,realisee.get(p.id)));return c}
function jour(d,cartes){const j=el('div','jour'),x=el('div','date'+(d===auj()?' auj':'')),w=el('div'),m=vu&&d>=auj()?dispo(d):undefined;x.append(midi(d).toLocaleDateString('fr-BE',{weekday:'short'}).replace('.',''),el('b','',midi(d).getDate()));if(m!==undefined)x.append(el('small',m?'':'non',m?hm(m):'pas dispo'));w.append(...cartes);j.append(x,w);return j}

// ---- Calendrier ----
function nomSemaine(l){const n=Math.round((midi(l)-midi(lundi(auj())))/6048e5);if(n===0)return'Cette semaine';if(n===1)return'La semaine prochaine';if(n===-1)return'La semaine dernière';
 const o={day:'numeric',month:'short',...(l.slice(0,4)!==auj().slice(0,4)&&n<-8&&{year:'numeric'})},f=plusJ(l,6);return midi(l).toLocaleDateString('fr-BE',{day:'numeric',...(l.slice(5,7)!==f.slice(5,7)&&{month:'short'})})+' – '+midi(f).toLocaleDateString('fr-BE',o)}
function semaine(l,rs,ps){const z=el('div','sem'),h=el('button'),g=el('div'),s=el('div','mut'),corps=el('div'),fin=plusJ(l,6),actuelle=l===lundi(auj()),ouverte=ouvertes.get(l)??(l>=lundi(auj())&&(ps.length>0||l<=plusJ(lundi(auj()),14)));
 const fait=rs.reduce((a,r)=>a+r.duree_s,0),tss=rs.reduce((a,r)=>a+(+r.tss||0),0),reste=ps.filter(p=>!p.masquee&&!realisee.has(p.id)&&p.d>=auj()).reduce((a,p)=>a+prevSec(p),0);
 const bout=(v,t)=>{if(s.childNodes.length)s.append(' · ');s.append(el('b','',v),t)};
 if(fait||fin<auj())bout(dur(fait),rs.length?` en ${rs.length} sortie${rs.length>1?'s':''}`:'');if(tss){s.append(' · Charge ');s.append(el('b','',tss))}if(reste)bout(dur(reste),fait?' encore prévues':' prévues');if(!s.childNodes.length){const n=ps.filter(p=>p.sport!=='Repos'&&!p.masquee).length;s.textContent=n?n+(n>1?' séances prévues':' séance prévue'):'Rien pour le moment'}
 const libres=vu?D.dispos.filter(x=>x.d>=auj()&&x.d>=l&&x.d<=fin&&x.minutes).length:0;if(libres)s.append(` · ${libres} jour${libres>1?'s':''} dispo`);
 h.type='button';h.setAttribute('aria-expanded',ouverte);g.append(el('h2','',nomSemaine(l)),s);h.append(g,icone('bas'));h.onclick=()=>{ouvertes.set(l,!ouverte);draw()};z.append(h,corps);if(!ouverte)return z;if(PC.matches)corps.className='sept';
 for(let d=l;d<=fin;d=plusJ(d,1)){const c=[...rs.filter(r=>r.d===d).sort((a,b)=>(a.debut||'')<(b.debut||'')?-1:1).map(r=>carteSortie(r)),...ps.filter(p=>p.d===d&&(!realisee.has(p.id)||testANoter(p))&&!(p.sport==='Repos'&&d<auj())).flatMap(p=>[cartePrevue(p),...(estHT(p)&&pourTrainer(p)&&d>=auj()&&!realisee.has(p.id)?[lienHT(p)]:[])])];
  if(PC.matches){if(D.fiche&&d>=auj()&&!suivi()){const b=el('button','plusjour');b.type='button';b.setAttribute('aria-label','Prévoir une séance le '+longue(d));b.append(icone('plus'));b.onclick=()=>editer(null,d);c.push(b)}corps.append(jour(d,c))}
  else if(c.length)corps.append(jour(d,c));else if(vu&&d>=auj()&&dispo(d)){const b=el('button','card mut libre','Prévoir une séance');b.type='button';b.prepend(icone('plus'));b.onclick=()=>editer(null,d);corps.append(jour(d,[b]))}else if(actuelle&&d===auj())corps.append(jour(d,[el('div','card mut','Rien de prévu aujourd\'hui.')]))}
 return z}

function page(id,p){const s=$(id);s.replaceChildren();if(!p)return;if(id!=='pro')s.append(el('h1','',p.titre));let grille=null;
 for(const b of p.blocs||[]){if(b.grand){if(!grille){grille=el('div','grid');s.append(grille)}const c=el('div','card');c.append(el('div','mut',b.grand),el('div','big',b.grand==='FTP'&&ftp()?ftp()+' W':b.valeur));grille.append(c);continue}
  grille=null;if(b.h2)s.append(el('h2','',b.h2));else if(b.info)s.append(el('div','card mut',b.info));else{const c=el('div','card');c.append(el('b','',b.t),el('div','mut',b.s));s.append(c)}}
 if(p.note)s.append(el('p','mut',p.note))}

function draw(){relier();const cette=lundi(auj()),sem=new Map([[cette,[[],[]]]]);
 const dans=(d,i,x)=>{const l=lundi(d);if(!sem.has(l))sem.set(l,[[],[]]);sem.get(l)[i].push(x)};faites.forEach(r=>dans(r.d,0,r));D.prevues.forEach(p=>(vu||!p.masquee)&&dans(p.d,1,p));
 if(vu)for(const x of D.dispos)if(x.d>=auj()&&!sem.has(lundi(x.d)))sem.set(lundi(x.d),[[],[]]);
 if(PC.matches)for(const n of[7,14,21])if(!sem.has(plusJ(cette,n)))sem.set(plusJ(cette,n),[[],[]]);
 const cles=[...sem.keys()].sort(),avenir=cles.filter(l=>l>=cette),passe=cles.filter(l=>l<cette&&(sem.get(l)[0].length||l>=plusJ(cette,-7))).reverse();
 if(D.fiche)$('futur').replaceChildren(...avenir.map(l=>semaine(l,...sem.get(l))));
 $('passe').replaceChildren(...passe.slice(0,semaines).map(l=>semaine(l,...sem.get(l))));$('more').hidden=passe.length<=semaines;
 const c=D.fiche?.contenu||{};if(!vu&&D.prevues.some(p=>p.d>=auj()&&!p.masquee))$('futur').append(el('p','mut',suivi()?'Une séance trop dure, un empêchement ? Touche la séance et écris à ton coach, ou dis-le dans le chat : ton coach reçoit un résumé.':(c.plan?.note&&!D.nolio?c.plan.note+' ':'')+'Pour adapter ta semaine, demande-le dans le chat.'));
 if(!vu){page('pro',c.profil);if(D.fiche?.prenom)$('pro-t').textContent=D.fiche.prenom;tableauDeBord($('bord'))}page('s-obj',c.objectifs);dessinerCoach();dessinerMots();if(page_==='ana'&&!$('ana').contains(document.activeElement))dessinerAna();
 const s=D.sync;if(vu){$('sync-t').textContent='';chargerMinis();return}$('sync-b').hidden=!s;$('sync-t').textContent='';$('pro-g').textContent='Pas de compte Garmin relié. Ajoute tes sorties avec leur fichier (juste en dessous) ou à la main, dans « Ajouter ».';
 if(s){const m=s.dernier_succes?Math.round((Date.now()-new Date(s.dernier_succes))/6e4):null;
  const quand=m==null?'':m<1?"à l'instant":m<60?'il y a '+m+' min':m<1440?'il y a '+Math.round(m/60)+' h':'il y a '+Math.round(m/1440)+' j';
  const att=D.sorties.filter(r=>r.detail_etat==='attente').length,n=D.sorties.filter(r=>r.source==='garmin').length;
  const t=(s.erreur?s.erreur+(quand?' Dernière réussite '+quand+'.':''):quand?'Garmin actualisé '+quand:'Garmin : en attente')+(!s.erreur&&!s.historique_fini&&quand?' · historique en cours':'')+(att?' · '+att+' à analyser':'');
  $('sync-t').textContent=t;$('pro-g').textContent=t+(n?` · ${n} sorties importées`:'')}
 if(window.dessinerChat)dessinerChat();chargerMinis()}

// Les mini-graphiques ne sont demandés que pour les semaines affichées.
let minisEnCours=false;
async function chargerMinis(){if(minisEnCours||!user)return;const cette=lundi(auj()),ids=faites.filter(r=>r.detail_etat==='ok'&&!(r.id in D.minis)&&(ouvertes.get(lundi(r.d))??lundi(r.d)>=cette)).slice(0,60).map(r=>r.id);const last=faites.find(r=>r.detail_etat==='ok');if(last&&!(last.id in D.minis)&&!ids.includes(last.id))ids.push(last.id);
 if(!ids.length)return;minisEnCours=true;const qui=user.id,v=vu,{data,error}=await lire('sorties','id,b:detail->blocs').in('id',ids);minisEnCours=false;
 if(error||user?.id!==qui||vu!==v){if(vu!==v)chargerMinis();return}ids.forEach(i=>D.minis[i]=data.find(x=>x.id===i)?.b||[]);garder();draw()}
function garder(){if(vu)return;try{localStorage.setItem(CACHE,JSON.stringify({qui:user.id,D:{...D,sante:[]}}))}catch{}}

async function tout(){const l=[];for(let i=0;;i+=1000){const{data,error}=await lire('sorties','id,source,d,debut,sport,nom,km,duree_s,deplus,w_moy,w_norm,w_max,cadence,note,detail_etat,tss:detail->tss,fi:detail->if').eq('cachee',false).order('d',{ascending:false}).order('debut',{ascending:false,nullsFirst:false}).order('id').range(i,i+999);if(error)throw error;l.push(...data);if(data.length<1000)return l}}
const horsLigne=()=>$('sync-t').textContent='Hors ligne : dernières données enregistrées.';
async function refresh(){if(!user)return;const n=++charge,qui=user.id,v=vu,rg=nbRegl;if(!navigator.onLine){horsLigne();return}
 try{const rien={data:null},[a,b,o,k,c,p,u,di,re,sa,mo,mt]=await Promise.all([v?sb.rpc('athlete_fiche',{p:v.id}).maybeSingle():sb.from('sportifs').select('prenom,nom,ftp,ftp_le,contenu,infos,memoire,est_coach,coach_id,reglages').maybeSingle(),v?rien:sb.from('garmin_sync').select('historique_fini,dernier_succes,erreur').maybeSingle(),v?rien:sb.from('nolio_sync').select('nb,dernier_succes,erreur').maybeSingle(),v?rien:sb.rpc('mon_coach'),tout(),lire('prevues','id,d,sport,titre,detail,blocs,origine,masquee').gte('d',plusJ(auj(),-180)).order('d').order('id'),v?sb.from('suivis').select('memoire').eq('athlete_id',v.id).maybeSingle():rien,lire('dispos','d,minutes').gte('d',lundi(auj())).order('d'),lire('retours','id,d,ressenti,texte,maj_le,lu_le,prevue_id').gte('d',plusJ(auj(),-30)).order('d',{ascending:false}),lire('sante','d,poids,fc_repos,vfc,sommeil_s,sommeil_note').gt('d',plusJ(auj(),-366)).order('d'),sb.rpc('montre_etat',v?{p:v.id}:{}).maybeSingle(),lire('mots',CHAMPS_MOTS).order('id',{ascending:false}).limit(1000)]);
  const e=a.error||b.error||o.error||k.error||p.error||u.error||di.error||re.error||sa.error||mo.error||mt.error;if(e)throw e;if(n!==charge||user?.id!==qui||vu!==v)return;
  if(v&&!a.data){fermerAthlete();show('ath');chargerAthletes();return}if(!v&&a.data&&rg!==nbRegl)a.data.reglages=mesReglages;D={fiche:a.data,sync:b.data,nolio:o.data,coach:k.data,suivi:u.data,sorties:c,prevues:p.data,dispos:di.data,retours:re.data,mots:mt.data,sante:sa.data,montre:mo.data,minis:D.minis};if(!v)appliquerReglages();garder();draw();pastille();chargerPhotos();ouvrirLien();
  if(!a.data)$('futur').replaceChildren(el('div','card mut',"Ton compte n'est pas encore activé."))}
 catch(e){if(n===charge)horsLigne()}}

// Les sorties saisies avant la connexion étaient sur l'appareil : on les envoie une seule fois.
async function reprendre(){let l;try{l=JSON.parse(localStorage.getItem(LOCAL)||'[]')}catch{return}if(!Array.isArray(l)||!l.length)return;
 const{error}=await sb.from('sorties').upsert(l.map(r=>({local_id:String(r.id),d:r.d,sport:r.sp,km:r.km,duree_s:Math.round(r.min*60),w_moy:r.w?Math.round(r.w):null})),{onConflict:'user_id,local_id',ignoreDuplicates:true});
 if(!error)localStorage.removeItem(LOCAL)}

async function entrer(u){if(user?.id===u.id)return;user=u;vu=null;semaines=8;ouvertes.clear();D=VIDE();lirePhotos();localStorage.removeItem('carnet.cache');
 try{const c=JSON.parse(localStorage.getItem(CACHE));if(c?.qui===u.id)D={...VIDE(),...c.D}}catch{}
 appliquerReglages();choisis.clear();$('d').value=auj();chatVide();$('futur').replaceChildren(el('p','mut','Chargement…'));draw();show(dernierCal='sem');if(invitation)accueillir();await reprendre();await refresh();revoirAppareil()}
function sortir(){user=null;vu=null;D=VIDE();localStorage.removeItem(CACHE);localStorage.removeItem('carnet.cache');ouvertes.clear();chatVide();$('futur').replaceChildren();draw();$('det').replaceChildren();$('cv').replaceChildren();$('pro-t').textContent='Profil';viderPhotos();viderMots();viderCoach();viderReglages();if(invitation&&page_!=='inv')accueillir();else if(!invitation)show('login')}
// setTimeout : supabase-js déconseille d'appeler la base depuis ce rappel.
addEventListener('DOMContentLoaded',()=>sb.auth.onAuthStateChange((e,s)=>setTimeout(()=>s?.user?entrer(s.user):(e==='SIGNED_OUT'||e==='INITIAL_SESSION')&&sortir(),0)));

$('lf').onsubmit=async e=>{e.preventDefault();const b=e.submitter;if(b)b.disabled=true;$('lmsg').textContent='';
 const{error}=await sb.auth.signInWithPassword({email:$('em').value.trim(),password:$('pw').value});if(b)b.disabled=false;
 if(error)$('lmsg').textContent=error.status===400?'Adresse ou mot de passe incorrect.':'Connexion impossible. Vérifie ta connexion internet.';else $('pw').value=''};
$('more').onclick=()=>{semaines+=12;draw()};

$('f').onsubmit=async e=>{e.preventDefault();const n=id=>Number($(id).value.trim().replace(',','.')||0),sport=$('sp').value,km=n('km'),min=n('min'),w=sport==='Vélo'?Math.round(n('w')||0):0,b=e.submitter,d=$('d').value;
 if(!(km>=0&&min>0)||(['Vélo','Course'].includes(sport)&&!km)){$('msg').textContent='Vérifie la distance et la durée.';return}
 if(b)b.disabled=true;const{error}=await sb.from('sorties').insert({d,sport,km:miles?+(km*1.609344).toFixed(2):km,duree_s:Math.round(min*60),w_moy:w||null,note:$('no').value.trim()||null});if(b)b.disabled=false;
 if(error){$('msg').textContent="La sortie n'a pas été enregistrée. Réessaie.";return}
 $('f').reset();$('d').value=auj();$('msg').textContent='';ouvertes.set(lundi(d),true);await refresh();show(dernierCal='sem')};

$('sync-b').onclick=async()=>{const b=$('sync-b');b.disabled=true;b.classList.add('tourne');$('sync-t').textContent='Recherche de nouvelles sorties…';
 if(D.nolio)fonction('nolio-sync',{}).then(()=>refresh());
 const{error}=await sb.functions.invoke('garmin-sync',{method:'POST'});let m='';
 if(error)try{m=(await error.context.json()).erreur}catch{m='Actualisation impossible pour le moment.'}
 await refresh();if(m)$('sync-t').textContent=m;b.disabled=false;b.classList.remove('tourne')};

// ---- Détail d'une séance prévue ----
function entete(ic,t,sous,date){const h=el('div','titre'),x=el('div');x.append(el('h1','',t),el('div','mut',sous));h.append(icone(ic),x);return[h,el('div','mut',date)]}
// Ce qu'il faut viser : watts à vélo, allure en course. Précis si la séance donne la part du seuil, sinon la plage de la zone.
const seuilC=()=>D.fiche?.infos?.seuil_course;
function repere(b,sport){if(sport==='Vélo'&&ftp()){const F=ftp();return b.p?` (${Math.round(b.p*F/5)*5} W)`:` (${b.z===1?'moins de '+Math.round(BORNES[0]*F):b.z===7?'plus de '+Math.round(BORNES[5]*F):Math.round(BORNES[b.z-2]*F)+' à '+Math.round(BORNES[b.z-1]*F)} W)`}
 const N=D.fiche?.infos?.seuil_natation;if(sport==='Natation'&&N)return b.z>5?'':` (${b.p?mmss(N/b.p):plageNat(b.z,N)} /100 m)`;
 return sport==='Course'&&seuilC()?` (${b.p?allure(seuilC()/b.p,1):plage(b.z,seuilC())})`:''}
const minutes=m=>{const s=Math.round(m*60);return s<60?s+' s':s%60?Math.floor(s/60)+' min '+String(s%60).padStart(2,'0'):s/60+' min'};
// Répétitions regroupées ; la dernière n'a souvent pas de récupération, elle compte quand même.
function lignesDeroule(b){const l=[];for(const x of versLignes(b)){const d=l[l.length-1];if(d&&d.n>1&&x.n===1&&!x.rec&&x.min===d.min&&x.z===d.z&&x.p===d.p)d.n++;else l.push(x)}return l}
function chiffres(l){const c=el('div','chiffres');l.forEach(([n,v])=>{if(v==null||v===''||v===false)return;const d=el('div','',n);d.append(el('b','',v));c.append(d)});return c}
function confirmer(b,sur,f){let arme=false;b.onclick=()=>{if(!arme){arme=true;b.textContent=sur;return}f(b)}}
function ouvrirPrevue(p){const z=$('det'),s=prevSec(p);z.replaceChildren(...entete(ICONES[p.sport]||'autre',p.titre,p.sport+' · séance prévue'+(vu?{coach:' par toi',chat:' avec le chat',moi:' par l\'athlète',nolio:' dans son calendrier relié'}[p.origine]||'':{coach:' par ton coach',nolio:' par ton coach'}[p.origine]||''),longue(p.d)));if(p.masquee)z.append(el('p','mut','Cette séance a été retirée du plan ou remplacée. En l\'enregistrant à nouveau, tu la remets.'));
 if(aNoter(p)&&!estTest(p))z.append(carteAvis(p));if(s){const c=el('div','card grosbarres');c.append(barres(blocsPrevus(p.blocs),340,150,'Déroulé prévu'),chiffres([['Durée',dur(s)],['Charge estimée',p.sport==='Vélo'&&prevCharge(p)]]));z.append(c)}
 const ht=estHT(p)||estTest(p);if(p.detail){const c=el('div','card');if(ht)c.append(el('h2','','Explication'));c.append(el('div','texte',p.detail));z.append(c)}
 if(estTest(p)&&!p.masquee)z.append(carteTest(p));if(ht&&pourTrainer(p))z.append(carteTrainer(p));
 if(s){const c=el('div','card');c.append(el('h2','','Déroulé'));const u=el('ol');for(const x of lignesDeroule(p.blocs)){const zone=(b)=>`${minutes(b.min)} en ${nomZone(b.z,p.sport)}${repere(b,p.sport)}`;u.append(el('li','',x.n>1?`${x.n} × ${zone(x)}, récup ${minutes(x.rec)} en Z${x.zr}${repere({z:x.zr,p:x.pr},p.sport)}`:zone(x)))}c.append(u);z.append(c)}
 z.append(...carteMots(p,realisee.get(p.id)));if(pourTrainer(p)&&!ht)z.append(carteTrainer(p));if(pourMontre(p)&&!ht)z.append(carteMontre(p));
 if(p.origine!=='nolio'&&!suivi()&&(vu||p.origine!=='coach')){const m=el('button','alt','Modifier');m.type='button';m.onclick=()=>editer(p);z.append(m)}
 const b=el('button','alt','Retirer du plan');b.type='button';confirmer(b,'Confirmer : retirer du plan',async()=>{const{error}=await sb.rpc('deprevoir',{p_id:p.id});if(error){b.textContent='Échec, réessaie';return}pousserMontre();show(avant);refresh()});if(!suivi()&&(!p.masquee||p.origine==='coach'))z.append(b);
 $('analyser').onclick=()=>{chatVide();show('chat');$('ch-t').value=`À propos de la séance « ${p.titre} » du ${longue(p.d)} : `;$('ch-t').focus()};$('analyser').lastChild.textContent='En parler';show('det')}

// ---- Détail d'une sortie ----
async function ouvrir(r){const z=$('det'),velo=r.sport==='Vélo';z.replaceChildren(...entete(ICONES[r.sport]||'autre',r.nom||r.sport,r.sport+({garmin:' · via Garmin',fichier:' · fichier importé'}[r.source]||' · ajoutée à la main'),longue(r.d)+(r.debut?' à '+r.debut.slice(11,16):'')));
 $('analyser').onclick=()=>analyserSortie(r);$('analyser').lastChild.textContent='Analyser';show('det');
 const suite=el('div');z.append(suite);suite.append(el('p','mut','Chargement…'));
 let a=null,err=null;if(r.detail_etat==='ok'){const x=await lire('sorties','detail').eq('id',r.id).maybeSingle();a=x.data?.detail;err=x.error}
 if(a?.puissance&&r.w_moy)a.moy=r.w_moy; // la moyenne officielle du compteur
 suite.replaceChildren();const w=a?.puissance,F=a?.ftp,mots=a?.if?(a.if<=.55?'Récupération':a.if<=.75?'Endurance':a.if<=.87?'Tempo':a.if<=.95?'Soutenu':a.if<=1.05?'Seuil':'Très intense'):null;
 const c=el('div','card grosbarres');if(a?.blocs)c.append(barres(blocsFaits(a.blocs,velo?F:null),340,150,'Déroulé de la sortie'));
 c.append(chiffres([['Durée',dur(r.duree_s)],['Distance',r.km>0&&kms(r.km)],[velo||!r.km?'Puissance':'Allure',velo?(w?a.moy:r.w_moy)&&(w?a.moy:r.w_moy)+' W':r.km>0&&allure(r.duree_s,r.km)],['Charge',a?.tss],['Type',mots]]));suite.append(c,...carteMots(lien.get(r.id),r));
 const ser=regl('intervalles')!=='tours'&&seriesSures(a?.series,velo?F||ftp():null).length?seriesSures(a.series,velo?F||ftp():null):null;
 if(w)suite.append(el('h2','',`${dur(r.duree_s)} @ ${a.moy} W`));
 if(a&&r.sport!=='Natation'){const z=el('div'),met=co=>{const c=carteBref(r,a,ser,velo?F||ftp():null,co);z.replaceChildren(...(c?[c]:[]))};suite.append(z);if(r.deplus>=20&&a.v>=3)avecCotes().then(()=>met(cotes.l.filter(c=>c.sortie_id===r.id))).catch(()=>met([]));else met([])}
 if(r.deplus>=20&&a?.v>=3){const z=el('div');suite.append(z);carteCotes(r,a).then(x=>z.replaceChildren(x)).catch(()=>{})}
 const p=lien.get(r.id),n=score(r);
 if(p){const c=el('div','card');c.append(el('h2','','Séance prévue'),cartePrevue(p,()=>ouvrirPrevue(p)));if(n){const x=el('div','anneau'),t=el('div');t.append(el('b','','Score de séance'),el('div','mut',n.t));x.append(anneau(n.n),t);c.append(x)}suite.append(c)}
 if(!vu)suite.append(carteNote(r));else if(r.note){const c=el('div','card');c.append(el('h2','','Sa note'),el('div','texte',r.note));suite.append(c)}
 if(err)suite.append(el('p','mut','Analyse indisponible hors ligne.'));
 if(ser)suite.append(carteSeries(ser,r,velo?F||ftp():null,p));
 const bloc=(t,...x)=>{const c=el('div','card');c.append(el('h2','',t),...x);suite.append(c)};
 bloc('Stats',chiffres([['Durée',dur(r.duree_s)],['Distance',r.km>0&&kms(r.km)],['Dénivelé',r.deplus&&enM(r.deplus)+UM()],['Charge',a?.tss],['Intensité',a?.if&&Math.round(a.if*100)+' % FTP'],['Travail',a?.kj&&a.kj+' kJ']]));
 if(w)bloc('Puissance',courbe(a,'w',{unite:'W',moy:a.moy,relief:true,titre:`Puissance : moyenne ${a.moy} W, maximum ${a.max} W`}),chiffres([['Moyenne',a.moy+' W'],['Maximum',a.max+' W'],['Normalisée',a.np&&a.np+' W'],['Variabilité',a.vi&&dec(a.vi,2)]]));
 if(a?.zones){const tot=a.zones.reduce((s,x)=>s+x,0)||1,mx=Math.max(...a.zones),l=a.zones.map((s,i)=>{const d=el('div','zone'),q=el('div'),b=el('div','r'),pc=s/tot*100,f=el('div','fin');b.style.width=s/mx*100+'%';b.style.background=`var(--z${i+1})`;q.append(b,el('small','',NOMS_Z[i]+' · '+(i===6?'plus de '+Math.round(BORNES[5]*F):(i?Math.round(BORNES[i-1]*F):0)+' à '+Math.round(BORNES[i]*F))+' W'));f.append(el('b','',pc>0&&pc<1?'<1 %':Math.round(pc)+' %'),el('small','',chrono(s)));d.append(el('b','','Z'+(i+1)),q,f);return d});bloc('Temps dans les zones',...l)}
 if(w&&Object.keys(a.best).length>1)bloc('Courbe de puissance',courbePuissance(a.best,F),chiffres([5,60,300,600,1200].map(s=>[DT(s),a.best[s]&&a.best[s]+' W'])));
 if(velo&&w&&a.pentes)suite.append(tablePentes(a.pentes,'Selon la pente'));if(velo&&w){const x=carteFatigue(a);if(x)suite.append(x)}
 if(a?.courbe?.cad)bloc('Cadence',(()=>{if(r.sport!=='Course')return courbe(a,'cad',{unite:'tr/min',titre:'Cadence'});return courbe({...a,courbe:{...a.courbe,cad:a.courbe.cad.map(x=>x*2)}},'cad',{unite:'pas/min',titre:'Cadence'})})(),chiffres([['Moyenne',a.cad&&(r.sport==='Course'?a.cad*2+' pas/min':a.cad+' tr/min')]]));
 if(a?.courbe?.v)bloc('Vitesse',courbe(a,'v',{unite:UK().trim()+'/h',relief:!w,titre:'Vitesse'}),chiffres([['Moyenne',r.km>0&&dec(enKm(r.km)/r.duree_s*3600)+UK()+'/h'],['Maximum',a.vmax&&dec(enKm(a.vmax))+UK()+'/h']]));
 const ef=w&&F&&!ser&&regl('intervalles')!=='tours'?efforts(a.blocs,F):[];if(ser);else if(ef.length)suite.append(carteEfforts(ef,F));else if(a?.tours?.length>1){const W=a.tours.some(x=>x.w),course=r.sport==='Course',t=table(['Tour','Durée',UK().trim(),...(course?['Allure']:[]),...(W?['Watts']:[]),...(W&&!course?['Norm.']:[])],a.tours.map((x,i)=>[i+1,chrono(x.s),dec(enKm(x.km),2),...(course?[x.km>.02?allure(x.s,x.km).split(' ')[0]:'–']:[]),...(W?[x.w??'–']:[]),...(W&&!course?[x.np??'–']:[])]));t.prepend(el('h2','','Tours'));suite.append(t)}
 if(!a&&!err&&r.source==='garmin')suite.append(el('p','mut',r.detail_etat==='attente'?"L'analyse détaillée arrive à une prochaine actualisation.":'Pas de fichier détaillé pour cette sortie.'));
 if(r.source!=='garmin'&&!vu){const b=el('button','alt','Supprimer cette sortie');b.type='button';confirmer(b,'Confirmer la suppression',async()=>{const{error}=await sb.from('sorties').delete().eq('id',r.id);if(error){b.textContent='Échec, réessaie';return}show(avant);refresh()});suite.append(b)}}

function carteNote(r){const c=el('div','card'),t=el('textarea'),m=el('div','mut');c.append(el('h2','','Ma note'));t.rows=3;t.maxLength=2000;t.placeholder='Comment c\'était ? Ressenti, jambes, ravitaillement…';t.value=r.note||'';t.setAttribute('aria-label','Ma note sur cette sortie');m.setAttribute('role','status');
 let der=r.note||'';t.onchange=async()=>{const v=t.value.trim();if(v===der)return;m.textContent='Enregistrement…';const{error}=await sb.from('sorties').update({note:v||null}).eq('id',r.id);if(error){m.textContent='Note non enregistrée. Vérifie ta connexion et réessaie.';return}der=v;const x=D.sorties.find(x=>x.id===r.id);if(x)x.note=v||null;r.note=v||null;garder();m.textContent='Note enregistrée.'};c.append(t,m);return c}


addEventListener('online',refresh);document.addEventListener('visibilitychange',()=>{if(!document.hidden)refresh()});
// Un iPhone garde l'appli ouverte en arrière-plan : au retour, chercher la nouvelle version et la charger,
// sauf pendant une saisie ou une réponse du chat. VERSION doit être la même que dans sw.js.
const VERSION='carnet-v26';let saisie=0,neuve=false;
addEventListener('input',()=>{saisie=Date.now()},true);addEventListener('submit',()=>{saisie=0},true);
function majAppli(){if(neuve&&!occupe&&!dictee&&Date.now()-saisie>6e5)location.reload()}
if('serviceWorker'in navigator){const sw=navigator.serviceWorker,avait=!!sw.controller;
 sw.addEventListener('controllerchange',async()=>{const n=x=>+x.split('-v')[1];if(!avait||!(await caches.keys()).some(x=>x.startsWith('carnet-')&&n(x)>n(VERSION)))return;neuve=true;majAppli()});
 sw.register('sw.js',{updateViaCache:'none'}).then(r=>document.addEventListener('visibilitychange',()=>{if(document.hidden)return;majAppli();r.update().catch(()=>{})})).catch(()=>{})}
