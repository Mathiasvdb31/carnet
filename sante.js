'use strict';
// Santé : poids, cœur au repos, VFC et sommeil. Lus dans la montre, gardés dans la base privée, jamais dans l'appareil ni envoyés à l'IA.
const kgs=()=>miles?2.20462:1,MESURES={
 repos:{c:'fc_repos',t:'Cœur au repos',u:' bpm',v:x=>Math.round(x),expl:'Mesuré par la montre, au calme ou la nuit. Il baisse souvent quand l\'endurance progresse. Quelques battements de plus que d\'habitude : fatigue, chaleur, stress ou début de maladie.'},
 vfc:{c:'vfc',t:'VFC la nuit',u:' ms',v:x=>Math.round(x),expl:'La variabilité de la fréquence cardiaque : les petits écarts de temps entre deux battements. Elle est propre à chacun : compare-la à ta moyenne, jamais à celle d\'un autre. Plus basse que d\'habitude plusieurs jours de suite : le corps récupère mal.'},
 sommeil:{c:'sommeil_s',t:'Sommeil',u:' h',v:x=>+(x/3600).toFixed(1),dit:x=>dur(x),expl:'La durée de sommeil estimée par la montre. Pour bien récupérer d\'un entraînement, la plupart des adultes ont besoin de 7 à 9 heures.'},
 poids:{c:'poids',t:'Poids',get u(){return miles?' lb':' kg'},v:x=>+(x*kgs()).toFixed(1),expl:'Le poids bouge d\'un jour à l\'autre avec l\'eau et les repas : regarde la tendance sur plusieurs semaines, pas une pesée.'}};
const valeursDe=k=>(D.sante||[]).filter(x=>x[MESURES[k].c]!=null).map(x=>({d:x.d,x:+x[MESURES[k].c],n:x.sommeil_note}));
const direMesure=(k,x)=>{const m=MESURES[k];return m.dit?m.dit(x):(k==='poids'?dec(m.v(x)):m.v(x))+m.u};
const moy=l=>l.length?l.reduce((a,b)=>a+b.x,0)/l.length:null,entre=(l,a,b)=>l.filter(v=>v.d>plusJ(auj(),-a)&&v.d<=plusJ(auj(),-b));

function tuilesSante(z){const k=Object.keys(MESURES).filter(k=>valeursDe(k).length);if(!k.length)return;const g=el('div','grid mini');
 for(const c of k){const l=valeursDe(c),x=l.at(-1),b=bouton('card','',()=>pageAna('sante',c)),q=l.filter(v=>v.d>plusJ(auj(),-45)),vieux=x.d<plusJ(auj(),-1);b.replaceChildren(el('span','mut',MESURES[c].t),el('b','',direMesure(c,x.x)),...(vieux?[el('span','mut',dateC(x.d))]:[]),...(q.length>4?[petiteCourbe(q.map(v=>v.x),'var(--z2)',MESURES[c].t+', 45 derniers jours')]:[]));g.append(b)}
 z.append(el('h2','','Santé'),g)}

// Un point par jour, et la moyenne des 7 jours pour voir la tendance.
function courbeSante(l,k){const M=MESURES[k],L=340,H=200,g=6,dr=36,bas=20,t0=+midi(l[0].d),t1=+midi(l.at(-1).d),X=d=>g+4+(t1>t0?(+midi(d)-t0)/(t1-t0):.5)*(L-g-dr-8),V=l.map(v=>({d:v.d,x:v.x,y:M.v(v.x)})),
  lisse=V.map((v,i)=>{const de=plusJ(v.d,-6);let s=0,n=0;for(let j=i;j>=0&&V[j].d>=de;j--){s+=V[j].y;n++}return{d:v.d,y:s/n}}),mn=Math.min(...V.map(v=>v.y)),mx=Math.max(...V.map(v=>v.y)),e=Math.max(mx-mn,k==='sommeil'||k==='poids'?2:6),ech=paliers(mn-e*.12,mx+e*.12),lo=ech[0],hi=ech.at(-1),Y=y=>6+(1-(y-lo)/((hi-lo)||1))*(H-bas-6),
  d=el('div','plot'),s=S('svg',{viewBox:`0 0 ${L} ${H}`,role:'img','aria-label':`${M.t} dans le temps`});
 for(const q of ech)s.append(S('line',{x1:g,x2:L-dr,y1:Y(q),y2:Y(q),stroke:'var(--line)','stroke-width':1}),S('text',{x:L-dr+5,y:Y(q)+3.5,'font-size':10.5,fill:'var(--mut)'},q));
 const r=V.length>120?1.6:V.length>50?2.2:3;for(const v of V)s.append(S('circle',{cx:X(v.d).toFixed(1),cy:Y(v.y).toFixed(1),r,fill:'var(--z2)','fill-opacity':.42}));
 // La ligne s'interrompt quand il manque plus de deux semaines.
 let p='';lisse.forEach((v,i)=>{p+=(i&&v.d<=plusJ(lisse[i-1].d,14)?'L':'M')+X(v.d).toFixed(1)+','+Y(v.y).toFixed(1)});s.append(S('path',{d:p,fill:'none',stroke:'var(--z2)','stroke-width':2.2,'stroke-linejoin':'round','stroke-linecap':'round'}));
 s.append(S('text',{x:g,y:H-5,'font-size':10.5,fill:'var(--mut)'},dateC(l[0].d)));if(t1>t0)s.append(S('text',{x:L-dr,y:H-5,'text-anchor':'end','font-size':10.5,fill:'var(--mut)'},dateC(l.at(-1).d)));
 return bulle(d,s,g,L,x=>{const i=V.reduce((a,v,j)=>Math.abs(X(v.d)-x)<Math.abs(X(V[a].d)-x)?j:a,0);return[X(V[i].d),`${dateC(V[i].d)} · ${direMesure(k,V[i].x)}`]})}

// Ce que disent les chiffres, comparés à l'habitude de la personne. Pas un avis médical.
function conseilSante(){const t=[],r=valeursDe('repos'),v=valeursDe('vfc'),s=valeursDe('sommeil'),r3=entre(r,3,0),r28=entre(r,33,3),v7=entre(v,7,0),v60=entre(v,67,7),s7=entre(s,7,0),a=r3.length>1&&r28.length>9?moy(r3)-moy(r28):0,b=v7.length>3&&v60.length>13?moy(v7)/moy(v60)-1:0;
 if(a>=5)t.push(`Cœur au repos plus haut que d'habitude : ${Math.round(moy(r3))} bpm ces 3 derniers jours, contre ${Math.round(moy(r28))} le mois d'avant.`);
 if(b<=-.12)t.push(`VFC plus basse que d'habitude : ${Math.round(moy(v7))} ms cette semaine, contre ${Math.round(moy(v60))} d'ordinaire.`);
 if(s7.length>3&&moy(s7)<23400)t.push(`Nuits courtes : ${dur(moy(s7))} en moyenne cette semaine.`);
 if(t.length)t.push(t.length>1?'Plusieurs signes de fatigue en même temps : du facile ou du repos avant la prochaine séance dure.':'Un seul signe ne suffit pas pour changer le plan, mais écoute tes sensations sur la prochaine séance dure.');
 else if(r3.length>1&&r28.length>9||v7.length>3&&v60.length>13)t.push('Rien d\'inhabituel ces derniers jours.');
 return t}
function pageSante(n){const dispo=Object.keys(MESURES).filter(k=>valeursDe(k).length);if(!dispo.length){n.push(carte(null,el('div','mut','Pas encore de donnée de santé.')));return}
 const k=dispo.includes(ana.x)?ana.x:dispo[0],M=MESURES[k],tout_=valeursDe(k),de=plusJ(auj(),-ana.duree),l=tout_.filter(v=>v.d>de),x=tout_.at(-1);
 if(dispo.length>1)n.push(segments(dispo.map(d=>[d,{repos:'Cœur',vfc:'VFC',sommeil:'Sommeil',poids:'Poids'}[d]]),k,v=>{ana.x=v;dessinerAna()}));
 n.push(el('h1','',direMesure(k,x.x)),el('div','mut',`${M.t}, ${x.d===auj()?'aujourd\'hui':x.d===plusJ(auj(),-1)?'hier':'le '+dateC(x.d)}${k==='sommeil'&&x.n?` · note ${x.n} sur 100`:''}`));
 if(l.length>1){const c=carte(null,courbeSante(l,k),el('p','mut','Points : chaque mesure. Ligne : moyenne sur 7 jours.'));n.push(c)}else n.push(carte(null,el('div','mut','Pas assez de mesures sur cette période pour une courbe.')));
 n.push(choixDuree());const m7=moy(entre(tout_,7,0)),m30=moy(entre(tout_,30,0)),m90=moy(entre(tout_,90,0)),f=v=>v==null?null:direMesure(k,v);n.push(carte('Moyennes',chiffres([['7 jours',f(m7)],['30 jours',f(m30)],['90 jours',f(m90)]])));
 const c=conseilSante();if(c.length)n.push(carte('Ces derniers jours',...c.map(t=>el('p','',t))));
 n.push(carte('À propos',el('p','',M.expl)),el('p','mut',`Mesures de la montre, avec leurs erreurs : elles ne remplacent pas un avis médical. ${vu?'':'Toi seul'+(D.fiche.coach_id?' et ton coach les voyez':' les vois')+'. '}L'IA de Carnet ne les reçoit pas.`.replace('Toi seul et ton coach les voyez','Toi et ton coach êtes les seuls à les voir')))}
