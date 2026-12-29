export const JOURS = ["dim", "lun", "mar", "mer", "jeu", "ven", "sam"];
export const jourLong = (d: string) => new Date(d + "T12:00Z").toLocaleDateString("fr-BE", { weekday: "long", timeZone: "UTC" });
export const enClair = (d: string) => new Date(d + "T12:00Z").toLocaleDateString("fr-BE", { weekday: "long", day: "numeric", month: "long", timeZone: "UTC" });
export const aujourdhui = () => new Date().toLocaleDateString("sv-SE", { timeZone: "Europe/Brussels" });
export const plus = (d: string, n: number) => new Date(Date.parse(d + "T12:00Z") + n * 864e5).toISOString().slice(0, 10);
export const numJour = (d: string) => new Date(d + "T12:00Z").getUTCDay();
export const lundiDe = (d: string) => plus(d, -((numJour(d) + 6) % 7));
