import { readFileSync } from "node:fs";
import { describe, expect, it } from "vitest";
import { PDFDocument } from "pdf-lib";
import { lagPersonrapportPdf } from "../src/lib/personrapportPdf";
import { lagSluttrapport } from "../src/lib/sluttrapport";
import { lagBefaringRapport } from "../src/lib/befaringRapport";

const f = (n: string) => new Uint8Array(readFileSync(`public/fonter/${n}`));
const fonter = { R: f("Barlow-Regular.ttf"), B: f("Barlow-SemiBold.ttf"), T: f("BarlowCondensed-ExtraBoldItalic.ttf") };
const logo = { png: new Uint8Array(readFileSync("public/icon-512.png")), plate: true };
const del = (o: number, dg: number) => ({ id: "x", navn: "Vinduer", mnd: { omsetning: o, db: o * dg / 100, dg }, forrige: { omsetning: o, db: 0, dg }, hittil: { omsetning: o, db: 0, dg }, ifjor: { omsetning: 0, db: 0, dg: null } });

describe("rapportene i ny stil", () => {
  it("månedsrapport med timer og salg", async () => {
    const pdf = await lagPersonrapportPdf({ navn: "Ola", periode: "2026-11-01",
      timer: { kunde: 100, ikkeFakturerbart: 0, intern: 20, sum: 120, andelIntern: 16.7, forrige: null, hittil: { sum: 900, andelIntern: 20 }, snittAndelIntern: 22 },
      dg: [del(1000, 30)], totalt: del(5000, 28) }, { firma: "Firma AS", bunn: "Firma AS", logo, fonter, kommentar: "Bra!" });
    const doc = await PDFDocument.load(pdf);
    expect(doc.getPageCount()).toBeGreaterThanOrEqual(2);
    expect(doc.getTitle()).toBe("Månedsrapport november 2026 – Ola");
  });
  it("sluttrapport med diagrammer og logo", async () => {
    const pdf = await lagSluttrapport({ firma: { navn: "Firma AS", linje: "", adresse: "", orgnr: "", tlf: "" }, tittel: "Bad", fag: "Tømrerarbeid", utarbeidetAv: "Ola", dato: "1. desember 2026",
      timerTall: 40, kalkyle: 50, arbeidsdager: 5, timerPerUke: [{ navn: "Uke 48", verdi: 20 }, { navn: "Uke 49", verdi: 20 }], timerPerPerson: [{ navn: "Ola", verdi: 40 }],
      dagbok: [{ dato: "1. des", tekst: "Rev bad" }], tillegg: [], bilder: [], varer: [], vedlegg: [], boligmappa: true, logo }, fonter);
    expect((await PDFDocument.load(pdf)).getPageCount()).toBeGreaterThanOrEqual(2);
  });
  it("befaringsrapport med rom", async () => {
    const pdf = await lagBefaringRapport({ firma: "Firma AS", tittel: "Bad", type: "Befaring før tilbud", info: [["Kunde", "Kari"]], notat: "", overtakelse: false, bilder: [],
      punkter: [{ tekst: "Fukt", svar: "Avvik", svarType: "avvik" }], rom: [{ id: "1", navn: "Bad", lengde: 2.5, bredde: 2, hoyde: 2.3, dorer: [{ antall: 1, b: 0.8, h: 2.1 }], vinduer: [] }] }, fonter);
    expect((await PDFDocument.load(pdf)).getPageCount()).toBeGreaterThanOrEqual(2);
  });
});
