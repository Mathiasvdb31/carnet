'use strict';
// Espace coach, invitations, profil et séances prévues.
// Le jeton est après le « # » : il n'est jamais envoyé au serveur qui héberge la page.
let invitation=(location.hash.match(/^#invitation=([0-9a-f]{48})$/)||[])[1]||null;
const bouton=(c,t,f,ic)=>{const b=el('button',c);b.type='button';if(ic)b.append(icone(ic));b.append(el('span','',t));if(f)b.onclick=f;return b};
const carte=(t,...x)=>{const c=el('div','card');if(t)c.append(el('h2','',t));c.append(...x);return c};
const surTelephone=()=>matchMedia('(display-mode:standalone)').matches||navigator.standalone===true;
async function fonction(nom,corps,type){const{data:{session}}=await sb.auth.getSession();
 try{const r=await fetch(URL_BASE+'/functions/v1/'+nom,{method:'POST',headers:{Authorization:'Bearer '+(session?.access_token||CLE_PUBLIQUE),apikey:CLE_PUBLIQUE,'Content-Type':type||'application/json'},body:type?corps:JSON.stringify(corps)});
  return await r.json().catch(()=>({erreur:'Le serveur ne répond pas. Réessaie.'}))}catch{return{erreur:'Connexion impossible. Vérifie ta connexion internet.'}}}

// ---- Arrivée par un lien d'invitation ----
function finInvitation(){invitation=null;history.replaceState(null,'',location.pathname)}
async function accueillir(){const f=$('if'),t=$('inv-t'),z=$('inv-info'),deja=$('inv-deja');show('inv');f.hidden=deja.hidden=true;z.replaceChildren();t.textContent='Vérification du lien…';
 const i=await fonction('inscription',{jeton:invitation}),entrerB=bouton('alt',user?'Ouvrir mon carnet':'Se connecter',()=>{finInvitation();show(user?'sem':'login')});
 if(i.erreur){t.textContent=i.erreur;z.append(entrerB);return}
 const partage=`${i.coach} verra tes sorties, tes notes, tes disponibilités, ton profil et ta photo, et fera ton plan. Quand tu parles au chat de tes séances, de ta forme ou d'une douleur, l'IA lui envoie un résumé : tu le vois et tu peux le retirer. Carnet ne lui montre pas le reste de tes conversations. Pour préparer tes séances, ton coach peut utiliser l'IA de Carnet (Groq), qui lit alors ces données. Tu peux arrêter le partage quand tu veux.`;
 if(user&&!i.nouveau_mdp){const{data}=await sb.from('sportifs').select('est_coach').maybeSingle();
  if(data?.est_coach){t.textContent='Ce lien est pour ton athlète. Envoie-le sans l\'utiliser.';z.append(entrerB);return}
  // Le lien commun sert aussi à revenir : pas de question à qui partage déjà avec ce coach.
  const{data:c}=await sb.rpc('mon_coach');if(c&&c===i.coach){finInvitation();show('sem');return}
  t.textContent=`${i.coach} t'invite à partager ton carnet.`;z.append(el('p','mut',partage),bouton('noir','Accepter',async e=>{e.currentTarget.disabled=true;const{error}=await sb.rpc('rejoindre',{p_jeton:invitation});if(error){t.textContent='Le lien n\'a pas fonctionné. Demande un nouveau lien.';return}finInvitation();show('sem');refresh()}),entrerB);return}
 f.hidden=false;$('if-n').hidden=i.nouveau_mdp;$('if-go').textContent=i.nouveau_mdp?'Changer mon mot de passe':'Créer mon carnet';$('imsg').textContent='';
 if(i.nouveau_mdp)$('if-photo').replaceChildren();else photoInscription($('if-photo'));
 t.textContent=i.nouveau_mdp?`${i.prenom}, choisis ton nouveau mot de passe.`:`${i.coach} t'invite dans Carnet, ton carnet d'entraînement.`;
 if(!i.nouveau_mdp){deja.hidden=false;z.append(el('p','mut',partage),el('p','mut','Le chat est une intelligence artificielle : tes messages (écrits ou dictés), tes sorties et ton plan sont envoyés à Groq, qui fabrique les réponses.'))}}
$('inv-deja').onclick=()=>{$('login-t').textContent='Connecte-toi : tu pourras accepter l\'invitation juste après.';show('login')};
$('if').onsubmit=async e=>{e.preventDefault();const b=$('if-go'),mdp=$('i-pw').value;b.disabled=true;$('imsg').textContent='Un instant…';
 const r=await fonction('inscription',{jeton:invitation,prenom:$('i-pre').value,nom:$('i-nom').value,email:$('i-em').value,mdp});b.disabled=false;if(r.erreur){$('imsg').textContent=r.erreur;return}
 finInvitation();$('i-pw').value='';$('imsg').textContent='';const{error}=await sb.auth.signInWithPassword({email:r.email,password:mdp});if(error){$('em').value=r.email;$('login-t').textContent='C\'est prêt : connecte-toi.';show('login')}else{const p=photoNeuve;photoNeuve=null;$('if-photo').replaceChildren();if(user)show('sem');if(p)envoyerPhoto(p)}};

// ---- Liste des athlètes ----
const complet=a=>[a.prenom,a.nom].filter(Boolean).join(' ');
function viderCoach(){$('nav-ath').hidden=true;$('ath-l').replaceChildren();$('ath-lien').replaceChildren();$('nav-neuf').hidden=true;['bord','ana','pro-infos','pro-nolio','pro-compte','accueil','retours','avis','pro-allures'].forEach(i=>{$(i).replaceChildren();$(i).cle=null})}
async function chargerAthletes(){const z=$('ath-l');if(!z.childNodes.length)z.append(el('p','mut','Chargement…'));const{data,error}=await sb.rpc('mes_athletes');
 if(error){z.replaceChildren(el('p','mut','Liste indisponible. Vérifie ta connexion.'));return}
 if(!data.length){z.replaceChildren(el('div','card mut','Personne pour le moment. Touche « Inviter un athlète » et envoie le lien : dès que la personne crée son compte, elle apparaît ici.'));return}
 const court=d=>midi(d).toLocaleDateString('fr-BE',{weekday:'short',day:'numeric',month:'short'});
 z.replaceChildren(...data.map(a=>{const c=bouton('card athlete','',()=>ouvrirAthlete(a)),x=el('div'),l=(t,v)=>{const p=el('div','mut',t);p.append(el('b','',v));x.append(p)};c.replaceChildren(avatar(a.user_id,a.prenom,a.nom),x);const nl=el('div','nomligne');nl.append(el('b','',complet(a)));const nr=a.retours_neufs||0,nm=a.mots_neufs||0,nt=nr+nm;if(nt)nl.append(el('i','neuf',nt+(nr&&nm?' nouveaux':(nr?' retour':' message')+(nt>1?'s':''))));x.append(nl);const an=direAnniv(a.anniv,7);if(an)x.append(el('div','anniv',an));
  l('Cette semaine : ',a.semaine_n?`${dur(a.semaine_s)} en ${a.semaine_n} sortie${a.semaine_n>1?'s':''}${a.semaine_tss?' · charge '+a.semaine_tss:''}`:'rien encore');if(a.derniere)l('Dernière sortie : ',court(a.derniere));l('À venir : ',a.prochaine?`${court(a.prochaine_d)} · ${a.prochaine}`:'rien de prévu');l('Disponibilités : ',a.dispo_jusqu?'jusqu\'au '+court(a.dispo_jusqu):'pas encore données');return c}))}
// Point sur « Athlètes » quand un retour n'a pas encore été lu.
async function pastille(){const b=$('nav-neuf');if(vu)return;if(!D.fiche?.est_coach){b.hidden=true;return}const{data}=await sb.rpc('mes_athletes').select('retours_neufs,mots_neufs');if(data)b.hidden=!data.some(a=>a.retours_neufs||a.mots_neufs)}
function ouvrirAthlete(a){neufs.clear();choisis.clear();vu={id:a.user_id,prenom:a.prenom,nom:a.nom};D=VIDE();semaines=8;ouvertes.clear();$('futur').replaceChildren(el('p','mut','Chargement…'));$('passe').replaceChildren();draw();show(dernierCal='sem');refresh()}
function fermerAthlete(){vu=null;if(pour)chatVide();D=VIDE();semaines=8;ouvertes.clear();try{const c=JSON.parse(localStorage.getItem(CACHE));if(c?.qui===user.id)D={...VIDE(),...c.D}}catch{}draw();refresh()}
$('ath-retour').onclick=()=>{fermerAthlete();show('ath');chargerAthletes()};

async function creerLien(z,pour,nouveau){z.replaceChildren(el('p','mut',pour||nouveau?'Création du lien…':'Un instant…'));const{data,error}=await sb.rpc('inviter',pour?{p_pour:pour.id}:{p_nouveau:!!nouveau});if(error){z.replaceChildren(el('p','mut','Le lien n\'a pas été créé. Réessaie.'));return}
 const url=location.origin+location.pathname+'#invitation='+data,texte=pour?'Voici le lien pour choisir un nouveau mot de passe dans Carnet :':'Voici ton carnet d\'entraînement. Ouvre ce lien dans Safari (ou Chrome) et crée ton compte :',m=el('div','mut',pour?`Valable 2 jours, une seule fois. Envoie-le uniquement à ${pour.prenom}.`:'Toujours le même, pour toutes les personnes que tu invites. Celui qui l\'a peut créer un compte et apparaît dans ta liste.');m.setAttribute('role','status');
 const c=carte(pour?'Lien prêt':nouveau?'Ton nouveau lien':'Ton lien d\'invitation',m);if(navigator.share)c.append(bouton('noir','Envoyer le lien',()=>navigator.share({text:texte,url}).catch(()=>{}),'partage'));
 c.append(bouton(navigator.share?'alt':'noir','Copier le lien',async()=>{try{await navigator.clipboard.writeText(texte+' '+url);m.textContent='Lien copié : colle-le dans ton message.'}catch{m.textContent=url}}));
 if(!pour){const b=bouton('alt','Changer de lien');confirmer(b,'Confirmer : l\'ancien lien ne marchera plus',()=>creerLien(z,null,true));c.append(b)}z.replaceChildren(c)}
$('inviter').onclick=()=>creerLien($('ath-lien'));

// ---- Ce qui change selon la personne ----
function dessinerCoach(){const f=D.fiche;$('accueil').hidden=!!vu;$('barre-moi').hidden=!!vu;$('barre-ath').hidden=!vu;$('ath-n').replaceChildren(...(vu?[avatar(vu.id,vu.prenom,vu.nom,'petit'),el('span','',complet(vu))]:[]));if(!vu)$('nav-ath').hidden=!f?.est_coach;
 const[,q,a,o]=$('puces').children;q.hidden=!f||!(vu||f.coach_id);a.hidden=!!vu;o.textContent=vu?'Profil':'Objectifs';$('prevoir').hidden=!f||suivi();$('prep').hidden=!f||!vu;$('prep').lastChild.textContent='Préparer ses séances avec l\'IA';$('prevoir').lastChild.textContent=vu?'Prévoir une séance pour '+vu.prenom:'Prévoir une séance';
 $('add-fit').hidden=!!D.sync;$('add-t').textContent=D.sync?'Tes sorties Garmin arrivent seules. Ajoute ici ce qui n\'est pas sur Garmin.':'Ajoute ta sortie avec son fichier, ou à la main plus bas.';
 dessinerDispos();dessinerAvis();dessinerRetours();if(!f)return;const obj=$('s-obj');
 if(vu){obj.replaceChildren();const b=el('div');obj.append(b);tableauDeBord(b);const a=dessinerCoach.a||=el('div','zones');dessinerZones(a);obj.append(a);formInfos(obj,true);return}
 if(!f.contenu?.objectifs){obj.append(el('h1','','Objectifs'),el('div','card texte',f.infos?.objectif||'Pas encore d\'objectif. Dis-le au chat ou écris-le dans ton profil.'),bouton('alt','Modifier mon profil',()=>pageAna('infos',null,()=>show(dernierCal='obj'))))}
 else if(f.infos?.objectif)obj.append(carte('En plus',el('div','texte',f.infos.objectif)));
 dessinerZones($('pro-allures'));formInfos($('pro-infos'));carteNolio();carteCompte();demarrage();dessinerReglages()}
// Une carte n'est refaite que si ses données ont changé : ce qui est en train d'être écrit reste.
const change=(z,...k)=>{const c=JSON.stringify(k);if(z.cle===c&&z.childNodes.length)return false;z.cle=c;z.replaceChildren();return true};

function formInfos(z,athlete){const f=D.fiche,i=f.infos||{},qui=vu?.id||user.id;const propre={...i,seuil_course:0,seuil_le:0,temps_5:0,temps_10:0,records:0,seuil_natation:0};if(!athlete&&!change(z,propre,f.ftp,f.memoire,f.prenom,f.nom))return;
 const cle=JSON.stringify([propre,f.ftp,D.suivi]);if(athlete&&formInfos.garde?.qui===qui&&formInfos.garde.k===cle){z.append(...formInfos.garde.n);return}
 const c=el('form','card'),m=el('div','mut'),champ=(t,v,o={})=>{const l=el('label','',t),x=el(o.long?'textarea':'input');if(o.long)x.rows=2;x.maxLength=o.max||1000;if(o.type)x.type=o.type;x.value=v??'';if(o.num)x.inputMode='numeric';if(o.ex)x.placeholder=o.ex;l.append(x);c.append(l);return x},choix=(t,v,o)=>{const l=el('label','',t),x=el('select');for(const[k,n]of o){const q=el('option','',n);q.value=k;x.append(q)}x.value=v||'';l.append(x);c.append(l);return x};m.setAttribute('role','status');
 c.append(el('h2','',athlete?'Son profil':'À propos de moi'));
 const partie=t=>c.append(el('h3','',t)),N=athlete?null:[champ('Prénom',f.prenom,{max:40}),champ('Nom',f.nom,{max:60})],sports=new Set(i.sports||[]),u=el('div','avis');
 u.setAttribute('role','group');u.setAttribute('aria-label','Sports pratiqués');for(const s of ['Vélo','Course','Natation','Musculation','Marche']){const b=el('button',sports.has(s)?'oui':'',s);b.type='button';b.setAttribute('aria-pressed',sports.has(s));b.onclick=()=>{sports.has(s)?sports.delete(s):sports.add(s);b.className=sports.has(s)?'oui':'';b.setAttribute('aria-pressed',sports.has(s));saisie=Date.now()};u.append(b)}
 c.append(el('label','',athlete?'Ses sports':'Mes sports'),u);const J=champ('Date de naissance',i.naissance,{type:'date'}),K=champ('Club',i.club,{max:60});
 partie(athlete?'Son objectif':'Mon objectif');const O=champ('Objectif',i.objectif,{long:1,ex:'Marathon en avril, finir un gran fondo…'}),C=champ('Date de la course préparée',i.course_le,{type:'date'}),H=champ('Temps disponible par semaine',i.heures,{max:60,ex:'6 h, surtout le week-end'});partie(athlete?'Son niveau':'Mon niveau');const F=champ('FTP vélo (W)',f.ftp,{num:1,max:3,ex:'Vide si inconnue'}),M=champ('Cœur maximum (bpm)',i.fc_max,{num:1,max:3,ex:'Vide si inconnu'}),P=choix(athlete?'Du sport avant Carnet ?':'As-tu déjà fait du sport ?',i.passe,[['','Pas répondu'],['jamais','Presque jamais'],['avant','Oui, mais j\'ai arrêté depuis un moment'],['regulier','Oui, régulièrement'],['competition','Oui, en compétition']]),E=champ('Expérience et niveau',i.experience,{long:1}),B=champ('Contraintes, blessures',i.contraintes,{long:1}),b=el('button','go','Enregistrer');c.append(b,m);
 c.onsubmit=async e=>{e.preventDefault();const w=F.value.trim()?Math.round(Number(F.value.replace(',','.'))):null;if(w!==null&&!(w>=50&&w<=700)){m.textContent='La FTP doit être entre 50 et 700 W. Laisse vide si tu ne la connais pas.';return}
  const fc=M.value.trim()?Math.round(Number(M.value.replace(',','.'))):null;if(fc!==null&&!(fc>=120&&fc<=230)){m.textContent='Le cœur maximum doit être entre 120 et 230 bpm. Laisse vide si tu ne le connais pas.';return}if(N&&!N[0].value.trim()){m.textContent='Écris au moins ton prénom.';return}
  b.disabled=true;const{error}=await sb.rpc('enregistrer_profil',{p_user:qui,p_ftp:w,p_infos:{objectif:O.value,heures:H.value,experience:E.value,contraintes:B.value,passe:P.value||null,course_le:C.value||null,sports:[...sports],naissance:J.value||null,club:K.value,fc_max:fc,...(N&&{prenom:N[0].value,nom:N[1].value})}});b.disabled=false;m.textContent=error?'Pas enregistré. Réessaie.':'Enregistré.';if(!error){if(!athlete)z.cle=JSON.stringify([null]);await refresh();const n=z.querySelector('form [role=status]');if(n)n.textContent='Enregistré.'}};
 const n=[c];
 const retenus=(titre,l,oublier,...x)=>l?.length&&n.push(carte(titre,...x,...l.map(t=>{const d=el('div','retenu'),b=el('button');b.type='button';b.setAttribute('aria-label','Oublier : '+t);b.append(icone('fermer'));b.onclick=async()=>{b.disabled=true;const{error}=await oublier(t);if(error)b.disabled=false;else refresh()};d.append(el('span','',t),b);return d})));
 if(athlete){retenus('Ce que l\'IA a retenu',D.suivi?.memoire,t=>sb.rpc('oublier_athlete',{p:qui,p_fait:t}),el('div','mut','Ce que tu lui as dit sur '+vu.prenom+'. Toi seul le vois.'));const x=el('div'),r=bouton('alt','Retirer de mes athlètes');confirmer(r,'Confirmer : retirer de mes athlètes',async()=>{const{error}=await sb.rpc('retirer_athlete',{p:qui});if(error){r.textContent='Échec, réessaie';return}fermerAthlete();show('ath');chargerAthletes()});
  const q=vu;n.push(carte('Son compte',el('div','mut','Mot de passe oublié ? Envoie un lien pour en choisir un nouveau.'),bouton('alt','Lien de nouveau mot de passe',()=>creerLien(x,q)),x,r));formInfos.garde={qui,k:cle,n}}
 z.append(...n)}

const ilya=t=>{const m=Math.round((Date.now()-new Date(t))/6e4);return m<1?'à l\'instant':m<60?`il y a ${m} min`:m<1440?`il y a ${Math.round(m/60)} h`:`il y a ${Math.round(m/1440)} j`};
function carteNolio(){const z=$('pro-nolio'),n=D.nolio,vieux=n?D.prevues.filter(p=>p.d>=auj()&&!ETIQ[p.origine]&&!p.masquee):[];if(D.fiche.coach_id){z.replaceChildren();return}if(!change(z,n&&[n.nb,n.erreur,!!n.dernier_succes],vieux.length))return;
 const m=el('div','mut');m.setAttribute('role','status');z.append(el('h2','','Séances de mon coach'));
 if(!n){const i=el('input'),b=el('button','go','Relier'),f=el('form','card'),l=el('label','','Lien du calendrier');i.type='url';i.autocomplete='off';i.required=true;i.placeholder='https://…';l.append(i);
  f.append(el('div','mut','Les séances prévues dans ton calendrier Garmin arrivent ici toutes seules, 30 jours à l\'avance. Sur le site connect.garmin.com (pas dans l\'appli) : Calendrier, les trois points en haut à droite, Publier le calendrier, Publier. Copie le lien et colle-le ici. Un lien de calendrier Nolio marche aussi.'),l,b,m);
  f.onsubmit=async e=>{e.preventDefault();b.disabled=true;m.textContent='Lecture du calendrier…';const r=await fonction('nolio-sync',{url:i.value.trim()});b.disabled=false;if(r.erreur){m.textContent=r.erreur;return}await refresh()};z.append(f);return}
 m.textContent=n.erreur||'';const x=bouton('alt','Retirer le lien');confirmer(x,'Confirmer : retirer le lien et ses séances',async()=>{const{error}=await sb.rpc('quitter_nolio');if(error){x.textContent='Échec, réessaie';return}refresh()});
 const c=carte(null,el('div','',n.nb?`${n.nb} séance${n.nb>1?'s':''} de ton coach à venir.`:'Relié. Aucune séance à venir dans ce calendrier pour le moment.'),m,bouton('alt','Relire maintenant',async e=>{const b=e.currentTarget;b.disabled=true;m.textContent='Lecture du calendrier…';const r=await fonction('nolio-sync',{});b.disabled=false;m.textContent=r.erreur||r.note||(n.nb===r.nb?'À jour.':'');refresh()}));
 if(vieux.length&&n.nb){const v=bouton('alt',`Enlever les ${vieux.length} séances qui ne viennent pas de ce calendrier`);confirmer(v,'Confirmer : les enlever',async()=>{v.disabled=true;await Promise.all(vieux.map(p=>sb.rpc('deprevoir',{p_id:p.id})));refresh()});c.append(v)}
 c.append(x);z.append(c)}

let invite=null;addEventListener('beforeinstallprompt',e=>{e.preventDefault();invite=e});
function modeEmploi(){const android=/android/i.test(navigator.userAgent),d=el('div','mut',android?'Dans Chrome : menu ⋮ en haut, puis « Ajouter à l\'écran d\'accueil ».':'Dans Safari : bouton Partager, puis « Sur l\'écran d\'accueil ». Ouvre ensuite l\'icône Carnet et reconnecte-toi une fois.');
 return android&&invite?[bouton('noir','Installer Carnet',()=>{invite.prompt();invite=null})]:[d]}
function carteCompte(){const z=$('pro-compte'),f=D.fiche;if(!change(z,D.coach,D.retours))return;
 if(f.coach_id&&D.coach){const b=bouton('alt','Ne plus avoir de coach'),choix=el('div','');
  // Un toucher par erreur coupait le lien : la question est posée clairement, et « Garder » vient en premier.
  b.onclick=()=>{const oui=bouton('alt',`Oui, quitter ${D.coach}`),non=bouton('noir',`Garder ${D.coach} comme coach`,()=>{choix.replaceChildren();b.hidden=false}),t=Date.now();oui.onclick=async()=>{if(Date.now()-t<900)return;oui.disabled=true;const{error}=await sb.rpc('quitter_coach');if(error){oui.disabled=false;oui.textContent='Échec, réessaie';return}refresh()};
   b.hidden=true;choix.replaceChildren(el('p','',`${D.coach} ne verra plus tes sorties et ne pourra plus faire ton plan. Pour revenir, il faudra un nouveau lien d'invitation.`),non,oui)};const tc=el('div','moncoach');tc.append(avatar(f.coach_id,D.coach.split(' ')[0],D.coach.split(' ')[1]),el('b','',D.coach));z.append(el('h2','','Mon coach'),carte(null,tc,el('div','',`${D.coach} fait ton plan, voit tes sorties, tes notes, tes disponibilités et ton profil, et peut les donner à lire à l'IA de Carnet (Groq) pour préparer tes séances. Du chat, Carnet ne lui montre que les résumés ci-dessous.`),b,choix));
  z.append(carte('Résumés envoyés à mon coach',...(D.retours.length?D.retours.map(r=>{const d=el('div','retenu'),x=el('button');x.type='button';x.setAttribute('aria-label','Retirer le résumé du '+longue(r.d));x.append(icone('fermer'));x.onclick=async()=>{x.disabled=true;const{error}=await sb.from('retours').delete().eq('id',r.id);if(error)x.disabled=false;else refresh()};d.append(ligneRetour(r),x);return d}):[el('div','mut','Rien pour le moment. Raconte tes séances au chat.')])))}}

// Premiers pas d'une nouvelle personne, jusqu'à ce que tout soit fait.
function demarrage(){const z=$('accueil'),f=D.fiche,vuI=localStorage.getItem('carnet.installe')||surTelephone();
 // Le plan vient encore du fichier de départ : proposer de relier le calendrier du coach, une seule fois.
 if(!f.coach_id){const montrer=f.contenu?.plan&&!D.nolio&&!localStorage.getItem('carnet.sansnolio');if(!change(z,'nolio',!!montrer)||!montrer)return;
  z.append(carte('Les séances de ton coach',el('div','mut','Relie ton calendrier Garmin une fois : les séances prévues par ton coach arriveront ensuite toutes seules.'),bouton('noir','Relier mon calendrier',()=>{show('reg');sousPage('synchro');$('pro-nolio').scrollIntoView()}),bouton('alt','Pas maintenant',()=>{localStorage.setItem('carnet.sansnolio','1');demarrage()})));return}
 const sansDispo=!D.dispos.some(x=>x.d>=auj()),tard=localStorage.getItem('carnet.plustard'),sansPhoto=!tard&&photosLues&&!photos[user.id],sansTemps=!tard&&!f.infos?.records&&!seuilC()&&(f.infos?.sports||['Course']).includes('Course');if(!change(z,f.prenom,!!vuI,connu(),D.sorties.length>0,sansDispo,sansPhoto,sansTemps))return;const l=[];
 if(!vuI)l.push(el('h2','','Mets Carnet sur ton téléphone'),...modeEmploi(),bouton('alt','C\'est fait',()=>{localStorage.setItem('carnet.installe','1');demarrage()}));
 if(sansDispo)l.push(el('h2','','Quand peux-tu t\'entraîner ?'),el('div','mut',(D.coach||'Ton coach')+' prépare tes séances d\'après tes disponibilités.'),bouton('noir','Donner mes disponibilités',()=>show(dernierCal='dispo'),'cal'));
 if(!connu())l.push(bouton(sansDispo?'alt':'noir','Faire connaissance avec le chat',()=>{show('chat');envoyer('Apprends à me connaître')},'chat'));
 if(!D.sorties.length)l.push(bouton('alt','Ajouter ma première sortie',()=>show(dernierCal='add')));const debut=l.length;
 if(sansPhoto||sansTemps)l.push(el('h2','','Complète ton profil'),...(sansPhoto?[bouton('alt','Ajouter ma photo',changerPhoto,'photo')]:[]),...(sansTemps?[bouton('alt','Donner mes temps sur 5 et 10 km',()=>pageAna('records',null,()=>show(dernierCal='sem')),'chrono')]:[]),...(debut?[]:[bouton('lien','Plus tard',()=>{localStorage.setItem('carnet.plustard','1');demarrage()})]));
 if(l.length)z.append(carte(null,el('div','bonjour',(debut?'Bienvenue, ':'Salut ')+f.prenom),...l))}

// ---- Disponibilités : la personne les donne, son coach les voit ----
const DUREES=[[0,'Pas dispo'],[30,'30 min'],[45,'45 min'],[60,'1 h'],[90,'1 h 30'],[120,'2 h'],[180,'3 h'],[240,'4 h'],[600,'Sans limite']],SEM_DISPO=5;
const choisis=new Set();let dispoMsg='';
function dessinerDispos(){const z=$('s-dispo'),f=D.fiche,l0=lundi(auj()),jours=Array.from({length:SEM_DISPO*7},(_,n)=>plusJ(l0,n)),lecture=!!vu;if(!f||!(vu||f.coach_id)){z.replaceChildren();if(page_==='dispo')show(dernierCal='sem');return}
 const ou=document.activeElement?.dataset?.jour,g=el('div','mois'),c=el('div','card'),nom=d=>midi(d).toLocaleDateString('fr-BE',{weekday:'long'});
 for(let n=0;n<7;n++){const J=jours.filter((d,i)=>i%7===n&&d>=auj()),t=nom(jours[n]).slice(0,3),b=el(lecture?'div':'button','tj',t);if(!lecture){b.type='button';b.dataset.jour='c'+n;b.setAttribute('aria-label','Tous les '+nom(jours[n])+'s');b.onclick=()=>{const tous=J.every(d=>choisis.has(d));J.forEach(d=>tous?choisis.delete(d):choisis.add(d));dessinerDispos()}}g.append(b)}
 jours.forEach((d,i)=>{const m=dispo(d),passe=d<auj(),b=el('button','case'+(m===undefined?'':m?' oui':' non'));b.type='button';b.disabled=passe;b.dataset.jour=d;const mo=i===0||d.endsWith('-01');b.append(el('b',mo?'mo':'',mo?midi(d).toLocaleDateString('fr-BE',{day:'numeric',month:'short'}).replace('.',''):midi(d).getDate()),el('span','',passe||m===undefined?'':m?m>=600?'libre':hm(m):'non'));if(d===auj())b.classList.add('auj');
  b.setAttribute('aria-label',longue(d)+' : '+(m===undefined?'rien indiqué':m?m>=600?'disponible sans limite':'disponible '+hm(m):'pas disponible'));if(!lecture)b.setAttribute('aria-pressed',choisis.has(d));b.onclick=()=>{if(lecture){editer(null,d);return}choisis.has(d)?choisis.delete(d):choisis.add(d);dessinerDispos()};g.append(b)});
 if(lecture){c.append(g);z.replaceChildren(el('h1','','Ses disponibilités'),el('p','mut',D.dispos.some(x=>x.d>=auj())?'Touche un jour pour y prévoir une séance.':`${vu.prenom} n'a encore rien indiqué. Demande-lui d'ouvrir Calendrier, puis « Disponibilités ».`),c);return}
 const n=choisis.size,p=el('div','durees'),bas=el('div','choix'),etat=el('div','mut',n?`${n} jour${n>1?'s':''} choisi${n>1?'s':''} : combien de temps ?`:dispoMsg);bas.hidden=!n&&!dispoMsg;p.hidden=!n;etat.setAttribute('role','status');
 const garde=async(m)=>{const l=[...choisis];p.querySelectorAll('button').forEach(b=>b.disabled=true);etat.textContent='Enregistrement…';const{error}=m===null?await sb.from('dispos').delete().in('d',l):await sb.from('dispos').upsert(l.map(d=>({d,minutes:m})),{onConflict:'user_id,d'});
  if(error){p.querySelectorAll('button').forEach(b=>b.disabled=false);etat.textContent='Pas enregistré. Vérifie ta connexion et réessaie.';return}D.dispos=[...D.dispos.filter(x=>!choisis.has(x.d)),...(m===null?[]:l.map(d=>({d,minutes:m})))].sort((a,b)=>a.d<b.d?-1:1);choisis.clear();dispoMsg='Enregistré ✓ Ton coach le voit.';garder();draw();clearTimeout(garde.t);garde.t=setTimeout(()=>{dispoMsg='';dessinerDispos()},4000)};
 [...DUREES,[null,'Effacer']].forEach(([m,t])=>{const b=el('button','',t);b.type='button';b.onclick=()=>garde(m);p.append(b)});bas.append(etat,p);c.append(g);
 z.replaceChildren(el('h1','','Mes disponibilités'),el('p','mut','Touche les jours, puis choisis la durée. Touche « lun » pour prendre tous les lundis.'),c,bas);if(ou)z.querySelector(`[data-jour="${ou}"]`)?.focus({preventScroll:true})}

// ---- Retours résumés par l'IA ----
const neufs=new Set(),maj1=t=>t[0].toUpperCase()+t.slice(1);
function ligneRetour(r){const d=el('span','retour'),t=el('div','l1');t.append(el('b','',midi(r.d).toLocaleDateString('fr-BE',{weekday:'short',day:'numeric',month:'short'})),el('i',['trop dur','douleur','pas faite'].includes(r.ressenti)?'fort':'',r.ressenti==='autre'?'À savoir':maj1(r.ressenti)));d.append(t,el('div','',r.texte));return d}
function dessinerRetours(){const z=$('retours');if(!vu){z.replaceChildren();z.cle=null;return}D.retours.forEach(r=>r.lu_le||neufs.add(r.id));if(D.retours.some(r=>!r.lu_le)){D.retours.forEach(r=>r.lu_le??=new Date().toISOString());sb.rpc('retours_lus',{p:vu.id}).then(()=>{})}
 const recents=D.retours.filter(r=>neufs.has(r.id)||r.d>=plusJ(auj(),-14)),tout_=dessinerRetours.tout===vu.id,l=tout_?recents:recents.filter((r,i)=>neufs.has(r.id)||i<3);z.replaceChildren();const ca=conseilAllure();if(ca)z.append(ca);if(!l.length)return;
 const c=carte('Ses retours',...l.map(r=>{const x=ligneRetour(r);if(neufs.has(r.id))x.querySelector('.l1').append(el('i','neuf','Nouveau'));return x}));if(l.length<recents.length)c.append(bouton('alt',`Voir les ${recents.length} retours`,()=>{dessinerRetours.tout=vu.id;dessinerRetours()}));z.append(c)}

// ---- Ajouter une sortie avec un fichier ----
$('fit-b').onclick=()=>$('fit').click();
$('fit').onchange=async()=>{const l=[...$('fit').files],dire_=t=>{$('fit-m').textContent=t;$('sous-m').textContent=t};$('fit').value='';if(!l.length)return;$('fit-b').disabled=true;let ok=0,err='';
 for(const f of l){dire_(l.length>1?`Lecture ${l.indexOf(f)+1} sur ${l.length}…`:'Lecture du fichier…');const r=f.size>20e6?{erreur:'Fichier trop lourd (20 Mo au plus).'}:await fonction('garmin-sync',f,'application/octet-stream');if(r.erreur)err=(l.length>1?f.name+' : ':'')+r.erreur;else{ok++;f.idSortie=r.id}}
 $('fit-b').disabled=false;dire_(err);if(!ok)return;await refresh();if(err)return;const r=l.length===1&&D.sorties.find(r=>r.id===l[0].idSortie);show(dernierCal='sem');if(r){ouvertes.set(lundi(r.d),true);draw();ouvrir(r)}};

// ---- Prévoir ou modifier une séance ----
// Une ligne = répétitions × (effort + récupération). Aller-retour exact avec les blocs enregistrés.
let edite=null,lignes=[];
const versBlocs=l=>l.flatMap(x=>Array.from({length:x.n},()=>[{min:x.min,z:x.z,...(x.p&&{p:x.p})},...(x.rec?[{min:x.rec,z:x.zr||1,...(x.pr&&{p:x.pr})}]:[])]).flat());
function versLignes(b){const l=[],eg=(i,j)=>b[i]&&b[j]&&b[i].min===b[j].min&&b[i].z===b[j].z&&b[i].p===b[j].p;for(let i=0;i<b.length;){let n=1;if(b[i+1]&&b[i+1].z<b[i].z)while(eg(i,i+2*n)&&eg(i+1,i+1+2*n))n++;if(n>1){l.push({n,min:b[i].min,z:b[i].z,p:b[i].p,rec:b[i+1].min,zr:b[i+1].z,pr:b[i+1].p});i+=2*n}else{l.push({n:1,min:b[i].min,z:b[i].z,p:b[i].p,rec:0});i++}}return l}
function editer(p,d){edite=p||null;$('pv-h').textContent=p?'Modifier la séance':vu?'Pour '+vu.prenom:'Prévoir une séance';$('pf').reset();$('pv-d').value=p?.d||d||auj();if(p){$('pv-sp').value=p.sport;$('pv-t').value=p.titre;$('pv-c').value=p.detail||''}lignes=p?.blocs?versLignes(p.blocs):[];$('pv-m').textContent='';dessinerLignes();dispoDuJour();show('prev')}
// Rappel de la disponibilité de l'athlète pour la date choisie.
function dispoDuJour(){const z=$('pv-dispo'),m=vu?dispo($('pv-d').value):undefined;z.classList.toggle('alerte',m===0);z.textContent=!vu?'':m===undefined?`${vu.prenom} n'a rien indiqué pour ce jour.`:m?`${vu.prenom} : ${m>=600?'disponible sans limite':'disponible '+hm(m)} ce jour-là.`:`${vu.prenom} n'est pas disponible ce jour-là.`}
$('pv-d').onchange=dispoDuJour;
function dessinerLignes(){$('pv-fiche').hidden=$('pv-sp').value!=='Musculation';$('pv-bl').hidden=['Repos','Musculation'].includes($('pv-sp').value);$('pv-l').replaceChildren(...lignes.map((x,i)=>{const d=el('div','bloc'),num=(cle,t,mn)=>{const n=el('input');n.inputMode='decimal';n.value=x[cle]?String(x[cle]).replace('.',','):'';n.placeholder=mn?'1':'0';n.setAttribute('aria-label',t);n.oninput=()=>{const v=Number(n.value.replace(',','.'));x[cle]=cle==='n'?Math.max(1,Math.min(60,Math.round(v)||1)):v>0?v:0;apercu()};const l=el('label','',t);l.append(n);return l};
  const z=el('select');NOMS_Z.forEach((_,k)=>{const o=el('option','','Z'+(k+1));o.value=k+1;z.append(o)});z.value=x.z;z.onchange=()=>{x.z=+z.value;delete x.p;apercu()};const lz=el('label','','Zone');lz.append(z);const s=el('button');s.type='button';s.setAttribute('aria-label','Retirer ce bloc');s.append(icone('fermer'));s.onclick=()=>{lignes.splice(i,1);dessinerLignes()};
  d.append(num('n','Fois',1),num('min','Minutes'),lz,num('rec','Récup'),s);return d}));apercu()}
function apercu(){const b=versBlocs(lignes.filter(x=>x.min>0)),z=$('pv-vue');z.replaceChildren();if(b.length)z.append(barres(blocsPrevus(b),340,60,'Aperçu du déroulé'),el('div','mut',dur(b.reduce((s,x)=>s+x.min*60,0))+' au total'))}
$('pv-plus').onclick=()=>{lignes.push({n:1,min:lignes.length?0:15,z:2,rec:0});dessinerLignes()};$('pv-sp').onchange=dessinerLignes;$('prevoir').onclick=()=>editer();$('prep').onclick=()=>{if(!pour)chatVide(vu);show('chat')};$('pv-retour').onclick=()=>show(avant);
$('pf').onsubmit=async e=>{e.preventDefault();const b=e.submitter,sp=$('pv-sp').value,bl=sp==='Repos'||sp==='Musculation'?[]:versBlocs(lignes.filter(x=>x.min>0)),d=$('pv-d').value;if(bl.length>80||bl.some(x=>x.min>600)){$('pv-m').textContent='Déroulé trop long : 80 blocs et 600 minutes par bloc au plus.';return}
 if(b)b.disabled=true;const{error}=await sb.rpc('prevoir',{p_user:vu?.id||user.id,p_id:edite?.id??null,p_d:d,p_sport:sp,p_titre:$('pv-t').value.trim(),p_detail:$('pv-c').value.trim(),p_blocs:bl.length?bl:null});if(b)b.disabled=false;if(error){$('pv-m').textContent='La séance n\'a pas été enregistrée. Réessaie.';return}
 ouvertes.set(lundi(d),true);pousserMontre();await refresh();show('sem')};
