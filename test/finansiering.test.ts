import { describe, expect, it } from "vitest";
import { maanedssum, nedtelling, sorter, status, trapp, type Finansiering } from "../src/lib/finansiering";

const f = (objekt: string, startdato: string, sluttdato: string, terminbelop: number): Finansiering =>
  ({ id: objekt, kreditor: "Brage Finans", avtalenr: "", type: "leasing", objekt, regnr: "", startdato, sluttdato, terminbelop, mva: true, merknad: "" });
const toyota = f("Toyota", "2024-08-01", "2027-07-31", 5437.69);
const ford = f("Ford", "2025-07-01", "2028-06-30", 5596.57);

describe("finansiering", () => {
  it("teller måneder igjen og løpetid", () => {
    const s = status(toyota, "2026-12-02");
    expect(s.totalt).toBe(36);
    expect(s.igjen).toBe(8);
    expect(s.ferdig).toBe(false);
    expect(nedtelling(s)).toBe("8 måneder");
    expect(nedtelling(status(ford, "2026-12-02"))).toBe("1 år og 7 måneder");
  });
  it("viser dager den siste måneden og ferdig etter sluttdato", () => {
    expect(nedtelling(status(toyota, "2027-07-21"))).toBe("10 dager");
    expect(status(toyota, "2027-08-01").ferdig).toBe(true);
    expect(nedtelling(status(toyota, "2027-08-01"))).toBe("Ferdig nedbetalt");
  });
  it("sorterer, summerer og viser hvordan kostnaden faller", () => {
    expect(sorter([ford, toyota], "2026-12-02").map((x) => x.id)).toEqual(["Toyota", "Ford"]);
    const sum = maanedssum([ford, toyota], "2026-12-02");
    expect(sum.antall).toBe(2);
    expect(sum.ink).toBeCloseTo((5437.69 + 5596.57) * 1.25, 1);
    const t = trapp([ford, toyota], "2026-12-02");
    expect(t[0]!.fra).toBe("2027-08-01");
    expect(t[1]!.igjen).toBe(0);
  });
});
