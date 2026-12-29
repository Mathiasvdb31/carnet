'use strict';
// Petits outils de dessin partagés par toutes les pages.
const $=i=>document.getElementById(i);
function el(t,c,x){const e=document.createElement(t);if(c)e.className=c;if(x!=null)e.textContent=x;return e}
function S(t,o,x){const e=document.createElementNS('http://www.w3.org/2000/svg',t);for(const k in o)e.setAttribute(k,o[k]);if(x!=null)e.textContent=x;return e}
function icone(n){const s=S('svg',{class:'ic','aria-hidden':'true'});s.append(S('use',{href:'#i-'+n}));return s}
const ICONES={'Vélo':'velo','Course':'course','Marche':'course','Randonnée':'course','Natation':'natation','Musculation':'muscu','Repos':'repos'};
const dur=s=>{const m=Math.round(s/60);return m<60?m+' min':Math.floor(m/60)+' h '+String(m%60).padStart(2,'0')};
const chrono=s=>s>=3600?Math.floor(s/3600)+':'+String(Math.floor(s%3600/60)).padStart(2,'0')+':'+String(Math.round(s%60)).padStart(2,'0'):Math.floor(s/60)+':'+String(Math.floor(s%60)).padStart(2,'0');
// 90 → « 1 h 30 », 60 → « 1 h ».
const hm=m=>m>=600?'sans limite':m<60?m+' min':Math.floor(m/60)+' h'+(m%60?' '+String(m%60).padStart(2,'0'):'');
const de=n=>(/^[aeiouâàäéèêëîïôöûüœ]/i.test(n)?'d\'':'de ')+n;
// Kilomètres ou miles, selon le réglage de la personne.
let miles=false;const enKm=x=>miles?x/1.609344:x,UK=()=>miles?' mi':' km',enM=x=>miles?Math.round(x*3.28084):x,UM=()=>miles?' pi':' m';
const dec=(x,n=1)=>Number(x).toFixed(n).replace('.',',');

const BORNES=[.55,.75,.9,1.05,1.2,1.5],NOMS_Z=['Récupération','Endurance','Tempo','Seuil','VO₂max','Anaérobie','Sprint'];
const TYPE_IF=[.5,.65,.83,.97,1.12,1.35,1.6]; // intensité typique de chaque zone, pour estimer une séance prévue
const zoneDe=p=>{const i=BORNES.findIndex(b=>p<=b);return i<0?7:i+1};

// Une sortie ou une séance en blocs colorés par zone. b : [{s, h (hauteur), z}]
function barres(b,L,H,titre){const tot=b.reduce((a,x)=>a+x.s,0),mx=Math.max(...b.map(x=>x.h)),g=L>200?1.6:.8,s=S('svg',{viewBox:`0 0 ${L} ${H}`,preserveAspectRatio:'none',role:'img','aria-label':titre});let x=0;
 for(const k of b){const w=k.s/tot*L,h=Math.max(2,k.h/mx*H),l=Math.max(.8,w-g);s.append(S('rect',{x:x.toFixed(2),y:(H-h).toFixed(2),width:l.toFixed(2),height:h.toFixed(2),rx:Math.min(l/2,L>200?4:1.6).toFixed(2),fill:`var(--z${k.z})`}));x+=w}return s}
// Blocs mesurés, à plat [secondes, valeur, …]. Sans FTP ou sans puissance : gris, l'intensité n'est pas connue.
function blocsFaits(v,ftp){const l=[];for(let i=0;i<v.length;i+=2)l.push({s:v[i],h:v[i+1],z:ftp?zoneDe(v[i+1]/ftp):1});return l}
const part=b=>b.p||TYPE_IF[b.z-1]; // part du seuil visée : précise si la séance la donne, sinon celle de la zone
const blocsPrevus=v=>v.map(b=>({s:b.min*60,h:part(b),z:b.z}));

function bulle(d,s,g,L,cible){const trait=S('line',{y1:6,y2:s.viewBox.baseVal.height-18,stroke:'var(--ink)','stroke-width':1,visibility:'hidden'}),tip=el('div','tip');tip.hidden=true;s.append(trait);d.append(s,tip);
 d.onpointermove=d.onpointerdown=e=>{const b=s.getBoundingClientRect(),[x,t]=cible((e.clientX-b.left)/b.width*L);trait.setAttribute('x1',x);trait.setAttribute('x2',x);trait.setAttribute('visibility','visible');tip.hidden=false;tip.textContent=t;const m=tip.offsetWidth/2;tip.style.left=Math.max(m,Math.min(b.width-m,x/L*b.width))+'px'};
 d.onpointerleave=()=>{tip.hidden=true;trait.setAttribute('visibility','hidden')};return d}
const paliers=(mn,mx)=>{const e=mx-mn,p=[1,2,5,10,20,25,50,100,200,250,500,1000].find(p=>e/p<=4)||2000;const lo=Math.floor(mn/p)*p,hi=Math.ceil(mx/p)*p,l=[];for(let v=lo;v<=hi;v+=p)l.push(v);return l};

// Courbe le long de la sortie (en km si connus, sinon en temps), avec le relief en fond.
function courbe(a,cle,o){const L=340,H=170,g=34,bas=18,c=a.courbe,v=cle==='v'?c.v.map(x=>+enKm(x).toFixed(1)):c[cle],n=v.length,parKm=c.km&&c.km[n-1]>0,xs=parKm?c.km:v.map((_,i)=>i*a.pas),x0=xs[0],x1=xs[n-1]||1;
 const X=i=>g+(xs[i]-x0)/((x1-x0)||1)*(L-g-4),ech=paliers(o.zero===false?Math.min(...v):0,Math.max(...v,o.min||0)),lo=ech[0],hi=ech[ech.length-1],Y=w=>8+(1-(w-lo)/((hi-lo)||1))*(H-bas-8);
 const d=el('div','plot'),s=S('svg',{viewBox:`0 0 ${L} ${H}`,role:'img','aria-label':o.titre});
 ech.forEach(w=>s.append(S('line',{x1:g,x2:L-4,y1:Y(w),y2:Y(w),stroke:'var(--line)','stroke-width':1}),S('text',{x:g-6,y:Y(w)+3.5,'text-anchor':'end','font-size':10.5,fill:'var(--mut)'},w)));
 if(c.alt&&o.relief){const mn=Math.min(...c.alt),e=Math.max(50,Math.max(...c.alt)-mn);s.append(S('polygon',{points:`${X(0)},${H-bas} ${c.alt.map((h,i)=>X(i).toFixed(1)+','+(H-bas-4-(h-mn)/e*(H-bas)*.45).toFixed(1)).join(' ')} ${X(n-1)},${H-bas}`,fill:'var(--mut)','fill-opacity':.2}))}
 s.append(S('polyline',{points:v.map((w,i)=>X(i).toFixed(1)+','+Y(w).toFixed(1)).join(' '),fill:'none',stroke:'var(--vio)','stroke-width':1.8,'stroke-linejoin':'round'}));
 if(o.moy)s.append(S('line',{x1:g,x2:L-4,y1:Y(o.moy),y2:Y(o.moy),stroke:'var(--ink)','stroke-width':1,'stroke-dasharray':'4 3'}),S('text',{x:L-5,y:Y(o.moy)-4,'text-anchor':'end','font-size':10.5,fill:'var(--ink)',stroke:'var(--card)','stroke-width':3,'paint-order':'stroke'},'moy. '+o.moy));
 [0,.5,1].forEach((p,i)=>s.append(S('text',{x:g+p*(L-g-4),y:H-4,'text-anchor':['start','middle','end'][i],'font-size':10.5,fill:'var(--mut)'},parKm?dec(enKm(x0*(1-p)+x1*p),0)+UK():dur(x1*p))));
 return bulle(d,s,g,L,x=>{let i=0,m=Infinity;for(let k=0;k<n;k++){const e=Math.abs(X(k)-x);if(e<m){m=e;i=k}}return[X(i),`${v[i].toLocaleString('fr-BE')} ${o.unite} · ${parKm?dec(enKm(xs[i]))+UK():chrono(xs[i])}${c.alt&&o.relief?' · '+enM(c.alt[i])+UM():''}`]})}

const DT=s=>s<60?s+' s':s<3600?s/60+' min':s/3600+' h';
function courbePuissance(best,ftp){const L=340,H=170,g=34,bas=18,p=Object.entries(best).map(([s,w])=>[+s,w]),l0=Math.log(p[0][0]),l1=Math.log(p[p.length-1][0]),X=s=>g+4+(Math.log(s)-l0)/((l1-l0)||1)*(L-g-14),ech=paliers(0,Math.max(...p.map(x=>x[1]))),hi=ech[ech.length-1],Y=w=>8+(1-w/hi)*(H-bas-8);
 const d=el('div','plot'),s=S('svg',{viewBox:`0 0 ${L} ${H}`,role:'img','aria-label':'Meilleure puissance tenue selon la durée'});
 ech.forEach(w=>s.append(S('line',{x1:g,x2:L-4,y1:Y(w),y2:Y(w),stroke:'var(--line)','stroke-width':1}),S('text',{x:g-6,y:Y(w)+3.5,'text-anchor':'end','font-size':10.5,fill:'var(--mut)'},w)));
 s.append(S('polyline',{points:p.map(([a,w])=>X(a).toFixed(1)+','+Y(w).toFixed(1)).join(' '),fill:'none',stroke:'var(--vio)','stroke-width':2,'stroke-linejoin':'round'}));
 p.forEach(([a,w])=>s.append(S('circle',{cx:X(a),cy:Y(w),r:4,fill:'var(--vio)',stroke:'var(--card)','stroke-width':2})));
 p.filter(([a])=>[5,60,300,1200,3600].includes(a)).forEach(([a],i)=>s.append(S('text',{x:X(a),y:H-4,'text-anchor':!i?'start':X(a)>L-20?'end':'middle','font-size':10.5,fill:'var(--mut)'},DT(a))));
 return bulle(d,s,g,L,x=>{const k=p.reduce((a,b)=>Math.abs(X(b[0])-x)<Math.abs(X(a[0])-x)?b:a);return[X(k[0]),`${DT(k[0])} · ${k[1]} W${ftp?' · '+Math.round(k[1]/ftp*100)+' % FTP':''}`]})}

function anneau(n){const s=S('svg',{viewBox:'0 0 56 56',role:'img','aria-label':n+' sur 100'}),r=24,c=2*Math.PI*r;s.append(S('circle',{cx:28,cy:28,r,fill:'none',stroke:'var(--line)','stroke-width':6}),S('circle',{cx:28,cy:28,r,fill:'none',stroke:n>=80?'var(--ok)':n>=60?'var(--z4)':'var(--z5)','stroke-width':6,'stroke-linecap':'round','stroke-dasharray':`${c*n/100} ${c}`,transform:'rotate(-90 28 28)'}),S('text',{x:28,y:33.5,'text-anchor':'middle','font-size':16,'font-weight':700,fill:'var(--ink)'},n));return s}
function table(h,l){const c=el('div','card'),t=el('table'),a=el('tr');h.forEach(x=>a.append(el('th','',x)));t.append(a);l.forEach(r=>{const y=el('tr');r.forEach(x=>y.append(el('td','',x)));t.append(y)});c.append(t);return c}
