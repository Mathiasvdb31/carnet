'use strict';
// Séance pour home trainer : un fichier .zwo, lu par Zwift, ROUVY et MyWhoosh.
// Les puissances sont en part de la FTP : l'appli calcule les watts avec la FTP réglée chez elle.
const NOMS_EFFORT=['récupération','endurance','tempo','seuil','VO2max','anaérobie','sprint'];
// Lettres que ces applis savent afficher : pas d'emoji ni de signes rares.
const simple=t=>String(t).replace(/[’‘]/g,'\'').replace(/«\s*|\s*»|[“”]/g,'"').replace(/×/g,'x').replace(/₂/g,'2').replace(/[–—−]/g,'-').replace(/…/g,'...').replace(/œ/g,'oe').replace(/Œ/g,'Oe').replace(/[^\x20-\x7e\u00c0-\u017f°²]+/g,' ').replace(/ {2,}/g,' ').trim();
const xml=t=>simple(t).replace(/&/g,'&amp;').replace(/</g,'&lt;').replace(/>/g,'&gt;').replace(/"/g,'&quot;').replace(/'/g,'&apos;');
const estTest=p=>p.sport==='Vélo'&&/\btest\b/i.test(p.titre)&&/\bftp\b/i.test(p.titre),estHT=p=>p.sport==='Vélo'&&/\bHT\b|home.?trainer/i.test(p.titre);
const pourTrainer=p=>p.sport==='Vélo'&&!p.masquee&&p.blocs?.length>0;

// Consignes du coach en messages courts, affichés pendant l'échauffement.
function phrases(t){const l=[];for(const s of simple(t).split(/(?<=[.!?;]) +/)){let r='';for(const m of s.match(/\S{1,80}/g)||[]){if(r&&(r+' '+m).length>80){l.push(r);r=''}r+=(r?' ':'')+m}if(r)l.push(r)}return l}

function zwo(p){const test=estTest(p),b=[];for(const x of p.blocs){const s=Math.max(1,Math.round(x.min*60)),d=b[b.length-1];if(d&&d.z===x.z&&x.z<3&&d.p===x.p)d.s+=s;else b.push({s,z:x.z,p:x.p})}
 const efforts=b.filter(x=>x.z>2).length,duree=s=>s<60?s+' s':s%60?Math.floor(s/60)+' min '+s%60:s/60+' min';let n=0;
 const corps=b.map((x,i)=>{const m=[];let t;
  const libre=test&&x.z>3&&x.s>=300;
  if(x.z>2){n++;t=libre?(x.s>=1200?'LE TEST : à fond et régulier':'Très fort, sans te griller'):(efforts>1?`Effort ${n} sur ${efforts}`:'Effort')+' : '+NOMS_EFFORT[x.z-1]}
  else t=!efforts?(x.z===1?'Récupération':'Endurance'):!n?'Échauffement':n===efforts&&i===b.length-1?'Retour au calme':x.z===1||x.s<600?'Récupération':'Endurance';
  m.push([0,t+', '+duree(x.s)]);
  if(!i)phrases(p.detail||'').slice(0,6).forEach((q,k)=>{const o=15+k*12;if(o+10<x.s)m.push([o,q])});
  if(libre&&x.s>=1200)m.push([20,'Change de vitesse pour trouver ton effort'],[300,'5 min : garde le même rythme'],[600,'Moitié du test, continue comme ça'],[900,'Plus que 5 minutes : accélère si tu peux']);
  if(x.z>2&&x.s>=240)m.push([x.s-60,test?'Dernière minute, donne tout':'Plus qu\'une minute']);
  const type=libre?'FreeRide':'SteadyState';return `    <${type} Duration="${x.s}" ${libre?'FlatRoad="1"':`Power="${part(x)}"`}>\n${m.map(([o,q])=>`      <textevent timeoffset="${o}" message="${xml(q)}"/>`).join('\n')}\n    </${type}>`});
 return `<?xml version="1.0" encoding="UTF-8"?>\n<workout_file>\n  <author>Carnet</author>\n  <name>${xml(p.d.slice(8)+'/'+p.d.slice(5,7)+' '+p.titre)}</name>\n  <description>${xml(p.detail||p.titre).slice(0,1500).replace(/&[a-z]*$/,'')}</description>\n  <sportType>bike</sportType>\n  <tags/>\n  <workout>\n${corps.join('\n')}\n  </workout>\n</workout_file>\n`}
const nomZwo=p=>(p.d+' '+simple(p.titre).normalize('NFD').replace(/[/:]/g,'-').replace(/[^A-Za-z0-9 -]+/g,'').replace(/ {2,}/g,' ').trim()).slice(0,70).trim()+'.zwo';

const donnerZwo=p=>donner(new File([zwo(p)],nomZwo(p),{type:'application/octet-stream'}));
async function donner(f){
 // Téléphone : la feuille de partage (AirDrop, mail, Fichiers…). Ordinateur : un téléchargement.
 if(matchMedia('(pointer:coarse)').matches&&navigator.canShare?.({files:[f]}))try{await navigator.share({files:[f]});return''}catch(e){if(e.name==='AbortError')return''}
 const a=el('a');a.href=URL.createObjectURL(f);a.download=f.name;document.body.append(a);a.click();a.remove();setTimeout(()=>URL.revokeObjectURL(a.href),6e4);return`Fichier « ${f.name} » téléchargé.`}

const DOSSIER='%LocalAppData%\\Zwift\\Workouts',ETAPES={
 Zwift:['Télécharge la séance sur le PC.','Ouvre l\'Explorateur de fichiers, colle cette adresse dans la barre du haut, puis Entrée :',DOSSIER,'Ouvre le dossier dont le nom est un numéro et mets-y le fichier.','Ferme et relance Zwift. La séance est dans les entraînements, partie « Custom » (personnalisés). Choisis la route que tu veux.','Sur Mac : dossier Documents, puis Zwift, puis Workouts. Pas de dossier à numéro ? Crée et enregistre un entraînement personnalisé dans Zwift, il apparaîtra.'],
 ROUVY:['Télécharge la séance.','Dans ROUVY, ouvre « Workouts » et descends tout en bas, à « Add your own workout ».','Touche « Import from file » et choisis le fichier.'],
 MyWhoosh:['Télécharge la séance.','Va sur workout.mywhoosh.com et connecte-toi avec ton compte MyWhoosh.','Importe le fichier, puis touche « Export to MyWhoosh ».','Dans le jeu, la séance est dans « My Workouts ». S\'il était ouvert, relance-le.']};
function carteTrainer(p){const c=el('div','card trainer'),m=el('div','mut');m.setAttribute('role','status');c.append(el('h2','','Home trainer'));
 c.append(el('p','mut',(vu?`${vu.prenom} a aussi ce bouton. `:'')+(estTest(p)?'Un fichier pour Zwift, ROUVY ou MyWhoosh. La résistance suit l\'échauffement, puis te laisse libre pendant les efforts : change de vitesse pour trouver ton rythme. Si elle reste bloquée, coupe le mode ERG.':'Un fichier pour Zwift, ROUVY ou MyWhoosh : la résistance suit le déroulé, et les consignes s\'affichent à l\'écran.')));
 const b=el('button','noir');b.type='button';b.append(icone('fichier'),'Télécharger la séance');b.onclick=async()=>{b.disabled=true;m.textContent=await donnerZwo(p);b.disabled=false};c.append(b,m);if(vu)c.append(boutonEnvoi([p]));
 if(!vu&&matchMedia('(pointer:coarse)').matches)c.append(el('p','mut','Le plus simple : ouvre Carnet sur l\'ordinateur du home trainer, à l\'adresse mathiasvdb31.github.io/carnet, avec le même e-mail.'));
 for(const[nom,l]of Object.entries(ETAPES)){const d=el('details'),o=el('ol');d.append(el('summary','','Mettre la séance dans '+nom));let fin='';for(const t of l){if(t===DOSSIER){const k=el('button','chemin',t);k.type='button';k.setAttribute('aria-label','Copier l\'adresse '+t);k.onclick=async()=>{try{await navigator.clipboard.writeText(t);k.classList.add('copie');setTimeout(()=>k.classList.remove('copie'),2e3)}catch{getSelection().selectAllChildren(k)}};o.lastChild.append(k)}else if(t.startsWith('Sur Mac'))fin=t;else o.append(el('li','',t.replace(/« /g,'«\u00a0').replace(/ »/g,'\u00a0»')))}d.append(o);if(fin)d.append(el('p','mut',fin));c.append(d)}
 if(!estTest(p))c.append(pendant());
 if(!estTest(p))c.append(el('p','mut',`Les watts sont calculés avec la FTP réglée dans Zwift, ROUVY ou MyWhoosh${ftp()?` : mets-y la même que dans Carnet, ${ftp()} W`:''}.`));return c}

function pendant(){const d=el('details'),u=el('ul');d.append(el('summary','','Pendant la séance'));for(const t of['La résistance change toute seule : ne touche pas aux vitesses, garde juste ta cadence.','Trop dur ? Baisse l\'intensité dans l\'appli, de 5 % à la fois. Tu peux aussi passer un bloc.','Mets un ventilateur et bois : on chauffe beaucoup plus que dehors.'])u.append(el('li','',t));d.append(u);return d}

// ---- Le lien d'une séance, à envoyer à l'athlète avec l'explication ----
const lienSeance=p=>location.origin+location.pathname+'#seance='+p.id;
function messageSeances(l){const un=l.length===1;return`Salut ${vu.prenom} ! ${un?'Ta séance':'Tes séances'} home trainer :\n\n`+l.map(p=>`${maj1(longue(p.d))} · ${p.titre} (${dur(prevSec(p))})\n${p.detail?p.detail+'\n':''}Le fichier est ici : ${lienSeance(p)}`).join('\n\n')+'\n\nOuvre le lien sur l\'ordinateur du home trainer, connecte-toi et touche « Télécharger la séance ».'}
function boutonEnvoi(l){const t=l.length>1?'Envoyer les séances HT à ':'Envoyer la séance à ',b=bouton('alt',navigator.share?t+vu.prenom:'Copier le message pour '+vu.prenom,async()=>{const texte=messageSeances(l),s=b.lastChild;if(navigator.share)return navigator.share({text:texte}).catch(()=>{});try{await navigator.clipboard.writeText(texte);s.textContent='Message copié : colle-le où tu veux'}catch{s.textContent='Copie impossible sur ce navigateur'}},'partage');return b}
// Un lien ou une notification ouvre l'appli au bon endroit : #seance=, #sortie=, #athlete=, #mot=, #cal.
let lienOuvert=null;const lireLien=h=>{const m=h.match(/^#(seance|sortie|athlete|mot|cal)(?:=([0-9a-f-]{1,40}))?$/);if(m){lienOuvert={quoi:m[1],id:m[2]};if(location.hash)history.replaceState(null,'',location.pathname);if(!user)$('login-t').textContent='Connecte-toi pour ouvrir ta séance.'}return !!m};
// Appelé dès que les données sont là.
function ouvrirLien(){const x=lienOuvert;if(!x)return;if(x.quoi==='mot'){const m=D.mots.find(m=>m.id===+x.id);if(m||(vu&&x.essaye)){lienOuvert=null;if(m)ouvrirMot(m);return}}
 if(vu){if(x.quoi==='athlete'&&x.id===vu.id){lienOuvert=null;return}fermerAthlete();return}if(!D.fiche)return;lienOuvert=null;
 if(x.quoi==='cal')return show(dernierCal='sem');
 if(x.quoi==='athlete'){sb.rpc('mes_athletes').then(({data})=>{const a=data?.find(a=>a.user_id===x.id);if(a)ouvrirAthlete(a)});return}
 // Pour le coach, le message est sous la séance d'un athlète : ouvrir d'abord cet athlète.
 if(x.quoi==='mot'){show(dernierCal='sem');if(D.fiche.est_coach)Promise.all([sb.rpc('mot_de_qui',{p_id:+x.id}),sb.rpc('mes_athletes')]).then(([q,l])=>{const a=l.data?.find(a=>a.user_id===q.data);if(a&&!vu){lienOuvert={...x,essaye:true};ouvrirAthlete(a)}});return}
 if(x.quoi==='sortie'){const r=D.sorties.find(r=>r.id===x.id);show(dernierCal='sem');if(r)ouvrir(r);return}
 const p=D.prevues.find(p=>p.id===+x.id);if(p)ouvrirPrevue(p);else{show(dernierCal='sem');$('sync-t').textContent=D.fiche.est_coach?'Ce lien est pour ton athlète : la séance est dans son calendrier.':'Cette séance n\'est plus dans ton calendrier.'}}
lireLien(location.hash);addEventListener('hashchange',()=>{if(lireLien(location.hash)&&user)ouvrirLien()});
navigator.serviceWorker?.addEventListener('message',e=>{if(e.data?.neuf&&user&&!document.hidden)refresh();if(typeof e.data?.lien==='string'&&lireLien(e.data.lien)&&user)refresh()});

const lienHT=p=>{const b=bouton('lienht','Fichier home trainer',async()=>{b.disabled=true;if(await donnerZwo(p))b.lastChild.textContent='Téléchargé ✓';b.disabled=false},'fichier');b.setAttribute('aria-label','Télécharger la séance '+p.titre);return b};

// ---- Résultat d'un test FTP ----
const testANoter=p=>estTest(p)&&!p.masquee&&p.d<=auj()&&p.d>plusJ(auj(),-14)&&D.fiche?.ftp_le!==p.d;
function zonesWatts(F){const u=el('div','zw');NOMS_Z.forEach((n,i)=>{const d=el('div'),p=el('i');p.style.background=`var(--z${i+1})`;d.append(p,el('b','','Z'+(i+1)),el('span','',n),el('span','',i===0?'moins de '+Math.round(BORNES[0]*F)+' W':i===6?'plus de '+Math.round(BORNES[5]*F)+' W':Math.round(BORNES[i-1]*F)+' à '+Math.round(BORNES[i]*F)+' W'));u.append(d)});return u}
function carteTest(p){const c=el('div','card test'),z=el('div');c.append(el('h2','','Résultat du test'),z);
 if(p.d>auj()){z.append(el('p','mut',vu?`Après le test, ${vu.prenom} note ici sa puissance moyenne des 20 minutes. Tu peux aussi le faire.`:'Après le test, note ici ta puissance moyenne des 20 minutes. Carnet calcule ta FTP et tes zones.'));return c}
 const fait=F=>{z.replaceChildren(el('div','big',`FTP : ${F} W`),el('p','mut',vu?`Les séances ${de(vu.prenom)} suivent maintenant ces zones.`:`Mets aussi ${F} W dans Zwift, ROUVY ou MyWhoosh.${suivi()?' Ton coach est prévenu.':''}`),zonesWatts(F));const b=bouton('alt','Corriger le résultat',()=>saisir());z.append(b);if(vu)z.append(bouton('noir','Préparer la suite',()=>{chatVide(vu);show('chat');envoyer('Le résultat du test FTP est là. Prépare la suite.')},'chat'))};
 const saisir=()=>{const f=el('form'),l=el('label','','Puissance moyenne sur les 20 minutes (W)'),x=el('input'),m=el('div','mut'),b=el('button','go','Calculer '+(vu?'la':'ma')+' FTP');x.inputMode='numeric';x.maxLength=3;x.placeholder='Exemple : 240';x.required=true;m.setAttribute('role','status');l.append(x);f.append(l,m,b);z.replaceChildren(f);
  const r=realisee.get(p.id);if(r?.detail_etat==='ok')lire('sorties','best:detail->best').eq('id',r.id).maybeSingle().then(({data})=>{const w=data?.best?.[1200];if(w&&!x.value){x.value=w;m.textContent=`Trouvé dans la sortie du jour : ${w} W. Vérifie et valide.`}});
  else m.textContent='Ce chiffre est dans le résumé de l\'appli à la fin de la séance. Si tu ajoutes le fichier de la sortie dans Carnet, il se remplit tout seul.';
  f.onsubmit=async e=>{e.preventDefault();const w=Math.round(Number(x.value.replace(',','.')));if(!(w>=60&&w<=700)){m.textContent='Il faut un nombre entre 60 et 700 W.';return}b.disabled=true;const{data,error}=await sb.rpc('resultat_test',{p_prevue:p.id,p_watts:w});b.disabled=false;if(error){m.textContent='Pas enregistré. Vérifie ta connexion et réessaie.';return}await refresh();fait(data)}};
 if(ftp()&&D.fiche.ftp_le===p.d)fait(ftp());else saisir();return c}
