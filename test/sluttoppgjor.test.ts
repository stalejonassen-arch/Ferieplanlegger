import { readFileSync } from "node:fs";
import { PDFDocument } from "pdf-lib";
import { describe, expect, it } from "vitest";
import { sluttoppgjor } from "../src/lib/sluttoppgjor";
import { lagSluttoppstilling } from "../src/lib/sluttoppstillingPdf";
import type { NsSak, NsVarsel, RegTillegg } from "../src/lib/ns";

const k = { id: "k1", prosjekt_id: "p1", kontraktssum: 1_000_000, overtakelse: "2026-12-01" };
const sak = (id: string, nr: number, status: NsSak["status"], belop: number | null, dager: number | null = null): NsSak =>
  ({ id, nr, kontrakt_id: "k1", prosjekt_id: "p1", type: "irregulaer", tittel: `Sak ${nr}`, oppdaget: "2026-10-01T10:00:00Z", status, beskrivelse: "", meldt_av: null, ansvarlig_id: null, avvik_id: null, dagbok_id: null, belop, dager, opprettet: "2026-10-01T10:00:00Z" });
const varsel = (sak_id: string, type: NsVarsel["type"], retning: NsVarsel["retning"], dato: string, svar_tid: string | null = null): NsVarsel =>
  ({ id: `${sak_id}${type}${dato}`, sak_id, type, retning, sendt: `${dato}T09:00:00Z`, svar_tid, tekst: "", sendt_til: "", lest: null, svar: "", opprettet_av: null, opprettet: `${dato}T09:00:00Z` });
const till = (id: string, status: RegTillegg["status"], pris: number, sak_id: string | null = null): RegTillegg =>
  ({ id, prosjekt_id: "p1", tittel: id, pris, timer: 0, status, sak_id, signert_navn: "", signert_tid: null });

describe("sluttoppgjor", () => {
  const s = sluttoppgjor(k, {
    saker: [sak("s1", 1, "avklart", 50_000, 3), sak("s2", 2, "krav", 80_000, 5), sak("s3", 3, "bestridt", 40_000), sak("s4", 4, "avvist", 20_000), sak("s5", 5, "varslet", null), sak("s6", 6, "lukket", 999)],
    varsler: [varsel("s2", "varsel", "ut", "2026-10-03", "2026-10-10T08:00:00Z"), varsel("s3", "krav", "ut", "2026-10-05"), varsel("s5", "varsel", "ut", "2026-11-01")],
    tillegg: [till("t1", "signert", 30_000, "s2"), till("t2", "fakturert", 10_000), till("t3", "utkast", 5_000), till("t4", "avvist", 7_000)],
    ordrer: [{ prosjekt_id: "p1", kunde_nr: 500, transaksjonstype: 1, ordretype: 1, fakturert: 600_000, kostnad: 0 }],
  });

  it("summerer godkjent, krevd, bestridt og avvist uten å telle tillegg på saker to ganger", () => {
    // Godkjent: sak 1 50 000 + tillegg på sak 2 30 000 + tillegg t2 10 000
    expect(s.godkjent).toBe(90_000);
    // Krevd: rest av sak 2 (80 000 − 30 000) + t3 5 000 + sak 5 uten beløp
    expect(s.krevd).toBe(55_000);
    expect(s.bestridt).toBe(40_000);
    expect(s.avvist).toBe(20_000);
    expect(s.sluttsum).toBe(1_185_000);
    expect(s.fakturert).toBe(600_000);
    expect(s.tilgode).toBe(585_000);
    expect(s.dagerGodkjent).toBe(3);
    expect(s.dagerKrevd).toBe(5);
    expect(s.frist).toBe("2027-02-01");
    expect(s.sendt).toBe(false);
    expect(s.linjer.some((l) => l.tekst.startsWith("Sak 6"))).toBe(false);
  });

  it("beholder godkjente tillegg på lukkede og avviste saker, og på saker som er borte", () => {
    const x = sluttoppgjor(k, { saker: [sak("s1", 1, "lukket", null), sak("s2", 2, "avvist", 40_000)], varsler: [], tillegg: [till("t1", "signert", 30_000, "s1"), till("t2", "signert", 10_000, "s2"), till("t3", "signert", 5_000, "borte")] });
    expect(x.godkjent).toBe(45_000);
    expect(x.avvist).toBe(30_000);
  });

  it("viser historikken på saken og advarer om det som mangler", () => {
    const l2 = s.linjer.find((l) => l.tekst === "Sak 2: Sak 2");
    expect(l2?.historikk).toEqual([{ dato: "2026-10-03", hva: "Varsel sendt" }, { dato: "2026-10-10", hva: "Svar fra byggherren" }]);
    expect(s.advarsler).toContain("Sak 5 har verken beløp eller dager – kravet må tallfestes før sluttoppstillingen.");
    expect(s.advarsler).toContain("Tillegget «t3» er ikke godkjent av byggherren.");
    expect(s.advarsler.some((a) => a.startsWith("Sak 2 er ikke varslet"))).toBe(false);
  });

  it("bruker tillegg som venter på byggherren som krav når saken mangler beløp", () => {
    const x = sluttoppgjor(k, { saker: [sak("s1", 1, "varslet", null)], varsler: [varsel("s1", "varsel", "ut", "2026-10-03")], tillegg: [till("t1", "utkast", 24_500, "s1")] });
    expect(x.krevd).toBe(24_500);
    expect(x.advarsler.some((a) => a.startsWith("Sak 1 har verken"))).toBe(false);
  });

  it("er sendt bare når den er merket sendt (et forbehold på en sak er ikke nok), og uten overtakelse er det ingen frist", () => {
    const x = sluttoppgjor({ ...k, overtakelse: null }, { saker: [sak("s1", 1, "krav", 1000)], varsler: [varsel("s1", "forbehold", "ut", "2026-12-10")], tillegg: [] });
    expect(x.sendt).toBe(false);
    expect(sluttoppgjor({ ...k, sluttoppstilling_sendt: "2027-01-10" }, { saker: [], varsler: [], tillegg: [] }).sendt).toBe(true);
    expect(x.frist).toBeNull();
    expect(x.advarsler.at(-1)).toMatch(/Overtakelsen er ikke registrert/);
  });

  it("lager PDF med forside, oppstilling, varsler og forbehold", async () => {
    const f = (n: string) => new Uint8Array(readFileSync(`public/fonter/${n}`));
    const pdf = await lagSluttoppstilling({
      firma: "Firma AS", prosjekt: "Fasade", byggherre: "Borettslaget", standard: "NS 8405", dato: "20. desember 2026",
      utarbeidetAv: "Ola", utkast: true, s, dagTekst: (iso) => iso,
    }, { R: f("Barlow-Regular.ttf"), B: f("Barlow-SemiBold.ttf"), T: f("BarlowCondensed-ExtraBoldItalic.ttf") });
    const doc = await PDFDocument.load(pdf);
    expect(doc.getPageCount()).toBeGreaterThanOrEqual(2);
    expect(doc.getTitle()).toBe("Sluttoppstilling – Fasade");
  });
});
