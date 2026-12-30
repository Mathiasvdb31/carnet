// Notifications de Carnet. Le planificateur l'appelle toutes les 5 minutes ; la base décide quoi envoyer et à qui.
// Une personne connectée peut aussi demander la clé publique ou un essai sur ses propres appareils.
import { createClient } from "npm:@supabase/supabase-js@2";
import { type Appareil, type Cles, creerCles, envoyer } from "./push.ts";

const cors = {
  "Access-Control-Allow-Origin": "https://mathiasvdb31.github.io",
  "Access-Control-Allow-Headers": "authorization, apikey, content-type, x-client-info",
  "Access-Control-Allow-Methods": "POST, OPTIONS",
  "Vary": "Origin",
};
const json = (o: unknown, status = 200) => Response.json(o, { status, headers: cors });
const db = createClient(Deno.env.get("SUPABASE_URL")!, Deno.env.get("SUPABASE_SERVICE_ROLE_KEY")!, { auth: { persistSession: false, autoRefreshToken: false } });
const CONTACT = "https://mathiasvdb31.github.io/carnet/";

let gardees: Cles | null = null;
async function cles(): Promise<Cles> {
  if (gardees) return gardees;
  let { data, error } = await db.rpc("push_cles", { p: null });
  // Première fois : la clé est créée ici et rangée dans le coffre de la base, elle n'en sort jamais.
  if (!error && !data) ({ data, error } = await db.rpc("push_cles", { p: JSON.stringify(await creerCles()) }));
  if (error || !data) throw new Error("clés : " + error?.message);
  return gardees = JSON.parse(data as string);
}
async function pousser(l: (Appareil & { titre: string; texte: string; lien: string })[]) {
  const c = await cles();
  return await Promise.all(l.map(async (x) => {
    // Un appareil qui pose problème n'empêche pas les autres de recevoir.
    const s = await envoyer(x, { titre: x.titre, texte: x.texte, lien: x.lien }, c, CONTACT).catch((e) => (console.error("envoi", (e as Error).message), 0));
    // Appareil désinscrit ou appli supprimée.
    if (s === 404 || s === 410) await db.rpc("appareil_perdu", { p_endpoint: x.endpoint });
    return s;
  }));
}

Deno.serve(async (req) => {
  if (req.method === "OPTIONS") return new Response(null, { headers: cors });
  if (req.method !== "POST") return json({ erreur: "Méthode refusée" }, 405);
  try {
    const secret = req.headers.get("x-synchro-secret");
    if (secret) {
      const { data } = await db.rpc("verifier_secret_synchro", { s: secret });
      if (data !== true) return json({ erreur: "Refusé" }, 401);
      // Deux listes séparées : si l'une échoue, l'autre part quand même.
      const [a, b] = await Promise.all([db.rpc("notifs_a_envoyer"), db.rpc("notifs_mots")]), r = await pousser([...(a.data ?? []), ...(b.data ?? [])]), error = a.error ?? b.error;
      if (error) throw new Error(error.message);
      return json({ envoyees: r.filter((s) => s >= 200 && s < 300).length, sur: r.length });
    }
    const { data: { user } } = await db.auth.getUser(req.headers.get("authorization")?.replace(/^Bearer /i, "") ?? "");
    if (!user) return json({ erreur: "Refusé" }, 401);
    const c = await req.json().catch(() => null);
    // Un bravo ou un message vient d'être écrit : il part tout de suite. Sinon, le passage suivant s'en charge.
    if (c?.action === "mots") {
      const { data: l, error } = await db.rpc("notifs_mots", { p_auteur: user.id });
      if (error) throw new Error(error.message);
      await pousser(l);
      return json({ ok: true });
    }
    if (c?.action === "essai") {
      const { data: l, error } = await db.rpc("appareils_de", { p_user: user.id });
      if (error) throw new Error(error.message);
      if (!l.length) return json({ erreur: "Aucun appareil inscrit. Active d'abord les notifications ici." }, 400);
      const r = await pousser(l.map((a: Appareil) => ({ ...a, titre: "Carnet", texte: "Les notifications marchent.", lien: "#cal" })));
      return r.some((s) => s >= 200 && s < 300) ? json({ ok: true }) : json({ erreur: "L'envoi a échoué. Coupe puis réactive les notifications." }, 502);
    }
    return json({ cle: (await cles()).pub });
  } catch (e) {
    console.error("notifier", (e as Error).message);
    return json({ erreur: "Les notifications ne répondent pas. Réessaie." }, 500);
  }
});
