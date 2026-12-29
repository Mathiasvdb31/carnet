// Retrouve les séries d'intervalles (« 5 × 4 min », « 3 × 13 × 30/15 ») dans une sortie, et comment elles ont été tenues.
// D'abord avec les tours du compteur, sinon dans la puissance.
export type Tour = { s: number; km: number; w: number | null; cad?: number | null };
// l : à plat [début, secondes, watts, tr/min, …] ; blocs : nombre de répétitions par bloc quand il y en a plusieurs.
export type Serie = { n: number; s: number; rec: number | null; w: number | null; v: number | null; chute: number; ecart: number; blocs: number[] | null; l: number[]; tours: boolean };
type Effort = { t: number; s: number; w: number; v: number; cad: number };

const moy = (a: number[]) => a.length ? a.reduce((s, x) => s + x, 0) / a.length : 0;
const med = (a: number[]) => [...a].sort((x, y) => x - y)[Math.floor(a.length / 2)];

// Efforts qui se suivent, de durée et d'intensité proches. m : la mesure comparée (watts ou vitesse).
function regrouper(l: Effort[], m: (e: Effort) => number, tours: boolean, creux: (a: Effort, b: Effort) => number): Serie[] {
  const r: Serie[] = [];
  for (let i = 0; i < l.length;) {
    let j = i + 1;
    const proche = (e: Effort, g: Effort[]) => { const S = med(g.map((x) => x.s)), M = moy(g.map(m)); return Math.abs(e.s - S) <= Math.max(4, S * 0.14) && Math.abs(m(e) / M - 1) <= 0.16; };
    while (j < l.length && l[j].t - l[j - 1].t - l[j - 1].s <= 900 && proche(l[j], l.slice(i, j)) && creux(l[j - 1], l[j]) < 0.8) j++;
    const g = l.slice(i, j), S = med(g.map((x) => x.s)), dif = Math.max(...g.map((x) => Math.abs(x.s / S - 1)));
    // Peu de répétitions : il faut qu'elles se ressemblent vraiment, sinon ce sont juste deux ou trois bosses.
    const bon = g.length >= 5 || (g.length === 4 && dif < 0.12) || (g.length === 3 && (dif < 0.08 || S >= 240) && S >= 25) || (g.length === 2 && S >= 360 && dif < 0.07);
    if (!bon) { i++; continue; }
    const recs = g.slice(1).map((x, k) => x.t - g[k].t - g[k].s), R = med(recs), tiers = Math.max(1, Math.floor(g.length / 3)), M = moy(g.map(m)), blocs: number[] = [];
    let c = 1;
    for (const x of recs) if (x > Math.max(60, R * 2.5)) { blocs.push(c); c = 1; } else c++;
    blocs.push(c);
    r.push({
      n: g.length, s: Math.round(S), rec: Math.round(R), w: g[0].w ? Math.round(moy(g.map((x) => x.w))) : null, v: g[0].v ? Math.round(moy(g.map((x) => x.v)) * 10) / 10 : null,
      chute: Math.round((moy(g.slice(-tiers).map(m)) / moy(g.slice(0, tiers).map(m)) - 1) * 1000) / 10, ecart: Math.round(Math.sqrt(moy(g.map((x) => (m(x) / M - 1) ** 2))) * 1000) / 10,
      blocs: blocs.length > 1 ? blocs : null, l: g.flatMap((x) => [Math.round(x.t), Math.round(x.s), Math.round(tours && !x.w ? x.v * 10 : x.w), Math.round(x.cad)]), tours,
    });
    i = j;
  }
  return r;
}

// Les tours automatiques (tous les 5 km…) ne sont pas des intervalles.
const automatiques = (t: Tour[]) => { const k = med(t.map((x) => x.km)); return k >= 0.9 && t.filter((x) => Math.abs(x.km - k) <= k * 0.012).length >= (t.length - 1) * 0.7; };

function parTours(t: Tour[], course: boolean): Serie[] {
  if (t.length < 4 || automatiques(t)) return [];
  const e: Effort[] = [];
  let d = 0;
  for (const x of t) { e.push({ t: d, s: x.s, w: x.w ?? 0, v: x.s ? x.km / x.s * 3600 : 0, cad: x.cad ?? 0 }); d += x.s; }
  const m = course ? (x: Effort) => x.v : (x: Effort) => x.w;
  if (e.filter((x) => m(x) > 0).length < 3) return [];
  // Un effort : nettement plus fort que le tour d'à côté.
  const forts = e.filter((x, i) => x.s >= 8 && [e[i - 1], e[i + 1]].filter((y) => y && y.s >= 5).some((y) => m(x) > m(y) * (course ? 1.15 : 1.25)) && ![e[i - 1], e[i + 1]].some((y) => y && y.s >= 5 && m(y) > m(x) * (course ? 1.15 : 1.25)));
  return regrouper(forts, m, true, (a, b) => { const l = e.filter((x) => x.t >= a.t + a.s - 1 && x.t < b.t - 1); return l.length ? moy(l.map(m)) / m(a) : 1; });
}

function parPuissance(w: number[], cad: number[], ftp: number): Serie[] {
  const som = new Float64Array(w.length + 1);
  for (let i = 0; i < w.length; i++) som[i + 1] = som[i] + w[i];
  const M = (a: number, b: number) => { a = Math.max(0, a); b = Math.min(w.length, b); return b > a ? (som[b] - som[a]) / (b - a) : 0; };
  let mieux: Serie[] = [], points = 0;
  // Trois réglages : efforts courts, moyens, longs. On garde celui qui explique le mieux la séance.
  for (const [lissage, seuil, mini, maxi, trou] of [[5, 1.12, 8, 100, 2], [11, 1, 50, 420, 6], [25, 0.83, 150, 4000, 14]] as const) {
    const l: Effort[] = [], h = Math.floor(lissage / 2);
    let a = -1, bas = 0;
    for (let i = 0; i <= w.length; i++) {
      const fort = i < w.length && M(i - h, i + h + 1) >= seuil * ftp;
      if (fort) { if (a < 0) a = i; bas = 0; continue; }
      if (a < 0 || (++bas <= trou && i < w.length)) continue;
      let d = a, f = i - bas + 1;
      a = -1;
      if (f - d < mini * 0.7) continue;
      // Bords plus précis : à mi-chemin entre l'effort et ce qu'il y a autour.
      const E = M(d + 2, f - 2), cale = (x: number, sens: number) => { const c = (E + Math.min(E * 0.75, sens > 0 ? M(x - 25, x - 5) : M(x + 5, x + 25))) / 2; for (let k = 0; k < 12 && M(x - 1, x + 2) < c; k++) x += sens; for (let k = 0; k < 12 && M(x - sens - 1, x - sens + 2) >= c; k++) x -= sens; return x; };
      d = Math.max(0, cale(d, 1)); f = Math.min(w.length, cale(f - 1, -1) + 1);
      if (f - d >= mini && f - d <= maxi) { const c = cad.slice(d, f).filter((x) => x > 0); l.push({ t: d, s: f - d, w: M(d, f), v: 0, cad: moy(c) }); }
    }
    const s = regrouper(l, (e) => e.w, false, (x, y) => y.t - x.t - x.s < 5 ? 1 : M(x.t + x.s, y.t) / x.w), p = s.reduce((t, x) => t + x.n * Math.sqrt(x.s) * (1 - x.ecart / 100), 0);
    if (p > points) { mieux = s; points = p; }
  }
  return mieux;
}

export function series(tours: Tour[], w: number[], cad: number[], ftp: number | null, course: boolean): Serie[] {
  const t = parTours(tours, course);
  return (t.length || course || !ftp ? t : parPuissance(w, cad, ftp)).slice(0, 6);
}
