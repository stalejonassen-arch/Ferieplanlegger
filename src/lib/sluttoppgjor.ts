// ByggLogg Kontrakt: sluttoppgjør. Samler alt som skal med i sluttoppstillingen på én kontrakt:
// kontraktssum, godkjente tillegg, krav som står åpne, avviste krav, fristforlengelse, hva som er fakturert
// og hva som står igjen å fakturere – med varslene og svarene på hver sak, og advarsler om det som mangler.
// Appen avgjør ingen juridiske spørsmål: den holder orden på tallene og dokumentasjonen.
import { leggTilMnd, mot, type NsKontrakt, type Standard, type NsSak, type NsVarsel, type RegTillegg } from "./ns.ts";
import type { OkonomiOrdre } from "./kontraktOkonomi.ts";

export type LinjeStatus = "godkjent" | "krevd" | "bestridt" | "avvist";
export type SluttLinje = {
  /** Saken linjen gjelder (tillegg uten sak har ingen) */
  sak?: { id: string; nr: number; tittel: string; type: NsSak["type"]; status: NsSak["status"] };
  tekst: string;
  status: LinjeStatus;
  belop: number | null;
  dager: number | null;
  /** Varsler og svar på saken, eldste først: «2.12. Varsel sendt», «9.12. Svar fra byggherren» */
  historikk: { dato: string; hva: string }[];
};
export type Sluttoppgjor = {
  kontraktssum: number | null;
  godkjent: number;
  krevd: number;
  bestridt: number;
  avvist: number;
  /** Kontraktssum + godkjent + krevd + bestridt: det vi krever i sluttoppstillingen */
  sluttsum: number | null;
  fakturert: number;
  /** Sluttsum minus fakturert */
  tilgode: number | null;
  dagerKrevd: number;
  dagerGodkjent: number;
  linjer: SluttLinje[];
  /** Siste dag for å sende sluttoppstillingen (2 måneder etter overtakelse), når overtakelsen er registrert */
  frist: string | null;
  sendt: boolean;
  advarsler: string[];
};

const VTYPE: Record<string, string> = { varsel: "Varsel", krav: "Krav", forbehold: "Forbehold", svar: "Svar", innsigelse: "Innsigelse" };
const sakStatus = (s: NsSak["status"]): LinjeStatus | null =>
  s === "avklart" ? "godkjent" : s === "avvist" ? "avvist" : s === "bestridt" ? "bestridt" : s === "lukket" ? null : "krevd";

export function sluttoppgjor(
  k: Pick<NsKontrakt, "id" | "prosjekt_id" | "kontraktssum" | "overtakelse" | "sluttoppstilling_sendt" | "fakturert_hittil"> & { standard?: Standard },
  x: { saker: NsSak[]; varsler: NsVarsel[]; tillegg: RegTillegg[]; ordrer?: OkonomiOrdre[]; egetKundenr?: number | null },
): Sluttoppgjor {
  const saker = x.saker.filter((s) => s.kontrakt_id === k.id).sort((a, b) => a.nr - b.nr);
  const tl = x.tillegg.filter((t) => t.prosjekt_id === k.prosjekt_id);
  const pris = (t: RegTillegg) => t.pris ?? 0;
  const godkjentT = (t: RegTillegg) => t.status === "signert" || t.status === "fakturert";
  const linjer: SluttLinje[] = [];
  const advarsler: string[] = [];

  for (const s of saker) {
    const st = sakStatus(s.status);
    const v = x.varsler.filter((y) => y.sak_id === s.id);
    const historikk: SluttLinje["historikk"] = [];
    for (const y of v) {
      if (y.retning === "ut" && y.sendt) historikk.push({ dato: y.sendt.slice(0, 10), hva: `${VTYPE[y.type] ?? y.type} sendt` });
      if (y.retning === "inn") historikk.push({ dato: (y.sendt ?? y.opprettet).slice(0, 10), hva: `${VTYPE[y.type] ?? y.type} fra byggherren` });
      if (y.svar_tid) historikk.push({ dato: y.svar_tid.slice(0, 10), hva: y.retning === "ut" ? "Svar fra byggherren" : "Vårt svar" });
    }
    historikk.sort((a, b) => a.dato.localeCompare(b.dato));
    const sakTillegg = tl.filter((t) => t.sak_id === s.id);
    const godkjentPaSak = sakTillegg.filter(godkjentT).reduce((n, t) => n + pris(t), 0);
    const info = { id: s.id, nr: s.nr, tittel: s.tittel, type: s.type, status: s.status };
    // Godkjent tillegg på saken teller som godkjent; resten av kravet står som krevd/bestridt
    if (godkjentPaSak > 0) linjer.push({ sak: info, tekst: `Sak ${s.nr}: ${s.tittel}`, status: "godkjent", belop: godkjentPaSak, dager: st === "godkjent" ? s.dager : null, historikk });
    if (!st) continue; // lukket sak: bare det som er godkjent, er med
    // Uten beløp på saken: tillegg på saken som venter på byggherren er kravet
    const venter = sakTillegg.filter((t) => t.status === "utkast").reduce((n, t) => n + pris(t), 0);
    const rest = s.belop != null ? s.belop - godkjentPaSak : venter > 0 ? venter : null;
    if (st === "godkjent") {
      if (!godkjentPaSak) linjer.push({ sak: info, tekst: `Sak ${s.nr}: ${s.tittel}`, status: "godkjent", belop: s.belop, dager: s.dager, historikk });
    } else if (rest == null || rest > 0 || (s.dager ?? 0) > 0 || !godkjentPaSak) {
      linjer.push({ sak: info, tekst: `Sak ${s.nr}: ${s.tittel}${godkjentPaSak ? " (rest)" : ""}`, status: st, belop: rest != null ? Math.max(0, rest) : null, dager: s.dager, historikk: godkjentPaSak ? [] : historikk });
    }
    if (st !== "avvist" && st !== "godkjent") {
      if (s.belop == null && !venter && !(s.dager ?? 0)) advarsler.push(`Sak ${s.nr} har verken beløp eller dager – kravet må tallfestes før sluttoppstillingen.`);
      if (!v.some((y) => y.retning === "ut" && y.sendt)) advarsler.push(`Sak ${s.nr} er ikke varslet byggherren skriftlig.`);
    }
  }
  // Tillegg uten sak
  for (const t of tl.filter((t) => (!t.sak_id || !saker.some((s) => s.id === t.sak_id)) && t.status !== "avvist")) {
    linjer.push({ tekst: `Tillegg: ${t.tittel}`, status: godkjentT(t) ? "godkjent" : "krevd", belop: t.pris, dager: null, historikk: [] });
    if (t.status === "utkast") advarsler.push(`Tillegget «${t.tittel}» er ikke godkjent av byggherren.`);
  }

  const sum = (st: LinjeStatus) => linjer.filter((l) => l.status === st).reduce((n, l) => n + (l.belop ?? 0), 0);
  const godkjent = sum("godkjent"), krevd = sum("krevd"), bestridt = sum("bestridt"), avvist = sum("avvist");
  const ordrer = (x.ordrer ?? []).filter((o) => o.prosjekt_id === k.prosjekt_id && o.transaksjonstype === 1 && o.ordretype !== 5 && (x.egetKundenr == null || o.kunde_nr !== x.egetKundenr));
  const fakturert = ordrer.length ? ordrer.reduce((n, o) => n + o.fakturert, 0) : k.fakturert_hittil != null ? k.fakturert_hittil : tl.filter((t) => t.status === "fakturert").reduce((n, t) => n + pris(t), 0);
  const sluttsum = k.kontraktssum != null ? k.kontraktssum + godkjent + krevd + bestridt : null;
  const dagerKrevd = linjer.filter((l) => l.status === "krevd" || l.status === "bestridt").reduce((n, l) => n + (l.dager ?? 0), 0);
  const dagerGodkjent = linjer.filter((l) => l.status === "godkjent").reduce((n, l) => n + (l.dager ?? 0), 0);
  const sendt = !!k.sluttoppstilling_sendt;
  if (k.kontraktssum == null) advarsler.unshift("Kontraktssummen mangler – legg den inn på kontrakten.");
  if (k.kontraktssum != null && !ordrer.length && k.fakturert_hittil == null) advarsler.push("Fakturert beløp er ikke registrert, så «til gode» kan være for høyt. Legg inn fakturert til nå på kontrakten.");
  if (!k.overtakelse) advarsler.push("Overtakelsen er ikke registrert. Fristen for sluttoppstillingen regnes fra overtakelsen.");

  // NS 8415–8417: motparten er hovedentreprenøren
  const m = (t: string) => mot(t, k.standard);
  return {
    kontraktssum: k.kontraktssum, godkjent, krevd, bestridt, avvist, sluttsum, fakturert,
    tilgode: sluttsum != null ? sluttsum - fakturert : null, dagerKrevd, dagerGodkjent,
    linjer: linjer.map((l) => ({ ...l, historikk: l.historikk.map((h) => ({ ...h, hva: m(h.hva) })) })),
    frist: k.overtakelse ? leggTilMnd(k.overtakelse, 2) : null, sendt, advarsler: advarsler.map(m),
  };
}
