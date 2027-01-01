// Montres par intervals.icu : les séances prévues partent vers Garmin ou COROS, les sorties, le poids et les nuits reviennent.
// Chaque personne donne son accord sur intervals.icu (OAuth). Le jeton reste dans le Vault, jamais dans l'appli.
import { createClient } from "npm:@supabase/supabase-js@2";
import { gunzipSync } from "npm:fflate@0.8.2";
import { importer } from "../garmin-sync/fichier.ts";
import { type Prevue, evenement, pourMontre } from "./texte.ts";

const ICU = Deno.env.get("INTERVALS_URL") ?? "https://intervals.icu", SITE = "https://mathiasvdb31.github.io";
const cors = {
  "Access-Control-Allow-Origin": SITE, "Access-Control-Allow-Headers": "authorization, apikey, content-type, x-client-info",
  "Access-Control-Allow-Methods": "POST, OPTIONS", "Vary": "Origin",
};
const json = (o: unknown, status = 200) => Response.json(o, { status, headers: cors });
const db = createClient(Deno.env.get("SUPABASE_URL")!, Deno.env.get("SUPABASE_SERVICE_ROLE_KEY")!, { auth: { persistSession: false, autoRefreshToken: false } });
// Le numéro de l'application est public (il figure dans l'adresse de la page d'accord) ; le code secret est dans le coffre de la base.
const CLIENT = Deno.env.get("INTERVALS_CLIENT_ID")?.trim() || "3099";
let code_: string | undefined = Deno.env.get("INTERVALS_CLIENT_SECRET")?.trim();
const codeAppli = async () => code_ ||= (ok(await db.rpc("montre_code_application")) as string | null) ?? undefined;
// Application acceptée par intervals.icu le 1er janvier 2027. À remettre à false pour fermer la liaison.
const ACCEPTEE = true;
const RETOUR = `${Deno.env.get("SUPABASE_URL")}/functions/v1/montre`;
// Leur page d'accord refuse une adresse de retour absente de la fiche de l'application : on le vérifie avant d'y envoyer quelqu'un.
let adresseOk = false;
const adresse = async () => adresseOk ||= await fetch(`${ICU}/api/oauth/app-for-auth?${new URLSearchParams({ client_id: CLIENT, scope: PORTEES, redirect_uri: RETOUR })}`, { signal: AbortSignal.timeout(8000) })
  .then(async (r) => { await r.body?.cancel(); if (!r.ok) console.error("adresse de retour", r.status); return r.ok; }).catch(() => false);
const ouvert = async () => ACCEPTEE && !!await codeAppli() && await adresse();
const echanger = async (code: string) => fetch(ICU + "/api/oauth/token", { method: "POST", body: new URLSearchParams({ client_id: CLIENT, client_secret: await codeAppli() ?? "", code }), signal: AbortSignal.timeout(30000) });
const PORTEES = "ACTIVITY:READ,WELLNESS:READ,CALENDAR:WRITE,SETTINGS:WRITE";
const JOURS = 14, FICHIERS = 5;

class Erreur extends Error { constructor(m: string, public code = 0) { super(m); } }
const ok = <T>(r: { data: T; error: { message: string } | null }) => { if (r.error) throw new Error(r.error.message); return r.data; };
const jour = (n = 0) => new Date(Date.now() + n * 864e5).toLocaleDateString("sv-SE", { timeZone: "Europe/Brussels" });

async function icu(jeton: string, chemin: string, method = "GET", corps?: unknown) {
  const r = await fetch(ICU + "/api/v1" + chemin, {
    method, headers: { Authorization: `Bearer ${jeton}`, ...(corps ? { "Content-Type": "application/json" } : {}) },
    body: corps ? JSON.stringify(corps) : undefined, signal: AbortSignal.timeout(30000),
  });
  if (r.ok) return r;
  await r.body?.cancel();
  if (r.status === 401) throw new Erreur("L'accès à intervals.icu a été coupé. Relie ta montre à nouveau.", 401);
  if (r.status === 403) throw new Erreur("Il manque une autorisation sur intervals.icu. Relie ta montre et laisse tout coché.", 403);
  if (r.status === 429) throw new Erreur("intervals.icu demande d'attendre un peu. Nouvel essai automatique.", 429);
  throw new Erreur(`intervals.icu a répondu ${r.status}. Nouvel essai automatique.`, r.status);
}

type Montre = { user_id: string; icu_id: string; jeton: string; portees: string; envoye: Record<string, [string, string]>; ftp: number | null; seuil: number | null; sorties: boolean };

// Sans FTP ou sans allure au seuil dans intervals.icu, la montre reçoit la séance sans watts ni allure : on remplit ce qui est vide, sans rien remplacer.
async function reglerSeuils(m: Montre, sports: Set<string>) {
  for (const [type, cle, valeur] of [["Ride", "ftp", m.ftp], ["Run", "threshold_pace", m.seuil ? Math.round(1e6 / m.seuil) / 1000 : null]] as const) {
    if (!valeur || !sports.has(type)) continue;
    const s = await (await icu(m.jeton, `/athlete/0/sport-settings/${type}`)).json();
    if (!s?.[cle]) await icu(m.jeton, `/athlete/0/sport-settings/${type}?recalcHrZones=false`, "PUT", { [cle]: valeur });
  }
}

async function envoyer(m: Montre) {
  const auj = jour();
  const lu = ok(await db.from("prevues").select("id,d,sport,titre,detail,blocs").eq("user_id", m.user_id).eq("masquee", false).gte("d", auj).lt("d", jour(JOURS)).order("d"))! as Prevue[];
  const evts = lu.filter(pourMontre).map((p) => evenement(p, m.ftp, m.seuil)), envoye: Montre["envoye"] = {}, neufs = [];
  for (const e of evts) {
    const v = JSON.stringify([e.start_date_local, e.type, e.name, e.description]), h = [...new Uint8Array(await crypto.subtle.digest("SHA-256", new TextEncoder().encode(v)))].slice(0, 8).map((x) => x.toString(16).padStart(2, "0")).join("");
    if (m.envoye[e.external_id]?.[1] !== h) neufs.push(e);
    envoye[e.external_id] = [e.start_date_local.slice(0, 10), h];
  }
  // Retirées du plan : seulement celles que Carnet a envoyées et qui ne sont pas passées.
  const enTrop = Object.entries(m.envoye).filter(([k, [d]]) => !envoye[k] && d >= auj).map(([external_id]) => ({ external_id }));
  if (enTrop.length) await icu(m.jeton, "/athlete/0/events/bulk-delete", "PUT", enTrop);
  if (neufs.length) {
    await reglerSeuils(m, new Set(neufs.map((e) => e.type)));
    await icu(m.jeton, "/athlete/0/events/bulk?upsert=true", "POST", neufs);
  }
  return { envoye, change: neufs.length + enTrop.length };
}

async function recevoirSorties(m: Montre) {
  // deno-lint-ignore no-explicit-any
  const l: any[] = await (await icu(m.jeton, `/athlete/0/activities?oldest=${jour(-90)}&newest=${jour(1)}&fields=id,name,source,file_type,start_date_local`)).json();
  const dispo = l.filter((a) => a?.id && a.file_type && a.source !== "STRAVA" && a.source !== "MANUAL");
  if (!dispo.length) return 0;
  const neuves = new Set(ok(await db.rpc("montre_neuves", { p_user: m.user_id, p_ids: dispo.map((a) => String(a.id)) })) as string[]);
  let n = 0;
  for (const a of dispo.filter((x) => neuves.has(String(x.id))).slice(0, FICHIERS)) {
    let fini = false;
    try {
      const chemin = `/activity/${encodeURIComponent(a.id)}/` + (/^fit/i.test(a.file_type) ? "file" : "fit-file");
      let o: Uint8Array = new Uint8Array(await (await icu(m.jeton, chemin)).arrayBuffer());
      if (o[0] === 0x1f && o[1] === 0x8b) o = gunzipSync(o);
      const r = await importer(db, m.user_id, o, a.name ? String(a.name).slice(0, 300) : undefined);
      if ("id" in r) { fini = true; n++; } else console.error("sortie", r.erreur);
    } catch (e) {
      if (e instanceof Erreur && [401, 403, 429].includes(e.code)) throw e;
      console.error("sortie", String(e));
    }
    ok(await db.rpc("montre_sortie", { p_user: m.user_id, p_id: String(a.id), p_fini: fini }));
  }
  return n;
}

async function recevoirSante(m: Montre) {
  // deno-lint-ignore no-explicit-any
  const l: any[] = await (await icu(m.jeton, `/athlete/0/wellness?oldest=${jour(-90)}&newest=${jour()}`)).json();
  const n = (x: unknown, a: number, b: number) => typeof x === "number" && x >= a && x <= b ? x : null, r = (x: number | null) => x === null ? null : Math.round(x);
  const lignes = l.filter((w) => /^\d{4}-\d\d-\d\d$/.test(w?.id)).map((w) => ({
    // « temp… » : valeur reportée d'un autre jour, pas une mesure.
    user_id: m.user_id, d: w.id, poids: w.tempWeight ? null : n(w.weight, 25, 300), fc_repos: w.tempRestingHR ? null : r(n(w.restingHR, 20, 150)),
    vfc: r(n(w.hrv, 1, 400)), sommeil_s: r(n(w.sleepSecs, 600, 86400)), sommeil_note: r(n(w.sleepScore, 0, 100)), source: "intervals", maj: new Date().toISOString(),
  })).filter((w) => w.poids ?? w.fc_repos ?? w.vfc ?? w.sommeil_s);
  if (lignes.length) ok(await db.from("sante").upsert(lignes, { onConflict: "user_id,d" }));
}

async function synchroniser(m: Montre) {
  const a = (p: string) => m.portees.includes(p), soucis: string[] = [];
  let envoye: Montre["envoye"] | null = null, change = 0, nouvelles = 0, lues = false;
  const essai = async (f: () => Promise<void>) => { try { await f(); } catch (e) { console.error("montre", String(e)); if (e instanceof Erreur && [401, 429].includes(e.code)) throw e; soucis.push(e instanceof Erreur ? e.message : "La synchro a échoué, nouvel essai automatique."); } };
  try {
    if (a("CALENDAR:WRITE")) await essai(async () => { const r = await envoyer(m); envoye = r.envoye; change = r.change; });
    else soucis.push("Les séances ne partent pas : l'accès au calendrier a été décoché. Relie ta montre et laisse tout coché.");
    if (m.sorties) {
      lues = true;
      if (a("ACTIVITY:")) await essai(async () => { nouvelles = await recevoirSorties(m); });
      if (a("WELLNESS:")) await essai(() => recevoirSante(m));
    }
  } catch (e) { soucis.push((e as Erreur).message); }
  ok(await db.rpc("montre_noter", { p_user: m.user_id, p_erreur: soucis[0] ?? null, p_envoye: envoye, p_sorties: lues }));
  return { change, nouvelles, erreur: soucis[0] ?? null };
}

const retour = (h: string) => new Response(null, { status: 302, headers: { Location: `${SITE}/carnet/relie.html#${h}`, "Cache-Control": "no-store", "Referrer-Policy": "no-referrer" } });

// Retour d'intervals.icu après l'accord. Le code ne sert qu'une fois et l'état dit pour qui c'est.
async function revenir(u: URL) {
  const etat = u.searchParams.get("state") ?? "", code = u.searchParams.get("code");
  if (u.searchParams.get("error")) return retour("refus");
  if (!code || !/^[0-9a-f]{48}$/.test(etat)) return retour("perime");
  const qui = (ok(await db.rpc("montre_etat_prendre", { p_etat: etat })) as { user_id: string; prenom: string }[])[0];
  if (!qui) return retour("perime");
  const r = await echanger(code);
  if (!r.ok) { console.error("jeton", r.status); return retour("echec"); }
  const j = await r.json();
  if (!j.access_token || !j.athlete?.id) return retour("echec");
  ok(await db.rpc("montre_ranger", { p_user: qui.user_id, p_icu: String(j.athlete.id), p_jeton: j.access_token, p_portees: String(j.scope ?? "") }));
  return retour("ok=" + encodeURIComponent(qui.prenom ?? ""));
}

Deno.serve(async (req) => {
  if (req.method === "OPTIONS") return new Response(null, { headers: cors });
  if (req.method === "GET") { try { return await revenir(new URL(req.url)); } catch (e) { console.error("retour", String(e)); return retour("echec"); } }
  if (req.method !== "POST") return json({ erreur: "Méthode refusée" }, 405);

  const secret = req.headers.get("x-synchro-secret");
  if (secret) {
    const { data } = await db.rpc("verifier_secret_synchro", { s: secret });
    if (data !== true) return json({ erreur: "Refusé" }, 401);
    // Essai du code de l'application, avec un faux accord : dit seulement ce que répond intervals.icu.
    if ((await req.json().catch(() => ({}))).essai) { const r = await echanger("essai"); return json({ statut: r.status, reponse: (await r.text()).slice(0, 300) }); }
    const l = ok(await db.rpc("montres_a_faire", { p_max: 10 })) as Montre[], bilan = [];
    for (const m of l) { const r = await synchroniser(m).catch((e) => { console.error("montre", String(e)); return null; }); bilan.push(r); }
    return json({ montres: l.length, envoyees: bilan.reduce((s, r) => s + (r?.change ?? 0), 0), sorties: bilan.reduce((s, r) => s + (r?.nouvelles ?? 0), 0) });
  }

  const auth = req.headers.get("authorization") ?? "", { data } = await db.auth.getUser(auth.replace(/^Bearer /i, "")), moi = data.user?.id;
  if (!moi) return json({ erreur: "Refusé" }, 401);
  const { action, athlete } = await req.json().catch(() => ({}));
  try {
    if (action === "lien") {
      if (!await ouvert()) return json({ erreur: "La liaison n'est pas encore ouverte. Réessaie un peu plus tard." }, 409);
      const etat = ok(await db.rpc("montre_etat_creer", { p_user: moi }));
      if (!etat) return json({ erreur: "Ce compte ne peut pas être relié ici." }, 409);
      const q = new URLSearchParams({ client_id: CLIENT, redirect_uri: RETOUR, scope: PORTEES, state: etat });
      return json({ url: `${ICU}/oauth/authorize?${q}` });
    }
    if (action === "ouvert") return json({ ouvert: await ouvert() });
    if (action === "couper") {
      const m = (ok(await db.rpc("montre_jeton", { p_user: moi })) as { jeton: string; envoye: Montre["envoye"] }[])[0];
      if (m) {
        const futurs = Object.entries(m.envoye).filter(([, [d]]) => d >= jour()).map(([external_id]) => ({ external_id }));
        // Même si intervals.icu ne répond pas, Carnet oublie l'accès.
        if (futurs.length) await icu(m.jeton, "/athlete/0/events/bulk-delete", "PUT", futurs).catch((e) => console.error("couper", String(e)));
        await icu(m.jeton, "/disconnect-app", "DELETE").catch((e) => console.error("couper", String(e)));
        ok(await db.rpc("montre_oublier", { p_user: moi }));
      }
      return json({ ok: true });
    }
    if (action === "maintenant") {
      let qui = moi;
      if (athlete && athlete !== moi) {
        // Un coach ne peut lancer que la synchro de ses athlètes : la base vérifie avec sa propre session.
        const lui = createClient(Deno.env.get("SUPABASE_URL")!, Deno.env.get("SUPABASE_ANON_KEY")!, { auth: { persistSession: false }, global: { headers: { Authorization: auth } } });
        const { data: vu } = await lui.rpc("montre_etat", { p: athlete });
        if (!vu?.length) return json({ erreur: "Pas de montre reliée." }, 404);
        qui = athlete;
      }
      const m = (ok(await db.rpc("montres_a_faire", { p_user: qui, p_max: 1 })) as Montre[])[0];
      if (!m) return json({ erreur: "Déjà actualisé il y a moins d'une minute." }, 429);
      return json(await synchroniser(m));
    }
    return json({ erreur: "Demande inconnue" }, 400);
  } catch (e) {
    console.error("montre", String(e));
    return json({ erreur: "La liaison a échoué. Réessaie dans une minute." }, 500);
  }
});
