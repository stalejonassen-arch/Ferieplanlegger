// ByggLogg Kontrakt: «Kan gi krav?» – appen leser dagbok, avvik og timebeskrivelser på NS-prosjektet
// og foreslår saker når teksten tyder på noe som kan gi krav på tid eller penger: venting, endringer,
// manglende underlag, arbeid utenfor beskrivelsen, uforutsette forhold eller forsering.
// Det er bare forslag. Prosjektleder avgjør om det blir en sak, og appen avgjør ingen juridiske spørsmål.
import { delMelding, leggTil, type NsKontrakt, type NsSak, type SakType } from "./ns.ts";

export type ForslagKilde = "dagbok" | "avvik" | "timer";
export type KravForslag = {
  kilde: ForslagKilde; kilde_id: string; dato: string; ansatt_id: string | null;
  /** Foreslått sakstype */
  type: SakType;
  /** Hvorfor appen foreslår det, f.eks. «venting» */
  grunn: string;
  /** Ordene i teksten som ga treff */
  treff: string;
  /** Teksten fra dagbok/avvik/timer */
  tekst: string;
  /** Siste dag for å varsle, regnet fra datoen (kontraktens varslingsfrist) */
  varsleInnen: string;
  dagerIgjen: number;
};

type Regel = { grunn: string; type: SakType; ord: string };
/** Reglene, viktigste først. Første regel som treffer bestemmer type og grunn. Et treff starter alltid på starten av et ord;
 *  «(?!\p{L})» betyr at ordet også må slutte der. Norsk og polsk, siden dagbok og timer skrives på begge. */
export const REGLER: Regel[] = [
  { grunn: "Arbeid utenfor beskrivelsen", type: "irregulaer",
    ord: String.raw`ikke (?:med )?i (?:beskrivelsen|kontrakten|tilbudet)|utenfor (?:beskrivelsen|kontrakten)|ekstraarbeid|(?:bygge?leder(?:en)?|byggherren?|styret|kunden|tiltakshaver(?:en)?|arkitekt(?:en)?|rådgiver(?:en)?) (?:ba|bad|vil ha|ønsker|ønsket|krever|krevde|beordret|påla)(?!\p{L})|ble bedt om|pålegg(?!\p{L})|ekstra (?:lekting|arbeid|jobb|beslag|isolasjon|kledning|lag)|poza (?:opisem|umową)|(?:kierownik|inwestor|klient) (?:kazał|prosił|poprosił|chce)|dodatkow\p{L}+ (?:prac|robot)\p{L}*` },
  { grunn: "Plunder og heft", type: "plunder_heft",
    ord: String.raw`plunder|heft(?!\p{L})|forstyrr(?:else|et|elser)|flytte(?:t)? (?:stillas|rigg|materialer)\p{L}* (?:flere ganger|igjen)|måtte vente igjen|mye (?:venting|frem og tilbake)` },
  { grunn: "Endring", type: "irregulaer",
    ord: String.raw`endring(?:en|er)?(?!\p{L})|endret|endre på|bytte(?:t)? til|nye? løsning|annen løsning|ombestem|zmian\p{L}+ (?:projektu|rysunk\p{L}+)` },
  { grunn: "Manglende eller feil underlag", type: "medvirkning",
    ord: String.raw`mangle[rt]? (?:tegning|beskrivelse|avklaring|mål(?!\p{L})|underlag|beslutning|svar)|tegning(?:er|ene|en)? (?:mangler|er feil|stemmer ikke)|feil (?:på|i) tegning|uklart? (?:beskrivelse|tegning)|motstrid|vente[rt]? på (?:svar|avklaring|tegning|beslutning)|ikke avklart|brak (?:rysunk|projektu|decyzji|odpowiedzi)` },
  { grunn: "Venting og hindringer", type: "medvirkning",
    ord: String.raw`vent(?:er|et|a|ing|etid|t)(?!\p{L})|stopp(?:et|a)(?!\p{L})|stans(?:et)?(?!\p{L})|kunne ikke (?:starte|fortsette|jobbe|komme)|fikk ikke (?:startet|tilgang|jobbet|levert)|ikke (?:klart|ferdig) (?:for|til) oss|annen entreprenør|(?:rørlegger|elektriker|maler|murer)(?:en)? (?:var |er )?ikke ferdig|ingen tilgang|forsinke(?:t|lse)|czeka(?:nie|ł|łem|li|liśmy|my|m)(?!\p{L})|przestój|opóźnieni|brak dostępu` },
  { grunn: "Uforutsette forhold", type: "annet",
    ord: String.raw`råte|råtten|skjulte? skade|uforutsett|asbest|fuktskade|muggsopp|sopp(?!\p{L})|vannskade|dårligere enn (?:antatt|forventet)|ikke som (?:antatt|forventet)|zgni[lł]|pleśń|azbest` },
  { grunn: "Økte mengder", type: "mengde",
    ord: String.raw`mer enn (?:beskrevet|antatt|i beskrivelsen)|større mengde|flere (?:m2|m²|meter|lm) enn|mengden?e? (?:er )?større` },
  { grunn: "Forsering", type: "forsering",
    ord: String.raw`forser(?:e|ing|t|er)(?!\p{L})|jobbe(?:t)? (?:helg|kveld|overtid)|overtid for å|for å rekke fristen|innhente forsinkelse` },
];
// Uten «lookbehind» i uttrykkene: eldre iPhoner (før iOS 16.4) støtter det ikke, og da ville hele appen stoppet
const REGEX = REGLER.map((r) => new RegExp(String.raw`(^|[^\p{L}\d])(${r.ord})`, "giu"));
/** «Ingen venting», «uten forsinkelser», «ikke noe råte»: det motsatte av et krav */
const NEKTET = /(?:^|[^\p{L}])(?:ingen|ingenting|ikke|uten|verken|bez)\s+(?:noen|noe|mer|flere|store|større)?\s*$/iu;

/** Finn den første regelen som treffer teksten */
export function vurderTekst(tekst: string): { grunn: string; type: SakType; treff: string } | null {
  const t = tekst.replace(/\s+/g, " ").trim();
  if (!t) return null;
  for (const [i, r] of REGLER.entries()) {
    for (const m of t.matchAll(REGEX[i]!)) {
      const fra = m.index + m[1]!.length, treff = m[2]!;
      if (NEKTET.test(t.slice(0, fra)) || /^\s+ikke(?!\p{L})/iu.test(t.slice(fra + treff.length))) continue;
      return { grunn: r.grunn, type: r.type, treff: treff.trim() };
    }
  }
  return null;
}

const dagerMellom = (fra: string, til: string) => Math.round((Date.parse(til) - Date.parse(fra)) / 864e5);
/** Hvor mange dager tilbake appen leter */
export const SE_TILBAKE = 30;

/** Forslagene for kontrakten, mest presserende først. Kilder som allerede er en sak eller er avvist, tas ikke med. */
export function kravForslag(
  k: Pick<NsKontrakt, "id" | "prosjekt_id" | "varsel_dager">,
  x: {
    dagbok: { id: string; prosjekt_id: string; ansatt_id: string; dato: string; tekst: string; hindringer: string }[];
    avvik: { id: string; prosjekt_id: string | null; meldt_av: string; tittel: string; beskrivelse: string; opprettet: string; status?: string }[];
    timer: { id: string; prosjekt_id: string | null; ansatt_id: string; dato: string; beskrivelse: string; sak_id?: string | null }[];
    saker: Pick<NsSak, "kontrakt_id" | "dagbok_id" | "avvik_id">[];
    avvist: { kontrakt_id: string; kilde: ForslagKilde; kilde_id: string }[];
  },
  idag: string,
): KravForslag[] {
  const fra = leggTil(idag, -SE_TILBAKE);
  const brukt = new Set<string>();
  for (const s of x.saker) if (s.kontrakt_id === k.id) { if (s.dagbok_id) brukt.add(`dagbok:${s.dagbok_id}`); if (s.avvik_id) brukt.add(`avvik:${s.avvik_id}`); }
  for (const a of x.avvist) if (a.kontrakt_id === k.id) brukt.add(`${a.kilde}:${a.kilde_id}`);

  const ut: KravForslag[] = [];
  const legg = (kilde: ForslagKilde, kilde_id: string, dato: string, ansatt_id: string | null, tekst: string) => {
    if (dato < fra || dato > idag || brukt.has(`${kilde}:${kilde_id}`)) return;
    const v = vurderTekst(tekst);
    if (!v) return;
    const varsleInnen = leggTil(dato, k.varsel_dager);
    ut.push({ kilde, kilde_id, dato, ansatt_id, ...v, tekst: tekst.trim(), varsleInnen, dagerIgjen: dagerMellom(idag, varsleInnen) });
  };
  for (const d of x.dagbok) if (d.prosjekt_id === k.prosjekt_id)
    legg("dagbok", d.id, d.dato, d.ansatt_id, [d.hindringer, d.tekst].map((s) => s.trim()).filter(Boolean).join("\n"));
  for (const a of x.avvik) if (a.prosjekt_id === k.prosjekt_id)
    legg("avvik", a.id, a.opprettet.slice(0, 10), a.meldt_av, [a.tittel, a.beskrivelse].map((s) => s.trim()).filter(Boolean).join("\n"));
  // Timer: samme tekst samme dag fra flere på laget teller én gang. Timer som alt er ført på en sak, er meldt
  const sett = new Set<string>();
  for (const t of x.timer) {
    if (t.prosjekt_id !== k.prosjekt_id || t.sak_id || !t.beskrivelse.trim()) continue;
    const nokkel = `${t.dato}:${t.beskrivelse.trim().toLowerCase()}`;
    if (sett.has(nokkel)) continue;
    sett.add(nokkel);
    legg("timer", t.id, t.dato, t.ansatt_id, t.beskrivelse);
  }
  return ut.sort((a, b) => a.dagerIgjen - b.dagerIgjen || b.dato.localeCompare(a.dato));
}

/** Det som fylles inn i «Opprett sak» fra forslaget. Teksten går videre til varselbrevet, så den gjentas ikke i beskrivelsen og
 *  får ingen interne merknader. «Oppdaget» er dagen det skjedde (kl. 12 lokal tid), siden varslingsfristen regnes derfra. */
export function sakFraForslag(f: KravForslag): { type: SakType; tittel: string; beskrivelse: string; dagbok_id: string | null; avvik_id: string | null; oppdaget: string } {
  const { tittel, beskrivelse } = delMelding(f.tekst);
  return {
    type: f.type, tittel: tittel || f.grunn, beskrivelse, oppdaget: new Date(`${f.dato}T12:00:00`).toISOString(),
    dagbok_id: f.kilde === "dagbok" ? f.kilde_id : null,
    avvik_id: f.kilde === "avvik" ? f.kilde_id : null,
  };
}
