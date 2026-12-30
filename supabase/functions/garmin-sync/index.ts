// Synchro Garmin -> Carnet. Lecture seule côté Garmin : uniquement des GET,
// plus le POST officiel qui échange la clé contre un jeton.
import { createClient } from "npm:@supabase/supabase-js@2";
import { unzipSync } from "npm:fflate@0.8.2";
import { analyser } from "./fit.ts";
import { monteesDe, rangerCotes } from "./montees.ts";
import { importer } from "./fichier.ts";
import { lireSante } from "./sante.ts";

const GARMIN = "https://personal.connectapi.garmin.com";
const cors = {
  "Access-Control-Allow-Origin": "https://mathiasvdb31.github.io",
  "Access-Control-Allow-Headers": "authorization, apikey, content-type, x-client-info",
  "Access-Control-Allow-Methods": "POST, OPTIONS",
  "Vary": "Origin",
};
const json = (o: unknown, status = 200) => Response.json(o, { status, headers: cors });
const db = createClient(Deno.env.get("SUPABASE_URL")!, Deno.env.get("SUPABASE_SERVICE_ROLE_KEY")!, {
  auth: { persistSession: false, autoRefreshToken: false },
});

class Erreur extends Error {}
const ok = <T>(r: { data: T; error: { message: string } | null }) => { if (r.error) throw new Error(r.error.message); return r.data; };

async function garmin(chemin: string, token: string, accept = "application/json") {
  const r = await fetch(GARMIN + chemin, { headers: { Authorization: `Bearer ${token}`, Accept: accept }, signal: AbortSignal.timeout(30000) });
  if (r.status === 429) throw new Erreur("Garmin limite les demandes, nouvel essai plus tard.");
  if (!r.ok) throw new Erreur(`Garmin a répondu ${r.status}.`);
  return r;
}

const PAR_PAGE = 100, PAGES = 5, DETAILS = 10;
const VERSION = 4; // version de l'analyse (« v » dans fit.ts) : une sortie plus ancienne est relue
const SPORTS: [RegExp, string][] = [
  [/cycling|biking|bmx|ride|cyclocross/, "Vélo"], [/running|run$/, "Course"], [/swimming/, "Natation"],
  [/walking/, "Marche"], [/hiking|mountaineering/, "Randonnée"], [/strength/, "Musculation"], [/ski|snow/, "Ski"],
];
// deno-lint-ignore no-explicit-any
function ligne(a: any, user_id: string) {
  const type = String(a.activityType?.typeKey ?? "autre");
  const sport = SPORTS.find(([re]) => re.test(type))?.[1] ?? "Autre";
  const debut = String(a.startTimeLocal ?? "").replace("T", " ").slice(0, 19);
  const duree = Math.round(a.duration ?? a.elapsedDuration ?? 0);
  if (!a.activityId || !/^\d{4}-\d\d-\d\d/.test(debut) || duree <= 0) return null;
  const n = (x: unknown) => typeof x === "number" && isFinite(x) && x > 0 ? Math.round(x) : null;
  return {
    user_id, source: "garmin", garmin_id: a.activityId, d: debut.slice(0, 10), debut, sport, type_garmin: type,
    nom: a.activityName ? String(a.activityName).slice(0, 300) : null,
    km: Math.round((a.distance ?? 0) / 10) / 100, duree_s: duree, deplus: n(a.elevationGain),
    w_moy: n(a.avgPower), w_norm: n(a.normPower), w_max: n(a.maxPower), cadence: n(a.averageBikingCadenceInRevPerMinute),
  };
}

async function synchroniser(user_id: string, ftp: number | null, etat: { decalage: number; historique_fini: boolean }) {
  const cle = Deno.env.get("GARMIN_PERSONAL_API_KEY")?.trim();
  if (!cle) throw new Erreur("La clé Garmin n'est pas encore enregistrée.");
  const r = await fetch(GARMIN + "/personalapitoken-service/personal-api/personal-api-key/token", {
    method: "POST", headers: { Accept: "*/*", Authorization: `ApiKey ${cle}` }, signal: AbortSignal.timeout(30000),
  });
  if (r.status === 401 || r.status === 403) throw new Erreur("Garmin refuse la clé : elle est peut-être expirée, à recréer.");
  if (!r.ok) throw new Erreur(`Garmin a répondu ${r.status} à la connexion.`);
  const corps = (await r.text()).trim();
  let token = corps.replace(/^"|"$/g, "");
  if (corps.startsWith("{")) { const o = JSON.parse(corps); token = o.access_token ?? o.accessToken ?? o.token; }
  if (!token) throw new Erreur("Réponse de connexion Garmin inattendue.");

  const page = async (start: number) => {
    const x = await (await garmin(`/activitylist-service/activities/search/activities?start=${start}&limit=${PAR_PAGE}`, token)).json();
    const l = Array.isArray(x) ? x : x?.activities ?? x?.activityList;
    if (!Array.isArray(l)) throw new Erreur("Liste Garmin dans un format inattendu.");
    return l;
  };
  let nouvelles = 0;
  // deno-lint-ignore no-explicit-any
  const ranger = async (liste: any[]) => {
    const lignes = liste.map((a) => ligne(a, user_id)).filter((x) => x !== null);
    if (!lignes.length) return;
    const connus = new Set(ok(await db.from("sorties").select("garmin_id").eq("user_id", user_id)
      .in("garmin_id", lignes.map((l) => l.garmin_id)))!.map((x) => Number(x.garmin_id)));
    const neuf = lignes.filter((l) => !connus.has(Number(l.garmin_id)));
    const maj = lignes.filter((l) => connus.has(Number(l.garmin_id)));
    // Deux envois distincts : une mise à jour ne doit pas remettre l'analyse en attente.
    if (neuf.length) ok(await db.from("sorties").upsert(neuf.map((l) => ({ ...l, detail_etat: "attente" })), { onConflict: "user_id,garmin_id" }));
    if (maj.length) ok(await db.from("sorties").upsert(maj, { onConflict: "user_id,garmin_id" }));
    nouvelles += neuf.length;
  };

  const recentes = await page(0);
  await ranger(recentes);
  if (!etat.historique_fini) {
    // De nouvelles sorties décalent les pages vers le bas : au pire on relit, on ne saute rien.
    let decalage = Math.max(etat.decalage, PAR_PAGE), fini = recentes.length < PAR_PAGE;
    for (let i = 0; i < PAGES && !fini; i++) {
      const l = await page(decalage);
      await ranger(l);
      fini = l.length < PAR_PAGE; decalage += l.length;
    }
    ok(await db.from("garmin_sync").update({ decalage, historique_fini: fini }).eq("user_id", user_id));
  }

  // Poids, cœur au repos et nuits : en plus, un échec ici ne bloque pas les sorties.
  await lireSante(db, user_id, async (chemin) => { const r = await garmin(chemin, token); const t = await r.text(); return t ? JSON.parse(t) : null; }).catch((e) => console.error("santé", String(e)));

  // D'abord les sorties récentes, puis celles analysées avant l'arrivée des côtes et des séries, puis l'historique.
  const champs = "id,garmin_id,essais,sport,d,detail_etat", mois = new Date(Date.now() - 30 * 864e5).toISOString().slice(0, 10);
  const attente = ok(await db.from("sorties").select(champs).eq("user_id", user_id).eq("detail_etat", "attente").gte("d", mois).order("d", { ascending: false }).limit(DETAILS))!;
  // Quelques anciennes jamais analysées à chaque passage, pour qu'elles n'attendent pas la fin des relectures.
  if (attente.length < DETAILS) {
    attente.push(...ok(await db.from("sorties").select(champs).eq("user_id", user_id).eq("detail_etat", "attente").lt("d", mois).order("d", { ascending: false }).limit(Math.min(4, DETAILS - attente.length)))!);
  }
  if (attente.length < DETAILS) {
    attente.push(...ok(await db.from("sorties").select(champs).eq("user_id", user_id).eq("source", "garmin").eq("detail_etat", "ok").lt("essais", 5)
      .neq("detail->>v", String(VERSION)).order("d", { ascending: false }).limit(DETAILS - attente.length))!);
  }
  const connues = attente.length ? await monteesDe(db, user_id) : [];
  let analysees = 0;
  // La FTP est celle du vélo : pas de zones ni de charge pour la course.
  for (const s of attente) {
    try {
      const z = new Uint8Array(await (await garmin(`/download-service/files/activity/${s.garmin_id}`, token,
        "application/zip, application/x-zip-compressed, application/octet-stream")).arrayBuffer());
      const f = Object.entries(unzipSync(z)).find(([n]) => /\.fit$/i.test(n));
      if (f) {
        const { cotes, coeur, ...detail } = analyser(f[1], s.sport === "Vélo" ? ftp : null, s.sport);
        await rangerCotes(db, { id: s.id, user_id, d: s.d, sport: s.sport }, cotes, connues);
        ok(await db.from("sorties").update({ detail, coeur, detail_etat: "ok" }).eq("id", s.id));
      } else ok(await db.from("sorties").update({ detail_etat: "sans" }).eq("id", s.id));
      analysees++;
    } catch (e) {
      console.error("analyse", s.garmin_id, String(e));
      ok(await db.from("sorties").update({ essais: s.essais + 1, detail_etat: s.detail_etat === "ok" ? "ok" : s.essais >= 4 ? "erreur" : "attente" }).eq("id", s.id));
      if (e instanceof Erreur && e.message.includes("limite")) break;
    }
  }
  return { nouvelles, analysees };
}

Deno.serve(async (req) => {
  if (req.method === "OPTIONS") return new Response(null, { headers: cors });
  if (req.method !== "POST") return json({ erreur: "Méthode refusée" }, 405);

  // Autorisés : le planificateur (secret) ou la personne propriétaire de la synchro (session).
  const secret = req.headers.get("x-synchro-secret");
  let demandeur: string | null = null;
  if (secret) {
    const { data } = await db.rpc("verifier_secret_synchro", { s: secret });
    if (data !== true) return json({ erreur: "Refusé" }, 401);
  } else {
    const jwt = req.headers.get("authorization")?.replace(/^Bearer /i, "") ?? "";
    const { data } = await db.auth.getUser(jwt);
    demandeur = data.user?.id ?? null;
    if (!demandeur) return json({ erreur: "Refusé" }, 401);
    // Un fichier envoyé par la personne : rien à voir avec le compte Garmin relié.
    if (req.headers.get("content-type")?.startsWith("application/octet-stream")) {
      if (Number(req.headers.get("content-length") ?? 0) > 20e6) return json({ erreur: "Fichier trop lourd (20 Mo au plus)." }, 413);
      const o = new Uint8Array(await req.arrayBuffer());
      if (o.length > 20e6) return json({ erreur: "Fichier trop lourd (20 Mo au plus)." }, 413);
      const r = await importer(db, demandeur, o);
      return json(r, "erreur" in r ? 400 : 200);
    }
  }

  // Une seule clé Garmin, donc un seul propriétaire : jamais mélangé avec une autre personne.
  const { data: lignes, error } = await db.from("garmin_sync").select("user_id,decalage,historique_fini,sportifs(ftp)").limit(2);
  if (error || lignes.length !== 1) return json({ erreur: "Synchro non configurée" }, 409);
  const s = lignes[0];
  if (demandeur && demandeur !== s.user_id) return json({ erreur: "Refusé" }, 403);

  const limite = new Date(Date.now() - 60000).toISOString();
  const { data: pris } = await db.from("garmin_sync").update({ dernier_essai: new Date().toISOString() })
    .eq("user_id", s.user_id).or(`dernier_essai.is.null,dernier_essai.lt.${limite}`).select("user_id");
  if (!pris?.length) return json({ erreur: "Déjà actualisé il y a moins d'une minute." }, 429);

  try {
    const sp = s.sportifs as unknown as { ftp: number | null } | null;
    const res = await synchroniser(s.user_id, sp?.ftp ?? null, s);
    await db.from("garmin_sync").update({ dernier_succes: new Date().toISOString(), erreur: null }).eq("user_id", s.user_id);
    return json(res);
  } catch (e) {
    console.error("synchro", String(e));
    const message = e instanceof Erreur ? e.message : "La synchro a échoué, nouvel essai automatique.";
    await db.from("garmin_sync").update({ erreur: message }).eq("user_id", s.user_id);
    return json({ erreur: message }, 502);
  }
});
