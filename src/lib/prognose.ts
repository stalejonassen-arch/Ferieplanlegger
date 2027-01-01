// ByggLogg Kontrakt: sluttprognose. Prosjektleder anslår ferdiggraden (f.eks. hver uke), og appen regner ut hvor
// jobben lander: timer ved ferdigstillelse mot rammen, og når jobben er ferdig mot sluttfristen med dagmulkt.
// Det er et anslag ut fra det som er ført – ikke en fasit, og appen avgjør ingen juridiske spørsmål.
// Filen importeres også av Deno, så importene må ha filendelse og ingen avhengigheter.
import { dagmulkt as regnDagmulkt, leggTil, type NsKontrakt, type NsSak } from "./ns.ts";

export interface Fremdrift {
  id: string; kontrakt_id: string;
  /** Dagen anslaget gjelder. Ett anslag per dag per kontrakt. */
  dato: string;
  prosent: number;
  merknad: string;
  registrert_av: string | null;
}
export type NyFremdrift = Pick<Fremdrift, "kontrakt_id" | "dato" | "prosent"> & { merknad?: string };

/** Under denne ferdiggraden er anslaget for usikkert til å regne videre på */
export const MIN_PROSENT = 10;
/** Tempoet regnes over de siste ukene, så en treg start ikke henger ved */
export const TEMPO_DAGER = 42;
/** Anslagene må ligge minst så langt fra hverandre for å si noe om tempo */
export const MIN_TEMPO_DAGER = 6;
/** Så gammelt kan siste anslag være før det må fornyes */
export const FORNY_DAGER = 14;

export type Prognose = {
  siste: Fremdrift;
  /** Dager siden siste anslag */
  alder: number;
  /** Timer ført til og med dagen for siste anslag */
  brukt: number;
  /** Timer når jobben er ferdig, hvis resten går like tungt som til nå. null = for tidlig å si */
  timerVedSlutt: number | null;
  /** Avvik mot rammen (pluss = over), og i kroner når timeprisen er kjent */
  avvikTimer: number | null;
  avvikKr: number | null;
  /** Prosentpoeng per uke. null = bare ett anslag ennå */
  tempo: number | null;
  ferdig: string | null;
  /** Sluttfristen med godkjent fristforlengelse */
  frist: string | null;
  dagerGodkjent: number;
  /** Dager krevd eller varslet på åpne saker, ikke godkjent ennå */
  dagerKrevd: number;
  /** Dager etter fristen (0 = i tide). null = kan ikke regnes */
  forsinket: number | null;
  /** Dagmulkt hvis prognosen slår til og forsinkelsen er vår */
  dagmulkt: number | null;
};

const dagerMellom = (fra: string, til: string) => Math.round((Date.parse(`${til}T12:00:00Z`) - Date.parse(`${fra}T12:00:00Z`)) / 864e5);
const APNE: NsSak["status"][] = ["ny", "varslet", "krav", "bestridt"];

export function prognose(
  k: Pick<NsKontrakt, "id" | "prosjekt_id" | "kontraktssum" | "dagmulkt_promille" | "sluttfrist"> & { standard?: NsKontrakt["standard"] },
  x: {
    fremdrift: Fremdrift[];
    timer: { prosjekt_id: string | null; dato?: string; timer: number | string }[];
    /** Kalkyle + godkjente tillegg */
    ramme: number | null;
    saker: Pick<NsSak, "kontrakt_id" | "status" | "dager">[];
    timepris?: number | null;
  },
  idag: string,
): Prognose | null {
  const liste = x.fremdrift.filter((f) => f.kontrakt_id === k.id && f.dato <= idag).sort((a, b) => a.dato.localeCompare(b.dato));
  const siste = liste[liste.length - 1];
  if (!siste) return null;
  const pct = Number(siste.prosent);
  // Timer ført etter anslaget hører til arbeid anslaget ikke dekker
  const brukt = x.timer.filter((t) => t.prosjekt_id === k.prosjekt_id && (!t.dato || t.dato <= siste.dato)).reduce((n, t) => n + Number(t.timer), 0);
  const timerVedSlutt = pct >= MIN_PROSENT && brukt > 0 ? brukt / (pct / 100) : null;
  const avvikTimer = timerVedSlutt != null && x.ramme ? timerVedSlutt - x.ramme : null;
  const avvikKr = avvikTimer != null && x.timepris ? avvikTimer * x.timepris : null;

  // Tempo: fra det eldste anslaget innenfor vinduet, ellers det nyeste før vinduet
  const kandidater = liste.filter((f) => dagerMellom(f.dato, siste.dato) >= MIN_TEMPO_DAGER);
  const start = kandidater.find((f) => dagerMellom(f.dato, siste.dato) <= TEMPO_DAGER) ?? kandidater[kandidater.length - 1];
  const perDag = start ? (pct - Number(start.prosent)) / dagerMellom(start.dato, siste.dato) : null;
  const ferdig = pct >= 100 ? siste.dato : perDag != null && perDag > 0 ? leggTil(siste.dato, Math.ceil((100 - pct) / perDag)) : null;

  const mine = x.saker.filter((s) => s.kontrakt_id === k.id);
  const sum = (f: (s: (typeof mine)[number]) => boolean) => mine.filter(f).reduce((n, s) => n + (s.dager ?? 0), 0);
  const dagerGodkjent = sum((s) => s.status === "avklart"), dagerKrevd = sum((s) => APNE.includes(s.status));
  const frist = k.sluttfrist ? leggTil(k.sluttfrist, dagerGodkjent) : null;
  const forsinket = ferdig && frist ? Math.max(0, dagerMellom(frist, ferdig)) : null;
  const dagmulkt = forsinket ? regnDagmulkt(k, frist!, ferdig!)?.sum ?? null : null;

  return {
    siste, alder: dagerMellom(siste.dato, idag), brukt, timerVedSlutt, avvikTimer, avvikKr,
    tempo: perDag == null ? null : perDag * 7, ferdig, frist, dagerGodkjent, dagerKrevd, forsinket, dagmulkt,
  };
}

/** «65», «65 %» og «62,5» → prosent, eller en feilmelding */
export function lesProsent(s: string): { ok: number } | { feil: string } {
  const t = s.replace(/[\s %]/g, "").replace(",", ".");
  const n = /^\d+(\.\d+)?$/.test(t) ? Number(t) : NaN;
  return n >= 0 && n <= 100 ? { ok: Math.round(n * 10) / 10 } : { feil: "Ferdiggraden må være mellom 0 og 100 %." };
}
