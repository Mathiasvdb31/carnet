// Lecture d'un fichier FIT et calcul de l'analyse de puissance.
// La fréquence cardiaque et la position ne sont volontairement jamais lues.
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

export function lireFit(buf: Uint8Array): { laps: Msg[]; records: Msg[] } {
  const v = new DataView(buf.buffer, buf.byteOffset, buf.byteLength);
  const laps: Msg[] = [], records: Msg[] = [];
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
      const keep = d.num === 19 || d.num === 20;
      let q = p;
      for (const [id, size, base] of d.fields) {
        if (keep || id === 253) { const x = value(v, q, size, base, d.le); if (x !== null) m[id] = x; }
        q += size;
      }
      p += d.size;
      if (h & 0x80) { last += ((h & 0x1f) - (last & 0x1f) + 32) % 32; m[253] = last; } else if (m[253]) last = m[253];
      if (d.num === 19) laps.push(m); else if (d.num === 20 && m[253]) records.push(m);
    }
    o = end + 2;
  }
  return { laps, records };
}

export const DUREES = [5, 60, 300, 1200, 3600];
// Zones de puissance (Coggan), en part de FTP : bornes hautes.
export const ZONES = [0.55, 0.75, 0.9, 1.05, 1.2, Infinity];

export function normalisee(w: number[]): number | null {
  if (w.length < 30) return null;
  let s = 0, q = 0, n = 0;
  for (let i = 0; i < w.length; i++) {
    s += w[i]; if (i >= 30) s -= w[i - 30];
    if (i >= 29) { q += (s / 30) ** 4; n++; }
  }
  return (q / n) ** 0.25;
}

const moy = (a: number[]) => a.reduce((s, x) => s + x, 0) / a.length;

export function analyser(buf: Uint8Array, ftp: number | null) {
  const { laps, records } = lireFit(buf);
  records.sort((a, b) => a[253] - b[253]);
  // Une valeur par seconde ; plus de 10 s sans point = pause, on coupe.
  const blocs: number[][] = [];
  let bloc: number[] = [], prev = 0, lastW = 0, vus = 0;
  for (const r of records) {
    const t = r[253];
    if (t === prev) continue;
    if (prev && t - prev > 10) { blocs.push(bloc); bloc = []; }
    else if (prev) for (let k = prev + 1; k < t; k++) bloc.push(lastW);
    const w = r[7];
    if (w !== undefined && w < 3000) { lastW = w; vus++; } else if (w === undefined) lastW = 0;
    bloc.push(lastW);
    prev = t;
  }
  blocs.push(bloc);
  const tours = laps.slice(0, 80).map((l) => ({
    s: Math.round((l[8] ?? l[7] ?? 0) / 1000), km: Math.round((l[9] ?? 0) / 1000) / 100,
    w: l[19] ?? null, np: l[33] ?? null, max: l[20] ?? null,
  })).filter((l) => l.s > 0);

  const w = blocs.flat();
  if (vus < 60 || w.length < 60 || !w.some((x) => x > 0)) return { v: 1, puissance: false as const, tours };

  const np = normalisee(w), m = moy(w);
  const best: Record<string, number> = {};
  for (const d of DUREES) {
    let b = 0;
    for (const s of blocs) {
      if (s.length < d) continue;
      let sum = 0;
      for (let i = 0; i < s.length; i++) { sum += s[i]; if (i >= d) sum -= s[i - d]; if (i >= d - 1 && sum > b) b = sum; }
    }
    if (b) best[d] = Math.round(b / d);
  }
  const zones = ftp ? ZONES.map(() => 0) : null;
  if (ftp && zones) for (const x of w) zones[ZONES.findIndex((z) => x / ftp <= z)]++;
  const mi = Math.floor(w.length / 2);
  const pas = Math.max(10, Math.ceil(w.length / 180));
  const courbe: number[] = [];
  for (let i = 0; i < w.length; i += pas) courbe.push(Math.round(moy(w.slice(i, i + pas))));
  const iF = ftp && np ? np / ftp : null;
  return {
    v: 1, puissance: true as const, s: w.length, moy: Math.round(m), np: np ? Math.round(np) : null,
    max: w.reduce((a, b) => Math.max(a, b), 0), kj: Math.round(m * w.length / 1000),
    ftp, if: iF && Math.round(iF * 100) / 100, tss: iF && Math.round(w.length / 36 * iF * iF),
    vi: np && m ? Math.round(np / m * 100) / 100 : null,
    moitie1: Math.round(moy(w.slice(0, mi))), moitie2: Math.round(moy(w.slice(mi))),
    best, zones, courbe, pas, tours,
  };
}
