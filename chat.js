'use strict';
// Chat : les réponses viennent de la fonction « chat » du serveur, jamais d'ici.
let fil=[],conv=null,joint=null,occupe=false,jeton=0;
function chatVide(){jeton++;fil=[];conv=null;joint=null;occupe=false;$('ch-fil').replaceChildren();$('ch-t').value='';ajuster();dessinerChat()}

function dessinerChat(){const a=$('ch-accueil');a.hidden=fil.length>0;$('ch-go').disabled=occupe;
 $('ch-joint').hidden=!joint;if(joint){const x=el('button');x.type='button';x.setAttribute('aria-label','Retirer la sortie jointe');x.append(icone('fermer'));x.onclick=()=>{joint=null;dessinerChat()};$('ch-joint').replaceChildren(icone(ICONES[joint.sport]||'autre'),el('span','',resume(joint)),x)}
 if(fil.length)return;a.replaceChildren();if(!D.fiche)return;
 a.append(el('div','bonjour','Bonjour'+(D.fiche.prenom?', '+D.fiche.prenom:'')));
 const r=faites[0];if(r){const c=el('div','card'),b=el('button','noir');b.type='button';b.append(icone('chat'),'Analyser');b.onclick=()=>analyserSortie(r);const k=carteSortie(r);k.style.border='1px solid var(--line)';k.style.boxShadow='none';c.append(el('h2','','C\'était comment ?'),k,b);a.append(c)}
 const i=el('div','idees');[...(connu()?[]:['Apprends à me connaître']),'Que faire demain ?','Allège ma semaine','Compare mes dernières sorties'].forEach(t=>{const b=el('button','',t);b.type='button';b.onclick=()=>envoyer(t);i.append(b)});a.append(i)}
const connu=()=>!!(D.fiche.contenu?.profil||D.fiche.memoire?.length||Object.keys(D.fiche.infos||{}).length);
const resume=r=>`${midi(r.d).toLocaleDateString('fr-BE',{weekday:'short',day:'numeric',month:'short'})} · ${r.nom||r.sport}`;
function analyserSortie(r){if(occupe){show('chat');return}chatVide();joint=r;show('chat');envoyer('Analyse cette sortie.')}

// Texte de la réponse : paragraphes, listes et gras, construits sans jamais interpréter de HTML.
function gras(e,t){t.split(/\*\*(.+?)\*\*/g).forEach((x,i)=>x&&e.append(i%2?el('b','',x):x));return e}
function texteRiche(t){const z=el('div','lui');let liste=null,p=null;for(const brut of t.split('\n')){const l=brut.trim(),m=l.match(/^(?:[-*•]|(\d+)[.)])\s+(.*)/);
  if(!l){liste=p=null;continue}if(m){const g=m[1]?'OL':'UL';if(liste?.tagName!==g){liste=el(g.toLowerCase());if(m[1])liste.start=+m[1];z.append(liste)}p=null;liste.append(gras(el('li'),m[2]));continue}
  liste=null;if(p)p.append(el('br'));else{p=el('p');z.append(p)}gras(p,l.replace(/^#+\s*/,''))}return z}

function proposition(m){const c=el('div','card prop');c.append(el('h2','','Proposition'));const jours=[...new Set(m.proposition.map(s=>s.d))];jours.forEach(d=>c.append(jour(d,m.proposition.filter(s=>s.d===d).map(s=>{const k=cartePrevue(s,null);k.querySelector('.etiq').remove();if(prevSec(s)&&s.detail)k.append(el('div','mut',s.detail));return k}))));
 const b=el('button','noir',m.acceptee?'Dans ton plan ✓':'Mettre dans mon plan');b.type='button';b.disabled=m.acceptee;const deja=m.acceptee?[]:D.prevues.filter(p=>jours.includes(p.d)&&!p.masquee),remplace=deja.length>0;
 b.onclick=async()=>{b.disabled=true;const{error}=await sb.rpc('appliquer_proposition',{p_message:m.id});if(error){b.disabled=false;b.textContent='Échec, réessaie';return}m.acceptee=true;await refresh();afficherFil()};
 if(remplace)c.append(el('p','mut',deja.some(p=>ETIQ[p.origine])?'Remplace une séance de ton coach. Il le verra.':'Remplace ce qui était prévu ces jours-là.'));c.append(b);return c}
function afficherFil(){$('ch-fil').replaceChildren(...fil.flatMap(m=>{if(m.role==='user'){const r=m.sortie_id&&D.sorties.find(x=>x.id===m.sortie_id);return[...(r?[carteSortie(r)]:[]),el('div','moi',m.texte)]}return[texteRiche(m.texte),...(m.proposition?[proposition(m)]:[])]}));dessinerChat()}
const enBas=()=>scrollTo(0,document.documentElement.scrollHeight);

async function lireConv(id){const{data,error}=await sb.from('messages').select('id,role,texte,sortie_id,proposition,acceptee').eq('conversation_id',id).order('id');if(error)throw error;return data}

async function envoyer(texte){texte=texte.trim();if(!texte||occupe)return;const j=++jeton,s=joint,avantMoi=fil.slice();occupe=true;joint=null;$('ch-t').value='';ajuster();
 fil.push({role:'user',texte,sortie_id:s?.id||null});afficherFil();const z=el('div'),att=el('p','att','Réflexion…');z.append(att);$('ch-fil').append(z);enBas();
 let recu='',fin=null,erreur=null;const ici=()=>j===jeton;
 try{const{data:{session}}=await sb.auth.getSession();
  const r=await fetch(URL_BASE+'/functions/v1/chat',{method:'POST',headers:{Authorization:'Bearer '+(session?.access_token||''),apikey:CLE_PUBLIQUE,'Content-Type':'application/json'},body:JSON.stringify({texte,conversation:conv,sortie:s?.id||null})});
  if(!r.ok)erreur=(await r.json().catch(()=>null))?.erreur||'Le chat ne répond pas pour le moment.';
  else{const l=r.body.getReader(),dc=new TextDecoder();let t='';for(;;){const{done,value}=await l.read();if(!ici())return;if(done)break;t+=dc.decode(value,{stream:true});const n=t.split('\n');t=n.pop();
   for(const x of n){if(!x)continue;const o=JSON.parse(x);if(o.c)conv=o.c;else if(o.t){const suit=innerHeight+scrollY>document.documentElement.scrollHeight-90;recu+=o.t;z.replaceChildren(texteRiche(recu));if(suit)enBas()}else if(o.e)erreur=o.e;else if(o.fin)fin=o}}
   if(!fin&&!erreur)throw new Error('coupé')}}
 catch(e){if(!ici())return;
  // Connexion coupée (téléphone verrouillé…) : le serveur a pu finir sans nous.
  if(conv)for(let k=0;k<20&&!fin;k++){await new Promise(f=>setTimeout(f,3000));if(!ici())return;try{const l=await lireConv(conv);if(!ici())return;if(l.length>avantMoi.length){fil=l;occupe=false;afficherFil();return}}catch{}}
  erreur='Connexion coupée. Vérifie ton réseau et réessaie.'}
 if(!ici())return;occupe=false;
 if(fin){fil.push({id:fin.fin,role:'assistant',texte:fin.texte,proposition:fin.proposition,acceptee:false});afficherFil();if(fin.retenu)refresh();if(fin.proposition)enBas();return}
 fil=avantMoi;if(!fil.length)conv=null;const b=el('button','alt','Réessayer');b.type='button';b.onclick=()=>{joint=s;envoyer(texte)};z.replaceChildren(el('div','err',erreur),b);$('ch-go').disabled=false;enBas()}

// ---- Saisie ----
const zone=$('ch-t');function ajuster(){zone.style.height='auto';zone.style.height=Math.min(132,zone.scrollHeight)+'px'}
zone.oninput=ajuster;zone.onkeydown=e=>{if(e.key==='Enter'&&!e.shiftKey&&matchMedia('(pointer:fine)').matches){e.preventDefault();envoyer(zone.value)}};
$('ch-f').onsubmit=e=>{e.preventDefault();envoyer(zone.value)};
$('ch-neuf').onclick=chatVide;
// Le clavier de l'iPhone recouvre le bas de la page : on remonte la saisie juste au-dessus.
const vv=window.visualViewport;function clavier(){const k=vv?Math.max(0,innerHeight-vv.height-vv.offsetTop):0,on=document.activeElement===zone&&k>80;document.body.classList.toggle('clavier',on);document.documentElement.style.setProperty('--kb',on?k+'px':'0px')}
vv?.addEventListener('resize',clavier);vv?.addEventListener('scroll',clavier);zone.addEventListener('blur',()=>setTimeout(clavier,50));

// ---- Conversations enregistrées ----
$('cv-retour').onclick=()=>show('chat');
$('ch-liste').onclick=async()=>{show('conv');const z=$('cv');z.replaceChildren(el('p','mut','Chargement…'));const{data,error}=await sb.from('conversations').select('id,titre,maj_le').order('maj_le',{ascending:false}).limit(100);
 if(error){z.replaceChildren(el('p','mut','Conversations indisponibles hors ligne.'));return}if(!data.length){z.replaceChildren(el('p','mut','Aucune conversation pour le moment.'));return}
 z.replaceChildren(...data.map(c=>{const k=el('div','card conv'),a=el('button'),b=el('button','','Supprimer');a.type=b.type='button';a.append(el('b','',c.titre),el('span','mut',new Date(c.maj_le).toLocaleDateString('fr-BE',{day:'numeric',month:'long'})));
  a.onclick=async()=>{const j=++jeton;try{const l=await lireConv(c.id);if(j!==jeton)return;fil=l;conv=c.id;joint=null;occupe=false;show('chat');afficherFil();enBas()}catch{a.lastChild.textContent='Impossible à ouvrir hors ligne.'}};
  confirmer(b,'Confirmer',async()=>{const{error}=await sb.from('conversations').delete().eq('id',c.id);if(error){b.textContent='Échec';return}if(conv===c.id)chatVide();k.remove()});k.append(a,b);return k}))};
