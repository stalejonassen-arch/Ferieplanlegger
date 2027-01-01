import { describe, expect, it } from "vitest";
import { kontraktOkonomi } from "../src/lib/kontraktOkonomi";
import { dagmulkt, type NsSak } from "../src/lib/ns";
import { lesProsent, prognose, type Fremdrift } from "../src/lib/prognose";

const k = { id: "k1", prosjekt_id: "p1", standard: "8405" as const, kontraktssum: 1_000_000, dagmulkt_promille: 1, sluttfrist: "2027-02-01", overtakelse: null };
const f = (dato: string, prosent: number, kontrakt_id = "k1"): Fremdrift => ({ id: dato, kontrakt_id, dato, prosent, merknad: "", registrert_av: null });
const timer = [{ prosjekt_id: "p1", dato: "2026-12-10", timer: 300 }, { prosjekt_id: "p1", dato: "2027-01-05", timer: 50 }, { prosjekt_id: "p2", dato: "2026-12-10", timer: 900 }];
const sak = (status: NsSak["status"], dager: number) => ({ kontrakt_id: "k1", status, dager });
const idag = "2027-01-06";

describe("prognose", () => {
  it("er tom uten anslag, og ser bort fra andre kontrakter og framtidige anslag", () => {
    expect(prognose(k, { fremdrift: [f("2027-01-01", 50, "k2"), f("2027-02-01", 90)], timer, ramme: 400, saker: [] }, idag)).toBeNull();
  });

  it("regner timer ved ferdig jobb fra timene fram til anslaget, ikke timene etterpå", () => {
    const p = prognose(k, { fremdrift: [f("2027-01-01", 60)], timer, ramme: 400, saker: [], timepris: 700 }, idag)!;
    expect(p.brukt).toBe(300);
    expect(p.timerVedSlutt).toBeCloseTo(500);
    expect(p.avvikTimer).toBeCloseTo(100);
    expect(p.avvikKr).toBeCloseTo(70_000);
    expect(p.ferdig).toBeNull(); // ett anslag sier ikke noe om tempo
    expect(p.alder).toBe(5);
  });

  it("regner ikke timer for tidlig i jobben", () => {
    expect(prognose(k, { fremdrift: [f("2027-01-01", 5)], timer, ramme: 400, saker: [] }, idag)!.timerVedSlutt).toBeNull();
  });

  it("regner ferdigdato fra tempoet, og teller bare godkjent fristforlengelse", () => {
    // 20 prosentpoeng på 20 dager = 1 om dagen, 40 igjen → 10. februar
    const p = prognose(k, { fremdrift: [f("2026-12-12", 40), f("2027-01-01", 60)], timer, ramme: 400, saker: [sak("avklart", 4), sak("varslet", 3), sak("avvist", 9)] }, idag)!;
    expect(p.tempo).toBeCloseTo(7);
    expect(p.ferdig).toBe("2027-02-10");
    expect(p.frist).toBe("2027-02-05");
    expect(p).toMatchObject({ dagerGodkjent: 4, dagerKrevd: 3, forsinket: 5 });
    expect(p.dagmulkt).toBe(5_000); // 6.–10. februar, uten søndag 7.
  });

  it("gir ingen ferdigdato når jobben står stille, og bruker ikke en treg start fra lenge siden", () => {
    expect(prognose(k, { fremdrift: [f("2026-12-12", 60), f("2027-01-01", 60)], timer, ramme: 400, saker: [] }, idag)!.ferdig).toBeNull();
    const p = prognose(k, { fremdrift: [f("2026-09-01", 0), f("2026-12-22", 50), f("2027-01-01", 60)], timer, ramme: 400, saker: [] }, idag)!;
    expect(p.tempo).toBeCloseTo(7);
  });

  it("er i tide når prognosen treffer før fristen", () => {
    const p = prognose(k, { fremdrift: [f("2026-12-22", 40), f("2027-01-01", 80)], timer, ramme: 400, saker: [] }, idag)!;
    expect(p).toMatchObject({ ferdig: "2027-01-06", forsinket: 0, dagmulkt: null });
  });
});

describe("dagmulkt", () => {
  it("teller hverdager, har tak på 10 % av summen med mva, og krever sum og sats", () => {
    expect(dagmulkt(k, "2027-01-01", "2027-01-08")).toMatchObject({ dager: 6, perDag: 1_250, sum: 7_500, tak: false });
    expect(dagmulkt(k, "2026-01-01", "2026-12-31")).toMatchObject({ sum: 125_000, tak: true });
    expect(dagmulkt({ ...k, kontraktssum: null }, "2027-01-01", "2027-01-08")).toBeNull();
  });
});

describe("signaler fra prognosen", () => {
  const prosjekt = { id: "p1", aktiv: true, estimert_timer: 400 };
  const x = { prosjekt, kalkyle: 400, timer, saker: [], tillegg: [], fremdrift: [f("2026-12-12", 40), f("2027-01-01", 60)] };
  it("sier fra før fristen og kalkylen ryker", () => {
    const hva = kontraktOkonomi(k, x, idag).signaler;
    expect(hva.map((s) => s.hva)).toEqual(expect.arrayContaining(["Prognose: ferdig 9 dager etter fristen", "Prognose: 100 t over kalkylen når jobben er ferdig"]));
    expect(hva.find((s) => s.hva.includes("etter fristen"))!.detalj).toContain("Ingen åpne saker krever fristforlengelse");
  });
  it("minner om nytt anslag etter 14 dager, og er stille etter overtakelse", () => {
    expect(kontraktOkonomi(k, x, "2027-01-20").signaler.map((s) => s.hva)).toContain("Ferdiggraden er ikke oppdatert på 19 dager");
    expect(kontraktOkonomi({ ...k, overtakelse: "2027-01-05" }, x, idag).signaler.filter((s) => s.hva.startsWith("Prognose"))).toHaveLength(0);
  });
});

describe("lesProsent", () => {
  it("leser tall med og uten prosenttegn", () => {
    expect(lesProsent("65 %")).toEqual({ ok: 65 });
    expect(lesProsent("62,5")).toEqual({ ok: 62.5 });
    for (const s of ["", "101", "-5", "halvveis"]) expect(lesProsent(s)).toHaveProperty("feil");
  });
});
