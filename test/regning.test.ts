import { readFileSync } from "node:fs";
import { PDFDocument } from "pdf-lib";
import { describe, expect, it } from "vitest";
import { demoApi } from "../src/lib/demo";
import { gjorNaa } from "../src/lib/gjorNaa";
import { frister, type NsKontrakt, type NsSak } from "../src/lib/ns";
import { endretEtterSending, mandagI, regningFrister, regningHenvisning, regningMangler, regningStatus, regningSum, tilLinjer, usendteUker, type Regningsoppgave, type RegningTime } from "../src/lib/regning";
import { lagRegningPdf } from "../src/lib/regningPdf";

const s: NsSak = { id: "s1", nr: 4, kontrakt_id: "k1", prosjekt_id: "p1", type: "irregulaer", tittel: "Råte", beskrivelse: "", oppdaget: "2027-01-01T10:00:00Z", status: "varslet", meldt_av: null, ansvarlig_id: null, avvik_id: null, dagbok_id: null, belop: null, dager: null, opprettet: "", regning: true };
const t = (id: string, dato: string, timer = 4, x: Partial<RegningTime> = {}): RegningTime => ({ id, dato, timer, sak_id: "s1", ansatt_id: "a", beskrivelse: "Svill", ...x });
const o = (x: Partial<Regningsoppgave> = {}): Regningsoppgave => ({ id: "o1", sak_id: "s1", uke: "2027-01-04", linjer: [{ time_id: "t1", dato: "2027-01-05", navn: "Ola", timer: 4, beskrivelse: "Svill" }], materiell: [], timepris: 690, paaslag: 0, merknad: "",
  sendt: "2027-01-11", sendt_til: "", svar: null, svar_dato: null, svar_tekst: "", avklart: null, opprettet_av: null, opprettet: "", ...x });

describe("regningsarbeid", () => {
  async function innlogget(epost: string) {
    const api = demoApi();
    await api.bekreftKode(epost, "123456");
    return api;
  }
  it("samler timene per uke, mandag til søndag, også over nyttår", () => {
    expect(mandagI("2027-01-03")).toBe("2026-12-28");
    expect(mandagI("2027-01-04")).toBe("2027-01-04");
    const u = usendteUker("s1", [t("t2", "2027-01-04"), t("t1", "2027-01-01"), t("t3", "2027-01-10"), t("x", "2027-01-05", 4, { sak_id: "annen" })], []);
    expect(u.map((x) => [x.uke, x.usendt.map((y) => y.id)])).toEqual([["2026-12-28", ["t1"]], ["2027-01-04", ["t2", "t3"]]]);
  });
  it("timer som føres etter sending, kommer på en ny oppgave for samme uke", () => {
    expect(usendteUker("s1", [t("t1", "2027-01-05"), t("t9", "2027-01-06", 2)], [o()]).map((x) => x.usendt.map((y) => y.id))).toEqual([["t9"]]);
    expect(usendteUker("s1", [t("t1", "2027-01-05")], [o()])).toEqual([]);
  });
  it("et utkast låser ikke timene", () => {
    const u = usendteUker("s1", [t("t1", "2027-01-05")], [o({ sendt: null, linjer: [] })]);
    expect(u).toHaveLength(1);
    expect(u[0]!.utkast?.id).toBe("o1");
    expect(u[0]!.usendt).toHaveLength(1);
  });
  it("regner sum med påslag bare på materiellet, og ingen sum uten timepris", () => {
    expect(regningSum(o({ materiell: [{ tekst: "Svill", belop: 1000 }], paaslag: 12.5 }))).toEqual({ timer: 4, arbeid: 2760, materiell: 1000, paaslag: 125, sum: 3885 });
    expect(regningSum(o({ timepris: null })).sum).toBeNull();
  });
  it("sier fra om timer som er rettet eller slettet etter sending", () => {
    expect(endretEtterSending(o(), [t("t1", "2027-01-05")])).toBe(0);
    expect(endretEtterSending(o(), [t("t1", "2027-01-05", 5)])).toBe(1);
    expect(endretEtterSending(o(), [])).toBe(1);
  });
  it("status: kontrollfristen er 14 dager fra sending", () => {
    expect(regningStatus(o(), "2027-01-25")).toMatchObject({ slag: "venter", frist: "2027-01-25" });
    expect(regningStatus(o(), "2027-01-26").slag).toBe("stille");
    expect(regningStatus(o({ svar: "innsigelse", svar_dato: "2027-01-20" }), "2027-01-26")).toMatchObject({ slag: "innsigelse", frist: "2027-01-27" });
    expect(regningStatus(o({ svar: "innsigelse", svar_dato: "2027-01-20", avklart: "2027-01-21" }), "2027-01-26").slag).toBe("avklart");
  });
  it("frist for å sende først når uka er ferdig, onsdag uka etter", () => {
    const x = { saker: [s], timer: [t("t1", "2027-01-05")], oppgaver: [] };
    expect(regningFrister(x, "2027-01-10")).toEqual([]);
    expect(regningFrister(x, "2027-01-11")).toMatchObject([{ slag: "regning", dato: "2027-01-13", uke: 1, hva: "Send ukeoppgaven for uke 1 (sak 4)" }]);
    expect(regningFrister({ ...x, oppgaver: [o()] }, "2027-01-12")).toEqual([]);
    expect(regningFrister({ ...x, oppgaver: [o({ svar: "innsigelse", svar_dato: "2027-01-12" })] }, "2027-01-12")).toMatchObject([{ slag: "regningsvar", dato: "2027-01-19" }]);
  });
  it("avklarte saker kan gå på regning; avviste, lukkede og vanlige saker gjør det ikke", () => {
    const f = (y: Partial<NsSak>) => regningFrister({ saker: [{ ...s, ...y }], timer: [t("t1", "2027-01-05")], oppgaver: [] }, "2027-01-12").length;
    expect([f({ status: "avklart" }), f({ status: "avvist" }), f({ status: "lukket" }), f({ regning: false })]).toEqual([1, 0, 0, 0]);
  });
  it("fristmotoren: ukeoppgavene er kravet, så «send spesifisert krav» faller bort, og lista sier hva som skal gjøres", () => {
    const k = { id: "k1", standard: "8405", overtakelse: null, sluttfrist: null, varsel_dager: 5 } as NsKontrakt;
    const v = [{ sak_id: "s1", retning: "ut" as const, type: "varsel" as const, sendt: "2027-01-02", svar_tid: "2027-01-03" }];
    const egne = regningFrister({ saker: [s], timer: [t("t1", "2027-01-05")], oppgaver: [] }, "2027-01-14");
    const f = frister(k, [s], v, [], "2027-01-14", [], egne);
    expect(f.some((y) => y.slag === "krav")).toBe(false);
    expect(frister(k, [{ ...s, regning: false }], v, [], "2027-01-14").some((y) => y.slag === "krav")).toBe(true);
    expect(gjorNaa({ standard: "8405", frister: f, saker: [s], forslag: [], signaler: [] }, "2027-01-14").find((g) => g.id.startsWith("regning:")))
      .toMatchObject({ tittel: "Send ukeoppgaven for uke 1: «Råte»", niva: "over", mal: { sak: "s1" } });
  });
  it("henviser bare til punkter som er kontrollert", () => {
    expect(regningHenvisning("8405")).toBe("NS 8405 pkt. 31.4");
    expect(regningHenvisning("8415")).toBe("");
  });
  it("sier fra om timer uten beskrivelse", () => {
    expect(regningMangler(tilLinjer([t("a", "2027-01-05", 4, { beskrivelse: " " }), t("b", "2027-01-05")], () => "Ola"))).toEqual(["1 timeføring mangler beskrivelse av arbeidet."]);
  });
  it("lager PDF, også når timene går over flere sider", async () => {
    const f = (n: string) => new Uint8Array(readFileSync(`public/fonter/${n}`));
    const lag = (n: number) => lagRegningPdf({ firma: "Firma AS", bunn: "Firma AS", prosjekt: "Fasade", motpart: "byggherren", motpartNavn: "Borettslaget", kontrakt: "NS 8405", sak: { nr: 4, tittel: "Råte" }, ukenr: 1, periode: "4. jan. – 10. jan. 2027", dato: "11. jan. 2027", utarbeidetAv: "Nina",
      o: { ...o({ materiell: [{ tekst: "Svill", belop: 1000 }], paaslag: 12 }), linjer: Array.from({ length: n }, () => o().linjer[0]!) }, dag: (i) => i }, { R: f("Barlow-Regular.ttf"), B: f("Barlow-SemiBold.ttf"), T: f("BarlowCondensed-ExtraBoldItalic.ttf") });
    const kort = await PDFDocument.load(await lag(3));
    expect(kort.getTitle()).toBe("Regningsarbeid uke 1 – sak 4");
    expect(kort.getPageCount()).toBeLessThanOrEqual(2);
    expect((await PDFDocument.load(await lag(60))).getPageCount()).toBeGreaterThan(2);
  });
  it("demoen: sendt oppgave låses, får svar, og kan ikke slettes", async () => {
    const api = await innlogget("lars@demo.no");
    let d = await api.hent();
    const uker = usendteUker("ns4", d.timer, d.regningsoppgaver!);
    expect(uker).toHaveLength(1);
    const linjer = tilLinjer(uker[0]!.usendt, () => "Henrik Vik");
    await expect(api.lagreRegning({ sak_id: "ns4", uke: uker[0]!.uke, sendt: linjer[0]!.dato })).rejects.toThrow(/verken timer/);
    const id = await api.lagreRegning({ sak_id: "ns4", uke: uker[0]!.uke, linjer, timepris: 690, sendt: "2099-01-01" });
    d = await api.hent();
    expect(usendteUker("ns4", d.timer, d.regningsoppgaver!)).toEqual([]);
    await expect(api.lagreRegning({ id, sak_id: "ns4", uke: uker[0]!.uke, timepris: 1 })).rejects.toThrow(/kan ikke endres/);
    await expect(api.slettRegning(id)).rejects.toThrow(/kan ikke slettes/);
    await api.lagreRegning({ id, sak_id: "ns4", uke: uker[0]!.uke, svar: "godkjent", svar_dato: "2099-01-02" });
    expect((await api.hent()).regningsoppgaver!.find((x) => x.id === id)!.svar).toBe("godkjent");
  });
});
