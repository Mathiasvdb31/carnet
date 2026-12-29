// Dictée de Carnet : la voix est écrite par Whisper (chez Groq). L'enregistrement n'est gardé nulle part dans Carnet.
import { createClient } from "npm:@supabase/supabase-js@2";

const cors = {
  "Access-Control-Allow-Origin": "https://mathiasvdb31.github.io",
  "Access-Control-Allow-Headers": "authorization, apikey, content-type, x-client-info",
  "Access-Control-Allow-Methods": "POST, OPTIONS",
  "Vary": "Origin",
};
const json = (o: unknown, status = 200) => Response.json(o, { status, headers: cors });
const MODELES = ["whisper-large-v3", "whisper-large-v3-turbo"];
const TYPES: Record<string, string> = { "audio/mp4": "mp4", "audio/x-m4a": "m4a", "audio/webm": "webm", "audio/ogg": "ogg", "audio/wav": "wav", "audio/mpeg": "mp3" };
const MAX = 6_000_000;
// Aide à reconnaître les mots du métier et à écrire les chiffres.
const VOCABULAIRE = "Séance HT tempo d'1 h. Une séance HT pour jeudi. Séance de vélo : 15 min d'échauffement en Z2, puis 5 x 3 min en Z5 avec 2 min de récup. Mercredi, footing de 45 min. Samedi, sortie longue de 2 h 30 avec 2 x 20 min au seuil, à 250 watts. VO2max, tempo, home trainer, fractionné, FTP.";
// Ce que Whisper invente quand il n'entend rien.
const INVENTE = /sous-titr|amara\.org|soustitreur|merci d'avoir regardé|abonnez-vous|❤/i;

type Segment = { text: string; no_speech_prob?: number; avg_logprob?: number };

Deno.serve(async (req) => {
  if (req.method === "OPTIONS") return new Response(null, { headers: cors });
  if (req.method !== "POST") return json({ erreur: "Méthode refusée" }, 405);
  const jwt = req.headers.get("authorization")?.replace(/^Bearer /i, "") ?? "";
  const sb = createClient(Deno.env.get("SUPABASE_URL")!, Deno.env.get("SUPABASE_ANON_KEY")!, {
    auth: { persistSession: false, autoRefreshToken: false }, global: { headers: { Authorization: `Bearer ${jwt}` } },
  });
  const { data: { user } } = await sb.auth.getUser(jwt);
  if (!user) return json({ erreur: "Connecte-toi pour dicter." }, 401);

  const type = (req.headers.get("content-type") ?? "").split(";")[0].trim().toLowerCase(), ext = TYPES[type];
  if (!ext) return json({ erreur: "Ce format d'enregistrement n'est pas pris en charge." }, 415);
  if (Number(req.headers.get("content-length")) > MAX) return json({ erreur: "Dictée trop longue." }, 413);
  const son = await req.arrayBuffer();
  if (son.byteLength > MAX) return json({ erreur: "Dictée trop longue." }, 413);
  if (son.byteLength < 500) return json({ erreur: "Je n'ai rien entendu. Réessaie.", vide: true }, 422);

  const cle = Deno.env.get("GROQ_API_KEY")?.trim() || Object.values(Deno.env.toObject()).map((v) => v.trim()).find((v) => /^gsk_\w{20,}$/.test(v));
  if (!cle) return json({ erreur: "La dictée n'est pas encore activée : il manque la clé." }, 503);
  const { data: permis, error } = await sb.rpc("dictee_compter");
  if (error) return json({ erreur: "La dictée a rencontré un problème. Réessaie." }, 500);
  if (!permis) return json({ erreur: "Limite de dictées atteinte pour aujourd'hui. Elle repart à zéro demain." }, 429);

  let statut = 0;
  for (const model of MODELES) {
    const f = new FormData();
    f.append("file", new Blob([son], { type }), "dictee." + ext);
    f.append("model", model);
    f.append("language", "fr");
    f.append("prompt", VOCABULAIRE);
    f.append("temperature", "0");
    f.append("response_format", "verbose_json");
    const r = await fetch("https://api.groq.com/openai/v1/audio/transcriptions", { method: "POST", headers: { Authorization: `Bearer ${cle}` }, body: f, signal: AbortSignal.timeout(60_000) }).catch(() => null);
    if (!r?.ok) {
      statut = r?.status ?? 0;
      // Jamais le texte dicté dans les journaux, seulement l'erreur.
      console.error("dictée", model, statut, r ? (await r.text().catch(() => "")).slice(0, 200) : "pas de réponse");
      if (statut === 401) break;
      continue;
    }
    const o = await r.json() as { text?: string; duration?: number; segments?: Segment[] };
    const morceaux = o.segments?.length ? o.segments.filter((s) => !((s.no_speech_prob ?? 0) > 0.6 && (s.avg_logprob ?? 0) < -0.7) && !INVENTE.test(s.text)).map((s) => s.text) : [o.text ?? ""];
    const texte = morceaux.join("").replace(/\s+/g, " ").trim()
      // « HT » (home trainer) s'entend « acheter ».
      .replace(/\b((?:séances?|entraînements?|sorties?|tests?|FTP|tempo|seuil|fractionné|endurance|VO2max|zone \d|Z\d)(?: en| sur)?) (?:à )?(?:achet(?:er|ée?s?|ez|ait)|achètes?|hache[ -]?t(?:é|er|ée)?|H\.? ?T\.?)(?![\wà-ÿ])/gi, "$1 HT");
    console.log("dictée", model, Math.round(o.duration ?? 0) + " s", texte.length + " caractères");
    if (!texte || INVENTE.test(texte) || VOCABULAIRE.includes(texte)) return json({ erreur: "Je n'ai rien entendu. Réessaie, plus près du micro.", vide: true }, 422);
    return json({ texte: texte.slice(0, 4000) });
  }
  return json({ erreur: statut === 429 ? "Limite de la formule gratuite atteinte. Réessaie dans une minute." : "La dictée ne répond pas pour le moment. Réessaie." }, statut === 429 ? 429 : 502);
});
