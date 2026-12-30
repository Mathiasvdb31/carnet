// Allures de course : l'allure au seuil calculée d'un temps sur 5 ou 10 km, les 5 zones, l'avis après chaque séance et l'ajustement.
'use strict';
// Bornes en part de la vitesse au seuil, les mêmes que dans les séances (chat/seances.ts).
const ZC=[.735,.86,.96,1.035],NOMS_C=['Récupération','Endurance','Tempo','Seuil','VO₂max'],SENS_C=['très facile','tu peux parler','quelques mots','dur mais régulier','très dur, court'];
const mmss=s=>{s=Math.round(s);return(s>=3600?Math.floor(s/3600)+':'+String(Math.floor(s%3600/60)).padStart(2,'0'):Math.floor(s/60))+':'+String(s%60).padStart(2,'0')};
// Le seuil est l'allure tenue environ une heure. Loi de Riegel : le temps augmente un peu plus vite que la distance (puissance 1,06).
const seuilSur=(km,t)=>3600/(km*(3600/t)**(1/1.06));
// Le 10 km, plus proche d'une heure d'effort, compte double. Même calcul que dans chat/seances.ts.
const seuilDe=(t5,t10)=>{const a=t5&&seuilSur(5,t5),b=t10&&seuilSur(10,t10);return a&&b?Math.round((a+2*b)/3):Math.round(a||b)||null};
// « 22:30 », « 22 min 30 », « 22 », « 1h02 », « 1:02:10 »
function lireTemps(t){const n=(String(t).match(/\d+/g)||[]).map(Number);if(!n.length||n.length>3||n.slice(1).some(x=>x>59))return null;if(n.length===3)return n[0]*3600+n[1]*60+n[2];if(n.length===2&&(/h/i.test(t)||n[0]<4))return n[0]*3600+n[1]*60;return n[0]*60+(n[1]||0)}
// Une allure est toujours en minutes et secondes : « 3:20 », « 3,20 », « 3 min 20 ».
function lireAllure(t){const n=(String(t).match(/\d+/g)||[]).map(Number);return n.length&&n.length<3&&!(n[1]>59)?n[0]*60+(n[1]||0):null}
// Un temps dont on connaît l'ordre de grandeur : « 4:10 » vaut 4 h 10 pour un marathon, 4 min 10 pour 200 m.
function lireDans(t,mn,mx){const n=(String(t).match(/\d+/g)||[]).map(Number);return[lireTemps(t),lireAllure(t),n.length===2&&n[1]<60?n[0]*3600+n[1]*60:null].find(s=>s>=mn&&s<=mx)||null}
const plage=(z,T,sansU)=>{const a=p=>allure(T/p,1).split(' ')[0],u=sansU?'':' '+allure(1,1).split(' ')[1];return(z<=1?`plus lent que ${a(ZC[0])}`:z>=5?`plus vite que ${a(ZC[3])}`:`${a(ZC[z-1])} à ${a(ZC[z-2])}`)+u};
function zonesAllure(T){const u=el('div','zw zc');NOMS_C.forEach((n,i)=>{const d=el('div'),p=el('i'),q=el('span','',n);p.style.background=`var(--z${i+1})`;q.append(el('small','',SENS_C[i]));d.append(p,el('b','','Z'+(i+1)),q,el('span','',plage(i+1,T,1)));u.append(d)});return u}
// En course, le travail plus vif que la VO2max reste en zone 5.
const nomZone=(z,sport)=>sport==='Course'?z>5?'Z5 · Vitesse':`Z${z} · ${NOMS_C[z-1]}`:`Z${z} · ${NOMS_Z[z-1]}`;

function carteAllures(){const i=D.fiche.infos||{},T=i.seuil_course,est=!T&&seuilEstime(),R=i.records||{},qui=vu?.id||user.id,c=el('form','card allures'),m=el('div','mut'),z=el('div'),champ=(t,v,ex)=>{const l=el('label','',t),x=el('input');x.value=v?mmss(v):'';x.placeholder=ex;x.maxLength=12;x.inputMode='text';x.autocomplete='off';l.append(x);return x},A=champ('Temps sur 5 km',i.temps_5,'22:30'),B=champ('Temps sur 10 km',i.temps_10,'47:00'),C=champ('Ou directement l\'allure au seuil (min/km)',null,T||est?mmss(T||est):'4:45'),d=el('div','grid'),b=el('button','go','Enregistrer');m.setAttribute('role','status');d.append(A.parentNode,B.parentNode);
 // Les temps que la personne a notés dans son profil, s'ils ne sont pas déjà utilisés.
 const dits=el('div'),n5=R[5]>=720&&R[5]<=3000&&R[5]!==i.temps_5,n10=R[10]>=1560&&R[10]<=6000&&R[10]!==i.temps_10;if(n5||n10){const b=bouton('alt','Utiliser ces temps',()=>{C.value='';if(R[5])A.value=mmss(R[5]);if(R[10])B.value=mmss(R[10]);voir()});dits.append(el('p','dits',`${vu?vu.prenom+' a noté':'Tu as noté'} : ${[R[5]&&'5 km en '+mmss(R[5]),R[10]&&'10 km en '+mmss(R[10])].filter(Boolean).join(', ')}.`),b)}
 c.append(el('h2','',vu?'Ses allures de course':'Mes allures de course'),el('p','mut',''+(vu?`Demande à ${vu.prenom} son`:'Un')+' temps récent, ou celui qui est possible aujourd\'hui, sur 5 km, 10 km ou les deux. Carnet calcule l\'allure au seuil et les 5 zones.'),dits,d,C.parentNode,z,m,b);
 const lu=()=>{const q=C.value.trim();if(q){const s=lireAllure(q);return s>=150&&s<=540?{s,main:true}:{e:'Écris l\'allure comme 4:15, entre 2:30 et 9:00 par km.'}}
  const t5=A.value.trim()?lireTemps(A.value):null,t10=B.value.trim()?lireTemps(B.value):null;
  if(A.value.trim()&&!(t5>=720&&t5<=3000))return{e:'Écris le temps sur 5 km comme 22:30.'};if(B.value.trim()&&!(t10>=1560&&t10<=6000))return{e:'Écris le temps sur 10 km comme 47:00 ou 1:02:00.'};
  if(!t5&&!t10)return{};const s=seuilDe(t5,t10),r=t5&&t10?t10/t5:null;if(s>540)return{e:'Ces temps sont trop lents pour calculer des zones. Marche et course, à l\'aise, suffit pour commencer.'};
  return{t5,t10,s,w:r&&r<2.02?'Le 10 km paraît trop rapide par rapport au 5 km. Vérifie les deux temps.':r>2.25?'Le 10 km est lent par rapport au 5 km : il y a de l\'endurance à gagner, ou un des temps est à vérifier.':''}};
 const voir=()=>{const r=lu(),neuf=r.s&&(r.main?r.s!==T:!T||r.t5!==(i.temps_5||null)||r.t10!==(i.temps_10||null)),s=neuf?r.s:T||(r.e?null:est),calc=seuilDe(i.temps_5,i.temps_10);z.replaceChildren();b.hidden=!neuf;m.textContent=r.e||(r.w||'');if(!s)return;
  z.append(el('div','big',`${neuf||T?'Seuil':'Seuil estimé'} : ${allure(s,1)}`));if(!neuf&&!T){z.append(el('p','mut',`Une estimation, d'après ${vu?'ses':'tes'} meilleures courses de l'année. Elle n'est pas juste ? Écris la vraie allure au seuil juste au-dessus.`),zonesAllure(s));return}if(!neuf&&calc&&calc!==T)z.append(el('p','mut',`${allure(calc,1)} d'après les temps, ajusté depuis.`));z.append(zonesAllure(s));
  if(!neuf&&!r.e){const g=el('div','grid'),aj=(t,k)=>{const n=Math.round(T*k),x=bouton('alt',t,async()=>{x.disabled=true;if(!await garderAllure(n))x.lastChild.textContent='Échec, réessaie'});x.type='button';x.disabled=n<150||n>540;return x};g.append(aj('Plus lent',1.02),aj('Plus vite',.98));z.append(el('p','mut','Trop dur ou trop facile ? Toutes les allures bougent de 2 %.'),g)}};
 A.oninput=B.oninput=C.oninput=voir;voir();
 c.onsubmit=async e=>{e.preventDefault();const r=lu();if(!r.s){m.textContent=r.e||'Écris au moins un temps.';return}b.disabled=true;const{error}=await sb.rpc('noter_allure',{p_user:qui,p_seuil:r.s,...(!r.main&&{p_temps:true,p_t5:r.t5,p_t10:r.t10})});b.disabled=false;if(error){m.textContent='Pas enregistré. Réessaie.';return}pousserMontre();await refresh()};
 return c}
async function garderAllure(s){const{error}=await sb.rpc('noter_allure',{p_user:vu?.id||user.id,p_seuil:s});if(error)return false;pousserMontre();await refresh();return true}

// ---- L'avis après une séance, d'une touche ----
const AVIS=[['trop facile','Trop facile'],['bien','Bien'],['dur','Dur'],['trop dur','Trop dur'],['pas faite','Pas faite']],avisDe=p=>D.retours.find(r=>r.prevue_id===p.id);
const aNoter=p=>(vu||suivi())&&!p.masquee&&p.sport!=='Repos'&&p.d<=auj()&&p.d>=plusJ(auj(),-30);
function boutonsAvis(p){const u=el('div','avis'),m=el('div','mut'),z=el('div'),a=avisDe(p)?.ressenti;m.setAttribute('role','status');u.setAttribute('role','group');u.setAttribute('aria-label','Avis sur '+p.titre);
 for(const[k,t]of AVIS){const b=el('button',k===a?'oui':'',t);b.type='button';b.setAttribute('aria-pressed',k===a);b.onclick=async()=>{u.querySelectorAll('button').forEach(x=>x.disabled=true);m.textContent='';const{error}=await sb.rpc('noter_ressenti',{p_prevue:p.id,p_ressenti:k===a?null:k});if(error){u.querySelectorAll('button').forEach(x=>x.disabled=false);m.textContent='Pas enregistré. Vérifie ta connexion et réessaie.';return}await refresh();if(!$('det').hidden&&z.isConnected)z.replaceWith(boutonsAvis(p))};u.append(b)}
 if(a)m.textContent=vu?'Noté.':'Noté, ton coach le voit.';z.append(u,m);return z}
function carteAvis(p){const c=el('div','card');c.append(el('h2','',vu?`Comment c'était pour ${vu.prenom} ?`:'Comment c\'était ?'),boutonsAvis(p));return c}
// En haut de la semaine : la dernière séance passée sans avis.
function dessinerAvis(){const z=$('avis');z.replaceChildren();if(!suivi())return;const p=D.prevues.filter(p=>aNoter(p)&&p.d>=plusJ(auj(),-3)&&(p.d<auj()||realisee.get(p.id)||new Date().getHours()>=18)&&!avisDe(p)).pop();if(!p)return;
 const c=el('div','card');c.append(el('h2','','Comment c\'était ?'),el('p','mut',`${p.titre}, ${p.d===auj()?'aujourd\'hui':longue(p.d)}`),boutonsAvis(p));z.append(c)}

// ---- Pour le coach : deux avis pareils de suite en course, Carnet propose de bouger les allures ----
function conseilAllure(){const i=D.fiche?.infos||{},T=i.seuil_course;if(!vu||!T)return null;const depuis=i.seuil_le?new Date(i.seuil_le).getTime():0,par=new Map(D.prevues.map(p=>[p.id,p]));
 const l=D.retours.filter(r=>par.get(r.prevue_id)?.sport==='Course'&&new Date(r.maj_le).getTime()>depuis&&['trop facile','bien','dur','trop dur'].includes(r.ressenti)).sort((a,b)=>a.d<b.d?1:a.d>b.d?-1:b.id-a.id).slice(0,2);
 if(l.length<2||l[0].ressenti!==l[1].ressenti||!/^trop/.test(l[0].ressenti))return null;const dur_=l[0].ressenti==='trop dur',n=Math.round(T*(dur_?1.02:.98));if(n<150||n>540)return null;
 const c=carte(dur_?'Allures trop dures ?':'Allures trop faciles ?',el('p','',`${vu.prenom} a trouvé ses 2 dernières séances de course ${dur_?'trop dures':'trop faciles'}. Passer son seuil de ${allure(T,1)} à ${allure(n,1)} ? Toutes ses séances à venir suivront.`)),
  f=(cl,t,s)=>{const b=bouton(cl,t,async()=>{c.querySelectorAll('button').forEach(x=>x.disabled=true);if(!await garderAllure(s)){c.querySelectorAll('button').forEach(x=>x.disabled=false);b.lastChild.textContent='Échec, réessaie'}});return b};
 c.append(f('noir','Ajuster ses allures',n),f('alt','Garder comme ça',T));return c}
