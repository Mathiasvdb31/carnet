// Notifications web (RFC 8291, 8188 et 8292) : le texte est chiffré pour l'appareil,
// Apple ou Google le transportent sans pouvoir le lire.
const enc = new TextEncoder();
export const b64 = (u: Uint8Array) => btoa(String.fromCharCode(...u)).replace(/\+/g, "-").replace(/\//g, "_").replace(/=+$/, "");
export const de64 = (s: string) => Uint8Array.from(atob(s.replace(/-/g, "+").replace(/_/g, "/")), (c) => c.charCodeAt(0));
const joindre = (...l: Uint8Array[]) => { const r = new Uint8Array(l.reduce((a, x) => a + x.length, 0)); let i = 0; for (const x of l) { r.set(x, i); i += x.length; } return r; };
const COURBE = { name: "ECDH", namedCurve: "P-256" }, SIGNE = { name: "ECDSA", namedCurve: "P-256" };

async function hkdf(sel: Uint8Array, cle: Uint8Array, info: Uint8Array, n: number) {
  const k = await crypto.subtle.importKey("raw", cle, "HKDF", false, ["deriveBits"]);
  return new Uint8Array(await crypto.subtle.deriveBits({ name: "HKDF", hash: "SHA-256", salt: sel, info }, k, n * 8));
}

export async function chiffrer(texte: string, p256dh: string, auth: string): Promise<Uint8Array> {
  const lui = de64(p256dh), paire = await crypto.subtle.generateKey(COURBE, true, ["deriveBits"]) as CryptoKeyPair;
  const moi = new Uint8Array(await crypto.subtle.exportKey("raw", paire.publicKey));
  const commun = new Uint8Array(await crypto.subtle.deriveBits({ name: "ECDH", public: await crypto.subtle.importKey("raw", lui, COURBE, false, []) }, paire.privateKey, 256));
  const ikm = await hkdf(de64(auth), commun, joindre(enc.encode("WebPush: info\0"), lui, moi), 32), sel = crypto.getRandomValues(new Uint8Array(16));
  const cek = await hkdf(sel, ikm, enc.encode("Content-Encoding: aes128gcm\0"), 16), iv = await hkdf(sel, ikm, enc.encode("Content-Encoding: nonce\0"), 12);
  const k = await crypto.subtle.importKey("raw", cek, "AES-GCM", false, ["encrypt"]);
  const corps = new Uint8Array(await crypto.subtle.encrypt({ name: "AES-GCM", iv }, k, joindre(enc.encode(texte), new Uint8Array([2]))));
  return joindre(sel, new Uint8Array([0, 0, 16, 0, moi.length]), moi, corps);
}

export type Cles = { pub: string; jwk: JsonWebKey };
export async function creerCles(): Promise<Cles> {
  const p = await crypto.subtle.generateKey(SIGNE, true, ["sign", "verify"]) as CryptoKeyPair;
  return { pub: b64(new Uint8Array(await crypto.subtle.exportKey("raw", p.publicKey))), jwk: await crypto.subtle.exportKey("jwk", p.privateKey) };
}
// Apple demande de garder le même jeton au moins une heure.
const jetons = new Map<string, { t: string; fin: number }>();
export async function autorisation(endpoint: string, c: Cles, contact: string): Promise<string> {
  const chez = new URL(endpoint).origin, garde = jetons.get(chez);
  if (garde && garde.fin > Date.now()) return garde.t;
  const o = (x: unknown) => b64(enc.encode(JSON.stringify(x)));
  const t = o({ typ: "JWT", alg: "ES256" }) + "." + o({ aud: chez, exp: Math.floor(Date.now() / 1000) + 43200, sub: contact });
  const k = await crypto.subtle.importKey("jwk", { kty: c.jwk.kty, crv: c.jwk.crv, x: c.jwk.x, y: c.jwk.y, d: c.jwk.d }, SIGNE, false, ["sign"]);
  const r = `vapid t=${t}.${b64(new Uint8Array(await crypto.subtle.sign({ name: "ECDSA", hash: "SHA-256" }, k, enc.encode(t))))}, k=${c.pub}`;
  jetons.set(chez, { t: r, fin: Date.now() + 6 * 36e5 });
  return r;
}

export type Appareil = { endpoint: string; p256dh: string; auth: string };
export async function envoyer(a: Appareil, message: { titre: string; texte: string; lien: string }, c: Cles, contact: string): Promise<number> {
  const corps = await chiffrer(JSON.stringify(message), a.p256dh, a.auth), aut = await autorisation(a.endpoint, c, contact);
  const essai = () => fetch(a.endpoint, {
    method: "POST", body: corps, redirect: "manual", signal: AbortSignal.timeout(15000),
    headers: { Authorization: aut, "Content-Encoding": "aes128gcm", "Content-Type": "application/octet-stream", TTL: "43200", Urgency: "normal" },
  }).then(async (r) => { const t = await r.text().catch(() => ""); if (!r.ok) console.error("push", new URL(a.endpoint).hostname, r.status, t.slice(0, 200)); return r.status; }, () => 0);
  const s = await essai();
  return s === 0 || s >= 500 ? await essai() : s;
}
