// ByggLogg Kontrakt: «Gjør dette nå» øverst på Kontrakt-siden (leder og prosjektleder).
// Samler fristene som haster, forslagene fra «Kan gi krav?» og de viktigste signalene i én liste på vanlig norsk.
// Fristene kommer fra fristmotoren i ns.ts. Her blir de bare sagt enklere og sortert – ingen nye regler.
import { kortDato } from "./ferie.ts";
import { leggTil, motpart, niva, type Frist, type Niva, type Standard } from "./ns.ts";
import type { Signal } from "./kontraktOkonomi.ts";

export type Gjoremal = {
  id: string;
  tittel: string;
  hvorfor: string;
  niva: Exclude<Niva, "ok">;
  /** null = ingen dato (signal) */
  dato: string | null;
  knapp: string;
  mal: { sak: string } | { fane: "forslag" | "okonomi" | "moter" | "ue" | "kontrakt" };
};

const UKEDAG = ["søndag", "mandag", "tirsdag", "onsdag", "torsdag", "fredag", "lørdag"];

/** «I dag», «Innen i morgen», «Innen mandag 4. jan.» eller «Skulle vært gjort 22. des.» */
export function naarTekst(dato: string, idag: string): string {
  if (dato < idag) return `Skulle vært gjort ${kortDato(dato)}`;
  if (dato === idag) return "I dag";
  if (dato === leggTil(idag, 1)) return "Innen i morgen";
  return `Innen ${UKEDAG[new Date(`${dato}T12:00:00Z`).getUTCDay()]} ${kortDato(dato)}`;
}

function fraFrist(f: Frist, standard: Standard, tittel: string): Pick<Gjoremal, "tittel" | "hvorfor" | "knapp"> {
  const mp = motpart(standard);
  const over = f.niva === "over";
  switch (f.slag) {
    case "varsle": return { tittel: `Varsle ${mp} om «${tittel}»`, knapp: "Skriv varsel",
      hvorfor: over ? "Fristen er gått ut. Varsle med en gang." : f.preklusiv ? "Kravet kan gå tapt hvis fristen ikke holdes." : "Jo før dere varsler, jo sterkere står kravet." };
    case "krav": return { tittel: `Send krav med beløp og dager for «${tittel}»`, knapp: "Åpne saken", hvorfor: "Kravet er ikke sendt med beløp og dager ennå." };
    case "svar": return { tittel: `Ta stilling til svaret på «${tittel}»`, knapp: "Les svaret", hvorfor: `Svaret fra ${mp} er kommet. Avklar saken eller send nytt brev.` };
    case "purring": return { tittel: `Etterlys svar på «${tittel}»`, knapp: "Åpne saken", hvorfor: `Dere har ikke fått svar fra ${mp}.` };
    case "soksmaal": return { tittel: `Frist for søksmål: «${tittel}»`, knapp: "Åpne saken", hvorfor: "Dere er ikke enige om kravet. Snakk med advokat." };
    case "referat": return { tittel: f.hva, knapp: "Se møtet", hvorfor: over ? "Fristen er gått ut. Les referatet og si fra med en gang hvis noe er feil." : "Står det noe feil i referatet, må dere si fra før fristen." };
    case "sluttoppstilling": return { tittel: "Send sluttoppstillingen", knapp: "Se sluttoppgjøret", hvorfor: "Krav som ikke er med, kan gå tapt." };
    case "regning": return { tittel: `Send ukeoppgaven for uke ${f.uke}: «${tittel}»`, knapp: "Lag ukeoppgaven", hvorfor: over ? "Den skulle vært sendt. Uten ukeoppgaver kan dere få mindre betalt for regningsarbeidet." : `Regningsarbeid skal dokumenteres til ${mp} hver uke.` };
    case "regningsvar": return { tittel: `Svar på innsigelsen mot uke ${f.uke}: «${tittel}»`, knapp: "Åpne saken", hvorfor: `Innvendingene fra ${mp} må besvares eller avklares.` };
    case "uesvar": return { tittel: f.hva, knapp: "Se kravet", hvorfor: over ? "Fristen er gått ut. Svar skriftlig med en gang." : f.preklusiv ? "Svarer dere for sent, kan dere miste retten til å protestere." : "Svar skriftlig, så dere ikke blir bundet av å tie." };
    case "uevidere": return { tittel: f.hva, knapp: "Se kravet", hvorfor: `Skyldes det ${mp}, må dere varsle i tide for å få det dekket.` };
    default: return { tittel: f.hva, knapp: "Se kontrakten", hvorfor: "Frist i kontrakten." };
  }
}

export function gjorNaa(x: {
  standard: Standard;
  frister: Frist[];
  saker: { id: string; tittel: string }[];
  forslag: { varsleInnen: string }[];
  signaler: Signal[];
}, idag: string): Gjoremal[] {
  const ut: (Gjoremal & { tap: boolean })[] = [];
  for (const f of x.frister) {
    if (f.niva === "ok") continue;
    ut.push({
      id: `${f.slag}:${f.sak_id ?? f.mote_id ?? f.hva}${f.uke ? `:${f.dato}` : ""}`, ...fraFrist(f, x.standard, x.saker.find((s) => s.id === f.sak_id)?.tittel ?? ""),
      niva: f.niva, dato: f.dato, tap: f.preklusiv,
      mal: f.sak_id ? { sak: f.sak_id } : { fane: f.slag === "sluttoppstilling" ? "okonomi" : f.slag === "referat" ? "moter" : f.slag === "uesvar" || f.slag === "uevidere" ? "ue" : "kontrakt" },
    });
  }
  if (x.forslag.length) {
    const dato = x.forslag.map((f) => f.varsleInnen).sort()[0]!;
    const n = niva(dato, idag);
    ut.push({
      id: "forslag", tittel: x.forslag.length === 1 ? "Vurder 1 hendelse som kan gi krav" : `Vurder ${x.forslag.length} hendelser som kan gi krav`,
      hvorfor: "Appen fant dette i dagbok, avvik og timer. Det er ikke meldt som sak ennå.",
      niva: n === "ok" ? "snart" : n, dato, tap: true, knapp: "Se forslagene", mal: { fane: "forslag" },
    });
  }
  // Viktige signaler, men ikke om en sak som alt står på lista
  const medSak = new Set(ut.flatMap((g) => ("sak" in g.mal ? [g.mal.sak] : [])));
  for (const s of x.signaler) {
    if (s.niva !== "hoy" || (s.sak_id && medSak.has(s.sak_id))) continue;
    ut.push({ id: `signal:${s.hva}`, tittel: s.hva, hvorfor: s.detalj ?? "", niva: "snart", dato: null, tap: false,
      knapp: s.sak_id ? "Åpne saken" : "Se tallene", mal: s.sak_id ? { sak: s.sak_id } : { fane: "okonomi" } });
  }
  // Det som kan gi tapt krav først, så det som haster mest. Signaler uten dato sist.
  const rang = { over: 0, idag: 1, snart: 2 };
  return ut
    .sort((a, b) => Number(a.dato === null) - Number(b.dato === null) || Number(b.tap) - Number(a.tap) || rang[a.niva] - rang[b.niva] || (a.dato ?? "").localeCompare(b.dato ?? ""))
    .map(({ tap: _tap, ...g }) => g);
}
