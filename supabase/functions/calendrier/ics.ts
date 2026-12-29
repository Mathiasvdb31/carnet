// Écrit les séances prévues au format iCalendar (RFC 5545), pour Apple, Google et les autres calendriers.
export type Prevue = { id: number; d: string; sport: string; titre: string; detail: string | null; blocs: { min: number; z: number }[] | null };
const NOMS = ["Récupération", "Endurance", "Tempo", "Seuil", "VO2max", "Anaérobie", "Sprint"], enc = new TextEncoder();
const propre = (t: string) => t.replace(/\\/g, "\\\\").replace(/;/g, "\\;").replace(/,/g, "\\,").replace(/\r\n?|\n/g, "\\n").replace(/[\u0000-\u0008\u000b-\u001f\u007f]/g, "");
// Lignes de 75 octets au plus, sans couper une lettre.
function plier(l: string): string {
  let r = "", n = 0;
  for (const c of l) { const t = enc.encode(c).length; if (n + t > 74) { r += "\r\n "; n = 1; } r += c; n += t; }
  return r;
}
const duree = (m: number) => m < 60 ? `${Math.round(m)} min` : `${Math.floor(Math.round(m) / 60)} h ${String(Math.round(m) % 60).padStart(2, "0")}`;
const lendemain = (d: string) => new Date(Date.parse(d + "T12:00Z") + 864e5).toISOString().slice(0, 10).replace(/-/g, "");

export function ecrireIcs(prenom: string, l: Prevue[], maintenant = new Date()): string {
  const quand = maintenant.toISOString().replace(/[-:]|\.\d+/g, "");
  const evts = l.flatMap((p) => {
    const min = (p.blocs ?? []).reduce((a, b) => a + Number(b.min), 0);
    const texte = [p.sport + (min ? `, ${duree(min)}` : ""), p.detail, p.blocs?.length ? "Déroulé :\n" + p.blocs.map((b) => `- ${String(b.min).replace(".", ",")} min en Z${b.z} (${NOMS[b.z - 1]})`).join("\n") : null, `https://mathiasvdb31.github.io/carnet/#seance=${p.id}`].filter(Boolean).join("\n\n");
    return ["BEGIN:VEVENT", `UID:carnet-${p.id}@mathiasvdb31.github.io`, `DTSTAMP:${quand}`, `DTSTART;VALUE=DATE:${p.d.replace(/-/g, "")}`, `DTEND;VALUE=DATE:${lendemain(p.d)}`,
      `SUMMARY:${propre(p.titre)}`, `DESCRIPTION:${propre(texte)}`, `URL:https://mathiasvdb31.github.io/carnet/#seance=${p.id}`, "TRANSP:TRANSPARENT", "END:VEVENT"];
  });
  return ["BEGIN:VCALENDAR", "VERSION:2.0", "PRODID:-//Carnet//Seances//FR", "CALSCALE:GREGORIAN", "METHOD:PUBLISH", `X-WR-CALNAME:Carnet ${propre(prenom)}`.trim(), "REFRESH-INTERVAL;VALUE=DURATION:PT1H", "X-PUBLISHED-TTL:PT1H", ...evts, "END:VCALENDAR", ""].map(plier).join("\r\n");
}
