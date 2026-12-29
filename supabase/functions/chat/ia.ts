// Appel d'une IA au format « chat/completions », commun à Groq, OpenRouter et aux IA
// installées sur un PC (Ollama…). Par défaut : la formule gratuite de Groq.
export type Outil = { name: string; description: string; parameters: unknown };
export type Appel = { id: string; nom: string; arguments: string };
export type Message =
  | { role: "system" | "user" | "assistant"; content: string; tool_calls?: unknown[] }
  | { role: "tool"; content: string; tool_call_id: string };

export class IaErreur extends Error {
  constructor(public status: number, message: string, public attente = 0, public commence = false) { super(message); }
}

const URL_IA = (Deno.env.get("IA_URL") ?? "https://api.groq.com/openai/v1").replace(/\/+$/, "");
// Groq retire et remplace souvent ses modèles : on choisit dans la liste du moment.
const PREFERES = [/qwen/i, /deepseek/i, /kimi/i, /gpt-oss-120b/i, /gpt-oss/i];
const EXCLUS = /guard|safeguard|whisper|tts|speech|embed|vision|-vl/i;
const SECOURS = ["qwen/qwen3.8-27b", "openai/gpt-oss-120b", "openai/gpt-oss-20b"];
let liste: { le: number; noms: string[] } | null = null;

async function modeles(cle: string): Promise<string[]> {
  const force = Deno.env.get("IA_MODELE")?.trim();
  if (force) return [force];
  if (liste && Date.now() - liste.le < 36e5) return liste.noms;
  const r = await fetch(URL_IA + "/models", { headers: { Authorization: `Bearer ${cle}` }, signal: AbortSignal.timeout(10000) }).catch(() => null);
  if (r?.status === 401) throw new IaErreur(401, "clé refusée");
  const o = r?.ok ? await r.json().catch(() => null) : null;
  const ids: string[] = (o?.data ?? []).filter((m: { active?: boolean }) => m.active !== false).map((m: { id: string }) => m.id).filter((x: string) => !EXCLUS.test(x));
  const noms = PREFERES.flatMap((re) => ids.filter((x) => re.test(x)).sort((a, b) => b.localeCompare(a, "en", { numeric: true })));
  if (!noms.length) return SECOURS;
  liste = { le: Date.now(), noms: [...new Set(noms)].slice(0, 5) };
  return liste.noms;
}

// Le raisonnement interne n'est ni affiché ni enregistré.
const reglages = (m: string, plan: boolean) => /qwen/i.test(m) ? { reasoning_effort: "low", reasoning_format: "hidden" } : /gpt-oss/i.test(m) ? { reasoning_effort: plan ? "medium" : "low", include_reasoning: false } : {};
const sansPensee = (s: string) => {
  const t = s.replace(/<think>[\s\S]*?(<\/think>\s*|$)/g, "");
  // Une balise peut arriver en morceaux : on attend la suite avant d'afficher.
  const i = t.lastIndexOf("<");
  return i >= 0 && "<think>".startsWith(t.slice(i)) ? t.slice(0, i) : t;
};

async function flux(cle: string, corps: Record<string, unknown>, dire: (t: string) => void) {
  const r = await fetch(URL_IA + "/chat/completions", {
    method: "POST", headers: { Authorization: `Bearer ${cle}`, "Content-Type": "application/json" },
    body: JSON.stringify({ ...corps, stream: true }), signal: AbortSignal.timeout(100_000),
  }).catch((e) => { throw new IaErreur(0, String(e)); });
  if (!r.ok || !r.body) {
    const t = await r.text().catch(() => "");
    throw new IaErreur(r.status, t.slice(0, 400), Number(r.headers.get("retry-after")) || 0);
  }
  let brut = "", dit = "", reste = "", fin = "";
  const appels: Appel[] = [];
  try {
    for await (const m of r.body.pipeThrough(new TextDecoderStream())) {
      const lignes = (reste + m).split("\n");
      reste = lignes.pop()!;
      for (const l of lignes) {
        if (!l.startsWith("data:") || l.includes("[DONE]")) continue;
        const o = JSON.parse(l.slice(5));
        if (o.error) throw new IaErreur(Number(o.error.status_code) || 500, String(o.error.message).slice(0, 400));
        const c = o.choices?.[0];
        if (!c) continue;
        fin = c.finish_reason ?? fin;
        if (c.delta?.content) {
          brut += c.delta.content;
          const vu = sansPensee(brut).trimStart();
          if (vu.length > dit.length) { dire(vu.slice(dit.length)); dit = vu; }
        }
        for (const a of c.delta?.tool_calls ?? []) {
          const x = appels[a.index ?? 0] ??= { id: "", nom: "", arguments: "" };
          x.id ||= a.id ?? ""; x.nom ||= a.function?.name ?? ""; x.arguments += a.function?.arguments ?? "";
        }
      }
    }
  } catch (e) {
    throw e instanceof IaErreur ? new IaErreur(e.status, e.message, 0, !!dit) : new IaErreur(0, String(e), 0, !!dit);
  }
  return { texte: dit, appels: appels.filter((a) => a?.nom), fin };
}

export async function demander(cle: string, messages: Message[], outils: Outil[], dire: (t: string) => void, plan = false, attendu = false): Promise<{ texte: string; appels: Appel[]; fin: string }> {
  const erreurs: IaErreur[] = [];
  let noms = await modeles(cle);
  // Un plan est long à écrire : d'abord un modèle dont la limite gratuite le permet.
  if (plan) noms = [...noms].sort((a, b) => +/gpt-oss-120b/.test(b) - +/gpt-oss-120b/.test(a));
  for (const model of noms) {
    const essais = [reglages(model, plan), {}];
    for (const extra of essais) {
      try {
        const x = await flux(cle, {
          model, messages, max_completion_tokens: plan ? 3500 : 2500, temperature: plan ? 0.2 : 0.4, ...extra,
          tools: outils.map((f) => ({ type: "function", function: f })), tool_choice: "auto",
        }, dire);
        if (!x.texte && !x.appels.length) throw new IaErreur(502, "réponse vide");
        console.log("ia", model, x.fin);
        return x;
      } catch (e) {
        if (!(e instanceof IaErreur)) throw e;
        console.error("ia", model, e.status, e.message.slice(0, 200));
        if (e.status === 401 || e.commence) throw e;
        // La limite gratuite se compte par minute : pour un plan, mieux vaut attendre un peu le bon modèle que d'en prendre un moins bon.
        if (plan && !attendu && /gpt-oss-120b/.test(model) && e.status === 429 && e.attente > 0 && e.attente <= 35) {
          console.log("ia attente", e.attente);
          attendu = true;
          await new Promise((f) => setTimeout(f, (e.attente + 1) * 1000));
          essais.splice(essais.indexOf(extra) + 1, 0, extra);
          continue;
        }
        erreurs.push(e);
        // Un réglage refusé : même modèle sans réglage. Sinon (limite, panne, modèle retiré) : modèle suivant.
        if (e.status !== 400) break;
      }
    }
  }
  const limites = erreurs.filter((e) => e.status === 429).sort((a, b) => (a.attente || 1e9) - (b.attente || 1e9));
  if (limites.length) {
    const x = limites[0];
    // Une courte attente vaut mieux qu'une erreur.
    if (attendu || !(x.attente > 0 && x.attente <= 45)) throw x;
    console.log("ia attente", x.attente);
    await new Promise((f) => setTimeout(f, (x.attente + 1) * 1000));
    return demander(cle, messages, outils, dire, plan, true);
  }
  throw erreurs.at(-1) ?? new IaErreur(0, "aucun modèle disponible");
}
