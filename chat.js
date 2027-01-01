'use strict';
// Chat : les réponses viennent de la fonction « chat » du serveur, jamais d'ici.
// pour : l'athlète dont le coach prépare les séances ; sinon la conversation est personnelle.
let fil=[],conv=null,joint=null,occupe=false,jeton=0,pour=null;
// Dictée en cours : null, ou {rec, flux, debut, envoi, son…}
let dictee=null;const peutDicter=!!(navigator.mediaDevices?.getUserMedia&&window.MediaRecorder);
function chatVide(q=null){annulerDictee();pour=q;jeton++;fil=[];conv=null;joint=null;occupe=false;$('ch-fil').replaceChildren();$('ch-t').value='';ajuster();dessinerChat()}

function dessinerChat(){const a=$('ch-accueil');$('ch-titre').textContent=pour?'Pour '+pour.prenom:'Chat';$('ch-retour').hidden=!pour;$('ch-liste').hidden=!!pour;$('ch-t').placeholder=peutDicter?'Dicte ou écris':'Écris ton message';
 a.hidden=fil.length>0;$('ch-go').disabled=occupe;
 $('ch-joint').hidden=!joint;if(joint){const x=el('button');x.type='button';x.setAttribute('aria-label','Retirer la sortie jointe');x.append(icone('fermer'));x.onclick=()=>{joint=null;dessinerChat()};$('ch-joint').replaceChildren(icone(ICONES[joint.sport]||'autre'),el('span','',resume(joint)),x)}
 if(fil.length)return;a.replaceChildren();if(!D.fiche)return;
 const idees=(...l)=>{const i=el('div','idees');l.forEach(t=>{const b=el('button','',t);b.type='button';b.onclick=()=>envoyer(t);i.append(b)});a.append(i)};
 if(pour){a.append(el('div','card','Dis-moi les séances que tu veux, ou demande un plan complet. Je tiens compte de ses disponibilités, de ses retours et de ses sorties. '+(peutDicter?'Touche le micro et parle : « une séance HT tempo pour jeudi ».':'Tu peux dicter avec le micro de ton clavier.')),el('p','mut',`Je propose, tu décides. Rien ne va dans le calendrier ${de(pour.prenom)} avant que tu acceptes.`));
  const test=D.retours.some(r=>r.ressenti==='test'&&r.d>=plusJ(auj(),-14));idees(...(test?['Le résultat du test FTP est là. Prépare la suite.']:D.fiche.ftp?[]:['Fais-lui un test FTP en HT']),'Prépare ses 2 prochaines semaines','Propose des séances spécifiques pour son objectif','Adapte sa semaine à ses retours','Fais le point sur son entraînement');const b=el('button','alt','Conversations précédentes');b.type='button';b.onclick=()=>$('ch-liste').onclick();a.append(b);return}
 a.append(el('div','bonjour','Bonjour'+(D.fiche.prenom?', '+D.fiche.prenom:'')));
 const r=faites[0];if(r){const c=el('div','card'),b=el('button','noir');b.type='button';b.append(icone('chat'),'Analyser');b.onclick=()=>analyserSortie(r);const k=carteSortie(r);k.style.border='1px solid var(--line)';k.style.boxShadow='none';c.append(el('h2','','C\'était comment ?'),k,b);a.append(c)}
 if(suivi()){a.append(el('p','mut','Raconte tes séances : ton coach reçoit un résumé, que tu vois ici. C\'est ton coach qui adapte ton plan.'));idees(...(connu()?[]:['Apprends à me connaître']),'La séance était trop dure','La séance était trop facile','Grosse fatigue aujourd\'hui','Explique-moi ma prochaine séance');return}
 idees(...(connu()?[]:['Apprends à me connaître']),'Que faire demain ?','Allège ma semaine','Compare mes dernières sorties')}
const connu=()=>!!(D.fiche.contenu?.profil||D.fiche.memoire?.length||Object.keys(D.fiche.infos||{}).length);
const resume=r=>`${midi(r.d).toLocaleDateString('fr-BE',{weekday:'short',day:'numeric',month:'short'})} · ${r.nom||r.sport}`;
function analyserSortie(r){if(occupe){show('chat');return}chatVide();joint=r;show('chat');envoyer('Analyse cette sortie.')}

// Texte de la réponse : paragraphes, listes et gras, construits sans jamais interpréter de HTML.
function gras(e,t){t.split(/\*\*(.+?)\*\*/g).forEach((x,i)=>x&&e.append(i%2?el('b','',x):x));return e}
function texteRiche(t){const z=el('div','lui');let liste=null,p=null;for(const brut of t.split('\n')){const l=brut.trim(),m=l.match(/^(?:[-*•]|(\d+)[.)])\s+(.*)/);
  if(!l){liste=p=null;continue}if(m){const g=m[1]?'OL':'UL';if(liste?.tagName!==g){liste=el(g.toLowerCase());if(m[1])liste.start=+m[1];z.append(liste)}p=null;liste.append(gras(el('li'),m[2]));continue}
  liste=null;if(p)p.append(el('br'));else{p=el('p');z.append(p)}gras(p,l.replace(/^#+\s*/,''))}return z}

// Une proposition s'accepte en entier ou sans certaines séances. Sur grand écran, chaque semaine tient en 7 colonnes.
function proposition(m,i){const P=m.proposition,fini=m.acceptee,meme=x=>x.proposition?.some(s=>P.some(q=>q.d===s.d));
 if(!fini&&fil.slice(i+1).some(meme))return el('p','mut','Proposition remplacée par la suivante.');
 const c=el('div','card prop'),large=PC.matches&&!!pour,sans=m.sans??=new Set(P.flatMap((s,k)=>s.d<auj()?[k]:[])),lundis=[...new Set(P.map(s=>lundi(s.d)))];if(large)c.classList.add('large');
 const refaire=()=>{const n=proposition(m,i);c.replaceWith(n);return n},carteP=(s,k)=>{const x=cartePrevue(s,null),non=!fini&&sans.has(k);x.classList.remove('passee');x.querySelector('.etiq').remove();if(prevSec(s)&&s.detail)x.append(el('div','mut',s.detail));if(non)x.classList.add('retiree');
  const m=pour&&!fini?dispo(s.d):undefined;if(m!==undefined&&s.sport!=='Repos'&&prevSec(s)>m*63||m===0&&s.sport!=='Repos')x.append(el('div','alerte',m?`Disponible ${hm(m)} ce jour-là`:'Pas disponible ce jour-là'));
  if(!fini&&P.length>1&&s.d>=auj()){const b=el('button','oter');b.type='button';b.setAttribute('aria-label',(non?'Remettre : ':'Enlever : ')+s.titre+', '+longue(s.d));b.append(icone(non?'plus':'fermer'));b.onclick=()=>{non?sans.delete(k):sans.add(k);refaire().querySelectorAll('.prop .sortie')[k]?.querySelector('.oter')?.focus({preventScroll:true})};x.querySelector('.l1').append(b)}return x};
 c.append(el('h2','',pour?'Proposition pour '+pour.prenom:'Proposition'));
 for(const l of lundis){const S=P.map((s,k)=>[s,k]).filter(([s])=>lundi(s.d)===l),G=S.filter(([s,k])=>s.sport!=='Repos'&&(fini||!sans.has(k))),t=G.reduce((a,[s])=>a+prevSec(s),0),z=el('div',large?'sept':'');
  if(pour||lundis.length>1){const h=el('div','semp');h.append(el('b','',nomSemaine(l)),el('span','mut',`${G.length} séance${G.length>1?'s':''}${t?' · '+dur(t):''}`));c.append(h);const v=pour&&!fini&&volume(l,S.filter(([,k])=>!sans.has(k)).map(([s])=>s));if(v)c.append(v)}
  for(const d of large?[0,1,2,3,4,5,6].map(n=>plusJ(l,n)):new Set(S.map(([s])=>s.d)))z.append(jour(d,S.filter(([s])=>s.d===d).map(x=>carteP(...x))));c.append(z)}
 const G=P.filter((_,k)=>!sans.has(k)),ou=pour?'le calendrier '+de(pour.prenom):'mon plan',b=el('button','noir',fini?`Dans ${pour?ou:'ton plan'} ✓`:`Mettre ${G.length<P.length&&G.length?G.length+' séance'+(G.length>1?'s ':' '):''}dans ${ou}`);b.type='button';b.disabled=fini||!G.length;
 const deja=fini?[]:D.prevues.filter(p=>!p.masquee&&G.some(s=>s.d===p.d));
 b.onclick=async()=>{b.disabled=true;const{error}=await sb.rpc('appliquer_proposition',{p_message:m.id,p_sans:[...sans]});if(error){b.disabled=false;b.textContent='Échec, réessaie';return}m.acceptee=true;m.proposition=G;pousserMontre(pour?.id);G.forEach(s=>ouvertes.set(lundi(s.d),true));await refresh();afficherFil()};
 if(!pour&&!fini&&suivi()){c.append(el('p','mut','Ton plan est fait par ton coach.'));return c}
 if(deja.length)c.append(el('p','mut','Remplace : '+deja.slice(0,5).map(p=>midi(p.d).toLocaleDateString('fr-BE',{weekday:'short',day:'numeric'})+' · '+p.titre).join(', ')+(deja.length>5?` et ${deja.length-5} autre${deja.length>6?'s':''}`:'')+'.'+(!pour&&deja.some(p=>ETIQ[p.origine])?' Ton coach le verra.':'')));
 c.append(b);
 // Corriger d'un geste : chaque bouton envoie la phrase, comme si elle était dictée.
 if(!fini&&i===fil.length-1&&!occupe){const V=G.filter(s=>s.sport!=='Repos'&&s.d>=auj()),n=Math.max(0,...lundis.map(l=>new Set(V.filter(s=>lundi(s.d)===l).map(s=>s.d)).size)),z=el('div','ajuster');
  ['Plus facile','Plus dur',...(V.length>2?[...(n>2?[`${n-1} séances par semaine`]:[]),...(n<6?[`${n+1} séances par semaine`]:[]),...(V.some(s=>/longue/i.test(s.titre))?['La sortie longue plus courte']:[])]:[])].forEach(t=>{const x=el('button','',t);x.type='button';x.onclick=()=>envoyer(t);z.append(x)});
  if(V.length)c.append(z,el('p','mut','Ou dis-le avec tes mots : « mardi 50 min », « déplace vendredi à samedi », « pas de VO2 ».'))}
 if(pour&&fini){const v=el('button','alt','Voir son calendrier');v.type='button';v.onclick=()=>show('sem');const HT=P.map(s=>estHT(s)&&D.prevues.find(p=>p.d===s.d&&p.titre===s.titre&&!p.masquee)).filter(Boolean);if(HT.length)c.append(boutonEnvoi(HT));c.append(v)}return c}
// Le vrai total de la semaine si le coach accepte : déjà fait + déjà prévu les autres jours + proposition.
function volume(l,G){const fin=plusJ(l,6),jours=new Set(G.map(s=>s.d)),fait=faites.filter(r=>r.d>=l&&r.d<=fin).reduce((a,r)=>a+r.duree_s,0),
 reste=D.prevues.filter(p=>p.d>=l&&p.d<=fin&&p.d>=auj()&&!p.masquee&&!realisee.has(p.id)&&!jours.has(p.d)).reduce((a,p)=>a+prevSec(p),0),tot=fait+reste+G.reduce((a,s)=>a+prevSec(s),0),
 cette=lundi(auj()),moy=faites.filter(r=>r.d<cette&&r.d>=plusJ(cette,-28)).reduce((a,r)=>a+r.duree_s,0)/4;if(!tot||(!moy&&!fait&&!reste))return null;
 const e=moy?Math.round((tot/moy-1)*100):0,x=el('div','mut volume');x.append('Total de la semaine : ',el('b','',dur(tot)));if(moy)x.append(` · moyenne récente : ${dur(moy)}`);if(e>25)x.append(el('b','hausse',` · +${e} %`));return x}
// Ce que le coach recevra : la personne le voit et peut le retirer.
function envoye(m){const r=m.retour,c=el('div','card'),b=el('button','alt','Retirer ce résumé');b.type='button';c.append(el('h2','','Résumé envoyé à ton coach'),ligneRetour(r));if(m.retire){c.replaceChildren(el('div','mut','Résumé retiré : ton coach ne le voit plus.'));return c}
 b.onclick=async()=>{b.disabled=true;const{error}=await sb.from('retours').delete().eq('id',r.id);if(error){b.disabled=false;b.textContent='Échec, réessaie';return}m.retire=true;c.replaceWith(envoye(m));refresh()};c.append(b);return c}
function afficherFil(){$('ch-fil').replaceChildren(...fil.flatMap((m,i)=>{if(m.role==='user'){const r=m.sortie_id&&D.sorties.find(x=>x.id===m.sortie_id);return[...(r?[carteSortie(r)]:[]),el('div','moi',m.texte)]}return[texteRiche(m.texte),...(m.proposition?[proposition(m,i)]:[]),...(m.retour&&!fil.slice(i+1).some(x=>x.retour?.id===m.retour.id)?[envoye(m)]:[])]}));dessinerChat()}
const enBas=()=>scrollTo(0,document.documentElement.scrollHeight);

async function lireConv(id){const{data,error}=await sb.from('messages').select('id,role,texte,sortie_id,proposition,acceptee').eq('conversation_id',id).order('id');if(error)throw error;return data}

async function envoyer(texte){texte=texte.trim();if(!texte||occupe)return;annulerDictee();const j=++jeton,s=joint,avantMoi=fil.slice();occupe=true;joint=null;$('ch-t').value='';ajuster();
 fil.push({role:'user',texte,sortie_id:s?.id||null});afficherFil();const z=el('div'),att=el('p','att','Réflexion…');z.append(att);$('ch-fil').append(z);enBas();
 let recu='',fin=null,erreur=null;const ici=()=>j===jeton;
 try{const{data:{session}}=await sb.auth.getSession();
  const r=await fetch(URL_BASE+'/functions/v1/chat',{method:'POST',headers:{Authorization:'Bearer '+(session?.access_token||''),apikey:CLE_PUBLIQUE,'Content-Type':'application/json'},body:JSON.stringify({texte,conversation:conv,sortie:s?.id||null,athlete:pour?.id||null,sans:[...([...avantMoi].reverse().find(m=>m.proposition)?.sans||[])]})});
  if(!r.ok)erreur=(await r.json().catch(()=>null))?.erreur||'Le chat ne répond pas pour le moment.';
  else{const l=r.body.getReader(),dc=new TextDecoder();let t='';for(;;){const{done,value}=await l.read();if(!ici())return;if(done)break;t+=dc.decode(value,{stream:true});const n=t.split('\n');t=n.pop();
   for(const x of n){if(!x)continue;const o=JSON.parse(x);if(o.c)conv=o.c;else if(o.t){const suit=innerHeight+scrollY>document.documentElement.scrollHeight-90;recu+=o.t;z.replaceChildren(texteRiche(recu));if(suit)enBas()}else if(o.e)erreur=o.e;else if(o.fin)fin=o}}
   if(!fin&&!erreur)throw new Error('coupé')}}
 catch(e){if(!ici())return;
  // Connexion coupée (téléphone verrouillé…) : le serveur a pu finir sans nous.
  if(conv)for(let k=0;k<20&&!fin;k++){await new Promise(f=>setTimeout(f,3000));if(!ici())return;try{const l=await lireConv(conv);if(!ici())return;if(l.length>avantMoi.length){fil=l;occupe=false;afficherFil();return}}catch{}}
  erreur='Connexion coupée. Vérifie ton réseau et réessaie.'}
 if(!ici())return;occupe=false;
 if(fin){fil.push({id:fin.fin,role:'assistant',texte:fin.texte,proposition:fin.proposition,acceptee:false,retour:fin.retour});afficherFil();if(fin.retenu||fin.retour)refresh();if(fin.proposition||fin.retour)enBas();return}
 fil=avantMoi;if(!fil.length)conv=null;const b=el('button','alt','Réessayer');b.type='button';b.onclick=()=>{joint=s;envoyer(texte)};z.replaceChildren(el('div','err',erreur),b);$('ch-go').disabled=false;enBas()}

// ---- Saisie ----
const zone=$('ch-t');function ajuster(){zone.style.height='auto';zone.style.height=Math.min(190,zone.scrollHeight)+'px'}
zone.oninput=ajuster;zone.onkeydown=e=>{if(e.key==='Enter'&&!e.shiftKey&&matchMedia('(pointer:fine)').matches){e.preventDefault();envoyer(zone.value)}};
$('ch-f').onsubmit=e=>{e.preventDefault();dictee?finirDictee(true):envoyer(zone.value)};
$('ch-neuf').onclick=()=>chatVide(pour);$('ch-retour').onclick=()=>show('sem');
// Le clavier de l'iPhone recouvre le bas de la page : on remonte la saisie juste au-dessus.
const vv=window.visualViewport;function clavier(){const k=vv?Math.max(0,innerHeight-vv.height-vv.offsetTop):0,on=document.activeElement===zone&&k>80;document.body.classList.toggle('clavier',on);document.documentElement.style.setProperty('--kb',on?k+'px':'0px')}
vv?.addEventListener('resize',clavier);vv?.addEventListener('scroll',clavier);zone.addEventListener('blur',()=>setTimeout(clavier,50));

// ---- Dictée : on parle, le serveur écrit. ✓ pour relire, flèche pour envoyer directement ----
const DICTEE_MAX=180;
function dessinerDictee(message,...x){const d=dictee,ecoute=!!d?.rec&&!d.son;$('ch-mic').hidden=!peutDicter||!!d;$('ch-t').hidden=!!d;$('dic-t').hidden=!d;$('dic-non').hidden=!d;$('dic-ok').hidden=!ecoute;$('ch-go').disabled=d?!ecoute:occupe;$('ch-f').classList.toggle('ecoute',ecoute);
 const z=$('dic-m');z.hidden=!message&&!ecoute;z.replaceChildren(...(message?[el('span','',message),...x]:ecoute?[el('span','','✓ pour relire avant, la flèche pour envoyer directement. Ta voix est écrite par Groq ; Carnet ne garde pas l\'enregistrement.')]:[]));if(!d)ajuster()}
function compteur(){const d=dictee;if(!d?.rec||d.son)return;const s=Math.floor((Date.now()-d.debut)/1000);$('dic-t').textContent='J\'écoute… '+chrono(s);if(s>=DICTEE_MAX)finirDictee(false)}
function couper(d){clearInterval(d.h);d.flux?.getTracks().forEach(t=>t.stop())}
function annulerDictee(){const d=dictee;if(!d){if(!$('dic-m').hidden)dessinerDictee();return}dictee=null;if(d.rec?.state==='recording'){d.rec.onstop=null;d.rec.stop()}couper(d);dessinerDictee()}
async function ecouter(){if(dictee)return;const d=dictee={envoi:false};zone.blur();$('dic-t').textContent='Autorise le micro…';dessinerDictee();
 try{d.flux=await navigator.mediaDevices.getUserMedia({audio:{echoCancellation:true,noiseSuppression:true,autoGainControl:true}});if(dictee!==d){couper(d);return}
  d.rec=new MediaRecorder(d.flux,{audioBitsPerSecond:48000});const m=[];d.rec.ondataavailable=e=>e.data.size&&m.push(e.data);d.rec.onstop=()=>{couper(d);if(dictee===d){d.son=new Blob(m,{type:d.rec.mimeType||m[0]?.type||'audio/mp4'});ecrire(d)}};d.rec.start();d.debut=Date.now();d.h=setInterval(compteur,250);dessinerDictee();compteur()}
 catch(e){couper(d);if(dictee!==d)return;dictee=null;dessinerDictee(e.name==='NotAllowedError'?'Micro refusé. Touche à nouveau le micro et choisis « Autoriser ». Si rien ne s\'affiche, ferme puis rouvre Carnet.':'Micro introuvable ou déjà utilisé par une autre appli.')}}
function finirDictee(envoi){const d=dictee;if(d?.rec?.state!=='recording')return;if(Date.now()-d.debut<700){annulerDictee();dessinerDictee('Trop court : touche le micro, parle, puis touche ✓.');return}d.envoi=envoi;d.rec.stop()}
async function ecrire(d){$('dic-t').textContent='J\'écris ce que tu as dit…';dessinerDictee();const r=await fonction('dictee',d.son,d.son.type);if(dictee!==d)return;
 if(r.vide){dictee=null;dessinerDictee(r.erreur);return}
 if(!r.texte){$('dic-t').textContent='Dictée pas encore écrite';const b=el('button','','Réessayer');b.type='button';b.onclick=()=>ecrire(d);dessinerDictee(r.erreur||'La dictée ne répond pas.',b);return}
 dictee=null;const avant_=zone.value.trim();zone.value=(avant_?avant_+' ':'')+r.texte;zone.value=zone.value.slice(0,4000);dessinerDictee();if(d.envoi)envoyer(zone.value);else saisie=Date.now()}
$('ch-mic').hidden=!peutDicter;$('ch-mic').onclick=ecouter;$('dic-non').onclick=annulerDictee;$('dic-ok').onclick=()=>finirDictee(false);
// Appli quittée ou téléphone verrouillé : ce qui est déjà dit n'est pas perdu.
document.addEventListener('visibilitychange',()=>{if(document.hidden&&dictee?.rec)finirDictee(false)});

// ---- Conversations enregistrées ----
$('cv-retour').onclick=()=>show('chat');
$('ch-liste').onclick=async()=>{show('conv');const z=$('cv');z.replaceChildren(el('p','mut','Chargement…'));const{data,error}=await sb.from('conversations').select('id,titre,maj_le')[pour?'eq':'is']('athlete_id',pour?.id??null).order('maj_le',{ascending:false}).limit(100);
 if(error){z.replaceChildren(el('p','mut','Conversations indisponibles hors ligne.'));return}if(!data.length){z.replaceChildren(el('p','mut','Aucune conversation pour le moment.'));return}
 z.replaceChildren(...data.map(c=>{const k=el('div','card conv'),a=el('button'),b=el('button','','Supprimer');a.type=b.type='button';a.append(el('b','',c.titre),el('span','mut',new Date(c.maj_le).toLocaleDateString('fr-BE',{day:'numeric',month:'long'})));
  a.onclick=async()=>{const j=++jeton;try{const l=await lireConv(c.id);if(j!==jeton)return;fil=l;conv=c.id;joint=null;occupe=false;show('chat');afficherFil();enBas()}catch{a.lastChild.textContent='Impossible à ouvrir hors ligne.'}};
  confirmer(b,'Confirmer',async()=>{const{error}=await sb.from('conversations').delete().eq('id',c.id);if(error){b.textContent='Échec';return}if(conv===c.id)chatVide(pour);k.remove()});k.append(a,b);return k}))};
