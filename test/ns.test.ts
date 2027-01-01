import { describe, it, expect } from "vitest";
import { frister, leggTilMnd, niva, preklusiv, epostHolder, punkt, lesTall, fraSkjema, tilSkjema, sorterSaker, aapenSak, delMelding, meldTekstFra, MELD_TYPER, SAKTYPER, type Kontrakt, type Sak, type Varsel } from "../src/lib/ns";

const k: Kontrakt = { id: "k", standard: "8405", overtakelse: null, sluttfrist: null, varsel_dager: 5 };
const sak = (id: string, nr: number, type: Sak["type"], oppdaget: string, status: Sak["status"] = "ny"): Sak => ({ id, nr, type, tittel: `Sak ${nr}`, oppdaget, status });

describe("NS-regler", () => {
  it("preklusive frister etter standard", () => {
    expect(preklusiv("8405", "irregulaer")).toBe(true);
    expect(preklusiv("8417", "plunder_heft")).toBe(true);
    expect(preklusiv("8406", "irregulaer")).toBe(false);
    expect(preklusiv("8405", "endring")).toBe(false);
  });
  it("e-post som skriftlig må avtales i NS 8405 og 8406", () => {
    expect(epostHolder("8405", false)).toBe(false);
    expect(epostHolder("8405", true)).toBe(true);
    expect(epostHolder("8416", false)).toBe(false);
  });
  it("punkthenvisninger følger standarden underentreprisen speiler", () => {
    expect(punkt("8415", "plunder_heft")).toBe("pkt. 25.3");
    expect(punkt("8407", "medvirkning")).toBe("pkt. 34.1.2");
    expect(punkt("8406", "mengde")).toBe("");
  });
});

describe("fristmotoren", () => {
  it("månedsaritmetikk tåler månedsslutt", () => {
    expect(leggTilMnd("2026-12-31", 2)).toBe("2027-02-28");
    expect(leggTilMnd("2027-03-15", 2)).toBe("2027-05-15");
  });
  it("nivå", () => {
    expect(niva("2027-01-09", "2027-01-10")).toBe("over");
    expect(niva("2027-01-10", "2027-01-10")).toBe("idag");
    expect(niva("2027-01-12", "2027-01-10")).toBe("snart");
    expect(niva("2027-01-30", "2027-01-10")).toBe("ok");
  });
  it("usendt varsel gir frist, og passert frist går til daglig leder", () => {
    const f = frister(k, [sak("a", 1, "irregulaer", "2027-01-02T09:00:00Z")], [], [], "2027-01-10");
    expect(f).toHaveLength(1);
    expect(f[0]).toMatchObject({ dato: "2027-01-07", niva: "over", hvem: "daglig_leder", preklusiv: true, sak_id: "a" });
  });
  it("sendt varsel fjerner varselfristen og gir oppfølging av svar", () => {
    const v: Varsel[] = [{ sak_id: "a", retning: "ut", type: "varsel", sendt: "2027-01-03T10:00:00Z", svar_tid: null }];
    const f = frister(k, [sak("a", 1, "medvirkning", "2027-01-02T09:00:00Z", "varslet")], v, [], "2027-01-05");
    expect(f.map((x) => x.hva)).toEqual(["Følg opp svar fra byggherren (sak 1)", "Send spesifisert krav (sak 1)"]);
    expect(f[0]!.dato).toBe("2027-01-10");
    const medSvar = frister(k, [sak("a", 1, "medvirkning", "2027-01-02T09:00:00Z", "varslet")], [{ ...v[0]!, svar_tid: "2027-01-04T08:00:00Z" }], [], "2027-01-05");
    expect(medSvar.map((x) => [x.hva, x.dato])).toEqual([["Ta stilling til svaret fra byggherren (sak 1)", "2027-01-11"], ["Send spesifisert krav (sak 1)", "2027-01-24"]]);
  });
  it("lukkede saker gir ingen frist, og endringsordrer gir frist for kravet, ikke for varsling", () => {
    const f = frister(k, [sak("a", 1, "endring", "2027-01-02"), sak("b", 2, "mengde", "2027-01-02", "lukket")], [], [], "2027-01-03");
    expect(f.map((x) => [x.hva, x.dato])).toEqual([["Send spesifisert krav (sak 1)", "2027-01-23"]]);
  });
  it("et avslag fra byggherren stopper ikke oppfølgingen, men et nyere brev fra oss gjør det", () => {
    const krav: Varsel = { sak_id: "a", retning: "ut", type: "krav", sendt: "2027-01-03T10:00:00Z", svar_tid: null };
    const nei: Varsel = { sak_id: "a", retning: "inn", type: "innsigelse", sendt: "2027-01-08T10:00:00Z", svar_tid: null };
    const s = [sak("a", 1, "medvirkning", "2027-01-02", "krav")];
    expect(frister(k, s, [krav, nei], [], "2027-01-09").map((x) => x.hva)).toEqual(["Ta stilling til svaret fra byggherren (sak 1)"]);
    expect(frister(k, [{ ...s[0]!, status: "bestridt" }], [krav, nei], [], "2027-01-09")).toHaveLength(0);
  });
  it("søksmålsfrist åtte måneder etter overtakelse for krav som ikke er avklart – også avviste, men ikke etter NS 8406", () => {
    const o = { ...k, overtakelse: "2027-01-31", sluttoppstilling_sendt: "2027-02-10" };
    const saker = [sak("a", 1, "endring", "2026-10-01", "avvist"), sak("b", 2, "endring", "2026-10-01", "bestridt"), sak("c", 3, "endring", "2026-10-01", "avklart")];
    const f = frister(o, saker, [], [], "2027-02-15");
    expect(f.map((x) => [x.sak_id, x.dato, x.preklusiv])).toEqual([["a", "2027-09-30", true], ["b", "2027-09-30", true]]);
    expect(frister({ ...o, standard: "8406" }, saker, [], [], "2027-02-15")).toHaveLength(0);
  });
  it("i underentreprise går varslene til hovedentreprenøren", () => {
    expect(frister({ ...k, standard: "8415" }, [sak("a", 1, "mengde", "2027-01-02")], [], [], "2027-01-03")[0]!.hva).toBe("Varsle hovedentreprenøren: Sak 1 (sak 1)");
  });
  it("sluttoppstilling to måneder etter overtakelse, og kontraktsfrister sorteres etter hast", () => {
    const f = frister({ ...k, overtakelse: "2027-03-15" }, [], [],
      [{ id: "1", type: "sluttfrist", tittel: "Ferdig fasade", dato: "2027-03-01", dagmulkt: true, ferdig: false },
       { id: "2", type: "delfrist", tittel: "Stillas ned", dato: "2027-02-01", dagmulkt: false, ferdig: true }], "2027-02-27");
    expect(f.map((x) => x.hva)).toEqual(["Ferdig fasade (dagmulkt)", "Send sluttoppstilling med alle krav og forbehold"]);
    // Et forbehold på en sak (her eller på en annen kontrakt) fjerner ikke fristen – det gjør bare «sendt» på kontrakten
    const o = { id: "x", standard: "8405" as const, overtakelse: "2026-12-01", sluttfrist: null, varsel_dager: 5 };
    const fb = [{ sak_id: "annen", retning: "ut" as const, type: "forbehold" as const, sendt: "2026-11-01T09:00:00Z", svar_tid: null }];
    expect(frister(o, [], fb, [], "2026-12-10")).toHaveLength(1);
    expect(frister({ ...o, sluttoppstilling_sendt: "2026-12-09" }, [], fb, [], "2026-12-10")).toHaveLength(0);
    expect(f[1]!.dato).toBe("2027-05-15");
  });
});

describe("kontraktsskjemaet", () => {
  it("leser kroner med mellomrom og komma, og tomt felt blir null", () => {
    expect(lesTall("2 450 000")).toBe(2450000);
    expect(lesTall("kr 1 250,50")).toBe(1250.5);
    expect(lesTall("")).toBeNull();
    expect(Number.isNaN(lesTall("mye"))).toBe(true);
  });

  it("gjør skjemaet om til en rad med samme grenser som databasen", () => {
    const f = { ...tilSkjema(), kontraktssum: "2 450 000", dagmulkt: "1", sluttfrist: "2027-03-01", bh_navn: " Eva Lie ", bh_epost: "eva@demo.no" };
    const r = fraSkjema(f, "p4");
    expect("ok" in r && r.ok).toMatchObject({ prosjekt_id: "p4", standard: "8405", kontraktssum: 2450000, dagmulkt_promille: 1, sluttfrist: "2027-03-01", overtakelse: null, varsel_dager: 5, bh_navn: "Eva Lie" });
    expect("ok" in r && "id" in r.ok).toBe(false);
    expect(fraSkjema({ ...f, varsel_dager: "0" }, "p4")).toHaveProperty("feil");
    expect(fraSkjema({ ...f, varsel_dager: "31" }, "p4")).toHaveProperty("feil");
    expect(fraSkjema({ ...f, dagmulkt: "150" }, "p4")).toHaveProperty("feil");
    expect(fraSkjema({ ...f, kontraktssum: "to millioner" }, "p4")).toHaveProperty("feil");
    expect(fraSkjema({ ...f, bh_epost: "eva.demo.no" }, "p4")).toHaveProperty("feil");
  });

  it("en lagret kontrakt kan fylles inn i skjemaet og lagres uendret", () => {
    const k = { id: "kt1", prosjekt_id: "p4", standard: "8407" as const, kontraktssum: 1000000.5, dagmulkt_promille: 1.5, sluttfrist: "2027-01-10", overtakelse: null, varsel_dager: 7,
      sikkerhet: "Garanti", bh_navn: "Per", bh_epost: "per@x.no", bh_telefon: "1", epost_skriftlig: true, bh_skjema: true, notat: "n", opprettet_av: null, opprettet: "", oppdatert: "" };
    const r = fraSkjema(tilSkjema(k), k.prosjekt_id, k.id);
    expect("ok" in r && r.ok).toMatchObject({ id: "kt1", standard: "8407", kontraktssum: 1000000.5, dagmulkt_promille: 1.5, varsel_dager: 7, epost_skriftlig: true, bh_skjema: true });
  });

  it("åpne saker kommer først, nyeste først", () => {
    const s = sorterSaker([{ nr: 1, status: "ny" as const }, { nr: 2, status: "avklart" as const }, { nr: 3, status: "varslet" as const }]);
    expect(s.map((x) => x.nr)).toEqual([3, 1, 2]);
    expect(aapenSak({ status: "bestridt" })).toBe(true);
    expect(aapenSak({ status: "lukket" })).toBe(false);
  });
});

describe("Meld hendelse", () => {
  it("første linje blir tittel, resten beskrivelse", () => {
    expect(delMelding("  Byggeleder ba oss flytte vinduet\r\nSto ikke på tegningen.\n")).toEqual({ tittel: "Byggeleder ba oss flytte vinduet", beskrivelse: "Sto ikke på tegningen." });
    expect(delMelding("   ")).toEqual({ tittel: "", beskrivelse: "" });
  });
  it("lang første linje kuttes ved et mellomrom, og hele teksten blir beskrivelse", () => {
    const lang = "Byggeleder Eva Lie ba oss i dag om å flytte alle vinduene i tredje etasje 30 cm mot nord fordi arkitekten har endret fasaden";
    const r = delMelding(lang);
    expect(r.tittel.length).toBeLessThanOrEqual(80);
    expect(r.tittel.endsWith(" …")).toBe(true);
    expect(lang.startsWith(r.tittel.slice(0, -2))).toBe(true);
    expect(r.beskrivelse).toBe(lang);
  });
  it("teksten fylles inn fra avvik og dagbok", () => {
    expect(meldTekstFra({ tittel: "Feil mål på tegning", beskrivelse: " Vindu V3 " })).toBe("Feil mål på tegning\nVindu V3");
    expect(meldTekstFra({ tekst: "Montert vinduer", hindringer: "Venter på tegninger fra arkitekt" })).toBe("Venter på tegninger fra arkitekt");
    expect(meldTekstFra({ tekst: " Montert vinduer ", hindringer: "" })).toBe("Montert vinduer");
  });
  it("snekkeren velger blant typene som oppstår på byggeplassen", () => {
    expect(MELD_TYPER.every((t) => t in SAKTYPER)).toBe(true);
    expect(MELD_TYPER).not.toContain("endring");
    expect(MELD_TYPER).not.toContain("indeks");
  });
});
