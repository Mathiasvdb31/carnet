// Lit une consigne dictée, sans IA : les jours, les types de séance, les durées, « cette semaine rien », « que 3 par semaine », « plus facile ».
// Ce qui est entièrement compris (« sur ») se fait tout de suite. Le reste va à l'IA, avec cette lecture pour l'aider.
import { numJour, plus } from "./dates.ts";

const JOURS = ["dimanche", "lundi", "mardi", "mercredi", "jeudi", "vendredi", "samedi"];
const lundiDe = (d: string) => plus(d, -((numJour(d) + 6) % 7));

export type Ordre = { d: string; type: string | null; sport: string | null; min: number | null; km: number | null; reps: [number, number] | null; ht: boolean; de?: string };
// Ce qui change dans le cadre des semaines à construire. null : pas dit.
export type Demande = {
  par: number | null; parPlus: number; dures: number | null; duresPlus: number; faciles: number | null; accents: string[]; exclure: string[]; charge: number; douce: boolean;
  heures: number | null; longueMax: number | null; longuePlus: number; seule: string | null; semaines: number | null; debut: string | null; jours: number[]; repos: number[]; sports: string[]; plan: boolean;
};
export type Lecture = { ordres: Ordre[]; vides: [string, string][]; retirer: string[]; retirerType: string[]; bouger: { de: string | null; type: string | null; a: string }[]; echange: [string, string][]; doser: { d: string; sens: number; plus: number }[]; indispo: { d: string; chaque: boolean }[]; demande: Demande; allure: number | null; reste: string[]; sur: boolean; rien: boolean };

const sansAccent = (t: string) => t.toLowerCase().normalize("NFD").replace(/[\u0300-\u036f]/g, "").replace(/[’‘`´]/g, "'").replace(/œ/g, "oe");
const MOTS: Record<string, number> = { deux: 2, trois: 3, quatre: 4, cinq: 5, six: 6, sept: 7, huit: 8, neuf: 9, dix: 10, douze: 12, quinze: 15, vingt: 20, trente: 30, quarante: 40, cinquante: 50, soixante: 60 };
export const simple = (t: string) => sansAccent(t).replace(/\best-ce que tu (?=peux|pourrais|saurais|sais)/g, "tu ")
  // « 50 min au lieu de 40 min mardi » : l'ancienne valeur ne compte pas.
  .replace(/ au lieu (?:des? |du |d')(?:la |l')?(?!lundi|mardi|mercredi|jeudi|vendredi|samedi|dimanche)[^,.;!?\n]{1,30}?(?= (?:le |pour )?(?:lundi|mardi|mercredi|jeudi|vendredi|samedi|dimanche|demain)|[,.;!?\n]|$)/g, "")
  .replace(/\b(?:une |1 )?demi[- ]?heure\b/g, "30 min").replace(/\b(?:trois|3) ?quarts? d'heure\b/g, "45 min").replace(/\b(?:un|1) quart d'heure\b/g, "15 min")
  .replace(/\bune? (?=heures?\b|h\b)/g, "1 ").replace(/\b(deux|trois|quatre|cinq|six|sept|huit|neuf|dix|douze|quinze|vingt|trente|quarante|cinquante|soixante)\b/g, (m) => String(MOTS[m]))
  .replace(/\b(une?|1) seule?\b/g, "1").replace(/\bvo ?2 ?(?:max)?\b/g, "vovo").replace(/\b30 ?(?:\/|-|sur) ?(?:30|15)\b/g, "trentetrente").replace(/\bz(?:one)? ?2\b/g, "endurance").replace(/\bz(?:one)? ?3\b/g, "tempo").replace(/\bz(?:one)? ?4\b/g, "seuil").replace(/\bz(?:one)? ?5\b/g, "vovo").replace(/×/g, "x").replace(/\s+/g, " ").trim();

const MOIS = "janvier|fevrier|mars|avril|mai|juin|juillet|aout|septembre|octobre|novembre|decembre", LM = MOIS.split("|");
const NOMBRE = "(\\d{1,2}|une?)", SEANCES = "(?:seances?|entrainements?|entrainement|sorties?|fois|runs?|jours?)";
const TYPES: [string, string][] = [
  ["longue", "(?:sorties? |seances? |footings? |courses? )?longues?(?: sorties?)?|long run"],
  ["endurance", "endurances?(?: fondamentales?)?|endus?|ef|footings?|faciles?|foncier|tranquilles?|cool"],
  ["vo2_court", "trentetrente"], ["vo2", "vovo|pma|vma"], ["seuil", "seuils?"], ["tempo", "tempos?"],
  ["fractionne", "fractionnes?|fractions?|intervalles?|intensites?|qualites?|dures?|rythme"],
  ["cotes", "cotes?|bosses?"], ["jeu", "fartleks?|jeux? d'allures?"], ["progressif", "progressifs?"], ["vitesse", "vitesse|sprints?"], ["force", "force"],
  ["recup", "recup(?:eration)?s?"], ["renfo", "renfo(?:rcement)?(?: musculaire)?|muscu(?:lation)?|gainage|ppg"],
  ["repos", "repos|off|relache|rien|aucune seance|pas (?:de |d')(?:seances?|entrainements?|sorties?)"],
];
const SPORTS: [string, string][] = [["ht", "home ?-?trainer|ht"], ["Vélo", "velo|rouler"], ["Course", "course a pied|courses?|a pied|courir|court|cap|running|run"], ["Natation", "natation|nager|nage|piscine"]];

// Les formes reconnues, de la plus précise à la plus générale.
const FORMES: [string, string][] = [
  ["allure", "seuils?,? (?:course )?(?:c'est |est |etait |: ?)?(?:en |a |de |= ?)?([3-8]) ?[:,.'] ?([0-5]\\d)(?: ?(?:min)?(?: ?(?:/|au|par|du) ?km)?)?"],
  ["longueur", "(?:(?:sortie |la )?longue (?:est |soit )?(plus courte|moins longue|trop longue|plus longue|trop courte)|(raccourcis|rallonge|allonge)(?:r)? (?:un peu )?la (?:sortie )?longue|(?:sortie )?longue de (\\d{1,2}) ?h ?(\\d\\d)?[^.,;]{0,18}trop (?:long|longue|dur)|longue (?:de )?(?:max(?:imum)?|pas plus de|jusqu'a) (?=\\d))"],
  ["dose", "(?:un peu )?(?:plus (longue?|courte?)(s?)|(\\d{1,3}) ?(?:min(?:utes?)?|mn) (?:de |en )?(moins|plus))"],
  ["moins", `(?:${NOMBRE} )?${SEANCES}(?: (dures?|de fractionne|fractionnee?s?|intenses?))? (?:de |en |d')?(moins|plus|supplementaires?)(?: dures?)?(?! (?:facile|dur|tranquille|leger|cool|intense|longue|courte))`],
  ["charge", "(?:(?:c'est|ca fait|c'etait) )?(?:un peu |beaucoup |bien |encore )?(?:(plus (?:facile|tranquille|leger|legere|doux|douce|cool|simple|calme)s?|moins (?:dur|dure|intense|charge|chargee|lourd|lourde|difficile)s?|trop (?:dur|dure|intense|lourd|lourde|charge|chargee|haut niveau|costaud|violent|difficile|haut)s?|alleges?(?:[- ](?:la|le|les|moi|lui))*|alleger|(?<=(?:c'est|ca fait|c'etait) (?:beaucoup |un peu )?)trop(?! (?:facile|leger|legere|tranquille|simple|court|longue?)(?![a-z])))|(plus (?:dur|dure|intense|costaud|charge|difficile)s?|trop (?:facile|leger|legere|tranquille|simple)s?|pas assez (?:dur|dure|intense|charge)s?|augmentes?|corses?))"],
  ["sem0", "cette semaine(?:[- ]ci)?|la semaine en cours|ce week ?-?end"],
  ["semK", "(?:la |ma |sa |une |pour )?(?:(\\d|premiere|deuxieme|seconde|troisieme|quatrieme) ?(?:ere|re|er|eme|ieme|e|nde|nd)? semaine|semaine (?:numero )?([1-4])(?! ?(?:x|h|min|seance|entrain|fois)))"],
  ["sem1", "(?:la |ma |sa )?semaine (?:prochaine|pro|qui vient|qui arrive)"],
  ["semS", "(?:la |ma |sa )?semaine (?:suivante|d'apres)|celle d'apres"],
  ["semX", "(?:ma|sa|la) semaine(?! (?:prochaine|pro|qui|suivante|d'apres))"],
  ["nbSem", "(?:(?:ces|ses|les|mes|pour|sur|de|pendant) )*([1-6]|une?) (?:prochaines? )?semaines?(?: a venir)?|(?:ses|mes|les|ces|ma|sa) prochaines? semaines?"],
  ["dates", `(?:${JOURS.join("|")})s?(?: prochain| qui vient)?(?: (\\d{1,2})(?!\\d)(?:er)?(?: (?:${MOIS}))?(?! ?(?:x|min|mn|h\\b|h\\d|heure|km|k\\b|fois|seance|entrain|endu|'|%|w\\b|m\\b|,\\d)))?`],
  ["date", `(\\d{1,2})(?:er)? (${MOIS})`],
  ["demain", "apres[- ]demain|demain|aujourd'hui|ce (?:soir|midi|matin)"],
  ["par", `(?:que |seulement |uniquement |juste )?${NOMBRE} (?:petites? )?${SEANCES}(?: (?:de course(?: a pied)?|a pied|de velo|de sport))?(?: (?:par|la|chaque|/) ?semaine)(?: (?:maxi?|maximum|seulement))?|(?:que |seulement |uniquement |juste )?${NOMBRE} (?:seances?|entrainements?)(?! (?:de |d'|en )?(?:${TYPES.map(([, r]) => r).join("|")})\\b)`],
  // « Il ne peut pas le jeudi », « pas dispo mardi », « il est fatigué », « il revient de vacances ».
  ["indispo", `(?:(?:il |elle |on |ca )?(?:ne )?(?:peut|pourra) (?:pas|plus)|(?:il |elle )?(?:n'est |n'a |ne sera |est |sera )?(?:pas|plus) (?:dispo(?:nible)?|libre|le temps|possible)|(?:il |elle )?(?:est |sera )?(?:indispo(?:nible)?|occupee?|absente?))(?: (?:du tout|s'entrainer|courir|rouler|venir))*(?= (?:le |les |ce |tous les |chaque )?(?:${JOURS.join("|")}|demain|aujourd)| ?[.,;!\\n]| ?$)`],
  ["fatigue", "(?:(?:il|elle) )?(?:(?:est|a|revient|rentre|reprend|sort|se sent) )?(?:(?:tres|un peu|bien|assez|encore) )*(?:fatiguee?|crevee?|epuisee?|(?:peu|mal) dormi|de vacances|(?:de|apres une?) (?:coupure|pause|arret))"],
  ["toutes", "(?:par|chaque|toutes les|a chaque|les 2) semaines?"],
  ["heures", "(\\d{1,2})(?:[.,](5))? ?(?:h|heures?)(?: de sport| d'entrainement)? (?:par|la|/) ?semaine"],
  ["reps", "(\\d{1,2}) ?(?:x|\\*|fois) ?(?!par|la)(\\d{1,3}(?:[.,]\\d)?) ?(minutes?|mins?|mn|'|secondes?|sec|s\\b|metres?|m\\b|km)?"],
  ["duree", "(\\d{1,2}) ?h(?:eures?)?(?: ?(\\d{2})(?: ?min(?:utes?)?)?(?![\\dx])| et demie?)?(?![a-z])|(\\d{1,3}) ?(?:minutes?|mins?|mn|')(?![a-z])"],
  ["km", "(\\d{1,3}(?:[.,]\\d)?) ?(?:km|kilometres?|k\\b)"],
  ["non", "(?:pas|sans|ni|jamais|evites?|eviter|aucune?)"],
  ["oter", "(?:retire|enleve|supprime|vire|annule|oublie|efface|vide)(?:s|r|z)?"],
  ["bouger", "(?:deplace|decale|bouge|reporte|avance|recule)(?:s|r|z)?"],
  ["changer", "(?:echange|inverse|intervertis)(?:s|r|z)?"],
  ["plan", "(?:prepare|refais|recommence|construis|organise|planifie|propose|programme|fais)(?:s|r|z)?(?:[- ](?:moi|lui|le|la|les))*(?= (?:un plan|son plan|un programme|ses|les|ces|mes|sa|ma|la|une|\\d|2|tout|le planning|son planning))|plan(?:ning)?|programme"],
  ["compte", `${NOMBRE} (?:(?:seances?|entrainements?|sorties?|petites?|vraies?) )?(?:de |d'|en )?(?=(?:${TYPES.map(([, r]) => r).join("|")})\\b)`],
  ...TYPES.map(([k, r]): [string, string] => ["t:" + k, r]),
  ...SPORTS.map(([k, r]): [string, string] => ["s:" + k, r]),
  ["fin", "[.!?;\\n]"], ["et", "et|puis|ensuite|,|\\+"], ["mot", "[a-z0-9'%/:-]+|[^\\s]"],
];
const RES = FORMES.map(([k, r]): [string, RegExp] => [k, new RegExp(/^(fin|et|mot|compte)$/.test(k) ? `(?:${r})` + (k === "et" ? "(?![a-z])" : "") : `(?:${r})(?![a-z])`, "y")]);

// Les petits mots qui ne changent rien au sens.
const VIDES = new Set(("rends rend change changer a ai ait alors dont apres as assez attention au aussi autre aux avec avoir bah beaucoup ben bien bon bonne bonjour bref c'est c ca car ce cela celle celui ces cette chaque choses comme coup d dans de deja des dessus dire dis dit dois doit donc du elle elles en encore enfin est et etait etre euh eux exactement faire fais fait faites faudra faudrait faut fera ferait genre hein il ils ici j' je juste l la laisse lait le les leur lui ma maintenant mais me merci mes met mets mettra mettrais mettre mettes mis mise moi mon ne n non nous notre ok on ou oui par parce parfait peu peut peux plait plaît plus plutot pour pourrais pourrait pouvoir premier pas qu que qui quoi reste sa salut sans se sera serait ses si sinon soit son sont sorte sortie sorties stp sur suis super svp seance seances entrainement entrainements juste ta te tes toi ton tout toute toutes tous trop tu top un une va vas vais veut veux vient viens voila voudrais voir vraiment vu y d'accord s'il ait ajoute ajouter ajoutes garde gardes garder change changer remplace remplacer remplaces place places placer prevois prevoir prevu prevue programme cale caler idee normal normalement compris comprends ainsi cas c'etait meme memes jour jours semaine semaines debut simplement peux-tu peut-etre mets-lui mets-moi fais-lui fais-moi ajoute-lui mets-la mets-le mets-en lui-meme viens dernier demande demandais voulais athlete athlete's personne type mode ambiance allure court courir courra fera faisait fasse fassent planning calendrier s").split(" "));
const petit = (m: string) => { const x = m.replace(/^(?:qu|jusqu|lorsqu|puisqu|[cdjlmnst])'/, ""); return VIDES.has(m) || VIDES.has(x) || /^[^a-z0-9]+$/.test(x) || x === ""; };

type Jeton = { k: string; m: RegExpExecArray; t: string };
function decouper(s: string): Jeton[] {
  const l: Jeton[] = [];
  for (let i = 0; i < s.length;) {
    if (s[i] === " ") { i++; continue; }
    // « d'1 h », « l'endu », « d'endurance » : l'article collé s'enlève.
    const art = /^(?:qu|jusqu|[dlnsmjtc])'(?=[a-z0-9])/.exec(s.slice(i, i + 8));
    if (art && !/^d'(?:accord|apres)|^c'e/.test(s.slice(i))) { i += art[0].length; continue; }
    for (const [k, re] of RES) {
      re.lastIndex = i;
      const m = re.exec(s);
      if (m && m[0]) { l.push({ k, m, t: m[0] }); i += m[0].length; break; }
    }
  }
  return l;
}
const nb = (x: string | undefined) => x === undefined ? null : /^un/.test(x) ? 1 : Number(x);
const ACCENT: Record<string, string> = { vo2: "vo2", vo2_court: "vo2", seuil: "seuil", tempo: "tempo", cotes: "montees", jeu: "jeu", vitesse: "vitesse", force: "force", progressif: "tempo" };
const DUR = new Set(["vo2", "vo2_court", "seuil", "tempo", "fractionne", "cotes", "jeu", "vitesse", "force"]);

// base : les séances dont on parle (proposition en attente, sinon le plan) ; semaines : combien de semaines elle couvre au plus.
export function lire(texte: string, auj: string, base: { d: string; sport: string }[] = [], nbSemaines: number | null = null): Lecture {
  const jetons = decouper(simple(texte).replace(new RegExp(`\\b(${JOURS.join("|")}),? (\\d{1,2}) min,? (?=\\d{1,3} ?(?:min|h)\\b)`, "g"), (m, j, n) => { for (let k = 0; k < 28; k++) if (Number(plus(auj, k).slice(8)) === Number(n) && JOURS[numJour(plus(auj, k))] === j) return `${j} ${n}, `; return m; })), cette = lundiDe(auj), dem: Demande = { par: null, parPlus: 0, dures: null, duresPlus: 0, faciles: null, accents: [], exclure: [], charge: 0, douce: false, heures: null, longueMax: null, longuePlus: 0, seule: null, semaines: null, debut: null, jours: [], repos: [], sports: [], plan: false };
  const L: Lecture = { ordres: [], vides: [], retirer: [], retirerType: [], bouger: [], echange: [], doser: [], indispo: [], demande: dem, allure: null, reste: [], sur: false, rien: false };
  let doute = false;
  const futures = base.filter((x) => x.d >= auj).map((x) => x.d).sort(), debutBase = futures.find((d) => lundiDe(d) > cette) ?? futures[0];
  // La première semaine du plan dont on parle.
  const vide0 = jetons.some((x, i) => x.k === "sem0" && jetons.slice(i + 1, i + 9).some((y) => y.k === "t:repos") && !jetons.slice(i + 1, i + 9).some((y) => y.k === "dates"));
  const semaine1 = debutBase && !vide0 ? lundiDe(debutBase) : numJour(auj) === 0 || numJour(auj) >= 3 || vide0 ? plus(cette, 7) : cette;
  const dit = jetons.find((x) => x.k === "nbSem" && x.m[1])?.m[1], duree = nb(dit) ?? nbSemaines ?? (futures.length ? Math.round((Date.parse(lundiDe(futures.at(-1)!)) - Date.parse(semaine1)) / 6048e5) + 1 : 0);
  let sem: string | null = null, semDite = false, dernier: string | null = null; // lundi de la semaine en cours de lecture ; dernier jour lu
  const pris = new Set<string>(), sems = new Set<string>();

  const dateDe = (j: Jeton): string | null => {
    if (j.k === "demain") return /apres/.test(j.t) ? plus(auj, 2) : /demain/.test(j.t) ? plus(auj, 1) : auj;
    if (j.k === "date" || j.m[1]) {
      const n = Number(j.m[1]), mois = LM.findIndex((x) => j.t.includes(x)), cible = JOURS.findIndex((x) => j.t.startsWith(x));
      for (let k = 0; k < 200; k++) { const d = plus(auj, k); if (Number(d.slice(8)) === n && (mois < 0 || Number(d.slice(5, 7)) === mois + 1)) { if (cible >= 0 && numJour(d) !== cible) { if (mois < 0) continue; doute = true; } sem = lundiDe(d); dernier = d; return d; } }
      doute = true; return null;
    }
    const cible = JOURS.findIndex((x) => j.t.startsWith(x)), rang = (cible + 6) % 7;
    if (/prochain|qui vient/.test(j.t) && !semDite) { const d = plus(auj, ((cible - numJour(auj) + 7) % 7) || 7); sem = lundiDe(d); dernier = d; return d; }
    if (sem === null) { // Premier jour cité : dans le plan dont on parle, sinon le prochain jour de ce nom.
      const proche = plus(auj, ((cible - numJour(auj) + 7) % 7) || 7);
      const connu = futures.find((d) => d > auj && numJour(d) === cible);
      sem = connu ? lundiDe(connu) : debutBase || vide0 ? semaine1 : lundiDe(proche);
      if (plus(sem, rang) <= auj) sem = plus(sem, 7);
    } else if (dernier && (!semDite || duree || pris.size > 1 && !/\b(?:plutot|finalement|en fait|corrige)\b/.test(simple(texte)))) {
      const d = plus(sem, rang), suite = plus(sem, 7);
      // Un jour déjà cité cette semaine-là : on passe à la semaine suivante, sauf si le plan s'arrête avant (c'est alors une correction).
      if (pris.has(d) && d <= dernier && (!duree || suite < plus(semaine1, 7 * duree))) sem = suite;
    }
    const d = plus(sem, rang);
    if (d < auj) { doute = true; return null; }
    dernier = d; return d;
  };

  // Un morceau de phrase : des jours et ce qu'on y met.
  type Bout = { jours: string[]; type: string | null; sport: string | null; ht: boolean; min: number | null; km: number | null; reps: [number, number] | null; n: number; neg: boolean; ref: string | null; oter: boolean; bouge: boolean; change: boolean; avant: boolean; semaine: string | null; debutSem: boolean; sens: number; plus: number; indispo: 0 | 1 | 2 };
  const neuf = (): Bout => ({ jours: [], type: null, sport: null, ht: false, min: null, km: null, reps: null, n: 0, neg: false, ref: null, oter: false, bouge: false, change: false, avant: false, semaine: null, debutSem: false, sens: 0, plus: 0, indispo: 0 });
  let b = neuf(), memeJour: string[] = [], dureeLibre = false;
  const libres: { type: string; n: number; neg: boolean; sem: string | null }[] = [], joursSeuls: string[] = [];
  const fermer = () => {
    const x = b; b = neuf();
    if (x.indispo) { if (x.jours.length && !x.type && !x.min) { for (const d of x.jours) { L.indispo.push({ d, chaque: x.indispo === 2 }); if (x.indispo === 2) dem.repos.push(numJour(d)); } } else doute = true; return; }
    if (x.bouge && x.jours.length) { const a = x.ref ? x.jours[0] : x.jours.at(-1)!, de = x.ref ?? (x.jours.length > 1 ? x.jours[0] : null); if (!de && !x.type) doute = true; else L.bouger.push({ de, type: de ? null : x.type, a }); pris.add(a); return; }
    if (x.change) { if (x.jours.length === 2) L.echange.push([x.jours[0], x.jours[1]]); else doute = true; return; }
    if (x.oter) { if (x.jours.length) L.retirer.push(...x.jours); else if (x.type) L.retirerType.push(x.type); else if (x.semaine) { L.vides.push([x.semaine < auj ? auj : x.semaine, plus(x.semaine, 6)]); sem = null; semDite = false; dernier = null; } else doute = true; return; }
    if (!x.jours.length) {
      if (x.type === "repos") { if (x.semaine) { L.vides.push([x.semaine < auj ? auj : x.semaine, plus(x.semaine, 6)]); sem = null; semDite = false; dernier = null; } else if (x.sport) doute = true; return; }
      if (x.type && x.semaine === cette && numJour(auj) !== 1 && x.type !== "repos") doute = true; // « cette semaine » déjà entamée, sans jour
      if (x.type && x.type !== "renfo") { libres.push({ type: x.type, n: x.n, neg: x.neg, sem: x.semaine }); if (x.type === "longue" && x.min && !x.neg) dem.longueMax = x.min; else if (x.min || x.km || x.reps) dureeLibre = true; }
      else if (x.type === "renfo") dureeLibre = true;
      else if (x.min || x.km || x.reps) dureeLibre = true;
      if (x.sport && !x.neg) dem.sports.push(x.sport); else if (x.sport) doute = true;
      return;
    }
    const rien = !x.type && !x.min && !x.km && !x.reps && !x.ref;
    if (rien && (x.sens || x.plus)) { for (const d of x.jours) { L.doser.push({ d, sens: x.sens, plus: x.plus }); pris.add(d); } if (x.neg) doute = true; return; }
    if (rien) { joursSeuls.push(...x.jours); if (x.neg) doute = true; return; }
    for (const d of x.jours) {
      if (x.type === "repos" || x.neg && !x.type) { L.retirer.push(d); pris.add(d); continue; }
      if (x.neg) { doute = true; continue; }
      const deja = L.ordres.find((o) => o.d === d && !memeJour.includes(d));
      if (deja && (!x.type || !deja.type || x.type === deja.type) && (!x.sport || !deja.sport || x.sport === deja.sport)) { Object.assign(deja, { type: x.type ?? deja.type, min: x.min ?? deja.min, km: x.km ?? deja.km, reps: x.reps ?? deja.reps, sport: x.sport ?? deja.sport, ht: x.ht || deja.ht }); continue; }
      if (deja && !memeJour.includes(d)) L.ordres = L.ordres.filter((o) => o.d !== d);
      L.ordres.push({ d, type: x.type, sport: x.sport, min: x.min, km: x.km, reps: x.reps, ht: x.ht, ...(x.ref ? { de: x.ref } : {}) });
      pris.add(d);
    }
  };
  let fatigue = false, compte = 0, neg = false, semCourante: string | null = null, etNeg = false;
  for (let i = 0; i < jetons.length; i++) {
    const j = jetons[i], k = j.k, suiv = jetons[i + 1];
    if (k === "fin") { memeJour = []; fermer(); neg = etNeg = false; compte = 0; continue; }
    if (k === "et") { etNeg = neg; continue; }
    if (k === "non") { neg = true; if (suiv && suiv.k === "mot") continue; continue; }
    if (k === "sem0") { if (b.type && !b.jours.length && !b.semaine) b.semaine = cette; fermer(); sems.add(cette); sem = semCourante = cette; semDite = true; dernier = null; b.semaine = cette; if (/week/.test(j.t)) { semDite = false; const [s, d] = [plus(cette, 5), plus(cette, 6)]; if (jetons.slice(i + 1, i + 8).some((y) => y.k === "t:repos")) { L.vides.push([s < auj ? auj : s, d]); i += jetons.slice(i + 1).findIndex((y) => y.k === "t:repos") + 1; sem = null; b = neuf(); } else doute = true; } continue; }
    if (k === "sem1" || k === "semS" || k === "semK") {
      // « une première semaine plus tranquille » : un réglage, pas un changement de semaine.
      const rang = k === "semK" ? { premiere: 1, deuxieme: 2, seconde: 2, troisieme: 3, quatrieme: 4 }[j.m[1]] ?? Number(j.m[1] ?? j.m[2]) : 0;
      const cible: string = k === "sem1" ? plus(cette, 7) : k === "semS" ? plus(semCourante ?? sem ?? cette, 7) : plus(semaine1, 7 * (rang - 1));
      if (suiv?.k === "charge" && suiv.m[1]) { dem.douce = true; i++; sem = semCourante = cible; b.semaine = cible; continue; }
      // « une séance tempo pour la 2e semaine » : le type vient avant la semaine.
      if (b.type && !b.jours.length && !b.semaine) { b.semaine = cible; fermer(); } else if (b.oter && !b.jours.length && !b.type) { b.semaine = cible; fermer(); sems.add(cible); continue; } else fermer();
      if (k === "sem1" && !dem.debut) dem.debut = cible;
      sems.add(cible);
      sem = semCourante = cible; semDite = true; dernier = null; b.semaine = cible; continue;
    }
    if (k === "nbSem") { const n = nb(j.m[1]); if (n) dem.semaines = n; dem.plan = true; if (suiv?.k === "t:endurance" && /^(?:tranquille|facile|cool)/.test(suiv.t)) { dem.douce = true; dem.charge--; i++; } if (/semaine\b/.test(j.t) && !n) dem.debut ??= plus(cette, 7); continue; }
    if (k === "toutes" || k === "semX") continue;
    if (k === "indispo") { if (b.type || b.min || b.oter || b.bouge || b.change || b.jours.length > 1) fermer(); b.indispo = b.jours.length && /^(?:le|les|chaque)$/.test(jetons[i - 2]?.t ?? "") ? 2 : 1; continue; }
    if (k === "fatigue") { fatigue = true; continue; }
    if (k === "plan") { dem.plan = true; continue; }
    if (k === "allure") { L.allure = Number(j.m[1]) * 60 + Number(j.m[2]); continue; }
    if (k === "longueur") { const t = j.t; if (j.m[3]) { dem.longueMax = Math.max(30, Number(j.m[3]) * 60 + Number(j.m[4] ?? 0) - 15); } else if (/max|pas plus|jusqu/.test(t)) b.type = "longue"; else dem.longuePlus = /plus courte|moins|trop longue|raccourcis/.test(t) ? -1 : 1; continue; }
    // « La séance de vendredi plus longue », « vendredi, 10 min de moins » : ce jour-là seulement.
    const ceJour = b.jours.length === 1 && !b.type && !b.min && !b.oter && !b.bouge && !b.change && dem.par === null;
    if (k === "dose") { const s = j.m[4] ? (j.m[4] === "plus" ? 1 : -1) : /^long/.test(j.m[1]) ? 1 : -1; if (ceJour) { if (j.m[3]) b.plus = s * Number(j.m[3]); else b.sens = s; } else if (j.m[2] && !b.jours.length) dem.charge += s; else doute = true; continue; }
    if (k === "charge" && ceJour && !neg) { b.sens = j.m[1] ? -1 : 1; continue; }
    if (k === "charge") { if (!neg) dem.charge += j.m[1] ? -1 : 1; neg = false; continue; }
    if (k === "moins") { const n = (nb(j.m[1]) ?? 1) * (j.m[3] === "moins" ? -1 : 1); if (j.m[2] || /dures?$/.test(j.t)) dem.duresPlus += n; else dem.parPlus += n; continue; }
    if (k === "par") { const n = nb(j.m[1] ?? j.m[2]); if (n && n <= 14 && !(n === 1 && !j.m[1])) { // « une séance de… » n'est pas un total
 if (dem.par !== null && dem.par !== n) doute = true; dem.par = n; } continue; }
    if (k === "heures") { dem.heures = Number(j.m[1]) + (j.m[2] ? 0.5 : 0); continue; }
    if (k === "compte") { compte = nb(j.m[1]) ?? 0; continue; }
    if (k === "oter") { if (b.jours.length || b.type) fermer(); b.oter = true; continue; }
    if (k === "bouger") { if (b.jours.length || b.type) fermer(); b.bouge = true; continue; }
    if (k === "changer") { fermer(); b.change = true; continue; }
    if (k === "dates" || k === "date" || k === "demain") {
      const garde = b.type || b.min || b.km || b.reps;
      // « la séance seuil du mardi 5 » : on reprend celle de ce jour-là.
      const avantMot = jetons[i - 1]?.t ?? "", ref = /^(du|de)$/.test(avantMot) && (b.bouge && !b.jours.length || b.jours.length > 0 && garde && jetons.slice(Math.max(0, i - 6), i).some((x) => /^(seances?|sorties?|celle|entrainement)$/.test(x.t)) || b.jours.length > 0 && jetons[i - 2]?.t === "celle");
      if (ref) { const s0: string | null = sem, d0: string | null = dernier, x: string | null = dateDe(j); if (x) b.ref = x; sem = s0 ?? sem; dernier = d0 ?? dernier; neg = false; continue; }
      if (b.jours.length && garde && !b.bouge && !b.change) { memeJour = []; fermer(); }
      if (b.indispo && b.jours.length && jetons[/^(?:le|les|chaque)$/.test(jetons[i - 1]?.t ?? "") ? i - 2 : i - 1]?.k !== "et") fermer();
      const d = dateDe(j);
      if (d) b.jours.push(d);
      if (b.indispo && (/^(?:le|les|chaque)$/.test(jetons[i - 1]?.t ?? "") && !j.m[1] || /s$/.test(j.t.split(" ")[0]) )) b.indispo = 2;
      if (neg) b.neg = true;
      continue;
    }
    if (k.startsWith("t:")) {
      const type = k.slice(2);
      // « 2 min de récup » entre les efforts : un détail, pas une séance de récupération.
      if (type === "recup" && b.reps) { doute = true; continue; }
      if (type === "repos") { if (b.type || b.min) { const g = b.jours; if (g.length) { doute = true; } } b.type = "repos"; neg = false; if (b.semaine && !b.jours.length) { fermer(); } compte = 0; continue; }
      if (b.type && !(b.type === "endurance" && type === "longue") && !(b.type === "longue" && type === "endurance") && !(b.type === "fractionne" && DUR.has(type) && !compte)) {
        const jours = b.jours, s0 = b.semaine, premier = !b.avant; fermer();
        b.semaine = s0;
        // « mardi endurance et renfo » : deux séances le même jour ; « endurance mardi, seuil jeudi » : le jour vient après.
        if (jours.length && premier && !jetons.slice(i + 1, i + 7).some((x, q, l) => (x.k === "dates" || x.k === "demain" || x.k === "date") && !l.slice(0, q).some((y) => y.k === "fin" || y.k === "et"))) { b.jours = [...jours]; memeJour = [...jours]; if (!(type === "renfo")) doute = true; }
      }
      if (b.type === "longue" && type === "endurance") continue;
      if (b.type === "fractionne" && type !== "fractionne" || !b.type || b.type === "endurance") b.type = type;
      if (!b.jours.length) b.avant = true;
      b.n = compte || b.n; compte = 0;
      if (neg || etNeg) b.neg = true;
      continue;
    }
    if (k.startsWith("s:")) { const s = k.slice(2), sp = s === "ht" ? "Vélo" : s; if (b.sport && b.sport !== sp && (b.type || b.min)) { const jours = b.jours; fermer(); b.jours = [...jours]; memeJour = [...jours]; } if (s === "ht") b.ht = true; b.sport = sp; if (neg) b.neg = true; continue; }
    if (k === "reps") { const u = j.m[3] ?? "", v = Number(j.m[2].replace(",", ".")); if (/^(m|metre|km|s)/.test(u) && !/^mi/.test(u)) { doute = true; } else b.reps = [Number(j.m[1]), v]; continue; }
    if (k === "duree") { b.min = j.m[3] ? Number(j.m[3]) : Number(j.m[1]) * 60 + (/et demi/.test(j.t) ? 30 : Number(j.m[2] ?? 0)); continue; }
    if (k === "km") { b.km = Number(j.m[1].replace(",", ".")); continue; }
    if (k === "mot") { if (!petit(j.t)) L.reste.push(j.t); if (/^(mais|sinon|donc)$/.test(j.t)) neg = false; continue; }
  }
  fermer();

  if (fatigue) { if (dem.plan || dem.charge) dem.douce = true; else doute = true; }
  // Les types cités sans jour décrivent la semaine : « 2 endurances et une séance seuil », « pas de VO2 ».
  const negs = libres.filter((x) => x.neg), oui = libres.filter((x) => !x.neg);
  if (negs.length > 1) dem.dures = 1; // « pas du seuil et de la VO2 » : pas les deux
  else for (const x of negs) { if (x.type === "fractionne") dem.dures = 0; else if (ACCENT[x.type]) dem.exclure.push(ACCENT[x.type]); else doute = true; }
  const dures = oui.filter((x) => DUR.has(x.type)), faciles = oui.filter((x) => ["endurance", "longue", "recup"].includes(x.type));
  dem.accents = dures.map((x) => ACCENT[x.type]).filter(Boolean);
  if (faciles.some((x) => x.n)) dem.faciles = faciles.reduce((s, x) => s + (x.n || 1), 0);
  const parSemaine = new Set(dures.filter((x) => x.sem).map((x) => x.sem)).size > 0;
  if (dures.length && dem.dures === null && (/\b(?:une?|1) seule?\b/.test(sansAccent(texte)) && dures.length === 1 && dures[0].n === 1 || dures.some((x) => x.n > 1) || dem.faciles !== null || dem.par !== null && dures.some((x) => x.n))) {
    // « une séance seuil et une séance tempo pour la 2e semaine » : une par semaine, dans cet ordre.
    dem.dures = parSemaine ? 1 : dures.reduce((s, x) => s + (x.n || 1), 0);
    if (dem.par !== null && dem.faciles !== null && dem.dures + dem.faciles > dem.par) dem.dures = Math.max(0, dem.par - dem.faciles);
  }
  if (dem.par === null && dem.faciles !== null && dem.dures !== null) dem.par = dem.faciles + dem.dures;
  // Des jours cités seuls, avec un nombre de séances ou un plan : ce sont les jours d'entraînement.
  if (joursSeuls.length) {
    const l = [...new Set(joursSeuls.map(numJour))];
    if (!L.ordres.length && !L.bouger.length && (dem.par !== null || dem.plan || l.length > 2) && joursSeuls.length === l.length) { dem.jours = l; if (dem.par === null) dem.par = l.length; } else doute = true;
  }
  if (dureeLibre && !L.ordres.length && !L.bouger.length) doute = true;
  L.vides = L.vides.filter(([, y]) => y >= auj);
  // « Que du footing » : rien de dur. « Allège la semaine prochaine » : seulement celle-là.
  if (/\bque (?:du |de la |de l'|des |d')(?:endurances?|footings?|facile|foncier|ef\b)/.test(simple(texte)) && dem.dures === null) dem.dures = 0;
  if (sems.size === 1 && !dem.plan && !dem.semaines && !(vide0 && sems.has(cette))) dem.seule = [...sems][0];
  // « Allège sa semaine » : la première qui a des séances.
  if (!sems.size && !dem.seule && !dem.plan && !dem.semaines && dem.charge && futures.length && jetons.some((x) => x.k === "semX")) dem.seule = lundiDe(futures[0]);
  const cadre = dem.par !== null || dem.heures || dem.parPlus || dem.dures !== null || dem.duresPlus || dem.accents.length || dem.exclure.length || dem.charge || dem.douce || dem.longueMax || dem.longuePlus || dem.semaines || dem.debut || dem.jours.length || dem.plan || libres.length;
  L.rien = !(L.ordres.length || L.vides.length || L.retirer.length || L.retirerType.length || L.bouger.length || L.echange.length || L.doser.length || L.indispo.length || cadre);
  // Ce qui est raconté (« il a fait 40 min mardi ») ou demandé (« c'est trop dur pour lui ? ») ne change rien au plan.
  const s = simple(texte);
  if (/\b(?:ai|a|ont) (?:(?:deja|bien|pas|tout|mal|trop|rien|encore) )*(?:fait|couru|roule|nage|rate|manque|loupe|saute|termine|fini|trouve|eu|zappe|souffert)\b|\bhier\b|\b(?:etait|etaient)\b/.test(s)) L.rien = true;
  const question = /\?\s*$/.test(s) && !/\b(?:tu (?:peux|pourrais|saurais|sais)|(?:peux|pourrais|sais)[- ]tu)\b/.test(s) && !/(?:\bok|d'accord|ca (?:va|marche)|stp|s'il te plait|hein|non) ?\?\s*$/.test(s);
  L.sur = !L.rien && !question && !doute && !L.reste.length && !/\b(pourquoi|comment|combien|quel(?:le)?s?|est-ce|qu'est|analyse|bilan|le point)\b/.test(simple(texte));
  return L;
}
