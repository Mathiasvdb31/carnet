// Séances prévues dans le calendrier du téléphone : /calendrier/<jeton>.ics, en lecture seule.
// Le jeton est propre à chaque personne ; elle peut le changer ou le couper dans ses réglages.
import { createClient } from "npm:@supabase/supabase-js@2";
import { ecrireIcs } from "./ics.ts";

const db = createClient(Deno.env.get("SUPABASE_URL")!, Deno.env.get("SUPABASE_SERVICE_ROLE_KEY")!, { auth: { persistSession: false, autoRefreshToken: false } });
const non = (t: string, status: number) => new Response(t, { status, headers: { "Content-Type": "text/plain; charset=utf-8" } });

Deno.serve(async (req) => {
  if (!["GET", "HEAD"].includes(req.method)) return non("Méthode refusée", 405);
  const jeton = new URL(req.url).pathname.match(/\/([0-9a-f]{48})(?:\.ics)?$/)?.[1];
  if (!jeton) return non("Calendrier introuvable", 404);
  const { data, error } = await db.rpc("calendrier_lire", { p_jeton: jeton });
  if (error) { console.error("calendrier", error.message); return non("Réessaie plus tard", 500); }
  if (!data) return non("Calendrier introuvable", 404);
  return new Response(req.method === "HEAD" ? null : ecrireIcs(data.prenom ?? "", data.seances), {
    headers: { "Content-Type": "text/calendar; charset=utf-8", "Content-Disposition": 'inline; filename="carnet.ics"', "Cache-Control": "private, max-age=300" },
  });
});
