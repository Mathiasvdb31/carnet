// Sortie ajoutée avec un fichier .fit (compteur, montre, export Garmin), pour les personnes
// dont le compte Garmin n'est pas relié. Même analyse que la synchro.
import type { SupabaseClient } from "npm:@supabase/supabase-js@2";
import { unzipSync } from "npm:fflate@0.8.2";
import { analyser, lireFit } from "./fit.ts";
import { monteesDe, rangerCotes } from "./montees.ts";

const EPOQUE = 631065600; // les dates FIT partent du 31 décembre 1989
const SPORTS: Record<number, string> = { 1: "Course", 2: "Vélo", 5: "Natation", 11: "Marche", 12: "Ski", 13: "Ski", 17: "Randonnée", 21: "Vélo" };

export async function importer(db: SupabaseClient, user_id: string, octets: Uint8Array, nom?: string): Promise<{ id: string } | { erreur: string }> {
  let f: Uint8Array | undefined = octets;
  try {
    // Garmin exporte le fichier dans un .zip.
    if (octets[0] === 0x50 && octets[1] === 0x4b) f = Object.entries(unzipSync(octets, { filter: (x) => /\.fit$/i.test(x.name) && x.originalSize < 40e6 })).at(0)?.[1];
    if (!f) return { erreur: "Il n'y a pas de fichier .fit dans ce .zip." };
    const { sessions, activite, records } = lireFit(f), s = sessions[0];
    const debut = s?.[2] ?? records[0]?.[253], secondes = Math.round((s?.[8] ?? s?.[7] ?? 0) / 1000);
    if (!s || !debut || secondes < 60) return { erreur: "Ce fichier ne contient pas de sortie." };
    const utc = new Date((debut + EPOQUE) * 1000);
    const local = activite?.[5] && activite[253] ? new Date(utc.getTime() + (activite[5] - activite[253]) * 1000).toISOString().slice(0, 19).replace("T", " ") : utc.toLocaleString("sv-SE", { timeZone: "Europe/Brussels" });
    const sport = s[5] === 10 && s[6] === 20 ? "Musculation" : SPORTS[s[5]] ?? "Autre";
    const { data: fiche } = await db.from("sportifs").select("ftp").eq("user_id", user_id).maybeSingle();
    if (!fiche) return { erreur: "Ton compte n'est pas encore activé." };
    const { cotes, coeur, ...detail } = analyser(f, sport === "Vélo" ? fiche.ftp : null, sport);
    const { data, error } = await db.from("sorties").upsert({
      user_id, source: "fichier", local_id: "fit-" + debut, d: local.slice(0, 10), debut: local, sport, type_garmin: null, ...(nom ? { nom } : {}),
      km: Math.round((s[9] ?? 0) / 1000) / 100, duree_s: secondes, deplus: s[22] ?? null, w_moy: s[20] ?? null, w_norm: s[34] ?? null, w_max: s[21] ?? null,
      cadence: s[18] ?? null, detail, coeur, detail_etat: "ok",
    }, { onConflict: "user_id,local_id" }).select("id").single();
    if (error) { console.error("fichier", error.message); return { erreur: "La sortie n'a pas été enregistrée. Réessaie." }; }
    // Les côtes sont en plus : si elles échouent, la sortie reste enregistrée.
    await monteesDe(db, user_id).then((m) => rangerCotes(db, { id: data.id, user_id, d: local.slice(0, 10), sport }, cotes, m)).catch((e) => console.error("côtes", String(e)));
    return { id: data.id };
  } catch (e) {
    console.error("fichier", String(e));
    return { erreur: "Ce fichier n'est pas lisible. Il faut un fichier .fit (ou le .zip de Garmin)." };
  }
}
