import { describe, it, expect } from "vitest";
import { demoApi } from "../src/lib/demo";
import { bhGodkjenning, endringsregister, NS_TILLEGG_STATUS, type NsSak, type RegTillegg } from "../src/lib/ns";

async function innlogget(epost: string) {
  const api = demoApi();
  await api.bekreftKode(epost, "123456");
  return api;
}

const sak = (x: Partial<NsSak>): NsSak => ({
  id: "s", nr: 1, kontrakt_id: "k", prosjekt_id: "p", type: "endring", tittel: "EO", beskrivelse: "", oppdaget: "2026-11-01T10:00:00Z",
  status: "krav", meldt_av: null, ansvarlig_id: null, avvik_id: null, dagbok_id: null, belop: null, dager: null, opprettet: "2026-11-01T10:00:00Z", ...x,
});
const tl = (x: Partial<RegTillegg>): RegTillegg => ({ id: "t", prosjekt_id: "p", tittel: "Tillegg", pris: null, timer: null, status: "utkast", sak_id: null, signert_navn: "", signert_tid: null, ...x });

describe("Endringsregisteret", () => {
  it("summerer krav, godkjent, fakturert og ikke godkjent per sak og totalt", () => {
    const saker = [
      sak({ id: "a", nr: 2, belop: 50000, dager: 3 }),
      sak({ id: "b", nr: 1, belop: 148000, dager: 5, status: "avklart" }),
      sak({ id: "c", nr: 3, belop: 9000, dager: 2, status: "avvist" }),
      sak({ id: "x", nr: 1, kontrakt_id: "annen", belop: 1 }),
    ];
    const tillegg = [
      tl({ id: "1", sak_id: "b", pris: 100000, status: "fakturert" }),
      tl({ id: "2", sak_id: "b", pris: 48000, status: "signert" }),
      tl({ id: "3", sak_id: "a", pris: 24500, status: "utkast" }),
      tl({ id: "4", sak_id: "a", pris: 7000, status: "avvist" }),
      tl({ id: "5", pris: 3000 }),
      tl({ id: "6", prosjekt_id: "annet", pris: 999 }),
    ];
    const r = endringsregister({ id: "k", prosjekt_id: "p" }, saker, tillegg);
    expect(r.rader.map((x) => x.sak.nr)).toEqual([1, 2, 3]);
    const b = r.rader.find((x) => x.sak.id === "b")!;
    expect([b.krav, b.godkjent, b.fakturert, b.venter]).toEqual([148000, 148000, 100000, 0]);
    const a = r.rader.find((x) => x.sak.id === "a")!;
    expect([a.godkjent, a.venter]).toEqual([0, 24500]);
    expect(a.tillegg).toHaveLength(2); // det avviste vises, men telles ikke
    // Avvist sak telles ikke i krav og dager
    expect(r.sum).toEqual({ krav: 198000, godkjent: 148000, fakturert: 100000, venter: 24500, dager: 8 });
    expect(r.ukoblet.map((t) => t.id)).toEqual(["5"]);
  });

  it("tillegg koblet til en sak som ikke finnes på kontrakten regnes som ukoblet", () => {
    const r = endringsregister({ id: "k", prosjekt_id: "p" }, [sak({ id: "a" })], [tl({ id: "1", sak_id: "borte", pris: 10 })]);
    expect(r.ukoblet.map((t) => t.id)).toEqual(["1"]);
    expect(r.sum.venter).toBe(0);
  });

  it("godkjenning fra byggherren krever navn og hvor den står", () => {
    expect(bhGodkjenning({ navn: " ", ref: "EO 2" })).toEqual({ feil: expect.stringMatching(/hvem/) });
    expect(bhGodkjenning({ navn: "Eva Lie", ref: "" })).toEqual({ feil: expect.stringMatching(/hvor godkjenningen står/) });
    expect(bhGodkjenning({ navn: " Eva Lie ", ref: " Endringsordre nr. 2 " })).toEqual({ ok: { signert_navn: "Eva Lie", bh_ref: "Endringsordre nr. 2" } });
    expect(NS_TILLEGG_STATUS.signert).toBe("Godkjent av byggherren");
  });
});

describe("Endringsregisteret i demoen", () => {
  it("demoen har EO 1 godkjent av byggherren og ekstra lekting som venter", async () => {
    const api = await innlogget("lars@demo.no");
    const d = await api.hent();
    const k = d.kontrakter!.find((x) => x.prosjekt_id === "p4")!;
    const r = endringsregister(k, d.nsSaker!, d.tillegg);
    expect(r.sum.godkjent).toBe(148000);
    expect(r.sum.venter).toBe(24500);
    expect(d.tillegg.find((t) => t.id === "tl-eo1")?.bh_ref).toMatch(/Endringsordre nr\. 1/);
  });

  it("på NS-prosjekt godkjenner prosjektleder på vegne av byggherren, ikke kunden på skjermen", async () => {
    const sig = "data:image/png;base64," + "x".repeat(120);
    const snekker = await innlogget("ola@demo.no");
    await expect(snekker.lagreTillegg({ id: "tl-ns1", prosjekt_id: "p4", tittel: "Dobbel lekting på gavlveggen", status: "signert", signert_navn: "Kari", signatur: sig })).rejects.toThrow(/leder eller prosjektleder/);
    const pl = await innlogget("nina@demo.no");
    await expect(pl.lagreTillegg({ id: "tl-ns1", prosjekt_id: "p4", tittel: "Dobbel lekting på gavlveggen", status: "signert", signert_navn: "Eva Lie" })).rejects.toThrow(/hvor godkjenningen står/);
    await pl.lagreTillegg({ id: "tl-ns1", prosjekt_id: "p4", tittel: "Dobbel lekting på gavlveggen", status: "signert", signert_navn: "Eva Lie", bh_ref: "E-post 28. nov." });
    const t = (await pl.hent()).tillegg.find((x) => x.id === "tl-ns1")!;
    expect(t.status).toBe("signert");
    expect(t.signert_tid).toBeTruthy();
    // Prosjektleder kan flytte det godkjente tillegget til en annen sak, men ikke endre prisen
    await pl.lagreTillegg({ id: "tl-ns1", prosjekt_id: "p4", tittel: "Dobbel lekting på gavlveggen", sak_id: "ns2" });
    expect((await pl.hent()).tillegg.find((x) => x.id === "tl-ns1")?.sak_id).toBe("ns2");
    await expect(pl.lagreTillegg({ id: "tl-ns1", prosjekt_id: "p4", tittel: "Dobbel lekting på gavlveggen", pris: 1 })).rejects.toThrow(/bare endres av leder/);
  });

  it("tillegget kan bare kobles til en sak på samme prosjekt, og uten kontrakt signerer kunden som før", async () => {
    const api = await innlogget("ola@demo.no");
    await expect(api.lagreTillegg({ prosjekt_id: "p1", tittel: "Feil", sak_id: "ns1" })).rejects.toThrow(/annet prosjekt/);
    const id = await api.lagreTillegg({ prosjekt_id: "p1", tittel: "Ekstra stikkontakt" });
    await expect(api.lagreTillegg({ id, prosjekt_id: "p1", tittel: "Ekstra stikkontakt", status: "signert", signert_navn: "Hansen", bh_ref: "muntlig" })).rejects.toThrow(/Kunden må/);
    await api.lagreTillegg({ id, prosjekt_id: "p1", tittel: "Ekstra stikkontakt", status: "signert", signert_navn: "Hansen", signatur: "data:image/png;base64," + "x".repeat(120) });
  });
});

describe("Endringsregisteret som Excel-fil", () => {
  it("har én linje per sak, tilleggene under, tillegg uten sak og summen til slutt", async () => {
    const { endringsregisterCsv } = await import("../src/lib/ns");
    const saker = [sak({ id: "a", nr: 1, tittel: "Ekstra lekting; nordvegg", belop: 50000, dager: 3 })];
    const tillegg = [
      tl({ id: "1", sak_id: "a", tittel: "Lekting", pris: 24500.5, status: "signert", signert_navn: "Eva Lie", signert_tid: "2026-11-03T09:00:00Z", bh_ref: "EO nr. 1" }),
      tl({ id: "2", tittel: "Uten sak", pris: 3000 }),
      tl({ id: "3", tittel: "Avvist", pris: 1, status: "avvist" }),
    ];
    const reg = endringsregister({ id: "k", prosjekt_id: "p" }, saker, tillegg);
    const csv = endringsregisterCsv(reg, "Blomstergata 3", "2027-01-02");
    expect(csv.startsWith("\uFEFFEndringsregister – Blomstergata 3")).toBe(true);
    const linjer = csv.trim().split("\r\n");
    expect(linjer).toContain('1;Endringsordre;"Ekstra lekting; nordvegg";Krav sendt;50000;3;;;;;;');
    expect(linjer).toContain("1;;;;;;Lekting;24500,5;Godkjent av byggherren;Eva Lie;2026-11-03;EO nr. 1");
    expect(linjer).toContain(";;;;;;Uten sak;3000;Venter på godkjenning;;;");
    expect(csv).not.toContain("Avvist;1;");
    expect(linjer).toContain("Sum godkjent;24500,5");
    expect(linjer).toContain("Fristforlengelse krevd (dager);3");
  });
});
