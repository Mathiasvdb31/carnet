// Lecture d'un calendrier .ics (RFC 5545) : seulement ce dont le plan a besoin.
export type Evt = { id: string; d: string; sport: string; titre: string; detail: string; blocs: null };

const SPORTS: [string, RegExp][] = [
  ["Repos", /\b(repos|rest( day)?|jour off|day off)\b/i],
  ["Vélo", /v[ée]lo|cycl|\bbik|\bride\b|gravel|\bvtt\b|\bmtb\b|home ?trainer|zwift|\broute\b|🚴|🚵/i],
  ["Natation", /natation|\bnage|\bswim|piscine|🏊/i],
  ["Course", /course [àa] pied|\bcap\b|\brun|footing|jogging|\btrail\b|\bpiste\b|🏃/i],
  ["Musculation", /muscu|renfo|gainage|strength|\bppg\b|\bgym\b|🏋/i],
  ["Marche", /marche|\bwalk|rando|\bhik/i],
];
export function sportDe(...textes: string[]): string {
  for (const t of textes) {
    const l = SPORTS.map(([s, re]) => [s, t.search(re)] as const).filter(([, i]) => i >= 0).sort((a, b) => a[1] - b[1]);
    if (l.length) return l[0][0];
  }
  // « course » seul : à pied, si rien ne parle de vélo.
  if (textes.some((t) => /\bcourse\b/i.test(t))) return "Course";
  // Garmin ne donne pas le sport : « EF – 10 km » est à pied, « EF – 3h » ou « 80 km » à vélo.
  for (const t of textes) {
    const km = t.match(/(\d+(?:[.,]\d+)?)\s*km\b(?!\s*\/\s*h)/i), h = t.match(/(\d{1,2})\s*h\s*(\d{2})?(?!\w)/i), min = t.match(/\b(\d{2,3})\s*min\b/i);
    if (km) { const n = +km[1].replace(",", "."); if (n <= 30) return "Course"; if (n > 42.2) return "Vélo"; return "Autre"; }
    if ((h ? +h[1] * 60 + +(h[2] ?? 0) : min ? +min[1] : 0) >= 60) return "Vélo";
  }
  return "Autre";
}

const libre = (s: string) => s.replace(/\\([nN,;\\])/g, (_, c) => /n/i.test(c) ? "\n" : c);
const ENTITES: Record<string, string> = { amp: "&", lt: "<", gt: ">", quot: '"', nbsp: " ", "#39": "'" };
function propre(s: string) {
  return s.replace(/<br\s*\/?>|<\/(p|div|li|tr|h\d)>/gi, "\n").replace(/<li[^>]*>/gi, "- ").replace(/<[a-z/][^>]*>/gi, "")
    .replace(/&(amp|lt|gt|quot|nbsp|#39);/g, (_, e) => ENTITES[e]).replace(/\r/g, "")
    .split("\n").map((l) => l.trim()).filter((l) => !/^https?:\/\/\S+$/.test(l)).join("\n").replace(/\n{3,}/g, "\n\n")
    // Carnet n'affiche aucune fréquence cardiaque.
    .replace(/\d{2,3}\s*(?:bpm\s*)?(?:(?:-|–|à|to)\s*\d{2,3}\s*)?(?:bpm|puls\/min|batt\/min)/gi, "(cœur : voir la montre)").trim();
}
type Moment = { d: string; t: number | null };
function moment(v: string, fuseau: string): Moment | null {
  const m = v.match(/^(\d{4})(\d\d)(\d\d)(?:T(\d\d)(\d\d)(\d\d)?(Z)?)?$/);
  if (!m) return null;
  const [, a, b, c, h, mi, s, z] = m, t = h ? Date.UTC(+a, +b - 1, +c, +h, +mi, +(s ?? 0)) : null;
  // Une heure universelle est ramenée au jour vécu ici.
  return { d: z ? new Date(t!).toLocaleDateString("sv-SE", { timeZone: fuseau }) : `${a}-${b}-${c}`, t };
}
const duree = (min: number) => min < 60 ? `${min} min` : `${Math.floor(min / 60)} h${min % 60 ? " " + String(min % 60).padStart(2, "0") : ""}`;

// « parTitre » : reconnaître une séance à son jour et son titre, quand les identifiants ne sont pas sûrs.
export function lireIcs(brut: string, parTitre = false, fuseau = "Europe/Brussels"): Evt[] {
  if (!/BEGIN:VCALENDAR/.test(brut)) throw new Error("pas un calendrier");
  const lignes = brut.replace(/\r?\n[ \t]/g, "").split(/\r?\n/), l = new Map<string, Evt>();
  let e: Record<string, string> | null = null, dans = 0;
  for (const x of lignes) {
    if (x === "BEGIN:VEVENT") { e = {}; dans = 0; continue; }
    if (!e) continue;
    if (x === "END:VEVENT") {
      const deb = moment(e.DTSTART ?? "", fuseau), fin = moment(e.DTEND ?? "", fuseau);
      if (deb && e.STATUS !== "CANCELLED") {
        const titre = propre(libre(e.SUMMARY ?? "")).replace(/\s+/g, " ").slice(0, 120) || "Séance";
        let detail = propre(libre(e.DESCRIPTION ?? ""));
        const min = deb.t !== null && fin?.t != null ? Math.round((fin.t - deb.t) / 6e4) : 0;
        if (min >= 5 && min <= 720 && !/dur[ée]e|duration/i.test(detail)) detail = `Durée prévue : ${duree(min)}${detail ? "\n" + detail : ""}`;
        let id = parTitre ? `g:${deb.d}:${titre}` : ((e.UID ?? deb.d + titre) + (e["RECURRENCE-ID"] ? "#" + e["RECURRENCE-ID"] : "")).slice(0, 300);
        // Même identifiant, autre jour (ou deux séances identiques) : ce sont deux séances.
        const base = id;
        for (let k = 2; l.has(id) && (parTitre || l.get(id)!.d !== deb.d); k++) id = `${base}#${k}`;
        l.set(id, { id, d: deb.d, sport: sportDe(libre(e.CATEGORIES ?? ""), titre, detail), titre, detail: detail.slice(0, 4000), blocs: null });
      }
      e = null; continue;
    }
    // Les rappels imbriqués ont leurs propres champs : on les saute.
    if (x.startsWith("BEGIN:")) { dans++; continue; }
    if (x.startsWith("END:")) { dans--; continue; }
    if (dans) continue;
    const m = x.match(/^([A-Z-]+)((?:;[^:;=]+=(?:"[^"]*"|[^:;]*))*):(.*)$/i);
    if (m) e[m[1].toUpperCase()] ??= m[3];
  }
  return [...l.values()];
}
