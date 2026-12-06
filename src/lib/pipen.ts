// Timer i pipen: kalkulerte timer som venter på prosjekter som ikke er startet, og det som er igjen på prosjekter
// som pågår. Kalkylen er det som er lagt inn i ByggLogg, ellers «Arbeid» fra tilbud/ordre i Visma, pluss godkjente tillegg.
import { addDays, type Data } from "./ferie";
import { kalkyle, type Prosjekt, type Stempling } from "./timer";
import { sammeKunde, type ListeRad } from "./prosjektliste";

export type PipeStatus = "venter" | "pagar" | "stille";

export interface PipeProsjekt {
  p: Prosjekt;
  ramme: number;      // kalkyle + godkjente tillegg
  fort: number;       // ført så langt (inkl. økter som pågår nå)
  igjen: number;      // max(0, ramme − ført)
  over: number;       // ført utover rammen
  status: PipeStatus;
  sist: string | null; // siste dato det er ført timer
  inne: Stempling[];  // logget inn på prosjektet nå
  /** Raden i prosjektlista (Excel) som hører til prosjektet, eller jobben fra lista når den ikke finnes i ByggLogg ennå */
  liste?: ListeRad;
  /** Kalkylen kommer fra prosjektlista */
  fraListe?: boolean;
  /** Jobben står bare i prosjektlista (ikke opprettet i Visma/ByggLogg ennå) */
  bareListe?: boolean;
}

export interface Pipen {
  venter: PipeProsjekt[];
  pagar: PipeProsjekt[];
  stille: PipeProsjekt[];
  utenKalkyle: Prosjekt[];
  /** Tilbud ute fra prosjektlista (ikke bekreftet, ikke med i summen) */
  tilbud: PipeProsjekt[];
  sumTilbud: number;
  sumVenter: number;
  sumPagar: number;
  sum: number;
  snekkere: number;    // har ført fakturerbare timer de siste 28 dagene
  uker: number | null; // sum / (snekkere × 37,5 t)
}

/** Interne prosjekter (utstyr, arbeidsklær, lastebil, reklamasjon, service) er ikke ordrereserve */
export function erInternt(d: Pick<Data, "reklamasjonProsjekt" | "serviceProsjekt">, p: Prosjekt) {
  return /utstyr|arbeidskl|arbeidst|interntid|lastebil/i.test(p.navn) || p.id === d.reklamasjonProsjekt || p.id === d.serviceProsjekt;
}

/** Timer i økter som pågår nå (avrundet til kvarter, som når de logger ut) */
export function pagaendeTimer(s: Stempling, naa: Date): number {
  const t = (naa.getTime() - new Date(s.startet).getTime()) / 36e5;
  return t > 0 && t < 16 ? Math.round(t * 4) / 4 : 0;
}

/** Ført, kalkyle og igjen for ett prosjekt, med økter som pågår nå */
export function prosjektRest(d: Data, p: Prosjekt, naa = new Date(), listeTimer: number | null = null) {
  const fortFor = d.timer.filter((t) => t.prosjekt_id === p.id).reduce((n, t) => n + Number(t.timer), 0);
  const inne = (d.stempling ?? []).filter((s) => s.prosjekt_id === p.id);
  const pagaende = inne.reduce((n, s) => n + pagaendeTimer(s, naa), 0);
  const est = kalkyle(p) ?? listeTimer;
  const tillegg = d.tillegg.filter((t) => t.prosjekt_id === p.id && (t.status === "signert" || t.status === "fakturert")).reduce((n, t) => n + (t.timer ?? 0), 0);
  const ramme = est != null ? est + tillegg : null;
  const fort = fortFor + pagaende;
  return { ramme, fort, pagaende, igjen: ramme != null ? Math.max(0, ramme - fort) : null, over: ramme != null ? Math.max(0, fort - ramme) : 0, inne };
}

const r1 = (x: number) => Math.round(x * 10) / 10;

/** Er lista-raden en intern jobb (eget bygg) */
const internListe = (r: ListeRad) => /^n\.?\s*l\.?\s*austnes\b/i.test(r.kunde) || /\binterntid\b/i.test(r.jobb);

/**
 * Kobler radene i prosjektlista til prosjekter i ByggLogg: først på ordrenr (ordren hører til prosjektet),
 * så på kundenavn når kunden har nøyaktig ett aktivt prosjekt og bare én jobb i lista.
 */
export function kobleListe(d: Data, aktive: Prosjekt[]): Map<ListeRad, Prosjekt> {
  const rader = d.prosjektliste?.rader ?? [];
  const ut = new Map<ListeRad, Prosjekt>();
  if (!rader.length) return ut;
  const prosjekt = new Map(aktive.map((p) => [p.id, p]));
  const ordre = new Map<number, string>();
  for (const o of d.ordrer ?? []) if (o.visma_ordrenr != null && o.prosjekt_id) ordre.set(Number(o.visma_ordrenr), o.prosjekt_id);
  const brukt = new Set<string>();
  for (const r of rader) {
    const p = r.ordrenr.map((n) => prosjekt.get(ordre.get(n) ?? "")).find(Boolean);
    if (p) { ut.set(r, p); brukt.add(p.id); }
  }
  const kundeNavn = new Map(d.kunder.map((k) => [k.id, k.navn]));
  for (const r of rader) {
    if (ut.has(r)) continue;
    const samme = rader.filter((x) => !ut.has(x) && sammeKunde(r.kunde, x.kunde) && sammeKunde(x.kunde, r.kunde));
    if (samme.length !== 1) continue;
    const kand = aktive.filter((p) => !brukt.has(p.id) && sammeKunde(r.kunde, kundeNavn.get(p.kunde_id ?? "") ?? ""));
    if (kand.length === 1) { ut.set(r, kand[0]); brukt.add(kand[0].id); }
  }
  return ut;
}

/**
 * Ordrereserven: aktive kundeprosjekter med kalkyle. «Venter» = ingen timer ført ennå (klar i pipen),
 * «Pågår» = timer ført, «Stille» = timer ført, men ingenting de siste 90 dagene (ferdig, men ikke avsluttet?).
 * Stille prosjekter regnes ikke med i summen.
 * Prosjektlista (Excel) gir kalkyle til prosjekter som mangler det, og jobber som bare står i lista
 * (ikke i Visma ennå) kommer med som «venter». Tilbud fra lista vises for seg og er ikke med i summen.
 */
export function pipen(d: Data, idag: string, naa = new Date()): Pipen {
  const sist = new Map<string, string>();
  for (const t of d.timer) if (t.prosjekt_id && (sist.get(t.prosjekt_id) ?? "") < t.dato) sist.set(t.prosjekt_id, t.dato);
  const grense = addDays(idag, -90);
  const venter: PipeProsjekt[] = [], pagar: PipeProsjekt[] = [], stille: PipeProsjekt[] = [], utenKalkyle: Prosjekt[] = [], tilbud: PipeProsjekt[] = [];
  const aktive = d.prosjekter.filter((p) => p.aktiv && !p.slatt_sammen_med && !erInternt(d, p));
  const kobling = kobleListe(d, aktive);
  const listeFor = new Map<string, ListeRad>();
  for (const [r, p] of kobling) if (!listeFor.has(p.id)) listeFor.set(p.id, r);
  for (const p of aktive) {
    const lr = listeFor.get(p.id);
    const r = prosjektRest(d, p, naa, lr?.timer ?? null);
    if (r.ramme == null) { utenKalkyle.push(p); continue; }
    if (r.ramme === 0) continue; // «Ingen arbeidstimer» (0 lagt inn): ikke ordrereserve
    const s = sist.get(p.id) ?? null;
    const status: PipeStatus = r.fort <= 0 ? "venter" : r.inne.length || (s && s >= grense) ? "pagar" : "stille";
    const rad: PipeProsjekt = { p, ramme: r1(r.ramme), fort: r1(r.fort), igjen: r1(r.igjen ?? 0), over: r1(r.over), status, sist: s, inne: r.inne,
      liste: lr, fraListe: !!lr && kalkyle(p) == null };
    (status === "venter" ? venter : status === "pagar" ? pagar : stille).push(rad);
  }
  // Jobber som bare står i prosjektlista
  for (const lr of d.prosjektliste?.rader ?? []) {
    if (kobling.has(lr) || internListe(lr) || lr.timer == null || lr.timer <= 0) continue;
    const p: Prosjekt = { id: `liste:${lr.rad}`, visma_nr: null, navn: lr.jobb || lr.kunde, kunde_id: null, adresse: "", estimert_timer: lr.timer, start: null, slutt: null, aktiv: true };
    const rad: PipeProsjekt = { p, ramme: r1(lr.timer), fort: 0, igjen: r1(lr.timer), over: 0, status: "venter", sist: null, inne: [], liste: lr, fraListe: true, bareListe: true };
    (lr.status === "tilbud" ? tilbud : venter).push(rad);
  }
  // Venter: planlagt start først, så nyeste prosjektnummer, så lista i rekkefølge. Pågår: mest igjen først.
  venter.sort((a, b) => (a.p.planlagt_start ?? "9999").localeCompare(b.p.planlagt_start ?? "9999") || Number(!!a.bareListe) - Number(!!b.bareListe)
    || (b.p.visma_nr ?? 0) - (a.p.visma_nr ?? 0) || (a.liste?.rad ?? 0) - (b.liste?.rad ?? 0));
  pagar.sort((a, b) => b.inne.length - a.inne.length || b.igjen - a.igjen);
  stille.sort((a, b) => (b.sist ?? "").localeCompare(a.sist ?? ""));
  utenKalkyle.sort((a, b) => (b.visma_nr ?? 0) - (a.visma_nr ?? 0));
  tilbud.sort((a, b) => (a.liste?.rad ?? 0) - (b.liste?.rad ?? 0));
  const sumVenter = r1(venter.reduce((n, x) => n + x.igjen, 0));
  const sumPagar = r1(pagar.reduce((n, x) => n + x.igjen, 0));
  const sumTilbud = r1(tilbud.reduce((n, x) => n + x.igjen, 0));
  const fra = addDays(idag, -28);
  const snekkere = new Set(d.timer.filter((t) => t.dato >= fra && t.prosjekt_id && t.fakturerbar !== false).map((t) => t.ansatt_id)).size;
  const sum = r1(sumVenter + sumPagar);
  return { venter, pagar, stille, utenKalkyle, tilbud, sumTilbud, sumVenter, sumPagar, sum, snekkere, uker: snekkere ? Math.round((sum / (snekkere * 37.5)) * 10) / 10 : null };
}
