export const JOURS = ["dim", "lun", "mar", "mer", "jeu", "ven", "sam"];
export const jourLong = (d: string) => new Date(d + "T12:00Z").toLocaleDateString("fr-BE", { weekday: "long", timeZone: "UTC" });
export const enClair = (d: string) => new Date(d + "T12:00Z").toLocaleDateString("fr-BE", { weekday: "long", day: "numeric", month: "long", timeZone: "UTC" });
export const aujourdhui = () => new Date().toLocaleDateString("sv-SE", { timeZone: "Europe/Brussels" });
export const plus = (d: string, n: number) => new Date(Date.parse(d + "T12:00Z") + n * 864e5).toISOString().slice(0, 10);
export const numJour = (d: string) => new Date(d + "T12:00Z").getUTCDay();
const MOIS = ["janvier", "février", "mars", "avril", "mai", "juin", "juillet", "août", "septembre", "octobre", "novembre", "décembre"];
// Première date à venir citée dans un texte : « le 11 avril 2027 », « 11/04/2027 » ou, à peu près, « en avril ».
export function dateDans(t: string, auj = aujourdhui()): { d: string; vague: boolean } | null {
  const l: { d: string; vague: boolean }[] = [], met = (a: string | undefined, m: number, j: number, vague: boolean) => {
    if (m < 0 || m > 11 || j < 1 || j > 31) return;
    const de = (an: number) => new Date(Date.UTC(an, m, j, 12)).toISOString().slice(0, 10), an = Number(auj.slice(0, 4)), d = a ? de(Number(a.length === 2 ? "20" + a : a)) : de(an) >= auj ? de(an) : de(an + 1);
    if (d >= auj && d <= plus(auj, 500)) l.push({ d, vague });
  }, mois = (x: string) => MOIS.findIndex((y) => y.normalize("NFD").replace(/[\u0300-\u036f]/g, "") === x.toLowerCase().normalize("NFD").replace(/[\u0300-\u036f]/g, ""));
  const noms = "janvier|f[ée]vrier|mars|avril|mai|juin|juillet|ao[uû]t|septembre|octobre|novembre|d[ée]cembre";
  for (const m of t.matchAll(new RegExp(`(\\d{1,2})(?:er)?\\s+(${noms})(?:\\s+(20\\d\\d))?`, "gi"))) met(m[3], mois(m[2]), Number(m[1]), false);
  for (const m of t.matchAll(/\b(\d{1,2})[/.](\d{1,2})[/.](20\d\d|\d\d)\b/g)) met(m[3], Number(m[2]) - 1, Number(m[1]), false);
  for (const m of t.matchAll(/\b(20\d\d)-(\d\d)-(\d\d)\b/g)) met(m[1], Number(m[2]) - 1, Number(m[3]), false);
  if (!l.length) for (const m of t.matchAll(new RegExp(`(?:en|mi-|d[ée]but|fin)\\s*(${noms})(?:\\s+(20\\d\\d))?`, "gi"))) met(m[2], mois(m[1]), 15, true);
  return l.sort((x, y) => x.d < y.d ? -1 : 1)[0] ?? null;
}
export const lundiDe = (d: string) => plus(d, -((numJour(d) + 6) % 7));
