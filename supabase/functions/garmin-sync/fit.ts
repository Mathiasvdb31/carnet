// Lecture d'un fichier FIT et calcul de l'analyse de puissance.
// La fréquence cardiaque sort à part (« coeur ») : elle est rangée dans sa propre colonne et ne part jamais à l'IA.
// La position sert seulement à reconnaître les côtes (voir cotes.ts) et n'est pas gardée.
import { type Cote, cotes, type Point } from "./cotes.ts";
import { series } from "./series.ts";
import { type Coeur, mesurerCoeur, mesurerCourse, mesurerNage } from "./mesures.ts";

type Def = { num: number; le: boolean; fields: [number, number, number][]; size: number };
type Msg = Record<number, number>;

function value(v: DataView, p: number, size: number, base: number, le: boolean): number | null {
  const t = base & 0x1f;
  let x: number, bad: number, w: number;
  if (t === 0 || t === 2 || t === 13) [x, bad, w] = [v.getUint8(p), 0xff, 1];
  else if (t === 1) [x, bad, w] = [v.getInt8(p), 0x7f, 1];
  else if (t === 10) [x, bad, w] = [v.getUint8(p), 0, 1];
  else if (size >= 2 && t === 3) [x, bad, w] = [v.getInt16(p, le), 0x7fff, 2];
  else if (size >= 2 && t === 4) [x, bad, w] = [v.getUint16(p, le), 0xffff, 2];
  else if (size >= 2 && t === 11) [x, bad, w] = [v.getUint16(p, le), 0, 2];
  else if (size >= 4 && t === 5) [x, bad, w] = [v.getInt32(p, le), 0x7fffffff, 4];
  else if (size >= 4 && t === 6) [x, bad, w] = [v.getUint32(p, le), 0xffffffff, 4];
  else if (size >= 4 && t === 12) [x, bad, w] = [v.getUint32(p, le), 0, 4];
  else return null;
  // Les champs multiples (tableaux) ne nous servent pas.
  return x === bad || size !== w ? null : x;
}

// Résumé de la sortie : date, sport, durées, distance, puissances, cadence, dénivelé, longueur du bassin.
const RESUME = [253, 2, 5, 6, 7, 8, 9, 18, 20, 21, 22, 34, 44];

export function lireFit(buf: Uint8Array): { laps: Msg[]; records: Msg[]; sessions: Msg[]; longueurs: Msg[]; activite: Msg | null } {
  const v = new DataView(buf.buffer, buf.byteOffset, buf.byteLength);
  const laps: Msg[] = [], records: Msg[] = [], sessions: Msg[] = [], longueurs: Msg[] = [];
  let activite: Msg | null = null;
  let o = 0;
  while (o + 12 <= buf.length) {
    if (String.fromCharCode(...buf.subarray(o + 8, o + 12)) !== ".FIT") {
      if (o === 0) throw new Error("Fichier FIT illisible");
      break;
    }
    const start = o + buf[o], end = Math.min(start + v.getUint32(o + 4, true), buf.length);
    const defs: (Def | undefined)[] = [];
    let p = start, last = 0;
    while (p < end) {
      const h = buf[p++];
      if (!(h & 0x80) && h & 0x40) {
        const le = buf[p + 1] === 0, num = v.getUint16(p + 2, le), n = buf[p + 4];
        p += 5;
        const fields: [number, number, number][] = [];
        let size = 0;
        for (let i = 0; i < n; i++, p += 3) { fields.push([buf[p], buf[p + 1], buf[p + 2]]); size += buf[p + 1]; }
        if (h & 0x20) { const m = buf[p++]; for (let i = 0; i < m; i++, p += 3) size += buf[p + 1]; }
        defs[h & 0x0f] = { num, le, fields, size };
        continue;
      }
      const d = defs[h & 0x80 ? (h >> 5) & 3 : h & 0x0f];
      if (!d || p + d.size > end) break;
      const m: Msg = {};
      const keep = (id: number) => d.num === 19 || d.num === 20 || d.num === 101 || (d.num === 18 && RESUME.includes(id)) || (d.num === 34 && id === 5);
      let q = p;
      for (const [id, size, base] of d.fields) {
        if (id === 253 || keep(id)) { const x = value(v, q, size, base, d.le); if (x !== null) m[id] = x; }
        q += size;
      }
      p += d.size;
      if (h & 0x80) { last += ((h & 0x1f) - (last & 0x1f) + 32) % 32; m[253] = last; } else if (m[253]) last = m[253];
      if (d.num === 19) laps.push(m); else if (d.num === 18) sessions.push(m); else if (d.num === 101) longueurs.push(m); else if (d.num === 34) activite = m; else if (d.num === 20 && m[253]) records.push(m);
    }
    o = end + 2;
  }
  return { laps, records, sessions, longueurs, activite };
}

export const DUREES = [5, 15, 30, 60, 120, 300, 600, 1200, 1800, 3600, 7200];
// Zones de puissance (Coggan), en part de FTP : bornes hautes de Z1 à Z7.
export const ZONES = [0.55, 0.75, 0.9, 1.05, 1.2, 1.5, Infinity];

export function normalisee(w: number[]): number | null {
  if (w.length < 30) return null;
  let s = 0, q = 0, n = 0;
  for (let i = 0; i < w.length; i++) {
    s += w[i]; if (i >= 30) s -= w[i - 30];
    if (i >= 29) { q += (s / 30) ** 4; n++; }
  }
  return (q / n) ** 0.25;
}

const moy = (a: number[]) => a.length ? a.reduce((s, x) => s + x, 0) / a.length : 0;
const arr = (x: number, n = 0) => Math.round(x * 10 ** n) / 10 ** n;

// Résume la sortie en quelques blocs de valeur proche : on fusionne à chaque fois
// les deux voisins qui se ressemblent le plus. Résultat à plat : [secondes, valeur, ...].
export function enBlocs(v: number[], max = 50): number[] {
  const pas = Math.max(5, Math.ceil(v.length / 1500));
  const b: { s: number; m: number }[] = [];
  for (let i = 0; i < v.length; i += pas) { const x = v.slice(i, i + pas); b.push({ s: x.length, m: moy(x) }); }
  const cout = (i: number) => { const a = b[i], c = b[i + 1]; return a.s * c.s / (a.s + c.s) * (a.m - c.m) ** 2; };
  while (b.length > max) {
    let k = 0, mini = Infinity;
    for (let i = 0; i < b.length - 1; i++) { const c = cout(i); if (c < mini) { mini = c; k = i; } }
    const a = b[k], c = b[k + 1];
    b.splice(k, 2, { s: a.s + c.s, m: (a.m * a.s + c.m * c.s) / (a.s + c.s) });
  }
  return b.flatMap((x) => [x.s, Math.round(x.m)]);
}

// Meilleure moyenne sur d secondes, dans des morceaux sans pause.
function meilleure(suites: Point[][], d: number): number {
  let b = 0;
  for (const s of suites) {
    if (s.length < d) continue;
    let sum = 0;
    for (let i = 0; i < s.length; i++) { sum += s[i].w; if (i >= d) sum -= s[i - d].w; if (i >= d - 1 && sum > b) b = sum; }
  }
  return Math.round(b / d);
}
// Fatigue : les meilleurs efforts faits après 1 000, 1 500, 2 000… kJ de travail.
function apresTravail(suites: Point[][]): Record<string, Record<string, number>> | null {
  const r: Record<string, Record<string, number>> = {};
  for (const kj of [1000, 1500, 2000, 2500, 3000]) {
    let t = 0;
    const reste: Point[][] = [];
    for (const s of suites) { let i = 0; while (i < s.length && t < kj * 1000) t += s[i++].w; if (i < s.length) reste.push(s.slice(i)); }
    if (reste.reduce((a, s) => a + s.length, 0) < 600) break;
    const m = Object.fromEntries([60, 300, 1200].map((d) => [d, meilleure(reste, d)]).filter(([, w]) => w));
    if (Object.keys(m).length) r[kj] = m;
  }
  return Object.keys(r).length ? r : null;
}
// Watts selon la pente : descente, plat, faux plat, côte, forte pente. À plat [secondes, watts, km/h, tr/min] × 5.
const PENTES = [-0.02, 0.02, 0.05, 0.08, Infinity];
function selonPente(pts: Point[]): number[] | null {
  const l = PENTES.map(() => [0, 0, 0, 0, 0]);
  let a = 0;
  for (let i = 0; i < pts.length; i++) {
    if (pts[i].km === null || pts[a].km === null || pts[i].alt === null || pts[a].alt === null) { a = i; continue; }
    const m = (pts[i].km! - pts[a].km!) * 1000;
    if (m < 100) continue;
    const p = (pts[i].alt! - pts[a].alt!) / m, x = l[PENTES.findIndex((q) => p < q)];
    for (let k = a; k < i; k++) { x[0]++; x[1] += pts[k].w; x[2] += pts[k].v; if (pts[k].cad) { x[3] += pts[k].cad; x[4]++; } }
    a = i;
  }
  return l.some((x, i) => i !== 1 && x[0] > 60) ? l.flatMap(([s, w, v, c, n]) => [s, s ? Math.round(w / s) : 0, s ? arr(v / s, 1) : 0, n ? Math.round(c / n) : 0]) : null;
}

export function analyser(buf: Uint8Array, ftp: number | null, sport = "Vélo") {
  const { laps, records, sessions, longueurs } = lireFit(buf);
  const nage = sport === "Natation" && longueurs.length ? mesurerNage(longueurs, sessions[0]?.[44]) : null;
  records.sort((a, b) => a[253] - b[253]);
  // Une valeur par seconde ; plus de 10 s sans point = pause, on coupe.
  const suites: Point[][] = [];
  let suite: Point[] = [], prev = 0, vus = 0;
  let p: Point = { w: 0, alt: null, cad: 0, v: 0, km: null };
  for (const r of records) {
    const t = r[253];
    if (t === prev) continue;
    if (prev && t - prev > 10) { suites.push(suite); suite = []; }
    else if (prev) for (let k = prev + 1; k < t; k++) suite.push(p);
    const w = r[7], alt = r[78] ?? r[2], v = r[73] ?? r[6];
    if (w !== undefined && w < 3000) vus++;
    p = {
      w: w === undefined ? 0 : w < 3000 ? w : p.w,
      alt: alt === undefined ? p.alt : alt / 5 - 500,
      cad: r[4] ?? 0, v: v === undefined ? 0 : v / 1000 * 3.6, la: r[0], lo: r[1], fc: r[3], os: r[39], cs: r[41] === undefined ? undefined : r[41] / 10, pl: r[85] === undefined ? undefined : r[85] / 10,
      km: r[5] === undefined ? p.km : r[5] / 1e5,
    };
    suite.push(p);
    prev = t;
  }
  suites.push(suite);
  const tours = laps.slice(0, 80).map((l) => ({
    s: Math.round((l[8] ?? l[7] ?? 0) / 1000), km: Math.round((l[9] ?? 0) / 1000) / 100,
    w: l[19] ?? null, np: l[33] ?? null, max: l[20] ?? null, cad: l[17] ?? null,
  })).filter((l) => l.s > 0);

  const pts = suites.flat(), w = pts.map((x) => x.w), v = pts.map((x) => x.v);
  const puissance = vus >= 60 && w.length >= 60 && w.some((x) => x > 0);
  if (pts.length < 60) return { v: 4, puissance: false as const, tours, cotes: [] as Cote[], coeur: null as Coeur | null, ...(nage ? { nage, blocs: nage.blocs } : {}) };

  // Courbes réduites à 200 points au plus.
  const pas = Math.max(5, Math.ceil(pts.length / 200));
  const courbe: Record<string, number[]> = {};
  const tranches: Point[][] = [];
  for (let i = 0; i < pts.length; i += pas) tranches.push(pts.slice(i, i + pas));
  if (puissance) courbe.w = tranches.map((x) => Math.round(moy(x.map((y) => y.w))));
  if (v.some((x) => x > 0)) courbe.v = tranches.map((x) => arr(moy(x.map((y) => y.v)), 1));
  if (pts.some((x) => x.cad > 0)) courbe.cad = tranches.map((x) => Math.round(moy(x.map((y) => y.cad).filter((y) => y > 0))));
  const a0 = pts.find((x) => x.alt !== null)?.alt;
  if (a0 != null) courbe.alt = tranches.map((x) => Math.round(moy(x.map((y) => y.alt ?? a0))));
  if (pts[pts.length - 1].km) courbe.km = tranches.map((x) => arr(x[x.length - 1].km ?? 0, 2));

  const cad = pts.map((x) => x.cad).filter((x) => x > 0);
  const commun = {
    v: 4, s: pts.length, pas, courbe, tours, cotes: ["Vélo", "Course"].includes(sport) ? cotes(pts, puissance, normalisee) : [] as Cote[],
    coeur: mesurerCoeur(pts, pas, puissance, sport === "Course"), ...(sport === "Course" ? { course: mesurerCourse(pts) } : {}), ...(nage ? { nage } : {}),
    series: series(tours, w, pts.map((x) => x.cad), puissance ? ftp : null, sport === "Course"),
    cad: cad.length ? Math.round(moy(cad)) : null, vmax: arr(v.reduce((a, b) => Math.max(a, b), 0), 1) || null,
  };
  if (!puissance) return { ...commun, puissance: false as const, blocs: nage ? nage.blocs : courbe.v ? enBlocs(v.map((x) => x * 10)) : null };

  const np = normalisee(w), m = moy(w);
  const best: Record<string, number> = {};
  for (const d of DUREES) {
    const b = meilleure(suites, d);
    if (b) best[d] = b;
  }
  const zones = ftp ? ZONES.map(() => 0) : null;
  if (ftp && zones) for (const x of w) zones[ZONES.findIndex((z) => x / ftp <= z)]++;
  const mi = Math.floor(w.length / 2);
  const iF = ftp && np ? np / ftp : null;
  return {
    ...commun, puissance: true as const, moy: Math.round(m), np: np ? Math.round(np) : null,
    max: w.reduce((a, b) => Math.max(a, b), 0), kj: Math.round(m * w.length / 1000),
    ftp, if: iF && arr(iF, 2), tss: iF && Math.round(w.length / 36 * iF * iF),
    vi: np && m ? arr(np / m, 2) : null,
    moitie1: Math.round(moy(w.slice(0, mi))), moitie2: Math.round(moy(w.slice(mi))),
    best, zones, blocs: enBlocs(w), apres: apresTravail(suites), pentes: selonPente(pts),
    heures: w.length >= 5400 ? Array.from({ length: Math.ceil(w.length / 3600) }, (_, i) => w.slice(i * 3600, (i + 1) * 3600)).filter((x) => x.length > 900).map((x) => Math.round(moy(x))) : null,
  };
}
