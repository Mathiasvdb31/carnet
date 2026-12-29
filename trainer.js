'use strict';
// Séance pour home trainer : un fichier .zwo, lu par Zwift, ROUVY et MyWhoosh.
// Les puissances sont en part de la FTP : l'appli calcule les watts avec la FTP réglée chez elle.
const NOMS_EFFORT=['récupération','endurance','tempo','seuil','VO2max','anaérobie','sprint'];
// Lettres que ces applis savent afficher : pas d'emoji ni de signes rares.
const simple=t=>String(t).replace(/[’‘]/g,'\'').replace(/«\s*|\s*»|[“”]/g,'"').replace(/×/g,'x').replace(/₂/g,'2').replace(/[–—−]/g,'-').replace(/…/g,'...').replace(/œ/g,'oe').replace(/Œ/g,'Oe').replace(/[^\x20-\x7e\u00c0-\u017f°²]+/g,' ').replace(/ {2,}/g,' ').trim();
const xml=t=>simple(t).replace(/&/g,'&amp;').replace(/</g,'&lt;').replace(/>/g,'&gt;').replace(/"/g,'&quot;').replace(/'/g,'&apos;');
const pourTrainer=p=>p.sport==='Vélo'&&!p.masquee&&p.blocs?.length>0;

// Consignes du coach en messages courts, affichés pendant l'échauffement.
function phrases(t){const l=[];for(const s of simple(t).split(/(?<=[.!?;]) +/)){let r='';for(const m of s.match(/\S{1,80}/g)||[]){if(r&&(r+' '+m).length>80){l.push(r);r=''}r+=(r?' ':'')+m}if(r)l.push(r)}return l}

function zwo(p){const b=[];for(const x of p.blocs){const s=Math.max(1,Math.round(x.min*60)),d=b[b.length-1];if(d&&d.z===x.z&&x.z<3)d.s+=s;else b.push({s,z:x.z})}
 const efforts=b.filter(x=>x.z>2).length,duree=s=>s<60?s+' s':s%60?Math.floor(s/60)+' min '+s%60:s/60+' min';let n=0;
 const corps=b.map((x,i)=>{const m=[];let t;
  if(x.z>2){n++;t=(efforts>1?`Effort ${n} sur ${efforts}`:'Effort')+' : '+NOMS_EFFORT[x.z-1]}
  else t=!efforts?(x.z===1?'Récupération':'Endurance'):!n?'Échauffement':n===efforts&&i===b.length-1?'Retour au calme':x.z===1||x.s<600?'Récupération':'Endurance';
  m.push([0,t+', '+duree(x.s)]);
  if(!i)phrases(p.detail||'').slice(0,6).forEach((q,k)=>{const o=15+k*12;if(o+10<x.s)m.push([o,q])});
  if(x.z>2&&x.s>=240)m.push([x.s-60,'Plus qu\'une minute']);
  return `    <SteadyState Duration="${x.s}" Power="${TYPE_IF[x.z-1]}">\n${m.map(([o,q])=>`      <textevent timeoffset="${o}" message="${xml(q)}"/>`).join('\n')}\n    </SteadyState>`});
 return `<?xml version="1.0" encoding="UTF-8"?>\n<workout_file>\n  <author>Carnet</author>\n  <name>${xml(p.d.slice(8)+'/'+p.d.slice(5,7)+' '+p.titre)}</name>\n  <description>${xml(p.detail||p.titre).slice(0,1500).replace(/&[a-z]*$/,'')}</description>\n  <sportType>bike</sportType>\n  <tags/>\n  <workout>\n${corps.join('\n')}\n  </workout>\n</workout_file>\n`}
const nomZwo=p=>(p.d+' '+simple(p.titre).normalize('NFD').replace(/[/:]/g,'-').replace(/[^A-Za-z0-9 -]+/g,'').replace(/ {2,}/g,' ').trim()).slice(0,70).trim()+'.zwo';

async function donnerZwo(p){const f=new File([zwo(p)],nomZwo(p),{type:'application/octet-stream'});
 // Téléphone : la feuille de partage (AirDrop, mail, Fichiers…). Ordinateur : un téléchargement.
 if(matchMedia('(pointer:coarse)').matches&&navigator.canShare?.({files:[f]}))try{await navigator.share({files:[f]});return''}catch(e){if(e.name==='AbortError')return''}
 const a=el('a');a.href=URL.createObjectURL(f);a.download=f.name;document.body.append(a);a.click();a.remove();setTimeout(()=>URL.revokeObjectURL(a.href),6e4);return`Fichier « ${f.name} » téléchargé.`}

const DOSSIER='%LocalAppData%\\Zwift\\Workouts',ETAPES={
 Zwift:['Télécharge la séance sur le PC.','Ouvre l\'Explorateur de fichiers, colle cette adresse dans la barre du haut, puis Entrée :',DOSSIER,'Ouvre le dossier dont le nom est un numéro et mets-y le fichier.','Ferme et relance Zwift. La séance est dans les entraînements, partie « Custom » (personnalisés). Choisis la route que tu veux.','Sur Mac : dossier Documents, puis Zwift, puis Workouts. Pas de dossier à numéro ? Crée et enregistre un entraînement personnalisé dans Zwift, il apparaîtra.'],
 ROUVY:['Télécharge la séance.','Dans ROUVY, ouvre « Workouts » et descends tout en bas, à « Add your own workout ».','Touche « Import from file » et choisis le fichier.'],
 MyWhoosh:['Télécharge la séance.','Va sur workout.mywhoosh.com et connecte-toi avec ton compte MyWhoosh.','Importe le fichier, puis touche « Export to MyWhoosh ».','Dans le jeu, la séance est dans « My Workouts ». S\'il était ouvert, relance-le.']};
function carteTrainer(p){const c=el('div','card trainer'),m=el('div','mut');m.setAttribute('role','status');c.append(el('h2','','Home trainer'));
 c.append(el('p','mut',(vu?`${vu.prenom} a aussi ce bouton. `:'')+'Un fichier pour Zwift, ROUVY ou MyWhoosh : la résistance suit le déroulé, et les consignes s\'affichent à l\'écran.'));
 const b=el('button','noir');b.type='button';b.append(icone('fichier'),'Télécharger la séance');b.onclick=async()=>{b.disabled=true;m.textContent=await donnerZwo(p);b.disabled=false};c.append(b,m);
 if(matchMedia('(pointer:coarse)').matches)c.append(el('p','mut','Le plus simple : ouvre Carnet sur l\'ordinateur du home trainer, à l\'adresse mathiasvdb31.github.io/carnet, avec le même e-mail.'));
 for(const[nom,l]of Object.entries(ETAPES)){const d=el('details'),o=el('ol');d.append(el('summary','','Mettre la séance dans '+nom));let fin='';for(const t of l){if(t===DOSSIER){const k=el('button','chemin',t);k.type='button';k.setAttribute('aria-label','Copier l\'adresse '+t);k.onclick=async()=>{try{await navigator.clipboard.writeText(t);k.classList.add('copie');setTimeout(()=>k.classList.remove('copie'),2e3)}catch{getSelection().selectAllChildren(k)}};o.lastChild.append(k)}else if(t.startsWith('Sur Mac'))fin=t;else o.append(el('li','',t.replace(/« /g,'«\u00a0').replace(/ »/g,'\u00a0»')))}d.append(o);if(fin)d.append(el('p','mut',fin));c.append(d)}
 c.append(el('p','mut',`Les watts sont calculés avec la FTP réglée dans Zwift, ROUVY ou MyWhoosh${ftp()?` : mets-y la même que dans Carnet, ${ftp()} W`:''}.`));return c}
