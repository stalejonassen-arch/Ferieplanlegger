import { describe, expect, it } from "vitest";
import { portefolje, portefoljeCsv } from "../src/lib/portefolje";
import type { NsKontrakt, NsSak, RegTillegg } from "../src/lib/ns";

const idag = "2027-01-04";
const kontrakt = (id: string, prosjekt_id: string, x: Partial<NsKontrakt> = {}): NsKontrakt => ({
  id, prosjekt_id, standard: "8405", byggherre: "BH", kontraktsdato: "2026-10-01", oppstart: "2026-10-05", sluttfrist: "2027-06-01",
  dagmulkt_promille: 1, kontraktssum: 1_000_000, varsel_dager: 5, overtakelse: null, notat: "", opprettet_av: null, fakturert_hittil: null, ...x,
} as NsKontrakt);
const sak = (id: string, kontrakt_id: string, prosjekt_id: string, x: Partial<NsSak> = {}): NsSak =>
  ({ id, nr: 1, kontrakt_id, prosjekt_id, type: "irregulaer", tittel: "Sak", oppdaget: "2026-12-01T10:00:00Z", status: "varslet", beskrivelse: "", meldt_av: null, ansvarlig_id: null, avvik_id: null, dagbok_id: null, belop: null, dager: null, opprettet: "2026-12-01T10:00:00Z", ...x });
const tillegg = (id: string, prosjekt_id: string, status: RegTillegg["status"], pris: number): RegTillegg =>
  ({ id, prosjekt_id, tittel: `Tillegg ${id}`, status, pris, timer: null, sak_id: null, signert_tid: null, signert_navn: "", bh_ref: null } as unknown as RegTillegg);
const prosjekter = [
  { id: "p1", navn: "Fasade Blomstergata", aktiv: true, estimert_timer: null },
  { id: "p2", navn: "Balkonger Elvebakken", aktiv: true, estimert_timer: null },
  { id: "p3", navn: "Ferdig jobb", aktiv: false, estimert_timer: null },
];
const tom = { saker: [], tillegg: [], timer: [] };

describe("portefolje", () => {
  it("summerer kontraktsverdi, fakturert, gjenstår og penger i spill, mest i spill først", () => {
    const pf = portefolje({
      ...tom, prosjekter,
      kontrakter: [kontrakt("k1", "p1", { fakturert_hittil: 400_000 }), kontrakt("k2", "p2", { kontraktssum: 500_000 })],
      tillegg: [tillegg("t1", "p1", "signert", 50_000), tillegg("t2", "p2", "utkast", 30_000)],
      saker: [sak("s1", "k2", "p2", { belop: 100_000 })],
    }, idag);
    expect(pf.rader.map((r) => r.prosjekt)).toEqual(["Balkonger Elvebakken", "Fasade Blomstergata"]);
    const [p2, p1] = pf.rader;
    expect(p1!.kontraktsverdi).toBe(1_050_000);
    expect(p1!.fakturert).toBe(400_000);
    expect(p1!.gjenstar).toBe(650_000);
    expect(p1!.ikkeFakturert).toBe(50_000);
    expect(p2!.iSpill).toBe(130_000);
    expect(pf.sum).toMatchObject({ kontraktsverdi: 1_550_000, fakturert: 400_000, gjenstar: 1_150_000, iSpill: 130_000, ikkeFakturert: 50_000, dagmulkt: 0 });
    expect(pf.utenSum).toBe(0);
  });

  it("tar bare med avsluttede og overtatte når det er valgt", () => {
    const x = { ...tom, prosjekter, kontrakter: [kontrakt("k1", "p1"), kontrakt("k3", "p3"), kontrakt("k4", "p2", { overtakelse: "2026-12-15" })] };
    expect(portefolje(x, idag).rader.map((r) => r.kontrakt_id)).toEqual(["k1"]);
    const alle = portefolje({ ...x, alle: true }, idag);
    expect(alle.rader).toHaveLength(3);
    expect(alle.rader.filter((r) => !r.aktiv).map((r) => r.kontrakt_id).sort()).toEqual(["k3", "k4"]);
  });

  it("regner påløpt dagmulkt når sluttfristen er passert, og flytter fristen med godkjente dager", () => {
    const k = kontrakt("k1", "p1", { sluttfrist: "2026-12-28" });
    const pf = portefolje({ ...tom, prosjekter, kontrakter: [k] }, idag);
    // 29.12–4.1: 6 dager uten søndag 3.1 → 6 × 1250 kr
    expect(pf.rader[0]!.dagmulkt).toBe(7_500);
    expect(pf.rader[0]!.dagmulktKilde).toBe("passert");
    const flyttet = portefolje({ ...tom, prosjekter, kontrakter: [k], saker: [sak("s1", "k1", "p1", { status: "avklart", dager: 10 })] }, idag);
    expect(flyttet.rader[0]!.dagmulkt).toBeNull();
  });

  it("holder bedriftene adskilt: kontrakter uten synlig prosjekt telles ikke", () => {
    // Prosjekt p9 tilhører en annen bedrift og er ikke lastet; kontrakten skal aldri bli med i summen
    const pf = portefolje({ ...tom, prosjekter, kontrakter: [kontrakt("k1", "p1"), kontrakt("k9", "p9", { kontraktssum: 9_000_000 })], alle: true }, idag);
    expect(pf.rader.map((r) => r.kontrakt_id)).toEqual(["k1"]);
    expect(pf.sum.kontraktsverdi).toBe(1_000_000);
  });

  it("teller kontrakter uten kontraktssum og lager CSV med sum", () => {
    const pf = portefolje({ ...tom, prosjekter, kontrakter: [kontrakt("k1", "p1"), kontrakt("k2", "p2", { kontraktssum: null })] }, idag);
    expect(pf.utenSum).toBe(1);
    const csv = portefoljeCsv(pf, "Firma; AS", idag);
    expect(csv.startsWith("\uFEFF")).toBe(true);
    expect(csv).toContain('"Portefølje NS-kontrakter – Firma; AS"');
    expect(csv).toContain("Fasade Blomstergata;NS 8405;Pågår;1000000;0;1000000");
    expect(csv.split("\r\n").at(-1)).toBe("Sum;;;1000000;0;1000000;0;0;0");
  });
});
