// ByggLogg Kontrakt: krav og varsler fra våre egne underentreprenører (0087_kontrakt.sql, tabellen ue_krav).
// Her er vi motparten: svarer vi ikke «uten ugrunnet opphold», kan innsigelsene våre gå tapt (NS 8405 pkt. 23.3, 24.7 og 25.5,
// kontrollert mot CMS Kluge; at NS 8415 og 8417 er like på dette, skal advokaten bekrefte). Skyldes kravet byggherren, må det
// varsles videre innen vår egen frist, ellers blir vi sittende med regningen. Appen avgjør ingen juridiske spørsmål.
// Filen importeres også av Deno, så importene må ha filendelse.
import { STANDARDER, leggTil, lesTall, motpart, type EgenFrist, type NsKontrakt, type NsSak, type NySak, type SakType } from "./ns.ts";

export type UeStandard = "8415" | "8416" | "8417" | "annet";
export type UeSvar = "godtatt" | "delvis" | "avvist";
export interface UeKrav {
  id: string;
  kontrakt_id: string;
  nr: number;
  firma: string;
  standard: UeStandard;
  tittel: string;
  beskrivelse: string;
  mottatt: string;
  belop: number | null;
  dager: number | null;
  svar: UeSvar | null;
  svar_dato: string | null;
  svar_tekst: string;
  /** Det vi har godtatt */
  belop_godtatt: number | null;
  dager_godtatt: number | null;
  /** Skal kravet videre til byggherren? null = ikke vurdert */
  videre: boolean | null;
  /** Saken mot byggherren */
  sak_id: string | null;
  opprettet_av: string | null;
  opprettet: string;
}
export type NyttUeKrav = Partial<Omit<UeKrav, "nr" | "opprettet_av" | "opprettet">> & { kontrakt_id: string };

export const UE_STANDARD: Record<UeStandard, string> = { "8415": "NS 8415", "8416": "NS 8416 (forenklet)", "8417": "NS 8417 (totalunderentreprise)", annet: "Annen avtale" };
export const UE_SVAR: Record<UeSvar, string> = { godtatt: "Godtatt", delvis: "Delvis godtatt", avvist: "Avvist" };
/** Kan innsigelsene våre gå tapt hvis vi svarer for sent? NS 8416 bygger på vanlige regler om passivitet. */
export const ueTap = (s: UeStandard) => s === "8415" || s === "8417";

type KFor = Pick<NsKontrakt, "id" | "standard" | "varsel_dager">;
export const ueFrist = (u: Pick<UeKrav, "mottatt">, k: Pick<KFor, "varsel_dager">) => leggTil(u.mottatt, k.varsel_dager);

/** Fristene: svar underentreprenøren, og vurder om kravet skal videre */
export function ueFrister(kontrakter: KFor[], krav: UeKrav[]): EgenFrist[] {
  const ut: EgenFrist[] = [];
  for (const u of krav) {
    const k = kontrakter.find((x) => x.id === u.kontrakt_id);
    if (!k) continue;
    const dato = ueFrist(u, k);
    if (!u.svar) ut.push({ kontrakt_id: k.id, slag: "uesvar", hva: `Svar ${u.firma} på krav ${u.nr}: ${u.tittel}`, dato, preklusiv: ueTap(u.standard) });
    if (u.videre === null) ut.push({ kontrakt_id: k.id, slag: "uevidere", hva: `Vurder om kravet fra ${u.firma} skal videre til ${motpart(k.standard)}: ${u.tittel}`, dato, preklusiv: STANDARDER[k.standard].speiler !== "8406" });
  }
  return ut;
}

/** Godtatt beløp til underentreprenøren som byggherren ikke har godkjent: det vi selv bærer til saken er avklart */
export function udekket(u: UeKrav, saker: Pick<NsSak, "id" | "status">[]): number {
  if (u.svar !== "godtatt" && u.svar !== "delvis") return 0;
  return saker.find((s) => s.id === u.sak_id)?.status === "avklart" ? 0 : u.belop_godtatt ?? 0;
}
export function ueSummer(krav: UeKrav[], saker: Pick<NsSak, "id" | "status">[]) {
  const sum = (f: (u: UeKrav) => number) => krav.reduce((n, u) => n + f(u), 0);
  return { krevd: sum((u) => u.belop ?? 0), godtatt: sum((u) => (u.svar && u.svar !== "avvist" ? u.belop_godtatt ?? 0 : 0)), ubesvart: krav.filter((u) => !u.svar).length, udekket: sum((u) => udekket(u, saker)) };
}

/** Saken mot byggherren. Den regnes som oppdaget da vi fikk kravet, så varslingsfristen løper derfra. */
export function sakFraUe(u: UeKrav, type: SakType): NySak {
  return {
    kontrakt_id: u.kontrakt_id, type, tittel: u.tittel,
    beskrivelse: [u.beskrivelse.trim(), `Vår underentreprenør ${u.firma} har varslet krav på grunn av forholdet.`].filter(Boolean).join("\n"),
    oppdaget: new Date(`${u.mottatt}T12:00:00`).toISOString(), belop: u.belop, dager: u.dager,
  };
}

const DATO = /^\d{4}-\d{2}-\d{2}$/;
const tall = (n: number | null | undefined) => (n == null ? "" : String(n).replace(".", ","));
export type UeSkjema = { firma: string; standard: UeStandard; tittel: string; beskrivelse: string; mottatt: string; belop: string; dager: string };
export const tilUeSkjema = (u: Partial<UeKrav> | null | undefined, idag: string): UeSkjema => ({
  firma: u?.firma ?? "", standard: u?.standard ?? "8415", tittel: u?.tittel ?? "", beskrivelse: u?.beskrivelse ?? "", mottatt: u?.mottatt ?? idag, belop: tall(u?.belop), dager: tall(u?.dager) });
/** Beløp og dager fra to tekstfelt */
function belopDager(b: string, d: string): { ok: { belop: number | null; dager: number | null } } | { feil: string } {
  const belop = lesTall(b), dager = lesTall(d);
  if (Number.isNaN(belop)) return { feil: "Beløpet må være et tall (kroner eks. mva)." };
  if (Number.isNaN(dager) || (dager != null && !Number.isInteger(dager))) return { feil: "Fristforlengelse må være et helt antall dager." };
  return { ok: { belop, dager } };
}
export function fraUeSkjema(f: UeSkjema, kontrakt_id: string, idag: string, id?: string): { ok: NyttUeKrav } | { feil: string } {
  if (!f.firma.trim()) return { feil: "Skriv hvilken underentreprenør kravet kommer fra." };
  if (!f.tittel.trim()) return { feil: "Skriv kort hva kravet gjelder." };
  if (!DATO.test(f.mottatt) || f.mottatt > idag) return { feil: "Velg datoen kravet kom. Den kan ikke være fram i tid." };
  const t = belopDager(f.belop, f.dager);
  if ("feil" in t) return t;
  return { ok: { ...(id ? { id } : {}), kontrakt_id, firma: f.firma.trim(), standard: f.standard, tittel: f.tittel.trim(), beskrivelse: f.beskrivelse.trim(), mottatt: f.mottatt, ...t.ok } };
}

export type UeSvarSkjema = { svar: UeSvar; dato: string; tekst: string; belop: string; dager: string };
export function fraUeSvar(f: UeSvarSkjema, u: UeKrav, idag: string): { ok: NyttUeKrav } | { feil: string } {
  if (!DATO.test(f.dato) || f.dato > idag || f.dato < u.mottatt) return { feil: "Velg datoen svaret ble sendt, mellom dagen kravet kom og i dag." };
  if (f.svar !== "godtatt" && !f.tekst.trim()) return { feil: "Skriv hva dere er uenige i, og hvorfor." };
  const t = f.svar === "avvist" ? { ok: { belop: null, dager: null } } : belopDager(f.belop, f.dager);
  if ("feil" in t) return t;
  return { ok: { id: u.id, kontrakt_id: u.kontrakt_id, svar: f.svar, svar_dato: f.dato, svar_tekst: f.tekst.trim(), belop_godtatt: t.ok.belop, dager_godtatt: t.ok.dager } };
}
/** Ubesvarte først, så nyeste */
export const sorterUe = (krav: UeKrav[]) => [...krav].sort((a, b) => Number(!!a.svar && a.videre !== null) - Number(!!b.svar && b.videre !== null) || b.mottatt.localeCompare(a.mottatt) || b.nr - a.nr);
