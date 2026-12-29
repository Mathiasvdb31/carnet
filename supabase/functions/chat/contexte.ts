// Ce que l'assistant sait de la personne : uniquement ses propres données,
// lues avec sa propre session. Ni fréquence cardiaque ni poids.
import type { SupabaseClient } from "npm:@supabase/supabase-js@2";

export type Bloc = { min: number; z: number };
export type Seance = { d: string; sport: string; titre: string; detail: string; blocs: Bloc[] | null };
export const SPORTS = ["Vélo", "Course", "Natation", "Marche", "Musculation", "Repos", "Autre"];

const JOURS = ["dim", "lun", "mar", "mer", "jeu", "ven", "sam"];
const BORNES = [0.55, 0.75, 0.9, 1.05, 1.2, 1.5];
const jourLong = (d: string) => new Date(d + "T12:00Z").toLocaleDateString("fr-BE", { weekday: "long", timeZone: "UTC" });
export const aujourdhui = () => new Date().toLocaleDateString("sv-SE", { timeZone: "Europe/Brussels" });
const plus = (d: string, n: number) => new Date(Date.parse(d + "T12:00Z") + n * 864e5).toISOString().slice(0, 10);
const duree = (s: number) => { const m = Math.round(s / 60); return m < 60 ? `${m} min` : `${Math.floor(m / 60)} h ${String(m % 60).padStart(2, "0")}`; };
const court = (s: number) => s < 60 ? `${s} s` : duree(s);

const coupe = (t: string, n: number) => t.length > n ? t.slice(0, n) + " […]" : t;

export function seanceTexte(s: Seance & { origine?: string }) {
  const min = s.blocs?.reduce((a, b) => a + b.min, 0);
  return `${s.d} (${jourLong(s.d)}) ${s.sport} : ${s.titre}${s.origine === "coach" || s.origine === "nolio" ? " (donnée par son coach)" : ""}${s.detail ? ` — ${coupe(s.detail.replace(/\s*\n\s*/g, " / "), 260)}` : ""}${min ? ` ; ${duree(min * 60)}, blocs ${s.blocs!.map((b) => `${b.min} min Z${b.z}`).join(", ")}` : ""}`;
}

// deno-lint-ignore no-explicit-any
function sortieLigne(r: any) {
  const x = [`${r.d} (${jourLong(r.d)}) ${r.sport}`];
  if (+r.km > 0) x.push(`${+r.km} km`);
  x.push(duree(r.duree_s));
  if (r.deplus) x.push(`${r.deplus} m D+`);
  if (r.w_moy) x.push(`${r.w_moy} W moy.`);
  if (r.np ?? r.w_norm) x.push(`${r.np ?? r.w_norm} W normalisés`);
  if (r.tss) x.push(`charge ${r.tss}`);
  if (r.note) x.push(`note de la personne : « ${r.note} »`);
  return x.join(", ");
}

export async function sortieDetail(sb: SupabaseClient, id: string): Promise<string | null> {
  const { data: r } = await sb.from("sorties").select("d,sport,nom,km,duree_s,deplus,w_moy,w_norm,note,detail,detail_etat").eq("id", id).maybeSingle();
  if (!r) return null;
  const a = r.detail, l = [sortieLigne({ ...r, np: a?.np, tss: a?.tss })];
  if (r.nom) l.push(`Nom : ${r.nom}`);
  if (a?.cad) l.push(`Cadence moyenne : ${r.sport === "Course" ? a.cad * 2 + " pas/min" : a.cad + " tr/min"}`);
  if (a?.vmax) l.push(`Vitesse maximale : ${a.vmax} km/h`);
  if (a?.puissance) {
    l.push(`Puissance maximale ${a.max} W, travail ${a.kj} kJ, variabilité ${a.vi}${a.if ? `, intensité ${Math.round(a.if * 100)} % de FTP` : ""}`);
    l.push(`Première moitié ${a.moitie1} W, deuxième moitié ${a.moitie2} W`);
    if (a.zones) l.push("Temps par zone : " + a.zones.map((s: number, i: number) => `Z${i + 1} ${court(s)}`).join(", "));
    l.push("Meilleurs efforts : " + Object.entries(a.best).map(([s, w]) => `${court(+s)} ${w} W`).join(", "));
  }
  if (a?.blocs) {
    const b = [];
    for (let i = 0; i < a.blocs.length; i += 2) b.push(`${a.blocs[i]}s@${a.puissance ? a.blocs[i + 1] + "W" : a.blocs[i + 1] / 10 + "km/h"}`);
    l.push("Déroulé résumé : " + b.join(" "));
  }
  if (a?.tours?.length > 1) l.push("Tours : " + a.tours.slice(0, 12).map((t: { s: number; km: number; w: number | null }, i: number) => `${i + 1}) ${t.km} km en ${court(t.s)}${t.w ? ` à ${t.w} W` : ""}`).join(" ; "));
  if (!a) l.push(r.detail_etat === "attente" ? "Analyse détaillée pas encore disponible." : "Pas de fichier détaillé pour cette sortie.");
  return l.join("\n");
}

export async function donnees(sb: SupabaseClient, conversation: string | null): Promise<string | null> {
  const auj = aujourdhui();
  const [fiche, sorties, prevues, props] = await Promise.all([
    sb.from("sportifs").select("ftp,contenu,infos,memoire,coach_id").maybeSingle(),
    sb.from("sorties").select("d,sport,source,km,duree_s,deplus,w_moy,w_norm,note,tss:detail->tss,np:detail->np")
      .gte("d", plus(auj, -56)).order("d", { ascending: false }).order("debut", { ascending: false }).limit(200),
    sb.from("prevues").select("d,sport,titre,detail,blocs,origine").eq("masquee", false).gte("d", plus(auj, -7)).lte("d", plus(auj, 21)).order("d").order("id"),
    conversation
      ? sb.from("messages").select("proposition,acceptee").eq("conversation_id", conversation).not("proposition", "is", null).order("id", { ascending: false }).limit(1)
      : Promise.resolve({ data: [], error: null }),
  ]);
  if (fiche.error || sorties.error || prevues.error || props.error) throw new Error("lecture des données impossible");
  if (!fiche.data) return null;
  const f = fiche.data.ftp, c = fiche.data.contenu ?? {}, l: string[] = [`Aujourd'hui : ${jourLong(auj)} ${auj}`];
  // Les IA se trompent souvent de jour de la semaine : on leur donne le calendrier.
  const lundi1 = plus(auj, 7 - (new Date(auj + "T12:00Z").getUTCDay() + 6) % 7);
  l.push("Calendrier : " + Array.from({ length: 21 }, (_, n) => plus(auj, n)).map((d) => (d === lundi1 ? "[semaine prochaine] " : d === plus(lundi1, 7) ? "[semaine suivante] " : "") + `${jourLong(d).slice(0, 3)} ${d.slice(5)}`).join(", "));

  if (f) l.push(`FTP vélo : ${f} W. Zones de puissance : ` + BORNES.map((b, i) => `Z${i + 1} jusqu'à ${Math.round(b * f)} W`).join(", ") + ", Z7 au-delà. Charge = TSS.");
  for (const k of ["profil", "objectifs"]) {
    const p = c[k];
    if (!p) continue;
    // deno-lint-ignore no-explicit-any
    l.push(`\n${p.titre} :\n` + (p.blocs ?? []).map((b: any) => b.h2 ? `${b.h2} :` : b.info ? `- ${b.info}` : b.grand ? `- ${b.grand} : ${b.valeur}` : `- ${b.t}${b.s ? ` : ${b.s}` : ""}`).join("\n") + (p.note ? `\n${p.note}` : ""));
  }
  const i = fiche.data.infos ?? {};
  const dit = [["Objectif", i.objectif], ["Temps disponible", i.heures], ["Expérience", i.experience], ["Contraintes et blessures", i.contraintes]].filter(([, v]) => v).map(([k, v]) => `- ${k} : ${coupe(String(v), 400)}`);
  // Les faits les plus récents d'abord, dans la place disponible.
  let place = 1400;
  const retenus = [...(fiche.data.memoire ?? []) as string[]].reverse().filter((x) => (place -= x.length) > 0).reverse();
  l.push("\nCe que la personne a dit d'elle (à respecter dans chaque plan) :\n" + ([...dit, ...retenus.map((x) => `- ${x}`)].join("\n") || "Rien pour le moment."));
  if (fiche.data.coach_id || prevues.data.some((s) => s.origine === "nolio")) l.push("Elle a un coach, qui voit son plan et ses sorties.");
  l.push("\nPlan (séances prévues) :\n" + (prevues.data.map((s) => "- " + seanceTexte(s as Seance)).join("\n") || "Rien de prévu."));

  // Une saisie manuelle déjà présente avec son fichier ne compte qu'une fois.
  const g = sorties.data.filter((r) => r.source !== "manuel");
  const liste = sorties.data.filter((r) => r.source !== "manuel" || !g.some((x) => x.d === r.d && x.sport === r.sport && Math.abs(x.km - r.km) <= Math.max(0.5, r.km * 0.05)));
  const sem = new Map<string, { s: number; tss: number; n: number; trou: boolean }>();
  for (const r of liste) {
    const lundi = plus(r.d, -((new Date(r.d + "T12:00Z").getUTCDay() + 6) % 7)), t = sem.get(lundi) ?? { s: 0, tss: 0, n: 0, trou: false };
    t.s += r.duree_s; t.tss += Number(r.tss ?? 0); t.n++; t.trou ||= r.sport === "Vélo" && r.tss == null; sem.set(lundi, t);
  }
  l.push("\nTotaux par semaine (lundi) :\n" + ([...sem].map(([d, t]) => `- ${d} : ${t.n} sorties, ${duree(t.s)}, charge ${t.tss || "inconnue"}${t.tss && t.trou ? " (incomplète, des sorties ne sont pas encore analysées)" : ""}`).join("\n") || "Aucune sortie."));
  const recentes = liste.filter((r) => r.d >= plus(auj, -28)).slice(0, 25);
  l.push("\nSorties des 4 dernières semaines :\n" + (recentes.map((r) => "- " + sortieLigne(r)).join("\n") || "Aucune sortie enregistrée."));

  if (props.data?.length) l.push("\nDernière proposition affichée dans cette conversation :\n" + props.data.map((p) => `- ${p.acceptee ? "acceptée" : "pas acceptée"} : ` + (p.proposition as Seance[]).map(seanceTexte).join(" | ")).join("\n"));
  return l.join("\n");
}

// « corriger » : dernier essai, on répare ce qui peut l'être au lieu de refuser.
export function verifierSeances(x: unknown, corriger = false): Seance[] {
  const l = (x as { seances?: unknown })?.seances, auj = aujourdhui();
  if (!Array.isArray(l) || !l.length || l.length > 40) throw new Error("« seances » doit contenir de 1 à 40 séances");
  const bonnes = l.map((s, i) => {
    const faux = (m: string) => new Error(`séance ${i + 1} : ${m}`);
    if (typeof s?.d !== "string" || !/^\d{4}-\d\d-\d\d$/.test(s.d) || isNaN(Date.parse(s.d)) || new Date(s.d + "T12:00Z").toISOString().slice(0, 10) !== s.d) throw faux("date invalide, attendu AAAA-MM-JJ");
    const voulu = JOURS.findIndex((j) => typeof s.jour === "string" && s.jour.trim().toLowerCase().startsWith(j));
    // Le jour cité fait foi : la date de ce jour-là la plus proche.
    if (corriger && voulu >= 0) s.d = plus(s.d, (voulu - new Date(s.d + "T12:00Z").getUTCDay() + 10) % 7 - 3);
    if (corriger && s.d < auj) return null;
    if (s.d < auj || s.d > plus(auj, 200)) throw faux(`la date doit être entre ${auj} et ${plus(auj, 200)}`);
    const jour = jourLong(s.d);
    if (voulu >= 0 && !jour.startsWith(JOURS[voulu])) throw faux(`le ${s.d} est un ${jour}, pas un ${s.jour.trim().slice(0, 12)}. Choisis la bonne date dans le calendrier`);
    if (!SPORTS.includes(s.sport)) throw faux("sport inconnu");
    if (typeof s.titre !== "string" || !s.titre.trim() || s.titre.length > 120) throw faux("titre de 1 à 120 caractères");
    if (s.detail != null && (typeof s.detail !== "string" || s.detail.length > 1000)) throw faux("détail trop long");
    let blocs: Bloc[] | null = null;
    const bon = (b: Bloc) => typeof b?.min === "number" && b.min > 0 && b.min <= 600 && Number.isInteger(b.z) && b.z >= 1 && b.z <= 7;
    if (Array.isArray(s.blocs) && s.blocs.length && !(corriger && !s.blocs.every(bon))) {
      if (s.blocs.length > 80) throw faux("80 blocs au maximum");
      blocs = s.blocs.map((b: Bloc) => {
        if (!bon(b)) throw faux("bloc invalide (min > 0, z de 1 à 7)");
        return { min: b.min, z: b.z };
      });
    }
    return { d: s.d, sport: s.sport, titre: s.titre.trim(), detail: (s.detail ?? "").trim(), blocs };
  }).filter((s) => s !== null).sort((a, b) => a.d < b.d ? -1 : a.d > b.d ? 1 : 0);
  if (!bonnes.length) throw new Error("aucune séance à venir");
  return bonnes;
}
