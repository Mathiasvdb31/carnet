// Le catalogue : l'IA choisit une séance et une durée, ce fichier en fait une séance complète et cohérente,
// dosée selon le niveau. « p » est la part du seuil : FTP à vélo, vitesse au seuil en course et en natation.
export type Bloc = { min: number; z: number; p?: number };
export type Niveau = 1 | 2 | 3 | 4;
export const NIVEAUX = ["débutant", "régulier", "entraîné", "haut niveau"];
// n : niveau ; s : étape de progression (0 à 2) ; D : durée voulue ; facile : longue sans blocs soutenus.
export type Voulu = { n: Niveau; s: number; D: number | null; ht: boolean; facile?: boolean };
type Faite = { titre: string; detail: string; blocs: Bloc[] | null };

const b = (min: number, z: number, p?: number): Bloc => p ? { min, z, p } : { min, z };
const bornes = (l: number[]) => (p: number) => { const i = l.findIndex((x) => p <= x + 1e-9); return i < 0 ? 7 : i + 1; };
export const zoneVelo = bornes([0.55, 0.75, 0.9, 1.05, 1.2, 1.5]);
export const zoneCourse = bornes([0.735, 0.86, 0.96, 1.035, 1.11, 1.2]);
export const total = (l: Bloc[] | null) => (l ?? []).reduce((a, x) => a + x.min, 0);
export const heures = (m: number) => m < 60 ? `${Math.round(m)} min` : `${Math.floor(Math.round(m) / 60)} h${Math.round(m) % 60 ? " " + String(Math.round(m) % 60).padStart(2, "0") : ""}`;
const mn = (m: number) => m < 1 ? `${Math.round(m * 60)} s` : `${String(m).replace(".", ",")} min`;
const repete = (r: number, e: Bloc[], rec: Bloc | null) => Array.from({ length: r }, (_, i) => rec && i < r - 1 ? [...e, rec] : e).flat();
// Deux blocs identiques qui se suivent n'en font qu'un.
export const fondre = (l: Bloc[]) => l.reduce<Bloc[]>((a, x) => { const d = a.at(-1); if (d && d.z === x.z && d.p === x.p) d.min = +(d.min + x.min).toFixed(2); else a.push({ ...x, min: +x.min.toFixed(2) }); return a; }, []);

// Doses [répétitions, minutes, part du seuil] : une ligne par niveau, une colonne par semaine de progression.
type Dose = [number, number, number?];
const DOSES: Record<string, Dose[][]> = {
  velo_tempo: [[[2, 12], [2, 15], [3, 12]], [[3, 12], [3, 15], [2, 25]], [[3, 20], [2, 30], [3, 25]], [[3, 25], [2, 40], [3, 30]]],
  velo_sweetspot: [[[2, 10], [3, 10], [2, 15]], [[3, 12], [3, 15], [2, 20]], [[3, 15], [3, 18], [3, 20]], [[3, 20], [4, 18], [3, 25]]],
  velo_seuil: [[[3, 6], [3, 8], [4, 8]], [[3, 8], [3, 10], [4, 10]], [[3, 12], [4, 10], [3, 15]], [[4, 12], [3, 16], [3, 20]]],
  velo_vo2_long: [[[4, 2, 1.12], [5, 2, 1.12], [6, 2, 1.12]], [[4, 3, 1.12], [5, 3, 1.12], [6, 3, 1.12]], [[5, 3, 1.14], [5, 4, 1.1], [6, 4, 1.1]], [[5, 4, 1.12], [6, 4, 1.11], [5, 5, 1.09]]],
  velo_force: [[[3, 4], [4, 4], [4, 5]], [[4, 5], [5, 5], [5, 6]], [[5, 6], [6, 6], [5, 8]], [[6, 6], [5, 8], [6, 8]]],
  course_tempo: [[[2, 8], [2, 10], [3, 8]], [[2, 15], [3, 12], [2, 20]], [[3, 15], [2, 25], [3, 20]], [[3, 20], [2, 30], [3, 25]]],
  course_seuil: [[[4, 4], [4, 5], [3, 8]], [[3, 8], [4, 8], [3, 10]], [[3, 10], [4, 10], [5, 8]], [[4, 10], [3, 14], [5, 9]]],
  course_vo2_long: [[[5, 1.5], [5, 2], [6, 2]], [[5, 3], [6, 3], [5, 4]], [[6, 3], [5, 4], [6, 4]], [[6, 3], [7, 3], [6, 4]]],
};
const dose = (m: string, v: Voulu) => DOSES[m][v.n - 1][Math.min(v.s, 2)];

// Échauffement + partie dure + retour au calme, ajustés à la durée demandée : trop court, on retire des répétitions ; trop long, on ajoute du facile.
function monter(v: Voulu, reps: number, coeur: (r: number) => Bloc[], ech: Bloc[], retour: Bloc, facile: Bloc): { blocs: Bloc[]; reps: number } {
  let r = reps, e = ech.map((x) => ({ ...x })), c = { ...retour };
  const D = v.D, t = () => total(e) + total(coeur(r)) + c.min;
  if (D) {
    const mini = Math.max(2, Math.ceil(reps * 0.7));
    while (t() > D && r > mini) r--;
    if (t() > D && e.length > 1) e = [e[0]];
    if (t() > D) { e[0].min = Math.max(8, e[0].min - (t() - D)); c.min = Math.max(5, c.min - Math.max(0, t() - D)); }
    while (t() > D && r > 2) r--;
  }
  const manque = D ? D - t() : (5 - t() % 5) % 5, l = [...e, ...coeur(r)];
  // Un peu de facile s'ajoute au retour au calme, beaucoup fait un vrai bloc d'endurance.
  if (manque >= 20) l.push({ ...facile, min: +manque.toFixed(2) }, c);
  else if (manque > 0) { if (l[0].min + manque / 2 <= 25) { l[0].min = +(l[0].min + Math.ceil(manque / 2)).toFixed(2); c.min = +(c.min + manque - Math.ceil(manque / 2)).toFixed(2); } else c.min = +(c.min + manque).toFixed(2); l.push(c); }
  else l.push(c);
  return { blocs: fondre(l).filter((x) => x.min > 0), reps: r };
}

const pFacile = (n: Niveau) => [0.62, 0.66, 0.68, 0.7][n - 1], pPied = (n: Niveau) => [0.75, 0.77, 0.78, 0.79][n - 1];
const echVelo = (n: Niveau, eveil = true): Bloc[] => [b([10, 12, 15, 15][n - 1], 2, 0.62), ...(eveil && n > 1 ? repete(3, [b(1, 4, 0.98)], b(1, 1, 0.5)).concat(b(2, 1, 0.5)) : [])];
const echPied = (n: Niveau): Bloc[] => [b([12, 15, 20, 20][n - 1], 2, pPied(n) - 0.02)];
const retourVelo = (n: Niveau) => b(n > 2 ? 10 : 8, 1, 0.5), retourPied = (n: Niveau) => b(n > 2 ? 10 : 8, 1, 0.7);
const DUR = "Trop dur pour finir proprement : baisse de 5 %, ne force pas.";

type Modele = { sport: string; aide: string; dur?: boolean; min?: Niveau; faire: (v: Voulu) => Faite };
// Temps trop court pour la dose prévue : les efforts raccourcissent, sans descendre sous une durée utile.
function ajuster(v: Voulu, m: number, faire: (m: number) => { blocs: Bloc[]; reps: number }) {
  let q = m, x = faire(q);
  while (v.D && total(x.blocs) > v.D + 0.5 && q > 1.5) { q = q > 10 ? q - 2 : q > 3 ? q - 1 : q - 0.5; x = faire(q); }
  return { ...x, m: q };
}
const velo = (code: string, nom: string, p: number, z: number, rec: (m: number) => number, detail: string) => (v: Voulu): Faite => {
  const [r, m0, q] = dose(code, v), x = ajuster(v, m0, (m) => monter(v, r, (k) => repete(k, [b(m, z, q ?? p)], b(rec(m), 1, 0.5)), echVelo(v.n, z > 3), retourVelo(v.n), b(0, 2, pFacile(v.n))));
  return { titre: `${nom} ${x.reps} × ${mn(x.m)}`, detail, blocs: x.blocs };
};
const pied = (code: string, nom: string, p: number, z: number, rec: (m: number) => number, detail: string) => (v: Voulu): Faite => {
  const [r, m0] = dose(code, v), x = ajuster(v, m0, (m) => monter(v, r, (k) => repete(k, [b(m, z, p)], b(rec(m), 1, 0.68)), echPied(v.n), retourPied(v.n), b(0, 2, pPied(v.n))));
  return { titre: `${nom} ${x.reps} × ${mn(x.m)}`, detail, blocs: x.blocs };
};
// Séries d'efforts courts : [séries, répétitions].
function courts(v: Voulu, series: number, reps: number, on: Bloc, off: Bloc, entre: Bloc, ech: Bloc[], retour: Bloc, facile: Bloc) {
  const t = total(ech) + retour.min + series * reps * (on.min + off.min) + (series - 1) * entre.min;
  if (v.D && t > v.D && series > 1) series--;
  if (v.D && v.D < 45) series = Math.min(series, 2);
  while (v.D && reps > 3 && 8 + 5 + series * reps * (on.min + off.min) + (series - 1) * entre.min > v.D) reps--;
  return { ...monter(v, series, (k) => repete(k, repete(reps, [on, off], null), entre), ech, retour, facile), nb: reps };
}
const metres = (m: number) => m >= 1000 ? `${Math.floor(m / 1000)} ${String(m % 1000).padStart(3, "0")} m` : `${m} m`;
function nage(v: Voulu, nom: string, but: string, coeur: (dist: number) => { texte: string; m: number }, z: number, p: number): Faite {
  const D = v.D ?? [40, 45, 60, 70][v.n - 1], dist = Math.round(D / 60 * [1600, 2200, 2900, 3500][v.n - 1] / 100) * 100, e = v.n > 1 ? 400 : 200, r = v.n > 1 ? 200 : 100;
  const x = coeur(dist - e - r), reste = Math.max(0, dist - e - r - x.m), part = (m: number) => Math.max(1, Math.round(m / dist * D));
  const bl = [b(part(e), 2, 0.85), b(part(x.m), z, p), ...(reste >= 100 ? [b(part(reste), 2, 0.88)] : []), b(0, 1, 0.8)];
  bl[bl.length - 1].min = Math.max(2, D - total(bl));
  return { titre: `${nom} ${metres(e + r + x.m + reste)}`, detail: `${but}\n${e} m souple, varie les nages.\n${x.texte}${reste >= 100 ? `\n${reste} m en endurance, bras longs.` : ""}\n${r} m souple.`, blocs: bl };
}

export const MODELES: Record<string, Modele> = {
  velo_recup: { sport: "Vélo", aide: "récupération, 30 à 60 min", faire: (v) => ({ titre: `Récupération ${heures(v.D ?? 45)}`, detail: "But : faire tourner les jambes, sans fatigue. Petit braquet, 90 à 100 tr/min. Tu dois finir mieux qu'au départ.", blocs: [b(v.D ?? 45, 1, 0.5)] }) },
  velo_endurance: { sport: "Vélo", aide: "endurance facile", faire: (v) => {
    const D = v.D ?? [60, 75, 90, 120][v.n - 1], p = pFacile(v.n), l: Bloc[] = [];
    if (v.ht && D >= 40) { // Sur home trainer : l'allure change un peu toutes les 10 à 15 minutes, pour casser la monotonie.
      l.push(b(10, 2, 0.6)); let k = 0;
      while (total(l) < D - 5) { const m = Math.min(k % 2 ? 5 : 12, D - 5 - total(l)); l.push(b(m, 2, k % 2 ? p + 0.05 : p - 0.02)); k++; }
      l.push(b(5, 1, 0.5));
    } else l.push(b(D, 2, p));
    return { titre: `Endurance ${heures(D)}`, detail: `But : construire ta base, sans fatigue. Tu peux parler en phrases complètes.${v.ht ? " Blocs de 12 min à 85-90 tr/min, puis 5 min un peu plus soutenues à 95-100 tr/min." : " 85 à 95 tr/min, reste facile même dans les bosses."}`, blocs: fondre(l) };
  } },
  velo_long: { sport: "Vélo", aide: "sortie longue, avec du tempo dès le niveau 3", faire: (v) => {
    const D = v.D ?? [90, 120, 180, 240][v.n - 1], p = pFacile(v.n);
    if (v.facile || v.n < 3 || D < 120 || (v.n === 4 && D < 140)) return { titre: `Sortie longue ${heures(D)}`, detail: "But : tenir longtemps à allure facile. Mange et bois dès la première demi-heure, puis toutes les 20 à 30 min.", blocs: [b(D, 2, p)] };
    const k = v.n === 4 ? 3 : 2, m = v.n === 4 ? 20 : 15, coeur = repete(k, [b(m, 3, 0.82)], b(10, 2, 0.62)), avant = Math.round((D - total(coeur)) * 0.6);
    return { titre: `Sortie longue ${heures(D)} avec ${k} × ${m} min tempo`, detail: "But : garder de la force quand la fatigue arrive. Pars facile, les blocs tempo se font en deuxième moitié, en montée régulière si possible. Mange toutes les 20 à 30 min.", blocs: fondre([b(avant, 2, p), ...coeur, b(D - avant - total(coeur), 2, 0.62)]) };
  } },
  velo_progressif: { sport: "Vélo", aide: "endurance qui accélère doucement, sans fractionné", faire: (v) => {
    const D = v.D ?? [45, 60, 75, 90][v.n - 1], k = (D - 15) / 3, p = pFacile(v.n);
    return { titre: `Progressif ${heures(D)}`, detail: "But : varier sans fractionné. L'allure monte un peu à chaque tiers, sans à-coup. 85 à 95 tr/min. À la fin tu respires plus fort, mais tu peux encore dire une phrase.", blocs: [b(10, 2, 0.6), b(+k.toFixed(1), 2, p), b(+k.toFixed(1), 2, 0.75), b(+(D - 15 - 2 * +k.toFixed(1)).toFixed(1), 3, 0.81), b(5, 1, 0.5)] };
  } },
  velo_tempo: { sport: "Vélo", aide: "tempo Z3 en blocs longs", faire: velo("velo_tempo", "Tempo", 0.82, 3, () => 5, "But : tenir longtemps une allure soutenue. 85 à 90 tr/min. Tu peux dire une phrase courte, pas tenir une conversation. " + DUR) },
  velo_sweetspot: { sport: "Vélo", aide: "juste sous le seuil (90 % FTP), blocs longs", dur: true, faire: velo("velo_sweetspot", "Sous le seuil", 0.9, 3, () => 5, "But : monter ta FTP avec beaucoup de temps de travail. 85 à 95 tr/min, souffle fort mais régulier. Le dernier bloc doit être aussi propre que le premier. " + DUR) },
  velo_seuil: { sport: "Vélo", aide: "seuil Z4, blocs de 8 à 20 min", dur: true, faire: velo("velo_seuil", "Seuil", 0.98, 4, (m) => m > 12 ? 6 : 4, "But : repousser ta FTP. 88 à 95 tr/min, respiration forte mais contrôlée. Pars légèrement en dedans sur le premier bloc. " + DUR) },
  velo_seuil_varie: { sport: "Vélo", aide: "seuil avec relances au-dessus", dur: true, min: 2, faire: (v) => {
    const [r, k] = [[3, 3], [3, 3], [3, 4], [4, 4]][v.n - 1], x = monter(v, r, (q) => repete(q, repete(k, [b(2, 4, 0.94), b(1, 5, 1.08)], null), b(5, 1, 0.5)), echVelo(v.n), retourVelo(v.n), b(0, 2, pFacile(v.n)));
    return { titre: `Seuil varié ${x.reps} × ${k * 3} min`, detail: "But : encaisser les changements de rythme. 2 min juste sous le seuil, 1 min au-dessus, sans couper. Relance à la cadence, 95 tr/min et plus. " + DUR, blocs: x.blocs };
  } },
  velo_vo2_long: { sport: "Vélo", aide: "VO2max, efforts de 3 à 5 min", dur: true, faire: velo("velo_vo2_long", "VO2max", 1.12, 5, (m) => m <= 3 ? m : m - 1, "But : augmenter ta VO2max. 95 à 105 tr/min. Dur dès la 2e minute, et tu dois finir chaque effort au même niveau que le premier. Récupération vraiment facile. " + DUR) },
  velo_vo2_court: { sport: "Vélo", aide: "VO2max, séries de 30 s / 15 s ou 30 s / 30 s", dur: true, faire: (v) => {
    const [s, r] = [[[2, 6], [2, 8], [3, 6]], [[2, 10], [3, 8], [3, 10]], [[3, 9], [3, 11], [3, 12]], [[3, 11], [3, 12], [3, 12]]][v.n - 1][Math.min(v.s, 2)], off = v.n > 2 ? 0.25 : 0.5, p = v.n === 1 ? 1.12 : v.s > 1 ? 1.2 : 1.18;
    const x = courts(v, s, r, b(0.5, 5, p), b(off, 1, 0.5), b(4, 1, 0.5), echVelo(v.n, false), retourVelo(v.n), b(0, 2, pFacile(v.n)));
    return { titre: `VO2max ${x.reps} × (${x.nb} × 30 s / ${off * 60} s)`, detail: "But : passer beaucoup de temps près de ta VO2max. 100 tr/min et plus, effort fort mais pas un sprint. La fin de chaque série doit être très dure. Sur home trainer, coupe le mode ERG si la résistance suit mal. " + DUR, blocs: x.blocs };
  } },
  velo_anaerobie: { sport: "Vélo", aide: "efforts de 1 min très intenses", dur: true, min: 2, faire: (v) => {
    const [s, r] = [[1, 5], [2, 4], [2, 5], [3, 5]][v.n - 1], x = courts(v, s, r, b(1, 6, 1.35), b(2, 1, 0.5), b(5, 1, 0.5), echVelo(v.n), retourVelo(v.n), b(0, 2, pFacile(v.n)));
    return { titre: `Anaérobie ${x.reps} × (${x.nb} × 1 min)`, detail: "But : répéter des efforts très intenses. 100 tr/min et plus, relance franche dès la première seconde. Récupération très facile. Si tu perds plus de 10 % de puissance, arrête la série.", blocs: x.blocs };
  } },
  velo_sprint: { sport: "Vélo", aide: "sprints de 12 s, longues récupérations", faire: (v) => {
    const x = monter(v, [6, 8, 10, 12][v.n - 1], (k) => repete(k, [b(0.2, 7, 1.8)], b(3.8, 2, 0.58)), echVelo(v.n, false), retourVelo(v.n), b(0, 2, pFacile(v.n)));
    return { titre: `Sprints ${x.reps} × 12 s`, detail: "But : force et vitesse. À fond pendant 12 s, départ en danseuse, puis presque 4 min faciles. Sur home trainer, coupe le mode ERG. Les jambes doivent rester fraîches entre les sprints.", blocs: x.blocs };
  } },
  velo_force: { sport: "Vélo", aide: "force à basse cadence, 50 à 60 tr/min", min: 2, dur: true, faire: velo("velo_force", "Force", 0.88, 3, () => 3, "But : force dans les jambes. Gros braquet, 50 à 60 tr/min, assis, buste fixe. Le muscle travaille plus que le souffle. Douleur au genou : tu arrêtes.") },
  course_recup: { sport: "Course", aide: "footing de récupération, 25 à 45 min", faire: (v) => ({ titre: `Footing de récupération ${heures(v.D ?? [25, 30, 40, 45][v.n - 1])}`, detail: "But : récupérer en bougeant. Très lent, sur sol souple si possible.", blocs: [b(v.D ?? [25, 30, 40, 45][v.n - 1], 1, 0.7)] }) },
  course_endurance: { sport: "Course", aide: "endurance facile", faire: (v) => ({ titre: `Endurance ${heures(v.D ?? [35, 45, 60, 70][v.n - 1])}`, detail: "But : construire ta base. Tu peux parler en phrases complètes du début à la fin. Foulée légère, petits pas.", blocs: [b(v.D ?? [35, 45, 60, 70][v.n - 1], 2, pPied(v.n))] }) },
  course_long: { sport: "Course", aide: "sortie longue, avec allure marathon dès le niveau 3", faire: (v) => {
    const D = v.D ?? [50, 70, 95, 120][v.n - 1];
    if (v.facile || v.n < 3 || D < 75) return { titre: `Sortie longue ${heures(D)}`, detail: "But : courir longtemps à allure facile. Bois et teste ton ravitaillement au-delà d'une heure.", blocs: [b(D, 2, pPied(v.n))] };
    const [k, m] = v.n === 4 ? (v.s > 1 ? [3, 20] : v.s ? [2, 25] : [3, 15]) : (v.s > 1 ? [3, 15] : v.s ? [2, 20] : [3, 10]), coeur = repete(k, [b(m, 3, 0.88)], b(5, 2, pPied(v.n) - 0.02));
    if (D - total(coeur) < 30) coeur.splice(2);
    const nb = coeur.length > 2 ? k : 1, avant = Math.max(20, D - total(coeur) - 10);
    return { titre: `Sortie longue ${heures(avant + total(coeur) + 10)} avec ${nb > 1 ? nb + " × " : ""}${m} min allure marathon`, detail: "But : tenir l'allure marathon sur des jambes fatiguées. Pars vraiment facile, puis cours les blocs au train, relâché. Prends ton ravitaillement comme en course.", blocs: fondre([b(avant, 2, pPied(v.n)), ...coeur, b(10, 1, 0.7)]) };
  } },
  course_progressif: { sport: "Course", aide: "footing qui accélère : endurance, tempo, seuil", faire: (v) => {
    const D = v.D ?? [35, 45, 60, 70][v.n - 1], a = Math.round(D * 0.6), c = Math.round(D * 0.13);
    return { titre: `Progressif ${heures(D)}`, detail: "But : apprendre à accélérer sans te crisper. Facile, puis soutenu, et les dernières minutes au seuil. Finis avec de la réserve.", blocs: [b(a, 2, pPied(v.n)), b(D - a - c, 3, 0.89), b(c, 4, 0.98)] };
  } },
  course_tempo: { sport: "Course", aide: "tempo Z3, allure marathon à semi", faire: pied("course_tempo", "Tempo", 0.91, 3, () => 3, "But : courir longtemps à allure soutenue. Souffle régulier, foulée relâchée. Tu peux dire quelques mots. " + DUR) },
  course_seuil: { sport: "Course", aide: "seuil Z4, blocs de 8 à 15 min", dur: true, faire: pied("course_seuil", "Seuil", 1, 4, (m) => m > 10 ? 3 : 2, "But : repousser ton seuil. Allure la plus régulière possible, récupération en trottinant. Avant : éducatifs et 3 accélérations de 80 m. Le dernier bloc doit être le meilleur, pas le premier. " + DUR) },
  course_vo2_long: { sport: "Course", aide: "VO2max, efforts de 2 à 4 min", dur: true, faire: pied("course_vo2_long", "VO2max", 1.08, 5, (m) => m <= 2 ? 1.5 : m <= 3 ? 2 : 2.5, "But : augmenter ta VO2max. Avant : éducatifs et 4 accélérations de 80 m. Chaque effort à la même allure, récupération en trottinant. Arrête si la foulée se dégrade.") },
  course_vo2_court: { sport: "Course", aide: "VO2max, séries de 30 s / 30 s", dur: true, faire: (v) => {
    const [s, r] = [[[1, 10], [1, 12], [2, 8]], [[2, 10], [2, 12], [3, 8]], [[2, 14], [3, 10], [3, 12]], [[3, 11], [3, 12], [3, 12]]][v.n - 1][Math.min(v.s, 2)];
    const x = courts(v, s, r, b(0.5, 5, 1.1), b(0.5, 1, 0.65), b(3, 1, 0.65), echPied(v.n), retourPied(v.n), b(0, 2, pPied(v.n)));
    return { titre: `VO2max ${x.reps > 1 ? `${x.reps} × ` : ""}(${x.nb} × 30 s / 30 s)`, detail: "But : VO2max sans trop charger les jambes. 30 s vite mais relâché, 30 s en trottinant, jamais arrêté. Avant : éducatifs et 3 accélérations.", blocs: x.blocs };
  } },
  course_vitesse: { sport: "Course", aide: "200 m rapides, technique de course", dur: true, min: 2, faire: (v) => {
    const x = monter(v, [6, 8, 10, 12][v.n - 1] + Math.min(v.s, 2), (k) => repete(k, [b([0.8, 0.75, 0.65, 0.55][v.n - 1], 6, 1.17)], b(1.5, 1, 0.65)), echPied(v.n), retourPied(v.n), b(0, 2, pPied(v.n)));
    return { titre: `Vitesse ${x.reps} × 200 m`, detail: "But : vitesse et belle foulée. Rapide mais relâché, sur piste ou plat. Avant : éducatifs et 4 accélérations. Arrête dès que tu forces pour garder l'allure.", blocs: x.blocs };
  } },
  course_cotes: { sport: "Course", aide: "côtes de 45 s à 1 min", dur: true, faire: (v) => {
    const x = monter(v, [6, 8, 10, 12][v.n - 1] + Math.min(v.s, 2), (k) => repete(k, [b(v.n > 2 ? 1 : 0.75, 5)], b(v.n > 2 ? 2 : 1.75, 1)), echPied(v.n), retourPied(v.n), b(0, 2, pPied(v.n)));
    return { titre: `Côtes ${x.reps} × ${v.n > 2 ? "1 min" : "45 s"}`, detail: "But : force et foulée. Pente de 5 à 8 %, grands genoux, bras actifs, à l'effort et pas au chrono. Redescends en trottinant.", blocs: x.blocs };
  } },
  course_enchaine: { sport: "Course", aide: "course juste après le vélo (triathlon)", faire: (v) => { const D = v.D ?? [15, 20, 30, 40][v.n - 1], a = Math.round(D / 3); return { titre: `Enchaînement ${heures(D)} après le vélo`, detail: "But : habituer les jambes à courir après le vélo. Pars dans les 5 min qui suivent la descente du vélo. Petite foulée rapide au début.", blocs: v.n > 2 ? [b(a, 3, 0.89), b(D - a, 2, pPied(v.n))] : [b(D, 2, pPied(v.n))] }; } },
  nat_technique: { sport: "Natation", aide: "technique", faire: (v) => nage(v, "Technique", "But : mieux glisser, sans te fatiguer.", (d) => { const k = Math.max(4, Math.min(16, Math.round(d * 0.5 / 50))); return { m: k * 50, texte: `${k} × 50 m : 25 m éducatif (rattrapé, un bras, poings fermés), 25 m nage complète, 15 s de repos.` }; }, 2, 0.85) },
  nat_endurance: { sport: "Natation", aide: "endurance", faire: (v) => nage(v, "Endurance", "But : nager longtemps avec la même technique.", (d) => { const m = v.n > 2 ? 400 : 200, k = Math.max(2, Math.floor(d / m)); return { m: k * m, texte: `${k} × ${m} m à allure facile et régulière, 20 s de repos. Respire tous les 3 temps si tu peux.` }; }, 2, 0.9) },
  nat_seuil: { sport: "Natation", aide: "seuil, séries de 100 à 200 m", faire: (v) => nage(v, "Seuil", "But : tenir une allure soutenue.", (d) => { const m = v.n > 2 && v.s ? 200 : 100, k = Math.max(4, Math.min([8, 10, 16, 20][v.n - 1] * 100 / m, Math.floor(d * 0.8 / m))); return { m: Math.floor(k) * m, texte: `${Math.floor(k)} × ${m} m à ton allure de 1 500 m, ${m === 100 ? 15 : 20} s de repos. Toutes les répétitions au même temps.` }; }, 4, 1) },
  nat_vitesse: { sport: "Natation", aide: "vitesse, 50 m rapides", faire: (v) => nage(v, "Vitesse", "But : vitesse de bras.", (d) => { const k = Math.max(6, Math.min([8, 12, 16, 20][v.n - 1], Math.floor(d * 0.6 / 50))); return { m: k * 50, texte: `${k} × 50 m rapides, 30 s de repos. Garde de longs appuis, même quand ça brûle.` }; }, 5, 1.08) },
  renfo: { sport: "Musculation", aide: "renforcement 30 à 45 min", faire: (v) => ({ titre: `Renforcement ${heures(v.D ?? 35)}`, detail: `But : protéger le dos, les hanches et les genoux. ${v.n > 2 ? 3 : 2} tours, 45 s de repos entre les exercices :\n- planche 45 s, planche de côté 30 s de chaque côté\n- squats ${v.n > 2 ? "sautés 10, puis squats sur une jambe 8 par jambe" : "15"}\n- fentes 10 par jambe\n- pont fessier sur une jambe 12 par jambe\n- montées sur la pointe des pieds 20\nPropre plutôt que vite.`, blocs: null }) },
};
// Dure : au moins 8 min à 88 % du seuil ou plus (côtes et sprints comptent selon le catalogue).
export const effort = (l: Bloc[] | null) => (l ?? []).reduce((a, x) => a + ((x.p ?? (x.z >= 4 ? 1 : 0)) >= 0.88 && x.z >= 3 ? x.min : 0), 0);
// Séance d'un autre coach sans déroulé : le titre dit souvent si elle est dure.
const INTENSE = /seuil|vo2|pma|fractionn|interval|sprint|anaérobie|c[ôo]tes\b|comp[ée]tition|\btest\b|\d\s*[x×]\s*\(?\d/i;
export const estDure = (x: { sport: string; titre?: string; blocs: Bloc[] | null; modele?: string }) => {
  if (x.modele && MODELES[x.modele]) return !!MODELES[x.modele].dur;
  if (x.sport !== "Vélo" && x.sport !== "Course") return false;
  if (!x.blocs?.length) return INTENSE.test(x.titre ?? "");
  return x.blocs.reduce((a, y) => a + (y.z >= 6 ? 2 : y.z === 5 ? 1.8 : (y.p ?? (y.z === 4 ? 1 : 0)) >= 0.88 ? 1 : 0) * y.min, 0) >= 8;
};
export const CODES = Object.keys(MODELES);

// Le catalogue donné à l'IA, limité aux sports utiles.
export const catalogue = (sports: Set<string>, n: Niveau) => Object.entries(MODELES).filter(([, m]) => sports.has(m.sport) && n >= (m.min ?? 1)).map(([k, m]) => `${k} (${m.aide}${m.dur ? ", DUR" : ""})`).join(" ; ");

export function construire(code: string, v: Voulu): Faite {
  const m = MODELES[code];
  if (!m) throw new Error("séance inconnue du catalogue");
  const x = m.faire({ ...v, D: v.D && v.D >= 15 ? Math.min(v.D, 480) : null });
  return { ...x, titre: x.titre + (v.ht && m.sport === "Vélo" ? " HT" : "") };
}

// Repères d'allure en course, à partir de l'allure au seuil (secondes par km).
export const allure = (s: number) => `${Math.floor(Math.round(s) / 60)}:${String(Math.round(s) % 60).padStart(2, "0")}`;
export const reperesCourse = (T: number) => `endurance ${allure(T * 1.2)} à ${allure(T * 1.35)}, tempo ${allure(T * 1.07)} à ${allure(T * 1.14)}, seuil ${allure(T)}, VO2max ${allure(T * 0.92)}, 200 m rapides ${allure(T * 0.855)} par km`;
