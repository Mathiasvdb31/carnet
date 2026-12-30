'use strict';
// Sous chaque séance : le bravo du coach, et les messages entre le coach et son athlète.
// Une séance prévue et la sortie du même jour partagent la même discussion.
const CHAMPS_MOTS='id,auteur,prevue_id,sortie_id,d,sport,titre,genre,texte,cree_le,lu_le';
const peutParler=()=>!!D.fiche&&(!!vu||suivi()),motNeuf=m=>!m.lu_le&&m.auteur!==user?.id;
// Une séance refaite ou remplacée perd son numéro : ses messages suivent alors le jour et le sport.
const motsDe=(p,r,s=r||p)=>D.mots.filter(m=>(r&&m.sortie_id===r.id)||(p&&m.prevue_id===p.id)||(!seancesLa.has(m.sortie_id)&&!seancesLa.has(m.prevue_id)&&m.d===s.d&&m.sport===s.sport)).sort((a,b)=>a.id-b.id);
const prenomDe=m=>vu?vu.prenom:m.auteur===D.fiche?.coach_id&&D.coach?D.coach.split(' ')[0]:'Ton coach';
const portrait=m=>vu?avatar(vu.id,vu.prenom,vu.nom,'petit'):avatar(m.auteur,prenomDe(m),(D.coach||'').split(' ')[1],'petit');
function quand(t){const x=new Date(t),m=Math.floor((Date.now()-x)/6e4),h=x.toLocaleTimeString('fr-BE',{hour:'2-digit',minute:'2-digit'}),j=iso(x);
 return m<1?'à l\'instant':m<60?`il y a ${m} min`:j===auj()?h:j===plusJ(auj(),-1)?'hier à '+h:x.toLocaleDateString('fr-BE',{day:'numeric',month:'short'})+' à '+h}

// Relire seulement les messages : après un envoi, et pendant qu'une discussion est à l'écran.
async function lireMots(){if(!user||!D.fiche)return;const qui=user.id,v=vu,{data,error}=await lire('mots',CHAMPS_MOTS).order('id',{ascending:false}).limit(1000);
 if(error||user?.id!==qui||vu!==v||JSON.stringify(data)===JSON.stringify(D.mots))return;D.mots=data;garder();draw()}
const prevenir=()=>fonction('notifier',{action:'mots'});
setInterval(()=>{if(page_==='det'&&!document.hidden&&navigator.onLine&&filOuvert?.c.isConnected&&peutParler())lireMots()},15000);

// ---- Sur les cartes du calendrier ----
function reperes(p,r){const l=motsDe(p,r);if(!l.length)return[];const z=el('div','reperes'),un=(c,i,t)=>{const x=el('span',c);x.append(icone(i),t);z.append(x)},n=l.filter(m=>m.genre==='texte').length;
 if(n<l.length)un('bravo','bravo','Bravo');if(n)un('','chat',n+(n>1?' messages':' message'));if(l.some(motNeuf))z.append(el('i','neuf','Nouveau'));return[z]}

// ---- La discussion d'une séance ----
let filOuvert=null;const brouillons=new Map();
function viderMots(){filOuvert=null;brouillons.clear();$('mots').replaceChildren();$('cal-neuf').hidden=true}
function carteMots(p,r,s=r||p){const parle=peutParler()&&!!(p||r);filOuvert=null;if(!parle&&!motsDe(p,r,s).length)return[];
 const c=el('div','card mots'),haut=el('div'),z=el('div','fil'),m=el('div','mut'),v0=vu,cible={p_prevue:p?.id??null,p_sortie:r?.id??null};m.setAttribute('role','status');c.append(el('h2','','Discussion'),haut,z);let cle='';
 const dire=(e,t)=>{m.textContent=e.code==='54000'?'Beaucoup de messages en peu de temps. Attends un moment.':t};
 const maj=()=>{if(vu!==v0||!D.fiche)return;const l=motsDe(p,r,s),neufs_=l.filter(motNeuf),k=JSON.stringify(l.map(x=>[x.id,!!x.lu_le,quand(x.cree_le)]));
  // Lu dès que c'est à l'écran.
  if(neufs_.length&&page_==='det'&&c.isConnected&&!document.hidden){neufs_.forEach(x=>x.lu_le=new Date().toISOString());sb.rpc('mots_lus',{p_ids:neufs_.map(x=>x.id)}).then(()=>{});garder();setTimeout(draw)}
  if(k===cle&&cle)return;cle=k;const bravo=l.find(x=>x.genre==='bravo'),textes=l.filter(x=>x.genre==='texte');haut.replaceChildren();
  if(vu&&parle&&s.d<=auj()){const b=bouton('direbravo'+(bravo?' oui':''),bravo?'Bravo envoyé':'Dire bravo à '+vu.prenom,async()=>{b.disabled=true;m.textContent='';const{error}=await sb.rpc('dire_bravo',{p_oui:!bravo,...cible});if(error){b.disabled=false;dire(error,'Pas envoyé. Vérifie ta connexion et réessaie.');return}if(!bravo)prevenir();await lireMots();b.disabled=false},'bravo');b.setAttribute('aria-pressed',!!bravo);haut.append(b)}
  else if(bravo){const x=el('div','recu');x.append(icone('bravo'),el('b','',vu?'Bravo envoyé':prenomDe(bravo)+' te dit bravo'));haut.append(x)}
  z.replaceChildren(...textes.map(x=>{const moi=x.auteur===user.id,d=el('div','mot'+(moi?' amoi':'')),w=el('div'),pied=el('div','pied',moi?quand(x.cree_le)+(x.lu_le?' · Vu':''):prenomDe(x)+' · '+quand(x.cree_le));w.append(el('div','bulle',x.texte),pied);
   if(moi){const b=el('button','','Retirer');b.type='button';b.setAttribute('aria-label','Retirer mon message');confirmer(b,'Confirmer',async()=>{b.disabled=true;const{error}=await sb.rpc('retirer_mot',{p_id:x.id});if(error){b.disabled=false;b.textContent='Échec, réessaie';return}await lireMots()});pied.append(b)}
   else d.append(portrait(x));d.append(w);return d}));
  if(!textes.length&&parle)z.append(el('p','mut',vu?`Un conseil, une question ? ${vu.prenom} le lit ici.`:`Une question, un ressenti ? ${prenomDe({auteur:D.fiche.coach_id})} le lit ici.`))};
 if(parle){const f=el('form','saisie'),t=el('textarea'),go=el('button','rond plein'),n=(r||p).id,taille=()=>{t.style.height='auto';t.style.height=Math.min(190,t.scrollHeight)+'px'};
  t.rows=1;t.maxLength=1000;t.placeholder='Écris à '+(vu?vu.prenom:prenomDe({auteur:D.fiche.coach_id}));t.setAttribute('aria-label','Ton message');t.value=brouillons.get(n)||'';t.oninput=()=>{brouillons.set(n,t.value);taille()};
  t.onkeydown=e=>{if(e.key==='Enter'&&!e.shiftKey&&matchMedia('(pointer:fine)').matches){e.preventDefault();f.requestSubmit()}};go.setAttribute('aria-label','Envoyer');go.append(icone('envoi'));f.append(t,go);
  f.onsubmit=async e=>{e.preventDefault();const v=t.value.trim();if(!v||go.disabled)return;go.disabled=true;m.textContent='';const{error}=await sb.rpc('commenter',{p_texte:v,...cible});go.disabled=false;if(error){dire(error,'Pas envoyé. Vérifie ta connexion et réessaie.');return}if(t.value.trim()===v){t.value='';brouillons.delete(n);taille()}prevenir();await lireMots()};c.append(f)}
 c.append(m);filOuvert={c,maj};maj();setTimeout(maj);return[c]}

// ---- Ce qui est nouveau, en haut de la semaine ----
function ouvrirMot(m){const meme=x=>x.d===m.d&&x.sport===m.sport,p=D.prevues.find(p=>p.id===m.prevue_id)||(seancesLa.has(m.sortie_id)?null:D.prevues.find(p=>meme(p)&&!p.masquee)),r=faites.find(r=>r.id===m.sortie_id)||(p&&realisee.get(p.id))||(p?null:faites.find(meme)),voir=()=>filOuvert?.c.scrollIntoView({block:'center'});
 if(r)return ouvrir(r).then(voir);if(p)ouvrirPrevue(p);else{$('analyser').onclick=null;$('det').replaceChildren(...entete(ICONES[m.sport]||'autre',m.titre,'Cette séance n\'est plus dans le calendrier',longue(m.d)));show('det');$('det').append(...carteMots(null,null,m))}voir()}
function dessinerMots(){const z=$('mots'),l=D.fiche?D.mots.filter(motNeuf):[];z.replaceChildren();$('cal-neuf').hidden=!!vu||!l.length;if(page_==='det'&&filOuvert?.c.isConnected)filOuvert.maj();if(!l.length)return;
 const c=carte(null,...l.slice(0,4).map(m=>{const b=bouton('nouveau','',()=>ouvrirMot(m)),x=el('div'),bravo=m.genre==='bravo';x.append(el('b','',prenomDe(m)+(bravo?' te dit bravo':vu?' a écrit':' t\'a écrit')),el('div',bravo?'mut':'extrait',bravo?m.titre+', '+longue(m.d):m.texte));if(!bravo)x.append(el('div','mut',m.titre+', '+longue(m.d)));b.replaceChildren(bravo?icone('bravo'):portrait(m),x,icone('droite'));return b}));
 if(l.length>4)c.append(el('div','mut',`Et ${l.length-4} de plus sous tes séances.`));z.append(c)}
