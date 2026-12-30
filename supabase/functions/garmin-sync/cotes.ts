// Repère les côtes d'une sortie avec l'altitude et la distance, et ce que la personne y a fait.
// La position ne sert qu'à reconnaître une même côte d'une sortie à l'autre : on en tire l'écart entre
// le pied et le sommet (tant de mètres vers l'est, tant vers le nord). Le lieu lui-même n'est jamais gardé.
export type Point = { w: number; alt: number | null; cad: number; v: number; km: number | null; la?: number; lo?: number; fc?: number; os?: number; cs?: number; pl?: number };
export type Cote = {
  k: number; km: number; dplus: number; pente: number; pmax: number; s: number; w: number | null; np: number | null; cad: number | null; vam: number;
  w1: number | null; w2: number | null; kj: number; alt: number; e: number[] | null; f: number[]; tr: number[];
};

const DX = 20, G0 = 0.025; // un point tous les 20 m ; en dessous de 2,5 % ce n'est plus la côte
const moy = (a: number[]) => a.length ? a.reduce((s, x) => s + x, 0) / a.length : 0;
const arr = (x: number, n = 0) => Math.round(x * 10 ** n) / 10 ** n;

// Pieds et sommets, en numéros de points. Un replat ou une petite descente ne coupe pas une longue montée.
export function bornes(alt: number[]): [number, number][] {
  const y = alt.map((a, i) => a - G0 * DX * i), l: [number, number][] = [];
  let bas = 0, haut = 0;
  const garder = () => {
    const d = (haut - bas) * DX, g = alt[haut] - alt[bas], p = d ? g / d * 100 : 0;
    if (d >= 300 && g >= 20 && p >= 3 && d * p >= 2000) l.push([bas, haut]);
  };
  for (let i = 1; i < y.length; i++) {
    if (y[i] > y[haut]) haut = i;
    else if (y[haut] - y[i] > Math.max(8, 0.18 * (y[haut] - y[bas]))) { garder(); bas = haut = i; }
    else if (y[i] < y[bas]) bas = haut = i;
  }
  garder();
  return l;
}

export function cotes(pts: Point[], puissance: boolean, normalisee: (w: number[]) => number | null): Cote[] {
  const p0 = pts.findIndex((p) => p.km !== null && p.alt !== null);
  if (p0 < 0) return [];
  // Le relief tous les 20 m, et l'instant où on y passe.
  const debut = pts[p0].km!, fin = pts.reduce((m, p) => Math.max(m, p.km ?? 0), 0), n = Math.floor((fin - debut) * 1000 / DX) + 1;
  if (n < 20 || n > 50000) return [];
  const ici: number[] = [], brut: number[] = [];
  for (let i = p0, j = 0; i < pts.length && j < n; i++) {
    const x = ((pts[i].km ?? debut) - debut) * 1000;
    while (j < n && x >= j * DX) { ici.push(i); brut.push(pts[i].alt ?? brut.at(-1) ?? 0); j++; }
  }
  // Moyenne sur 140 m : l'altimètre avance par petites marches.
  const alt = brut.map((_, i) => moy(brut.slice(Math.max(0, i - 3), i + 4)));
  const travail = new Float64Array(pts.length + 1);
  for (let i = 0; i < pts.length; i++) travail[i + 1] = travail[i] + pts[i].w;
  const W = (a: number, b: number) => puissance && b > a ? Math.round((travail[b] - travail[a]) / (b - a)) : null;
  const place = (i: number, sens: number) => { for (let k = i, q = 0; q < 60 && pts[k]; k += sens, q++) if (pts[k].la !== undefined) return pts[k]; return null; };

  const l = bornes(alt).map(([a, b]): Cote | null => {
    const i = ici[a], j = ici[b], s = j - i, m = (b - a) * DX, g = alt[b] - alt[a];
    if (s < 40 || m / s > 14) return null; // plus de 50 km/h de moyenne en montée : voiture ou capteur faux
    const pas = m > 25000 ? 2000 : m >= 1800 ? 1000 : m >= 900 ? 500 : 200, tr: number[] = [];
    for (let x = a; x < b;) {
      let y = Math.min(b, x + pas / DX);
      if (b - y < pas / DX * 0.4) y = b;
      tr.push((y - x) * DX, Math.round((alt[y] - alt[x]) / ((y - x) * DX) * 1000), ici[y] - ici[x], W(ici[x], ici[y]) ?? 0);
      x = y;
    }
    let pmax = 0;
    for (let x = a; x + 5 <= b; x++) pmax = Math.max(pmax, (alt[x + 5] - alt[x]) / (5 * DX) * 100);
    const f = Array.from({ length: 8 }, (_, q) => { const x = a + Math.round((b - a) * q / 8), y = a + Math.round((b - a) * (q + 1) / 8); return Math.round((alt[y] - alt[x]) / Math.max(1, (y - x) * DX) * 1000); });
    const pied = place(i, 1), som = place(j, -1), deg = 180 / 2 ** 31, mi = i + Math.floor(s / 2);
    const e = pied && som ? [Math.round((som.lo! - pied.lo!) * deg * 111320 * Math.cos(pied.la! * deg * Math.PI / 180)), Math.round((som.la! - pied.la!) * deg * 110540)] : null;
    const cad = pts.slice(i, j).map((x) => x.cad).filter((x) => x > 0), np = puissance && s >= 300 ? normalisee(pts.slice(i, j).map((x) => x.w)) : null;
    return {
      k: arr(pts[i].km!, 1), km: arr(m / 1000, 2), dplus: Math.round(g), pente: arr(g / m * 100, 1), pmax: arr(pmax, 1), s, w: W(i, j), np: np && Math.round(np),
      cad: cad.length > s / 3 ? Math.round(moy(cad)) : null, vam: Math.round(g / s * 3600), w1: s >= 240 ? W(i, mi) : null, w2: s >= 240 ? W(mi, j) : null,
      kj: Math.round(travail[i] / 1000), alt: Math.round(alt[a]), e, f, tr,
    };
  }).filter((x) => x !== null);
  // Une sortie très vallonnée : les 25 plus grosses, dans l'ordre du parcours.
  return l.sort((a, b) => b.dplus - a.dplus).slice(0, 25).sort((a, b) => a.k - b.k);
}

// Écart entre deux montées (0 = identiques), ou null si ce n'est pas la même côte.
type Forme = { km: number; dplus: number; alt: number; e: number[] | null; f: number[] };
export function ecart(a: Forme, b: Forme): number | null {
  const km = Math.max(a.km, b.km), dk = Math.abs(a.km - b.km) / Math.max(0.15, km * 0.12), dd = Math.abs(a.dplus - b.dplus) / Math.max(12, Math.max(a.dplus, b.dplus) * 0.14);
  const da = Math.abs(a.alt - b.alt), df = Math.sqrt(moy(a.f.map((x, i) => (x - (b.f[i] ?? 0)) ** 2)));
  if (dk > 1 || dd > 1) return null;
  if (a.e && b.e) {
    const de = Math.hypot(a.e[0] - b.e[0], a.e[1] - b.e[1]) / Math.max(130, km * 110);
    return de > 1 || da > 70 || df > 35 ? null : de + dk + dd + df / 35;
  }
  return da > 40 || df > 12 ? null : 1 + dk + dd + df / 12;
}
