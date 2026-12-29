// Séances planifiées par le coach -> plan de Carnet, par un lien de calendrier (.ics) : celui que
// Garmin Connect publie (les 30 prochains jours) ou celui de Nolio. Lecture seule des deux côtés.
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
// Garmin répond une page vide pour un lien inconnu comme pour un calendrier sans séance.
class Vide extends Erreur {}
const source = (u: URL) => /(^|\.)garmin\.com$/.test(u.hostname) ? "Garmin" : /(^|\.)nolio\.io$/.test(u.hostname) ? "Nolio" : null;

function adresse(x: string): URL {
  let u: URL;
  try { u = new URL(x.trim().replace(/^webcals?:/i, "https:")); } catch { throw new Erreur("Ce n'est pas un lien. Copie l'adresse entière, qui commence par https."); }
  if (u.protocol !== "https:" || u.port || u.username || !source(u)) throw new Erreur("Ce lien ne vient ni de Garmin ni de Nolio.");
  return u;
}
async function telecharger(x: string): Promise<string> {
  let u = adresse(x);
  const nom = source(u);
  for (let i = 0; i < 4; i++) {
    const r = await fetch(u, { redirect: "manual", headers: { Accept: "text/calendar, */*", "User-Agent": "Mozilla/5.0 (compatible; calendar-subscription)" }, signal: AbortSignal.timeout(25000) })
      .catch(() => { throw new Erreur(`${nom} ne répond pas pour le moment.`); });
    const suite = r.headers.get("location");
    if (r.status >= 300 && r.status < 400 && suite) { await r.body?.cancel(); u = adresse(new URL(suite, u).href); continue; }
    if ([401, 403, 404, 410].includes(r.status)) throw new Erreur(`${nom} refuse ce lien (${r.status}). Publie de nouveau le calendrier et recopie le lien.`);
    if (!r.ok) throw new Erreur(`${nom} a répondu ${r.status}.`);
    const t = await r.text();
    if (nom === "Garmin" && !t.trim() && /calendar.*export/.test(u.pathname)) throw new Vide("Garmin ne donne aucune séance prévue pour le moment. Si ton calendrier Garmin en contient, publie-le de nouveau et recopie le lien.");
    if (t.length > 8e6 || !t.includes("BEGIN:VCALENDAR")) throw new Erreur("Ce lien n'ouvre pas un calendrier. Dans Garmin Connect, prends celui de « Publier le calendrier ».");
    return t;
  }
  throw new Erreur("Ce lien ne s'ouvre pas.");
}

const jour = (n: number) => new Date(Date.now() + n * 864e5).toLocaleDateString("sv-SE", { timeZone: "Europe/Brussels" });
async function lire(user: string, url: string): Promise<number> {
  const brut = await telecharger(url);
  // Pour le diagnostic : le nom des champs reçus, jamais leur contenu.
  console.log("champs", [...new Set([...brut.matchAll(/^([A-Z-]+)(;[A-Z-]+)?[^:\r\n]*:(.?)/gm)].map((m) => m[1] + (m[2] ?? "") + (m[3].trim() ? "" : " (vide)")))].join(" ").slice(0, 900));
  const evts = lireIcs(brut, source(adresse(url)) === "Garmin").filter((e) => e.d >= jour(-28) && e.d <= jour(400)).slice(0, 1500);
  const { data, error } = await db.rpc("nolio_appliquer", { p_user: user, p_debut: jour(0), p_evts: evts });
  if (error) { console.error("rangement", error.message); throw new Erreur("Les séances n'ont pas pu être rangées."); }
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
        await db.from("nolio_sync").update({ erreur: e instanceof Erreur ? e.message : "La lecture du calendrier a échoué, nouvel essai automatique." }).eq("user_id", x.user_id);
      }
    }));
    return json({ lus: ok, sur: l.length });
  }

  const { data: { user } } = await db.auth.getUser(req.headers.get("authorization")?.replace(/^Bearer /i, "") ?? "");
  if (!user) return json({ erreur: "Refusé" }, 401);
  const c = await req.json().catch(() => null);
  const { data: s } = await db.from("nolio_sync").select("url,dernier_essai").eq("user_id", user.id).maybeSingle();
  const url = typeof c?.url === "string" ? c.url.slice(0, 1000) : s?.url;
  if (!url) return json({ erreur: "Colle d'abord ton lien." }, 400);
  if (typeof c?.url !== "string" && s?.dernier_essai && Date.now() - Date.parse(s.dernier_essai) < 20000) return json({ erreur: "Déjà relu à l'instant." }, 429);
  try {
    if (typeof c?.url === "string") {
      // Le lien n'est gardé que s'il ouvre vraiment un calendrier (ou un calendrier Garmin encore vide).
      try { lireIcs(await telecharger(url)); } catch (e) { if (!(e instanceof Vide)) throw e; }
      const { error } = await db.from("nolio_sync").upsert({ user_id: user.id, url: adresse(url).href, erreur: null, nb: 0 });
      if (error) throw new Erreur("Ton compte n'est pas encore activé.");
    }
    await db.from("nolio_sync").update({ dernier_essai: new Date().toISOString() }).eq("user_id", user.id);
    return json({ nb: await lire(user.id, url) });
  } catch (e) {
    if (!(e instanceof Erreur)) console.error("nolio", String(e));
    const erreur = e instanceof Erreur ? e.message : "La lecture du calendrier a échoué.";
    if (e instanceof Vide) { await db.from("nolio_sync").update({ erreur }).eq("user_id", user.id); return json({ nb: 0, note: erreur }); }
    if (typeof c?.url !== "string") await db.from("nolio_sync").update({ erreur }).eq("user_id", user.id);
    return json({ erreur }, 502);
  }
});
