// Construit des semaines complètes. L'IA donne le cadre (jours, sports, ce qu'il faut travailler) ; les règles sont ici :
// jamais deux jours durs de suite, une longue, des sports et des formats qui alternent, 3 semaines qui montent puis une allégée.
import { enClair, jourLong, lundiDe, numJour, plus } from "./dates.ts";
import { type Bloc, construire, estDure, heures, NIVEAUX, type Niveau, total } from "./seances.ts";

export type Seance = { d: string; sport: string; titre: string; detail: string; blocs: Bloc[] | null; modele?: string };
export type Cadre = {
  debut: string; semaines: number; sports: string[]; accents: string[]; heures: number | null; parSemaine: number | null; doublettes: boolean;
  ht: boolean; maxHt: number | null; repos: number[]; longue: number | null; sansFractionne: string[]; remplacer: boolean; ignorerDispos: boolean; sansTest: boolean;
};
export type Athlete = {
  niveau: Niveau; pourquoi: string; objectif: string; heuresDites: number | null; moyenne: number; longues: Map<string, number>;
  dispos: Map<string, number>; prevues: Seance[]; pas: number; douleur: boolean; ftp: number | null; testPrevu: boolean;
};

const FAMILLES: Record<string, Record<string, string[]>> = {
  vo2: { "Vélo": ["velo_vo2_court", "velo_vo2_long"], Course: ["course_vo2_long", "course_vo2_court"] },
  seuil: { "Vélo": ["velo_seuil", "velo_seuil_varie", "velo_sweetspot"], Course: ["course_seuil"] },
  tempo: { "Vélo": ["velo_sweetspot", "velo_tempo"], Course: ["course_tempo", "course_progressif"] },
  force: { "Vélo": ["velo_force"], Course: ["course_cotes"] },
  vitesse: { "Vélo": ["velo_anaerobie", "velo_sprint"], Course: ["course_vitesse", "course_cotes"] },
};
export const ACCENTS = [...Object.keys(FAMILLES), "endurance"];
const NOMS: Record<string, string> = { vo2: "VO2max", seuil: "seuil", tempo: "tempo", force: "force", vitesse: "efforts courts" };
const estLongue = (x: Seance) => x.modele === "velo_long" || x.modele === "course_long";
const cinq = (m: number) => Math.round(m / 5) * 5;
const combinaisons = <T>(l: T[], k: number): T[][] => k === 0 ? [[]] : l.flatMap((x, i) => combinaisons(l.slice(i + 1), k - 1).map((r) => [x, ...r]));

export function sportPrincipal(sports: string[], objectif: string): string {
  const v = /cyclo|gran ?fondo|v[ée]lo|col\b|cols\b|route|vtt|gravel|ftp|contre.la.montre/i.test(objectif), c = /marathon|semi|course|courir|\b(5|10|20|21|42) ?km|trail|run/i.test(objectif);
  if (c && !v && sports.includes("Course")) return "Course";
  if (v && !c && sports.includes("Vélo")) return "Vélo";
  return sports.find((s) => s === "Vélo" || s === "Course") ?? sports[0];
}

export function planifier(c: Cadre, a: Athlete): { seances: Seance[]; texte: string } {
  const n = a.niveau, notes: string[] = [], sortie: Seance[] = [], fin = plus(lundiDe(c.debut), 7 * c.semaines - 1);
  const sports = c.sports.length ? c.sports : ["Vélo"], principal = sportPrincipal(sports, a.objectif), triathlon = /triathlon|ironman|half|70\.3/i.test(a.objectif);
  const garde = c.remplacer ? [] : a.prevues.filter((s) => s.d >= c.debut && s.d <= fin && s.sport !== "Repos");
  // Ce qui compte pour l'enchaînement : le plan déjà là, même hors de la période.
  const durs = new Set(a.prevues.filter((s) => (s.d < c.debut || s.d > fin || !c.remplacer) && estDure(s)).map((s) => s.d));

  // Ce qu'on travaille.
  const fractionnables = sports.filter((s) => (s === "Vélo" || s === "Course") && !c.sansFractionne.includes(s) && !(a.douleur && s === "Course"));
  let accents = c.accents.filter((x) => FAMILLES[x]);
  if (!accents.length) accents = /marathon|semi|21|42/i.test(a.objectif) ? ["seuil", "vo2"] : /\b(5|10) ?km/i.test(a.objectif) ? ["vo2", "seuil"] : /col|cyclo|fondo|montagne/i.test(a.objectif) ? ["seuil", "force", "vo2"] : n === 1 ? ["tempo", "vo2"] : ["seuil", "vo2"];
  else if (accents.length === 1 && n < 3) accents = [accents[0], accents[0] === "seuil" ? "vo2" : "seuil"];

  // Volume : ce que dit le coach, sinon ce que l'athlète fait vraiment, sinon le temps annoncé.
  const reel = a.moyenne / 3600;
  let H = c.heures ?? (reel > 1 ? Math.min(a.heuresDites ?? 99, reel * 1.08) : a.heuresDites ? a.heuresDites * (n > 2 ? 0.85 : 0.7) : [3, 5, 8, 11][n - 1]);
  H = Math.min(H, 25);
  if (!c.heures && reel <= 1 && !a.heuresDites) notes.push(`Volume estimé d'après le niveau, faute de sorties enregistrées : dis-moi combien d'heures par semaine.`);
  const doublettes = c.doublettes || (n === 4 && H > 11);

  let testAFaire = !a.ftp && !a.testPrevu && !c.sansTest && fractionnables.includes("Vélo"), kDur = 0, kNat = 0, capee = false;
  const cles: string[] = [], vus = new Set<string>();
  for (let w = 0; w < c.semaines; w++) {
    const lundi = plus(lundiDe(c.debut), 7 * w), jours = Array.from({ length: 7 }, (_, i) => plus(lundi, i)).filter((d) => d >= c.debut), allege = w % 4 === 3 && n > 1;
    const dites = jours.some((d) => a.dispos.has(d)) && !c.ignorerDispos, fixes = garde.filter((s) => s.d >= lundi && s.d <= plus(lundi, 6));
    // Place de chaque jour, en minutes.
    const place = new Map(jours.map((d) => {
      const we = numJour(d) % 6 === 0, m = c.ignorerDispos ? undefined : a.dispos.get(d), libre = we ? [90, 150, 210, 300][n - 1] : [60, 75, 105, 135][n - 1];
      if (c.repos.includes(numJour(d)) || fixes.some((s) => s.d === d)) return [d, 0];
      return [d, m === undefined ? (dites ? 0 : libre) : m >= 600 ? Math.round(libre * 1.3) : m];
    }));
    const ouverts = jours.filter((d) => place.get(d)! >= 25);
    if (!ouverts.length) continue;
    let cible = H * 60 * (c.heures ? [1, 1, 1, 0.65] : [0.95, 1, 1.06, 0.62])[w % 4] * jours.length / 7;
    const max = ouverts.reduce((s, d) => s + place.get(d)!, 0);
    cible -= fixes.reduce((s, x) => s + total(x.blocs), 0);
    if (dites && max < cible * 0.95) { cible = max; capee = true; }
    const nbMax = Math.min(ouverts.length, c.parSemaine ?? 9, [4, 5, 6, 7][n - 1]);

    // La longue : le week-end si possible.
    const poids = (d: string) => place.get(d)! + (numJour(d) === 0 ? 30 : numJour(d) === 6 ? 20 : 0) + (c.longue === numJour(d) ? 1e4 : 0) - (durs.has(plus(d, -1)) || durs.has(plus(d, 1)) ? 40 : 0);
    const longue = nbMax > 1 || c.longue !== null ? [...ouverts].sort((x, y) => poids(y) - poids(x))[0] : null;

    // Les jours durs : jamais collés, ni entre eux, ni au plan déjà prévu.
    let q = !fractionnables.length ? 0 : Math.max(0, Math.min([1, 2, 2, 3][n - 1], nbMax - 1 - (nbMax > 4 ? 1 : 0)) - (allege ? 1 : 0) - fixes.filter(estDure).length);
    if (n === 4 && q === 3 && !(H >= 9 && ouverts.length >= 6)) q = 2;
    if (c.accents.includes("endurance") && !accents.some((x) => c.accents.includes(x))) q = Math.min(q, 1);
    if (a.douleur) q = Math.min(q, 1);
    const possibles = ouverts.filter((d) => d !== longue && place.get(d)! >= 40 && !durs.has(plus(d, -1)) && !durs.has(plus(d, 1)));
    let choix: string[] = [];
    for (; q > 0 && !choix.length; q--) {
      const l = combinaisons(possibles, q).filter((x) => x.every((d, i) => !i || x[i - 1] < plus(d, -1)));
      const note = (x: string[]) => {
        const ecarts = x.slice(1).map((d, i) => (Date.parse(d) - Date.parse(x[i])) / 864e5);
        return Math.min(...ecarts, 3) * 10 + x.reduce((s, d) => s + Math.min(place.get(d)!, 90) / 10 - (longue === plus(d, 1) ? 5 : 0) - (longue === plus(d, -1) || (numJour(d) === 1 && numJour(longue ?? d) === 0) ? 12 : 0), 0);
      };
      if (l.length) { choix = l.sort((x, y) => note(y) - note(x))[0]; break; }
    }
    if (nbMax === 1 && fractionnables.length && !a.douleur && !choix.length && possibles.length) choix = [possibles[0]];

    const semaine: Seance[] = [], prend = (d: string) => semaine.filter((x) => x.d === d).reduce((s, x) => s + total(x.blocs) + (x.blocs ? 0 : 35), 0);
    const ajoute = (d: string, sport: string, modele: string, D: number | null, s: number, facile = false) => {
      if (modele === "velo_long" && D! < 75) modele = "velo_endurance";
      if (modele === "course_long" && D! < 50) modele = "course_endurance";
      const ht = sport === "Vélo" && (c.ht || modele === "test") && !(modele === "velo_long" && (D ?? 0) > 120 && !c.maxHt), v = { n, s, ht, facile, D: ht && c.maxHt && (D ?? 999) > c.maxHt ? c.maxHt : D };
      const x = modele === "test" ? { titre: "Test FTP HT", detail: "", blocs: null } : construire(modele, v);
      semaine.push({ d, sport, ...x, modele });
      return total(semaine.at(-1)!.blocs) || (modele === "test" ? 60 : 35);
    };

    // Séances dures : l'accent change à chaque fois, le sport aussi si possible.
    const etape = allege ? 0 : Math.min(2, a.pas + w % 4);
    choix.forEach((d, k) => {
      const f = accents[kDur % accents.length], S = fractionnables[(k + w) % fractionnables.length], l = FAMILLES[f][S];
      let modele = l[(w + Math.floor(kDur / accents.length)) % l.length];
      if (n === 1 && /anaerobie|force|vitesse|varie/.test(modele)) modele = S === "Vélo" ? "velo_vo2_long" : "course_vo2_long";
      const test = testAFaire && S === "Vélo";
      if (test) { testAFaire = false; modele = "test"; }
      const naturel = modele === "test" ? 60 : total(construire(modele, { n, s: etape, D: null, ht: false }).blocs), p = place.get(d)!;
      ajoute(d, S, modele, naturel > p ? p : null, etape);
      durs.add(d); kDur++; vus.add(test ? "test" : f);
      if (w === 0 || !cles.length) cles.push(`${jourLong(d)} ${test ? "test FTP" : NOMS[f]} ${S === "Vélo" ? "à vélo" : "en course"}`);
    });

    // La longue, dans le sport de l'objectif. Avec des blocs soutenus seulement si elle n'est pas collée à un jour dur.
    if (longue && !(nbMax === 1 && choix.length)) {
      const pied = principal === "Course", vraie = (a.longues.get(principal) ?? 0) / 60, p = place.get(longue)!, ideal = pied ? [55, 80, 105, 130][n - 1] : [90, 150, 210, 270][n - 1];
      let D = Math.min(ideal, p, Math.max(cible * (pied ? 0.3 : 0.38), pied ? 40 : 60), vraie ? Math.max(vraie * 1.15, 45) : 1e3) * (allege ? 0.7 : 1);
      if (c.ht && c.maxHt && !pied) D = Math.min(D, c.maxHt);
      ajoute(longue, principal === "Natation" ? "Natation" : principal, principal === "Natation" ? "nat_endurance" : pied ? "course_long" : "velo_long", Math.max(30, cinq(D)), etape, allege || choix.length > 2 || a.douleur || c.sansFractionne.includes(principal) || durs.has(plus(longue, -1)) || durs.has(plus(longue, 1)));
    }

    // Le reste : du facile, réparti entre les sports et les jours encore libres.
    const parts = new Map(sports.map((s) => [s, s === "Musculation" ? 0.06 : s === "Natation" ? (triathlon ? 0.22 : 0.18) : s === principal ? 0.5 : 0.35])), somme = [...parts.values()].reduce((x, y) => x + y, 0);
    const fait = (s: string) => semaine.filter((x) => x.sport === s).reduce((t, x) => t + (total(x.blocs) || 35), 0) + fixes.filter((x) => x.sport === s).reduce((t, x) => t + total(x.blocs), 0);
    const plafond = (s: string) => s === "Vélo" ? (c.ht ? Math.min(c.maxHt ?? 999, [45, 60, 75, 90][n - 1]) : [75, 105, 150, 180][n - 1]) : s === "Course" ? [40, 55, 70, 80][n - 1] : s === "Natation" ? [40, 45, 55, 60][n - 1] : 40, plancher = (s: string) => s === "Vélo" ? (c.ht ? 45 : [40, 45, 60, 60][n - 1]) : s === "Natation" ? 40 : s === "Musculation" ? 35 : [30, 35, 40, 45][n - 1];
    const reste = () => cible - semaine.reduce((t, x) => t + (total(x.blocs) || 35), 0);
    // Sans fractionné, une séance facile sur deux accélère doucement, pour varier.
    const varie = (s: string) => !allege && !a.douleur && !choix.length && !semaine.some((x) => x.modele?.endsWith("_progressif")) && (w % 2 === 0 || semaine.some((x) => x.sport === s));
    const facile = (d: string, minutes: number, recup: boolean): boolean => {
      const dejaLa = semaine.filter((x) => x.d === d), voisin = [plus(d, -1), plus(d, 1)].flatMap((j) => [...semaine, ...sortie].filter((x) => x.d === j)), libre = place.get(d)! - prend(d);
      const ok = sports.filter((s) => !dejaLa.some((x) => x.sport === s) && libre >= plancher(s) && !(s === "Musculation" && (durs.has(plus(d, 1)) || semaine.filter((x) => x.sport === s).length > 1)) && !(s === "Natation" && semaine.filter((x) => x.sport === s).length > 2));
      if (!ok.length) return false;
      // Le sport le plus en retard sur sa part ; pas de course autour d'une course dure ou longue si on peut l'éviter.
      const retard = (s: string) => (parts.get(s)! / somme * cible - fait(s)) / 60 - (s === "Course" && voisin.some((x) => x.sport === "Course" && (estDure(x) || x.modele === "course_long")) ? 0.8 : 0) - (recup && s === "Course" ? 1.5 : 0);
      const S = ok.sort((x, y) => retard(y) - retard(x))[0], D = cinq(Math.min(Math.max(minutes, plancher(S)), plafond(S), libre, recup ? 50 : 999));
      if (D < Math.min(plancher(S), libre)) return false;
      const m = S === "Vélo" ? (recup && n > 1 ? "velo_recup" : varie("Vélo") ? "velo_progressif" : "velo_endurance") : S === "Course" ? (recup && n > 2 ? "course_recup" : varie("Course") ? "course_progressif" : "course_endurance") : S === "Natation" ? ["nat_technique", "nat_endurance", "nat_seuil"][recup || n === 1 ? 0 : kNat++ % 3] : "renfo";
      ajoute(d, S, m, Math.min(D, libre), etape);
      return true;
    };
    const pris = () => new Set(semaine.map((x) => x.d)).size, libres = () => ouverts.filter((d) => !semaine.some((x) => x.d === d));
    while (pris() < nbMax && libres().length && reste() >= 25) {
      // Le jour le plus loin des séances déjà placées ; sinon le plus long.
      const loin = (d: string) => Math.min(9, ...semaine.map((x) => Math.abs(Date.parse(x.d) - Date.parse(d)) / 864e5)), d = libres().sort((x, y) => loin(y) - loin(x) || place.get(y)! - place.get(x)!)[0];
      const lendemain = [...semaine, ...sortie].some((x) => x.d === plus(d, -1) && estLongue(x)) && n > 1;
      if (!facile(d, reste() / Math.max(1, nbMax - pris()) * (place.get(d)! > 120 ? 1.2 : 1), lendemain)) place.set(d, 0), ouverts.splice(ouverts.indexOf(d), 1);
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
    sortie.push(...semaine.sort((x, y) => x.d < y.d ? -1 : x.d > y.d ? 1 : +estDure(y) - +estDure(x)));
  }
  if (!sortie.length) throw new Error(garde.length ? "tous les jours de cette période ont déjà une séance : mets « remplacer » si le coach veut refaire ces semaines, sinon choisis une autre date de début" : "aucun jour disponible sur cette période : demande au coach quels jours utiliser");

  const l = [`Voici ${sortie.length} séances, du ${enClair(sortie[0].d)} au ${enClair(sortie.at(-1)!.d)}, dosées pour un niveau « ${NIVEAUX[n - 1]} »${a.pourquoi ? ` (${a.pourquoi})` : ""}.`, ""];
  if (cles.length) l.push(`- **Séances dures** la première semaine : ${cles.join(", ")}.${c.semaines > 1 ? " Ensuite, les formats changent et les efforts s'allongent." : ""} Toujours au moins un jour facile entre deux.`);
  else l.push("- **Pas de séance dure** : que du facile.");
  const lg = sortie.find((x) => estLongue(x));
  if (lg) l.push(`- **La longue** : ${jourLong(lg.d)}, ${heures(total(lg.blocs))}.`);
  if (vus.has("test")) l.push("- **FTP inconnue** : le test vient en premier. Les watts des séances suivantes s'affichent dès que le résultat est noté.");
  if (c.semaines > 3 && n > 1) l.push("- **La quatrième semaine** est allégée.");
  if (capee) l.push("- Je suis resté dans les **disponibilités** indiquées par l'athlète. Elles limitent le volume : dis-moi si on peut les dépasser.");
  if (garde.length) l.push(`- J'ai gardé ${garde.length === 1 ? "la séance déjà prévue" : `les ${garde.length} séances déjà prévues`} et construit autour.`);
  if (a.douleur) l.push("- Une **douleur** est notée récemment : pas d'intensité en course, à toi de voir s'il faut alléger encore.");
  for (const x of notes) l.push("- " + x);
  l.push("", "Dis-moi ce que tu veux changer.");
  return { seances: sortie, texte: l.join("\n") };
}
