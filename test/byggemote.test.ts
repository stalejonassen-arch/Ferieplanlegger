import { describe, it, expect } from "vitest";
import { demoApi } from "../src/lib/demo";
import { frister, type Kontrakt, type Mote } from "../src/lib/ns";
import { gjorNaa } from "../src/lib/gjorNaa";
import {
  fraMoteSkjema, markerReferat, moteNavn, moteStatus, punktTall, referatFrist, sakFraPunkt, sorterMoter, sorterPunkter, tilMoteSkjema,
} from "../src/lib/byggemote";

const K: Kontrakt = { id: "k", standard: "8405", overtakelse: null, sluttfrist: null, varsel_dager: 5 };
const mote = (x: Partial<Mote> = {}): Mote => ({ id: "m1", nr: 3, tittel: "", dato: "2027-01-05", referat_mottatt: "2027-01-06", gjennomgatt: null, innsigelse_sendt: null, ...x });

describe("byggemøter i fristmotoren", () => {
  it("referat som er kommet, gir frist for innsigelser etter vår varslingsfrist", () => {
    const f = frister(K, [], [], [], "2027-01-09", [mote()]);
    expect(f).toHaveLength(1);
    expect(f[0]).toMatchObject({ slag: "referat", dato: "2027-01-11", mote_id: "m1", niva: "snart", preklusiv: false });
    expect(f[0]!.hva).toBe("Gå gjennom referatet fra byggemøte 3");
    // Passert frist går til daglig leder
    expect(frister(K, [], [], [], "2027-01-12", [mote()])[0]).toMatchObject({ niva: "over", hvem: "daglig_leder" });
  });
  it("ingen frist før referatet er kommet, eller når det er gått gjennom eller innsigelse er sendt", () => {
    expect(frister(K, [], [], [], "2027-01-09", [mote({ referat_mottatt: null })])).toHaveLength(0);
    expect(frister(K, [], [], [], "2027-01-09", [mote({ gjennomgatt: "2027-01-07" })])).toHaveLength(0);
    expect(frister(K, [], [], [], "2027-01-09", [mote({ innsigelse_sendt: "2027-01-07" })])).toHaveLength(0);
    // Uten møter er fristmotoren som før
    expect(frister(K, [], [], [], "2027-01-09")).toHaveLength(0);
  });
  it("«Gjør dette nå» sender deg til møtene", () => {
    const l = gjorNaa({ standard: "8405", frister: frister(K, [], [], [], "2027-01-10", [mote({ tittel: "Byggemøte 3" })]), saker: [], forslag: [], signaler: [] }, "2027-01-10");
    expect(l).toHaveLength(1);
    expect(l[0]).toMatchObject({ tittel: "Gå gjennom referatet fra Byggemøte 3", knapp: "Se møtet", mal: { fane: "moter" }, id: "referat:m1" });
  });
});

describe("byggemote.ts", () => {
  it("navn, frist og status", () => {
    expect(moteNavn({ nr: 2, tittel: "  " })).toBe("Byggemøte 2");
    expect(moteNavn({ nr: 2, tittel: "Oppstartsmøte" })).toBe("Oppstartsmøte");
    expect(referatFrist({ referat_mottatt: null }, 5)).toBeNull();
    expect(referatFrist({ referat_mottatt: "2027-01-29" }, 5)).toBe("2027-02-03");
    expect(moteStatus(mote({ referat_mottatt: null, dato: "2027-02-01" }), 5, "2027-01-09").tekst).toBe("Kommende møte");
    expect(moteStatus(mote({ referat_mottatt: null }), 5, "2027-01-09").tekst).toBe("Venter på referat");
    expect(moteStatus(mote(), 5, "2027-01-09")).toMatchObject({ tekst: "Gå gjennom referatet", chip: "venter", niva: "snart" });
    expect(moteStatus(mote(), 5, "2027-01-12")).toMatchObject({ tekst: "Fristen for innsigelser er passert", chip: "avslatt" });
    expect(moteStatus(mote({ gjennomgatt: "2027-01-07" }), 5, "2027-01-12").chip).toBe("godkjent");
    expect(moteStatus(mote({ innsigelse_sendt: "2027-01-07" }), 5, "2027-01-12").tekst).toBe("Innsigelse sendt");
  });
  it("skjemaet sjekker datoene", () => {
    const f = tilMoteSkjema(null, "2027-01-05");
    expect(f).toEqual({ dato: "2027-01-05", tittel: "", referat_mottatt: "", notat: "" });
    expect(fraMoteSkjema({ ...f, dato: "" }, "k")).toEqual({ feil: "Velg datoen for møtet." });
    expect(fraMoteSkjema({ ...f, referat_mottatt: "2027-01-04" }, "k")).toEqual({ feil: "Referatet kan ikke ha kommet før møtet." });
    expect(fraMoteSkjema({ ...f, tittel: " Møte 4 ", referat_mottatt: "2027-01-06" }, "k", "m9")).toEqual({
      ok: { id: "m9", kontrakt_id: "k", dato: "2027-01-05", tittel: "Møte 4", referat_mottatt: "2027-01-06", notat: "" } });
    expect(fraMoteSkjema(f, "k")).toMatchObject({ ok: { referat_mottatt: null } });
  });
  it("gjennomgått og innsigelse kan bare merkes etter at referatet kom, og det ene tar bort det andre", () => {
    expect(markerReferat({ referat_mottatt: null }, "gjennomgatt", "2027-01-07")).toEqual({ feil: "Skriv først når referatet kom." });
    expect(markerReferat({ referat_mottatt: "2027-01-06" }, "gjennomgatt", "2027-01-05")).toEqual({ feil: "Datoen kan ikke være før referatet kom." });
    expect(markerReferat({ referat_mottatt: "2027-01-06" }, "gjennomgatt", "2027-01-07")).toEqual({ ok: { gjennomgatt: "2027-01-07", innsigelse_sendt: null } });
    expect(markerReferat({ referat_mottatt: "2027-01-06" }, "innsigelse_sendt", "2027-01-06")).toEqual({ ok: { innsigelse_sendt: "2027-01-06", gjennomgatt: null } });
  });
  it("punkt i referatet blir sak oppdaget på møtedagen, med hvor det står", () => {
    const s = sakFraPunkt({ nr: " 4.2 ", tekst: "Byggherren ønsker  rekkverk i annen farge." }, { kontrakt_id: "k", dato: "2027-01-05", nr: 3, tittel: "" }, "endring");
    expect(s.kontrakt_id).toBe("k");
    expect(s.type).toBe("endring");
    expect(s.tittel).toBe("Byggherren ønsker rekkverk i annen farge (Byggemøte 3)");
    expect(s.beskrivelse).toBe("Fra referatet: Byggemøte 3 2027-01-05, punkt 4.2.\nByggherren ønsker rekkverk i annen farge.");
    expect(new Date(s.oppdaget!).toLocaleDateString("sv-SE")).toBe("2027-01-05");
    const lang = sakFraPunkt({ nr: "", tekst: "x".repeat(200) }, { kontrakt_id: "k", dato: "2027-01-05", nr: 1, tittel: "Oppstart" });
    expect(lang.tittel.length).toBeLessThan(110);
    expect(lang.tittel.endsWith("… (Oppstart)")).toBe(true);
  });
  it("sortering og tall", () => {
    const p = (nr: string, opprettet = "2027-01-01") => ({ nr, opprettet, sak_id: null as string | null, innsigelse: false });
    expect(sorterPunkter([p("10"), p(""), p("4.10"), p("4.2"), p("2")]).map((x) => x.nr)).toEqual(["2", "4.2", "4.10", "10", ""]);
    expect(sorterMoter([{ dato: "2027-01-05", nr: 1 }, { dato: "2027-01-12", nr: 2 }]).map((m) => m.nr)).toEqual([2, 1]);
    expect(punktTall([{ sak_id: "s", innsigelse: false }, { sak_id: null, innsigelse: true }, { sak_id: null, innsigelse: false }])).toEqual({ punkter: 3, saker: 1, innsigelser: 1 });
  });
});

describe("byggemøter i demoen", () => {
  const idag = () => new Date().toISOString().slice(0, 10);
  async function innlogget(epost: string) {
    const api = demoApi();
    await api.bekreftKode(epost, "123456");
    return api;
  }
  it("demoen har et referat som må gås gjennom, og prosjektleder kan gjøre et punkt om til sak", async () => {
    const api = await innlogget("lars@demo.no");
    const d = await api.hent();
    const k = d.kontrakter!.find((x) => x.id === "kt1")!;
    const f = frister(k, [], [], [], idag(), d.byggemoter!.filter((m) => m.kontrakt_id === k.id));
    expect(f.map((x) => x.mote_id)).toEqual(["bm3"]);
    const m = d.byggemoter!.find((x) => x.id === "bm3")!;
    const pk = d.motePunkter!.find((x) => x.id === "bp3")!;
    const sakId = await api.lagreNsSak(sakFraPunkt(pk, m));
    await api.lagrePunkt({ id: pk.id, mote_id: pk.mote_id, tekst: pk.tekst, sak_id: sakId });
    const d2 = await api.hent();
    expect(d2.motePunkter!.find((x) => x.id === "bp3")!.sak_id).toBe(sakId);
    expect(d2.nsSaker!.find((s) => s.id === sakId)).toMatchObject({ nr: 5, prosjekt_id: "p4", type: "endring" });
    // Nytt møte får neste nummer; referatet kan ikke komme før møtet
    const id = await api.lagreMote({ kontrakt_id: "kt1", dato: idag() });
    expect((await api.hent()).byggemoter!.find((x) => x.id === id)!.nr).toBe(4);
    await expect(api.lagreMote({ id, kontrakt_id: "kt1", dato: idag(), referat_mottatt: "2000-01-01" })).rejects.toThrow(/før møtet/);
    // Slettes møtet, går punktene med
    await api.slettMote("bm3");
    expect((await api.hent()).motePunkter!.some((x) => x.mote_id === "bm3")).toBe(false);
  });
  it("snekkeren kan ikke føre møter", async () => {
    const api = await innlogget("ola@demo.no");
    await expect(api.lagreMote({ kontrakt_id: "kt1", dato: idag() })).rejects.toThrow(/leder og prosjektleder/);
    await expect(api.lagrePunkt({ mote_id: "bm3", tekst: "x" })).rejects.toThrow(/leder og prosjektleder/);
  });
});
