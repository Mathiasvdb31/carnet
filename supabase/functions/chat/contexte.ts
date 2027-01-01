// Ce que l'assistant sait : les données de la personne connectée ou, pour un coach, celles
// d'un de ses athlètes. Toujours lues avec la session de la personne connectée. Ni fréquence cardiaque ni poids.
import type { SupabaseClient } from "npm:@supabase/supabase-js@2";

import { aujourdhui, dateDans, enClair, JOURS, jourLong, lundiDe, plus } from "./dates.ts";
import { allure, type Bloc, construire, effort, estDure, etapeMarche, MODELES, NIVEAUX, type Niveau, reperesCourse, total, zoneVelo } from "./seances.ts";
import { type Athlete, type Cadre, cibleDe, type Epreuve, type Passe, type Seance } from "./semaines.ts";
export type { Bloc, Seance };
export const SPORTS = ["Vélo", "Course", "Natation", "Marche", "Musculation", "Repos", "Autre"];

const BORNES = [0.55, 0.75, 0.9, 1.05, 1.2, 1.5];
const duree = (s: number) => { const m = Math.round(s / 60); return m < 60 ? `${m} min` : `${Math.floor(m / 60)} h ${String(m % 60).padStart(2, "0")}`; };
const court = (s: number) => s < 60 ? `${s} s` : duree(s);

// Disponibilité d'un jour : 0 = aucune, 600 = sans limite.
export const dispoTexte = (m: number) => m === 0 ? "PAS DISPO" : m >= 600 ? "sans limite" : m < 60 ? `${m} min` : `${Math.floor(m / 60)} h${m % 60 ? " " + String(m % 60).padStart(2, "0") : ""}`;

const coupe = (t: string, n: number) => t.length > n ? t.slice(0, n) + " […]" : t;

// Déroulé en une ligne, « 15Z2 5x(3Z5 2Z1) 10Z1 » : plus court et plus sûr à écrire qu'une liste d'intervalles.
export function versDeroule(b: Bloc[]): string {
  const l: string[] = [], u = (x: Bloc) => `${x.min}Z${x.z}${x.p ? "@" + Math.round(x.p * 100) : ""}`, eg = (i: number, j: number) => b[i] && b[j] && u(b[i]) === u(b[j]);
  for (let i = 0; i < b.length;) {
    let n = 1;
    if (b[i + 1] && !eg(i, i + 1)) while (eg(i, i + 2 * n) && eg(i + 1, i + 1 + 2 * n)) n++;
    if (n > 1) l.push(`${n}x(${u(b[i])} ${u(b[i + 1])})`), i += 2 * n;
    else l.push(u(b[i++]));
  }
  return l.join(" ");
}
// « 20Z4 », « 20Z4@98 » (98 % du seuil) ou « 20@250W » (watts dictés, vélo seulement).
export function lireDeroule(t: string, ftp: number | null = null): Bloc[] {
  // Virgule décimale (« 1,5Z5 ») ou simple séparateur (« 15Z2,10Z1 »).
  const s = t.replace(/(?<![Zz\d.])(\d+),(\d+)\s*(?=[Zz])/g, "$1.$2").replace(/[×*]/g, "x").replace(/(\d)\s*(?:minutes?|min|mn|['’′])/gi, "$1").trim();
  const re = /\s*(?:(\d+)\s*x\s*\(([^()]*)\)|(?:(\d+)\s*x\s*)?(\d+(?:\.\d+)?)\s*(?:(?:en\s*)?Z([1-7])\s*(?:@\s*(\d{2,3})\s*(W|%)?)?|@\s*(\d{2,4})\s*W))[\s,;+/-]*/iy, l: Bloc[] = [];
  while (re.lastIndex < s.length) {
    const i = re.lastIndex, m = re.exec(s);
    if (!m) throw new Error(`déroulé illisible à « ${s.slice(i, i + 20)} », attendu par exemple 15Z2 5x(3Z5 2Z1) 10Z1`);
    const n = Number(m[1] ?? m[3] ?? 1), w = m[8] ?? (/w/i.test(m[7] ?? "") ? m[6] : undefined);
    if (w && !ftp) throw new Error("watts sans FTP connue : écris les zones, par exemple 20Z4");
    const p = w ? Number(w) / ftp! : m[6] ? Number(m[6]) / 100 : undefined, x: Bloc[] = m[2] !== undefined ? lireDeroule(m[2], ftp) : [{ min: Number(m[4]), z: w ? zoneVelo(p!) : Number(m[5]), ...(p && p >= 0.3 && p <= 3 ? { p: +p.toFixed(3) } : {}) }];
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

// Pour préparer un plan : l'essentiel en une ligne courte.
const seanceCourte = (s: Seance & { origine?: string }) => `${s.d} (${jourLong(s.d).slice(0, 3)}) ${s.sport} : ${s.titre}${s.blocs ? `, ${Math.round(total(s.blocs))} min` : ""}${estDure(s) ? ", DUR" : ""}${s.modele ? ` [${s.modele}]` : ""}${s.origine === "nolio" ? " (d'un autre coach)" : s.origine === "moi" || s.origine === "chat" ? " (ajoutée par l'athlète)" : ""}`;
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

const virgule = (n: number, k = 1) => { const t = (+n).toFixed(k); return (k ? t.replace(/\.?0+$/, "") : t).replace(".", ","); };
const ecart = (a: number, b: number) => { const p = Math.round((a / b - 1) * 100); return `${p > 0 ? "+" : ""}${p} %`; };
// Trois relances ne font pas une série : même tri que dans l'appli.
// deno-lint-ignore no-explicit-any
const vraiesSeries = (l: any[] | undefined, ftp: number | null) => (l ?? []).filter((s) => s.tours || (s.ecart <= 5 && (s.n >= 6 || s.s >= (s.n > 2 ? 180 : 480)) && (s.s >= 20 || (ftp && s.w >= 1.5 * ftp))));

type Cote = { k: number; km: number; dplus: number; pente: number; s: number; w: number | null; cad: number | null; w1: number | null; w2: number | null };
// La lecture des chiffres est faite ici, pas par l'IA : elle se trompe sur ce que valent une intensité ou une baisse de puissance.
// deno-lint-ignore no-explicit-any
function constats(r: any, a: any, ftp: number | null, series: any[], co: Cote[], places: { rang: number; sur: number; x: Cote }[], forme: number | null): string {
  const l: string[] = [], bien: string[] = [], mieux: string[] = [], velo = r.sport === "Vélo", moy = (t: Cote[]) => Math.round(t.reduce((s, x) => s + x.w! * x.s, 0) / t.reduce((s, x) => s + x.s, 0));
  const i = velo ? a.if : null, min = r.duree_s / 60, z = velo && a.zones ? a.zones.map((s: number) => s / 60) : null, haut = z ? Math.round(z.slice(3).reduce((x: number, y: number) => x + y, 0)) : 0;
  if (i) l.push(`Type de sortie : ${series.length ? "séance de fractionné" : i < 0.55 ? "récupération, très facile" : i < 0.7 ? "endurance facile" : i < 0.78 ? co.length > 3 ? "endurance soutenue, avec du travail dans les côtes" : "endurance soutenue" : i < 0.88 ? "tempo, assez exigeante" : i < 0.97 ? "exigeante, proche du seuil" : "très dure, au niveau d'une course"} (${Math.round(i * 100)} % de FTP en moyenne pondérée${haut >= 3 ? `, dont ${haut} min au-dessus de 90 % de FTP` : ""}).`);
  for (const s of series) {
    const c = s.chute, w = ftp ? ` à ${Math.round(s.w / ftp * 100)} % de FTP` : "";
    l.push(`Série ${s.n} × ${court(s.s)}${w} : ${c >= 3 ? "la fin est plus forte que le début, il restait de la marge" : c >= -3 ? "très bien tenue du premier au dernier effort" : c >= -7 ? "petite baisse à la fin, normale quand la séance est bien dosée" : "grosse baisse à la fin, départ trop rapide ou cible trop haute ce jour-là"}.`);
    if (c >= -7) bien.push(c >= -3 ? "série tenue jusqu'au bout" : "série menée jusqu'au bout à la bonne intensité"); else if (c < -7) mieux.push("partir 3 à 5 % moins fort sur les deux premiers efforts pour tenir le dernier");
    if (s.ecart > 6 && c >= -7) mieux.push("rendre les efforts plus réguliers entre eux");
  }
  const m = co.filter((x) => x.w && x.s >= 90).sort((x, y) => x.k - y.k), longues = m.filter((x) => x.s >= 300 && x.w1 && x.w2);
  if (m.length > 1) {
    const w = moy(m);
    l.push(`En côte : ${m.length} montées de plus d'1 min 30, ${w} W en moyenne${ftp ? ` (${Math.round(w / ftp * 100)} % de FTP)` : ""}, ${Math.round(m.reduce((s, x) => s + x.s, 0) / 60)} min au total.`);
    if (m.length > 5) {
      const t = Math.floor(m.length / 3), d = moy(m.slice(0, t)), f = moy(m.slice(-t)), e = Math.round((f / d - 1) * 100);
      l.push(`Premières montées ${d} W, dernières ${f} W (${e > 0 ? "+" : ""}${e} %) : ${e > 4 ? "de plus en plus fort" : e >= -5 ? "même niveau du début à la fin" : "moins fort sur la fin"}.`);
      if (e >= -5) bien.push("même force dans les dernières côtes que dans les premières"); else if (e < -8) mieux.push("garder des forces pour les dernières côtes : premières montées un peu en dedans, et manger toutes les 30 min");
    }
    const faiblit = longues.filter((x) => x.w2! < x.w1! * 0.93), tient = longues.filter((x) => x.w2! >= x.w1! * 0.97);
    if (longues.length) l.push(`Gestion des ${longues.length} montées de plus de 5 min : ${faiblit.length ? `${faiblit.length} avec une fin plus faible que le début` : "aucune ne faiblit sur la fin"}.`);
    if (faiblit.length > 1 || faiblit.length === 1 && longues.length < 3) mieux.push("partir 10 à 15 W en dedans dans les longues montées, puis accélérer dans la deuxième moitié"); else if (tient.length > 1) bien.push("longues montées bien réparties");
    const lentes = m.filter((x) => velo && x.cad && x.cad < 68);
    if (lentes.length > m.length / 3) mieux.push("mouliner un peu plus en côte (75 tr/min ou plus), pour soulager les jambes");
  }
  const rec = places.filter((p) => p.sur > 2 && p.rang === 1), prs = places.filter((p) => p.sur > 5 && p.rang > 1 && p.rang <= Math.max(3, p.sur * 0.2));
  if (rec.length) { l.push(`Record de puissance sur ${rec.length === 1 ? "une côte déjà faite" : rec.length + " côtes déjà faites"} : ${rec.slice(0, 2).map((p) => `${virgule(p.x.km, 2)} km à ${virgule(p.x.pente)} %, ${p.x.w} W, ${p.sur} passages`).join(" ; ")}.`); bien.push("record de puissance dans une côte connue"); }
  else if (prs.length) l.push(`Parmi ses meilleurs passages : ${prs.slice(0, 2).map((p) => `${virgule(p.x.km, 2)} km à ${virgule(p.x.pente)} %, ${p.rang}e sur ${p.sur}`).join(" ; ")}.`);
  if (velo && a.heures?.length > 1 && !series.length) {
    const e = Math.round((a.heures.at(-1) / a.heures[0] - 1) * 100);
    l.push(`Heure par heure : ${a.heures[0]} W la première, ${a.heures.at(-1)} W la dernière (${e > 0 ? "+" : ""}${e} %), ${e >= -6 ? "puissance bien tenue" : "puissance en baisse"}.`);
    if (e >= -6 && min > 100) bien.push("puissance tenue jusqu'à la dernière heure"); else if (e < -12 && min > 120) mieux.push("mieux gérer la durée : départ plus calme et ravitaillement régulier");
  }
  if (velo && !series.length && i >= 0.76 && i < 0.88 && min < 150 && co.length < 4) mieux.push("choisir : une sortie facile reste sous 75 % de FTP, une séance dure va plus haut");
  if (forme !== null && forme <= -30) mieux.unshift("se reposer d'abord : la fatigue est très haute en ce moment, donc deux ou trois jours faciles avant la prochaine séance dure");
  return `Constats calculés par Carnet, dans l'ordre d'importance :\n${l.map((x) => "- " + x).join("\n") || "- Rien de particulier."}\n- Points forts : ${bien.join(" ; ") || "aucun relevé"}.\n- Conseil pour la suite : ${mieux[0] ?? "rien à corriger, continuer ainsi"}.`;
}

// Tout ce que Carnet a mesuré sur une sortie : l'IA commente, elle ne calcule pas.
export async function sortieDetail(sb: SupabaseClient, id: string, athlete: string | null = null, forme: number | null = null): Promise<string | null> {
  // deno-lint-ignore no-explicit-any
  const lire = (t: string, c: string): any => athlete ? sb.rpc("athlete_" + t, { p: athlete }).select(c) : sb.from(t).select(c);
  const { data: r } = await lire("sorties", "d,sport,nom,km,duree_s,deplus,w_moy,w_norm,note,detail,detail_etat").eq("id", id).maybeSingle();
  if (!r) return null;
  const a = r.detail, l = [sortieLigne({ ...r, np: a?.np, tss: a?.tss })], velo = r.sport === "Vélo", ftp: number | null = velo ? a?.ftp ?? null : null, pc = (w: number) => ftp ? ` (${Math.round(w / ftp * 100)} % FTP)` : "";
  if (r.nom) l.push(`Nom : ${r.nom}`);
  if (a?.cad) l.push(`Cadence moyenne : ${r.sport === "Course" ? a.cad * 2 + " pas/min" : a.cad + " tr/min"}`);
  if (a?.vmax) l.push(`Vitesse maximale : ${a.vmax} km/h`);
  if (a?.puissance) {
    l.push(`Puissance maximale ${a.max} W, travail ${a.kj} kJ${a.if ? `, intensité ${Math.round(a.if * 100)} % de FTP` : ""}`);
    l.push(`Première moitié ${a.moitie1} W, deuxième moitié ${a.moitie2} W`);
    if (a.heures?.length > 1) l.push("Watts moyens heure par heure : " + a.heures.map((w: number, i: number) => `${i + 1}) ${w}`).join(", "));
    if (a.zones) l.push("Temps par zone : " + a.zones.map((s: number, i: number) => `Z${i + 1} ${court(s)}`).join(", "));
    l.push("Meilleurs efforts : " + Object.entries(a.best).map(([s, w]) => `${court(+s)} ${w} W`).join(", "));
    const kj = Object.keys(a.apres ?? {}).map(Number).sort((x, y) => y - x).find((k) => a.apres[k][300]);
    if (kj && a.best?.[300] && a.apres[kj][300] >= a.best[300] * 0.85) l.push(`Tenue dans la durée : meilleur 5 min après ${kj} kJ de travail ${a.apres[kj][300]} W, contre ${a.best[300]} W au mieux (${ecart(a.apres[kj][300], a.best[300])})`);
  }
  // Course : kilomètre par kilomètre. Natation : les séries. Le cœur est dans une autre colonne, jamais lue ici.
  const k: number[] = a?.course?.kms ?? [];
  if (k.length >= 10) {
    const p: string[] = [];
    for (let i = 0; i < k.length && p.length < 30; i += 5) if (k[i] > 900) p.push(`${allure(Math.round(k[i + 1] / k[i] * 1000))}${k[i + 2] >= 5 || k[i + 3] >= 5 ? ` (${k[i + 2] >= k[i + 3] ? "+" + k[i + 2] : "-" + k[i + 3]} m)` : ""}`);
    if (p.length > 1) l.push(`Kilomètre par kilomètre, en min/km : ${p.join(", ")}`);
    if (r.deplus >= 20 && a.course.plat >= 1.01 && r.km > 0) l.push(`Allure ramenée à plat, estimée : ${allure(Math.round(r.duree_s / r.km / a.course.plat))}/km`);
  }
  if (a?.nage) {
    const n = a.nage, noms = ["crawl", "dos", "brasse", "papillon", "éducatifs", "nages mélangées", "4 nages"], g: { m: number; n: number; s: number[]; r: number[] }[] = [];
    for (let i = 0; i < n.series.length; i += 5) { const d = g.at(-1), [m, s, rep, , q] = n.series.slice(i, i + 5); if (d && d.m === m && d.n === q) { d.s.push(s); d.r.push(rep); } else g.push({ m, n: q, s: [s], r: [rep] }); }
    const mo = (x: number[]) => x.reduce((q, y) => q + y, 0) / x.length;
    l.push(`Bassin de ${virgule(n.bassin, 0)} m, ${n.n} longueurs, ${allure(Math.round(n.nage / (n.n * n.bassin) * 100))}/100 m en nageant, ${court(n.repos)} de repos${n.coups ? `, ${virgule(n.coups)} coups de bras par longueur, SWOLF ${n.swolf}` : ""}`);
    l.push("Séries nagées : " + g.slice(0, 20).map((x) => `${x.s.length > 1 ? x.s.length + " × " : ""}${x.m} m ${noms[x.n] ?? ""} en ${allure(Math.round(mo(x.s) / x.m * 100))}/100 m${mo(x.r) >= 1 ? `, repos ${Math.round(mo(x.r))} s` : ""}`).join(" ; "));
  }
  const series = vraiesSeries(a?.series, ftp);
  for (const s of series) {
    const course = !velo && s.v, v = (w: number) => course ? allure(Math.round(36000 / w)) + "/km" : w + " W", e: string[] = [];
    for (let i = 0; i < s.l.length && e.length < 20; i += 4) e.push(v(s.l[i + 2]));
    l.push(`Série repérée : ${s.n} × ${court(s.s)} à ${course ? allure(Math.round(3600 / s.v)) + "/km" : s.w + " W" + pc(s.w)}${s.rec ? `, récupération ${court(s.rec)}` : ""}${s.blocs?.length > 1 ? `, en ${s.blocs.length} blocs de ${s.blocs.join(", ")}` : ""} ; du premier au dernier effort ${s.chute > 0 ? "+" : ""}${virgule(s.chute)} %, irrégularité ${virgule(s.ecart)} %. Effort par effort : ${e.join(", ")}`);
  }
  const { data: co } = await lire("cotes", "montee_id,k,km,dplus,pente,s,w,cad,vam,w1,w2").eq("sortie_id", id);
  let places: { rang: number; sur: number; x: Cote }[] = [];
  if (co?.length) {
    // deno-lint-ignore no-explicit-any
    const grandes = [...co].sort((x: any, y: any) => y.dplus - x.dplus).slice(0, 7).sort((x: any, y: any) => x.k - y.k), ids = grandes.map((x: any) => x.montee_id);
    const [noms, tous] = await Promise.all([lire("montees", "id,nom").in("id", ids), lire("cotes", "montee_id,w").in("montee_id", ids).not("w", "is", null)]);
    // deno-lint-ignore no-explicit-any
    places = grandes.filter((x: any) => x.w).map((x: any) => { const g = (tous.data ?? []).filter((t: any) => t.montee_id === x.montee_id); return { rang: 1 + g.filter((t: any) => t.w > x.w).length, sur: g.length, x }; });
    // deno-lint-ignore no-explicit-any
    l.push(`Côtes (${co.length}${co.length > grandes.length ? `, les ${grandes.length} plus grosses ici` : ""}) :\n` + grandes.map((x: any) => {
      const nom = noms.data?.find((m: any) => m.id === x.montee_id)?.nom, g = (tous.data ?? []).filter((t: any) => t.montee_id === x.montee_id), rang = 1 + g.filter((t: any) => t.w > x.w).length;
      return `- ${nom ? nom + " : " : ""}km ${virgule(x.k, 0)}, ${virgule(x.km, 2)} km à ${virgule(x.pente)} %, ${x.dplus} m, ${Math.floor(x.s / 60)} min ${String(Math.round(x.s % 60)).padStart(2, "0")}${x.w ? `, ${x.w} W${pc(x.w)}` : ""}${x.cad && velo ? `, ${x.cad} tr/min` : ""}${x.w1 && x.w2 && x.s >= 300 ? `, ${x.w1} W puis ${x.w2} W` : ""}, ${x.vam} m/h${x.w && g.length > 1 ? `, ${rang}${rang === 1 ? "er" : "e"} sur ${g.length} passages en watts` : ""}`;
    }).join("\n"));
  }
  const PENTES = ["descente", "plat", "2 à 5 %", "5 à 8 %", "plus de 8 %"];
  if (a?.puissance && a.pentes?.length === 20 && co?.length) l.push("Selon la pente : " + PENTES.map((q, i) => a.pentes[4 * i] >= 120 ? `${q} ${a.pentes[4 * i + 1]} W${a.pentes[4 * i + 3] ? ` à ${velo ? a.pentes[4 * i + 3] + " tr/min" : a.pentes[4 * i + 3] * 2 + " pas/min"}` : ""}` : "").filter(Boolean).join(", "));
  if (a?.blocs && !series.length) {
    const b: string[] = [], pas = Math.max(1, Math.ceil(a.blocs.length / 2 / 40));
    for (let i = 0; i < a.blocs.length; i += 2 * pas) { let t = 0, w = 0; for (let j = i; j < Math.min(a.blocs.length, i + 2 * pas); j += 2) t += a.blocs[j], w += a.blocs[j] * a.blocs[j + 1]; b.push(`${t}s@${a.puissance ? Math.round(w / t) + "W" : virgule(w / t / 10) + "km/h"}`); }
    l.push("Déroulé résumé : " + b.join(" "));
  }
  if (a?.tours?.length > 1 && !series.length) l.push("Tours : " + a.tours.slice(0, 12).map((t: { s: number; km: number; w: number | null }, i: number) => `${i + 1}) ${t.km} km en ${court(t.s)}${t.w ? ` à ${t.w} W` : ""}`).join(" ; "));
  if (a) l.push(constats(r, a, ftp, series, co ?? [], places, forme));
  if (!a) l.push(r.detail_etat === "attente" ? "Analyse détaillée pas encore disponible." : "Pas de fichier détaillé pour cette sortie.");
  return l.join("\n");
}

// Au-delà, un changement ne cite que les jours concernés.
export const LONGUE = 5;
// moyenne : secondes par semaine sur 4 semaines ; longues : plus longue sortie récente par sport.
// proposition : celle qui attend encore une réponse ; aNoter : seuils dits au chat mais pas encore dans la fiche.
export type Lu = Athlete & { pratiques: string[]; texte: string; suivi: boolean; prenom: string | null; seuil: number | null; proposition: Seance[] | null; cadre: Cadre | null; memoire: string[]; methode: string; bilan: Bilan | null; aNoter: { ftp: number | null; seuil: number | null } };

// Prévu et fait, sur les 14 derniers jours.
export type Bilan = { prevues: number; faites: number; manquees: string[]; texte: string };
// deno-lint-ignore no-explicit-any
export function bilanDe(prevues: Seance[], sorties: any[], auj: string): Bilan | null {
  const l = prevues.filter((s) => s.d < auj && s.d >= plus(auj, -14) && s.sport !== "Repos" && s.sport !== "Musculation"), prises = new Set<unknown>(), manquees: string[] = [], ecarts: string[] = [];
  if (!l.length) return null;
  for (const s of l) {
    // Faite la veille ou le lendemain : elle compte.
    const r = [0, 1, -1].map((n) => sorties.find((x) => x.d === plus(s.d, n) && x.sport === s.sport && !prises.has(x))).find(Boolean), t = total(s.blocs);
    if (!r) { manquees.push(`${s.titre} (${jourLong(s.d)} ${Number(s.d.slice(8))})`); continue; }
    prises.add(r);
    const m = r.duree_s / 60;
    if (t && (m > t * 1.3 + 5 || m < t * 0.7 - 5)) ecarts.push(`${s.titre} (${jourLong(s.d)}) : ${duree(r.duree_s)} au lieu de ${duree(t * 60)}`);
  }
  const faites = l.length - manquees.length;
  return { prevues: l.length, faites, manquees, texte: `${faites} séance${faites > 1 ? "s" : ""} faite${faites > 1 ? "s" : ""} sur ${l.length} prévue${l.length > 1 ? "s" : ""}${manquees.length ? ` ; pas vue${manquees.length > 1 ? "s" : ""} : ${manquees.slice(0, 4).join(", ")}` : ""}${ecarts.length ? ` ; durée différente : ${ecarts.slice(0, 3).join(", ")}` : ""}` };
}

// Le niveau sert à doser les séances. Ce que dit le coach passe avant tout, puis l'indice le plus haut.
export function niveauDe(x: { ftp: number | null; seuil: number | null; infos: Record<string, unknown>; memoire: string[]; moyenne: number }): { niveau: Niveau; pourquoi: string } {
  const dit = [...x.memoire].reverse().map((m) => /niveau\s*:\s*(débutant|régulier|entraîné|haut niveau)/i.exec(m)?.[1].toLowerCase()).find(Boolean);
  if (dit) return { niveau: NIVEAUX.indexOf(dit) + 1 as Niveau, pourquoi: "dit par le coach" };
  const t = [x.infos.experience, x.infos.objectif, ...x.memoire].filter(Boolean).join(" ; "), i: [Niveau, string][] = [];
  if (/haut niveau|[ée]lite|\bpro\b|professionnel|championnat|tr[èe]s fort|semi-pro/i.test(t)) i.push([4, "décrit comme très fort"]);
  else if (/\bfort(e)?\b|confirm[ée]|comp[ée]tit|exp[ée]riment|bon niveau|entra[îi]n[ée]e?\b/i.test(t)) i.push([3, "décrit comme confirmé"]);
  const m = /marathon[^.;]{0,20}?(\d)\s?h\s?(\d\d)?|(\d)\s?h\s?(\d\d)?[^.;]{0,14}marathon/i.exec(t.replace(/semi.?marathon/gi, "semi"));
  if (m) { const min = Number(m[1] ?? m[3]) * 60 + Number(m[2] ?? m[4] ?? 0); if (min >= 120) i.push([min <= 170 ? 4 : min <= 200 ? 3 : min <= 240 ? 2 : 1, `marathon en ${allure(min).replace(":", " h ")}`]); }
  if (x.seuil) i.push([x.seuil <= 215 ? 4 : x.seuil <= 255 ? 3 : x.seuil <= 310 ? 2 : 1, `seuil à ${allure(x.seuil)} par km`]);
  if (x.ftp) i.push([x.ftp >= 310 ? 4 : x.ftp >= 240 ? 3 : x.ftp >= 170 ? 2 : 1, `FTP ${x.ftp} W`]);
  // Ce que la personne a fait avant Carnet : un repère seulement, les sorties enregistrées parlent mieux.
  const passe = x.infos.passe as Passe | undefined;
  if (passe && x.moyenne <= 1800) i.push(passe === "competition" ? [3, "a déjà fait de la compétition"] : passe === "regulier" ? [2, "fait du sport régulièrement"] : passe === "avant" ? [1, "reprend le sport"] : [1, "débute le sport"]);
  const h = heuresDe(x.infos.heures), v = x.moyenne > 1800 ? x.moyenne / 3600 : null;
  if (v) i.push([v >= 11 ? 4 : v >= 6.5 ? 3 : v >= 3 ? 2 : 1, `${Math.round(v)} h par semaine en moyenne`]);
  else if (h) i.push([h >= 13 ? 4 : h >= 8 ? 3 : h >= 4 ? 2 : 1, `${h} h par semaine`]);
  if (!i.length || /d[ée]butant|jamais (couru|roul)|reprise|reprend/i.test(t) && !i.some(([n]) => n > 2)) return { niveau: i.length || /d[ée]butant|reprise|reprend/i.test(t) ? 1 : 2, pourquoi: i.length ? "débute ou reprend" : "" };
  if ((passe === "jamais" || passe === "avant") && x.moyenne <= 1800 && !x.ftp && !x.seuil) return { niveau: 1, pourquoi: passe === "avant" ? "reprend le sport" : "débute le sport" };
  // Le meilleur indice, retenu entièrement s'il n'est pas seul de son avis.
  i.sort((a, b) => b[0] - a[0]);
  const niveau = (i.length > 1 && i[0][0] - i[1][0] > 1 ? i[0][0] - 1 : i[0][0]) as Niveau;
  return { niveau, pourquoi: i.filter(([n]) => n >= niveau).slice(0, 2).map(([, q]) => q).join(", ") };
}
export const heuresDe = (t: unknown): number | null => {
  const l = [...String(t ?? "").replace(/,/g, ".").matchAll(/(\d+(?:\.\d+)?)/g)].map((m) => Number(m[1])).slice(0, /\d\s*(h\s*)?(-|à|a)\s*\d/.test(String(t)) ? 2 : 1).filter((h) => h > 0 && h <= 35);
  return l.length ? l.reduce((a, b) => a + b, 0) / l.length : null;
};
export const lireAllure = (t: unknown): number | null => { const m = /(\d)\s?[:'’′.,h]\s?(\d\d)/.exec(String(t ?? "")), s = m ? Number(m[1]) * 60 + Number(m[2]) : 0; return m && Number(m[2]) < 60 && s >= 150 && s <= 540 ? s : null; };

export async function donnees(sb: SupabaseClient, conversation: string | null, athlete: string | null = null, sans: number[] = []): Promise<Lu | null> {
  const auj = aujourdhui(), lire = (t: string, c: string) => athlete ? sb.rpc("athlete_" + t, { p: athlete }).select(c) : sb.from(t).select(c);
  const [fiche, sorties, prevues, props, suivi, dispos, retours, regl] = await Promise.all([
    athlete ? sb.rpc("athlete_fiche", { p: athlete }).maybeSingle() : sb.from("sportifs").select("prenom,ftp,ftp_le,contenu,infos,memoire,coach_id").maybeSingle(),
    lire("sorties", "d,debut,sport,source,km,duree_s,deplus,w_moy,w_norm,note,tss:detail->tss,np:detail->np").eq("cachee", false)
      .gte("d", plus(auj, -56)).order("d", { ascending: false }).order("debut", { ascending: false }).limit(200),
    lire("prevues", "id,d,sport,titre,detail,blocs,origine").eq("masquee", false).gte("d", plus(auj, athlete ? -21 : -7)).lte("d", plus(auj, athlete ? 42 : 21)).order("d").order("id"),
    conversation
      ? sb.from("messages").select("proposition,acceptee,cadre").eq("conversation_id", conversation).not("proposition", "is", null).order("id", { ascending: false }).limit(1)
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
  const infos = fiche.data.infos ?? {}, memoire = ((athlete ? suivi.data?.memoire : fiche.data.memoire) ?? []) as string[];
  // Une FTP ou une allure dite au chat vaut tant que la fiche est vide.
  const ditFtp = athlete && !fiche.data.ftp ? [...memoire].reverse().map((x) => Number(/ftp\D{0,15}(\d{2,3})\s*w/i.exec(x)?.[1])).find((w) => w >= 50 && w <= 700) ?? null : null;
  const ditSeuil = athlete && !infos.seuil_course ? [...memoire].reverse().map((x) => /seuil/i.test(x) && /course|\/\s?km|à pied/i.test(x) ? lireAllure(x) : null).find(Boolean) ?? null : null;
  const seuil: number | null = Number(infos.seuil_course) || ditSeuil;
  const f: number | null = fiche.data.ftp ?? ditFtp, c = fiche.data.contenu ?? {}, l: string[] = [`Aujourd'hui : ${jourLong(auj)} ${auj}. Demain : ${jourLong(plus(auj, 1))} ${plus(auj, 1)}`];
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
  if (seuil) l.push(`Allure au seuil en course : ${allure(seuil)} par km. Les 5 zones de course : ${reperesCourse(seuil)}.`);
  else if (athlete) l.push("Allure au seuil en course : INCONNUE.");
  const i = infos;
  const temps = Object.entries({ "5": "5 km", "10": "10 km", "21": "semi", "42": "marathon", n200: "200 m nage", n400: "400 m nage" }).filter(([k]) => Number(i.records?.[k])).map(([k, n]) => { const s = Number(i.records[k]), p = (x: number) => String(x).padStart(2, "0"); return `${n} en ${s >= 3600 ? `${Math.floor(s / 3600)}:${p(Math.floor(s % 3600 / 60))}` : Math.floor(s / 60)}:${p(s % 60)}`; });
  const pratiques = (Array.isArray(i.sports) ? i.sports : []) as string[];
  const dit = [["Objectif", i.objectif], ["Sports pratiqués", pratiques.length ? `seulement ${pratiques.join(", ")}` : ""], ["Meilleurs temps", temps.join(", ")], ["Temps disponible", i.heures], ["Expérience", i.experience], ["Sport avant Carnet", ({ jamais: "presque jamais", avant: "oui, mais arrêté depuis un moment", regulier: "oui, régulièrement", competition: "oui, en compétition" } as Record<string, string>)[String(i.passe)]], ["Contraintes et blessures", i.contraintes]].filter(([, v]) => v).map(([k, v]) => `- ${k} : ${coupe(String(v), 400)}`);
  // Les faits les plus récents d'abord, dans la place disponible.
  let place = 1400;
  const retenus = [...memoire].reverse().filter((x) => (place -= x.length) > 0).reverse();
  l.push((athlete ? "\nSon profil, et ce que le coach t'a dit (à respecter dans chaque plan) :\n" : "\nCe que la personne a dit d'elle (à respecter dans chaque plan) :\n") + ([...dit, ...retenus.map((x) => `- ${x}`)].join("\n") || (athlete ? (libre.size ? "Rien : son objectif est INCONNU." : "Rien : son objectif et ses jours disponibles sont INCONNUS.") : "Rien pour le moment.")));
  if (!athlete && (fiche.data.coach_id || prevues.data.some((s) => s.origine === "nolio"))) l.push("Elle a un coach, qui voit son plan et ses sorties.");
  if (athlete || estSuivi) l.push((athlete ? "\nRetours de l'athlète, résumés pour le coach :\n" : "\nDéjà transmis à son coach :\n") + (retours.data.map((r) => `- ${r.d} (${jourLong(r.d)}) ${r.ressenti} : ${coupe(r.texte, 300)}`).join("\n") || "Rien."));
  l.push("\nPlan (séances prévues) :\n" + ((prevues.data as Seance[]).filter((s) => s.d >= plus(auj, -7)).map((s) => "- " + (athlete ? seanceCourte(s) : seanceTexte(s, 260))).join("\n") || "Rien de prévu."));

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

  // Les séances déjà retirées à l'écran ne reviennent pas dans la suite.
  const derniere = props.data?.[0];
  if (derniere && !derniere.acceptee && sans.length) { const g = (derniere.proposition as Seance[]).filter((_, i) => !sans.includes(i)); if (g.length) derniere.proposition = g; }
  if (props.data?.length) l.push("\nDernière proposition affichée dans cette conversation :\n" + props.data.map((p) => p.acceptee ? "- acceptée : elle est dans le plan" : "- pas encore acceptée" + (!athlete ? "" : (p.proposition as Seance[]).length > LONGUE ? " (pour la changer, cite seulement les jours qui changent : les autres sont gardés ; « retirer » vide un jour)" : " (pour la changer, redonne toutes les séances voulues : ce que tu ne cites pas est abandonné, et le plan déjà prévu ces jours-là reste)") + " : " + ((p.proposition as Seance[]).length > 4 || athlete ? "\n" + (p.proposition as Seance[]).map((s) => "  - " + seanceCourte(s)).join("\n") : (p.proposition as Seance[]).map((s) => seanceTexte(s)).join(" | "))).join("\n"));
  const { niveau, pourquoi } = niveauDe({ ftp: f, seuil, infos, memoire, moyenne: quatre });
  if (!estSuivi) l.splice(1, 0, `Niveau pour doser les séances : ${niveau} sur 4, « ${NIVEAUX[niveau - 1]} »${pourquoi ? ` (${pourquoi})` : " (supposé, faute d'indices)"}`);
  const bilan = athlete ? bilanDe(prevues.data as unknown as Seance[], liste, auj) : null;
  if (bilan) l.push(`\nPrévu et fait, 14 derniers jours : ${bilan.texte}.`);
  // Progression : les semaines déjà faites avec une séance dure, corrigées par le dernier ressenti.
  const faites = new Set((prevues.data as Seance[]).filter((s) => s.d < lundi0 && estDure(s)).map((s) => lundiDe(s.d))).size, avis = (retours.data as { d: string; ressenti: string }[]).find((r) => r.d >= plus(auj, -12) && /facile|bien|dur|fatigue/.test(r.ressenti))?.ressenti;
  const pas = avis === "trop facile" ? 2 : /trop dur|fatigue/.test(avis ?? "") || bilan && bilan.prevues > 2 && bilan.faites < bilan.prevues * 0.6 ? 0 : Math.min(2, faites), aVenir = (prevues.data as Seance[]).filter((s) => s.d >= plus(auj, -2)), attend = props.data?.[0];
  const objectif = [infos.objectif, ...memoire.filter((x) => /objectif|vise|marathon|course|cyclo|triathlon/i.test(x)), ...(c.objectifs ? [JSON.stringify(c.objectifs).slice(0, 2000)] : [])].filter(Boolean).join(" ; ");
  const course = epreuveDe(infos, memoire, auj);
  if (course) { const s = Math.round((Date.parse(lundiDe(course.d)) - Date.parse(lundiDe(auj))) / 6048e5); l.splice(2, 0, `Course préparée : ${course.nom}, ${course.vague ? "vers le" : "le"} ${enClair(course.d)} ${course.d.slice(0, 4)}, dans ${s < 1 ? "moins d'une semaine" : s + " semaine" + (s > 1 ? "s" : "")}.`); }
  const forme = formeDe(liste, auj), mot = forme === null ? "" : forme <= -30 ? "très fatigué, risque de surentraînement" : forme <= -10 ? "chargé, normal quand on progresse" : forme <= 5 ? "équilibré" : "frais";
  if (forme !== null) l.push(`\nForme du moment (fitness 42 jours moins fatigue 7 jours) : ${forme}, ${mot}.`);
  // Pas encore coureur : aucune course de 25 min ces 8 semaines, alors qu'on voit ses sorties ou que la personne débute.
  const pied = (longues.get("Course") ?? 0) / 60, court = /cour(s|ir|eur|euse)\b.{0,40}(déjà|régul|depuis|km|semaine)|\d ?km en|semi|marathon en/i.test(String(infos.experience ?? ""));
  const marche = seuil || pied >= 25 || court || !(quatre > 3600 || niveau === 1) || niveau > 2 && !pied && !quatre ? null
    : etapeMarche(prevues.data as Seance[]) ?? (pied >= 12 || niveau > 1 || infos.passe === "competition" || infos.passe === "regulier" ? 3 : infos.passe === "avant" ? 2 : 0);
  if (longues.has("Course")) { // À pied, seule compte la plus longue des 30 derniers jours.
    const m = Math.max(0, ...liste.filter((r) => r.sport === "Course" && r.d >= plus(auj, -30)).map((r) => r.duree_s));
    if (m) longues.set("Course", m); else longues.set("Course", longues.get("Course")! * 0.7);
  }
  return {
    pratiques, passe: (infos.passe ?? null) as Passe | null, forme, course, marche,
    texte: l.join("\n"), suivi: estSuivi, prenom: fiche.data.prenom ?? null, dispos: libre, moyenne: quatre, longues, douleur, ftp: f ?? null, seuil, testPrevu: !!testPrevu, niveau, pourquoi, pas, objectif,
    heuresDites: heuresDe(infos.heures), prevues: aVenir, proposition: attend && !attend.acceptee ? attend.proposition as Seance[] : null, cadre: attend && !attend.acceptee ? (attend.cadre ?? null) as Cadre | null : null, memoire, methode: athlete && typeof reg.consignes === "string" ? reg.consignes : "", bilan, aNoter: { ftp: ditFtp, seuil: ditSeuil },
  };
}

// La course préparée : la date de la fiche, sinon la première date à venir dans l'objectif ou la mémoire.
function epreuveDe(infos: Record<string, unknown>, memoire: string[], auj: string): Epreuve | null {
  const obj = String(infos.objectif ?? ""), nomme = (t: string) => ({ marathon: "Marathon", semi: "Semi-marathon", "10 km": "10 km", "5 km": "5 km" } as Record<string, string>)[cibleDe(t)] ?? (/gran ?fondo|cyclo/i.exec(t)?.[0].replace(/^./, (x) => x.toUpperCase()) || (/triathlon|trail|duathlon|contre.la.montre/i.exec(t)?.[0].replace(/^./, (x) => x.toUpperCase())) || "Course");
  if (typeof infos.course_le === "string" && infos.course_le >= auj) return { d: infos.course_le, vague: false, cible: cibleDe(obj), nom: nomme(obj) };
  const l = [obj, ...memoire].filter((t) => /marathon|semi|course|cyclo|fondo|triathlon|duathlon|trail|\d ?km|contre.la.montre|compét/i.test(t) && !/blessure|douleur|test ftp/i.test(t)).map((t) => ({ t, x: dateDans(t, auj) })).filter((x) => x.x).sort((a, b) => a.x!.d < b.x!.d ? -1 : 1);
  return l.length ? { ...l[0].x!, cible: cibleDe(l[0].t), nom: nomme(l[0].t) } : null;
}
// Fitness (42 jours) moins fatigue (7 jours). Sans charge calculée, environ 55 points par heure.
function formeDe(l: { d: string; duree_s: number; tss?: unknown; sport: string }[], auj: string): number | null {
  const jour = new Map<string, number>();
  for (const r of l) jour.set(r.d, (jour.get(r.d) ?? 0) + (Number(r.tss) || r.duree_s / 3600 * (r.sport === "Musculation" || r.sport === "Marche" ? 30 : 55)));
  const debut = l.length ? l.reduce((m, r) => r.d < m ? r.d : m, auj) : auj;
  if (debut > plus(auj, -35)) return null; // pas assez d'historique
  let c = 0, a = 0;
  for (let k = 56; k > 28; k--) c += (jour.get(plus(auj, -k)) ?? 0) / 28;
  a = c;
  for (let k = 41; k >= 0; k--) { const x = jour.get(plus(auj, -k)) ?? 0; c += (x - c) / 42; a += (x - a) / 7; }
  return Math.round(c - a);
}

// Ce qu'un coach relirait à deux fois : jours durs collés (plan déjà prévu compris), séance trop légère pour le niveau,
// hors disponibilités, volume ou séance qui montent trop vite, intensité malgré une douleur.
// « Pas de fractionné sur home trainer » : dit dans la conversation ou retenu avant.
export function sansFractionne(t: string): string[] {
  const m = /(?:pas|sans|jamais|aucun|éviter?)\s+(?:de\s+|d['’])?(?:fractionn|interval)[^.;!?\n]*/i.exec(t)?.[0];
  if (!m) return [];
  const v = /home|v[ée]lo|\bht\b|acheter/i.test(m), c = /cours|courir|\brun|pied/i.test(m);
  return v && !c ? ["Vélo"] : c && !v ? ["Course"] : ["Vélo", "Course"];
}
const DOUCES = /_(endurance|recup|progressif|long|enchaine)$/;

export function aRevoir(l: Seance[], lu: Lu, aujourdhuiVoulu = true, sans: string[] = []): string[] {
  const nom = (s: Seance) => `${s.titre} le ${jourLong(s.d)} ${s.d}`, r: string[] = [], sem = new Map<string, number>(), pris = new Set(l.map((s) => s.d));
  for (const s of l) {
    const m = lu.dispos.get(s.d), t = total(s.blocs), longue = (lu.longues.get(s.sport) ?? 0) / 60, lundi = lundiDe(s.d);
    if (s.sport === "Repos") continue;
    sem.set(lundi, (sem.get(lundi) ?? 0) + t);
    if (sans.includes(s.sport) && (s.modele ? !DOUCES.test(s.modele) : estTest(s) || estDure(s))) r.push(`${nom(s)} : pas de fractionné demandé en ${s.sport}, donc ni intervalles ni test ; prends ${s.sport === "Vélo" ? "velo_endurance ou velo_progressif" : "course_endurance ou course_progressif"}`);
    if (!aujourdhuiVoulu && s.d === aujourdhui()) r.push(`${nom(s)} : c'est aujourd'hui, commence demain au plus tôt`);
    if (m !== undefined && (m === 0 || t > m * 1.05)) r.push(`${nom(s)} : disponibilité ce jour-là, ${dispoTexte(m)}`);
    if (longue && !estTest(s) && t > Math.max(longue * 1.25, longue + 15, 45)) r.push(`${nom(s)} : ${duree(t * 60)}, alors que sa plus longue sortie récente en ${s.sport} fait ${duree(longue * 60)}`);
    if (lu.douleur && s.sport === "Course" && estDure(s)) r.push(`${nom(s)} : intensité en course alors qu'une douleur est notée`);
    // Une séance écrite à la main bien plus légère que la dose de son niveau.
    const k = !s.modele && !estTest(s) && (s.sport === "Vélo" || s.sport === "Course") ? (/vo2|pma/i.test(s.titre) ? "vo2_long" : /seuil/i.test(s.titre) ? "seuil" : null) : null;
    if (k) {
      const x = `${s.sport === "Vélo" ? "velo" : "course"}_${k}`, voulu = effort(construire(x, { n: lu.niveau, s: lu.pas, D: t || null, ht: false }).blocs);
      if (effort(s.blocs) < voulu * 0.7) r.push(`${nom(s)} : trop léger pour son niveau (${effort(s.blocs)} min d'effort, environ ${Math.round(voulu)} attendues) ; mets « modele » ${x} et laisse « deroule » vide`);
    }
  }
  // Un jour dur : une séance de la proposition, ou une séance déjà prévue un jour que la proposition ne touche pas.
  const durs = new Map<string, string>();
  for (const s of lu.prevues) if (!pris.has(s.d) && estDure(s)) durs.set(s.d, `${s.titre}, déjà au plan`);
  for (const s of l) if (estDure(s) || estTest(s)) durs.set(s.d, s.titre);
  const parSem = new Map<string, number>(), max = lu.niveau > 3 ? 3 : 2;
  for (const d of [...durs.keys()].sort()) {
    const e = plus(d, 1);
    parSem.set(lundiDe(d), (parSem.get(lundiDe(d)) ?? 0) + 1);
    if (durs.has(e) && (pris.has(d) || pris.has(e))) r.push(`deux jours durs de suite : ${jourLong(d)} ${d} (${durs.get(d)}) puis ${jourLong(e)} ${e} (${durs.get(e)}). Mets du facile l'un des deux jours, ou écarte-les d'au moins 48 h`);
  }
  for (const [d, k] of parSem) if (k > max && l.some((s) => lundiDe(s.d) === d)) r.push(`semaine du ${d} : ${k} jours durs, ${max} au plus`);
  if (lu.moyenne > 3600) for (const [d, t] of sem) if (t * 60 > lu.moyenne * 1.25) r.push(`semaine du ${d} : ${duree(t * 60)} au total pour ${duree(lu.moyenne)} par semaine en moyenne`);
  return r;
}

// « corriger » : dernier essai, on répare ce qui peut l'être au lieu de refuser.
// Une séance du catalogue (« modele ») est construite ici, à la dose du niveau.
export function verifierSeances(x: unknown, corriger = false, lu: { niveau: Niveau; pas: number; ftp: number | null; seuil?: number | null } = { niveau: 2, pas: 0, ftp: null }): Seance[] {
  const l = (x as { seances?: unknown })?.seances, auj = aujourdhui();
  if (!Array.isArray(l) || !l.length || l.length > 60) throw new Error("« seances » doit contenir de 1 à 60 séances");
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
    const modele = typeof s.modele === "string" && MODELES[s.modele] ? s.modele as string : null, faite = modele && Array.isArray(s.blocs);
    if (modele && !faite) {
      // Distance dictée (« un run de 8 km ») : elle reste dans le titre, la durée est estimée à l'allure facile du niveau.
      const k = MODELES[modele], km = Number(s.km) || Number(/(\d+(?:[.,]\d+)?)\s*km\b/i.exec(s.titre ?? "")?.[1].replace(",", ".")) || 0, parKm = k.sport === "Course" ? lu.seuil ? lu.seuil * 1.25 / 60 : [7.2, 6.2, 5.2, 4.5][lu.niveau - 1] : k.sport === "Vélo" ? 60 / [22, 26, 29, 32][lu.niveau - 1] : 0;
      const loin = km > 0 && km <= 300 && parKm > 0 && /_(endurance|recup|long|progressif)$/.test(modele), D = loin ? Math.max(15, Math.round(km * parKm / 5) * 5) : Number(s.duree_min) || 0, ht = MODELES[modele].sport === "Vélo" && (s.ht === true || /\bht\b|home.?trainer/i.test(`${s.titre ?? ""} ${s.detail ?? ""}`));
      Object.assign(s, construire(modele, { n: lu.niveau, s: lu.pas, D: D >= 15 ? D : null, ht, fiche: [1, 2, 3].includes(Number(s.niveau_fiche)) ? Number(s.niveau_fiche) : undefined, ...(Array.isArray(s.reps) ? { reps: s.reps } : {}) }), { sport: MODELES[modele].sport, deroule: "" });
      if (loin) s.titre = (s.titre as string).replace(/\d+ h( \d\d)?|\d+ min/, `${String(km).replace(".", ",")} km`);
    }
    if (!SPORTS.includes(s.sport)) throw faux("sport inconnu");
    if (s.sport === "Repos" && !s.titre) s.titre = "Repos";
    if (typeof s.titre !== "string" || !s.titre.trim() || s.titre.length > 120) throw faux("titre de 1 à 120 caractères");
    if (s.detail != null && (typeof s.detail !== "string" || s.detail.length > (modele ? 4000 : 1000))) throw faux("détail trop long");
    if (estTest(s)) Object.assign(s, TEST, { titre: /\bht\b|trainer/i.test(s.titre) ? "Test FTP HT" : "Test FTP", blocs: undefined });
    let blocs: Bloc[] | null = null;
    if (typeof s.deroule === "string" && s.deroule.trim()) {
      try { s.blocs = lireDeroule(s.deroule, s.sport === "Vélo" ? lu.ftp : null); } catch (e) { if (!corriger) throw faux((e as Error).message); }
    }
    const bon = (b: Bloc) => typeof b?.min === "number" && b.min > 0 && b.min <= 600 && Number.isInteger(b.z) && b.z >= 1 && b.z <= 7;
    if (Array.isArray(s.blocs) && s.blocs.length && !(corriger && !s.blocs.every(bon))) {
      if (s.blocs.length > 80) throw faux("80 blocs au maximum");
      blocs = s.blocs.map((b: Bloc) => {
        if (!bon(b)) throw faux("bloc invalide (min > 0, z de 1 à 7)");
        return b.p && b.p >= 0.3 && b.p <= 3 ? { min: b.min, z: b.z, p: b.p } : { min: b.min, z: b.z };
      });
    }
    // L'IA additionne parfois les efforts en plus de la durée voulue.
    const fait = total(blocs), voulue = modele ? 0 : Number(s.duree_min);
    if (!corriger && fait && voulue > 0 && Math.abs(fait - voulue) > Math.max(2, voulue * 0.04)) throw faux(`le déroulé fait ${fait} min au lieu de ${voulue} min. Ajuste la partie facile pour arriver à ${voulue} min, efforts compris`);
    return { d: s.d, sport: s.sport, titre: s.titre.trim(), detail: blocs && !modele && !estTest(s) ? sansDeroule(s.detail ?? "") : (s.detail ?? "").trim(), blocs, ...(modele ? { modele } : {}) };
  }).filter((s) => s !== null).sort((a, b) => a.d < b.d ? -1 : a.d > b.d ? 1 : 0);
  if (!bonnes.length) throw new Error("aucune séance à venir");
  return bonnes;
}
