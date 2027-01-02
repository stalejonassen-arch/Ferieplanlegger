import { describe, expect, it } from "vitest";
import { demoApi } from "../src/lib/demo";
import { gjorNaa } from "../src/lib/gjorNaa";
import { frister, type NsKontrakt } from "../src/lib/ns";
import { fraUeSkjema, fraUeSvar, sakFraUe, tilUeSkjema, udekket, ueFrister, ueSummer, type UeKrav } from "../src/lib/uekrav";

const k = { id: "k1", standard: "8405", varsel_dager: 5, overtakelse: null, sluttfrist: null } as NsKontrakt;
const u = (x: Partial<UeKrav> = {}): UeKrav => ({ id: "u1", kontrakt_id: "k1", nr: 1, firma: "Blikk AS", standard: "8415", tittel: "Ekstra tur", beskrivelse: "Kunne ikke starte.", mottatt: "2027-01-04", belop: 9800, dager: 1,
  svar: null, svar_dato: null, svar_tekst: "", belop_godtatt: null, dager_godtatt: null, videre: null, sak_id: null, opprettet_av: null, opprettet: "", ...x });

describe("krav fra underentreprenører", () => {
  it("gir to frister: svare, og vurdere om kravet skal videre", () => {
    expect(ueFrister([k], [u()])).toMatchObject([
      { slag: "uesvar", dato: "2027-01-09", preklusiv: true, hva: "Svar Blikk AS på krav 1: Ekstra tur" },
      { slag: "uevidere", dato: "2027-01-09", preklusiv: true, hva: "Vurder om kravet fra Blikk AS skal videre til byggherren: Ekstra tur" }]);
    expect(ueFrister([k], [u({ svar: "avvist", videre: false })])).toEqual([]);
    expect(ueFrister([k], [u({ kontrakt_id: "fremmed" })])).toEqual([]);
  });
  it("NS 8416 og NS 8406 er ikke merket som tapt krav, og på underentreprise står hovedentreprenøren", () => {
    expect(ueFrister([{ ...k, standard: "8416" }], [u({ standard: "8416" })]).map((f) => [f.preklusiv, f.hva.includes("hovedentreprenøren")])).toEqual([[false, false], [false, true]]);
  });
  it("kommer i «Gjør dette nå» og åpner riktig fane", () => {
    const f = frister(k, [], [], [], "2027-01-09", [], ueFrister([k], [u()]));
    const l = gjorNaa({ standard: "8405", frister: f, saker: [], forslag: [], signaler: [] }, "2027-01-09");
    expect(l).toHaveLength(2);
    expect(new Set(l.map((g) => g.id)).size).toBe(2);
    expect(l.every((g) => "fane" in g.mal && g.mal.fane === "ue")).toBe(true);
  });
  it("viser det vi har godtatt uten at byggherren har godkjent saken", () => {
    const g = u({ svar: "delvis", belop_godtatt: 5000, sak_id: "s1", videre: true });
    expect(udekket(g, [{ id: "s1", status: "varslet" }])).toBe(5000);
    expect(udekket(g, [{ id: "s1", status: "avklart" }])).toBe(0);
    expect(udekket(u({ svar: "avvist", belop_godtatt: 5000 }), [])).toBe(0);
    expect(ueSummer([g, u()], [{ id: "s1", status: "varslet" }])).toEqual({ krevd: 19600, godtatt: 5000, ubesvart: 1, udekket: 5000 });
  });
  it("saken mot byggherren regnes fra dagen vi fikk kravet", () => {
    const s = sakFraUe(u(), "medvirkning");
    expect(s).toMatchObject({ kontrakt_id: "k1", tittel: "Ekstra tur", belop: 9800, dager: 1 });
    expect(s.oppdaget!.slice(0, 10)).toBe("2027-01-04");
  });
  it("skjemaene sjekker dato, beløp og begrunnelse", () => {
    const f = { ...tilUeSkjema(u(), "2027-01-05") };
    expect(fraUeSkjema(f, "k1", "2027-01-05")).toMatchObject({ ok: { belop: 9800, dager: 1 } });
    expect(fraUeSkjema({ ...f, mottatt: "2027-01-06" }, "k1", "2027-01-05")).toHaveProperty("feil");
    expect(fraUeSkjema({ ...f, belop: "mye" }, "k1", "2027-01-05")).toHaveProperty("feil");
    const s = { svar: "avvist" as const, dato: "2027-01-05", tekst: "", belop: "9800", dager: "1" };
    expect(fraUeSvar(s, u(), "2027-01-05")).toHaveProperty("feil");
    expect(fraUeSvar({ ...s, tekst: "For sent varslet" }, u(), "2027-01-05")).toMatchObject({ ok: { svar: "avvist", belop_godtatt: null } });
    expect(fraUeSvar({ ...s, tekst: "x", dato: "2027-01-01" }, u(), "2027-01-05")).toHaveProperty("feil");
  });
  it("demoen: bare leder og prosjektleder, og kravet må vurderes på nytt når saken slettes", async () => {
    const api = demoApi();
    await api.bekreftKode("ola@demo.no", "123456");
    await expect(api.lagreUeKrav({ kontrakt_id: "kt1", firma: "X", tittel: "Y" })).rejects.toThrow(/leder og prosjektleder/);
    await api.bekreftKode("lars@demo.no", "123456");
    await api.slettNsSak("ns2");
    expect((await api.hent()).ueKrav!.find((x) => x.id === "ue1")).toMatchObject({ sak_id: null, videre: null, svar: "delvis" });
  });
});
