// Séance de Carnet -> texte d'entraînement d'intervals.icu, qui l'envoie ensuite à la montre (Garmin, COROS…).
// Règles du format : « m » = minutes, une ligne vide avant et après chaque série, le mot avant la durée s'affiche sur la montre.
export type Bloc = { min: number; z: number; p?: number };
export type Prevue = { id: number; d: string; sport: string; titre: string; detail: string | null; blocs: Bloc[] | null };
type Ligne = { n: number; min: number; z: number; p?: number; rec: number; zr?: number; pr?: number };

const VELO = [.55, .75, .9, 1.05, 1.2, 1.5]; // part de la FTP
const COURSE = [.735, .86, .96, 1.035, 1.11, 1.2]; // part de la vitesse au seuil

// Comme dans l'appli : effort + récup répétés = une série.
export function versLignes(b: Bloc[]): Ligne[] {
  const l: Ligne[] = [], eg = (i: number, j: number) => b[i] && b[j] && b[i].min === b[j].min && b[i].z === b[j].z && b[i].p === b[j].p;
  for (let i = 0; i < b.length;) {
    let n = 1;
    if (b[i + 1] && b[i + 1].z < b[i].z) while (eg(i, i + 2 * n) && eg(i + 1, i + 1 + 2 * n)) n++;
    if (n > 1) { l.push({ n, min: b[i].min, z: b[i].z, p: b[i].p, rec: b[i + 1].min, zr: b[i + 1].z, pr: b[i + 1].p }); i += 2 * n; }
    else { l.push({ n: 1, min: b[i].min, z: b[i].z, p: b[i].p, rec: 0 }); i++; }
  }
  return l;
}
const duree = (min: number) => { const s = Math.max(1, Math.round(min * 60)), h = Math.floor(s / 3600), m = Math.floor(s % 3600 / 60), r = s % 60; return (h ? h + "h" : "") + (m ? m + "m" : "") + (r ? r + "s" : ""); };
const mmss = (s: number) => { const t = Math.round(s); return Math.floor(t / 60) + ":" + String(t % 60).padStart(2, "0"); };

function cible(b: { z: number; p?: number }, velo: boolean, ftp: number | null, seuil: number | null): string {
  let bas: number, haut: number;
  if (velo) {
    if (b.p && b.z > 2) { bas = b.p * .95; haut = b.p * 1.05; }
    else if (b.p) { bas = b.z === 1 ? .3 : b.p * .88; haut = b.z === 1 ? VELO[0] : Math.min(b.p * 1.12, .78); }
    else { bas = b.z === 1 ? .3 : VELO[b.z - 2]; haut = b.z === 7 ? 2 : VELO[b.z - 1]; }
    return ftp ? ` ${Math.round(bas * ftp)}-${Math.round(haut * ftp)}w` : ` ${Math.round(bas * 100)}-${Math.round(haut * 100)}%`;
  }
  if (!seuil || b.z === 1) return "";
  if (b.p) { const e = b.z > 2 ? .03 : .06; bas = b.p * (1 - e); haut = b.p * (1 + e); }
  else { bas = COURSE[b.z - 2]; haut = b.z === 7 ? 1.5 : COURSE[b.z - 1]; }
  return ` ${mmss(seuil / haut)}-${mmss(seuil / bas)}/km Pace`;
}

// Le texte libre ne doit pas être pris pour des étapes : ni tiret au début, ni « 5x ».
const libre = (t: string) => t.replace(/\r/g, "").split("\n").map((l) => l.trim().replace(/^[-*•#>]+\s*/, "").replace(/(\d)\s*[xX×](?=\s|\d|$)/g, "$1 fois ").replace(/ {2,}/g, " ").trim()).filter(Boolean).join("\n");

export function texteSeance(p: Prevue, ftp: number | null, seuil: number | null): string {
  const velo = p.sport === "Vélo", test = velo && /\btest\b/i.test(p.titre) && /\bftp\b/i.test(p.titre), marche = /^marche/i.test(p.titre);
  const l = versLignes(p.blocs!), dernierDur = l.reduce((m, x, i) => x.z > 2 ? i : m, -1), out: string[] = [];
  const etape = (nom: string, b: { min: number; z: number; p?: number }, type: string) =>
    `- ${nom} ${duree(b.min)}${test && b.z > 3 && b.min >= 5 ? " freeride" : cible(b, velo, ftp, seuil)} intensity=${type}`;
  l.forEach((x, i) => {
    if (x.n > 1) {
      out.push("", `${x.n}x`, etape(marche ? "Cours" : "Effort", x, "interval"), etape(marche ? "Marche" : "Récup", { min: x.rec, z: x.zr!, p: x.pr }, "recovery"), "");
      return;
    }
    const debut = i === 0 && dernierDur > 0, fin = i === l.length - 1 && dernierDur >= 0 && dernierDur < i;
    const nom = marche ? x.z === 1 ? "Marche" : "Cours" : debut ? "Échauffement" : fin ? "Retour au calme" : x.z > 2 ? "Effort" : x.z === 1 ? "Récup" : "Endurance";
    out.push(etape(nom, x, debut ? "warmup" : fin ? "cooldown" : x.z > 2 ? "interval" : x.z === 1 ? "recovery" : "active"));
  });
  const etapes = out.join("\n").replace(/\n{3,}/g, "\n\n").trim(), dit = p.detail ? libre(p.detail) : "";
  return dit ? `${dit}\n\n${etapes}` : etapes;
}
export const pourMontre = (p: Prevue) => (p.sport === "Vélo" || p.sport === "Course") && !!p.blocs?.length;
export const evenement = (p: Prevue, ftp: number | null, seuil: number | null) => ({
  category: "WORKOUT", start_date_local: p.d + "T00:00:00", type: p.sport === "Vélo" ? "Ride" : "Run",
  name: p.titre.slice(0, 120), description: texteSeance(p, ftp, seuil), external_id: "carnet-" + p.id,
});
