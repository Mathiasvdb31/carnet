// Poids, fréquence cardiaque de repos, VFC et sommeil lus dans Garmin (lecture seule), rangés dans la base privée.
import type { SupabaseClient } from "npm:@supabase/supabase-js@2";

type Jour = { poids: number | null; fc_repos: number | null; vfc: number | null; sommeil_s: number | null; sommeil_note: number | null };
const n = (x: unknown, a: number, b: number) => { const v = Number(x); return x !== null && x !== undefined && v >= a && v <= b ? Math.round(v) : null; };
const plus = (d: string, k: number) => { const t = new Date(d + "T12:00:00Z"); t.setUTCDate(t.getUTCDate() + k); return t.toISOString().slice(0, 10); };

// Pour le journal : les noms de champs et les tailles des listes, jamais une valeur.
const forme = (x: unknown, p = 0): string => Array.isArray(x) ? `[${x.length}${x.length && p < 4 ? " × " + forme(x[0], p + 1) : ""}]`
  : x && typeof x === "object" ? p < 4 ? `{${Object.entries(x).slice(0, 40).map(([k, v]) => k + (v && typeof v === "object" ? ":" + forme(v, p + 1) : v === null ? ":vide" : "")).join(",")}}` : "{…}" : typeof x;

export async function lireSante(db: SupabaseClient, user_id: string, lire: (chemin: string) => Promise<unknown>) {
  const fin = new Date().toLocaleDateString("sv-SE", { timeZone: "Europe/Brussels" });
  // Première fois : 90 jours. Ensuite la dernière semaine, car Garmin complète parfois après coup.
  // Une lecture par heure suffit, et aucune si la personne a coupé ses données de santé.
  const [profil, derniere] = await Promise.all([db.from("sportifs").select("reglages").eq("user_id", user_id).maybeSingle(),
    db.from("sante").select("maj").eq("user_id", user_id).order("maj", { ascending: false }).limit(1).maybeSingle()]);
  if (profil.error || derniere.error) throw new Error((profil.error ?? derniere.error)!.message);
  if (profil.data?.reglages?.sante === false || derniere.data && Date.now() - +new Date(derniere.data.maj) < 55 * 60000) return;
  const debut = plus(fin, derniere.data ? -7 : -90), par = new Map<string, Jour>(), formes: string[] = [];
  const mettre = (d: unknown, v: Partial<Jour>) => {
    if (typeof d !== "string" || !/^\d{4}-\d\d-\d\d/.test(d)) return;
    const k = d.slice(0, 10), j = par.get(k) ?? { poids: null, fc_repos: null, vfc: null, sommeil_s: null, sommeil_note: null };
    for (const [c, x] of Object.entries(v)) if (x !== null) j[c as keyof Jour] = x;
    par.set(k, j);
  };
  // Une mesure absente chez Garmin ne doit pas empêcher les autres.
  const essai = async (nom: string, f: () => Promise<void>) => { try { await f(); } catch (e) { console.error("santé", nom, String(e)); } };
  // deno-lint-ignore no-explicit-any
  const obj = async (c: string): Promise<any> => { const x = await lire(c) ?? {}; formes.push(c.split("/")[1] + " " + forme(x)); return x; };
  await essai("poids", async () => {
    for (const x of (await obj(`/weight-service/weight/range/${debut}/${fin}?includeAll=false`)).dailyWeightSummaries ?? []) {
      const g = Number(x.latestWeight?.weight); // en grammes
      mettre(x.summaryDate, { poids: g >= 25000 && g <= 300000 ? Math.round(g / 10) / 100 : null });
    }
  });
  await essai("repos", async () => {
    for (const x of (await obj(`/usersummary-service/v2/dailysummaries?startDate=${debut}&endDate=${fin}`)).data ?? []) mettre(x.calendarDate, { fc_repos: n(x.heartRate?.restingValue, 20, 150) });
  });
  await essai("vfc", async () => {
    for (const x of (await obj(`/hrv-service/hrv/daily/${debut}/${fin}`)).hrvSummaries ?? []) mettre(x.calendarDate, { vfc: n(x.lastNightAvg, 1, 400) });
  });
  await essai("sommeil", async () => {
    for (let a = debut; a <= fin; a = plus(a, 28)) { // 31 jours au plus par demande
      const b = plus(a, 27) < fin ? plus(a, 27) : fin, l = await obj(`/sleep-service/sleep/dailySleepSummariesByDate?startDate=${a}&endDate=${b}`);
      for (const x of Array.isArray(l) ? l : []) mettre(x.calendarDate, { sommeil_s: n(x.sleepTimeSeconds, 600, 86400), sommeil_note: n(x.sleepScores?.overall?.value, 0, 100) });
    }
  });
  const lignes = [...par].filter(([, j]) => Object.values(j).some((x) => x !== null)).map(([d, j]) => ({ user_id, d, ...j, source: "garmin", maj: new Date().toISOString() }));
  if (lignes.length) { const { error } = await db.from("sante").upsert(lignes, { onConflict: "user_id,d" }); if (error) throw new Error(error.message); }
  console.log("santé", lignes.length, "jours", (["poids", "fc_repos", "vfc", "sommeil_s", "sommeil_note"] as const).map((c) => c + ":" + lignes.filter((l) => l[c] !== null).length).join(" "));
  if (!derniere.data || !lignes.some((l) => l.sommeil_s !== null)) for (const f of formes) console.log("forme", f.slice(0, 1500));
}
