// Séances planifiées dans Nolio -> plan de Carnet, par le lien de calendrier (.ics) que Nolio
// donne à chaque sportif. Lecture seule : rien n'est jamais écrit dans Nolio.
import { createClient } from "npm:@supabase/supabase-js@2";
import { lireIcs } from "./ics.ts";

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

function adresse(x: string): URL {
  let u: URL;
  try { u = new URL(x.trim().replace(/^webcals?:/i, "https:")); } catch { throw new Erreur("Ce n'est pas un lien. Copie l'adresse entière donnée par Nolio."); }
  if (u.protocol !== "https:" || u.port || u.username || !/(^|\.)nolio\.io$/.test(u.hostname)) throw new Erreur("Ce lien ne vient pas de nolio.io.");
  return u;
}
async function telecharger(x: string): Promise<string> {
  let u = adresse(x);
  for (let i = 0; i < 4; i++) {
    const r = await fetch(u, { redirect: "manual", headers: { Accept: "text/calendar, */*", "User-Agent": "Mozilla/5.0 (compatible; calendar-subscription)" }, signal: AbortSignal.timeout(25000) })
      .catch(() => { throw new Erreur("Nolio ne répond pas pour le moment."); });
    const suite = r.headers.get("location");
    if (r.status >= 300 && r.status < 400 && suite) { await r.body?.cancel(); u = adresse(new URL(suite, u).href); continue; }
    if ([401, 403, 404, 410].includes(r.status)) throw new Erreur(`Nolio refuse ce lien (${r.status}). Active-le dans Nolio ou recopie-le.`);
    if (!r.ok) throw new Erreur(`Nolio a répondu ${r.status}.`);
    const t = await r.text();
    if (t.length > 8e6 || !t.includes("BEGIN:VCALENDAR")) throw new Erreur("Ce lien n'ouvre pas un calendrier. Prends celui des séances planifiées, qui finit souvent par .ics.");
    return t;
  }
  throw new Erreur("Ce lien ne s'ouvre pas.");
}

const jour = (n: number) => new Date(Date.now() + n * 864e5).toLocaleDateString("sv-SE", { timeZone: "Europe/Brussels" });
async function lire(user: string, url: string): Promise<number> {
  const evts = lireIcs(await telecharger(url)).filter((e) => e.d >= jour(-28) && e.d <= jour(400)).slice(0, 1500);
  const { data, error } = await db.rpc("nolio_appliquer", { p_user: user, p_debut: jour(0), p_evts: evts });
  if (error) { console.error("rangement", error.message); throw new Erreur("Les séances Nolio n'ont pas pu être rangées."); }
  return data as number;
}

Deno.serve(async (req) => {
  if (req.method === "OPTIONS") return new Response(null, { headers: cors });
  if (req.method !== "POST") return json({ erreur: "Méthode refusée" }, 405);

  const secret = req.headers.get("x-synchro-secret");
  if (secret) {
    const { data } = await db.rpc("verifier_secret_synchro", { s: secret });
    if (data !== true) return json({ erreur: "Refusé" }, 401);
    const { data: l, error } = await db.from("nolio_sync").select("user_id,url").order("dernier_essai", { nullsFirst: true }).limit(50);
    if (error) return json({ erreur: "Lecture impossible" }, 500);
    let ok = 0;
    // Chaque personne séparément : le problème de l'une n'arrête pas les autres.
    await Promise.all(l.map(async (x) => {
      await db.from("nolio_sync").update({ dernier_essai: new Date().toISOString() }).eq("user_id", x.user_id);
      try { await lire(x.user_id, x.url); ok++; } catch (e) {
        if (!(e instanceof Erreur)) console.error("nolio", String(e));
        await db.from("nolio_sync").update({ erreur: e instanceof Erreur ? e.message : "La lecture de Nolio a échoué, nouvel essai automatique." }).eq("user_id", x.user_id);
      }
    }));
    return json({ lus: ok, sur: l.length });
  }

  const { data: { user } } = await db.auth.getUser(req.headers.get("authorization")?.replace(/^Bearer /i, "") ?? "");
  if (!user) return json({ erreur: "Refusé" }, 401);
  const c = await req.json().catch(() => null);
  const { data: s } = await db.from("nolio_sync").select("url,dernier_essai").eq("user_id", user.id).maybeSingle();
  const url = typeof c?.url === "string" ? c.url.slice(0, 1000) : s?.url;
  if (!url) return json({ erreur: "Colle d'abord ton lien Nolio." }, 400);
  if (typeof c?.url !== "string" && s?.dernier_essai && Date.now() - Date.parse(s.dernier_essai) < 20000) return json({ erreur: "Déjà relu à l'instant." }, 429);
  try {
    if (typeof c?.url === "string") {
      // Le lien n'est gardé que s'il ouvre vraiment un calendrier Nolio.
      lireIcs(await telecharger(url));
      const { error } = await db.from("nolio_sync").upsert({ user_id: user.id, url: adresse(url).href, erreur: null });
      if (error) throw new Erreur("Ton compte n'est pas encore activé.");
    }
    await db.from("nolio_sync").update({ dernier_essai: new Date().toISOString() }).eq("user_id", user.id);
    return json({ nb: await lire(user.id, url) });
  } catch (e) {
    if (!(e instanceof Erreur)) console.error("nolio", String(e));
    const erreur = e instanceof Erreur ? e.message : "La lecture de Nolio a échoué.";
    if (typeof c?.url !== "string") await db.from("nolio_sync").update({ erreur }).eq("user_id", user.id);
    return json({ erreur }, 502);
  }
});
