import { readFileSync } from "node:fs";
import { PDFDocument } from "pdf-lib";
import { describe, expect, it } from "vitest";
import type { NsSak, NsVarsel } from "../src/lib/ns";
import { sakdok } from "../src/lib/sakdok";
import { lagSakdok } from "../src/lib/sakdokPdf";

const s: NsSak = { id: "s1", nr: 1, kontrakt_id: "k1", prosjekt_id: "p1", type: "irregulaer", tittel: "Dobbel lekting", beskrivelse: "Står ikke i beskrivelsen.", oppdaget: "2027-01-02T10:00:00Z", status: "varslet", meldt_av: null, ansvarlig_id: null, avvik_id: null, dagbok_id: null, belop: null, dager: null, opprettet: "2027-01-02T10:00:00Z" };
const v = (id: string, sendt: string | null): NsVarsel => ({ id, sak_id: "s1", retning: "ut", type: "varsel", tekst: "Vi varsler.", sendt, sendt_til: "eva@demo.no", lest: null, svar: "", svar_tid: null, opprettet_av: null, opprettet: "2027-01-03T10:00:00Z" });
const t = (dato: string, timer: number, sak_id: string | null) => ({ dato, timer, sak_id, ansatt_id: "a", beskrivelse: "Lekting" });
const b = (id: string, dato: string, prosjekt_id = "p1") => ({ id, dato, prosjekt_id, ansatt_id: "a", vaer: "Sol", tekst: "Lektet", hindringer: "" });
const x = { varsler: [v("u", null), v("v1", "2027-01-03T10:00:00Z")], timer: [t("2027-01-05", 4.5, "s1"), t("2027-01-04", 3, "s1"), t("2027-01-04", 8, null)],
  dagbok: [b("d1", "2027-01-04"), b("d2", "2027-01-20"), b("d3", "2027-01-04", "p2")], avvik: [], tillegg: [], antallBilder: 0 };

describe("sakdok", () => {
  it("samler bare det som gjelder saken, i rekkefølge, og ikke utkast", () => {
    const d = sakdok(s, x);
    expect(d.varsler.map((y) => y.id)).toEqual(["v1"]);
    expect(d.timer.map((y) => y.dato)).toEqual(["2027-01-04", "2027-01-05"]);
    expect(d.sumTimer).toBe(7.5);
    expect(d.dagbok.map((y) => y.id)).toEqual(["d1"]);
  });
  it("sier hva som mangler", () => {
    expect(sakdok(s, x).mangler).toEqual(["Kravet er ikke tallfestet, verken i kroner eller dager.", "Ingen bilder er knyttet til saken."]);
    expect(sakdok({ ...s, belop: 1000 }, { ...x, varsler: [], antallBilder: 2 }).mangler).toEqual(["Ingen skriftlig varsling er registrert som sendt."]);
  });
  it("lager PDF", async () => {
    const f = (n: string) => new Uint8Array(readFileSync(`public/fonter/${n}`));
    const pdf = await lagSakdok({ firma: "Firma AS", bunn: "Firma AS", prosjekt: "Fasade", motpart: "byggherren", motpartNavn: "Borettslaget", standard: "8405", standardNavn: "NS 8405", s, dok: sakdok(s, x), dato: "6. januar 2027", utarbeidetAv: "Ola", navn: () => "Ola", dag: (i) => i, bilder: [] },
      { R: f("Barlow-Regular.ttf"), B: f("Barlow-SemiBold.ttf"), T: f("BarlowCondensed-ExtraBoldItalic.ttf") });
    const doc = await PDFDocument.load(pdf);
    expect(doc.getTitle()).toBe("Sak 1 – Dobbel lekting");
    expect(doc.getPageCount()).toBeGreaterThanOrEqual(2);
  });
});
