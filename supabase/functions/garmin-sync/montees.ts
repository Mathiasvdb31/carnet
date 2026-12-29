// Range les côtes d'une sortie : chacune est rattachée à une côte déjà connue de la personne, ou en devient une nouvelle.
import type { SupabaseClient } from "npm:@supabase/supabase-js@2";
import { type Cote, ecart } from "./cotes.ts";

type Montee = { id: number; km: number; dplus: number; alt: number; e: number[] | null; f: number[] };

export async function monteesDe(db: SupabaseClient, user_id: string): Promise<Montee[]> {
  const l: Montee[] = [];
  for (let i = 0;; i += 1000) {
    const { data, error } = await db.from("montees").select("id,km,dplus,alt,e,f").eq("user_id", user_id).order("id").range(i, i + 999);
    if (error) throw new Error(error.message);
    l.push(...data);
    if (data.length < 1000) return l;
  }
}

export async function rangerCotes(db: SupabaseClient, s: { id: string; user_id: string; d: string; sport: string }, cotes: Cote[], connues: Montee[]) {
  const { error } = await db.from("cotes").delete().eq("sortie_id", s.id);
  if (error) throw new Error(error.message);
  if (!cotes.length) return;
  const lignes = [];
  for (const c of cotes) {
    let m = connues.map((x) => [ecart(c, x), x] as const).filter(([e]) => e !== null).sort((a, b) => a[0]! - b[0]!)[0]?.[1];
    if (!m) {
      const { data, error } = await db.from("montees").insert({ user_id: s.user_id, km: c.km, dplus: c.dplus, alt: c.alt, e: c.e, f: c.f }).select("id,km,dplus,alt,e,f").single();
      if (error) throw new Error(error.message);
      connues.push(m = data as Montee);
    }
    const { alt: _a, e: _e, f: _f, ...reste } = c;
    lignes.push({ ...reste, user_id: s.user_id, sortie_id: s.id, montee_id: m.id, d: s.d, sport: s.sport });
  }
  const r = await db.from("cotes").insert(lignes);
  if (r.error) throw new Error(r.error.message);
}
