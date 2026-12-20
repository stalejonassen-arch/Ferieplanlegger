import { describe, expect, it } from "vitest";
import { ukenr, ukeOppsummering, ukestatus, ukestatusEpost } from "../src/lib/ukestatus";
import type { NsKontrakt, NsSak } from "../src/lib/ns";

const idag = "2026-12-21";
const kontrakt = (id: string, prosjekt_id: string, x: Partial<NsKontrakt> = {}): NsKontrakt => ({
  id, prosjekt_id, standard: "8405", byggherre: "BH", kontraktsdato: "2026-10-01", oppstart: "2026-10-05", sluttfrist: "2027-03-01",
  dagmulkt_promille: 1, kontraktssum: 1_000_000, varsel_dager: 5, overtakelse: null, notat: "", opprettet_av: null, ...x,
} as NsKontrakt);
const sak = (id: string, nr: number, status: NsSak["status"], oppdaget: string, x: Partial<NsSak> = {}): NsSak =>
  ({ id, nr, kontrakt_id: "k1", prosjekt_id: "p1", type: "irregulaer", tittel: `Sak ${nr}`, oppdaget: `${oppdaget}T10:00:00Z`, status, beskrivelse: "", meldt_av: null, ansvarlig_id: null, avvik_id: null, dagbok_id: null, belop: null, dager: null, opprettet: `${oppdaget}T10:00:00Z`, ...x });
const tom = { varsler: [], kfrister: [], tillegg: [], timer: [], dagbok: [], avvik: [], avvist: [] };
const prosjekter = [
  { id: "p1", navn: "Fasade Blomstergata", aktiv: true, estimert_timer: 400 },
  { id: "p2", navn: "Balkonger Elvebakken", aktiv: true, estimert_timer: null },
  { id: "p3", navn: "Ferdig jobb", aktiv: false, estimert_timer: null },
];

describe("ukestatus", () => {
  it("tar med aktive NS-prosjekter, mest presserende først, med frister, saker og forslag", () => {
    const liste = ukestatus({
      ...tom, prosjekter,
      kontrakter: [kontrakt("k1", "p1"), kontrakt("k2", "p2"), kontrakt("k3", "p3")],
      saker: [sak("s1", 1, "ny", "2026-12-14"), sak("s2", 2, "avklart", "2026-11-01")],
      dagbok: [{ id: "d1", prosjekt_id: "p2", ansatt_id: "a", dato: "2026-12-18", tekst: "Byggeleder ba oss flytte døra", hindringer: "" }],
    }, idag);
    expect(liste.map((p) => p.prosjekt)).toEqual(["Fasade Blomstergata", "Balkonger Elvebakken"]);
    const [p1, p2] = liste;
    expect(p1!.apneSaker).toBe(1);
    expect(p1!.frister.some((f) => f.niva === "over")).toBe(true);
    expect(p2!.forslag).toBe(1);
    expect(ukeOppsummering(liste)).toMatch(/passert.*1 mulig krav å vurdere/);
  });

  it("lager e-post med emne, prosjektene og lenke, og escaper tekst", () => {
    const liste = ukestatus({ ...tom, prosjekter: [{ id: "p1", navn: "Fasade <B>", aktiv: true, estimert_timer: null }], kontrakter: [kontrakt("k1", "p1")], saker: [] }, idag);
    const { emne, html } = ukestatusEpost(liste, { firma: "Firma AS", uke: 52, lenke: "https://app#fristoversikt" });
    expect(emne).toBe("Ukestatus NS-kontrakter uke 52: Ingen frister denne uken");
    expect(html).toContain("Fasade &lt;B&gt;");
    expect(html).toContain("https://app#fristoversikt");
    expect(html).toContain("Ingen frister de neste 7 dagene.");
  });

  it("ukenummer etter ISO", () => {
    expect(ukenr("2026-12-21")).toBe(52);
    expect(ukenr("2027-01-04")).toBe(1);
    expect(ukenr("2026-12-31")).toBe(53);
  });
});
