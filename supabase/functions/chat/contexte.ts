// Ce que l'assistant sait : les données de la personne connectée ou, pour un coach, celles
// d'un de ses athlètes. Toujours lues avec la session de la personne connectée. Ni fréquence cardiaque ni poids.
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

// Disponibilité d'un jour : 0 = aucune, 600 = sans limite.
export const dispoTexte = (m: number) => m === 0 ? "PAS DISPO" : m >= 600 ? "sans limite" : m < 60 ? `${m} min` : `${Math.floor(m / 60)} h${m % 60 ? " " + String(m % 60).padStart(2, "0") : ""}`;

const coupe = (t: string, n: number) => t.length > n ? t.slice(0, n) + " […]" : t;

// Déroulé en une ligne, « 15Z2 5x(3Z5 2Z1) 10Z1 » : plus court et plus sûr à écrire qu'une liste d'intervalles.
export function versDeroule(b: Bloc[]): string {
  const l: string[] = [], u = (x: Bloc) => `${x.min}Z${x.z}`, eg = (i: number, j: number) => b[i] && b[j] && u(b[i]) === u(b[j]);
  for (let i = 0; i < b.length;) {
    let n = 1;
    if (b[i + 1]) while (eg(i, i + 2 * n) && eg(i + 1, i + 1 + 2 * n)) n++;
    if (n > 1) l.push(`${n}x(${u(b[i])} ${u(b[i + 1])})`), i += 2 * n;
    else l.push(u(b[i++]));
  }
  return l.join(" ");
}
export function lireDeroule(t: string): Bloc[] {
  // Virgule décimale (« 1,5Z5 ») ou simple séparateur (« 15Z2,10Z1 »).
  const s = t.replace(/(?<![Zz\d.])(\d+),(\d+)\s*(?=[Zz])/g, "$1.$2").replace(/[×*]/g, "x").replace(/(\d)\s*(?:minutes?|min|mn|['’′])/gi, "$1").trim();
  const re = /\s*(?:(\d+)\s*x\s*\(([^()]*)\)|(?:(\d+)\s*x\s*)?(\d+(?:\.\d+)?)\s*(?:en\s*)?Z([1-7]))[\s,;+/-]*/iy, l: Bloc[] = [];
  while (re.lastIndex < s.length) {
    const i = re.lastIndex, m = re.exec(s);
    if (!m) throw new Error(`déroulé illisible à « ${s.slice(i, i + 20)} », attendu par exemple 15Z2 5x(3Z5 2Z1) 10Z1`);
    const n = Number(m[1] ?? m[3] ?? 1), x = m[2] !== undefined ? lireDeroule(m[2]) : [{ min: Number(m[4]), z: Number(m[5]) }];
    if (n < 1 || l.length + n * x.length > 80) throw new Error("80 blocs au maximum");
    for (let k = 0; k < n; k++) l.push(...x.map((b) => ({ ...b })));
  }
  if (l.some((b) => !(b.min > 0 && b.min <= 600))) throw new Error("un bloc dure de 0.1 à 600 minutes");
  return l;
}

// L'IA répète parfois le déroulé dans les consignes, avec des durées qui ne collent pas. Il est déjà affiché : ces phrases sont retirées, sauf si elles disent autre chose (watts, cadence, pente, allure…).
export const sansDeroule = (t: string) => t.trim().split(/(?<=[.!?;])\s+/).filter((p) =>
  !(/\d\s*(?:min|mn|s\b|x|×|h\b)/i.test(p) && /\bz(?:one)?\s?[1-7]|échauffement|retour au calme|récup/i.test(p)) || /\d\s*w\b|watt|tr\/min|rpm|cadence|%|pente|côte|montée|allure|\/km|sensation|assis|danseuse|souple/i.test(p)).join(" ");

// Test FTP : toujours le même protocole, écrit ici et pas par l'IA. Les efforts longs sont « libres » dans le fichier home trainer.
export const estTest = (s: { sport?: string; titre?: unknown }) => s?.sport === "Vélo" && typeof s.titre === "string" && /\btest\b/i.test(s.titre) && /\bftp\b/i.test(s.titre);
const TEST = { duree_min: 60, deroule: "12Z2 3x(1Z4 1Z1) 2Z2 5Z5 7Z1 20Z4 8Z1", detail: `But : mesurer ta FTP, la puissance que tu peux tenir environ une heure. Elle règle toutes tes zones.
Viens en forme, bois, et mets un ventilateur.
D'abord 5 min très fort pour fatiguer les jambes, puis 7 min tranquille.
Ensuite le vrai test : 20 min à fond, le plus régulier possible. Pars un peu en dessous de ce que tu penses tenir, et donne tout dans les 5 dernières minutes.
Après, note ici ta puissance moyenne des 20 min : Carnet calcule ta FTP et tes zones.
Douleur ou malaise : tu arrêtes.` };

export function seanceTexte(s: Seance & { origine?: string }, max = 260) {
  const min = s.blocs?.reduce((a, b) => a + b.min, 0);
  return `${s.d} (${jourLong(s.d)}) ${s.sport} : ${s.titre}${s.origine === "coach" || s.origine === "nolio" ? " (donnée par son coach)" : ""}${s.detail && max ? ` — ${coupe(s.detail.replace(/\s*\n\s*/g, " / "), max)}` : ""}${min ? ` ; ${duree(min * 60)}, déroulé ${versDeroule(s.blocs!)}` : ""}`;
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

// moyenne : secondes par semaine sur 4 semaines ; longues : plus longue sortie récente par sport.
export type Lu = { texte: string; suivi: boolean; dispos: Map<string, number>; moyenne: number; longues: Map<string, number>; douleur: boolean; ftp: number | null; testPrevu: boolean };

export async function donnees(sb: SupabaseClient, conversation: string | null, athlete: string | null = null): Promise<Lu | null> {
  const auj = aujourdhui(), lire = (t: string, c: string) => athlete ? sb.rpc("athlete_" + t, { p: athlete }).select(c) : sb.from(t).select(c);
  const [fiche, sorties, prevues, props, suivi, dispos, retours, regl] = await Promise.all([
    athlete ? sb.rpc("athlete_fiche", { p: athlete }).maybeSingle() : sb.from("sportifs").select("prenom,ftp,ftp_le,contenu,infos,memoire,coach_id").maybeSingle(),
    lire("sorties", "d,debut,sport,source,km,duree_s,deplus,w_moy,w_norm,note,tss:detail->tss,np:detail->np").eq("cachee", false)
      .gte("d", plus(auj, -56)).order("d", { ascending: false }).order("debut", { ascending: false }).limit(200),
    lire("prevues", "id,d,sport,titre,detail,blocs,origine").eq("masquee", false).gte("d", plus(auj, -7)).lte("d", plus(auj, athlete ? 42 : 21)).order("d").order("id"),
    conversation
      ? sb.from("messages").select("proposition,acceptee").eq("conversation_id", conversation).not("proposition", "is", null).order("id", { ascending: false }).limit(1)
      : Promise.resolve({ data: [], error: null }),
    athlete ? sb.from("suivis").select("memoire").eq("athlete_id", athlete).maybeSingle() : Promise.resolve({ data: null, error: null }),
    lire("dispos", "d,minutes").gte("d", auj).lte("d", plus(auj, 42)),
    lire("retours", "d,ressenti,texte").gte("d", plus(auj, -21)).order("d", { ascending: false }).limit(12),
    // Les préférences de la personne qui parle (la base ne montre que sa propre fiche).
    sb.from("sportifs").select("reglages").maybeSingle(),
  ]);
  if (fiche.error || sorties.error || prevues.error || props.error || suivi.error || dispos.error || retours.error) throw new Error("lecture des données impossible");
  if (!fiche.data) return null;
  const estSuivi = !athlete && !!fiche.data.coach_id;
  const libre = new Map<string, number>((dispos.data as { d: string; minutes: number }[]).map((x) => [x.d, x.minutes]));
  const f = fiche.data.ftp, c = fiche.data.contenu ?? {}, l: string[] = [`Aujourd'hui : ${jourLong(auj)} ${auj}. Demain : ${jourLong(plus(auj, 1))} ${plus(auj, 1)}`];
  if (athlete || estSuivi) l.push(`${athlete ? "Athlète" : "Prénom de la personne"} : ${fiche.data.prenom ?? "sans prénom"}`);
  // Les IA se trompent souvent de jour de la semaine : on leur donne le calendrier.
  const lundi1 = plus(auj, 7 - (new Date(auj + "T12:00Z").getUTCDay() + 6) % 7);
  l.push("Calendrier" + (athlete || estSuivi ? libre.size ? " (entre parenthèses, la disponibilité donnée par l'athlète ; sans parenthèses : pas dit)" : " (disponibilités : pas encore données par l'athlète)" : "") + " : " + Array.from({ length: athlete ? 35 : 21 }, (_, n) => plus(auj, n)).map((d) => (d === lundi1 ? "[semaine prochaine] " : d === plus(lundi1, 7) ? "[semaine suivante] " : "") + `${jourLong(d).slice(0, 3)} ${d.slice(5)}${libre.has(d) ? ` (${dispoTexte(libre.get(d)!)})` : ""}`).join(", "));

  const testPrevu = (prevues.data as Seance[]).find((s) => s.d >= auj && estTest(s)), age = fiche.data.ftp_le ? Math.round((Date.parse(auj) - Date.parse(fiche.data.ftp_le)) / 864e5) : null;
  if (!f && athlete) l.push("FTP vélo : INCONNUE" + (testPrevu ? `, test prévu le ${testPrevu.d}.` : ", aucun test prévu."));
  if (f) l.push(`FTP vélo : ${f} W${age === null ? "" : ` (mesurée le ${fiche.data.ftp_le}${age > 60 ? ", ancienne : un nouveau test serait utile" : ""})`}. Zones de puissance : ` + BORNES.map((b, i) => `Z${i + 1} jusqu'à ${Math.round(b * f)} W`).join(", ") + ", Z7 au-delà. Charge = TSS.");
  for (const k of ["profil", "objectifs"]) {
    const p = c[k];
    if (!p) continue;
    // deno-lint-ignore no-explicit-any
    l.push(`\n${p.titre} :\n` + (p.blocs ?? []).map((b: any) => b.h2 ? `${b.h2} :` : b.info ? `- ${b.info}` : b.grand ? `- ${b.grand} : ${b.valeur}` : `- ${b.t}${b.s ? ` : ${b.s}` : ""}`).join("\n") + (p.note ? `\n${p.note}` : ""));
  }
  const reg = regl.data?.reglages ?? {};
  if (typeof reg.consignes === "string" && reg.consignes.trim()) l.push("\nConsignes données par la personne qui te parle, à suivre tant qu'elles ne contredisent pas tes règles : " + coupe(reg.consignes, 600));
  if (reg.unites === "imperial") l.push("Donne-lui les distances en miles et les dénivelés en pieds.");
  const i = fiche.data.infos ?? {};
  const dit = [["Objectif", i.objectif], ["Temps disponible", i.heures], ["Expérience", i.experience], ["Contraintes et blessures", i.contraintes]].filter(([, v]) => v).map(([k, v]) => `- ${k} : ${coupe(String(v), 400)}`);
  // Les faits les plus récents d'abord, dans la place disponible.
  let place = 1400;
  const retenus = [...((athlete ? suivi.data?.memoire : fiche.data.memoire) ?? []) as string[]].reverse().filter((x) => (place -= x.length) > 0).reverse();
  l.push((athlete ? "\nSon profil, et ce que le coach t'a dit (à respecter dans chaque plan) :\n" : "\nCe que la personne a dit d'elle (à respecter dans chaque plan) :\n") + ([...dit, ...retenus.map((x) => `- ${x}`)].join("\n") || (athlete ? (libre.size ? "Rien : son objectif est INCONNU. Si le coach demande un plan complet, réponds seulement par cette question, en une phrase." : "Rien : son objectif et ses jours disponibles sont INCONNUS. Si le coach demande un plan complet, réponds seulement par ces deux questions, en deux phrases.") : "Rien pour le moment.")));
  if (!athlete && (fiche.data.coach_id || prevues.data.some((s) => s.origine === "nolio"))) l.push("Elle a un coach, qui voit son plan et ses sorties.");
  if (athlete || estSuivi) l.push((athlete ? "\nRetours de l'athlète, résumés pour le coach :\n" : "\nDéjà transmis à son coach :\n") + (retours.data.map((r) => `- ${r.d} (${jourLong(r.d)}) ${r.ressenti} : ${coupe(r.texte, 300)}`).join("\n") || "Rien."));
  l.push("\nPlan (séances prévues) :\n" + ((prevues.data as Seance[]).map((s) => "- " + seanceTexte(s, !athlete ? 260 : s.d < auj || s.d > plus(auj, 10) ? 0 : 120)).join("\n") || "Rien de prévu."));

  // Les IA se trompent aussi de « prochaine séance » : on la leur donne.
  if (!athlete) {
    const faits = new Set(sorties.data.map((r) => r.d + r.sport)), p = (prevues.data as Seance[]).find((s) => s.d >= auj && s.sport !== "Repos" && !faits.has(s.d + s.sport));
    l.push("\nProchaine séance : " + (p ? `${p.d === auj ? "aujourd'hui" : p.d === plus(auj, 1) ? "demain" : new Date(p.d + "T12:00Z").toLocaleDateString("fr-BE", { weekday: "long", day: "numeric", month: "long", timeZone: "UTC" })}, ${seanceTexte(p, 0)}` : "aucune de prévue."));
  }

  // Une saisie manuelle déjà présente avec son fichier ne compte qu'une fois.
  const g = sorties.data.filter((r) => r.source !== "manuel");
  const liste = sorties.data.filter((r) => r.source !== "manuel" || !g.some((x) => x.d === r.d && x.sport === r.sport && Math.abs(x.km - r.km) <= Math.max(0.5, r.km * 0.05)));
  const sem = new Map<string, { s: number; tss: number; n: number; trou: boolean }>();
  for (const r of liste) {
    const lundi = plus(r.d, -((new Date(r.d + "T12:00Z").getUTCDay() + 6) % 7)), t = sem.get(lundi) ?? { s: 0, tss: 0, n: 0, trou: false };
    t.s += r.duree_s; t.tss += Number(r.tss ?? 0); t.n++; t.trou ||= r.sport === "Vélo" && r.tss == null; sem.set(lundi, t);
  }
  l.push("\nTotaux par semaine (lundi) :\n" + ([...sem].map(([d, t]) => `- ${d}${plus(d, 7) > auj ? " (en cours)" : ""} : ${t.n} sorties, ${duree(t.s)}, charge ${t.tss || "inconnue"}${t.tss && t.trou ? " (incomplète, des sorties ne sont pas encore analysées)" : ""}`).join("\n") || "Aucune sortie."));
  const lundi0 = plus(lundi1, -7), quatre = [...sem].filter(([d]) => d < lundi0 && d >= plus(lundi0, -28)).reduce((a, [, t]) => a + t.s, 0) / 4;
  if (athlete && quatre) l.push(`Moyenne des 4 dernières semaines complètes : ${duree(quatre)} par semaine. Pars de là.`);
  const longues = new Map<string, number>();
  for (const r of liste) longues.set(r.sport, Math.max(longues.get(r.sport) ?? 0, r.duree_s));
  const mal = /douleur|douloureu|bless|\bmal (au|à la|aux|à l)/i, avant = plus(auj, -14);
  const douleur = retours.data.some((r) => r.d >= avant && (r.ressenti === "douleur" || mal.test(r.texte))) || liste.some((r) => r.d >= avant && mal.test(r.note ?? ""));
  const recentes = liste.filter((r) => r.d >= plus(auj, -28)).slice(0, athlete ? 18 : 25);
  l.push("\nSorties des 4 dernières semaines :\n" + (recentes.map((r) => "- " + sortieLigne(r)).join("\n") || "Aucune sortie enregistrée."));

  if (props.data?.length) l.push("\nDernière proposition affichée dans cette conversation :\n" + props.data.map((p) => p.acceptee ? "- acceptée : elle est dans le plan" : "- pas acceptée : " + (p.proposition as Seance[]).map((s) => seanceTexte(s)).join(" | ")).join("\n"));
  return { texte: l.join("\n"), suivi: estSuivi, dispos: libre, moyenne: quatre, longues, douleur, ftp: f ?? null, testPrevu: !!testPrevu };
}

// Ce qu'un coach relirait à deux fois : hors disponibilités, volume ou séance qui montent trop vite, intensité malgré une douleur.
export function aRevoir(l: Seance[], lu: Lu, aujourdhuiVoulu = true): string[] {
  const min = (s: Seance) => s.blocs?.reduce((a, b) => a + b.min, 0) ?? 0, nom = (s: Seance) => `${s.titre} le ${jourLong(s.d)} ${s.d}`, r: string[] = [], sem = new Map<string, number>(), dures = new Map<string, string[]>();
  for (const s of l) {
    const m = lu.dispos.get(s.d), t = min(s), longue = (lu.longues.get(s.sport) ?? 0) / 60, lundi = plus(s.d, -((new Date(s.d + "T12:00Z").getUTCDay() + 6) % 7));
    if (s.sport === "Repos") continue;
    sem.set(lundi, (sem.get(lundi) ?? 0) + t);
    if (!aujourdhuiVoulu && s.d === aujourdhui()) r.push(`${nom(s)} : c'est aujourd'hui, commence demain au plus tôt`);
    if ((s.blocs ?? []).reduce((a, b) => a + (b.z >= 4 ? b.min : 0), 0) >= 8) dures.set(lundi, [...(dures.get(lundi) ?? []), s.d]);
    if (m !== undefined && (m === 0 || t > m * 1.05)) r.push(`${nom(s)} : disponibilité ce jour-là, ${dispoTexte(m)}`);
    if (longue && !estTest(s) && t > Math.max(longue * 1.25, longue + 15, 45)) r.push(`${nom(s)} : ${duree(t * 60)}, alors que sa plus longue sortie récente en ${s.sport} fait ${duree(longue * 60)}`);
    if (lu.douleur && s.sport === "Course" && s.blocs?.some((b) => b.z >= 4)) r.push(`${nom(s)} : intensité en course alors qu'une douleur est notée`);
  }
  for (const [d, j] of dures) if (new Set(j).size > 2) r.push(`semaine du ${d} : ${new Set(j).size} jours durs, deux au plus`);
  const durs = new Set([...dures.values()].flat());
  for (const d of durs) if (durs.has(plus(d, 1))) r.push(`${d} et ${plus(d, 1)} : deux jours durs de suite`);
  if (lu.moyenne > 3600) for (const [d, t] of sem) if (t * 60 > lu.moyenne * 1.25) r.push(`semaine du ${d} : ${duree(t * 60)} au total pour ${duree(lu.moyenne)} par semaine en moyenne`);
  return r;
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
    if (estTest(s)) Object.assign(s, TEST, { titre: /\bht\b|trainer/i.test(s.titre) ? "Test FTP HT" : "Test FTP", blocs: undefined });
    let blocs: Bloc[] | null = null;
    if (typeof s.deroule === "string" && s.deroule.trim()) {
      try { s.blocs = lireDeroule(s.deroule); } catch (e) { if (!corriger) throw faux((e as Error).message); }
    }
    const bon = (b: Bloc) => typeof b?.min === "number" && b.min > 0 && b.min <= 600 && Number.isInteger(b.z) && b.z >= 1 && b.z <= 7;
    if (Array.isArray(s.blocs) && s.blocs.length && !(corriger && !s.blocs.every(bon))) {
      if (s.blocs.length > 80) throw faux("80 blocs au maximum");
      blocs = s.blocs.map((b: Bloc) => {
        if (!bon(b)) throw faux("bloc invalide (min > 0, z de 1 à 7)");
        return { min: b.min, z: b.z };
      });
    }
    // L'IA additionne parfois les efforts en plus de la durée voulue.
    const total = blocs?.reduce((a, b) => a + b.min, 0), voulue = Number(s.duree_min);
    if (!corriger && total && voulue > 0 && Math.abs(total - voulue) > Math.max(2, voulue * 0.04)) throw faux(`le déroulé fait ${total} min au lieu de ${voulue} min. Ajuste la partie facile pour arriver à ${voulue} min, efforts compris`);
    return { d: s.d, sport: s.sport, titre: s.titre.trim(), detail: blocs && !estTest(s) ? sansDeroule(s.detail ?? "") : (s.detail ?? "").trim(), blocs };
  }).filter((s) => s !== null).sort((a, b) => a.d < b.d ? -1 : a.d > b.d ? 1 : 0);
  if (!bonnes.length) throw new Error("aucune séance à venir");
  return bonnes;
}
