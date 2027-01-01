import { describe, it, expect } from "vitest";
import { demoApi } from "../src/lib/demo";
import { historikk, markerSendt, fraSakSkjema, tilSakSkjema, tidFraDato, UT_TYPER, INN_TYPER, VARSELTYPER, type NsVarsel } from "../src/lib/ns";

const v = (x: Partial<NsVarsel>): NsVarsel => ({ id: "v", sak_id: "s", retning: "ut", type: "varsel", tekst: "", sendt: null, sendt_til: "", lest: null, svar: "", svar_tid: null, opprettet_av: null, opprettet: "2026-11-02T10:00:00Z", ...x });

describe("Saksiden: historikk", () => {
  it("viser meldt, utkast, sendt, lest og svar i riktig rekkefølge", () => {
    const navn = (id: string | null) => ({ ola: "Ola", nina: "Nina" } as Record<string, string>)[id ?? ""] ?? "";
    const h = historikk({ id: "s", oppdaget: "2026-11-01T13:30:00Z", meldt_av: "ola" }, [
      v({ id: "a", sendt: "2026-11-03T15:00:00Z", sendt_til: "eva@bh.no", lest: "2026-11-03T16:00:00Z", svar: "Mottatt", svar_tid: "2026-11-05T09:00:00Z", opprettet_av: "nina" }),
      v({ id: "b", type: "krav", opprettet: "2026-11-06T08:00:00Z", opprettet_av: "nina" }),
      v({ id: "c", retning: "inn", type: "innsigelse", sendt: "2026-11-04T12:00:00Z" }),
      v({ id: "x", sak_id: "annen", sendt: "2026-11-02T12:00:00Z" }),
    ], navn);
    expect(h.map((x) => x.hva)).toEqual([
      "Meldt av Ola",
      "Varsel sendt til eva@bh.no av Nina",
      "Lest av byggherren",
      "Innsigelse fra byggherren registrert",
      "Svar fra byggherren",
      "Utkast: krav av Nina",
    ]);
    expect(h[4]!.detalj).toBe("Mottatt");
  });
  it("typene inn og ut er gyldige varseltyper", () => {
    for (const t of [...UT_TYPER, ...INN_TYPER]) expect(VARSELTYPER[t]).toBeTruthy();
    expect(UT_TYPER).not.toContain("svar");
  });
});

describe("Marker som sendt", () => {
  const naa = new Date("2026-11-29T14:15:00Z");
  it("krever tekst, mottaker og en dato som ikke er fram i tid", () => {
    expect(markerSendt({ tekst: " ", sendt_til: "eva@bh.no", dato: "2026-11-29" }, "2026-11-29", naa)).toHaveProperty("feil");
    expect(markerSendt({ tekst: "Vi varsler", sendt_til: "", dato: "2026-11-29" }, "2026-11-29", naa)).toHaveProperty("feil");
    expect(markerSendt({ tekst: "Vi varsler", sendt_til: "eva@bh.no", dato: "" }, "2026-11-29", naa)).toHaveProperty("feil");
    expect(markerSendt({ tekst: "Vi varsler", sendt_til: "eva@bh.no", dato: "2026-11-30" }, "2026-11-29", naa)).toEqual({ feil: "Datoen kan ikke være fram i tid." });
  });
  it("i dag gir tidspunktet nå, en tidligere dato gir midt på dagen", () => {
    expect(markerSendt({ tekst: " Vi varsler ", sendt_til: " Byggemøte ", dato: "2026-11-29" }, "2026-11-29", naa))
      .toEqual({ ok: { tekst: "Vi varsler", sendt_til: "Byggemøte", sendt: naa.toISOString() } });
    expect(tidFraDato("2026-11-20", "2026-11-29", naa).slice(0, 10)).toBe("2026-11-20");
  });
});

describe("Oppfølging av saken", () => {
  it("leser beløp og dager, og avviser ugyldige tall", () => {
    const f = tilSakSkjema({ status: "varslet", ansvarlig_id: null, belop: 24500.5, dager: 4 });
    expect(f).toEqual({ status: "varslet", ansvarlig_id: "", belop: "24500,5", dager: "4" });
    expect(fraSakSkjema({ ...f, belop: "24 500" })).toEqual({ ok: { status: "varslet", ansvarlig_id: null, belop: 24500, dager: 4 } });
    expect(fraSakSkjema({ ...f, belop: "mye" })).toHaveProperty("feil");
    expect(fraSakSkjema({ ...f, dager: "2,5" })).toHaveProperty("feil");
    expect(fraSakSkjema({ ...f, belop: "", dager: "" })).toEqual({ ok: { status: "varslet", ansvarlig_id: null, belop: null, dager: null } });
  });
});

describe("Saksiden i demoen", () => {
  it("utkast → marker som sendt → svar, og innkommende fra byggherren", async () => {
    const api = demoApi();
    await api.bekreftKode("nina@demo.no", "123456");
    const idag = new Date().toISOString().slice(0, 10);
    const vid = await api.lagreNsVarsel({ sak_id: "ns1", retning: "ut", type: "varsel", tekst: "Utkast" });
    const r = markerSendt({ tekst: "Vi varsler om pålegget", sendt_til: "eva.lie@demo.no", dato: idag }, idag);
    if ("feil" in r) throw new Error(r.feil);
    await api.lagreNsVarsel({ id: vid, sak_id: "ns1", retning: "ut", type: "varsel", ...r.ok });
    await api.lagreNsVarsel({ id: vid, sak_id: "ns1", retning: "ut", type: "varsel", svar: "Mottatt", svar_tid: new Date().toISOString() });
    await api.lagreNsVarsel({ sak_id: "ns1", retning: "inn", type: "innsigelse", tekst: "Vi mener dette er med i kontrakten.", sendt: new Date().toISOString() });
    const d = await api.hent();
    const s = d.nsSaker!.find((x) => x.id === "ns1")!;
    expect(s.status).toBe("varslet");
    const h = historikk(s, d.nsVarsler!);
    expect(h.map((x) => x.hva)).toEqual(expect.arrayContaining(["Varsel sendt til eva.lie@demo.no", "Svar fra byggherren", "Innsigelse fra byggherren registrert"]));
    // Prosjektleder følger opp saken
    await api.lagreNsSak({ id: "ns1", kontrakt_id: "kt1", type: "irregulaer", tittel: s.tittel, status: "bestridt", belop: 18000, dager: 2, ansvarlig_id: "butikk2" });
    expect((await api.hent()).nsSaker!.find((x) => x.id === "ns1")).toMatchObject({ status: "bestridt", belop: 18000, dager: 2, nr: 1 });
  });
});
