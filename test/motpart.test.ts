// Steg 27: på NS 8415–8417 er vi underentreprenør, og motparten er hovedentreprenøren – ikke byggherren.
import { afterEach, describe, expect, it } from "vitest";
import { kontraktOkonomi } from "../src/lib/kontraktOkonomi";
import { EN_MALER, EN_TEKST } from "../src/lib/en";
import { LT_MALER, LT_TEKST } from "../src/lib/lt";
import { endringsregister, endringsregisterCsv, mot, motpart, type NsSak, type RegTillegg } from "../src/lib/ns";
import { PL_MALER, PL_TEKST } from "../src/lib/pl";
import { sluttoppgjor } from "../src/lib/sluttoppgjor";
import { _settOrdbokForTest, hovedentreprenorI, oversett, tilByggherre } from "../src/lib/sprak";

const sak = (id: string, nr: number, status: NsSak["status"], type: NsSak["type"] = "medvirkning"): NsSak =>
  ({ id, nr, kontrakt_id: "k1", prosjekt_id: "p1", type, tittel: `Sak ${nr}`, oppdaget: "2026-11-01T10:00:00Z", status, beskrivelse: "", meldt_av: null, ansvarlig_id: null, avvik_id: null, dagbok_id: null, belop: null, dager: null, opprettet: "2026-11-01T10:00:00Z" });
const till = (id: string, status: RegTillegg["status"], sak_id: string | null, opprettet = "2026-11-20T10:00:00Z"): RegTillegg & { opprettet: string } =>
  ({ id, prosjekt_id: "p1", tittel: id, pris: 10_000, timer: 5, status, sak_id, signert_navn: "", signert_tid: null, opprettet });

describe("mot: skjermtekst for motparten", () => {
  it("bytter alle bøyninger på NS 8415–8417", () => {
    expect(mot("Godkjent av byggherren", "8415")).toBe("Godkjent av hovedentreprenøren");
    expect(mot("Byggherrens representant", "8416")).toBe("Hovedentreprenørens representant");
    expect(mot("Byggherren krever egne skjema", "8417")).toBe("Hovedentreprenøren krever egne skjema");
    expect(mot("Byggherre", "8415")).toBe("Hovedentreprenør");
    expect(mot("Svikt fra byggherren", "8415")).toBe("Svikt fra " + motpart("8415"));
  });
  it("lar tekstene stå på NS 8405–8407 og uten kontrakt", () => {
    for (const std of ["8405", "8406", "8407"] as const) expect(mot("Godkjent av byggherren", std)).toBe("Godkjent av byggherren");
    expect(mot("Godkjent av byggherren", null)).toBe("Godkjent av byggherren");
    expect(mot("Godkjent av byggherren", undefined)).toBe("Godkjent av byggherren");
  });
  it("rører ikke ord som bare begynner på «byggherre»", () => {
    expect(mot("Byggherreforskriften krever oversikt", "8415")).toBe("Byggherreforskriften krever oversikt");
  });
});

describe("oversettelse av hovedentreprenør-tekstene", () => {
  afterEach(() => _settOrdbokForTest("nb"));

  it("slår opp byggherre-utgaven og bytter ordet i oversettelsen", () => {
    expect(tilByggherre("Hovedentreprenørens representant")).toBe("Byggherrens representant");
    expect(tilByggherre("Lest av hovedentreprenøren")).toBe("Lest av byggherren");
    _settOrdbokForTest("en", { tekst: EN_TEKST, maler: EN_MALER });
    expect(oversett("Godkjent av hovedentreprenøren")).toBe("Approved by the main contractor");
    expect(oversett("Hovedentreprenøren krever egne skjema for varsler.")).toBe("The main contractor requires its own forms for notices.");
    expect(oversett("Tillegget «Lekting» er ikke godkjent av hovedentreprenøren.")).toBe("The addition «Lekting» is not approved by the main contractor.");
    // Byggherre-tekstene er som før
    expect(oversett("Godkjent av byggherren")).toBe("Approved by the client");
  });

  it("bøyer ordet riktig på polsk og litauisk", () => {
    _settOrdbokForTest("pl", { tekst: PL_TEKST, maler: PL_MALER });
    expect(oversett("Godkjent av hovedentreprenøren")).toBe("Zatwierdzone przez głównego wykonawcę");
    expect(oversett("Hovedentreprenørens representant")).toBe("Przedstawiciel głównego wykonawcy");
    expect(oversett("Saken er opprettet. Vurder den og varsle hovedentreprenøren.")).toBe("Sprawa utworzona. Oceń ją i powiadom głównego wykonawcę.");
    expect(oversett("Hovedentreprenøren krever egne skjema for varsler")).toBe("Główny wykonawca wymaga własnych formularzy zawiadomień");
    _settOrdbokForTest("lt", { tekst: LT_TEKST, maler: LT_MALER });
    expect(oversett("Hovedentreprenørens representant")).toBe("Generalinio rangovo atstovas");
    expect(oversett("Saken er opprettet. Vurder den og varsle hovedentreprenøren.")).toBe("Byla sukurta. Įvertinkite ją ir praneškite generaliniam rangovui.");
  });

  it("bytter bare hele ord", () => {
    expect(hovedentreprenorI("Clientele client", "en")).toBe("Clientele main contractor");
    expect(hovedentreprenorI("užsakovui", "lt")).toBe("generaliniam rangovui");
  });

  it("finnes ikke teksten, står den norske", () => {
    _settOrdbokForTest("en", { tekst: EN_TEKST, maler: EN_MALER });
    expect(oversett("Noe helt annet om hovedentreprenøren")).toBe("Noe helt annet om hovedentreprenøren");
  });
});

describe("motparten i økonomi, sluttoppgjør og Excel", () => {
  const k = { id: "k1", prosjekt_id: "p1", kontraktssum: 1_000_000, dagmulkt_promille: 1, sluttfrist: "2027-03-01", overtakelse: null, sluttoppstilling_sendt: null, fakturert_hittil: null };

  it("signalene nevner hovedentreprenøren på underentreprise", () => {
    const x = { prosjekt: { id: "p1", aktiv: true, estimert_timer: 400, visma_kalkyle_timer: null }, kalkyle: 400, timer: [], saker: [sak("s1", 1, "varslet")], tillegg: [till("t1", "utkast", "s1")] };
    const under = kontraktOkonomi({ ...k, standard: "8415" }, x, "2026-12-19").signaler.map((s) => s.hva);
    expect(under).toContain("1 tillegg har ventet på hovedentreprenøren i over 14 dager");
    const hoved = kontraktOkonomi({ ...k, standard: "8405" }, x, "2026-12-19").signaler.map((s) => s.hva);
    expect(hoved).toContain("1 tillegg har ventet på byggherren i over 14 dager");
  });

  it("advarslene i sluttoppgjøret nevner hovedentreprenøren", () => {
    const s = sluttoppgjor({ ...k, standard: "8416" }, { saker: [sak("s1", 1, "varslet")], varsler: [], tillegg: [till("t1", "utkast", null)] });
    expect(s.advarsler).toContain("Sak 1 er ikke varslet hovedentreprenøren skriftlig.");
    expect(s.advarsler).toContain("Tillegget «t1» er ikke godkjent av hovedentreprenøren.");
    expect(s.advarsler.join(" ")).not.toMatch(/byggherre/i);
  });

  it("Excel-fila bruker riktig motpart i sakstype og tilleggsstatus", () => {
    const reg = endringsregister(k, [sak("s1", 1, "krav")], [till("t1", "signert", "s1")]);
    const under = endringsregisterCsv(reg, "Blomstergata 3", "2027-01-02", "8415");
    expect(under).toContain("Svikt fra hovedentreprenøren");
    expect(under).toContain("Godkjent av hovedentreprenøren");
    expect(under).not.toMatch(/byggherre/i);
    expect(endringsregisterCsv(reg, "Blomstergata 3", "2027-01-02")).toContain("Svikt fra byggherren");
  });
});
