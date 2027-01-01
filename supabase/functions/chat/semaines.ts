// Construit des semaines complètes. L'IA donne le cadre (jours, sports, ce qu'il faut travailler) ; les règles sont ici :
// jamais deux jours durs de suite, une longue, des sports et des formats qui alternent, 3 semaines qui montent puis une allégée.
// Sources des règles :
// - beaucoup de facile, peu de dur ; pyramidal d'abord, polarisé ensuite : Filipas 2022 (PMC9299127), Stöggl et Sperlich 2015 (PMC4621419)
// - 4 × 8 min et 30/15 : Seiler 2013 (PubMed 21812820), Rønnestad 2020 (PubMed 31977120)
// - affûtage de 2 semaines, volume réduit de 41 à 60 %, intensité gardée : Bosquet 2007 (PubMed 17762369), Wang 2023 (PMC10171681)
// - une sortie à pied ne dépasse pas de plus de 10 % la plus longue des 30 derniers jours : Garmin-RUNSAFE 2025 (PMC12421110)
// - débuter en alternant marche et course : NLstart2run (PMC3849042)
// - 3 séances à pied : une de qualité, une facile, une longue facile, et la qualité change d'une semaine à l'autre ; une seule séance de fractionné
//   dans ce format (Suunto « weekly running plan », Campus Coach « plan 3 séances par semaine ») ; 2 à 3 séances intenses au plus chez les très entraînés (PMC7246952)
import { aujourdhui, enClair, jourLong, lundiDe, numJour, plus } from "./dates.ts";
import { type Bloc, construire, estDure, heures, NIVEAUX, type Niveau, qualite, total } from "./seances.ts";

export type Seance = { d: string; sport: string; titre: string; detail: string; blocs: Bloc[] | null; modele?: string };
export type Cadre = {
  debut: string; semaines: number; sports: string[]; accents: string[]; heures: number | null; parSemaine: number | null; doublettes: boolean;
  ht: boolean; maxHt: number | null; repos: number[]; longue: number | null; sansFractionne: string[]; remplacer: boolean; ignorerDispos: boolean; sansTest: boolean;
  surtout?: string | null; // « surtout du vélo » : passe avant le sport de l'objectif
  // Ce que le coach a corrigé : gardé d'un message à l'autre.
  dures?: number | null; exclure?: string[]; jours?: number[]; longueMax?: number | null; longuePlus?: number;
  charge?: number; douce?: boolean; // charge : crans plus durs (1, 2) ou plus faciles (-1, -2) ; douce : première semaine tranquille
};
export type Athlete = {
  niveau: Niveau; pourquoi: string; objectif: string; heuresDites: number | null; moyenne: number; longues: Map<string, number>;
  dispos: Map<string, number>; prevues: Seance[]; pas: number; douleur: boolean; ftp: number | null; testPrevu: boolean;
  // passe : sport avant Carnet ; forme : fitness moins fatigue ; course : l'épreuve préparée ; marche : étape du programme marche et course, null si la personne court déjà.
  passe?: Passe | null; forme?: number | null; course?: Epreuve | null; marche?: number | null;
};
export type Passe = "jamais" | "avant" | "regulier" | "competition";
export type Epreuve = { d: string; vague: boolean; cible: string; nom: string };

const FAMILLES: Record<string, Record<string, string[]>> = {
  vo2: { "Vélo": ["velo_vo2_court", "velo_4x8", "velo_vo2_long"], Course: ["course_vo2_long", "course_vo2_court"] },
  seuil: { "Vélo": ["velo_seuil", "velo_seuil_varie", "velo_sweetspot"], Course: ["course_seuil"] },
  tempo: { "Vélo": ["velo_sweetspot", "velo_tempo"], Course: ["course_tempo"] },
  force: { "Vélo": ["velo_force"], Course: ["course_cotes"] },
  vitesse: { "Vélo": ["velo_anaerobie", "velo_sprint"], Course: ["course_vitesse", "course_cotes"] },
  montees: { "Vélo": ["velo_cotes", "velo_force"], Course: ["course_cotes"] },
  allure: { "Vélo": ["velo_sweetspot", "velo_cotes"], Course: ["course_allure"] },
  jeu: { "Vélo": ["velo_vo2_long"], Course: ["course_fartlek"] },
};
export const A_EVITER = Object.keys(FAMILLES);
export const ACCENTS = [...Object.keys(FAMILLES), "endurance"];
const NOMS: Record<string, string> = { vo2: "VO2max", seuil: "seuil", tempo: "tempo", force: "force", vitesse: "efforts courts", montees: "montées", allure: "allure de course", jeu: "jeu d'allures" };
// L'épreuve visée, lue dans l'objectif.
export const cibleDe = (t: string) => /semi/i.test(t) ? "semi" : /marathon|\b42\b/i.test(t) ? "marathon" : /\b(21|20) ?km/i.test(t) ? "semi" : /\b10 ?km/i.test(t) ? "10 km" : /\b5 ?km/i.test(t) ? "5 km" : "";
const estLongue = (x: Seance) => x.modele === "velo_long" || x.modele === "course_long";
const cinq = (m: number) => Math.round(m / 5) * 5;
const combinaisons = <T>(l: T[], k: number): T[][] => k === 0 ? [[]] : l.flatMap((x, i) => combinaisons(l.slice(i + 1), k - 1).map((r) => [x, ...r]));

export function sportPrincipal(sports: string[], objectif: string): string {
  const v = /cyclo|gran ?fondo|v[ée]lo|col\b|cols\b|route|vtt|gravel|ftp|contre.la.montre/i.test(objectif), c = /marathon|semi|course|courir|\b(5|10|20|21|42) ?km|trail|run/i.test(objectif);
  if (c && !v && sports.includes("Course")) return "Course";
  if (v && !c && sports.includes("Vélo")) return "Vélo";
  return sports.find((s) => s === "Vélo" || s === "Course") ?? sports[0];
}

const jourDeCourse = (S: string, cible: string) => S === "Vélo"
  ? "Petit-déjeuner 3 h avant, rien de nouveau. Pars en dedans : la première montée doit sembler facile. Mange dès la première demi-heure, puis toutes les 20 à 30 min, et bois régulièrement. Garde des forces pour le dernier tiers. Profite !"
  : `Petit-déjeuner 3 h avant, rien de nouveau (ni chaussures, ni gel). ${/km/.test(cible) ? "Échauffe-toi 15 min avec quelques lignes droites. " : "Bois et mange dès les premiers ravitaillements. "}Pars à ton allure, pas plus vite : le premier quart doit sembler facile. ${cible === "marathon" ? "La course commence au 30e km. " : ""}Finis avec tout ce qui reste. Profite !`;

export function planifier(c: Cadre, a: Athlete): { seances: Seance[]; texte: string; bref: string } {
  const n = a.niveau, notes: string[] = [], sortie: Seance[] = [], fin = plus(lundiDe(c.debut), 7 * c.semaines - 1);
  const sports = [...new Set([...(c.surtout ? [c.surtout] : []), ...(c.sports.length ? c.sports : ["Vélo"])])], vise = sportPrincipal([...sports, "Vélo", "Course"], a.objectif), principal = c.surtout ?? sportPrincipal(sports, a.objectif), triathlon = /triathlon|ironman|half|70\.3/i.test(a.objectif);
  const garde = c.remplacer ? [] : a.prevues.filter((s) => s.d >= c.debut && s.d <= fin && s.sport !== "Repos");
  // Ce qui compte pour l'enchaînement : le plan déjà là, même hors de la période.
  const durs = new Set(a.prevues.filter((s) => (s.d < c.debut || s.d > fin || !c.remplacer) && qualite(s)).map((s) => s.d));

  // Ce qu'on travaille.
  // Personne qui ne court pas encore : marche et course, jamais de fractionné à pied.
  const nouveau = typeof a.marche === "number" && sports.includes("Course");
  const fractionnables = sports.filter((s) => (s === "Vélo" || s === "Course" && !nouveau) && !c.sansFractionne.includes(s) && !(a.douleur && s === "Course"));
  const epreuve = a.course && a.course.d >= c.debut ? a.course : null, cible = epreuve?.cible || cibleDe(a.objectif), grimpe = /col\b|cols\b|cyclo|fondo|montagne|c[ôo]te|grimp/i.test(a.objectif);
  const avantCourse = (lundi: string) => epreuve ? Math.round((Date.parse(lundiDe(epreuve.d)) - Date.parse(lundi)) / 6048e5) : null;
  // La phase, d'après les semaines qui restent : base, développement, puis spécifique.
  const phaseDe = (s: number | null) => s === null ? "sans date" : s > 14 ? "base" : s > 7 ? "développement" : "spécifique";
  let accents = c.accents.filter((x) => FAMILLES[x]);
  const choisis = accents.length > 0;
  const exclus = new Set(c.exclure ?? []), permis = (l: string[]) => l.filter((x) => !exclus.has(x) && !(exclus.has("vo2") && x === "jeu"));
  // Une seule séance dure par semaine : elle change d'une semaine à l'autre, du seuil au tempo puis à la VO2max.
  const pourPhase = (ph: string, une: boolean): string[] => {
    if (une && n > 1 && ph !== "spécifique") return ["seuil", "tempo", "vo2", grimpe ? "montees" : "jeu"];
    if (n === 1) return ph === "spécifique" && cible ? ["allure", "jeu"] : ["tempo", "jeu"];
    if (ph === "base") return grimpe ? ["seuil", "force"] : n === 2 ? ["seuil", "jeu"] : ["seuil", "force", "vo2"];
    if (ph === "spécifique") return cible ? ["allure", /km/.test(cible) ? "vo2" : "seuil"] : grimpe ? ["montees", "vo2"] : ["seuil", "vo2"];
    return /km/.test(cible) ? ["vo2", "seuil"] : grimpe ? ["seuil", "montees", "vo2"] : ["seuil", "vo2"];
  };

  // Volume : ce que dit le coach, sinon ce que l'athlète fait vraiment, sinon le temps annoncé.
  const reel = a.moyenne / 3600;
  const inconnu = !c.heures && reel <= 1 && !a.heuresDites, aPied = sports.every((s) => s === "Course" || s === "Musculation"), charge = Math.max(-3, Math.min(3, c.charge ?? 0));
  let H = c.heures ?? (reel > 1 ? Math.min(a.heuresDites ?? 99, reel * 1.08) : a.heuresDites ? a.heuresDites * (n > 2 ? 0.85 : 0.7) : (aPied ? [2, 2.75, 5, 8] : [3, 5, 8, 11])[n - 1]);
  if (inconnu && c.parSemaine) H *= Math.max(0.6, Math.min(1.8, (c.parSemaine / [3, 3, 5, 6][n - 1]) ** 0.8));
  if (!c.heures) H *= 1 + 0.12 * charge;
  H = Math.min(H, 25);
  if (inconnu) notes.push("Pas encore de sorties enregistrées : je pars prudemment, et la longue s'allonge petit à petit.");
  // Nombre de séances par semaine : ce que dit le coach ; sans aucune donnée, trois suffisent jusqu'au niveau 2.
  const parSem = c.parSemaine ?? (inconnu ? [3, 3, 5, 6] : [4, 5, 6, 7])[n - 1];
  if (a.passe === "jamais" && !c.heures) H = Math.min(H, Math.max(2, reel * 1.08));
  const doublettes = c.doublettes || (n === 4 && H > 11), presse = H <= 5.5 && n > 1;
  // Trop de fatigue : quelques jours faciles avant de remettre de l'intensité.
  const fatigue = (a.forme ?? 0) <= -30 ? 4 : (a.forme ?? 0) <= -20 ? 2 : 0, frais = plus(c.debut > plus(aujourdhui(), 7) ? "2000-01-01" : aujourdhui(), fatigue);

  let testAFaire = !a.ftp && !a.testPrevu && !c.sansTest && fractionnables.includes("Vélo"), kDur = 0, kNat = 0, capee = false;
  const lignes: string[] = [], vus = new Set<string>(), phases = new Set<string>();
  let montee = 0, renfos = 0, kMarche = a.marche ?? 0, affute = false, jourJ = false;
  // La semaine de la course : du facile, un court rappel d'allure, repos l'avant-veille, réveil la veille.
  const semaineCourse = (jours: string[], place: Map<string, number>, fixes: Seance[]) => {
    const J = epreuve!.d, V = vise === "Natation" || vise === "Musculation" ? "Course" : vise, S = sports.includes(V) ? V : sports.find((s) => s === "Vélo" || s === "Course") ?? V, met = (d: string, modele: string, D: number | null) => {
      const p = place.get(d) ?? 0, ht = S === "Vélo" && c.ht;
      if (p >= 20 && d < J) sortie.push({ d, sport: S, ...construire(modele, { n, s: 0, D: D === null ? null : Math.min(D, p), ht, cible }), modele });
    };
    // Le total reste autour de la moitié d'une semaine normale : d'abord la veille et le rappel, puis du facile s'il reste de la place.
    let budget = H * 60 * 0.55;
    const court = S === "Vélo" ? [40, 45, 60, 75][n - 1] : [25, 30, 40, 45][n - 1], doux = S === "Vélo" ? "velo_endurance" : nouveau ? "course_marche" : "course_endurance", debut = sortie.length;
    for (const k of [0, 1, 4, 3, 5, 6]) {
      const d = plus(J, -k), avant = sortie.length;
      if (!jours.includes(d) || fixes.some((x) => x.d === d)) continue;
      if (k === 0) sortie.push({ d, sport: V, titre: `Jour J : ${epreuve!.nom}`.slice(0, 110), detail: jourDeCourse(V, cible), blocs: null });
      else if (k === 1) { if (S === "Vélo" || !nouveau) met(d, S === "Vélo" ? "velo_reveil" : "course_reveil", n < 3 && budget < 120 ? 25 : null); }
      else if (k === 4 && n > 1 && !nouveau && !a.douleur && d >= frais && !durs.has(plus(d, -1)) && !durs.has(plus(d, 1))) met(d, S === "Vélo" ? "velo_sprint" : "course_fartlek", S === "Vélo" ? 50 : [30, 35, 40, 45][n - 1]), durs.add(d);
      else if (nouveau && S === "Course" ? k === 3 || k === 5 : k !== 6 || n > 2) { if (budget >= 25 && !(nouveau && sortie.some((x) => x.sport === "Course" && (x.d === plus(d, 1) || x.d === plus(d, -1))))) met(d, doux, Math.min(court, Math.max(25, cinq(budget)))); }
      if (k && sortie.length > avant) budget -= total(sortie.at(-1)!.blocs);
    }
    sortie.push(...sortie.splice(debut).sort((x, y) => x.d < y.d ? -1 : 1));
  };
  for (let w = 0; w < c.semaines; w++) {
    const sem = w && numJour(c.debut) !== 1 ? w - 1 : w; // une première semaine entamée ne compte pas dans la progression
    const lundi = plus(lundiDe(c.debut), 7 * w), jours = Array.from({ length: 7 }, (_, i) => plus(lundi, i)).filter((d) => d >= c.debut), s0 = avantCourse(lundi), apres = !!a.course && !a.course.vague && a.course.d < lundi && plus(a.course.d, a.course.cible === "marathon" ? 16 : 7) > lundi;
    const affutage = epreuve && !epreuve.vague && s0 !== null && s0 >= 0 && s0 <= (/^(marathon|semi|)$/.test(cible) ? 1 : 0), allege = (sem % 4 === 3 && n > 1 && !affutage) || apres, ph = phaseDe(s0);
    if (epreuve) phases.add(ph);
    if (!allege && !affutage) montee++;
    const dites = jours.some((d) => a.dispos.has(d)) && !c.ignorerDispos, fixes = garde.filter((s) => s.d >= lundi && s.d <= plus(lundi, 6));
    // Place de chaque jour, en minutes.
    const place = new Map(jours.map((d) => {
      const we = numJour(d) % 6 === 0, m = c.ignorerDispos ? undefined : a.dispos.get(d), libre = we ? [90, 150, 210, 300][n - 1] : [60, 75, 105, 135][n - 1];
      if (c.repos.includes(numJour(d)) || c.jours?.length && !c.jours.includes(numJour(d)) || fixes.some((s) => s.d === d) || apres && d <= plus(a.course!.d, a.course!.cible === "marathon" ? 3 : 1)) return [d, 0];
      return [d, m === undefined ? (dites ? 0 : libre) : m >= 600 ? Math.round(libre * 1.3) : m];
    }));
    if (epreuve && !epreuve.vague && s0 === 1) for (const d of jours) {
      const k = Math.round((Date.parse(epreuve.d) - Date.parse(d)) / 864e5);
      if (k === 2) place.set(d, 0); else if (k === 1 || k === 3) place.set(d, Math.min(place.get(d)!, 39));
    }
    const ouverts = jours.filter((d) => place.get(d)! >= 25);
    if (epreuve && !epreuve.vague && s0 === 0) {
      semaineCourse(jours, place, fixes);
      jourJ = true;
      continue;
    }
    if (!ouverts.length) continue;
    let cible_ = H * 60 * (apres ? [0.6, 0.6, 0.6, a.course!.cible === "marathon" && plus(a.course!.d, 7) > lundi ? 0.35 : 0.6] : c.heures ? [1, 1, 1, 0.65] : n === 1 ? [0.95, 1, 1.05, 1.1] : [0.95, 1, 1.06, 0.62])[apres ? 3 : sem % 4] * jours.length / 7;
    if (c.douce && w === 0) cible_ *= 0.88;
    if (affutage) { affute = true; cible_ *= s0 === 0 ? 0.5 : 0.7; }
    if (w === 0 && fatigue && jours[0] < plus(frais, 3)) cible_ *= c.heures ? fatigue > 2 ? 0.85 : 0.95 : fatigue > 2 ? 0.7 : 0.85;
    const max = ouverts.reduce((s, d) => s + place.get(d)!, 0);
    cible_ -= fixes.reduce((s, x) => s + total(x.blocs), 0);
    if (dites && max < cible_ * 0.95) { cible_ = max; capee = true; }
    // Semaine déjà entamée : moins de séances, pas les mêmes tassées dans ce qui reste.
    const nbMax = Math.min(ouverts.length, Math.max(c.parSemaine || inconnu ? 0 : 1, (jours.length < 7 ? Math.max(1, Math.round(parSem * jours.length / 7)) : parSem) - (c.parSemaine || inconnu ? new Set(fixes.map((s) => s.d)).size : 0)), apres ? 3 : 9);
    if (!nbMax) continue;

    // La longue : le week-end si possible.
    const poids = (d: string) => place.get(d)! + (numJour(d) === 0 ? 30 : numJour(d) === 6 ? 20 : 0) + (c.longue === numJour(d) ? 1e4 : 0) - (durs.has(plus(d, -1)) || durs.has(plus(d, 1)) ? 40 : 0) - (sortie.some((x) => x.d === plus(d, -1) && (estLongue(x) || nouveau && x.sport === "Course")) ? 60 : 0);
    const longue = nbMax > 1 || c.longue !== null ? [...ouverts].sort((x, y) => poids(y) - poids(x))[0] : null;

    // Les jours durs : jamais collés, ni entre eux, ni au plan déjà prévu.
    // Trois séances ou moins : une seule dure. Quatre : une ou deux selon le niveau. Le coach peut en décider autrement.
    const dureMax = nbMax < 4 ? 1 : nbMax === 4 ? (n > 2 ? 2 : 1) : Math.min([1, 2, 2, 3][n - 1], nbMax - 2), vouluQ = typeof c.dures === "number" ? c.dures : null;
    let q = !fractionnables.length || nbMax < 2 && vouluQ === null ? 0 : Math.max(0, (vouluQ !== null ? Math.min(vouluQ, Math.max(1, nbMax - 1 + fixes.length)) : Math.min(dureMax, nbMax - 1)) - (allege && (vouluQ ?? dureMax) > 1 ? 1 : 0) - (charge < 0 && vouluQ === null && dureMax > 1 ? 1 : 0) - fixes.filter(qualite).length);
    if (n === 4 && q === 3 && vouluQ === null && !(H >= 9 && ouverts.length >= 6)) q = 2;
    if (c.accents.includes("endurance") && !c.accents.some((x) => FAMILLES[x])) q = Math.min(q, 1);
    accents = permis(choisis ? (c.accents.filter((x) => FAMILLES[x])) : pourPhase(ph, q < 2));
    if (choisis && accents.length === 1 && n < 3 && q > 1) accents = [accents[0], ...permis([accents[0] === "seuil" ? "vo2" : "seuil", "tempo"]).slice(0, 1)];
    if (!accents.length) accents = permis(["seuil", "tempo", "montees"]);
    if (!accents.length) q = 0;
    if (a.douleur) q = Math.min(q, 1);
    if (affutage) q = Math.min(q, n > 2 ? 2 : 1);
    if (fatigue > 2 && w === 0) q = Math.min(q, 1);
    // Jamais fait de sport : quelques semaines faciles d'abord.
    if (a.passe === "jamais" && reel < 1.5 && montee < 4 && !choisis) q = 0;
    if (apres || nouveau && fractionnables.every((x) => x === "Course")) q = 0;
    const possibles = ouverts.filter((d) => d !== longue && d >= frais && place.get(d)! >= 40 && !durs.has(plus(d, -1)) && !durs.has(plus(d, 1)));
    let choix: string[] = [];
    for (; q > 0 && !choix.length; q--) {
      const l = combinaisons(possibles, q).filter((x) => x.every((d, i) => !i || x[i - 1] < plus(d, -1)));
      const note = (x: string[]) => {
        const ecarts = x.slice(1).map((d, i) => (Date.parse(d) - Date.parse(x[i])) / 864e5);
        return Math.min(...ecarts, 3) * 10 + x.reduce((s, d) => s + Math.min(place.get(d)!, 90) / 10 - (longue === plus(d, 1) ? 5 : 0) - (longue === plus(d, -1) || (numJour(d) === 1 && numJour(longue ?? d) === 0) ? 12 : 0), 0);
      };
      if (l.length) { choix = l.sort((x, y) => note(y) - note(x))[0]; break; }
    }
    if (nbMax === 1 && !fixes.length && jours.length === 7 && vouluQ !== 0 && accents.length && fractionnables.length && !a.douleur && !choix.length && possibles.length) choix = [possibles[0]];

    const semaine: Seance[] = [], prend = (d: string) => semaine.filter((x) => x.d === d).reduce((s, x) => s + total(x.blocs) + (x.blocs ? 0 : 35), 0);
    const ajoute = (d: string, sport: string, modele: string, D: number | null, s: number, facile = false, niv: Niveau = n) => {
      if (modele === "velo_long" && D! < 75) modele = "velo_endurance";
      if (modele === "course_long" && D! < 50) modele = "course_endurance";
      if (nouveau && sport === "Course") { modele = "course_marche"; D = place.get(d)! < 40 ? place.get(d)! : null; }
      if ((c.ht || c.maxHt) && modele === "velo_cotes") modele = "velo_seuil";
      const ht = sport === "Vélo" && (c.ht || modele === "test") && !(modele === "velo_long" && (D ?? 0) > 120 && !c.maxHt), v = { n: niv, s: n === 1 && niv === 1 && charge < 0 ? 0 : s, ht, facile, cible, fin: ph === "spécifique" && !ht && n > 2, sem: sport === "Musculation" ? renfos++ : kMarche, D: ht && c.maxHt && (D ?? 999) > c.maxHt ? c.maxHt : D };
      const x = modele === "test" ? { titre: "Test FTP HT", detail: "", blocs: null } : construire(modele, v);
      semaine.push({ d, sport, ...x, modele });
      return total(semaine.at(-1)!.blocs) || (modele === "test" ? 60 : 35);
    };

    // Séances dures : l'accent change à chaque fois, le sport aussi si possible.
    // Plus facile que la dose de départ : la dose du niveau en dessous ; plus dur que la dernière : celle du niveau au-dessus.
    const cran = allege || affutage ? Math.min(0, charge) : c.douce && w === 0 ? Math.min(0, charge) - 1 : Math.min(2, a.pas + sem % 4) + charge, etape = Math.max(0, Math.min(2, cran < 0 ? 2 + cran : cran > 2 && n < 4 ? cran - 2 : cran)), nd = (cran < 0 ? Math.max(1, n - 1) : cran > 2 ? Math.min(4, n + 1) : n) as Niveau;
    choix.forEach((d, k) => {
      const f = accents[kDur % accents.length], S = fractionnables[(k + w) % fractionnables.length], l = FAMILLES[f][S];
      let modele = l[Math.floor(kDur / accents.length) % l.length];
      if (n === 1 && /anaerobie|force|vitesse|varie|4x8|velo_cotes/.test(modele)) modele = S === "Vélo" ? "velo_vo2_long" : "course_vo2_long";
      if (cible && modele === "course_vo2_long" && /km/.test(cible) && ph === "spécifique") modele = "course_vo2_court";
      const test = testAFaire && S === "Vélo";
      if (test) { testAFaire = false; modele = "test"; }
      const naturel = modele === "test" ? 60 : total(construire(modele, { n: nd, s: etape, D: null, ht: false, cible }).blocs), p = place.get(d)!, voulu = affutage ? Math.max(40, cinq(naturel * 0.75)) : naturel;
      ajoute(d, S, modele, modele !== "test" && Math.min(voulu, p) < naturel ? Math.min(voulu, p) : null, etape, false, nd);
      durs.add(d); kDur++; vus.add(test ? "test" : f);
    });

    // La longue, dans le sport de l'objectif. Avec des blocs soutenus seulement si elle n'est pas collée à un jour dur.
    if (longue && !(nbMax === 1 && choix.length)) {
      const pied = principal === "Course", vraie = (a.longues.get(principal) ?? 0) / 60, p = place.get(longue)!, loin = pied && ph === "spécifique" && (cible === "marathon" || cible === "semi");
      const ideal = pied ? (loin ? cible === "marathon" ? [90, 130, 150, 160] : [70, 95, 110, 125] : [55, 80, 105, 130])[n - 1] : [90, 150, 210, 270][n - 1];
      // À pied, jamais plus de 10 % au-delà de la plus longue récente ; ensuite 10 % de plus par semaine de charge.
      // Sans aucune sortie connue : une longue raisonnable, puis 10 % de plus par semaine.
      const cap = c.longueMax ? 1e3 : !vraie && inconnu ? (pied ? [45, 60, 80, 100] : [75, 120, 165, 210])[n - 1] * Math.pow(1.1, Math.max(0, Math.min(montee - 1, 6))) * (loin ? 1.15 : 1) : vraie ? pied ? Math.max(vraie, 30) * Math.pow(1.1, Math.max(1, Math.min(montee, 6))) : Math.max(vraie * Math.pow(1.12, Math.max(1, Math.min(montee, 6))), 45) : 1e3;
      let D = Math.min(ideal, p, Math.max(cible_ * (nbMax < 4 ? pied ? 0.4 : 0.45 : nbMax === 4 && pied && !loin ? 0.35 : pied ? loin ? 0.38 : 0.3 : 0.38), pied ? 40 : 60), cap) * (allege || affutage ? 0.7 : 1);
      if (c.longuePlus) D = Math.min(p, Math.max(pied ? 30 : 60, D + c.longuePlus * (pied ? 15 : 30)));
      if (c.longueMax) D = Math.min(D, c.longueMax);
      if (apres) D = Math.min(D, pied ? 50 : 90);
      if (c.ht && c.maxHt && !pied) D = Math.min(D, c.maxHt);
      ajoute(longue, principal === "Natation" ? "Natation" : principal, principal === "Natation" ? "nat_endurance" : pied ? "course_long" : "velo_long", Math.max(30, cinq(D)), etape, allege || affutage || !!fatigue && w === 0 || choix.length > (pied && n < 4 && !loin ? 1 : 2) || a.douleur || c.sansFractionne.includes(principal) || durs.has(plus(longue, -1)) || durs.has(plus(longue, 1)));
    }

    // Le reste : du facile, réparti entre les sports et les jours encore libres.
    const parts = new Map(sports.map((s) => [s, s === "Musculation" ? 0.06 : s === "Natation" ? (triathlon ? 0.22 : 0.18) : s === principal ? (c.surtout ? 0.8 : 0.5) : c.surtout ? 0.2 : 0.35])), somme = [...parts.values()].reduce((x, y) => x + y, 0);
    const fait = (s: string) => semaine.filter((x) => x.sport === s).reduce((t, x) => t + (total(x.blocs) || 35), 0) + fixes.filter((x) => x.sport === s).reduce((t, x) => t + total(x.blocs), 0);
    const plafond = (s: string) => s === "Vélo" ? (c.ht ? Math.min(c.maxHt ?? 999, [45, 60, 75, 90][n - 1]) : [75, 105, 150, 180][n - 1]) : s === "Course" ? [40, 55, 70, 80][n - 1] : s === "Natation" ? [40, 45, 55, 60][n - 1] : 40, plancher = (s: string) => s === "Vélo" ? (c.ht ? 45 : [40, 45, 60, 60][n - 1]) : s === "Natation" ? 40 : s === "Musculation" ? 35 : [30, 35, 40, 45][n - 1];
    const reste = () => cible_ - semaine.reduce((t, x) => t + (total(x.blocs) || 35), 0);
    // Sans fractionné, une séance facile sur deux accélère doucement, pour varier.
    const varie = (s: string) => vouluQ !== 0 && !allege && !affutage && !a.douleur && !fatigue && (!choix.length || presse && nbMax > 3 && vouluQ === null) && !semaine.some((x) => x.modele?.endsWith("_progressif")) && (w % 2 === 0 || semaine.some((x) => x.sport === s));
    const facile = (d: string, minutes: number, recup: boolean): boolean => {
      const dejaLa = semaine.filter((x) => x.d === d), voisin = [plus(d, -1), plus(d, 1)].flatMap((j) => [...semaine, ...sortie].filter((x) => x.d === j)), libre = place.get(d)! - prend(d);
      const ok = sports.filter((s) => !dejaLa.some((x) => x.sport === s) && libre >= plancher(s) && !(s === "Musculation" && (durs.has(plus(d, 1)) || semaine.filter((x) => x.sport === s).length > 1)) && !(s === "Natation" && semaine.filter((x) => x.sport === s).length > 2)
        && !(s === "Course" && nouveau && (voisin.some((x) => x.sport === s) || semaine.filter((x) => x.sport === s).length > 2)));
      if (!ok.length) return false;
      // Le sport le plus en retard sur sa part ; pas de course autour d'une course dure ou longue si on peut l'éviter.
      const retard = (s: string) => (parts.get(s)! / somme * cible_ - fait(s)) / 60 - (s === "Course" && voisin.some((x) => x.sport === "Course" && (estDure(x) || x.modele === "course_long")) ? 0.8 : 0) - (recup && s === "Course" ? 1.5 : 0);
      const S = ok.sort((x, y) => retard(y) - retard(x))[0], D = cinq(Math.min(Math.max(minutes, plancher(S)), plafond(S), libre, recup ? 50 : 999));
      if (D < Math.min(plancher(S), libre)) return false;
      const m = S === "Vélo" ? (recup && n > 1 ? "velo_recup" : varie("Vélo") ? "velo_progressif" : "velo_endurance") : S === "Course" ? (recup && n > 2 ? "course_recup" : varie("Course") ? "course_progressif" : "course_endurance") : S === "Natation" ? ["nat_technique", "nat_endurance", "nat_seuil"][recup || n === 1 ? 0 : kNat++ % 3] : !sports.includes("Vélo") && sports.includes("Course") ? "renfo_coureur" : sports.includes("Vélo") && !sports.includes("Course") ? "renfo_cycliste" : "renfo";
      ajoute(d, S, m, Math.min(D, libre), etape);
      return true;
    };
    const pris = () => new Set(semaine.map((x) => x.d)).size, libres = () => ouverts.filter((d) => !semaine.some((x) => x.d === d));
    while (pris() < nbMax && libres().length && (c.parSemaine || inconnu || reste() >= 25)) {
      // Le jour le plus loin des séances déjà placées ; sinon le plus long.
      const loin = (d: string) => Math.min(9, ...semaine.map((x) => Math.abs(Date.parse(x.d) - Date.parse(d)) / 864e5)), d = libres().sort((x, y) => loin(y) - loin(x) || place.get(y)! - place.get(x)!)[0];
      const lendemain = [...semaine, ...sortie].some((x) => x.d === plus(d, -1) && estLongue(x)) && n > 1;
      if (!facile(d, Math.max(25, reste()) / Math.max(1, nbMax - pris()) * (place.get(d)! > 120 ? 1.2 : 1), lendemain)) place.set(d, 0), ouverts.splice(ouverts.indexOf(d), 1);
    }
    // Deuxième séance du jour, facile : d'abord les jours faciles, puis les jours durs.
    if (doublettes && !c.parSemaine) for (const d of [...ouverts].sort((x, y) => +durs.has(x) - +durs.has(y) || place.get(y)! - prend(y) - place.get(x)! + prend(x))) {
      if (reste() < 35) break;
      if (semaine.some((x) => x.d === d && x.modele === "test")) continue;
      if (semaine.filter((x) => x.d === d).length === 1) facile(d, Math.min(reste(), 75), durs.has(d) && n < 4);
    }
    // Encore du temps à placer : les séances faciles s'allongent.
    for (const x of semaine) {
      const r = reste();
      if (r < 10 || !/endurance$/.test(x.modele!)) continue;
      const t = total(x.blocs), D = cinq(Math.min(t + r, plafond(x.sport) * 1.15, t + place.get(x.d)! - prend(x.d)));
      if (D >= t + 5) Object.assign(x, construire(x.modele!, { n, s: etape, D: x.sport === "Vélo" && c.ht && c.maxHt ? Math.min(D, c.maxHt) : D, ht: x.sport === "Vélo" && c.ht }));
    }
    if (nouveau && semaine.some((x) => x.modele === "course_marche")) kMarche++;
    sortie.push(...semaine.sort((x, y) => x.d < y.d ? -1 : x.d > y.d ? 1 : +estDure(y) - +estDure(x)));
    const dur = semaine.filter((x) => qualite(x) || x.modele === "test"), lg = semaine.find(estLongue);
    lignes.push(`- **Semaine du ${Number(lundi.slice(8))}${allege && !apres ? ", allégée" : ""}** : ${[...dur.map((x) => `${x.titre.replace(/^(VO2|FTP)|^./, (m) => m.length > 1 ? m : m.toLowerCase())} ${jourLong(x.d)}`), ...(lg ? [`longue de ${heures(total(lg.blocs))} ${jourLong(lg.d)}`] : [])].join(", ") || (fixes.length ? "du facile en plus de ce qui est déjà prévu" : "que du facile")}${semaine.length > dur.length + (lg ? 1 : 0) && (dur.length || lg) ? ", le reste facile" : ""}.`);
  }
  if (!sortie.length) throw new Error(garde.length ? "tous les jours de cette période ont déjà une séance : mets « remplacer » si le coach veut refaire ces semaines, sinon choisis une autre date de début" : "aucun jour disponible sur cette période : demande au coach quels jours utiliser");

  const l = [`Voici ${sortie.length} séance${sortie.length > 1 ? "s" : ""}${sortie.length > 1 ? `, du ${enClair(sortie[0].d)} au ${enClair(sortie.at(-1)!.d)}` : ` ${enClair(sortie[0].d)}`}, dosée${sortie.length > 1 ? "s" : ""} pour un niveau « ${NIVEAUX[n - 1]} »${a.pourquoi ? ` (${a.pourquoi})` : ""}.`, "", ...lignes];
  if (vus.has("test")) l.push("- **FTP inconnue** : le test vient en premier. Les watts des séances suivantes s'affichent dès que le résultat est noté.");
  if (epreuve) {
    const s = avantCourse(lundiDe(c.debut))!;
    l.push(`- **${epreuve.nom}** ${epreuve.vague ? `vers le ${enClair(epreuve.d).replace(/^\S+ /, "")}` : `le ${enClair(epreuve.d)}`}, dans ${s < 1 ? "moins d'une semaine" : s === 1 ? "une semaine" : s + " semaines"} : phase ${[...phases].map((x) => x === "développement" ? "de développement" : x === "base" ? "de base" : "spécifique").join(", puis ")}.${affute ? " Le volume baisse avant la course, l'intensité reste : c'est ce qui rend frais sans perdre la forme." : ""}`);
  }
  if (fatigue) l.push(`- **Beaucoup de fatigue** en ce moment (forme ${Math.round(a.forme!)}) : ${frais > c.debut ? `rien de dur avant ${jourLong(frais)}, et ` : ""}une première semaine ${c.heures ? `un peu plus légère que les ${String(c.heures).replace(".", ",")} h demandées` : "plus légère"}.`);
  if (nouveau) l.push(`- **Débuter la course** : marche et course, trois fois par semaine au plus, jamais deux jours de suite${a.passe === "avant" || a.passe === "regulier" || a.passe === "competition" ? ". Avec son passé sportif, on démarre plus loin dans le programme, mais les tendons ont quand même besoin de temps" : ""}.`);
  if (presse && !aPied && !nouveau && vus.size) l.push("- **Peu de temps** : chaque séance compte, donc moins de facile et un peu plus de rythme.");
  if (!sports.includes("Musculation") && n > 1 && !affute) l.push(`- **Renforcement** : une ou deux fois 35 min par semaine aident vraiment${sports.includes("Vélo") && sports.includes("Course") ? ", à vélo comme à pied" : ""}. Demande-le-moi et je l'ajoute.`);
  if (capee) l.push("- Je suis resté dans les **disponibilités** indiquées par l'athlète. Elles limitent le volume : dis-moi si on peut les dépasser.");
  if (garde.length) l.push(`- J'ai gardé ${garde.length === 1 ? "la séance déjà prévue" : `les ${garde.length} séances déjà prévues`} et construit autour. Dis « refais ces semaines » pour repartir de zéro.`);
  if (a.douleur) l.push("- Une **douleur** est notée récemment : pas d'intensité en course, à toi de voir s'il faut alléger encore.");
  for (const x of notes) l.push("- " + x);
  return { seances: sortie, texte: l.join("\n"), bref: lignes.join("\n") };
}
