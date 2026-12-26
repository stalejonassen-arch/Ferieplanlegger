import { describe, expect, it } from "vitest";
import { vaerVarsel, type VaerTime } from "../src/lib/vaer";

const t = (x: Partial<VaerTime>): VaerTime => ({ tid: "2026-12-28T07:00:00Z", temp: 6, vind: 4, retning: 180, nedbor: 0, symbol: "cloudy", ...x }) as VaerTime;

describe("farevarsel for været", () => {
  it("er tomt uten data og på en rolig dag", () => {
    expect(vaerVarsel([])).toEqual([]);
    expect(vaerVarsel([t({}), t({})])).toEqual([]);
  });
  it("varsler om nedbør, vind og is", () => {
    expect(vaerVarsel([t({ nedbor: 6 }), t({ nedbor: 7 })])[0]).toContain("Mye nedbør i dag (13 mm)");
    expect(vaerVarsel([t({ vind: 18 })])[0]).toContain("sikre stillas");
    expect(vaerVarsel([t({ kast: 22 })])[0]).toContain("Vindkast");
    expect(vaerVarsel([t({ temp: -1 })])).toEqual(["Kuldegrader – fare for is og glatte tak"]);
  });
});

describe("oversettelse av farevarsel", () => {
  it("alle varsler treffer en mal på polsk, engelsk og litauisk", async () => {
    const bok = [(await import("../src/lib/pl")).PL_MALER, (await import("../src/lib/en")).EN_MALER, (await import("../src/lib/lt")).LT_MALER];
    const varsler = [...vaerVarsel([t({ vind: 18, nedbor: 13, temp: -1 })]), ...vaerVarsel([t({ kast: 22 })])].map((v) => `${v}.`);
    expect(varsler).toHaveLength(4);
    for (const maler of bok) for (const v of varsler) {
      const m = maler.find(([rx]) => new RegExp(rx).test(v))!;
      expect(m, v).toBeTruthy();
      expect(v.replace(new RegExp(m[0]), m[1])).not.toMatch(/materialer|glatte/);
    }
  });
});
