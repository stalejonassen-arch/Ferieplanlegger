// ByggLogg Kontrakt: porteføljen i kroner for daglig leder. Én rad per NS-kontrakt med kontraktsverdi,
// fakturert, hva som gjenstår, penger i spill og mulig dagmulkt, og summen for hele bedriften.
// Tallene kommer fra samme regnestykke som «Penger og prognose» på hvert prosjekt (kontraktOkonomi).
// Bedriftene holdes adskilt av databasen (RLS). I tillegg tas en kontrakt bare med når prosjektet
// er blant prosjektene som er lastet, så en kontrakt uten synlig prosjekt telles aldri med.
// Filen importeres også av Deno, så importene må ha filendelse og ingen avhengigheter.
import { dagmulkt, leggTil, type NsKontrakt, type NsSak, type RegTillegg, type Standard } from "./ns.ts";
import { kontraktOkonomi, type OkonomiOrdre, type OkonomiTime } from "./kontraktOkonomi.ts";
import type { Fremdrift } from "./prognose.ts";

export type PfProsjekt = { id: string; navn: string; aktiv: boolean; estimert_timer: number | null; visma_kalkyle_timer?: number | null };

export type PortefoljeRad = {
  kontrakt_id: string;
  prosjekt_id: string;
  prosjekt: string;
  standard: Standard;
  aktiv: boolean;
  kontraktsverdi: number | null;
  fakturert: number;
  gjenstar: number | null;
  andelFakturert: number | null;
  /** Tillegg som venter på byggherren + åpne krav */
  iSpill: number;
  /** Godkjente tillegg som ikke er fakturert */
  ikkeFakturert: number;
  /** Dagmulkt hvis forsinkelsen er vår: påløpt når sluttfristen er passert, ellers etter prognosen */
  dagmulkt: number | null;
  dagmulktKilde: "passert" | "prognose" | null;
  /** Antall viktige signaler (rødt) på prosjektet */
  viktige: number;
};

export type Portefolje = {
  rader: PortefoljeRad[];
  sum: { kontraktsverdi: number; fakturert: number; gjenstar: number; iSpill: number; ikkeFakturert: number; dagmulkt: number };
  /** Kontrakter uten kontraktssum: de er med i radene, men ikke i kontraktsverdi og gjenstår */
  utenSum: number;
};

/** Kalkyle som i timer.ts (0 = ingen arbeidstimer, ellers ByggLogg før Visma) */
const kalk = (p: PfProsjekt): number | null =>
  p.estimert_timer != null && Number(p.estimert_timer) === 0 ? 0
    : p.estimert_timer ? Number(p.estimert_timer) : p.visma_kalkyle_timer ? Number(p.visma_kalkyle_timer) : null;

export function portefolje(x: {
  kontrakter: NsKontrakt[]; saker: NsSak[]; prosjekter: PfProsjekt[];
  tillegg: (RegTillegg & { opprettet?: string })[]; timer: OkonomiTime[];
  ordrer?: OkonomiOrdre[]; egetKundenr?: number | null; fremdrift?: Fremdrift[]; timepris?: number | null;
  /** Ta med avsluttede prosjekter og overtatte kontrakter */
  alle?: boolean;
}, idag: string): Portefolje {
  const rader: PortefoljeRad[] = [];
  for (const k of x.kontrakter) {
    const p = x.prosjekter.find((y) => y.id === k.prosjekt_id);
    if (!p) continue;
    const aktiv = p.aktiv && !k.overtakelse;
    if (!aktiv && !x.alle) continue;
    const saker = x.saker.filter((s) => s.kontrakt_id === k.id);
    const o = kontraktOkonomi(k, { prosjekt: p, saker, tillegg: x.tillegg, timer: x.timer, ordrer: x.ordrer, egetKundenr: x.egetKundenr, kalkyle: kalk(p), fremdrift: x.fremdrift, timepris: x.timepris }, idag);
    // Sluttfristen flyttes med godkjent fristforlengelse, som i kontraktOkonomi
    const frist = k.sluttfrist ? leggTil(k.sluttfrist, saker.filter((s) => s.status === "avklart").reduce((n, s) => n + (s.dager ?? 0), 0)) : null;
    let dm: number | null = null;
    let dmKilde: PortefoljeRad["dagmulktKilde"] = null;
    if (aktiv && frist && frist < idag) {
      const d = dagmulkt(k, frist, idag);
      if (d && d.sum > 0) { dm = d.sum; dmKilde = "passert"; }
    } else if (aktiv && o.prognose?.dagmulkt) {
      dm = o.prognose.dagmulkt; dmKilde = "prognose";
    }
    rader.push({
      kontrakt_id: k.id, prosjekt_id: p.id, prosjekt: p.navn, standard: k.standard, aktiv,
      kontraktsverdi: o.kontraktsverdi, fakturert: o.fakturert, gjenstar: o.gjenstar, andelFakturert: o.andelFakturert,
      iSpill: o.iSpill, ikkeFakturert: o.ikkeFakturerteTillegg, dagmulkt: dm, dagmulktKilde: dmKilde,
      viktige: o.signaler.filter((s) => s.niva === "hoy").length,
    });
  }
  // Mest penger i spill og mulig dagmulkt først, så største gjenstående
  rader.sort((a, b) => (b.iSpill + (b.dagmulkt ?? 0)) - (a.iSpill + (a.dagmulkt ?? 0)) || (b.gjenstar ?? 0) - (a.gjenstar ?? 0) || a.prosjekt.localeCompare(b.prosjekt, "nb"));
  const s = (f: (r: PortefoljeRad) => number | null) => rader.reduce((n, r) => n + (f(r) ?? 0), 0);
  return {
    rader,
    sum: {
      kontraktsverdi: s((r) => r.kontraktsverdi), fakturert: s((r) => r.fakturert), gjenstar: s((r) => r.gjenstar),
      iSpill: s((r) => r.iSpill), ikkeFakturert: s((r) => r.ikkeFakturert), dagmulkt: s((r) => r.dagmulkt),
    },
    utenSum: rader.filter((r) => r.kontraktsverdi == null).length,
  };
}

/** Porteføljen som CSV for Excel (semikolon og BOM, som endringsregisteret) */
export function portefoljeCsv(pf: Portefolje, firma: string, idag: string): string {
  const tall = (n: number | null) => (n == null ? "" : String(Math.round(n)));
  const felt = (v: string) => (/[";\n]/.test(v) ? `"${v.replace(/"/g, '""')}"` : v);
  const linjer = [
    [`Portefølje NS-kontrakter – ${firma}`],
    [`Per ${idag}. Beløp eks. mva. Dagmulkt med mva.`],
    [],
    ["Prosjekt", "Standard", "Status", "Kontraktsverdi", "Fakturert", "Gjenstår", "I spill", "Godkjent, ikke fakturert", "Mulig dagmulkt"],
    ...pf.rader.map((r) => [r.prosjekt, `NS ${r.standard}`, r.aktiv ? "Pågår" : "Avsluttet", tall(r.kontraktsverdi), tall(r.fakturert), tall(r.gjenstar), tall(r.iSpill), tall(r.ikkeFakturert), tall(r.dagmulkt)]),
    ["Sum", "", "", tall(pf.sum.kontraktsverdi), tall(pf.sum.fakturert), tall(pf.sum.gjenstar), tall(pf.sum.iSpill), tall(pf.sum.ikkeFakturert), tall(pf.sum.dagmulkt)],
  ];
  return "\uFEFF" + linjer.map((l) => l.map((v) => felt(String(v))).join(";")).join("\r\n");
}
