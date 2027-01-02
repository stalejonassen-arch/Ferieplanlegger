// ByggLogg Kontrakt: fristvarsler. Fristmotoren (ns.ts) avgjør hvilke frister som er aktuelle; her avgjøres
// hvem som får push, og når. Brukes av `supabase/functions/paaminnelse` (?jobb=frister), som kjøres hver morgen.
//  * «Snart» (1–3 dager igjen) og «i dag»: push til prosjektleder for saken (ansvarlig på saken, ellers den som
//    registrerte kontrakten, ellers leder).
//  * Passert: push til prosjektleder, og purring til daglig leder. Gjentas hver 7. dag så lenge fristen står åpen.
// Hvert varsel logges (push_logg), så det går aldri ut to ganger. Appen avgjør ingen juridiske spørsmål.
// Filen importeres også av Deno (edge-funksjonen), så importene må ha filendelse og ingen avhengigheter.
import { frister, type EgenFrist, type Frist, type KontraktFrist, type Mote, type NsKontrakt, type NsSak, type NsVarsel } from "./ns.ts";

export type FvAnsatt = { id: string; navn: string; rolle: string; aktiv: boolean; sprak: string | null; bedrift_id?: number | null };
export type FvProsjekt = { id: string; navn: string; aktiv: boolean };
export type FvKontrakt = NsKontrakt & { bedrift_id?: number | null };
export type Fristpush = {
  ansatt_id: string;
  prosjekt_id: string;
  prosjekt: string;
  frist: Frist;
  /** Purring til daglig leder (ikke den som har ansvaret for fristen) */
  purring: boolean;
  /** Nøkkel i push_logg (type, id) – samme frist og trinn gir samme nøkkel */
  logg: { type: string; id: string };
};

/** Er Kontrakt-modulen slått på for bedriften? (samme regel som `bruker(d, "kontrakt")` i moduler.ts) */
export const kontraktPaa = (modulerAv: readonly string[] | null | undefined) => {
  const av = modulerAv ?? [];
  return av.includes("kontraktpaa") && !av.includes("kontrakt");
};

const dagerMellom = (fra: string, til: string) =>
  Math.round((Date.parse(`${til.slice(0, 10)}T12:00:00Z`) - Date.parse(`${fra.slice(0, 10)}T12:00:00Z`)) / 864e5);

/** Kort, stabil nøkkel for en tekst (djb2) */
function nokkel(s: string): string {
  let h = 5381;
  for (let i = 0; i < s.length; i++) h = ((h << 5) + h + s.charCodeAt(i)) >>> 0;
  return h.toString(36);
}

/** Trinnet fristen er på: «snart», «idag», eller «over0», «over1» … (én ny purring per påbegynte uke etter fristen) */
export function trinn(f: Pick<Frist, "niva" | "dato">, idag: string): string | null {
  if (f.niva === "ok") return null;
  if (f.niva !== "over") return f.niva;
  return `over${Math.floor((dagerMellom(f.dato, idag) - 1) / 7)}`;
}

/** Alle fristvarsler som skal sendes i dag. Duplikater fjernes av push_logg (samme nøkkel sendes ikke på nytt). */
export function fristvarsler(x: {
  kontrakter: FvKontrakt[]; saker: NsSak[]; varsler: NsVarsel[]; kfrister: KontraktFrist[];
  /** Byggemøter: referat som ikke er gått gjennom, gir frist for innsigelser */
  moter?: (Mote & { kontrakt_id: string })[];
  /** Ukeoppgaver for regningsarbeid (regning.ts) */
  egne?: EgenFrist[];
  ansatte: FvAnsatt[]; prosjekter: FvProsjekt[];
}, idag: string): Fristpush[] {
  const ut: Fristpush[] = [];
  const aktiv = (id: string | null | undefined) => (id ? x.ansatte.find((a) => a.id === id && a.aktiv) : undefined);
  for (const k of x.kontrakter) {
    const p = x.prosjekter.find((y) => y.id === k.prosjekt_id);
    if (!p || !p.aktiv) continue;
    const ledere = x.ansatte.filter((a) => a.aktiv && a.rolle === "leder" && (k.bedrift_id == null || a.bedrift_id == null || a.bedrift_id === k.bedrift_id));
    const saker = x.saker.filter((s) => s.kontrakt_id === k.id);
    const fs = frister(k, saker, x.varsler, x.kfrister.filter((f) => f.kontrakt_id === k.id), idag, (x.moter ?? []).filter((m) => m.kontrakt_id === k.id), (x.egne ?? []).filter((f) => f.kontrakt_id === k.id));
    for (const f of fs) {
      const t = trinn(f, idag);
      if (!t) continue;
      const sak = f.sak_id ? saker.find((s) => s.id === f.sak_id) : undefined;
      const ansvarlig = aktiv(sak?.ansvarlig_id) ?? aktiv(k.opprettet_av);
      const pl = ansvarlig ? [ansvarlig] : ledere;
      const mottakere = new Map<string, boolean>(pl.map((a) => [a.id, false]));
      if (f.niva === "over") for (const a of ledere) if (!mottakere.has(a.id)) mottakere.set(a.id, true);
      const id = nokkel(`${k.id}|${f.sak_id ?? f.mote_id ?? ""}|${f.hva}|${f.dato}`);
      for (const [ansatt_id, purring] of mottakere) {
        ut.push({ ansatt_id, prosjekt_id: p.id, prosjekt: p.navn, frist: f, purring, logg: { type: `frist:${t}:${id}`, id: ansatt_id } });
      }
    }
  }
  return ut;
}

type Sp = "nb" | "pl" | "en" | "lt";
const sp = (s: string | null | undefined): Sp => (s === "pl" || s === "en" || s === "lt" ? s : "nb");
const dato = (iso: string) => { const [, m, d] = iso.split("-"); return `${Number(d)}.${Number(m)}.`; };

/** Teksten i push-varselet, på mottakerens språk. Hva fristen gjelder står på norsk (det er teksten fra saken). */
export function fristTekst(v: Fristpush, sprak: string | null | undefined): { tittel: string; tekst: string; url: string; tag: string } {
  const s = sp(sprak), f = v.frist;
  const T: Record<Sp, { snart: string; idag: string; over: string; purring: string; tapt: string; frist: string }> = {
    nb: { snart: "Frist snart", idag: "Frist i dag", over: "Frist passert", purring: "Passert frist", tapt: "Kravet kan gå tapt hvis fristen ikke holdes.", frist: "Frist" },
    pl: { snart: "Termin wkrótce", idag: "Termin dzisiaj", over: "Termin minął", purring: "Przekroczony termin", tapt: "Roszczenie może przepaść, jeśli termin nie zostanie dotrzymany.", frist: "Termin" },
    en: { snart: "Deadline soon", idag: "Deadline today", over: "Deadline passed", purring: "Overdue deadline", tapt: "The claim may be lost if the deadline is not met.", frist: "Deadline" },
    lt: { snart: "Terminas netrukus", idag: "Terminas šiandien", over: "Terminas praėjo", purring: "Praleistas terminas", tapt: "Reikalavimas gali būti prarastas, jei terminas nebus laikomasi.", frist: "Terminas" },
  };
  const t = T[s];
  const hva = v.purring ? t.purring : f.niva === "over" ? t.over : f.niva === "idag" ? t.idag : t.snart;
  return {
    tittel: `${hva}: ${v.prosjekt}`,
    tekst: `${f.hva}. ${t.frist} ${dato(f.dato)}${f.preklusiv ? ` ${t.tapt}` : ""}`,
    url: `/#p/${v.prosjekt_id}/kontrakt`,
    tag: `frist-${v.logg.type.split(":").pop()}`,
  };
}
