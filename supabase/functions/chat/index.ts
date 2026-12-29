// Chat de Carnet : pour soi ou, si on est coach, pour préparer les séances d'un de ses athlètes.
// Une personne suivie par un coach ne peut pas changer son plan : l'IA résume ses retours pour le coach.
// La base est lue et écrite avec la session de la personne connectée : ses droits s'appliquent.
import { createClient } from "npm:@supabase/supabase-js@2";
import { COACH, outils, PERSONNE, RESSENTIS, type Role, SUIVI } from "./consignes.ts";
import { demander, IaErreur, type Message } from "./ia.ts";
import { aRevoir, donnees, estTest, type Lu, type Seance, sortieDetail, verifierSeances } from "./contexte.ts";

declare const EdgeRuntime: { waitUntil(p: Promise<unknown>): void } | undefined;

// La formule gratuite limite la taille des demandes (environ 8 000 jetons par minute).
const TAILLE = 9000;
const cors = {
  "Access-Control-Allow-Origin": "https://mathiasvdb31.github.io",
  "Access-Control-Allow-Headers": "authorization, apikey, content-type, x-client-info",
  "Access-Control-Allow-Methods": "POST, OPTIONS",
  "Vary": "Origin",
};
const json = (o: unknown, status = 200) => Response.json(o, { status, headers: cors });

function messageErreur(e: unknown): string {
  if (!(e instanceof IaErreur)) return "Le chat a rencontré un problème. Réessaie.";
  if (e.status === 401) return "La clé du chat est refusée : elle est à vérifier ou à recréer.";
  if (e.status === 429) {
    const m = Math.ceil(e.attente / 60);
    return "Limite de la formule gratuite atteinte. " + (m > 1 ? `Réessaie dans environ ${m < 60 ? m + " min" : Math.ceil(m / 60) + " h"}.` : "Réessaie dans une minute.");
  }
  if (e.status === 413) return "Cette demande est trop longue pour la formule gratuite. Pose-la plus court ou dans une nouvelle conversation.";
  return "Le chat ne répond pas pour le moment. Réessaie dans un moment.";
}

// Une clé Groq commence par « gsk_ » : on la reconnaît même si le secret porte un autre nom.
function cleGroq(): string | undefined {
  const env = Deno.env.toObject();
  const cle = env.GROQ_API_KEY?.trim() || Object.values(env).map((v) => v.trim()).find((v) => /^gsk_\w{20,}$/.test(v));
  // Pour le diagnostic : les noms seulement, jamais les valeurs.
  if (!cle) console.error("clé absente, secrets présents :", Object.keys(env).filter((n) => !/^(SUPABASE|SB_|DENO)/.test(n)).map((n) => /gsk_/i.test(n) ? "(clé mise à la place du nom)" : n).join(", "));
  return cle;
}

// Un plan écrit dans la réponse au lieu d'être proposé : plusieurs lignes avec un jour et une durée ou une zone.
const ecritUnPlan = (demande: string, t: string) => !/le point|bilan|analyse|comment/i.test(demande) &&
  t.split("\n").filter((l) => /\b(lun|mar|mer|jeu|ven|sam|dim)/i.test(l) && /\d\s*(min|h\b)|Z[1-7]/i.test(l)).length > 1;

// Sans coach : la personne veut une séance dans son plan, il faut donc une proposition et pas un simple « c'est noté ».
const veutUnPlan = (t: string) => /\b(mets|mettre|ajoute|prévois|planifie|programme|déplace|remplace|cale)\b/i.test(t) && /\b(plan|séance|semaine|calendrier|min|minutes|h|heures?|km|lundi|mardi|mercredi|jeudi|vendredi|samedi|dimanche|demain)\b/i.test(t);

const UUID = /^[0-9a-f]{8}(-[0-9a-f]{4}){3}-[0-9a-f]{12}$/i;

Deno.serve(async (req) => {
  if (req.method === "OPTIONS") return new Response(null, { headers: cors });
  if (req.method !== "POST") return json({ erreur: "Méthode refusée" }, 405);

  const jwt = req.headers.get("authorization")?.replace(/^Bearer /i, "") ?? "";
  const sb = createClient(Deno.env.get("SUPABASE_URL")!, Deno.env.get("SUPABASE_ANON_KEY")!, {
    auth: { persistSession: false, autoRefreshToken: false }, global: { headers: { Authorization: `Bearer ${jwt}` } },
  });
  const { data: { user } } = await sb.auth.getUser(jwt);
  if (!user) return json({ erreur: "Connecte-toi pour utiliser le chat." }, 401);

  const c = await req.json().catch(() => null);
  const texte = typeof c?.texte === "string" ? c.texte.trim() : "";
  if (!texte || texte.length > 4000) return json({ erreur: "Message vide ou trop long." }, 400);
  if ([c.conversation, c.sortie, c.athlete].some((x) => x != null && !(typeof x === "string" && UUID.test(x)))) return json({ erreur: "Demande invalide." }, 400);
  let conversation: string | null = c.conversation ?? null;
  const sortie: string | null = c.sortie ?? null;
  let athlete: string | null = c.athlete ?? null;

  const cle = cleGroq();
  if (!cle) return json({ erreur: "Le chat n'est pas encore activé : il manque la clé." }, 503);

  let messages: Message[], role: Role, lu: Lu | null;
  const nouvelle = !conversation;
  try {
    if (conversation) {
      const { data, error } = await sb.from("conversations").select("athlete_id").eq("id", conversation).maybeSingle();
      if (error) throw error;
      if (!data) return json({ erreur: "Conversation introuvable." }, 404);
      athlete = data.athlete_id;
    }
    lu = await donnees(sb, conversation, athlete);
    if (!lu) return json({ erreur: athlete ? "Cette personne ne partage pas son carnet avec toi." : "Ton compte n'est pas encore activé." }, 403);

    const systeme = lu.texte;
    role = athlete ? "coach" : lu.suivi ? "suivi" : "seul";

    let histoire: { role: "user" | "assistant"; texte: string; sortie_id: string | null }[] = [];
    if (conversation) {
      const { data, error } = await sb.from("messages").select("role,texte,sortie_id").eq("conversation_id", conversation).order("id", { ascending: false }).limit(12);
      if (error) throw error;
      histoire = data;
    }
    // La sortie dont on parle reste jointe pour les questions suivantes.
    const jointe = sortie ?? histoire.find((m) => m.sortie_id)?.sortie_id;
    const detail = jointe ? await sortieDetail(sb, jointe) : null;
    // Historique du plus récent au plus ancien, tant qu'il reste de la place (au moins le dernier échange).
    const passe: Message[] = [];
    let place = (athlete ? 7500 : TAILLE) - systeme.length - texte.length - (detail?.length ?? 0);
    for (const m of histoire) {
      const t = m.texte.length > 900 ? m.texte.slice(0, 900) + " […]" : m.texte;
      if ((place -= t.length) < 0 && passe.length >= 2) break;
      passe.unshift({ role: m.role, content: t });
    }
    while (passe.length && passe[0].role !== "user") passe.shift();
    messages = [
      { role: "system", content: `${role === "coach" ? COACH : role === "suivi" ? SUIVI : PERSONNE}\n\n<donnees>\n${systeme}\n</donnees>` }, ...passe,
      { role: "user", content: detail ? `<sortie_jointe>\n${detail}\n</sortie_jointe>\n\n${texte}` : texte },
    ];

    const { data: permis, error } = await sb.rpc("chat_compter");
    if (error) throw error;
    if (!permis) return json({ erreur: "Limite de 40 messages atteinte pour aujourd'hui. Elle repart à zéro demain." }, 429);
    if (!conversation) {
      const { data, error } = await sb.from("conversations").insert({ titre: texte.replace(/\s+/g, " ").slice(0, 60), athlete_id: athlete }).select("id").single();
      if (error) throw error;
      conversation = data.id;
    }
  } catch (e) {
    console.error("préparation", (e as Error).message);
    return json({ erreur: "Le chat a rencontré un problème. Réessaie." }, 500);
  }

  const { readable, writable } = new TransformStream<Uint8Array, Uint8Array>();
  const sortant = writable.getWriter(), enc = new TextEncoder();
  // Si le téléphone se verrouille, l'écriture échoue mais la réponse continue et sera enregistrée.
  const dire = (o: unknown) => { sortant.write(enc.encode(JSON.stringify(o) + "\n")).catch(() => {}); };

  const travail = (async () => {
    dire({ c: conversation });
    try {
      let reponse = "", proposition: Seance[] | null = null, retenu = false, revu = false;
      const attendu = role === "seul" && veutUnPlan(texte), controle = !!athlete || attendu;
      let secours: { l: Seance[]; dit: string; doutes: string[] } | null = null;
      let retour: { id: number; d: string; ressenti: string; texte: string } | null = null;
      const ajouter = (t: string) => { reponse += t; dire({ t }); };
      const retenir = async (x: unknown) => {
        const faits = (Array.isArray(x) ? x : []).filter((f) => typeof f === "string" && f.trim());
        if (!faits.length) return;
        const { error } = await (athlete ? sb.rpc("retenir_athlete", { p: athlete, p_faits: faits }) : sb.rpc("retenir", { p_faits: faits }));
        if (error) console.error("mémoire", error.message); else retenu = true;
      };
      for (let tour = 0; tour < 3 && !proposition; tour++) {
        // Quand un plan est attendu, le texte n'est montré qu'une fois contrôlé.
        let m;
        try {
          m = await demander(cle, messages, outils(role), controle ? () => {} : ajouter, !!athlete);
        } catch (e) {
          if (!secours) throw e;
          // La correction n'a pas pu se faire (limite gratuite) : le coach reçoit la première version, avec ce qui est à vérifier.
          proposition = secours.l;
          ajouter(`${secours.dit}\n\n**À vérifier avant d'accepter :**\n${secours.doutes.map((x) => "- " + x).join("\n")}`);
          break;
        }
        // Certains modèles écrivent l'appel de l'outil dans leur réponse : le plan est repris au lieu d'être montré tel quel.
        if (controle && !m.appels.length && /"seances"\s*:/.test(m.texte)) {
          const i = m.texte.indexOf("{"), brut = m.texte.slice(i, m.texte.lastIndexOf("}") + 1);
          try {
            JSON.parse(brut);
            m = { ...m, texte: m.texte.slice(0, i).replace(/[\s`-]+(json\s*)?$/, ""), appels: [{ id: "ecrit", nom: "proposer_plan", arguments: brut }] };
          } catch { /* illisible : la réponse est renvoyée à l'IA plus bas */ }
        }
        if (attendu && tour === 0 && !m.appels.some((x) => x.nom === "proposer_plan")) {
          console.error("refusé", tour, "aucune proposition");
          messages.push({ role: "user", content: "Propose-le maintenant avec l'outil proposer_plan, pour que je puisse l'accepter. Seulement si le jour ou l'activité manque, pose une question courte, sans dire que c'est noté." });
          continue;
        }
        if (controle && !m.appels.length) {
          if (athlete && tour < 2 && (ecritUnPlan(texte, m.texte) || /"seances"\s*:/.test(m.texte))) {
            console.error("refusé", tour, "plan écrit dans la réponse");
            messages.push({ role: "assistant", content: m.texte }, { role: "user", content: "Propose ces séances avec l'outil proposer_plan, pour que je puisse les accepter. Vérifie chaque date dans le calendrier." });
            continue;
          }
          ajouter(m.texte);
        }
        if (!m.appels.length) { if (m.fin === "length") ajouter(" […]"); break; }
        const memo = m.appels.find((x) => x.nom === "retenir"), dit = m.appels.find((x) => x.nom === "dire_au_coach");
        const a = m.appels.find((x) => x !== memo && x !== dit) ?? dit ?? memo!;
        try {
          if (memo) {
            const x = JSON.parse(memo.arguments);
            await retenir(x.faits);
            if (a === memo) {
              if (athlete && ecritUnPlan(texte, String(x.reponse))) throw new Error("les séances doivent être proposées avec proposer_plan, pas écrites dans la réponse");
              if (!reponse.trim() && typeof x.reponse === "string") ajouter(x.reponse.slice(0, 6000));
              if (reponse.trim()) break;
              throw new Error("il manque « reponse »");
            }
          }
          if (dit && role === "suivi") {
            const x = JSON.parse(dit.arguments);
            if (typeof x.resume !== "string" || !x.resume.trim()) throw new Error("il manque « resume »");
            if (!RESSENTIS.includes(x.ressenti)) throw new Error("ressenti inconnu");
            const { data, error } = await sb.rpc("dire_au_coach", { p_d: x.d, p_ressenti: x.ressenti, p_texte: x.resume, p_conversation: conversation });
            if (error) throw new Error(/date/i.test(error.message) ? "date invalide, attendu AAAA-MM-JJ" : "le résumé n'est pas parti");
            retour = { id: data, d: x.d, ressenti: x.ressenti, texte: x.resume.trim().slice(0, 600) };
            if (!reponse.trim() && typeof x.reponse === "string") ajouter(x.reponse.slice(0, 6000));
            if (!reponse.trim()) ajouter("C'est noté, ton coach le verra.");
            break;
          }
          if (a.nom !== "proposer_plan" || role === "suivi") throw new Error("outil inconnu");
          const x = JSON.parse(a.arguments);
          const l = verifierSeances(x, tour === 2), doutes = role === "coach" ? aRevoir(l, lu!, /aujourd|ce (soir|midi|matin)|tantôt|maintenant/i.test(texte)) : [];
          // Sans FTP, les zones ne veulent rien dire : le test passe d'abord, sauf si le coach n'en veut pas.
          if (role === "coach" && tour < 2 && !lu!.ftp && !lu!.testPrevu && !l.some(estTest) && l.some((s) => s.sport === "Vélo" && s.blocs?.some((b) => b.z >= 3)) && !/(sans|pas (de|besoin d.)) ?(faire )?(de |du |le |un )?test|quand même/i.test(texte)) throw new Error("FTP inconnue. Propose une seule séance de vélo, titrée « Test FTP HT », et note dans « faits » ce que le coach veut faire après le test");
          // Signalé une seule fois : le coach a le droit d'en décider autrement.
          if (doutes.length && !revu && tour < 2) {
            revu = true;
            secours = { l, dit: typeof x.explication === "string" ? x.explication.trim().slice(0, 1500) : "", doutes };
            throw new Error(`à revoir : ${doutes.join(" ; ")}. Raccourcis, adoucis ou déplace ces séances, sauf celles que le coach a lui-même demandées ainsi : garde-les et préviens-le dans l'explication`);
          }
          proposition = l;
          if (athlete) await retenir(x.faits);
          // L'explication arrive avec la proposition : pas besoin d'une deuxième demande.
          if (!reponse.trim() && typeof x.explication === "string") ajouter(x.explication.slice(0, 2000));
        } catch (e) {
          console.error("refusé", tour, a.nom, (e as Error).message);
          messages.push(
            { role: "assistant", content: m.texte, tool_calls: [{ id: a.id, type: "function", function: { name: a.nom, arguments: a.arguments } }] },
            { role: "tool", tool_call_id: a.id, content: `Refusé : ${(e as Error).message}. Corrige et rappelle l'outil, sans parler de cette erreur.` },
          );
          if (reponse) ajouter("\n\n");
        }
      }
      reponse = reponse.trim() || (proposition ? "Voici ma proposition." : "");
      if (!reponse) throw new Error("réponse vide");
      const { data, error } = await sb.from("messages").insert([
        { conversation_id: conversation, role: "user", texte, sortie_id: sortie, proposition: null },
        { conversation_id: conversation, role: "assistant", texte: reponse.slice(0, 40000), sortie_id: null, proposition },
      ]).select("id,role");
      if (error) throw new Error("enregistrement : " + error.message);
      await sb.from("conversations").update({ maj_le: new Date().toISOString() }).eq("id", conversation);
      dire({ fin: data.find((x) => x.role === "assistant")!.id, texte: reponse, proposition, retenu, retour });
    } catch (e) {
      console.error("chat", e instanceof IaErreur ? `${e.status} ${e.message}` : String(e));
      if (nouvelle) await sb.from("conversations").delete().eq("id", conversation!);
      dire({ e: messageErreur(e) });
    }
    await sortant.close().catch(() => {});
  })();
  if (typeof EdgeRuntime !== "undefined") EdgeRuntime.waitUntil(travail);

  return new Response(readable, { headers: { ...cors, "Content-Type": "application/x-ndjson; charset=utf-8", "Cache-Control": "no-store", "X-Content-Type-Options": "nosniff" } });
});
