// Création d'un compte (ou nouveau mot de passe) à partir du lien envoyé par un coach.
// Sans lien valide, cette fonction ne fait rien et ne dit rien.
import { createClient } from "npm:@supabase/supabase-js@2";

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
const texte = (x: unknown, max: number) => typeof x === "string" ? x.trim().replace(/\s+/g, " ").slice(0, max) : "";
const PERIME = "Ce lien n'est plus valable. Demande le nouveau lien à ton coach.";

Deno.serve(async (req) => {
  if (req.method === "OPTIONS") return new Response(null, { headers: cors });
  if (req.method !== "POST") return json({ erreur: "Méthode refusée" }, 405);
  const c = await req.json().catch(() => null);
  const jeton = c?.jeton;
  if (typeof jeton !== "string" || !/^[0-9a-f]{48}$/.test(jeton)) return json({ erreur: PERIME }, 404);

  const { data, error } = await db.rpc("invitation_lire", { p_jeton: jeton });
  if (error) { console.error("lecture", error.message); return json({ erreur: "Le lien n'a pas pu être vérifié. Réessaie." }, 500); }
  const inv = data?.[0] as { coach: string; pour: string | null; prenom: string | null } | undefined;
  if (!inv) return json({ erreur: PERIME }, 404);
  if (c.mdp === undefined) return json({ coach: inv.coach, nouveau_mdp: !!inv.pour, prenom: inv.prenom });

  const mdp = c.mdp;
  if (typeof mdp !== "string" || mdp.length < 8 || mdp.length > 72) return json({ erreur: "Choisis un mot de passe de 8 caractères au moins." }, 400);
  const prenom = texte(c.prenom, 40), nom = texte(c.nom, 60), email = texte(c.email, 200).toLowerCase();
  if (!inv.pour && !prenom) return json({ erreur: "Indique ton prénom." }, 400);
  if (!inv.pour && !/^[^\s@]+@[^\s@]+\.[^\s@]+$/.test(email)) return json({ erreur: "Vérifie ton adresse e-mail." }, 400);

  // Un lien personnel est bloqué avant de servir : deux envois en même temps n'en font qu'un. Le lien commun d'un coach reste ouvert.
  const { data: pris } = await db.rpc("invitation_prendre", { p_jeton: jeton });
  if (pris !== true) return json({ erreur: PERIME }, 404);
  const refus = async (erreur: string, status = 400) => { await db.rpc("invitation_rendre", { p_jeton: jeton }); return json({ erreur }, status); };
  const FAIBLE = "Ce mot de passe est trop facile à deviner. Choisis-en un autre.";

  if (inv.pour) {
    const { data: u, error } = await db.auth.admin.updateUserById(inv.pour, { password: mdp });
    if (error) { console.error("mot de passe", error.code, error.message); return refus(error.code === "weak_password" ? FAIBLE : "Le mot de passe n'a pas été changé. Réessaie.", 500); }
    return json({ ok: true, email: u.user.email });
  }
  const { data: u, error: e } = await db.auth.admin.createUser({ email, password: mdp, email_confirm: true });
  if (e) {
    if (e.code === "email_exists") return refus("Cette adresse a déjà un compte. Touche « J'ai déjà un compte ».", 409);
    if (e.code === "weak_password") return refus(FAIBLE);
    console.error("création", e.code, e.message);
    return refus("Le compte n'a pas été créé. Vérifie l'adresse et réessaie.", 500);
  }
  const { error: f } = await db.rpc("inscription_finir", { p_jeton: jeton, p_user: u.user.id, p_prenom: prenom, p_nom: nom });
  if (f) {
    console.error("fiche", f.message);
    await db.auth.admin.deleteUser(u.user.id);
    return refus("Le compte n'a pas été créé. Réessaie.", 500);
  }
  return json({ ok: true, email });
});
