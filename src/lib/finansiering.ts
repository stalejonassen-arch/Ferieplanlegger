// Finansiering av biler og maskiner (leasing og lån): når hver avtale er ferdig nedbetalt,
// og hvordan de faste månedlige kostnadene faller etter hvert som avtalene går ut.

export interface Finansiering {
  id: string;
  /** Hvem som finansierer, f.eks. «Brage Finans» eller «Santander» */
  kreditor: string;
  avtalenr: string;
  /** Leasing, lån eller leie */
  type: "leasing" | "lan" | "leie";
  objekt: string;
  regnr: string;
  /** Første termin (ÅÅÅÅ-MM-DD) */
  startdato: string;
  /** Siste dag i siste termin (ÅÅÅÅ-MM-DD) */
  sluttdato: string;
  /** Terminbeløp per måned eks. mva */
  terminbelop: number;
  /** Om det legges 25 % mva på terminbeløpet */
  mva: boolean;
  merknad: string;
}

export type NyFinansiering = Omit<Finansiering, "id"> & { id?: string };

const dato = (iso: string) => new Date(Number(iso.slice(0, 4)), Number(iso.slice(5, 7)) - 1, Number(iso.slice(8, 10)));
const mndNr = (iso: string) => Number(iso.slice(0, 4)) * 12 + Number(iso.slice(5, 7)) - 1;

/** Terminbeløp inkl. mva når avtalen har mva */
export const medMva = (f: Pick<Finansiering, "terminbelop" | "mva">) => Math.round(f.terminbelop * (f.mva ? 1.25 : 1) * 100) / 100;

export interface Status {
  /** Antall terminer i alt (måneder fra start til slutt) */
  totalt: number;
  /** Terminer som gjenstår, denne måneden medregnet */
  igjen: number;
  /** Dager til sluttdato (0 når avtalen er ferdig) */
  dager: number;
  /** Andel av løpetiden som er gått, 0–100 */
  pct: number;
  ferdig: boolean;
  /** «snart» når det er 6 terminer eller mindre igjen */
  snart: boolean;
  /** Hva som gjenstår å betale eks. mva (terminbeløp × terminer igjen) */
  rest: number;
}

export function status(f: Finansiering, idag: string): Status {
  const totalt = Math.max(1, mndNr(f.sluttdato) - mndNr(f.startdato) + 1);
  const ferdig = idag > f.sluttdato;
  const igjen = ferdig ? 0 : Math.min(totalt, mndNr(f.sluttdato) - Math.max(mndNr(idag), mndNr(f.startdato)) + 1);
  const dager = ferdig ? 0 : Math.max(0, Math.round((dato(f.sluttdato).getTime() - dato(idag).getTime()) / 86400000));
  const pct = Math.round(((totalt - igjen) / totalt) * 100);
  return { totalt, igjen, dager, pct, ferdig, snart: !ferdig && igjen <= 6, rest: Math.round(f.terminbelop * igjen) };
}

/** «1 år og 3 måneder», «7 måneder», «12 dager» */
export function nedtelling(s: Status): string {
  if (s.ferdig) return "Ferdig nedbetalt";
  if (s.dager < 31) return `${s.dager} ${s.dager === 1 ? "dag" : "dager"}`;
  const ar = Math.floor(s.igjen / 12), mnd = s.igjen % 12;
  const deler = [ar ? `${ar} år` : "", mnd ? `${mnd} ${mnd === 1 ? "måned" : "måneder"}` : ""].filter(Boolean);
  return deler.join(" og ");
}

/** Aktive avtaler sortert etter sluttdato (den som er ferdig først, øverst), ferdige til slutt */
export function sorter(liste: Finansiering[], idag: string): Finansiering[] {
  return [...liste].sort((a, b) => {
    const fa = idag > a.sluttdato, fb = idag > b.sluttdato;
    if (fa !== fb) return fa ? 1 : -1;
    return a.sluttdato.localeCompare(b.sluttdato) || a.objekt.localeCompare(b.objekt);
  });
}

/** Sum per måned for avtaler som fortsatt løper denne måneden */
export function maanedssum(liste: Finansiering[], idag: string) {
  const aktive = liste.filter((f) => f.sluttdato >= idag);
  return {
    eks: Math.round(aktive.reduce((s, f) => s + f.terminbelop, 0) * 100) / 100,
    ink: Math.round(aktive.reduce((s, f) => s + medMva(f), 0) * 100) / 100,
    antall: aktive.length,
  };
}

/** Hvordan den faste månedskostnaden faller: ett steg for hver måned der en avtale går ut */
export function trapp(liste: Finansiering[], idag: string): { fra: string; objekt: string; spart: number; igjen: number }[] {
  const aktive = sorter(liste.filter((f) => f.sluttdato >= idag), idag);
  let igjen = aktive.reduce((s, f) => s + medMva(f), 0);
  return aktive.map((f) => {
    const s = dato(f.sluttdato);
    const fra = new Date(s.getFullYear(), s.getMonth() + 1, 1);
    igjen -= medMva(f);
    return { fra: `${fra.getFullYear()}-${String(fra.getMonth() + 1).padStart(2, "0")}-01`, objekt: f.regnr ? `${f.objekt} (${f.regnr})` : f.objekt, spart: medMva(f), igjen: Math.max(0, Math.round(igjen)) };
  });
}
