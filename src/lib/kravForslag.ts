// ByggLogg Kontrakt: «Kan gi krav?» – appen leser dagbok, avvik og timebeskrivelser på NS-prosjektet
// og foreslår saker når teksten tyder på noe som kan gi krav på tid eller penger: venting, endringer,
// manglende underlag, arbeid utenfor beskrivelsen, uforutsette forhold eller forsering.
// Det er bare forslag. Prosjektleder avgjør om det blir en sak, og appen avgjør ingen juridiske spørsmål.
import { leggTil, type NsKontrakt, type NsSak, type SakType } from "./ns.ts";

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

type Regel = { grunn: string; type: SakType; ord: RegExp };
/** Reglene, viktigste først. Første regel som treffer bestemmer type og grunn. */
export const REGLER: Regel[] = [
  { grunn: "Arbeid utenfor beskrivelsen", type: "irregulaer",
    ord: /\b(ikke (med )?i (beskrivelsen|kontrakten|tilbudet)|utenfor (beskrivelsen|kontrakten)|ekstraarbeid|(bygge?leder|byggherren?|styret|kunden|tiltakshaver(en)?|arkitekt(en)?|rådgiver(en)?) (ba|bad|vil ha|ønsker|ønsket|sa|krever|krevde|beordret|påla)|ble bedt om|pålegg|ekstra (lekting|arbeid|jobb|beslag|isolasjon|kledning|lag))/i },
  { grunn: "Plunder og heft", type: "plunder_heft",
    ord: /\b(plunder|heft|forstyrr(else|et|elser)|flytte(t)? (stillas|rigg|materialer) (flere ganger|igjen)|måtte vente igjen|mye (venting|frem og tilbake))/i },
  { grunn: "Endring", type: "irregulaer",
    ord: /\b(endring(en|er)?|endret|endre på|bytte(t)? (til|ut)|ny(e)? løsning|annen løsning|ombestem)/i },
  { grunn: "Manglende eller feil underlag", type: "medvirkning",
    ord: /\b(mangle[rt]? (tegning|tegninger|beskrivelse|avklaring|mål|underlag|beslutning|svar)|tegning(er|ene)? (mangler|er feil|stemmer ikke)|feil (på|i) tegning|uklar(t)? (beskrivelse|tegning)|motstrid|venter på (svar|avklaring|tegning|beslutning)|ikke avklart)/i },
  { grunn: "Venting og hindringer", type: "medvirkning",
    ord: /\b(vent(er|et|a|ing|etid)|stopp(et|a)?|stans(et)?|kunne ikke (starte|fortsette|jobbe|komme)|fikk ikke (startet|tilgang|jobbet|levert)|ikke (klart|ferdig) (for oss|til oss)|annen entreprenør|andre (fag|entreprenører)|(rørlegger|elektriker|maler|murer)(en)? (var )?ikke ferdig|stengt|ingen tilgang|forsinke(t|lse))/i },
  { grunn: "Uforutsette forhold", type: "annet",
    ord: /\b(råte|råtten|skjult(e)? skade|uforutsett|asbest|fuktskade|muggsopp|sopp|vannskade|dårligere enn (antatt|forventet)|ikke som (antatt|forventet))/i },
  { grunn: "Økte mengder", type: "mengde",
    ord: /\b(mer enn (beskrevet|antatt|i beskrivelsen)|større mengde|flere (m2|m²|meter|lm) enn|mengden(e)? (er )?større)/i },
  { grunn: "Forsering", type: "forsering",
    ord: /\b(forser(e|ing|t)|jobbe(t)? (helg|kveld|overtid)|overtid for å|ta igjen|for å rekke fristen|innhente forsinkelse)/i },
];

/** Finn den første regelen som treffer teksten */
export function vurderTekst(tekst: string): { grunn: string; type: SakType; treff: string } | null {
  const t = tekst.replace(/\s+/g, " ").trim();
  if (!t) return null;
  for (const r of REGLER) {
    const m = t.match(r.ord);
    if (m) return { grunn: r.grunn, type: r.type, treff: m[0].trim() };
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
    timer: { id: string; prosjekt_id: string | null; ansatt_id: string; dato: string; beskrivelse: string }[];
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
  // Timer: samme tekst samme dag fra flere på laget teller én gang
  const sett = new Set<string>();
  for (const t of x.timer) {
    if (t.prosjekt_id !== k.prosjekt_id || !t.beskrivelse.trim()) continue;
    const nokkel = `${t.dato}:${t.beskrivelse.trim().toLowerCase()}`;
    if (sett.has(nokkel)) continue;
    sett.add(nokkel);
    legg("timer", t.id, t.dato, t.ansatt_id, t.beskrivelse);
  }
  return ut.sort((a, b) => a.dagerIgjen - b.dagerIgjen || b.dato.localeCompare(a.dato));
}

/** Teksten som fylles inn i «Opprett sak» fra forslaget: første linje blir tittel */
/** Saken får «oppdaget» lik dagen det skjedde (kl. 12 lokal tid), siden varslingsfristen regnes derfra. */
export function sakFraForslag(f: KravForslag): { type: SakType; tittel: string; beskrivelse: string; dagbok_id: string | null; avvik_id: string | null; oppdaget: string } {
  const linjer = f.tekst.split("\n").map((s) => s.trim()).filter(Boolean);
  let tittel = linjer[0] ?? f.grunn;
  if (tittel.length > 80) { const i = tittel.lastIndexOf(" ", 77); tittel = `${tittel.slice(0, i > 40 ? i : 77).trimEnd()} …`; }
  const kildeTekst = f.kilde === "dagbok" ? "dagboken" : f.kilde === "avvik" ? "avviket" : "timeføringen";
  return {
    type: f.type, tittel, oppdaget: new Date(`${f.dato}T12:00:00`).toISOString(),
    beskrivelse: `${f.tekst}\n\n(Fra ${kildeTekst} ${f.dato}.)`,
    dagbok_id: f.kilde === "dagbok" ? f.kilde_id : null,
    avvik_id: f.kilde === "avvik" ? f.kilde_id : null,
  };
}
