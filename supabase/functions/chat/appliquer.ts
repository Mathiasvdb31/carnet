// Applique une consigne comprise par comprendre.ts, sans attendre l'IA : séances dictées, déplacées, retirées, ou semaines refaites avec un autre cadre.
// Rend null quand il manque quelque chose pour décider : l'IA prend alors le relais.
import type { Demande, Lecture, Ordre } from "./comprendre.ts";
import { aRevoir, type Lu, type Seance, verifierSeances } from "./contexte.ts";
import { enClair, jourLong, lundiDe, numJour, plus } from "./dates.ts";
import { construire, effort, estDure, heures, MODELES, qualite, total } from "./seances.ts";
import { ACCENTS, type Cadre, planifier, sportPrincipal } from "./semaines.ts";

export type Fait = { proposition: Seance[] | null; texte: string; cadre: Cadre | null; faits: string[] };
const NOMS: Record<string, string> = { vo2: "VO2max", seuil: "seuil", tempo: "tempo", montees: "côtes", jeu: "jeu d'allures", vitesse: "vitesse", force: "force" };
const date = (d: string) => `${jourLong(d)} ${Number(d.slice(8))}`;
const nbSem = (a: string, b: string) => Math.round((Date.parse(lundiDe(b)) - Date.parse(lundiDe(a))) / 6048e5) + 1;
const listeFr = (l: string[]) => l.length < 2 ? l.join("") : l.slice(0, -1).join(", ") + " et " + l.at(-1);
const famille = (s: Seance): string | null => {
  const m = s.modele ?? "", t = s.titre.toLowerCase();
  for (const [f, re, mots] of [["vo2", /vo2|4x8/, /vo2|vma|pma/], ["seuil", /seuil|sweetspot/, /seuil/], ["tempo", /tempo|_progressif/, /tempo|progressif/], ["montees", /cotes/, /c[ôo]tes|montées/], ["jeu", /fartlek/, /jeu d'allures|fartlek/], ["vitesse", /vitesse|sprint|anaerobie/, /vitesse|sprint/], ["force", /force/, /force/], ["longue", /_long$/, /longue/], ["endurance", /endurance|recup/, /endurance|footing|facile|récup/], ["renfo", /renfo/, /renfo|gainage/]] as [string, RegExp, RegExp][]) if (m ? re.test(m) : mots.test(t)) return f;
  return null;
};
const memeType = (s: Seance, type: string) => { const f = famille(s); return type === "fractionne" ? qualite(s) : f === ({ vo2_court: "vo2", cotes: "montees", progressif: "tempo", recup: "endurance" } as Record<string, string>)[type] || f === type; };

// Ce qui a été retenu sur l'athlète, ou la méthode générale du coach : « Séances par semaine : 3, dont 1 dure ».
export type Habitudes = { par: number | null; dures: number | null; exclure: string[]; jours: number[]; repos: number[] };

// Le sport dont on parle quand il n'est pas dit.
export function sportDe(lu: Lu, base: Seance[]): string | null {
  const s = lu.pratiques.filter((x) => x === "Vélo" || x === "Course" || x === "Natation"), compte = new Map<string, number>();
  for (const x of base) if (x.sport !== "Repos" && x.sport !== "Musculation") compte.set(x.sport, (compte.get(x.sport) ?? 0) + 1);
  const vus = [...compte].sort((a, b) => b[1] - a[1]).map(([k]) => k), l = s.length ? s : vus.length ? vus : [...lu.longues.keys()].filter((x) => x === "Vélo" || x === "Course");
  return l.length ? sportPrincipal(l, lu.objectif) : lu.ftp && !lu.seuil ? "Vélo" : lu.seuil && !lu.ftp ? "Course" : null;
}

// Une séance dictée, dans les mots du catalogue.
function construite(o: Ordre, lu: Lu, avant: Seance | undefined, sport: string | null, semaine: Seance[]): Record<string, unknown> | null {
  if (o.type === "renfo") return { d: o.d, sport: "Musculation", modele: sport === "Vélo" ? "renfo_cycliste" : "renfo_coureur" };
  const S = o.sport ?? (o.type || !avant ? sport : avant.sport), type = o.type === "fractionne" ? (semaine.some((x) => famille(x) === "seuil") ? "tempo" : "seuil") : o.type ?? (o.reps ? (o.reps[1] >= 5 ? "seuil" : "vo2") : null);
  if (!S) return null;
  // Seulement une durée : la séance de ce jour-là change de durée.
  if (!type && avant?.modele && avant.sport === S && MODELES[avant.modele]) return { d: o.d, sport: S, modele: avant.modele, duree_min: o.min ?? 0, km: o.km ?? 0, titre: "" };
  const C: Record<string, string> = { longue: "course_long", endurance: "course_endurance", recup: "course_recup", seuil: "course_seuil", tempo: "course_tempo", vo2: "course_vo2_long", vo2_court: "course_vo2_court", cotes: "course_cotes", force: "course_cotes", jeu: "course_fartlek", progressif: "course_progressif", vitesse: "course_vitesse" },
    V: Record<string, string> = { longue: "velo_long", endurance: "velo_endurance", recup: "velo_recup", seuil: "velo_seuil", tempo: "velo_tempo", vo2: "velo_vo2_long", vo2_court: "velo_vo2_court", cotes: "velo_cotes", force: "velo_force", jeu: "velo_vo2_long", progressif: "velo_progressif", vitesse: "velo_sprint" },
    N: Record<string, string> = { longue: "nat_endurance", endurance: "nat_endurance", recup: "nat_technique", seuil: "nat_seuil", tempo: "nat_seuil", vitesse: "nat_vitesse" };
  let modele = (S === "Course" ? C : S === "Vélo" ? V : N)[type ?? "endurance"];
  if (!modele || o.reps && !/_(seuil|tempo|vo2_long|sweetspot|force)$/.test(modele)) return null;
  // Personne qui débute la course à pied : marche et course, comme dans le programme.
  if (S === "Course" && typeof lu.marche === "number" && /_(endurance|long|recup)$/.test(modele)) modele = "course_marche";
  return { d: o.d, sport: S, modele, duree_min: o.min ?? 0, km: o.km ?? 0, ht: o.ht, titre: "", ...(o.reps ? { reps: o.reps } : {}) };
}

// Le cadre d'une proposition faite séance par séance, pour pouvoir la refaire « plus facile » ou avec un autre nombre de séances.
function cadreDe(l: Seance[], lu: Lu): Cadre | null {
  const v = l.filter((s) => s.sport !== "Repos").sort((a, b) => a.d < b.d ? -1 : 1);
  if (!v.length) return null;
  const sem = new Map<string, Seance[]>(), sports = new Map<string, number>();
  for (const s of v) { (sem.get(lundiDe(s.d)) ?? sem.set(lundiDe(s.d), []).get(lundiDe(s.d))!).push(s); sports.set(s.sport, (sports.get(s.sport) ?? 0) + 1); }
  const jours = Math.max(...[...sem.values()].map((x) => new Set(x.map((s) => s.d)).size)), accents = v.filter(qualite).map(famille).filter((f): f is string => !!f && ACCENTS.includes(f));
  return {
    ...vide(), debut: lundiDe(v[0].d), semaines: nbSem(v[0].d, v.at(-1)!.d), sports: [...sports].sort((a, b) => b[1] - a[1]).map(([s]) => s), accents: [...new Set(accents)], parSemaine: jours,
    dures: Math.max(...[...sem.values()].map((x) => x.filter(qualite).length)), jours: [...new Set(v.map((s) => numJour(s.d)))], ht: v.some((s) => / HT\b/.test(s.titre)) && v.filter((s) => s.sport === "Vélo").every((s) => / HT\b/.test(s.titre)), doublettes: v.length > new Set(v.map((s) => s.d)).size, ignorerDispos: v.some((s) => (lu.dispos.get(s.d) ?? 999) < total(s.blocs)),
  };
}
export const vide = (): Cadre => ({ debut: "", semaines: 2, sports: [], accents: [], heures: null, parSemaine: null, doublettes: false, ht: false, maxHt: null, repos: [], longue: null, sansFractionne: [], remplacer: false, ignorerDispos: false, sansTest: false });

// Le cadre d'avant, corrigé par ce qui vient d'être dit. Ce qui n'est pas cité ne bouge pas.
export function corriger(k: Cadre, d: Demande, parAvant: number | null, duresAvant: number | null, texte = ""): Cadre {
  const par = d.par ?? (d.parPlus ? Math.max(1, Math.min(14, (k.parSemaine ?? parAvant ?? 3) + d.parPlus)) : k.parSemaine);
  const change = par !== k.parSemaine, exclure = [...new Set([...(k.exclure ?? []).filter((x) => !d.accents.includes(x)), ...d.exclure])], accents = d.accents.length ? [...new Set(d.accents)] : k.accents.filter((x) => !exclure.includes(x));
  return {
    ...k, parSemaine: par, exclure, accents, semaines: d.semaines ?? k.semaines, heures: d.heures ?? (change && k.heures ? null : k.heures),
    // Un autre nombre de séances : le nombre de dures se recalcule, sauf s'il est dit.
    dures: d.dures ?? (d.duresPlus ? Math.max(0, (k.dures ?? duresAvant ?? 1) + d.duresPlus) : change ? null : k.dures ?? null),
    charge: Math.max(-3, Math.min(3, (k.charge ?? 0) + d.charge)), douce: k.douce || d.douce, longueMax: d.longueMax ?? k.longueMax ?? null, longuePlus: d.longueMax ? 0 : (k.longuePlus ?? 0) + d.longuePlus,
    jours: d.jours.length ? d.jours : change ? undefined : k.jours, doublettes: k.doublettes && !d.par, sports: d.sports.length ? (/\baussi\b|en plus|ajoute/i.test(texte) ? [...new Set([...k.sports, ...d.sports])] : [...new Set(d.sports)]) : k.sports,
    repos: [...new Set([...k.repos, ...d.repos])],
    remplacer: k.remplacer || /\brefai[st]|recommence|\bremplace/i.test(texte),
  };
}

const CODE: Record<string, [string, string]> = { vo2: ["velo_vo2_long", "course_vo2_long"], seuil: ["velo_seuil", "course_seuil"], tempo: ["velo_tempo", "course_tempo"], montees: ["velo_cotes", "course_cotes"], longue: ["velo_long", "course_long"], endurance: ["velo_endurance", "course_endurance"] };
// La même séance, un cran plus facile (-1) ou plus dure (1). Une séance qu'on ne reconnaît pas reste telle quelle.
function doser(s: Seance, sens: number, lu: Lu, max: number | null = null): Seance {
  const f = famille(s), i = s.sport === "Vélo" ? 0 : s.sport === "Course" ? 1 : -1, t = total(s.blocs), modele = s.modele && MODELES[s.modele] ? s.modele : f && i >= 0 ? CODE[f]?.[i] : undefined, cinq = (m: number) => Math.round(m / 5) * 5;
  if (i < 0 || !modele || !t || /_(marche|reveil)$/.test(modele)) return s;
  const ht = / HT\b/.test(s.titre), fait = (v: Record<string, unknown>): Seance => ({ d: s.d, sport: s.sport, ...construire(modele, { n: lu.niveau, s: lu.pas, D: null, ht, cible: lu.course?.cible, facile: !/avec|à la fin/.test(s.titre), ...v }), modele });
  const m = /(\d+) × (\d+(?:,\d)?) min/.exec(s.titre), dure = qualite(s);
  if (dure && m && /_(seuil|tempo|vo2_long|sweetspot|4x8|cotes|force|allure)$/.test(modele) && i >= 0 && !(modele === "course_cotes")) {
    let n = Number(m[1]), q = Number(m[2].replace(",", "."));
    const long = q >= 10;
    if (sens < 0) { if (n > 3 || long && n > 2 && q <= 10) n--; else if (q > 3) q = long ? q - 2 : q - 1; else if (n > 2) n--; else return s; }
    else if (n < (q >= 15 ? 3 : q >= 8 ? 4 : 6)) n++; else q = long ? q + 2 : q + 1;
    return fait({ reps: [n, q] });
  }
  if (dure) { const x = fait({ D: Math.max(35, cinq(t * (sens < 0 ? 0.88 : 1.12))) }); return sens < 0 === effort(x.blocs) <= effort(s.blocs) ? x : s; }
  const D = Math.max(i ? 25 : 40, Math.min(max ?? 999, sens < 0 ? Math.min(t - 5, cinq(t * 0.87)) : sens > 0 ? Math.max(t + 5, cinq(t * (f === "longue" ? 1.1 : 1.12))) : t));
  return D === t ? s : fait({ D });
}

const allonge = (s: Seance, D: number, lu: Lu): Seance => s.modele ? { d: s.d, sport: s.sport, ...construire(s.modele, { n: lu.niveau, s: 0, D, ht: / HT\b/.test(s.titre), facile: !/avec|à la fin/.test(s.titre) }), modele: s.modele } : s;
const propre = (t: string) => t.replace(/(lundi|mardi|mercredi|jeudi|vendredi|samedi|dimanche) \d{4}-\d\d-(\d\d)/g, (_, j, n) => `${j} ${Number(n)}`).replace(/semaine du \d{4}-\d\d-(\d\d)/g, (_, n) => `semaine du ${Number(n)}`).replace(/\. Mets du facile[^;]*$/, "").replace(/ ; mets « modele »[^;]*$/, "").replace(/ ; prends .*$/, "");

export function agir(L: Lecture, lu: Lu, auj: string, texte: string, habitudes: Habitudes, coach: boolean): Fait | null {
  const attente = (lu.proposition ?? []).filter((s) => s.d >= auj), plan = lu.prevues.filter((s) => s.d >= auj && s.sport !== "Repos"), d = L.demande, lu_ = (x: unknown) => verifierSeances({ seances: x }, true, lu);
  const faits: string[] = [];
  if (coach && d.par !== null) faits.push(`Séances par semaine : ${d.par}${d.dures !== null ? `, dont ${d.dures} dure${d.dures > 1 ? "s" : ""}` : ""}`);
  if (coach && d.jours.length) faits.push(`Jours d'entraînement : ${listeFr(d.jours.map((j) => ["dimanche", "lundi", "mardi", "mercredi", "jeudi", "vendredi", "samedi"][j]))}`);
  if (coach && d.repos.length) faits.push(...[...new Set(d.repos)].map((j) => `Pas disponible : le ${["dimanche", "lundi", "mardi", "mercredi", "jeudi", "vendredi", "samedi"][j]}`));
  const sport = sportDe(lu, attente.length ? attente : plan), precis = L.ordres.length || L.retirer.length || L.retirerType.length || L.bouger.length || L.echange.length || L.doser.length || L.indispo.length && !d.plan || L.vides.length && !attente.length && !d.plan;

  // ---- Des séances précises ----
  if (precis || L.vides.length) {
    let l: Seance[] = attente.map((s) => ({ ...s }));
    const notes: string[] = [], vider = new Set<string>(), enleve = (q: string) => { l = l.filter((s) => s.d !== q); if (plan.some((s) => s.d === q)) vider.add(q); }, du = (q: string): Seance[] => { const a = l.filter((s) => s.d === q); return a.length || vider.has(q) ? a : plan.filter((s) => s.d === q); };
    for (const [a, b] of L.vides) { const n = l.length; l = l.filter((s) => s.d < a || s.d > b); if (!L.ordres.length && !attente.length) plan.filter((s) => s.d >= a && s.d <= b).forEach((s) => vider.add(s.d)); if (n > l.length || !attente.length) notes.push(`Rien du ${date(a)} au ${date(b)}`); }
    for (const q of L.retirer) { if (!du(q).length) { if (!L.ordres.length) return rien(`Rien n'est prévu ${date(q)} : c'est déjà un jour de repos.`); continue; } enleve(q); if (!L.ordres.length) notes.push(`${cap(date(q))} : plus de séance`); }
    for (const t of L.retirerType) {
      const x = (attente.length ? l : plan).filter((s) => memeType(s, t));
      if (!x.length) return null;
      x.forEach((s) => enleve(s.d)); notes.push(`Enlevé : ${listeFr(x.map((s) => `${s.titre} (${date(s.d)})`))}`);
    }
    for (const { de, type, a } of L.bouger) {
      const source = de ?? [...(attente.length ? l : plan)].sort((x, y) => x.d < y.d ? -1 : 1).find((s) => memeType(s, type!))?.d, s = source ? du(source) : [];
      if (!s.length) return de ? rien(`Il n'y a pas de séance ${date(de)}.`) : null;
      if (source === a) return rien(`Elle est déjà ${date(a)}.`);
      // Jour déjà pris : les deux séances s'échangent, aucune ne se perd.
      const la = du(a); enleve(source!); enleve(a);
      l.push(...s.map((x) => ({ ...x, d: a })), ...la.map((x) => ({ ...x, d: source! })));
      notes.push(la.length ? `${s[0].titre} passe ${date(a)}, et ${la[0].titre} prend sa place ${date(source!)}` : `${s[0].titre} passe du ${date(source!)} au ${date(a)}`);
    }
    // « Il ne peut pas jeudi » : la séance change de jour, dans la même semaine, loin des autres dures.
    for (const { d: q, chaque } of L.indispo) {
      const source = attente.length ? l : plan, pas = new Set(L.indispo.map((x) => x.chaque ? numJour(x.d) : -1)), jours = [...new Set(source.filter((s) => s.sport !== "Repos" && (chaque ? numJour(s.d) === numJour(q) : s.d === q)).map((s) => s.d))].sort();
      if (!jours.length) { notes.push(`Rien n'est prévu ${chaque ? `le ${jourLong(q)}` : date(q)}, il n'y a rien à déplacer${chaque && coach ? ". C'est noté pour la suite" : ""}`); continue; }
      for (const j of jours) {
        const s = du(j), dure = s.some(qualite), longue = s.some((x) => famille(x) === "longue"), occupe = (x: string) => du(x).filter((y) => y.sport !== "Repos"), w = lundiDe(j);
        const libres = [0, 1, 2, 3, 4, 5, 6].map((n) => plus(w, n)).filter((x) => x > auj && x !== j && !occupe(x).length && !pas.has(numJour(x)) && !L.indispo.some((y) => y.d === x) && (lu.dispos.get(x) ?? 999) >= Math.min(...s.map((y) => total(y.blocs))));
        const cout = (x: string) => Math.abs((Date.parse(x) - Date.parse(j)) / 864e5) + [plus(x, -1), plus(x, 1)].reduce((a, v) => { const y = v === j ? [] : occupe(v); return a + (y.some(qualite) ? dure ? 10 : longue ? 3 : 0 : y.some((z) => famille(z) === "longue") ? dure ? 4 : 1 : 0); }, 0) + (longue && ![0, 6].includes(numJour(x)) ? 4 : 0);
        const a = libres.sort((x, y) => cout(x) - cout(y))[0];
        enleve(j);
        if (a) { l.push(...s.map((x) => ({ ...x, d: a }))); vider.delete(a); notes.push(`${s.map((x) => x.titre).join(" et ")} passe du ${date(j)} au ${date(a)}`); } else notes.push(`${s.map((x) => x.titre).join(" et ")} (${date(j)}) : aucun autre jour libre cette semaine-là, je l'ai enlevée`);
      }
    }
    for (const { d: q, sens, plus: p } of L.doser) {
      const x = du(q);
      if (!x.length) return rien(`Il n'y a pas de séance ${date(q)}.`);
      // Le nombre de minutes est dit : la durée totale change, sinon la séance monte ou descend d'un cran.
      const y = x.map((s) => { if (!p || qualite(s)) return doser(s, sens || Math.sign(p), lu); const f = famille(s), m = s.modele ?? CODE[f ?? "endurance"]?.[s.sport === "Course" ? 1 : 0]; return m ? allonge({ ...s, modele: m }, Math.max(20, total(s.blocs) + p), lu) : s; });
      if (y.every((s, i) => s === x[i] || s.titre === x[i].titre)) return rien(`${x[0].titre} ${date(q)} : je ne peux pas aller plus loin. Dis-moi la séance que tu veux à la place.`);
      enleve(q); l.push(...y); notes.push(`${cap(date(q))} : ${y[0].titre} au lieu de ${x[0].titre}`);
    }
    for (const [a, b] of L.echange) {
      const x = du(a), y = du(b);
      if (!x.length && !y.length) return rien(`Il n'y a pas de séance ${date(a)} ni ${date(b)}.`);
      enleve(a); enleve(b); l.push(...x.map((s) => ({ ...s, d: b })), ...y.map((s) => ({ ...s, d: a }))); notes.push(`${cap(date(a))} et ${date(b)} échangés`);
    }
    if (L.ordres.length) {
      const parSem = new Map<string, Ordre[]>();
      for (const o of L.ordres) (parSem.get(lundiDe(o.d)) ?? parSem.set(lundiDe(o.d), []).get(lundiDe(o.d))!).push(o);
      const reference = new Map([...new Set(L.ordres.map((o) => o.de).filter((x): x is string => !!x))].map((q) => [q, du(q)])), avant = new Map(L.ordres.map((o) => [o.d, du(o.d).find((s) => !o.sport || s.sport === o.sport)])), garde = /\b(ajoute|en plus|aussi|garde|en suppl)/i.test(texte) && L.ordres.length < 3, neuves: unknown[] = [];
      for (const [lundi, os] of parSem) {
        const cites = new Set([...os.map((o) => o.d), ...L.retirer.filter((q) => lundiDe(q) === lundi)]), autres = l.filter((s) => lundiDe(s.d) === lundi && !cites.has(s.d)), jours = new Set(os.map((o) => o.d)).size;
        // Toute la semaine est dictée : ce qui n'est pas cité s'en va. Un seul jour cité : lui seul change.
        if (autres.length && !garde && (jours > 2 || jours > 1 && jours >= (d.par ?? lu.cadre?.parSemaine ?? 3))) { l = l.filter((s) => !autres.includes(s)); notes.push(`Semaine du ${Number(lundi.slice(8))} : seulement ce que tu as dicté, j'ai enlevé ${listeFr([...new Set(autres.map((s) => date(s.d)))])}`); }
      }
      for (const o of L.ordres) {
        // « Vendredi, la séance seuil du mardi » : celle de mardi si c'en est une, sinon celle de ce jour-là si elle y est déjà, sinon une neuve.
        const r = o.de ? (reference.get(o.de) ?? []).filter((s) => !o.type || memeType(s, o.type)) : [], deja = avant.get(o.d);
        if (r.length) { neuves.push(...r.map((s) => ({ ...s, d: o.d }))); continue; }
        if (o.de && !o.type) return null;
        if (deja && o.type && !o.min && !o.km && !o.reps && !o.ht && memeType(deja, o.type)) { neuves.push({ ...deja }); continue; }
        const x = construite(o, lu, avant.get(o.d), sport, [...l, ...(neuves as Seance[])].filter((s) => lundiDe(s.d) === lundiDe(o.d)));
        if (!x) return null;
        neuves.push(x);
      }
      const jours = new Set(L.ordres.map((o) => o.d)); if (!garde) l = l.filter((s) => !jours.has(s.d)); else { const pris = new Map(L.ordres.map((o) => [o.d, o.type])); l = l.filter((s) => !jours.has(s.d) || pris.get(s.d) === "renfo"); }
      if (garde) for (const q of jours) if (!l.some((s) => s.d === q) && L.ordres.some((o) => o.d === q && o.type === "renfo")) l.push(...plan.filter((s) => s.d === q));
      l.push(...lu_(neuves));
      // Semaines demandées mais pas dictées : sur le même modèle.
      const dictees = [...parSem.keys()].sort(), manque = d.semaines && d.semaines > dictees.length ? d.semaines - dictees.length : 0;
      if (manque && new Set(L.ordres.map((o) => o.d)).size > 1) {
        const w = dictees.at(-1)!, modele = l.filter((s) => lundiDe(s.d) === w);
        l = l.filter((s) => s.d < plus(w, 7));
        for (let k = 1; k <= manque; k++) for (const s of modele) { const m = famille(s) === "longue" ? total(s.blocs) + 5 * k : 0; l.push({ ...(m ? allonge(s, m, lu) : s), d: plus(s.d, 7 * k) }); }
        notes.push(`${manque > 1 ? `Les ${manque} semaines suivantes reprennent` : "La semaine suivante reprend"} la même trame${modele.some((s) => famille(s) === "longue") ? ", avec une longue qui gagne 5 min par semaine" : ""}`);
      }
    }
    if (L.indispo.length && !L.ordres.length && notes.length && notes.every((x) => x.startsWith("Rien n'est prévu"))) return rien(notes.join(". ") + ".");
    for (const q of vider) if (!l.some((s) => s.d === q)) l.push({ d: q, sport: "Repos", titre: "Repos", detail: "", blocs: null });
    if (!l.length) return rien(attente.length ? "Il ne reste aucune séance dans la proposition. Dis-moi ce que tu veux à la place." : "Il n'y avait rien de prévu à enlever.");
    l.sort((x, y) => x.d < y.d ? -1 : x.d > y.d ? 1 : 0);
    const vrai = l.filter((s) => s.sport !== "Repos"), doutes = coach ? [...aRevoir(l, lu, true).map(propre), ...tropLong(vrai, lu)].slice(0, 3) : [];
    for (const w of new Set(L.ordres.map((o) => lundiDe(o.d)))) { const x = new Set(vrai.filter((s) => lundiDe(s.d) === w).map((s) => s.d)).size, n = lu.cadre?.parSemaine; if (n && x > n && !L.ordres.every((o) => attente.some((s) => s.d === o.d)) && new Set(L.ordres.filter((o) => lundiDe(o.d) === w).map((o) => o.d)).size < x) notes.push(`La semaine du ${Number(w.slice(8))} passe à ${x} séances : dis-moi si j'en enlève une`); }
    // Un ou deux jours corrigés : dire ce qu'ils deviennent.
    const peu = attente.length > 1 && L.ordres.length > 0 && L.ordres.length < 3;
    if (peu) notes.unshift(...[...new Set(L.ordres.map((o) => o.d))].sort().map((q) => `${cap(date(q))} : ${vrai.filter((s) => s.d === q).map((s) => s.titre + (total(s.blocs) && !/\d (?:min|h)\b/.test(s.titre.replace(/× [\d,]+ min/, "")) ? ` (${heures(total(s.blocs))} en tout)` : "")).join(" et ") || "repos"}`));
    const k = cadreDe(l, lu), tete = peu ? "C'est changé, le reste ne bouge pas." : vrai.length === 1 && L.ordres.length ? `C'est prêt : ${vrai[0].titre}, ${enClair(vrai[0].d)}.` : L.ordres.length || !notes.length ? `C'est prêt : ${vrai.length} séance${vrai.length > 1 ? "s" : ""}${vrai.length > 1 ? `, du ${enClair(vrai[0].d)} au ${enClair(vrai.at(-1)!.d)}` : ""}.` : "C'est changé.";
    return { proposition: l, cadre: k && lu.cadre ? { ...k, exclure: lu.cadre.exclure, longueMax: lu.cadre.longueMax } : k, faits, texte: [tete, ...(notes.length ? ["", ...notes.map((x) => `- ${x}.`)] : []), ...(doutes.length ? ["", "**À vérifier :**", ...doutes.map((x) => `- ${x}.`)] : [])].join("\n") };
  }

  // ---- Des semaines entières ----
  const modif = d.charge || d.parPlus || d.duresPlus || d.longuePlus || d.longueMax || d.exclure.length || d.par !== null || d.dures !== null || d.accents.length || d.faciles !== null || d.jours.length || d.heures || d.sports.length || d.douce || d.debut || d.semaines;
  // Sans proposition en cours, « plus facile » parle du plan déjà mis ; « prépare ses semaines » en construit de nouvelles.
  const relatif = !!(d.charge || d.parPlus || d.duresPlus || d.longuePlus), surPlan = !attente.length && !d.plan && !d.semaines, base = attente.length ? attente : surPlan ? plan.filter((s) => !d.seule || lundiDe(s.d) === d.seule) : [];
  if (!modif && !d.plan || relatif && !base.length && !d.plan) return null;
  const parBase = (l: Seance[]) => Math.max(0, ...[...new Set(l.map((s) => lundiDe(s.d)))].map((w) => new Set(l.filter((s) => lundiDe(s.d) === w && s.sport !== "Repos").map((s) => s.d)).size)), duresBase = (l: Seance[]) => Math.max(0, ...[...new Set(l.map((s) => lundiDe(s.d)))].map((w) => l.filter((s) => lundiDe(s.d) === w && qualite(s)).length));
  let k: Cadre | null = attente.length && !(d.plan && d.semaines && !modifSansDuree(d)) ? lu.cadre ?? cadreDe(attente, lu) : base.length ? cadreDe(base, lu) : null;
  if (attente.length && attente.length < 3 && (d.plan || d.semaines)) k = null;
  const surExistant = !!base.length && !attente.length;
  // « Plus facile », « la longue plus courte » : les mêmes séances aux mêmes jours, un cran en dessous ou au-dessus.
  if (base.length && (d.charge || d.longuePlus || d.longueMax) && !autreChose(d)) {
    const fin = surExistant && !d.seule ? plus(lundiDe(base[0].d), 13) : "9999", cible = (s: Seance) => s.d > auj && s.d <= fin && (!d.seule || lundiDe(s.d) === d.seule || !base.some((x) => lundiDe(x.d) === d.seule)), longues = new Set([...new Set(base.map((s) => lundiDe(s.d)))].map((w) => base.filter((s) => lundiDe(s.d) === w && !qualite(s) && (s.sport === "Course" || s.sport === "Vélo")).sort((x, y) => total(y.blocs) - total(x.blocs))[0]?.d));
    let l = base.map((s) => {
      if (!cible(s) || s.sport === "Repos") return s;
      if (d.charge) { let x = s; for (let n = Math.min(2, Math.abs(d.charge)); n--;) x = doser(x, d.charge, lu); return x; }
      if (!longues.has(s.d) || qualite(s)) return s;
      const t = total(s.blocs), pas = s.sport === "Course" ? 10 : 30, D = d.longueMax ? Math.min(t, d.longueMax) : Math.max(s.sport === "Course" ? 30 : 60, t + d.longuePlus * pas);
      return D === t ? s : allonge({ ...s, modele: s.modele ?? CODE.longue[s.sport === "Course" ? 1 : 0] }, D, lu);
    });
    const change = l.filter((s, i) => s !== base[i]), c0 = lu.cadre ?? cadreDe(base, lu);
    if (!change.length) return rien(d.charge > 0 || d.longuePlus > 0 ? "C'est déjà au maximum raisonnable." : "C'est déjà le plus léger que je puisse faire. Je peux aussi enlever une séance : dis « une séance de moins ».");
    if (surExistant) l = change;
    const g = l.filter((s) => longues.has(s.d)).map((s) => total(s.blocs)), ou = d.seule && base.some((x) => lundiDe(x.d) !== d.seule) ? `, seulement la semaine du ${Number(d.seule.slice(8))}` : "";
    return { proposition: l, cadre: c0 && corriger(c0, { ...d, longueMax: d.longueMax }, null, null), faits, texte: d.charge ? `${d.charge < 0 ? "C'est allégé" : "C'est un cran plus dur"}${ou} : mêmes jours, ${d.charge < 0 ? "séances un peu plus courtes et moins de répétitions" : "un peu plus de travail dans chaque séance"}.` : `La longue fait maintenant ${heures(Math.max(...g))} au plus${ou}. Le reste ne change pas.` };
  }
  if (!k) {
    const sports = d.sports.length ? d.sports : lu.pratiques.filter((s) => ["Vélo", "Course", "Natation", "Musculation"].includes(s));
    if (!sports.length && sport) sports.push(sport);
    if (!sports.length) return null;
    k = { ...vide(), sports, semaines: d.semaines ?? (d.debut ? 1 : 2), parSemaine: habitudes.par, dures: habitudes.dures, exclure: habitudes.exclure, jours: habitudes.jours.length ? habitudes.jours : undefined, repos: habitudes.repos };
  }
  // « 3 séances par semaine », « 1 de fractionné et 2 d'endurance » : on retouche la proposition, sans toucher au reste.
  const nombres = d.par !== null || d.parPlus || d.dures !== null || d.duresPlus, rienDAutre = !(d.exclure.length || d.accents.length || d.jours.length || d.heures || d.sports.length || d.douce || d.plan || d.semaines || d.charge || d.longuePlus || d.longueMax || d.debut);
  if (base.length && nombres && rienDAutre) {
    const avant = parBase(base), par = Math.max(1, Math.min(14, d.par ?? avant + d.parPlus)), dures = d.dures ?? (d.duresPlus ? Math.max(0, duresBase(base) + d.duresPlus) : Math.min(duresBase(base), par <= 3 ? 1 : par < 5 || lu.niveau < 2 ? 2 : 3)), c0 = lu.cadre ?? cadreDe(base, lu);
    const dans = (s: Seance) => s.sport !== "Repos" && s.d > auj && (!d.seule || lundiDe(s.d) === d.seule), dit: string[] = [], semainesB = [...new Set(base.filter(dans).map((s) => lundiDe(s.d)))].sort();
    let l: Seance[] | null = base.map((s) => s);
    if (par > avant && dures >= duresBase(base)) {
      // Plus de séances : celles qui sont là restent, le planificateur complète.
      const prevues = [...lu.prevues.filter((p) => !attente.some((s) => s.d === p.d)), ...attente];
      try {
        const debut = semainesB[0] < auj ? plus(auj, 1) : semainesB[0], p = planifier({ ...(c0 ?? vide()), debut, semaines: nbSem(semainesB[0], semainesB.at(-1)!), parSemaine: par, dures, remplacer: false, jours: undefined, repos: [...new Set([...(c0?.repos ?? []), ...habitudes.repos])] }, { ...lu, prevues }), neuves = lu_(p.seances).filter((s) => !base.some((x) => x.d === s.d && x.sport !== "Repos"));
        if (neuves.length) { l = [...l.filter((s) => !neuves.some((x) => x.d === s.d)), ...neuves]; dit.push(`J'ai ajouté ${listeFr(neuves.map((s) => `${s.titre} (${date(s.d)})`))}`); } else l = null;
      } catch { l = null; }
    } else if (par < avant || dures < duresBase(base)) {
      for (const w of semainesB) {
        const S = () => l!.filter((s) => lundiDe(s.d) === w && dans(s)), jours = () => new Set(S().map((s) => s.d)).size, dur = () => S().filter(qualite);
        const longue = S().filter((s) => !qualite(s)).sort((x, y) => total(y.blocs) - total(x.blocs))[0];
        // La moins utile d'abord : une dure de trop (la VO2max avant les autres), puis la plus courte des faciles.
        const ote = () => dur().length > dures ? dur().sort((x, y) => Number(famille(y) === "vo2") - Number(famille(x) === "vo2") || (x.d < y.d ? 1 : -1))[0] : S().filter((s) => s !== longue && !qualite(s)).sort((x, y) => Number(famille(y) === "tempo") - Number(famille(x) === "tempo") || total(x.blocs) - total(y.blocs))[0] ?? dur().at(-1) ?? longue;
        while (jours() > par) { const s = ote(); l = l!.filter((x) => x.d !== s.d); dit.push(`Enlevé : ${s.titre} (${date(s.d)})`); }
        // Encore trop de dures : celle de trop devient de l'endurance, le même jour.
        while (dur().length > dures) { const s = ote(), i = s.sport === "Course" ? 1 : 0, x: Seance = { d: s.d, sport: s.sport, ...construire(CODE.endurance[i], { n: lu.niveau, s: 0, D: Math.min(i ? 40 : 75, total(s.blocs)), ht: / HT\b/.test(s.titre), facile: true }), modele: CODE.endurance[i] }; l = l!.map((y) => y === s ? x : y); dit.push(`${cap(date(s.d))} : ${x.titre} au lieu de ${s.titre}`); }
      }
    } else if (dures > duresBase(base)) l = null;
    if (l && dit.length) {
      l.sort((x, y) => x.d < y.d ? -1 : x.d > y.d ? 1 : 0);
      const reste = l.filter((s) => s.sport !== "Repos"), n = parBase(reste), q = duresBase(reste);
      if (surExistant) { const neuf = l.filter((s) => !base.includes(s)); l = [...neuf, ...base.filter((s) => !l!.some((x) => x.d === s.d)).map((s) => ({ d: s.d, sport: "Repos", titre: "Repos", detail: "", blocs: null }))].sort((x, y) => x.d < y.d ? -1 : 1); }
      return { proposition: l, cadre: c0 && { ...c0, parSemaine: par, dures }, faits, texte: `${n} séance${n > 1 ? "s" : ""} par semaine, dont ${q ? `${q} dure${q > 1 ? "s" : ""}` : "aucune dure"}. Le reste ne change pas.\n\n${dit.map((x) => `- ${x}.`).join("\n")}` };
    }
    if (l && !dit.length && attente.length) return { proposition: base, cadre: c0 && { ...c0, parSemaine: par, dures }, faits, texte: `C'est déjà le cas : ${avant} séance${avant > 1 ? "s" : ""} par semaine, dont ${duresBase(base) || "aucune"} dure${duresBase(base) > 1 ? "s" : ""}. Dis-moi ce que tu veux changer : un jour, une séance, ou « plus facile ».` };
  }
  const c = corriger(k, d, parBase(base) || null, base.length ? duresBase(base) : null, texte), suivant = plus(lundiDe(auj), 7);
  // Les jours impossibles retenus valent pour toutes les semaines construites.
  c.repos = [...new Set([...c.repos, ...habitudes.repos])].filter((j) => !d.jours.includes(j));
  c.debut = d.debut ?? (k.debut || (numJour(auj) === 0 || numJour(auj) >= 3 ? suivant : plus(auj, 1)));
  if (c.debut < auj) c.debut = plus(auj, 1);
  if (surExistant) c.remplacer = true;
  // « Allège la semaine prochaine » : les autres semaines de la proposition ne bougent pas.
  const seule = d.seule && d.seule >= lundiDe(auj) && nbSem(k.debut || c.debut, k.debut ? plus(k.debut, 7 * (k.semaines - 1)) : c.debut) > 1 && attente.some((s) => lundiDe(s.d) !== d.seule) ? d.seule : null;
  if (seule) { c.debut = k.debut; c.semaines = k.semaines; } else if (surExistant && d.seule) { c.debut = d.seule < auj ? plus(auj, 1) : d.seule; c.semaines = 1; }
  let p: ReturnType<typeof planifier>;
  try { p = planifier(c, c.remplacer ? { ...lu, prevues: lu.prevues } : lu); } catch {
    const fin = plus(lundiDe(c.debut), 7 * c.semaines - 1), deja = plan.filter((s) => s.d >= c.debut && s.d <= fin).length;
    return deja ? rien(`Il y a déjà ${deja} séance${deja > 1 ? "s" : ""} au calendrier sur cette période. Dis « refais ces semaines » pour les remplacer, ou demande les semaines d'après.`) : rien("Je ne trouve aucun jour libre sur cette période. Dis-moi quels jours utiliser.");
  }
  let l = lu_(p.seances);
  const poids = (x: Seance[]) => x.reduce((a, s) => a + total(s.blocs) + 2 * effort(s.blocs), 0);
  if (seule) { l = [...attente.filter((s) => lundiDe(s.d) !== seule), ...l.filter((s) => lundiDe(s.d) === seule)].sort((x, y) => x.d < y.d ? -1 : 1); }
  // Refaire des jours déjà au plan : les jours qui ne servent plus se vident.
  if (c.remplacer) { const fin = plus(lundiDe(c.debut), 7 * c.semaines - 1); for (const s of plan) if (s.d >= c.debut && s.d <= fin && !l.some((x) => x.d === s.d)) l.push({ d: s.d, sport: "Repos", titre: "Repos", detail: "", blocs: null }); l.sort((x, y) => x.d < y.d ? -1 : x.d > y.d ? 1 : 0); }
  const dit: string[] = [], vrai = l.filter((s) => s.sport !== "Repos"), semaines = [...new Set(vrai.map((s) => lundiDe(s.d)))].filter((w) => !seule || w === seule), garde = c.remplacer ? [] : lu.prevues.filter((s) => s.d > auj && s.sport !== "Repos" && !vrai.some((x) => x.d === s.d) && vrai.some((x) => lundiDe(x.d) === lundiDe(s.d))), par = parBase([...vrai, ...garde]), dur = duresBase([...vrai, ...garde]);
  if (d.charge && base.length) { const a = poids(base), b = poids(vrai); dit.push(d.charge < 0 ? b < a - 4 ? "C'est allégé" : "C'est déjà le plus léger que je puisse faire avec ce nombre de séances" : b > a + 4 ? "C'est un cran plus dur" : "C'est déjà le maximum raisonnable pour son niveau avec ce nombre de séances"); }
  if (d.par !== null || d.parPlus || d.dures !== null || d.duresPlus) dit.push(`${par} séance${par > 1 ? "s" : ""} par semaine, dont ${dur ? `${dur} dure${dur > 1 ? "s" : ""}` : "aucune dure"}`);
  if (d.exclure.length) dit.push(`C'est noté, pas de ${listeFr(d.exclure.map((x) => NOMS[x] ?? x))}`);
  if (d.longueMax || d.longuePlus) { const g = vrai.filter((s) => famille(s) === "longue" || total(s.blocs) === Math.max(...vrai.filter((x) => lundiDe(x.d) === lundiDe(s.d)).map((x) => total(x.blocs)))); if (g.length) dit.push(`La longue fait ${heures(Math.max(...g.map((s) => total(s.blocs))))} au plus`); }
  if (coach && d.exclure.length && !attente.length) faits.push(`À éviter : ${listeFr(d.exclure.map((x) => NOMS[x] ?? x))}`);
  const corps = seule ? `Seule la semaine du ${Number(seule.slice(8))} change.` : attente.length && modifSansDuree(d) ? p.bref : p.texte + (coach && lu.bilan ? `\n- **Ces 14 derniers jours** : ${lu.bilan.texte}.${lu.bilan.prevues > 2 && lu.bilan.faites < lu.bilan.prevues * 0.6 ? " Je repars donc d'une dose douce." : ""}` : "");
  return { proposition: l, cadre: c, faits, texte: (dit.length ? dit.map((x) => x + ".").join(" ") + "\n\n" : "") + corps };

  function rien(t: string): Fait { return { proposition: null, texte: t, cadre: null, faits }; }
}
// Sans historique, une séance à pied nettement plus longue que les précédentes mérite un regard.
function tropLong(l: Seance[], lu: Lu): string[] {
  let max = (lu.longues.get("Course") ?? 0) / 60; const r: string[] = [];
  for (const s of l.filter((x) => x.sport === "Course")) { const t = total(s.blocs); if (max && !lu.longues.get("Course") && t > Math.max(max * 1.25, 60)) r.push(`${s.titre} ${date(s.d)} : ${Math.round(t - max)} min de plus que la plus longue d'avant`); max = Math.max(max, t); }
  return r;
}
const cap = (t: string) => t[0].toUpperCase() + t.slice(1);
// « Prépare ses 2 prochaines semaines », redit tel quel : on repart de zéro. Avec une précision, on corrige la proposition affichée.
const autreChose = (d: Demande) => !!(d.parPlus || d.duresPlus || d.exclure.length || d.par !== null || d.dures !== null || d.accents.length || d.jours.length || d.heures || d.sports.length || d.douce && !d.charge || d.semaines || d.plan);
const modifSansDuree = (d: Demande) => !!(d.charge || d.parPlus || d.duresPlus || d.longuePlus || d.longueMax || d.exclure.length || d.par !== null || d.dures !== null || d.accents.length || d.jours.length || d.heures || d.sports.length || d.douce);

// Ce que la lecture a compris, en clair, pour aider l'IA quand le message dit autre chose en plus.
export function enMots(L: Lecture): string {
  const l: string[] = [], d = L.demande;
  for (const [a, b] of L.vides) l.push(`rien du ${a} au ${b}`);
  for (const o of L.ordres) l.push(`${o.d} (${jourLong(o.d)}) : ${[o.sport, o.type, o.reps && `${o.reps[0]} × ${o.reps[1]} min`, o.min && `${o.min} min`, o.km && `${o.km} km`, o.de && `la séance du ${o.de}`].filter(Boolean).join(" ")}`);
  if (L.retirer.length) l.push(`jours à vider : ${L.retirer.join(", ")}`);
  for (const b of L.bouger) l.push(`déplacer ${b.de ?? b.type} au ${b.a}`);
  if (d.par !== null) l.push(`${d.par} séances par semaine au total`);
  if (d.dures !== null) l.push(`${d.dures} séance${d.dures > 1 ? "s" : ""} dure${d.dures > 1 ? "s" : ""} par semaine`);
  if (d.accents.length) l.push(`à travailler, dans cet ordre : ${d.accents.join(", ")}`);
  if (d.exclure.length) l.push(`à éviter : ${d.exclure.join(", ")}`);
  if (d.charge) l.push(d.charge < 0 ? "plus facile" : "plus dur");
  if (L.indispo.length) l.push(`pas disponible : ${L.indispo.map((x) => x.chaque ? `tous les ${jourLong(x.d)}s` : x.d).join(", ")}`);
  if (d.douce) l.push("semaine tranquille");
  if (d.longueMax) l.push(`longue de ${d.longueMax} min au plus`);
  if (d.semaines) l.push(`${d.semaines} semaine${d.semaines > 1 ? "s" : ""}`);
  return l.join(" ; ");
}

export function habitudesDe(memoire: string[], methode: Demande | null): Habitudes {
  const h: Habitudes = { par: null, dures: null, exclure: [], jours: [], repos: [] }, N: Record<string, number> = { une: 1, deux: 2, trois: 3, quatre: 4, cinq: 5, six: 6 }, J = ["dimanche", "lundi", "mardi", "mercredi", "jeudi", "vendredi", "samedi"];
  if (methode) { h.par = methode.par; h.dures = methode.dures; h.exclure = methode.exclure; }
  for (const m of memoire) {
    const a = /^Séances par semaine : (\d+)(?:, dont (\d+) dure)?/.exec(m) ?? /\b(\d{1,2}|une|deux|trois|quatre|cinq|six) (?:séances?|entra[iî]nements?|sorties?) (?:par|\/) ?semaine(?:.{0,12}?\b(\d) dure)?/i.exec(m);
    if (a) { h.par = N[a[1].toLowerCase()] ?? Number(a[1]); h.dures = a[2] ? Number(a[2]) : null; }
    const p = /^Pas disponible : (.+)/.exec(m);
    if (p) h.repos.push(...J.flatMap((j, i) => p[1].includes(j) ? [i] : []));
    const b = /^Jours d'entraînement : (.+)/.exec(m);
    if (b) h.jours = J.flatMap((j, i) => b[1].includes(j) ? [i] : []);
    const e = /^À éviter : (.+)/.exec(m);
    if (e) h.exclure = Object.entries(NOMS).filter(([, n]) => e[1].includes(n)).map(([x]) => x);
  }
  return h;
}
