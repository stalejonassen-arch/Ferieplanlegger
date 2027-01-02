import { afterEach, describe, expect, it } from "vitest";
import { gjorNaa, naarTekst } from "../src/lib/gjorNaa";
import { EN_MALER, EN_TEKST } from "../src/lib/en";
import { frister } from "../src/lib/ns";
import { _settOrdbokForTest, oversett } from "../src/lib/sprak";

const idag = "2027-01-02";
const k = { id: "k", standard: "8405" as const, overtakelse: null, sluttfrist: null, varsel_dager: 5 };
const s1 = { id: "s1", nr: 1, type: "irregulaer" as const, tittel: "Ekstra lekting", oppdaget: "2026-12-30", status: "ny" as const };
const s2 = { ...s1, id: "s2", nr: 2, tittel: "Tegninger", oppdaget: "2026-12-13", status: "varslet" as const };
const v2 = { sak_id: "s2", retning: "ut" as const, type: "varsel" as const, sendt: "2026-12-15", svar_tid: null };
const grunn = { standard: "8405" as const, saker: [s1, s2], frister: frister(k, [s1, s2], [v2], [], idag), forslag: [], signaler: [] };

describe("Gjør dette nå", () => {
  it("sier når det må gjøres", () => {
    expect(naarTekst("2026-12-22", idag)).toBe("Skulle vært gjort 22. des.");
    expect(naarTekst(idag, idag)).toBe("I dag");
    expect(naarTekst("2027-01-03", idag)).toBe("Innen i morgen");
    expect(naarTekst("2027-01-04", idag)).toBe("Innen mandag 4. jan.");
  });
  it("setter det som kan gi tapt krav foran en passert purring", () => {
    const l = gjorNaa(grunn, idag);
    expect(l[0]).toMatchObject({ tittel: "Varsle byggherren om «Ekstra lekting»", dato: "2027-01-04", mal: { sak: "s1" } });
    expect(l[1]).toMatchObject({ tittel: "Etterlys svar på «Tegninger»", niva: "over" });
  });
  it("bruker hovedentreprenøren når vi er underentreprenør", () => {
    const l = gjorNaa({ ...grunn, standard: "8415" }, idag);
    expect(l[0]!.tittel).toBe("Varsle hovedentreprenøren om «Ekstra lekting»");
  });
  it("sier ikke at et krav er trygt når fristen er gått ut", () => {
    const f = frister(k, [{ ...s1, oppdaget: "2026-12-10" }], [], [], idag);
    expect(gjorNaa({ ...grunn, frister: f }, idag)[0]!.hvorfor).toBe("Fristen er gått ut. Varsle med en gang.");
  });
  it("samler forslagene på én linje, og viser ikke signal om en sak som alt står der", () => {
    const l = gjorNaa({ ...grunn, forslag: [{ varsleInnen: "2027-01-05" }, { varsleInnen: "2027-01-02" }],
      signaler: [{ niva: "hoy", hva: "9 t på sak 1", sak_id: "s1" }, { niva: "hoy", hva: "Prognose" }, { niva: "middels", hva: "Lite" }] }, idag);
    expect(l.filter((g) => g.id === "forslag")).toMatchObject([{ tittel: "Vurder 2 hendelser som kan gi krav", dato: "2027-01-02", niva: "idag" }]);
    expect(l.filter((g) => g.id.startsWith("signal:")).map((g) => g.tittel)).toEqual(["Prognose"]);
    expect(l.at(-1)!.mal).toEqual({ fane: "okonomi" });
  });
  it("er tom når ingenting haster", () => {
    expect(gjorNaa({ ...grunn, frister: [] }, idag)).toEqual([]);
  });
});

describe("Gjør dette nå på andre språk", () => {
  afterEach(() => _settOrdbokForTest("nb"));
  it("oversetter datoen inne i teksten, men ikke det brukeren har skrevet", () => {
    _settOrdbokForTest("en", { tekst: EN_TEKST, maler: EN_MALER });
    expect(oversett("Innen mandag 4. jan.")).toBe("By Monday 4. Jan");
    expect(oversett("Skulle vært gjort 22. des.")).toBe("Should have been done 22. Dec");
    expect(oversett("Varsle hovedentreprenøren om «Bytte vinduet på lørdag 9. jan.»")).toBe("Notify the main contractor about “Bytte vinduet på lørdag 9. jan.”");
  });
});
