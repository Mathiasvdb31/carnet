// Chat de Carnet : pour soi ou, si on est coach, pour préparer les séances d'un de ses athlètes.
// Une personne suivie par un coach ne peut pas changer son plan : l'IA résume ses retours pour le coach.
// La base est lue et écrite avec la session de la personne connectée : ses droits s'appliquent.
import { createClient } from "npm:@supabase/supabase-js@2";
import { COACH, outils, PERSONNE, RESSENTIS, type Role, SUIVI } from "./consignes.ts";
import { demander, IaErreur, type Message } from "./ia.ts";
import { aRevoir, donnees, estTest, lireAllure, LONGUE, type Lu, niveauDe, sansFractionne, type Seance, sortieDetail, verifierSeances } from "./contexte.ts";
import { A_EVITER, ACCENTS, type Cadre, planifier } from "./semaines.ts";
import { lire, type Lecture } from "./comprendre.ts";
import { agir, corriger, enMots, type Fait, habitudesDe, sportDe } from "./appliquer.ts";
import { aujourdhui, JOURS, lundiDe, numJour, plus } from "./dates.ts";
import { allure, catalogue, NIVEAUX, type Niveau, seuilDe, tempsDit, tempsRetenu } from "./seances.ts";

declare const EdgeRuntime: { waitUntil(p: Promise<unknown>): void } | undefined;

// La formule gratuite limite la taille des demandes (environ 8 000 jetons par minute).
const TAILLE = 9000;
const cors = {
  "Access-Control-Allow-Origin": "https://mathiasvdb31.github.io",
  "Access-Control-Allow-Headers": "authorization, apikey, content-type, x-client-info",
  "Access-Control-Allow-Methods": "POST, OPTIONS",
  "Vary": "Origin",
};
const json = (o: unknown, status = 200) => Response.json(o, { status, headers: cors });

function messageErreur(e: unknown): string {
  if (!(e instanceof IaErreur)) return "Le chat a rencontré un problème. Réessaie.";
  if (e.status === 401) return "La clé du chat est refusée : elle est à vérifier ou à recréer.";
  if (e.status === 429) {
    const m = Math.ceil(e.attente / 60);
    return "Limite de la formule gratuite atteinte. " + (m > 1 ? `Réessaie dans environ ${m < 60 ? m + " min" : Math.ceil(m / 60) + " h"}.` : "Réessaie dans une minute.");
  }
  if (e.status === 413) return "Cette demande est trop longue pour la formule gratuite. Pose-la plus court ou dans une nouvelle conversation.";
  return "Le chat ne répond pas pour le moment. Réessaie dans un moment.";
}

// Une clé Groq commence par « gsk_ » : on la reconnaît même si le secret porte un autre nom.
function cleGroq(): string | undefined {
  const env = Deno.env.toObject();
  const cle = env.GROQ_API_KEY?.trim() || Object.values(env).map((v) => v.trim()).find((v) => /^gsk_\w{20,}$/.test(v));
  // Pour le diagnostic : les noms seulement, jamais les valeurs.
  if (!cle) console.error("clé absente, secrets présents :", Object.keys(env).filter((n) => !/^(SUPABASE|SB_|DENO)/.test(n)).map((n) => /gsk_/i.test(n) ? "(clé mise à la place du nom)" : n).join(", "));
  return cle;
}

// Un plan écrit dans la réponse au lieu d'être proposé : plusieurs lignes avec un jour et une durée ou une zone.
const ecritUnPlan = (demande: string, t: string) => !/le point|bilan|analyse|comment/i.test(demande) &&
  t.split("\n").filter((l) => /\b(lun|mar|mer|jeu|ven|sam|dim)/i.test(l) && /\d\s*(min|h\b)|Z[1-7]/i.test(l)).length > 1;

// Sans coach : la personne veut une séance dans son plan, il faut donc une proposition et pas un simple « c'est noté ».
const veutUnPlan = (t: string) => /\b(mets|mettre|ajoute|prévois|planifie|programme|déplace|remplace|cale)\b/i.test(t) && /\b(plan|séance|semaine|calendrier|min|minutes|h|heures?|km|lundi|mardi|mercredi|jeudi|vendredi|samedi|dimanche|demain)\b/i.test(t);

// deno-lint-ignore no-explicit-any
type Dit = any;
const jour = (t: unknown) => JOURS.findIndex((j) => typeof t === "string" && t.trim().toLowerCase().startsWith(j));
const liste = (x: unknown) => (Array.isArray(x) ? x : []).filter((v): v is string => typeof v === "string");
const nombre = (x: unknown, min: number, max: number) => { const n = Number(x); return Number.isFinite(n) && n >= min && n <= max ? n : null; };
// Suivi par un coach : la personne parle d'elle (ressenti, douleur, fatigue, empêchement, demande). Ça doit arriver au coach, même si l'IA l'oublie.
function pourLeCoach(t: string): { ressenti: string; d: string } | null {
  if (/garde (ça|ca|cela|le|la) pour toi|ne (le |la |lui )?(dis|transmets|raconte).{0,20}(pas|rien)|sans (le |lui )?dire/i.test(t)) return null;
  const moi = /\b(j['’]ai|je (me |m['’])?(suis|sens|sentais|n['’]ai|ne|n['’]|pourrai|peux|dois|voudrais|préf[eè]re|pars)|j['’]étais|j['’]aimerais|mes?|mon|ma|m['’])\b/i.test(t);
  const l: [RegExp, string][] = [
    [/\b(douleur|mal (au|à la|aux|à l|dans)|bless(é|ée|ure)|tendinite|contracture|entorse|me fait mal)/i, "douleur"],
    [/(pas|rien) (pu )?(faire|fait|faite|réussi|terminé|fini|finir)|(raté|sauté|loupé|annulé) (la|ma|cette)|abandonné/i, "pas faite"],
    [/trop (dur|dure|difficile|intense|long|longue|costaud)|pas tenu|craqué|explosé/i, "trop dur"],
    [/trop (facile|court|courte|léger|légère|simple)/i, "trop facile"],
    [/\b(fatigu|épuis|crev(é|ée)|malade|rhume|grippe|fièvre|jambes lourdes|mal dormi|cramé)/i, "fatigue"],
    [/(changer|déplacer|décaler|remplacer|alléger|annuler|enlever|bouger|reporter|raccourcir|adapter)|pas (là|dispo|disponible|libre|le temps)|je (ne )?(peux|pourrai) pas|empêch/i, "demande"],
    [/(séance|sortie|elle|c['’]était).{0,30}\b(dur|dure|difficile|costaud)\b/i, "dur"],
  ];
  // Son temps sur 5 ou 10 km : le coach en a besoin pour régler ses allures. Une sortie racontée (« j'ai fait 5 km en 30 min ») ne compte pas.
  const chrono = /meilleur|record|chrono|\btemps\b|je (vaux|cours|fais|peux)|capable/i.test(t) && !!(tempsRetenu([t], 5) ?? tempsRetenu([t], 10));
  const x = l.find(([re]) => re.test(t)) ?? (chrono ? [/./, "autre"] as [RegExp, string] : undefined);
  if (!x || /^\s*(comment|combien|pourquoi|quand|quel|c['’]est quoi|qu['’]est)/i.test(t) && /\?\s*$/.test(t) && !/\bj['’]ai\b|je (me )?(suis|sens)|j['’]étais/i.test(t)) return null;
  // Une simple question (« comment gérer… ? ») n'est pas un ressenti ; une demande de changement en est une même sous forme de question.
  if (/\?\s*$/.test(t.trim()) && !moi && !(x[1] === "demande" && /\b(peux|pourrais|peut|possible|on)\b/i.test(t)) && !/^trop|pas faite/.test(x[1])) return null;
  const auj = aujourdhui(), cite = JOURS.findIndex((j) => new RegExp(`\\b${{ dim: "dimanche", lun: "lundi", mar: "mardi", mer: "mercredi", jeu: "jeudi", ven: "vendredi", sam: "samedi" }[j]}\\b`, "i").test(t));
  let d = /avant-hier/i.test(t) ? plus(auj, -2) : /\bhier\b/i.test(t) ? plus(auj, -1) : /\bdemain\b/i.test(t) ? plus(auj, 1) : auj;
  if (d === auj && cite >= 0 && !/aujourd|ce (matin|midi|soir)/i.test(t)) { const futur = x[1] === "demande", e = futur ? (cite - numJour(auj) + 7) % 7 : -((numJour(auj) - cite + 7) % 7); d = plus(auj, e); }
  return { ressenti: x[1], d };
}

// « 8 heures », « 10 h par semaine » : le volume voulu, que l'IA oublie parfois. Une durée de séance ou une heure de la journée ne compte pas.
function heuresDites(t: string): number | null {
  const l = [...t.matchAll(/(\d+(?:[.,]\d)?)(?:\s*(?:-|à|ou)\s*(\d+(?:[.,]\d)?))?\s*(?:h|heures?)\b(?!\s*\d)/gi)].filter((m) => !/(à|vers|avant|après|de|max|maximum|séance|sortie|longue|marathon en|semi en)\s*$/i.test(t.slice(0, m.index)) || /^\s*(par|\/|cette|la|sur la) ?semaine/i.test(t.slice(m.index! + m[0].length)));
  if (l.length !== 1) return null;
  const n = (x: string) => Number(x.replace(",", ".")), h = l[0][2] ? (n(l[0][1]) + n(l[0][2])) / 2 : n(l[0][1]);
  return h >= 3 && h <= 30 && !/^\s*(max|de (sommeil|route|vol))/i.test(t.slice(l[0].index! + l[0][0].length)) ? h : null;
}

// « Surtout du vélo », « que de la course » : le sport voulu, avec ou sans les autres.
const SPORT = "(vélo|velo|home.?trainer|ht\\b|course|courir|cap\\b|running|run\\b|natation|nager|nage\\b)", nomSport = (t: string) => /^(v[ée]lo|home|ht)/i.test(t) ? "Vélo" : /^na/i.test(t) ? "Natation" : "Course";
export function sportVoulu(t: string): { surtout: string | null; seul: boolean } {
  const de = "(?: (?:du|de la|en|au|à|le|la|faire du|faire de la))?", seul = t.match(new RegExp(`\\bque (?:du|de la|en) ${SPORT}|\\b(?:uniquement|seulement|exclusivement)${de} ${SPORT}|${SPORT} (?:uniquement|seulement|exclusivement)`, "i"));
  if (seul) return { surtout: nomSport((seul[1] ?? seul[2] ?? seul[3])), seul: true };
  const m = t.match(new RegExp(`(?<!pas )\\b(?:surtout|principalement|majoritairement|essentiellement|avant tout|en priorité|priorité)${de} ${SPORT}`, "i"));
  return { surtout: m ? nomSport(m[1]) : null, seul: false };
}

// Les parties du corps et les mots du renforcement : le catalogue des fiches s'ajoute alors.
const RENFORCER = /renforc|proprio|[ée]quilibre|genou|cheville|ischio|quadri|mollet|achille|adducteur|fessier|hanche|abdo|\bdos\b|[ée]paule|haut du corps|pompes|squat|\bfiches?\b|en salle|\bpieds?\b/i;

// « 3 séances », « 4 fois par semaine » : le nombre voulu, même si l'IA l'oublie. « 2 séances de seuil » n'est pas un total.
const NB: Record<string, number> = { une: 1, deux: 2, trois: 3, quatre: 4, cinq: 5, six: 6, sept: 7 };
export function seancesDites(t: string): number | null {
  const fin = "\\s*(?:$|[.,;:!?)\\n]|par semaine|\\/ ?sem|cette semaine|la semaine|pour|maxi?\\b|maximum|seulement)";
  const l = [...t.matchAll(new RegExp(`(?<![\\d,.])\\b(\\d{1,2}|une|deux|trois|quatre|cinq|six|sept)\\s+(?:petites? )?(?:(?:séances?|seances?|entra[iî]nements?)(?:\\s+(?:de course(?: à pied)?|à pied|de vélo|de sport))?(?=${fin})|fois (?:par|la|\\/) ?semaine)`, "gi"))].map((m) => NB[m[1].toLowerCase()] ?? Number(m[1]));
  return l.length === 1 && l[0] >= 1 && l[0] <= 14 && !/\b(ajoute|en plus|de plus|remplace|déplace)/i.test(t) ? l[0] : null;
}

// Le cadre donné par l'IA, remis dans des limites sensées.
function cadre(x: Dit, dites: string, pratiques: string[] = []) {
  // Les sports cochés dans le profil : un autre sport seulement si le message le nomme.
  const NOMME: Record<string, RegExp> = { "Vélo": /v[ée]lo|cyclis|home.?trainer|zwift|rouler/i, Course: /cour(se|ir|eur|euse)|à pied|footing|jogging|triathlon/i, Natation: /natation|nag(e|er)|piscine|triathlon/i, Musculation: /muscu|renfo|gainage/i };
  if (pratiques.length) { const l = liste(x.sports).filter((s) => pratiques.includes(s) || NOMME[s]?.test(dites)); x = { ...x, sports: l.length ? l : pratiques.filter((s) => s in NOMME) }; }
  const auj = aujourdhui(), tot = /aujourd|ce (soir|midi|matin)|tantôt|maintenant/i.test(dites) ? auj : plus(auj, 1);
  if (typeof x.debut !== "string" || !/^\d{4}-\d\d-\d\d$/.test(x.debut) || isNaN(Date.parse(x.debut)) || x.debut > plus(auj, 120)) throw new Error("« debut » invalide, attendu AAAA-MM-JJ dans les prochaines semaines");
  // « La semaine prochaine » commence lundi, même si l'IA part de demain. « Les 2 prochaines semaines » : elle choisit.
  const suivante = /(la|sa|ma|cette|une|pour) semaine (prochaine|qui vient|suivante)|(d[èe]s|[àa] partir d[eu]|le|pour) lundi( prochain)?/i.test(dites) && !/(reste|fin) de (la|cette) semaine|cette semaine et|demain/i.test(dites), une = suivante && /(la|sa|ma) semaine (prochaine|qui vient|suivante)/i.test(dites) && !/\b([2-4]|deux|trois|quatre|plusieurs) (prochaines )?semaines|semaines/i.test(dites);
  // « Ses 2 prochaines semaines », dit à partir de mercredi : elles commencent lundi, sauf si le message parle des jours qui viennent.
  const proches = /demain|ce week.?end|cette semaine|aujourd|ce (soir|midi|matin)|prochains jours|tout de suite|d[èe]s (?!lundi)/i.test(dites), entamee = numJour(auj) === 0 || numJour(auj) >= 3;
  const lundi = plus(lundiDe(auj), 7), debut = (suivante || entamee && !proches && !/\b(lundi|mardi|mercredi|jeudi|vendredi|samedi|dimanche)\b/i.test(dites)) && x.debut < lundi ? lundi : x.debut < tot ? tot : x.debut, n = une ? 1 : Math.round(nombre(x.semaines, 1, 4) ?? 2), sports = liste(x.sports).filter((s) => ["Vélo", "Course", "Natation", "Musculation"].includes(s));
  const voulu = sportVoulu(dites);
  return {
    surtout: voulu.surtout,
    debut, semaines: Math.min(5, n + ([5, 6, 0].includes(numJour(debut)) ? 1 : 0)), sports: voulu.seul ? [voulu.surtout!] : [...new Set(sports)], accents: [...new Set(liste(x.travailler).filter((a) => ACCENTS.includes(a)))],
    heures: heuresDites(dites) ?? nombre(x.heures, 1, 30), parSemaine: seancesDites(dites) ?? nombre(x.seances_par_semaine, 1, 14), doublettes: x.doublettes === true, ht: x.ht === true, maxHt: nombre(x.max_ht_min, 20, 300),
    repos: liste(x.jours_repos).map(jour).filter((j) => j >= 0), longue: jour(x.jour_longue) >= 0 ? jour(x.jour_longue) : null, sansFractionne: liste(x.sans_fractionne),
    remplacer: x.remplacer === true, ignorerDispos: x.depasser_dispos === true, sansTest: x.sans_test === true,
    dures: nombre(x.seances_dures, 0, 4), longueMax: nombre(x.longue_max_min, 20, 480), exclure: liste(x.eviter).filter((a) => A_EVITER.includes(a)), charge: nombre(x.charge, -2, 2) ?? 0,
  };
}

// Une semaine entière demandée sans rien dicter : c'est au planificateur de la construire, même si l'IA a choisi des séances elle-même.
// Rend le cadre à lui donner, ou null si les séances sont dictées, précises, ou changent une proposition en attente.
export function semaineEntiere(x: Dit, dites: string, enAttente: boolean): Dit | null {
  if (enAttente || !/\b(semaines?|programme|prochains jours|mois|plan (d['’]entra[iî]nement|complet|pour))\b/i.test(dites)) return null;
  if (/\b(lundi|mardi|mercredi|jeudi|vendredi|samedi|dimanche|demain)\b/i.test(dites) || /\d\s*(x|×|fois)\s*\d|\b(ajoute|déplace|remplace|mets|enlève|retire)\b/i.test(dites)) return null;
  const l: Dit[] = (Array.isArray(x.seances) ? x.seances : []).filter((s: Dit) => s && s.sport !== "Repos" && typeof s.d === "string"), jours = [...new Set(l.map((s) => s.d as string))].sort();
  // Une fiche de renforcement répétée sur plusieurs semaines est déjà précise.
  if (jours.length < 3 || l.some((s) => !s.modele && s.deroule) || l.every((s) => s.sport === "Musculation" || /^renfo/.test(s.modele ?? ""))) return null;
  const compte = new Map<string, number>();
  for (const s of l) compte.set(s.sport, (compte.get(s.sport) ?? 0) + 1);
  const velo = l.filter((s) => s.sport === "Vélo"), mots: [RegExp, string][] = [[/vo2|pma/i, "vo2"], [/seuil|ftp/i, "seuil"], [/tempo/i, "tempo"], [/c[ôo]tes?\b|bosses?|montées?|grimp/i, "montees"], [/\bforce/i, "force"], [/sprint|vitesse/i, "vitesse"], [/fartlek/i, "jeu"]];
  const n = dites.match(/\b([1-4]|une|deux|trois|quatre) (prochaines )?semaines?\b/i)?.[1]?.toLowerCase(), dit = n ? ({ une: 1, deux: 2, trois: 3, quatre: 4 } as Record<string, number>)[n] ?? Number(n) : 0;
  return {
    ...x, debut: jours[0], semaines: dit || Math.ceil(((Date.parse(jours.at(-1)!) - Date.parse(jours[0])) / 864e5 + 1) / 7), sports: [...compte].sort((p, q) => q[1] - p[1]).map(([s]) => s),
    travailler: mots.filter(([re]) => re.test(dites)).map(([, a]) => a), ht: velo.length > 0 && velo.every((s) => s.ht === true), doublettes: l.length > jours.length, remplacer: /\brefai[st]|recommence/i.test(dites),
  };
}

// Ce que le coach a dit une fois pour toutes : sa méthode (Réglages), puis ce qui est retenu sur l'athlète.
const habitudes = (lu: Lu, auj: string) => habitudesDe(lu.memoire, lu.methode ? lire(lu.methode, auj).demande : null);

const UUID = /^[0-9a-f]{8}(-[0-9a-f]{4}){3}-[0-9a-f]{12}$/i;

Deno.serve(async (req) => {
  if (req.method === "OPTIONS") return new Response(null, { headers: cors });
  if (req.method !== "POST") return json({ erreur: "Méthode refusée" }, 405);

  const jwt = req.headers.get("authorization")?.replace(/^Bearer /i, "") ?? "";
  const sb = createClient(Deno.env.get("SUPABASE_URL")!, Deno.env.get("SUPABASE_ANON_KEY")!, {
    auth: { persistSession: false, autoRefreshToken: false }, global: { headers: { Authorization: `Bearer ${jwt}` } },
  });
  const { data: { user } } = await sb.auth.getUser(jwt);
  if (!user) return json({ erreur: "Connecte-toi pour utiliser le chat." }, 401);

  const c = await req.json().catch(() => null);
  const texte = typeof c?.texte === "string" ? c.texte.trim() : "";
  if (!texte || texte.length > 4000) return json({ erreur: "Message vide ou trop long." }, 400);
  if ([c.conversation, c.sortie, c.athlete].some((x) => x != null && !(typeof x === "string" && UUID.test(x)))) return json({ erreur: "Demande invalide." }, 400);
  let conversation: string | null = c.conversation ?? null;
  const sortie: string | null = c.sortie ?? null;
  let athlete: string | null = c.athlete ?? null;

  const cle = cleGroq();
  if (!cle) return json({ erreur: "Le chat n'est pas encore activé : il manque la clé." }, 503);

  let messages: Message[], role: Role, lu: Lu | null, dites = texte, lecture: Lecture | null = null, direct: Fait | null = null, allureDite = "";
  const nouvelle = !conversation;
  try {
    if (conversation) {
      const { data, error } = await sb.from("conversations").select("athlete_id").eq("id", conversation).maybeSingle();
      if (error) throw error;
      if (!data) return json({ erreur: "Conversation introuvable." }, 404);
      athlete = data.athlete_id;
    }
    lu = await donnees(sb, conversation, athlete, Array.isArray(c.sans) ? c.sans.filter((x: unknown) => Number.isInteger(x)).slice(0, 80) : []);
    if (!lu) return json({ erreur: athlete ? "Cette personne ne partage pas son carnet avec toi." : "Ton compte n'est pas encore activé." }, 403);

    const systeme = lu.texte;
    role = athlete ? "coach" : lu.suivi ? "suivi" : "seul";

    // Une consigne claire se fait tout de suite, sans l'IA : plus sûr, et sans attendre.
    const auj = aujourdhui();
    if (role !== "suivi" && !sortie) {
      lecture = lire(texte, auj, lu.proposition ?? lu.prevues, lu.cadre?.semaines ?? null);
      if (lecture.sur) {
        if (lecture.allure && lecture.allure !== lu.seuil && lecture.allure >= 150 && lecture.allure <= 540) {
          const { error } = await sb.rpc("noter_seuils", { p_user: athlete ?? user.id, p_ftp: null, p_seuil: lecture.allure });
          if (error) console.error("seuils", error.message);
          else { lu.seuil = lecture.allure; lu.aNoter.seuil = null; allureDite = `\n\nAllure au seuil notée : ${allure(lecture.allure)} par km.`; if (lu.pourquoi !== "dit par le coach") { const y = niveauDe({ ftp: lu.ftp, seuil: lu.seuil, infos: { objectif: lu.objectif, heures: lu.heuresDites }, memoire: lu.memoire, moyenne: lu.moyenne }); if (y.niveau > lu.niveau) Object.assign(lu, y); } }
        }
        try { direct = agir(lecture, lu, auj, texte, habitudes(lu, auj), !!athlete); } catch (e) { console.error("direct", (e as Error).message); }
      }
      console.log("lecture", lecture.rien ? "rien" : lecture.sur ? direct ? "directe" : "pas assez" : "partielle");
    }

    let histoire: { role: "user" | "assistant"; texte: string; sortie_id: string | null }[] = [];
    if (conversation) {
      const { data, error } = await sb.from("messages").select("role,texte,sortie_id").eq("conversation_id", conversation).order("id", { ascending: false }).limit(12);
      if (error) throw error;
      histoire = data;
    }
    dites = [...histoire.filter((m) => m.role === "user").map((m) => m.texte).reverse(), texte].join("\n");
    // Le catalogue des séances toutes faites, sans la natation si personne n'en parle.
    const sportsVus = new Set(["Vélo", "Course", ...(/natation|nag(e|er)|piscine|triathlon/i.test(dites + systeme) ? ["Natation"] : []), ...(/muscu|renfo|gainage/i.test(dites + systeme) || RENFORCER.test(dites) ? ["Musculation"] : [])]);
    const modeles = role === "suivi" ? "" : `\n\nCatalogue des séances (« modele ») :\n${catalogue(sportsVus, lu.niveau)}`;
    // La sortie dont on parle reste jointe pour les questions suivantes.
    const jointe = sortie ?? histoire.find((m) => m.sortie_id)?.sortie_id;
    const detail = jointe ? await sortieDetail(sb, jointe, athlete, lu.forme ?? null) : null;
    // Historique du plus récent au plus ancien, tant qu'il reste de la place (au moins le dernier échange).
    const passe: Message[] = [];
    let place = (athlete ? 7500 : TAILLE) - systeme.length - texte.length - (detail?.length ?? 0);
    for (const m of histoire) {
      const t = m.texte.length > 900 ? m.texte.slice(0, 900) + " […]" : m.texte;
      if ((place -= t.length) < 0 && passe.length >= 2) break;
      passe.unshift({ role: m.role, content: t });
    }
    while (passe.length && passe[0].role !== "user") passe.shift();
    messages = [
      { role: "system", content: `${role === "coach" ? COACH : role === "suivi" ? SUIVI : PERSONNE}${modeles}\n\n<donnees>\n${systeme}\n</donnees>` }, ...passe,
      { role: "user", content: (detail ? `<sortie_jointe>\n${detail}\n</sortie_jointe>\n\n${texte}` : texte) + (lecture && !lecture.rien && enMots(lecture) ? `\n\n<lecture>${enMots(lecture)}</lecture>` : "") },
    ];

    const { data: permis, error } = direct ? { data: true, error: null } : await sb.rpc("chat_compter");
    if (error) throw error;
    if (!permis) return json({ erreur: "Limite de 40 messages atteinte pour aujourd'hui. Elle repart à zéro demain." }, 429);
    if (!conversation) {
      const { data, error } = await sb.from("conversations").insert({ titre: texte.replace(/\s+/g, " ").slice(0, 60), athlete_id: athlete }).select("id").single();
      if (error) throw error;
      conversation = data.id;
    }
  } catch (e) {
    console.error("préparation", (e as Error).message);
    return json({ erreur: "Le chat a rencontré un problème. Réessaie." }, 500);
  }

  const { readable, writable } = new TransformStream<Uint8Array, Uint8Array>();
  const sortant = writable.getWriter(), enc = new TextEncoder();
  // Si le téléphone se verrouille, l'écriture échoue mais la réponse continue et sera enregistrée.
  const dire = (o: unknown) => { sortant.write(enc.encode(JSON.stringify(o) + "\n")).catch(() => {}); };

  const travail = (async () => {
    dire({ c: conversation });
    try {
      let reponse = "", proposition: Seance[] | null = null, cadreGarde: Cadre | null = null, retenu = false, revu = false;
      // Des semaines entières sans séance dictée : le planificateur les construit, l'IA ne fait que donner le cadre.
      const entier = !!athlete && !!lecture && !lecture.rien && lecture.demande.plan && !lecture.ordres.length && !lecture.bouger.length;
      const attendu = role === "seul" && veutUnPlan(texte), controle = !!athlete || attendu;
      let secours: { l: Seance[]; dit: string; doutes: string[] } | null = null;
      let retour: { id: number; d: string; ressenti: string; texte: string } | null = null;
      const ajouter = (t: string) => { reponse += t; dire({ t }); };
      const retenir = async (x: unknown) => {
        const faits = (Array.isArray(x) ? x : []).filter((f) => typeof f === "string" && f.trim());
        if (!faits.length) return;
        const { error } = await (athlete ? sb.rpc("retenir_athlete", { p: athlete, p_faits: faits }) : sb.rpc("retenir", { p_faits: faits }));
        if (error) console.error("mémoire", error.message); else retenu = true;
      };
      // Niveau, FTP et allure au seuil donnés dans la conversation : gardés, et utilisés pour doser. Un chiffre jamais dit est ignoré.
      let note = false, allures = "";
      const noter = async (x: Dit): Promise<string> => {
        const ftp = nombre(x.ftp, 50, 700), w = ftp && new RegExp(`(^|\\D)${Math.round(ftp)}(\\D|$)`).test(dites) ? Math.round(ftp) : null;
        const al = lireAllure(x.seuil_course), s = al && new RegExp(`(^|\\D)${Math.floor(al / 60)}\\D{1,3}${String(al % 60).padStart(2, "0")}(\\D|$)`).test(dites) ? al : null, niv = nombre(x.niveau, 1, 4);
        const t5 = tempsDit(x.temps_5km, 5, texte) ?? tempsDit(tempsRetenu(x.faits, 5), 5, texte), t10 = tempsDit(x.temps_10km, 10, texte) ?? tempsDit(tempsRetenu(x.faits, 10), 10, texte), calc = s ? null : seuilDe(t5, t10);
        let dit = "";
        // Un temps sur 5 ou 10 km donne l'allure au seuil, donc les 5 zones. Seulement s'il vient d'être dit : un ajustement fait depuis ne doit pas être effacé.
        if (calc && calc >= 150 && calc <= 540 && calc !== lu!.seuil && !note) {
          const { error } = await sb.rpc("noter_allure", { p_user: athlete ?? user.id, p_seuil: calc, p_temps: true, p_t5: t5, p_t10: t10 });
          if (error) console.error("allure", error.message);
          else { retenu = true; lu!.seuil = calc; lu!.aNoter.seuil = null; dit = `\n\nAllure au seuil calculée : ${allure(calc)} par km. Endurance : ${allure(calc / 0.86)} à ${allure(calc / 0.735)}. Les 5 zones sont dans ${athlete ? "sa fiche, onglet Profil" : "Profil, « Mes allures de course »"}.`; }
        }
        const nf = w && w !== lu!.ftp ? w : lu!.aNoter.ftp, ns = s && s !== lu!.seuil ? s : lu!.aNoter.seuil;
        if ((nf || ns) && !note) {
          const { error } = await sb.rpc("noter_seuils", { p_user: athlete ?? user.id, p_ftp: nf, p_seuil: ns });
          if (error) console.error("seuils", error.message); else { note = true; retenu = true; lu!.aNoter = { ftp: null, seuil: null }; }
        }
        if (w) lu!.ftp = w;
        if (s) lu!.seuil = s;
        if (niv && Math.round(niv) !== lu!.niveau) {
          lu!.niveau = Math.round(niv) as Niveau; lu!.pourquoi = "dit par toi";
          await retenir([`Niveau : ${NIVEAUX[lu!.niveau - 1]}`]);
        } else if (!niv && (w || s || dit) && lu!.pourquoi !== "dit par le coach") {
          const y = niveauDe({ ftp: lu!.ftp, seuil: lu!.seuil, infos: { objectif: lu!.objectif, heures: lu!.heuresDites }, memoire: [], moyenne: lu!.moyenne });
          if (y.niveau > lu!.niveau) Object.assign(lu!, y);
        }
        return dit;
      };
      if (direct) {
        if (athlete) await retenir(direct.faits);
        if (allureDite) retenu = true;
        proposition = direct.proposition; cadreGarde = direct.cadre;
        ajouter(direct.texte + allureDite);
      }
      for (let tour = 0; tour < 3 && !proposition && !direct; tour++) {
        // Quand un plan est attendu, le texte n'est montré qu'une fois contrôlé.
        let m;
        try {
          m = await demander(cle, messages, entier ? outils(role).filter((o) => o.name !== "proposer_plan") : outils(role), controle ? () => {} : ajouter, !!athlete);
        } catch (e) {
          if (!secours) throw e;
          // La correction n'a pas pu se faire (limite gratuite) : le coach reçoit la première version, avec ce qui est à vérifier.
          proposition = secours.l;
          ajouter(`${secours.dit}\n\n**À vérifier avant d'accepter :**\n${secours.doutes.map((x) => "- " + x).join("\n")}`);
          break;
        }
        // Certains modèles écrivent l'appel de l'outil dans leur réponse : le plan est repris au lieu d'être montré tel quel.
        if (controle && !m.appels.length && /"seances"\s*:/.test(m.texte)) {
          const i = m.texte.indexOf("{"), brut = m.texte.slice(i, m.texte.lastIndexOf("}") + 1);
          try {
            JSON.parse(brut);
            m = { ...m, texte: m.texte.slice(0, i).replace(/[\s`-]+(json\s*)?$/, ""), appels: [{ id: "ecrit", nom: "proposer_plan", arguments: brut }] };
          } catch { /* illisible : la réponse est renvoyée à l'IA plus bas */ }
        }
        if (attendu && tour === 0 && !m.appels.some((x) => /^p(ropos|repar)er_/.test(x.nom))) {
          console.error("refusé", tour, "aucune proposition");
          messages.push({ role: "user", content: "Propose-le maintenant avec l'outil proposer_plan, pour que je puisse l'accepter. Seulement si le jour ou l'activité manque, pose une question courte, sans dire que c'est noté." });
          continue;
        }
        if (controle && !m.appels.length) {
          if (athlete && tour < 2 && (ecritUnPlan(texte, m.texte) || /"seances"\s*:/.test(m.texte))) {
            console.error("refusé", tour, "plan écrit dans la réponse");
            messages.push({ role: "assistant", content: m.texte }, { role: "user", content: "Propose ces séances avec l'outil preparer_semaines ou proposer_plan, pour que je puisse les accepter. Vérifie chaque date dans le calendrier." });
            continue;
          }
          ajouter(m.texte);
        }
        if (!m.appels.length) { if (m.fin === "length") ajouter(" […]"); break; }
        const memo = m.appels.find((x) => x.nom === "retenir"), dit = m.appels.find((x) => x.nom === "dire_au_coach");
        const a = m.appels.find((x) => x !== memo && x !== dit) ?? dit ?? memo!;
        try {
          if (memo) {
            const x = JSON.parse(memo.arguments);
            await retenir(x.faits);
            if (a === memo) {
              if (role !== "suivi") allures += await noter(x);
              if (athlete && ecritUnPlan(texte, String(x.reponse))) throw new Error("les séances doivent être proposées avec preparer_semaines ou proposer_plan, pas écrites dans la réponse");
              if (!reponse.trim() && typeof x.reponse === "string") ajouter(x.reponse.slice(0, 6000));
              if (reponse.trim()) { if (allures) ajouter(allures); break; }
              throw new Error("il manque « reponse »");
            }
          }
          if (dit && role === "suivi") {
            const x = JSON.parse(dit.arguments);
            if (typeof x.resume !== "string" || !x.resume.trim()) throw new Error("il manque « resume »");
            if (!RESSENTIS.includes(x.ressenti)) throw new Error("ressenti inconnu");
            const { data, error } = await sb.rpc("dire_au_coach", { p_d: x.d, p_ressenti: x.ressenti, p_texte: x.resume, p_conversation: conversation });
            if (error) throw new Error(/date/i.test(error.message) ? "date invalide, attendu AAAA-MM-JJ" : "le résumé n'est pas parti");
            retour = { id: data, d: x.d, ressenti: x.ressenti, texte: x.resume.trim().slice(0, 600) };
            if (!reponse.trim() && typeof x.reponse === "string") ajouter(x.reponse.slice(0, 6000));
            if (!reponse.trim()) ajouter("C'est noté, ton coach le verra.");
            break;
          }
          if (!["proposer_plan", "preparer_semaines"].includes(a.nom) || role === "suivi") throw new Error("outil inconnu");
          let x = JSON.parse(a.arguments), entiere = a.nom === "preparer_semaines";
          if (!entiere) { const d = lecture?.demande, y = semaineEntiere(x, texte, !!lu!.proposition?.length && !(d && (d.par !== null || d.dures !== null || d.charge || d.exclure.length))); if (y) { x = y; entiere = true; } }
          if (entiere) {
            // Des semaines complètes : tout est construit par le code, l'IA n'a donné que le cadre.
            // Ce que l'IA a donné, puis ce qui avait déjà été corrigé ou retenu, puis ce que le message dit clairement.
            const k0 = cadre(x, texte, lu!.pratiques), avant = lu!.proposition?.length ? lu!.cadre : null, h = habitudes(lu!, aujourdhui());
            let k: Cadre = { ...k0, parSemaine: k0.parSemaine ?? (avant ? avant.parSemaine : h.par), dures: k0.dures ?? (k0.parSemaine ? null : avant ? avant.dures ?? null : h.dures), exclure: [...new Set([...k0.exclure, ...(avant?.exclure ?? h.exclure)])].filter((a) => !k0.accents.includes(a)), longueMax: k0.longueMax ?? avant?.longueMax ?? null, longuePlus: avant?.longuePlus ?? 0, charge: (avant?.charge ?? 0) + (k0.charge ?? 0), douce: avant?.douce, repos: [...new Set([...k0.repos, ...(avant?.repos ?? []), ...h.repos])], jours: avant?.jours ?? (h.jours.length ? h.jours : undefined) };
            if (lecture && !lecture.rien) { const d = lecture.demande; let sports = k.sports;
              // Le sport dit dans le message (« il court ») ou connu de la fiche passe avant celui que l'IA suppose.
              if (d.sports.length) { if (!lu!.pratiques.length || !sports.some((s) => d.sports.includes(s))) sports = [...new Set(d.sports)]; } else if (!lu!.pratiques.length) { const s = sportDe(lu!, lu!.prevues); if (s && !sports.includes(s) && !/v[ée]lo|nat|nag|home/i.test(dites)) sports = [s]; }
               k = { ...corriger(k, { ...d, charge: k0.charge ? 0 : d.charge }, null, null, texte), sports, debut: k.debut, semaines: k.semaines }; }
            k.sansFractionne = [...new Set([...k.sansFractionne, ...sansFractionne(dites)])];
            const dit = await noter(x);
            const plan = planifier(k, lu!);
            proposition = verifierSeances({ seances: plan.seances }, false, lu!);
            if (athlete) await retenir(x.faits);
            cadreGarde = k;
            reponse = ""; ajouter(plan.texte + dit);
            break;
          }
          allures += await noter(x);
          // Un changement ne cite que les jours qui bougent : le reste de la proposition en attente est gardé.
          const oter = liste(x.retirer).filter((d) => /^\d{4}-\d\d-\d\d$/.test(d)), attente = x.nouveau_depart === true ? [] : (lu!.proposition ?? []).filter((s) => s.d >= aujourdhui() && !oter.includes(s.d) && !(estTest(s) && /pas .{0,30}test|sans .{0,12}test/i.test(texte)));
          if (oter.length && !lu!.proposition) x.seances = [...(Array.isArray(x.seances) ? x.seances : []), ...oter.filter((d) => !x.seances?.some((s: Dit) => s.d === d)).map((d) => ({ d, sport: "Repos", titre: "Repos", duree_min: 0 }))];
          const neuves = Array.isArray(x.seances) && !x.seances.length && oter.length && attente.length ? [] : verifierSeances(x, tour === 2, lu!), cites = new Set(neuves.map((s) => s.d));
          // Proposition courte, ou refaite en grand : elle remplace l'ancienne, sauf si le coach en ajoute.
          if (((lu!.proposition?.length ?? 0) <= LONGUE || neuves.length >= attente.length) && !/\b(r?ajoute|en plus|aussi|garde)/i.test(texte)) attente.length = 0;
          const libere = (d: string) => !!lecture?.vides.some(([a, b]) => d >= a && d <= b);
          const l = [...attente.filter((s) => !cites.has(s.d) && !libere(s.d)), ...neuves.filter((s) => s.sport !== "Repos" || !lu!.proposition || lu!.prevues.some((p) => p.d === s.d))].sort((p, q) => p.d < q.d ? -1 : p.d > q.d ? 1 : 0);
          if (!l.length) throw new Error("il ne reste aucune séance");
          const sans = sansFractionne(dites), doutes = role === "coach" ? aRevoir(l, lu!, /aujourd|ce (soir|midi|matin)|tantôt|maintenant/i.test(texte), sans) : [];
          // Sans FTP, les zones ne veulent rien dire : le test passe d'abord, sauf si le coach n'en veut pas.
          if (role === "coach" && tour < 2 && !lu!.ftp && !lu!.testPrevu && !l.some(estTest) && !sans.includes("Vélo") && neuves.some((s) => s.sport === "Vélo" && !/_(progressif|long|sprint)$/.test(s.modele ?? "") && s.blocs?.some((b) => b.z >= 3)) && !/(sans|pas (de|besoin d.)) ?(faire )?(de |du |le |un )?test|quand même/i.test(texte)) throw new Error("FTP inconnue. Propose une seule séance de vélo, titrée « Test FTP HT », et note dans « faits » ce que le coach veut faire après le test");
          // Signalé une seule fois : le coach a le droit d'en décider autrement.
          if (doutes.length && !revu && tour < 2) {
            revu = true;
            secours = { l, dit: typeof x.explication === "string" ? x.explication.trim().slice(0, 1500) : "", doutes };
            throw new Error(`à revoir : ${doutes.join(" ; ")}. Corrige les séances que tu as choisies toi-même. Celles que le coach a demandées ainsi : garde-les et préviens-le dans l'explication`);
          }
          proposition = l;
          if (athlete) await retenir(x.faits);
          // L'explication arrive avec la proposition : pas besoin d'une deuxième demande.
          if (!reponse.trim() && typeof x.explication === "string") ajouter(x.explication.slice(0, 2000));
          if (allures) ajouter(allures);
        } catch (e) {
          console.error("refusé", tour, a.nom, (e as Error).message);
          messages.push(
            { role: "assistant", content: m.texte, tool_calls: [{ id: a.id, type: "function", function: { name: a.nom, arguments: a.arguments } }] },
            { role: "tool", tool_call_id: a.id, content: `Refusé : ${(e as Error).message}. Corrige et rappelle l'outil, sans parler de cette erreur.` },
          );
          if (reponse) ajouter("\n\n");
        }
      }
      const oublie = role === "suivi" && !retour ? pourLeCoach(texte) : null;
      if (oublie) {
        const mots = `${lu!.prenom ?? "Message"} : « ${texte.replace(/\s+/g, " ").slice(0, 500)} »`, { data, error } = await sb.rpc("dire_au_coach", { p_d: oublie.d, p_ressenti: oublie.ressenti, p_texte: mots, p_conversation: conversation });
        if (error) console.error("retour", error.message);
        else {
          retour = { id: data, d: oublie.d, ressenti: oublie.ressenti, texte: mots };
          if (!/coach/i.test(reponse)) ajouter(`${reponse.trim() ? "\n\n" : ""}J'ai transmis ton message à ton coach, qui décide des changements.`);
        }
      }
      // Le nom interne d'un modèle n'a pas à être montré : « velo_vo2_long » devient « VO2max long ».
      reponse = reponse.replace(/\b(?:velo|course|nat)_([a-z0-9_]+)\b/g, (_, x) => x.replace("vo2", "VO2max").replace("recup", "récupération").replace("anaerobie", "anaérobie").replace("cotes", "côtes").replace(/_/g, " ")).trim() || (proposition ? "Voici ma proposition." : "");
      if (!reponse) throw new Error("réponse vide");
      const { data, error } = await sb.from("messages").insert([
        { conversation_id: conversation, role: "user", texte, sortie_id: sortie, proposition: null, cadre: null },
        { conversation_id: conversation, role: "assistant", texte: reponse.slice(0, 40000), sortie_id: null, proposition, cadre: proposition ? cadreGarde : null },
      ]).select("id,role");
      if (error) throw new Error("enregistrement : " + error.message);
      await sb.from("conversations").update({ maj_le: new Date().toISOString() }).eq("id", conversation);
      dire({ fin: data.find((x) => x.role === "assistant")!.id, texte: reponse, proposition, retenu, retour });
    } catch (e) {
      console.error("chat", e instanceof IaErreur ? `${e.status} ${e.message}` : String(e));
      if (nouvelle) await sb.from("conversations").delete().eq("id", conversation!);
      dire({ e: messageErreur(e) });
    }
    await sortant.close().catch(() => {});
  })();
  if (typeof EdgeRuntime !== "undefined") EdgeRuntime.waitUntil(travail);

  return new Response(readable, { headers: { ...cors, "Content-Type": "application/x-ndjson; charset=utf-8", "Cache-Control": "no-store", "X-Content-Type-Options": "nosniff" } });
});
