'use strict';
// Renforcement : les dessins, la bibliothèque du coach, et la séance pas à pas.
const {E:EXOS,F:FICHES}=RENFO;

// ---- Les dessins ----
// Coude ou genou : le point à distance des deux bouts, du côté demandé.
function pli([ax,ay],[bx,by],l,s){const dx=bx-ax,dy=by-ay,d=Math.hypot(dx,dy)||1,m=Math.min(d,2*l-.01)/2,h=Math.sqrt(l*l-m*m)*s;return[ax+dx/d*m-dy/d*h,ay+dy/d*m+dx/d*h]}
const trait=(l,a)=>S('polyline',{points:l.map(p=>p.map(x=>x.toFixed(1)).join()).join(' '),...a});
function bonhomme(q){const g=S('g',{fill:'none','stroke-linecap':'round','stroke-linejoin':'round'}),corps={stroke:'currentColor','stroke-width':5},loin={stroke:'var(--corps2)','stroke-width':5};
 const pose=(x,y,w,h)=>g.append(S('rect',{x,y,width:w,height:h,rx:2,fill:'var(--decor)'}));
 if(q.r)pose(...q.r);if(q.l)g.append(S('line',{x1:q.l[0],y1:q.l[1],x2:q.l[2],y2:q.l[3],stroke:'var(--decor)','stroke-width':4}));
 g.append(S('line',{x1:2,y1:75,x2:98,y2:75,stroke:'var(--decor)','stroke-width':1.6}));
 if(q.pieds)return piedsSeuls(g,q.pieds);
 const jambe=([x,y,s,a],st)=>{const r=a*Math.PI/180;g.append(trait([q.b,pli(q.b,[x,y],17,s),[x,y],[x+6.5*Math.cos(r),y+6.5*Math.sin(r)+(a===0||a===180?1:0)]],st))},bras=([x,y,s],st)=>g.append(trait([q.e,pli(q.e,[x,y],11,s),[x,y]],{...st,'stroke-width':4}));
 if(q.P)jambe(q.P,loin);if(q.M)bras(q.M,loin);
 g.append(trait([q.e,q.b],{...corps,'stroke-width':7}));jambe(q.p,corps);
 const d=Math.hypot(q.e[0]-q.b[0],q.e[1]-q.b[1]),t=q.t||[q.e[0]+(q.e[0]-q.b[0])/d*10.5,q.e[1]+(q.e[1]-q.b[1])/d*10.5];g.append(S('circle',{cx:t[0],cy:t[1],r:5.6,fill:'currentColor'}));
 if(q.y)g.append(S('line',{x1:t[0]-5.6,y1:t[1]-1,x2:t[0]+5.6,y2:t[1]-1,stroke:'var(--vio)','stroke-width':3.4}));
 if(q.e2)g.append(S('line',{x1:q.e2[0],y1:q.e2[1],x2:q.e2[2],y2:q.e2[3],stroke:'var(--vio)','stroke-width':2.4}));
 if(q.a){const[x,y,X,Y]=q.a,k=Math.atan2(Y-y,X-x),p=a=>`${X-4*Math.cos(k+a)} ${Y-4*Math.sin(k+a)}`;g.append(S('path',{d:`M${x} ${y}L${X} ${Y}M${p(.7)}L${X} ${Y}L${p(-.7)}`,stroke:'var(--vio)','stroke-width':2.2}))}
 bras(q.m,corps);if(q.c?.[2])g.append(S('circle',{cx:q.c[0],cy:q.c[1],r:q.c[2],fill:q.c[2]>6?'none':'var(--vio)',stroke:'var(--vio)','stroke-width':q.c[2]>6?3.4:0}));return g}
// Gros plan : le pied de profil (voûte, orteils) ou les deux pieds vus de dessus avec l'élastique.
function piedsSeuls(g,[k,quoi]){const plein={fill:'currentColor',stroke:'none'};
 if(quoi==='dessus'){for(const s of[-1,1]){const p=S('g',{transform:`translate(${50+s*13} 66) rotate(${s*k})`});p.append(S('path',{d:'M-7 0C-8-14-9-26-7-38-5-47 5-47 7-38 9-26 8-14 7 0 5 7-5 7-7 0z',...plein}));g.append(p)}
  const r=k*Math.PI/180,x=13+34*Math.sin(r),y=66-34*Math.cos(r);g.append(S('rect',{x:50-x-8.5,y:y-4,width:2*x+17,height:8,rx:4,stroke:'var(--vio)','stroke-width':2.4}));return g}
 const v=quoi==='voute'?(k?60:69):67,o=quoi==='orteils'&&k?[88,56]:[91,72];
 g.append(S('path',{d:`M24 4C25 26 25 40 20 52 15 62 14 73 24 73.500H32C40 73.500 42 ${v} 52 ${v} 62 ${v} 62 73.500 70 73.500L74 63C60 58 48 48 46 34L45 4z`,...plein}),trait([[72,68.5],[80,quoi==='orteils'&&k?65:69.5],o],{stroke:quoi==='orteils'?'var(--vio)':'currentColor','stroke-width':8}));
 if(quoi==='voute'&&k)g.append(S('path',{d:'M52 71.500V65M48.500 68.500 52 64.500 55.500 68.500',stroke:'var(--vio)','stroke-width':2.2}));return g}
// Le cadre commence juste au-dessus de la figure : un exercice au sol prend moins de place.
const hautDe=q=>q.pieds?0:Math.min((q.t||[0,q.e[1]-(q.b[1]-q.e[1])*.48])[1]-6,q.m[1]-3,(q.M||q.m)[1]-3,(q.P||q.p)[1]-4,q.c?q.c[1]-q.c[2]-2:99,q.a?q.a[3]-3:99);
function dessin(id){const x=EXOS[id],n=x.p.length,y=Math.min(26,...x.p.map(hautDe))-2,h=77-y,s=S('svg',{viewBox:`${n>1?0:-56} ${y} 212 ${h}`,style:'max-height:'+Math.round(h*1.9)+'px',class:'geste',role:'img','aria-label':x.n+(n>1?', position de départ puis d\'arrivée':'')});
 x.p.forEach((q,i)=>{const g=bonhomme(q);if(i)g.setAttribute('transform','translate(112 0)');s.append(g)});
 if(n>1)s.append(S('path',{transform:`translate(0 ${(y+75)/2-30})`,d:'M101 30h9M106.500 26l4 4-4 4',fill:'none',stroke:'var(--mut)','stroke-width':1.8,'stroke-linecap':'round','stroke-linejoin':'round'}));return s}

// ---- Lire une séance ----
// Le texte de la séance reste la référence : chaque ligne « - Exercice : dose » reconnue reçoit son dessin.
const sansAccent=t=>String(t).normalize('NFD').replace(/[\u0300-\u036f]/g,'').toLowerCase().replace(/[^a-z0-9]+/g,' ').trim();
const PAR_NOM=new Map(Object.entries(EXOS).map(([k,x])=>[sansAccent(x.n),k]));
const secondes=t=>{const m=/(\d+) min(?: (\d+))?/.exec(t||''),s=/(\d+) s/.exec(t||'');return m?+m[1]*60+(+m[2]||0):s?+s[1]:0};
function lireExos(t){const avant=[],apres=[],l=[];for(const x of String(t||'').split('\n')){const m=/^\s*[-•]\s*([^:]+?)\s*:\s*(.+)$/.exec(x),id=m&&PAR_NOM.get(sansAccent(m[1].replace(/\s*\([^)]*\)$/,'')));
  if(id){const[dose,r]=m[2].split(/,\s*repos\s+/i),s=/^(\d+)\s*[×x]\s*/.exec(dose);l.push({id,dose,series:s?Math.min(8,+s[1]):1,repos:secondes(r),texteRepos:r||''})}else if(x.trim())(l.length?apres:avant).push(x)}
 return l.length?{avant:avant.join('\n'),l,apres:apres.join('\n')}:null}
// La fiche dont vient une séance, si ses exercices n'ont pas été changés.
function ficheDe(p){for(const f in FICHES)for(const n of[1,2,3])if(p.titre===RENFO.titre(f,n))return RENFO.detail(f,n).split('\n').filter(x=>x[0]==='-').join()===String(p.detail||'').split('\n').filter(x=>x[0]==='-').join()?[f,n]:null;return null}

// ---- Un exercice ----
function carteExo(x,i,pied){const e=EXOS[x.id],c=el('div','card exo'),h=el('div','exoh'),t=el('div');t.append(el('h3','',e.z),el('div','nomexo',e.n));if(x.dose)t.append(el('div','dose',x.dose+(x.texteRepos?' · repos '+x.texteRepos:'')));if(i!=null)h.append(el('i','',i+1));h.append(t);
 const p=el('p','',e.c),g=el('p','garde');g.append(el('b','','À surveiller. '),e.e);const d=el('details'),k=el('dl');d.append(el('summary','','Plus facile, plus dur'));for(const[a,b]of[['Plus facile',e.f],['Plus dur',e.d],...(e.mat?[['Matériel',e.mat]]:[])])k.append(el('dt','',a),el('dd','',b));d.append(k);
 const sert=el('p','sert');sert.append(el('b','','Sert à quoi ? '),e.q);c.append(h,sert,dessin(x.id),p,g);if(pied)c.append(pied);c.append(d);return c}

// ---- La séance pas à pas : cocher ses séries, avec le repos qui défile ----
let chronoRepos=null;
function finRepos(){clearInterval(chronoRepos?.t);chronoRepos?.z.remove();chronoRepos=null}
function lancerRepos(s,attache){finRepos();if(!s)return;const z=el('div','repos'),t=el('b'),fin=Date.now()+s*1000,b=el('button','','Passer');b.type='button';b.onclick=finRepos;z.setAttribute('role','status');const m=el('span','','Repos');z.append(m,t,b);document.body.append(z);
 const maj=()=>{const r=Math.ceil((fin-Date.now())/1000);if(!attache.isConnected||page_!=='det'||r<-6)return finRepos();if(r<=0){if(m.textContent==='Repos'){m.textContent='C\'est reparti';t.textContent='';b.textContent='OK';navigator.vibrate?.(200)}return}t.textContent=Math.floor(r/60)+':'+String(r%60).padStart(2,'0')};
 chronoRepos={z,t:setInterval(maj,250)};maj()}
const CLE_SERIES='carnet.series';
function carteExos(p){const x=lireExos(p.detail);if(!x)return null;const n=[],actif=!vu&&!p.masquee&&p.d===auj(),total=x.l.reduce((a,y)=>a+y.series,0);let fait={};if(actif)try{const v=JSON.parse(localStorage.getItem(CLE_SERIES)||'{}');if(v.id===p.id&&v.d===auj())fait=v.fait}catch{}
 const m=el('div','mut'),jauge=el('i'),compte=()=>{const k=x.l.reduce((a,y,i)=>a+Math.min(fait[i]||0,y.series),0);m.textContent=k===total?'Toutes les séries sont faites. Beau travail.':k?`${k} ${k>1?'séries':'série'} sur ${total}`:'Touche un rond après chaque série : le repos se lance.';jauge.style.width=k/total*100+'%'};
 const c=el('div','card');if(x.avant)c.append(el('div','texte',x.avant));if(actif){const j=el('div','jauge');j.append(jauge);m.setAttribute('role','status');c.append(j,m);compte()}n.push(c);const grille=el('div','exos');
 x.l.forEach((y,i)=>{let pied=null;if(actif){pied=el('div','ronds');pied.setAttribute('role','group');pied.setAttribute('aria-label','Séries de '+EXOS[y.id].n);const maj=()=>pied.replaceChildren(...Array.from({length:y.series},(_,k)=>{const b=el('button',k<(fait[i]||0)?'oui':'',k+1);b.type='button';b.setAttribute('aria-label','Série '+(k+1));b.setAttribute('aria-pressed',k<(fait[i]||0));
   b.onclick=()=>{const f=fait[i]||0;fait[i]=k<f?k:k+1;try{localStorage.setItem(CLE_SERIES,JSON.stringify({id:p.id,d:auj(),fait}))}catch{}maj();compte();pied.children[k]?.focus();const encore=x.l.some((z,j)=>(fait[j]||0)<z.series);fait[i]>f&&encore?lancerRepos(y.repos,pied):finRepos()};return b}));maj()}
  grille.append(carteExo(y,i,pied))});n.push(grille);
 if(x.apres){const d=el('div','card');d.append(el('div','texte',x.apres));n.push(d)}
 const f=ficheDe(p);if(f)n.push(boutonPdf(f[0],f[1],vu?'Envoyer la fiche en PDF à '+vu.prenom:'La fiche en PDF'));return n}

// ---- La fiche en PDF ----
// Le fichier est chargé d'avance : l'iPhone n'ouvre le partage que juste après le toucher.
function boutonPdf(f,n,texte){const nom=RENFO.code(f,n)+'.pdf',m=el('div','mut'),b=bouton('alt pdf',texte,async()=>{b.disabled=true;m.textContent='';if(!pret)await charger();m.textContent=pret?await donner(pret):'Fiche introuvable. Vérifie ta connexion et réessaie.';b.disabled=false},'partage');let pret=null;m.setAttribute('role','status');
 const charger=()=>fetch('fiches/'+nom).then(async r=>{if(r.ok)pret=new File([await r.blob()],nom,{type:'application/pdf'})}).catch(()=>{});charger();const d=el('div');d.append(b,m);return d}

// ---- La bibliothèque ----
let vueRenfo='fiches',fiche=null,choixFiche=null,avantFiche='ath',envoiFiche=null;
function ouvrirRenfo(choix){choixFiche=choix||null;fiche=null;avantFiche=page_;envoiFiche={qui:new Set(vu?[vu.id]:[]),jours:new Set([0,3]),debut:plusJ(auj(),1),semaines:4};dessinerRenfo();show('renfo');chargerQui()}
let gens=[];async function chargerQui(){if($('nav-ath').hidden){gens=[];return}const{data}=await sb.rpc('mes_athletes');if(!data)return;gens=data;if(fiche&&page_==='renfo'&&!choixFiche)dessinerRenfo()}
$('rf-retour').onclick=()=>{if(fiche){const y=fiche.y;fiche=null;dessinerRenfo();scrollTo(0,y)}else show(avantFiche)};
function dessinerRenfo(){const z=$('renfo');z.replaceChildren();$('rf-t').textContent=fiche?FICHES[fiche.f].t:'Renforcement';if(fiche)return dessinerFiche(z);
 if(!choixFiche)z.append(segments([['fiches','Fiches'],['exos','Exercices']],vueRenfo,v=>{vueRenfo=v;dessinerRenfo()}));
 if(!choixFiche&&vueRenfo==='exos'){const puces=el('div','puces'),l=el('div');RENFO.GROUPES.forEach(([t,ids])=>{const h=el('h2','',t),b=el('button','',t),g=el('div','exos');b.type='button';b.onclick=()=>scrollTo({top:h.getBoundingClientRect().top+scrollY-12});puces.append(b);g.append(...ids.map(id=>carteExo({id})));l.append(h,g)});z.append(puces,l);return}
 z.append(el('p','mut','Chaque fiche a trois niveaux. En haut de chaque exercice : le muscle qui travaille, et à quoi il sert.'));const g=el('div','fiches');
 for(const k in FICHES){const f=FICHES[k],b=el('button','card fiche'),t=el('div');b.type='button';t.append(el('b','',f.t),el('div','mut',f.but.charAt(0).toUpperCase()+f.but.slice(1)+'.'),el('div','mut',`${RENFO.duree(k,1)} à ${RENFO.duree(k,3)} min, ${f.fois} fois par semaine`));b.append(dessin(f.n[1][0][0]),t);b.onclick=()=>{fiche={f:k,n:2,y:scrollY};dessinerRenfo();scrollTo(0,0)};g.append(b)}z.append(g)}
function dessinerFiche(z){const{f,n}=fiche,x=FICHES[f],c=el('div','card'),mat=RENFO.materiel(f,n),texte=RENFO.detail(f,n),l=lireExos(texte);
 z.append(segments([1,2,3].map(i=>[i,'Niveau '+i]),n,v=>{fiche.n=v;const y=scrollY;dessinerRenfo();scrollTo(0,y)}));
 c.append(el('p','','But : '+x.but+'.'),chiffres([['Durée',RENFO.duree(f,n)+' min'],['Par semaine',x.fois+' fois'],['Pendant',x.sem+' semaines']]),el('p','mut',(mat.length?'Matériel : '+mat.join(', ')+'. ':'Sans matériel. ')+'Quand toutes les séries passent proprement deux séances de suite, change de niveau.'));if(x.note)c.append(el('p','mut',x.note));z.append(c);
 if(choixFiche)z.append(bouton('noir','Mettre dans la séance',()=>{choixFiche(RENFO.titre(f,n),texte);show(avantFiche)},'plus'));else z.append(carteEnvoi(f,n));z.append(boutonPdf(f,n,'Envoyer la fiche en PDF'));
 const g=el('div','exos');l.l.forEach((y,i)=>g.append(carteExo(y,i)));z.append(g,el('p','mut',RENFO.PRUDENCE));const s=RENFO.SOURCES[x.s],a=el('a','',s[0]);a.href=s[1];a.target='_blank';a.rel='noopener';const p=el('p','mut','Pour en savoir plus : ');p.append(a);z.append(p)}

// Mettre une fiche dans un ou plusieurs calendriers, sur plusieurs semaines.
function datesFiche(){const e=envoiFiche,l=[];for(let i=0;i<e.semaines*7;i++){const d=plusJ(e.debut,i);if(e.jours.has((midi(d).getDay()+6)%7))l.push(d)}return l}
function carteEnvoi(f,n){const e=envoiFiche,c=carte('Mettre dans un calendrier'),m=el('div','mut'),puces=(l,a,change)=>{const u=el('div','avis');for(const[v,t,aria]of l){const b=el('button',a.has(v)?'oui':'',t);b.type='button';b.setAttribute('aria-pressed',a.has(v));if(aria)b.setAttribute('aria-label',aria);b.onclick=()=>{change(v);b.className=a.has(v)?'oui':'';b.setAttribute('aria-pressed',a.has(v));if(change.seul)u.querySelectorAll('button').forEach((y,i)=>{y.className=a.has(l[i][0])?'oui':'';y.setAttribute('aria-pressed',a.has(l[i][0]))});maj()};u.append(b)}return u},bascule=s=>v=>s.has(v)?s.delete(v):s.add(v);
 m.setAttribute('role','status');const moi=[user.id,'Moi'],qui=[...gens.map(g=>[g.user_id,g.prenom]),...(suivi()?[]:[moi])];if(qui.length===1)e.qui.add(qui[0][0]);else c.append(el('div','mut','Pour qui ?'),puces(qui,e.qui,bascule(e.qui)));
 const sem=new Set([e.semaines]),unSeul=v=>{sem.clear();sem.add(v);e.semaines=v};unSeul.seul=true;const JR=['Lu','Ma','Me','Je','Ve','Sa','Di'],JL=['lundi','mardi','mercredi','jeudi','vendredi','samedi','dimanche'];
 c.append(el('div','mut esp','Quels jours ?'),puces(JR.map((t,i)=>[i,t,JL[i]]),e.jours,bascule(e.jours)),el('div','mut esp','Pendant combien de semaines ?'),puces([1,2,4,8].map(v=>[v,String(v)]),sem,unSeul));
 const lb=el('label','','À partir du'),i=el('input');i.type='date';i.min=auj();i.value=e.debut;i.onchange=()=>{if(i.value>=auj())e.debut=i.value;else i.value=e.debut;maj()};lb.append(i);c.append(lb);
 const b=bouton('noir','',async()=>{const l=datesFiche(),t=RENFO.titre(f,n),d=RENFO.detail(f,n);b.disabled=true;let mis=0,deja=0;const rates=[];
  for(const id of e.qui){const nom=id===user.id?'toi':gens.find(g=>g.user_id===id)?.prenom||'',{data,error}=id===user.id?await sb.from('prevues').select('d,titre,masquee').eq('user_id',id).gte('d',l[0]):await sb.rpc('athlete_prevues',{p:id}).select('d,titre,masquee').gte('d',l[0]);if(error){rates.push(nom);continue}
   const la=new Set(data.filter(p=>p.titre===t&&!p.masquee).map(p=>p.d));for(const j of l){if(la.has(j)){deja++;continue}m.textContent=`J'ajoute : ${mis+1}`;const{error}=await sb.rpc('prevoir',{p_user:id,p_id:null,p_d:j,p_sport:'Musculation',p_titre:t,p_detail:d,p_blocs:null});if(error){rates.push(nom);break}mis++}
   if(id!==user.id)pousserMontre(id);else if(D.montre&&!vu)pousserMontre()}
  await refresh();maj();m.textContent=(mis?`${mis} ${mis>1?'séances ajoutées':'séance ajoutée'}. `:'')+(deja?`${deja} déjà au calendrier. `:'')+(rates.length?`Pas réussi pour ${rates.join(', ')} : réessaie, rien ne sera en double.`:'')},'cal');
 const maj=()=>{const l=datesFiche(),k=e.qui.size;m.textContent='';b.lastChild.textContent=!k?'Choisis une personne':!l.length?'Choisis un jour':`Ajouter ${l.length*k} ${l.length*k>1?'séances':'séance'}`;b.disabled=!k||!l.length||l.length*k>120};
 c.append(b,m,el('p','mut','Évite la veille d\'une séance rapide ou d\'une course.'));maj();return c}
$('ouvrir-renfo').onclick=()=>ouvrirRenfo();
$('pv-fiche').onclick=()=>ouvrirRenfo((t,d)=>{$('pv-t').value=t;$('pv-c').value=d});
