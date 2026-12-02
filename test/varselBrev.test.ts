import { describe, it, expect } from "vitest";
import { readFileSync } from "node:fs";
import { PDFDocument } from "pdf-lib";
import { brevDato, brevFilnavn, brevOverskrift, NS_TILLEGG_STATUS, varselUtkast, type UtkastGrunnlag } from "../src/lib/ns";
import { lagVarselBrev, type VarselBrevData } from "../src/lib/varselBrev";

const g = (x: Partial<UtkastGrunnlag> = {}): UtkastGrunnlag => ({
  standard: "8405", prosjekt: "Ny fasade og balkonger, Blomstergata 3", oppdaget: "12. november 2026",
  tittel: "Manglende tegninger balkong.", beskrivelse: "Detaljtegninger for innfesting mangler, montasje står.", type: "medvirkning",
  ...x,
});

describe("utkast til varsel, krav og forbehold", () => {
  it("varselet følger den godkjente malen, med punkthenvisning", () => {
    expect(varselUtkast("varsel", g())).toBe(
      "Vi viser til kontrakt NS 8405 for Ny fasade og balkonger, Blomstergata 3.\n\n" +
      "Den 12. november 2026 ble vi kjent med følgende forhold: Manglende tegninger balkong.\n" +
      "Detaljtegninger for innfesting mangler, montasje står.\n\n" +
      "Vi varsler med dette om forholdet etter NS 8405 pkt. 21.1, og tar forbehold om krav på fristforlengelse og vederlagsjustering. Krav med spesifikasjon ettersendes.",
    );
  });
  it("uten kontrollert punkt står bare standarden, og tom beskrivelse gir ingen tom linje", () => {
    const t = varselUtkast("varsel", g({ type: "irregulaer", beskrivelse: "" }));
    expect(t).toContain("etter NS 8405, og tar forbehold");
    expect(t).not.toContain("pkt.");
    expect(t).toContain("forhold: Manglende tegninger balkong.\n\nVi varsler");
  });
  it("kravet tar med beløp og dager fra saken, og viser til varselet", () => {
    const t = varselUtkast("krav", g({ belop: 24500, dager: 1, varslet: "13. november 2026" }));
    expect(t).toContain("Vi viser til vårt varsel av 13. november 2026 om følgende forhold: Manglende tegninger balkong.");
    expect(t).toMatch(/krav etter NS 8405 pkt\. 21\.1:\n- vederlagsjustering på kr 24\s500 eks\. mva\n- fristforlengelse på 1 dag$/m);
    expect(t).toContain("Spesifikasjon og grunnlag for kravet følger vedlagt.");
  });
  it("krav uten beløp og dager får plass å fylle inn, og uten varsel beskrives forholdet", () => {
    const t = varselUtkast("krav", g());
    expect(t).toContain("kr [beløp] eks. mva");
    expect(t).toContain("[antall] dager");
    expect(t).toContain("Den 12. november 2026 ble vi kjent med");
  });
  it("forbeholdet tar forbehold uten å fremme krav", () => {
    const t = varselUtkast("forbehold", g());
    expect(t).toContain("Vi tar med dette forbehold om krav på fristforlengelse og vederlagsjustering.");
    expect(t).not.toContain("fremmer");
  });
  it("dato i brevet med hele månedsnavnet", () => {
    expect(brevDato("2026-11-29")).toBe("29. november 2026");
    expect(brevDato("2027-01-05T12:00:00Z")).toBe("5. januar 2027");
  });
  it("overskrift og filnavn", () => {
    expect(brevOverskrift("varsel", "8405", "endring")).toBe("Varsel etter NS 8405 pkt. 22.1");
    expect(brevOverskrift("krav", "8406", "medvirkning")).toBe("Krav etter NS 8406");
    expect(brevFilnavn("varsel", 3, "Blomstergata 3/B: fasade", "2026-12-02")).toBe("Varsel sak 3 - Blomstergata 3-B- fasade - 2026-12-02.pdf");
  });
  it("tillegg som venter på byggherren heter «Venter på godkjenning»", () => {
    expect(NS_TILLEGG_STATUS.utkast).toBe("Venter på godkjenning");
  });
});

const fonter = {
  R: new Uint8Array(readFileSync("public/fonter/Barlow-Regular.ttf")),
  B: new Uint8Array(readFileSync("public/fonter/Barlow-SemiBold.ttf")),
};
const png = Uint8Array.from(Buffer.from("iVBORw0KGgoAAAANSUhEUgAAAAIAAAACCAIAAAD91JpzAAAAEklEQVR4nGP4z8DAwMDAxMDAAAAWAgMBY8kD4AAAAABJRU5ErkJggg==", "base64"));
const brev = (x: Partial<VarselBrevData> = {}): VarselBrevData => ({
  firma: { navn: "Demo Bygg AS", linje: "Tømrer · Rehabilitering · Tilbygg", adresse: "Eksempelvegen 1, 6005 Ålesund", orgnr: "999 999 999", tlf: "70 00 00 00" },
  mottaker: { navn: "Kari Byggherre", epost: "kari@byggherre.no" },
  dato: "2. desember 2026",
  vedr: "Ny fasade og balkonger, Blomstergata 3 – sak 3: Manglende tegninger balkong",
  overskrift: "Varsel etter NS 8405 pkt. 21.1",
  tekst: varselUtkast("varsel", g()),
  avsender: { navn: "Lars Berg", epost: "lars@demobygg.no" },
  utkast: true,
  ...x,
});

describe("varselbrev (PDF)", () => {
  it("lager ett A4-brev med tittel og firma", async () => {
    const pdf = await PDFDocument.load(await lagVarselBrev(brev(), fonter));
    expect(pdf.getPageCount()).toBe(1);
    expect(pdf.getTitle()).toBe("Varsel etter NS 8405 pkt. 21.1 – Ny fasade og balkonger, Blomstergata 3 – sak 3: Manglende tegninger balkong");
    expect(pdf.getAuthor()).toBe("Demo Bygg AS");
  });
  it("tar med logo og firmafarger, og et sendt varsel", async () => {
    const ut = await lagVarselBrev(brev({ logo: { png, plate: true }, utkast: false, sendt: "Sendt 2. desember 2026 til kari@byggherre.no." }), fonter);
    expect((await PDFDocument.load(ut)).getPageCount()).toBe(1);
  });
  it("lang tekst går over flere sider", async () => {
    const tekst = Array.from({ length: 80 }, (_, i) => `Avsnitt ${i + 1}: æøå ÆØÅ – Łukasz og Piotr ventet på tegninger hele formiddagen.`).join("\n");
    const pdf = await PDFDocument.load(await lagVarselBrev(brev({ tekst }), fonter));
    expect(pdf.getPageCount()).toBeGreaterThan(1);
  });
});
