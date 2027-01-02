// ByggLogg Kontrakt: regningsarbeid. Standardene krever at entreprenøren sender byggherren spesifiserte oppgaver hver uke
// (NS 8405 pkt. 31.4, NS 8406 pkt. 23.4, NS 8407 pkt. 30.3.1 – kontrollert mot CMS Kluge, ikke mot standardteksten), og at byggherren
// kontrollerer dem innen 14 dager. Her samles timene på saken til én oppgave per uke. Det som er sendt, er et øyeblikksbilde
// som ikke endres: føres det timer etterpå, kommer de på en ny oppgave for samme uke. Appen avgjør ingen juridiske spørsmål.
// Filen importeres også av Deno (fristvarsler og ukestatus), så importene må ha filendelse.
import { SVAR_DAGER, STANDARDER, leggTil, type EgenFrist, type NsSak, type Standard } from "./ns.ts";
import { ukenr } from "./ukestatus.ts";

export type RegningTime = { id: string; sak_id?: string | null; ansatt_id: string; dato: string; timer: number | string; beskrivelse: string };
/** Én timeføring slik den sto da oppgaven ble sendt */
export type RegningLinje = { time_id: string; dato: string; navn: string; timer: number; beskrivelse: string };
export type RegningMateriell = { tekst: string; belop: number };
export interface Regningsoppgave {
  id: string;
  sak_id: string;
  /** Mandagen i uka */
  uke: string;
  /** Tom på et utkast – der leses timene rett fra timeføringen */
  linjer: RegningLinje[];
  materiell: RegningMateriell[];
  /** Kroner per time eks. mva. null = bare timer, ingen pris */
  timepris: number | null;
  /** Påslag på materiell i prosent */
  paaslag: number;
  merknad: string;
  sendt: string | null;
  sendt_til: string;
  svar: "godkjent" | "innsigelse" | null;
  svar_dato: string | null;
  svar_tekst: string;
  /** Innsigelsen er besvart eller avklart */
  avklart: string | null;
  opprettet_av: string | null;
  opprettet: string;
}
export type NyRegningsoppgave = Partial<Omit<Regningsoppgave, "opprettet_av" | "opprettet">> & { sak_id: string; uke: string };

/** Byggherrens frist for å kontrollere oppgaven */
export const KONTROLL_DAGER = 14;
/** Vår egen frist: onsdag uka etter */
const SEND_DAGER = 9;

export const mandagI = (iso: string) => leggTil(iso, -((new Date(`${iso.slice(0, 10)}T12:00:00Z`).getUTCDay() + 6) % 7));
export const regningPunkt = (std: Standard) => ({ "8405": "pkt. 31.4", "8406": "pkt. 23.4", "8407": "pkt. 30.3.1" })[std as "8405" | "8406" | "8407"] ?? "";

export function regningSum(o: Pick<Regningsoppgave, "linjer" | "materiell" | "timepris" | "paaslag">) {
  const r = (n: number) => Math.round(n * 100) / 100;
  const timer = r(o.linjer.reduce((n, l) => n + l.timer, 0));
  const arbeid = o.timepris == null ? null : r(timer * o.timepris);
  const materiell = r(o.materiell.reduce((n, m) => n + m.belop, 0));
  const paaslag = r(materiell * (o.paaslag / 100));
  return { timer, arbeid, materiell, paaslag, sum: arbeid == null ? null : r(arbeid + materiell + paaslag) };
}

export type RegningUke = {
  uke: string;
  /** Timer som ikke står på en sendt oppgave */
  usendt: RegningTime[];
  utkast: Regningsoppgave | null;
};

/** Ukene som mangler en sendt oppgave, eldste først */
export function usendteUker(sakId: string, timer: RegningTime[], oppgaver: Regningsoppgave[]): RegningUke[] {
  const mine = oppgaver.filter((o) => o.sak_id === sakId);
  const sendt = new Set(mine.filter((o) => o.sendt).flatMap((o) => o.linjer.map((l) => l.time_id)));
  const uker = new Map<string, RegningUke>();
  const hent = (uke: string) => { let u = uker.get(uke); if (!u) uker.set(uke, (u = { uke, usendt: [], utkast: null })); return u; };
  for (const t of timer) if (t.sak_id === sakId && Number(t.timer) > 0 && !sendt.has(t.id)) hent(mandagI(t.dato)).usendt.push(t);
  for (const o of mine) if (!o.sendt) hent(o.uke).utkast = o;
  for (const u of uker.values()) u.usendt.sort((a, b) => a.dato.localeCompare(b.dato) || a.ansatt_id.localeCompare(b.ansatt_id));
  return [...uker.values()].sort((a, b) => a.uke.localeCompare(b.uke));
}

export const tilLinjer = (timer: RegningTime[], navn: (id: string) => string): RegningLinje[] =>
  timer.map((t) => ({ time_id: t.id, dato: t.dato.slice(0, 10), navn: navn(t.ansatt_id), timer: Number(t.timer), beskrivelse: t.beskrivelse.trim() }));

/** Timer som er rettet, flyttet eller slettet etter at oppgaven ble sendt */
export function endretEtterSending(o: Regningsoppgave, timer: RegningTime[]): number {
  if (!o.sendt) return 0;
  const naa = new Map(timer.map((t) => [t.id, t]));
  return o.linjer.filter((l) => { const t = naa.get(l.time_id); return !t || t.sak_id !== o.sak_id || Number(t.timer) !== l.timer || t.dato.slice(0, 10) !== l.dato; }).length;
}

export type RegningStatus = { slag: "utkast" | "venter" | "stille" | "godkjent" | "innsigelse" | "avklart"; chip: "venter" | "godkjent" | "avslatt" | "demo"; tekst: string; frist: string | null };
export function regningStatus(o: Regningsoppgave, idag: string): RegningStatus {
  if (!o.sendt) return { slag: "utkast", chip: "demo", tekst: "Ikke sendt", frist: null };
  const frist = leggTil(o.sendt, KONTROLL_DAGER);
  if (o.svar === "godkjent") return { slag: "godkjent", chip: "godkjent", tekst: "Godkjent", frist: null };
  if (o.svar === "innsigelse") return o.avklart
    ? { slag: "avklart", chip: "godkjent", tekst: "Innsigelsen er avklart", frist: null }
    : { slag: "innsigelse", chip: "avslatt", tekst: "Innsigelse", frist: leggTil(o.svar_dato ?? o.sendt, SVAR_DAGER) };
  return idag > frist ? { slag: "stille", chip: "demo", tekst: "Ingen innsigelse innen fristen", frist: null } : { slag: "venter", chip: "venter", tekst: "Venter på kontroll", frist };
}

/** Saker der det fortsatt skal sendes ukeoppgaver. En godkjent endring kan godt gå på regning, så «avklart» er med. */
export const regningAktiv = (s: Pick<NsSak, "regning" | "status">) => !!s.regning && s.status !== "lukket" && s.status !== "avvist";

/** Fristene for regningsarbeidet: send oppgaven når uka er ferdig, og svar på innsigelser. Går inn i fristmotoren (ns.ts). */
export function regningFrister(x: { saker: NsSak[]; timer: RegningTime[]; oppgaver: Regningsoppgave[] }, idag: string): EgenFrist[] {
  const ut: EgenFrist[] = [];
  for (const s of x.saker) {
    if (!regningAktiv(s)) continue;
    for (const u of usendteUker(s.id, x.timer, x.oppgaver)) {
      if (leggTil(u.uke, 7) > idag || (!u.usendt.length && !u.utkast?.materiell.length)) continue;
      ut.push({ kontrakt_id: s.kontrakt_id, slag: "regning", hva: `Send ukeoppgaven for uke ${ukenr(u.uke)} (sak ${s.nr})`, dato: leggTil(u.uke, SEND_DAGER), sak_id: s.id, preklusiv: false, uke: ukenr(u.uke) });
    }
    for (const o of x.oppgaver) {
      if (o.sak_id !== s.id || o.svar !== "innsigelse" || o.avklart || !o.sendt) continue;
      ut.push({ kontrakt_id: s.kontrakt_id, slag: "regningsvar", hva: `Svar på innsigelsen mot ukeoppgaven for uke ${ukenr(o.uke)} (sak ${s.nr})`, dato: leggTil(o.svar_dato ?? o.sendt, SVAR_DAGER), sak_id: s.id, preklusiv: false, uke: ukenr(o.uke) });
    }
  }
  return ut;
}

/** Det som bør rettes før oppgaven sendes */
export function regningMangler(linjer: RegningLinje[]): string[] {
  const uten = linjer.filter((l) => !l.beskrivelse).length;
  return uten ? [uten === 1 ? "1 timeføring mangler beskrivelse av arbeidet." : `${uten} timeføringer mangler beskrivelse av arbeidet.`] : [];
}
/** Hører standarden til dem vi har kontrollert punktet for? */
export const regningHenvisning = (std: Standard) => { const p = regningPunkt(std); return p ? `${STANDARDER[std].navn.split(" ").slice(0, 2).join(" ")} ${p}` : ""; };
