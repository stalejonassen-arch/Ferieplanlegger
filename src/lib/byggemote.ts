// ByggLogg Kontrakt: byggemøter og referater (0087_kontrakt.sql, tabellene byggemoter og byggemote_punkter).
// Møtet, når referatet kom, og fristen for å si fra om noe i referatet er feil. Punkter i referatet kan bli NS-saker.
// Fristen er kontraktens egen «uten ugrunnet opphold» (varsel_dager) og regnes i fristmotoren i ns.ts.
// Appen avgjør ikke om et referat er bindende – det er advokatens spørsmål.
import { leggTil, niva, type Mote, type Niva, type NySak, type SakType } from "./ns.ts";

export interface Byggemote extends Mote {
  kontrakt_id: string;
  notat: string;
  opprettet_av: string | null;
  opprettet: string;
}
export interface MotePunkt {
  id: string;
  mote_id: string;
  /** Punktnummeret i referatet, f.eks. «4.2» */
  nr: string;
  tekst: string;
  /** Vi er uenige i det som står */
  innsigelse: boolean;
  /** Hva som er feil, eller hva vi mener */
  merknad: string;
  sak_id: string | null;
  opprettet: string;
}
export type NyttMote = Partial<Pick<Byggemote, "tittel" | "referat_mottatt" | "gjennomgatt" | "innsigelse_sendt" | "notat">> & { id?: string; kontrakt_id: string; dato: string };
export type NyttPunkt = Partial<Pick<MotePunkt, "nr" | "innsigelse" | "merknad" | "sak_id">> & { id?: string; mote_id: string; tekst: string };

/** Navnet på møtet slik det vises: tittelen, eller «Byggemøte 3» */
export const moteNavn = (m: Pick<Mote, "nr" | "tittel">) => m.tittel.trim() || `Byggemøte ${m.nr}`;

/** Siste dag for å gå gjennom referatet (null = referatet er ikke kommet) */
export function referatFrist(m: Pick<Mote, "referat_mottatt">, varselDager: number): string | null {
  return m.referat_mottatt ? leggTil(m.referat_mottatt, varselDager) : null;
}

export type MoteStatus = { tekst: string; chip: "venter" | "godkjent" | "avslatt" | "demo"; niva: Niva | null };
/** Hvor møtet står: venter på referat, frist for innsigelser, gjennomgått eller innsigelse sendt */
export function moteStatus(m: Mote, varselDager: number, idag: string): MoteStatus {
  if (m.innsigelse_sendt) return { tekst: "Innsigelse sendt", chip: "godkjent", niva: null };
  if (m.gjennomgatt) return { tekst: "Referatet er gått gjennom", chip: "godkjent", niva: null };
  const frist = referatFrist(m, varselDager);
  if (!frist) return { tekst: m.dato > idag ? "Kommende møte" : "Venter på referat", chip: "demo", niva: null };
  const n = niva(frist, idag);
  return { tekst: n === "over" ? "Fristen for innsigelser er passert" : "Gå gjennom referatet", chip: n === "ok" || n === "snart" ? "venter" : "avslatt", niva: n };
}

/** Nyeste møte først; kommende møter øverst */
export function sorterMoter<T extends Pick<Mote, "dato" | "nr">>(moter: T[]): T[] {
  return [...moter].sort((a, b) => b.dato.localeCompare(a.dato) || b.nr - a.nr);
}

/** Punktene i rekkefølgen i referatet («2», «4.1», «4.10», «10») */
export function sorterPunkter<T extends Pick<MotePunkt, "nr" | "opprettet">>(punkter: T[]): T[] {
  const nokkel = (nr: string) => nr.split(/[.\s]+/).filter(Boolean).map((x) => (/^\d+$/.test(x) ? x.padStart(6, "0") : x)).join(".");
  return [...punkter].sort((a, b) => {
    if (!a.nr !== !b.nr) return a.nr ? -1 : 1;
    return nokkel(a.nr).localeCompare(nokkel(b.nr), "nb") || a.opprettet.localeCompare(b.opprettet);
  });
}

// ---------------------------------------------------------------------------
// Skjema for møtet
// ---------------------------------------------------------------------------
export type MoteSkjema = { dato: string; tittel: string; referat_mottatt: string; notat: string };
export function tilMoteSkjema(m: Partial<Byggemote> | null | undefined, idag: string): MoteSkjema {
  return { dato: m?.dato ?? idag, tittel: m?.tittel ?? "", referat_mottatt: m?.referat_mottatt ?? "", notat: m?.notat ?? "" };
}
export function fraMoteSkjema(f: MoteSkjema, kontrakt_id: string, id?: string): { ok: NyttMote } | { feil: string } {
  const dato = /^\d{4}-\d{2}-\d{2}$/.test(f.dato) ? f.dato : "";
  if (!dato) return { feil: "Velg datoen for møtet." };
  const ref = f.referat_mottatt.trim();
  if (ref && !/^\d{4}-\d{2}-\d{2}$/.test(ref)) return { feil: "Datoen for referatet er ikke gyldig." };
  if (ref && ref < dato) return { feil: "Referatet kan ikke ha kommet før møtet." };
  return { ok: { ...(id ? { id } : {}), kontrakt_id, dato, tittel: f.tittel.trim(), referat_mottatt: ref || null, notat: f.notat.trim() } };
}

/** «Gått gjennom, ingenting å innvende» eller «innsigelse sendt» på en dato. Må være etter at referatet kom. */
export function markerReferat(m: Pick<Mote, "referat_mottatt">, hva: "gjennomgatt" | "innsigelse_sendt", dato: string): { ok: Partial<Mote> } | { feil: string } {
  if (!m.referat_mottatt) return { feil: "Skriv først når referatet kom." };
  if (!/^\d{4}-\d{2}-\d{2}$/.test(dato)) return { feil: "Velg en dato." };
  if (dato < m.referat_mottatt) return { feil: "Datoen kan ikke være før referatet kom." };
  return { ok: hva === "gjennomgatt" ? { gjennomgatt: dato, innsigelse_sendt: null } : { innsigelse_sendt: dato, gjennomgatt: null } };
}

// ---------------------------------------------------------------------------
// Punkt i referatet → NS-sak
// ---------------------------------------------------------------------------
/** Ny sak fra et punkt i referatet. Saken regnes som oppdaget på møtedagen, så varslingsfristen løper fra da. */
export function sakFraPunkt(pk: Pick<MotePunkt, "nr" | "tekst">, m: Pick<Byggemote, "kontrakt_id" | "dato" | "nr" | "tittel">, type: SakType = "endring"): NySak {
  const tekst = pk.tekst.trim().replace(/\s+/g, " ");
  const kort = tekst.length > 90 ? `${tekst.slice(0, 87).trimEnd()}…` : tekst;
  const hvor = `${moteNavn(m)} ${m.dato}${pk.nr.trim() ? `, punkt ${pk.nr.trim()}` : ""}`;
  return {
    kontrakt_id: m.kontrakt_id, type,
    tittel: `${kort.replace(/[.]+$/, "")} (${moteNavn(m)})`,
    beskrivelse: `Fra referatet: ${hvor}.\n${tekst}`,
    oppdaget: new Date(`${m.dato}T12:00:00`).toISOString(),
  };
}

/** Tall til møtekortet: punkter, saker og innsigelser */
export function punktTall(punkter: Pick<MotePunkt, "sak_id" | "innsigelse">[]): { punkter: number; saker: number; innsigelser: number } {
  return { punkter: punkter.length, saker: punkter.filter((p) => p.sak_id).length, innsigelser: punkter.filter((p) => p.innsigelse).length };
}
