import { describe, it, expect } from "vitest";
import { readFileSync } from "node:fs";
import { fristTekst, fristvarsler, kontraktPaa, trinn, type FvAnsatt, type FvKontrakt } from "../src/lib/fristvarsel";
import { bruker, settModul } from "../src/lib/moduler";
import type { KontraktFrist, NsSak, NsVarsel } from "../src/lib/ns";

const idag = "2026-12-01";
const k = (x: Partial<FvKontrakt> = {}): FvKontrakt => ({
  id: "k1", prosjekt_id: "p1", standard: "8405", overtakelse: null, sluttfrist: null, varsel_dager: 5, kontraktssum: null, dagmulkt_promille: null,
  sikkerhet: "", bh_navn: "", bh_epost: "", bh_telefon: "", epost_skriftlig: true, bh_skjema: false, notat: "",
  opprettet_av: "pl", opprettet: "2026-10-01T10:00:00Z", oppdatert: "2026-10-01T10:00:00Z", bedrift_id: 1, ...x,
});
const sak = (x: Partial<NsSak>): NsSak => ({
  id: "s1", nr: 1, kontrakt_id: "k1", prosjekt_id: "p1", type: "irregulaer", tittel: "Ekstra lekting", beskrivelse: "", oppdaget: "2026-11-28T10:00:00Z",
  status: "ny", meldt_av: null, ansvarlig_id: null, avvik_id: null, dagbok_id: null, belop: null, dager: null, opprettet: "2026-11-28T10:00:00Z", ...x,
});
const ansatte: FvAnsatt[] = [
  { id: "pl", navn: "Nina", rolle: "ansatt", aktiv: true, sprak: null, bedrift_id: 1 },
  { id: "ans", navn: "Per", rolle: "ansatt", aktiv: true, sprak: "pl", bedrift_id: 1 },
  { id: "dl", navn: "Lars", rolle: "leder", aktiv: true, sprak: null, bedrift_id: 1 },
  { id: "annen", navn: "Fremmed", rolle: "leder", aktiv: true, sprak: null, bedrift_id: 2 },
  { id: "slutta", navn: "Gammel", rolle: "ansatt", aktiv: false, sprak: null, bedrift_id: 1 },
];
const prosjekter = [{ id: "p1", navn: "Blomstergata 3", aktiv: true }];
const kjor = (x: { kontrakter?: FvKontrakt[]; saker?: NsSak[]; varsler?: NsVarsel[]; kfrister?: KontraktFrist[]; prosjekter?: typeof prosjekter }, dag = idag) =>
  fristvarsler({ kontrakter: [k()], saker: [], varsler: [], kfrister: [], ansatte, prosjekter, ...x }, dag);

describe("Fristvarsler", () => {
  it("referat fra byggemøtet som ikke er gått gjennom: push til den som registrerte kontrakten, purring til daglig leder", () => {
    const m = { id: "m1", kontrakt_id: "k1", nr: 2, tittel: "", dato: "2026-11-24", referat_mottatt: "2026-11-27", gjennomgatt: null, innsigelse_sendt: null };
    // Fristen er 2.12 (5 dager etter 27.11)
    expect(fristvarsler({ kontrakter: [k()], saker: [], varsler: [], kfrister: [], moter: [m], ansatte, prosjekter }, idag).map((x) => [x.ansatt_id, x.frist.slag])).toEqual([["pl", "referat"]]);
    expect(fristvarsler({ kontrakter: [k()], saker: [], varsler: [], kfrister: [], moter: [m], ansatte, prosjekter }, "2026-12-03").map((x) => [x.ansatt_id, x.purring])).toEqual([["pl", false], ["dl", true]]);
    expect(fristvarsler({ kontrakter: [k()], saker: [], varsler: [], kfrister: [], moter: [{ ...m, gjennomgatt: "2026-11-28" }], ansatte, prosjekter }, idag)).toHaveLength(0);
    // Møter på en annen bedrifts kontrakt gir ingenting her
    expect(fristvarsler({ kontrakter: [k()], saker: [], varsler: [], kfrister: [], moter: [{ ...m, kontrakt_id: "fremmed" }], ansatte, prosjekter }, idag)).toHaveLength(0);
  });
  it("frist snart: push til ansvarlig på saken, ikke til daglig leder", () => {
    // Oppdaget 28.11, varslingsfrist 5 dager → 3.12 (2 dager igjen)
    const v = kjor({ saker: [sak({ ansvarlig_id: "ans" })] });
    expect(v.map((x) => [x.ansatt_id, x.purring, x.frist.niva])).toEqual([["ans", false, "snart"]]);
    expect(v[0]!.logg).toEqual({ type: expect.stringMatching(/^frist:snart:/), id: "ans" });
  });

  it("uten ansvarlig går varselet til den som registrerte kontrakten; har hen sluttet, til leder", () => {
    expect(kjor({ saker: [sak({})] }).map((x) => x.ansatt_id)).toEqual(["pl"]);
    expect(kjor({ kontrakter: [k({ opprettet_av: "slutta" })], saker: [sak({})] }).map((x) => x.ansatt_id)).toEqual(["dl"]);
  });

  it("passert frist: prosjektleder og purring til daglig leder i samme bedrift", () => {
    const v = kjor({ saker: [sak({ oppdaget: "2026-11-20T10:00:00Z" })] });
    expect(v.map((x) => [x.ansatt_id, x.purring])).toEqual([["pl", false], ["dl", true]]);
    expect(v.every((x) => x.logg.type.startsWith("frist:over0:"))).toBe(true);
  });

  it("purringen gjentas én gang per uke etter fristen, med ny nøkkel", () => {
    const f = { niva: "over" as const, dato: "2026-11-20" };
    expect(trinn(f, "2026-11-21")).toBe("over0");
    expect(trinn(f, "2026-11-27")).toBe("over0");
    expect(trinn(f, "2026-11-28")).toBe("over1");
    expect(trinn({ niva: "ok", dato: "2026-12-30" }, idag)).toBeNull();
    const s = [sak({ oppdaget: "2026-11-10T10:00:00Z" })];
    const a = kjor({ saker: s }, "2026-11-16"), b = kjor({ saker: s }, "2026-11-17"), c = kjor({ saker: s }, "2026-11-23");
    expect(a[0]!.logg).toEqual(b[0]!.logg); // samme uke: samme nøkkel, push_logg stopper duplikatet
    expect(c[0]!.logg.type).not.toBe(a[0]!.logg.type);
  });

  it("ingen varsel for frister langt fram, ferdige delfrister, avklarte saker eller avsluttede prosjekter", () => {
    expect(kjor({ saker: [sak({ oppdaget: "2026-11-30T10:00:00Z" })], kfrister: [] }, idag).length).toBe(0); // 5.12 er «ok»
    expect(kjor({ saker: [sak({ status: "avklart", oppdaget: "2026-11-01T10:00:00Z" })] })).toEqual([]);
    expect(kjor({ kfrister: [{ id: "f", kontrakt_id: "k1", type: "delfrist", tittel: "Fasade nord", dato: "2026-11-30", dagmulkt: true, ferdig: true }] })).toEqual([]);
    expect(kjor({ saker: [sak({ oppdaget: "2026-11-01T10:00:00Z" })], prosjekter: [{ ...prosjekter[0]!, aktiv: false }] })).toEqual([]);
  });

  it("delfrist i dag går til den som registrerte kontrakten", () => {
    const v = kjor({ kfrister: [{ id: "f", kontrakt_id: "k1", type: "delfrist", tittel: "Fasade nord ferdig", dato: idag, dagmulkt: true, ferdig: false }] });
    expect(v.map((x) => [x.ansatt_id, x.frist.niva])).toEqual([["pl", "idag"]]);
    expect(fristTekst(v[0]!, null)).toEqual({ tittel: "Frist i dag: Blomstergata 3", tekst: "Fasade nord ferdig (dagmulkt). Frist 1.12.", url: "/#p/p1/kontrakt", tag: expect.any(String) });
  });

  it("teksten følger mottakerens språk og sier fra når kravet kan gå tapt", () => {
    const [v] = kjor({ saker: [sak({ ansvarlig_id: "ans" })] });
    const t = fristTekst(v!, "pl");
    expect(t.tittel).toBe("Termin wkrótce: Blomstergata 3");
    expect(t.tekst).toMatch(/^Varsle byggherren: Ekstra lekting \(sak 1\)\. Termin 3\.12\. Roszczenie może przepaść/);
    const purring = kjor({ saker: [sak({ oppdaget: "2026-11-20T10:00:00Z" })] }).find((x) => x.purring)!;
    expect(fristTekst(purring, null).tittel).toBe("Passert frist: Blomstergata 3");
  });

  it("modulen må være slått på (samme regel som i appen)", () => {
    for (const av of [[], ["kontrakt"], settModul([], "kontrakt", true), ["kontraktpaa", "kontrakt"]]) {
      expect(kontraktPaa(av)).toBe(bruker({ modulerAv: av }, "kontrakt"));
    }
    expect(kontraktPaa(null)).toBe(false);
  });

  it("edge-funksjonen bruker samme fristmotor og logger hvert varsel", () => {
    const f = readFileSync("supabase/functions/paaminnelse/index.ts", "utf8");
    expect(f).toContain('from "../../../src/lib/fristvarsel.ts"');
    expect(f).toContain('jobb") === "frister"');
    expect(f).toMatch(/push_logg"\)\.insert\(v\.logg\)/);
    const m = readFileSync("supabase/migrations/0087_kontrakt.sql", "utf8");
    expect(m).toContain("paaminnelse?jobb=frister");
  });
});

describe("Fristoversikt for daglig leder", () => {
  const kt = (id: string, prosjekt_id: string) => k({ id, prosjekt_id });
  const prosj = [{ id: "p1", navn: "Blomstergata 3", aktiv: true }, { id: "p2", navn: "Amfi Moa", aktiv: true }, { id: "p3", navn: "Ferdig jobb", aktiv: false }];
  const x = {
    kontrakter: [kt("k1", "p1"), kt("k2", "p2"), kt("k3", "p3")],
    saker: [sak({ oppdaget: "2026-11-20T10:00:00Z" }), sak({ id: "s2", kontrakt_id: "k2", prosjekt_id: "p2", oppdaget: "2026-11-29T10:00:00Z" }),
      sak({ id: "s3", kontrakt_id: "k3", prosjekt_id: "p3", oppdaget: "2026-11-01T10:00:00Z" })],
    varsler: [], prosjekter: prosj,
    kfrister: [{ id: "f", kontrakt_id: "k2", type: "delfrist" as const, tittel: "Fasade nord", dato: "2026-12-10", dagmulkt: true, ferdig: false }],
  };
  it("samler frister fra alle aktive prosjekter, passert først", async () => {
    const { fristoversikt } = await import("../src/lib/ns");
    const l = fristoversikt(x, idag);
    expect(l.map((f) => [f.prosjekt, f.niva])).toEqual([["Blomstergata 3", "over"], ["Amfi Moa", "snart"]]);
    // Med 14 dager kommer delfristen 10.12 med; avsluttede prosjekter er aldri med
    const alle = fristoversikt(x, idag, 14);
    expect(alle.map((f) => f.hva)).toContain("Fasade nord (dagmulkt)");
    expect(alle.some((f) => f.prosjekt_id === "p3")).toBe(false);
  });
});
