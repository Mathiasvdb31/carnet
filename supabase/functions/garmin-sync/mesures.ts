// Les mesures propres à chaque sport : le cœur, l'allure et la foulée en course, les longueurs en natation.
import type { Point } from "./cotes.ts";

const moy = (a: number[]) => a.length ? a.reduce((s, x) => s + x, 0) / a.length : 0;
const arr = (x: number, n = 0) => Math.round(x * 10 ** n) / 10 ** n;

// ---- Le cœur ----
// Rangé à part du reste de l'analyse, pour ne jamais partir à l'IA. h : [bpm le plus bas, puis les secondes passées à chaque bpm].
export type Coeur = { moy: number; max: number; m10: number; courbe: number[]; h: number[]; kms?: number[]; derive: number | null };
export function mesurerCoeur(pts: Point[], pas: number, puissance: boolean, course: boolean): Coeur | null {
  const f = pts.map((p) => p.fc && p.fc >= 30 && p.fc <= 235 ? p.fc : 0), vus = f.filter((x) => x);
  if (vus.length < 60 || vus.length < pts.length * 0.3) return null;
  const mn = vus.reduce((a, b) => Math.min(a, b), 999), mx = vus.reduce((a, b) => Math.max(a, b), 0), h = [mn, ...Array(mx - mn + 1).fill(0)];
  for (const x of vus) h[x - mn + 1]++;
  // Le maximum tenu 10 secondes : une pointe isolée du capteur ne compte pas.
  let m10 = 0, s = 0, n = 0;
  for (let i = 0; i < f.length; i++) { s += f[i]; n += f[i] ? 1 : 0; if (i >= 10) { s -= f[i - 10]; n -= f[i - 10] ? 1 : 0; } if (n === 10) m10 = Math.max(m10, s / 10); }
  const courbe: number[] = [];
  let der = vus[0];
  for (let i = 0; i < f.length; i += pas) { const t = f.slice(i, i + pas).filter((x) => x); if (t.length) der = Math.round(moy(t)); courbe.push(der); }
  // Dérive : même effort, le cœur monte-t-il ? On compare les deux moitiés, sans les 10 premières minutes ni les arrêts.
  let derive: number | null = null;
  const utiles = pts.map((p, i) => ({ e: puissance && !course ? p.w : p.v, f: f[i], v: p.v })).slice(600).filter((x) => x.f && x.v > 3);
  if (utiles.length >= 2400) {
    const k = Math.floor(utiles.length / 2), r = (l: typeof utiles) => moy(l.map((x) => x.e)) / moy(l.map((x) => x.f)), a = r(utiles.slice(0, k)), b = r(utiles.slice(k));
    const ea = moy(utiles.slice(0, k).map((x) => x.e)), eb = moy(utiles.slice(k).map((x) => x.e));
    // Seulement si les deux moitiés sont comparables : sinon on mesurerait le parcours, pas la fatigue.
    if (a && Math.abs(eb / ea - 1) <= 0.1) derive = arr((1 - b / a) * 100, 1);
  }
  return { moy: Math.round(moy(vus)), max: mx, m10: Math.round(m10), courbe, h, derive, ...(course ? { kms: parKm(pts).map((k) => { const t = f.slice(k.a, k.b).filter((x) => x); return t.length ? Math.round(moy(t)) : 0; }) } : {}) };
}

// ---- La course à pied ----
type Km = { a: number; b: number; m: number };
// Où commence et finit chaque kilomètre. Le dernier peut être plus court.
function parKm(pts: Point[]): Km[] {
  const l: Km[] = [], k0 = pts.find((p) => p.km !== null)?.km ?? 0;
  let a = 0, d0 = k0;
  for (let i = 0; i < pts.length; i++) {
    const k = pts[i].km;
    if (k !== null && k - k0 >= l.length + 1) { l.push({ a, b: i + 1, m: Math.round((k - d0) * 1000) }); a = i + 1; d0 = k; }
  }
  const fin = pts[pts.length - 1]?.km ?? k0;
  if (fin - d0 >= 0.1 && a < pts.length) l.push({ a, b: pts.length, m: Math.round((fin - d0) * 1000) });
  return l.slice(0, 120);
}
// Ce que coûte la pente par rapport au plat (Minetti, 2002). En descente, le gain réel est plus petit que celui du laboratoire.
const cout = (i: number) => { const p = Math.max(-0.3, Math.min(0.3, i)); return p >= 0 ? (((155.4 * p - 30.4) * p - 43.3) * p * p * p + 46.3 * p * p + 19.5 * p + 3.6) / 3.6 : Math.max(0.88, 1 + 1.2 * p); };
export const DISTANCES = [400, 1000, 3000, 5000, 10000, 21097, 42195];

export function mesurerCourse(pts: Point[]) {
  const km = pts.map((p) => p.km ?? 0), total = km[km.length - 1] - (pts.find((p) => p.km !== null)?.km ?? 0);
  if (total < 0.4) return null;
  // La vitesse qu'on aurait eue sur le plat pour le même effort, par morceaux d'environ 60 m.
  const plat = pts.map((p) => p.v);
  for (let a = 0, i = 1; i < pts.length; i++) {
    const m = (km[i] - km[a]) * 1000;
    if (m < 60) continue;
    const h = pts[i].alt !== null && pts[a].alt !== null ? pts[i].alt! - pts[a].alt! : 0, c = cout(h / m);
    for (let k = a; k < i; k++) plat[k] = pts[k].v * c;
    a = i;
  }
  // À plat : [mètres, secondes, mètres montés, mètres descendus, vitesse à plat ×10] par kilomètre.
  const kms = parKm(pts).flatMap(({ a, b, m }) => {
    let plus = 0, moins = 0, ref = pts[a].alt;
    for (let i = a; i < b; i++) { const h = pts[i].alt; if (h === null) continue; if (ref === null) ref = h; if (h - ref >= 1) { plus += h - ref; ref = h; } else if (ref - h >= 1) { moins += ref - h; ref = h; } }
    const v = moy(pts.slice(a, b).map((p) => p.v)), q = moy(plat.slice(a, b));
    return [m, b - a, Math.round(plus), Math.round(moins), v ? Math.round(m / (b - a) * 36 * q / v) : 0];
  });
  // Le meilleur temps sur chaque distance, n'importe où dans la sortie.
  const allures: Record<string, number> = {};
  for (const d of DISTANCES) {
    if (total * 1000 < d) break;
    let a = 0, best = Infinity;
    for (let i = 0; i < pts.length; i++) { while (a < i && (km[i] - km[a + 1]) * 1000 >= d) a++; if ((km[i] - km[a]) * 1000 >= d) best = Math.min(best, i - a); }
    if (best < Infinity) allures[d] = best;
  }
  // Temps passé à chaque vitesse, par pas de 0,2 km/h : les zones se recalculent quand l'allure au seuil change.
  const hv: number[] = [];
  let s = 0;
  for (let i = 0; i < pts.length; i++) { s += pts[i].v; if (i >= 10) s -= pts[i - 10].v; const v = s / Math.min(10, i + 1); if (v < 2) continue; const k = Math.min(150, Math.round(v * 5)); while (hv.length <= k) hv.push(0); hv[k]++; }
  const bouge = pts.filter((p) => p.v > 4), m = (c: "os" | "cs" | "pl") => { const l = bouge.map((p) => p[c]).filter((x): x is number => !!x); return l.length > bouge.length * 0.3 ? moy(l) : null; };
  const cad = moy(bouge.map((p) => p.cad).filter((x) => x > 30)) * 2, vm = moy(bouge.map((p) => p.v)), pl = m("pl"), cs = m("cs"), os = m("os");
  const vplat = moy(plat.filter((_, i) => pts[i].v > 2)), vreel = moy(pts.filter((p) => p.v > 2).map((p) => p.v));
  return {
    kms, allures, hv, plat: vreel ? arr(vplat / vreel, 3) : null,
    foulee: { pas: pl ? Math.round(pl / 10) : cad > 60 ? Math.round(vm / 3.6 * 6000 / cad) : null, contact: cs ? Math.round(cs) : null, osc: os ? arr(os / 100, 1) : null },
  };
}

// ---- La natation en bassin ----
type Msg = Record<number, number>;
// Une longueur « repos » sépare deux séries. l : [secondes, coups de bras, nage] par longueur ;
// series : [mètres, secondes nagées, repos après, coups par longueur ×10, nage] par série sans arrêt.
export function mesurerNage(longueurs: Msg[], bassinCm: number | undefined, bassinConnu: number | null = null) {
  const B = bassinCm ? bassinCm / 100 : bassinConnu;
  const tous = longueurs.map((x) => ({ s: (x[4] ?? x[3] ?? 0) / 1000, c: x[5] ?? 0, n: x[7] ?? 5, nage: x[12] !== 0 })).filter((x) => x.s > 0);
  const act = tous.filter((x) => x.nage);
  if (!B || B < 10 || B > 100 || !act.length) return null;
  const series: number[] = [], blocs: number[] = [];
  let g: typeof act = [];
  const fermer = (repos: number) => {
    if (!g.length) { if (repos && series.length) series[series.length - 3] += Math.round(repos); return; }
    const s = g.reduce((a, x) => a + x.s, 0), coups = g.filter((x) => x.c), nages = new Set(g.map((x) => x.n));
    series.push(Math.round(g.length * B), arr(s, 1), Math.round(repos), coups.length ? Math.round(moy(coups.map((x) => x.c)) * 10) : 0, nages.size === 1 ? g[0].n : 5);
    blocs.push(Math.round(s), Math.round(g.length * B / s * 36));
    g = [];
  };
  for (const x of tous) { if (x.nage) { g.push(x); continue; } fermer(x.s); blocs.push(Math.round(x.s), 0); }
  fermer(0);
  const nages: Record<string, number> = {};
  for (const x of act) nages[x.n] = arr((nages[x.n] ?? 0) + B, 1);
  // Le meilleur temps sur 100, 200, 400… sans arrêt, parmi les longueurs nagées d'affilée.
  const best: Record<string, number> = {};
  for (const d of [50, 100, 200, 400, 800, 1500, 3000]) {
    const k = Math.round(d / B);
    if (Math.abs(k * B - d) > 1) continue;
    let suite: number[] = [], m = Infinity;
    for (const x of [...tous, { s: 0, nage: false }]) { if (!x.nage) { suite = []; continue; } suite.push(x.s); if (suite.length >= k) m = Math.min(m, suite.slice(-k).reduce((a, b) => a + b, 0)); }
    if (m < Infinity) best[d] = arr(m, 1);
  }
  const avec = act.filter((x) => x.c && x.n !== 4), s = act.reduce((a, x) => a + x.s, 0), coups = avec.length ? moy(avec.map((x) => x.c)) : 0, tc = avec.reduce((a, x) => a + x.s, 0);
  return {
    bassin: arr(B, 1), n: act.length, nage: Math.round(s), repos: Math.round(tous.filter((x) => !x.nage).reduce((a, x) => a + x.s, 0)),
    coups: coups ? arr(coups, 1) : null, swolf: coups ? Math.round(moy(avec.map((x) => x.s + x.c))) : null, rythme: tc ? Math.round(avec.reduce((a, x) => a + x.c, 0) / tc * 60) : null,
    nages, best, series: series.slice(0, 500), l: act.slice(0, 500).flatMap((x) => [arr(x.s, 1), x.c, x.n]), blocs: blocs.slice(0, 300),
  };
}
