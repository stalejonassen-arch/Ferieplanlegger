import { describe, expect, it } from "vitest";
import { pagaendeTimer, pipen, prosjektRest } from "../src/lib/pipen";
import type { Data } from "../src/lib/ferie";

const p = (id: string, x: Record<string, unknown> = {}) => ({ id, visma_nr: null, navn: id, kunde_id: null, adresse: "", estimert_timer: null, start: null, slutt: null, aktiv: true, ...x });
const t = (prosjekt_id: string | null, dato: string, timer: number, ansatt_id = "a1", fakturerbar = true) => ({ prosjekt_id, dato, timer, ansatt_id, fakturerbar });

describe("timer i pipen", () => {
  const naa = new Date("2026-12-03T12:00:00Z");
  const d = {
    prosjekter: [
      p("Ikke startet", { estimert_timer: 100, planlagt_start: "2027-01-10" }),
      p("Fra Visma", { visma_kalkyle_timer: 40 }),
      p("Pågår", { estimert_timer: 80 }),
      p("Over", { estimert_timer: 10 }),
      p("Gammel", { estimert_timer: 50 }),
      p("Uten kalkyle"),
      p("Avsluttet", { estimert_timer: 30, aktiv: false }),
      p("Ståle, utstyr, arbeidsklær", { estimert_timer: 20 }),
    ],
    timer: [
      t("Pågår", "2026-12-01", 30), t("Pågår", "2026-12-02", 10, "a2"),
      t("Over", "2026-11-20", 12),
      t("Gammel", "2026-05-01", 20),
    ],
    tillegg: [{ prosjekt_id: "Pågår", status: "signert", timer: 10 }, { prosjekt_id: "Pågår", status: "ny", timer: 99 }],
    stempling: [{ ansatt_id: "a3", prosjekt_id: "Pågår", dato: "2026-12-03", fra: "07:00", startet: "2026-12-03T06:00:00Z" }],
    reklamasjonProsjekt: null, serviceProsjekt: null,
  } as unknown as Data;

  it("regner ut venter, pågår og totalt med økter som pågår nå", () => {
    const r = pipen(d, "2026-12-03", naa);
    expect(r.venter.map((x) => x.p.id)).toEqual(["Ikke startet", "Fra Visma"]);
    expect(r.sumVenter).toBe(140);
    // Pågår: 80 + 10 (signert tillegg) − 40 ført − 6 t som pågår nå = 44
    const pag = r.pagar.find((x) => x.p.id === "Pågår")!;
    expect(pag.ramme).toBe(90);
    expect(pag.fort).toBe(46);
    expect(pag.igjen).toBe(44);
    expect(pag.inne).toHaveLength(1);
    expect(r.pagar[0].p.id).toBe("Pågår"); // de med folk inne først
    const over = r.pagar.find((x) => x.p.id === "Over")!;
    expect(over.igjen).toBe(0);
    expect(over.over).toBe(2);
    expect(r.sumPagar).toBe(44);
    expect(r.stille.map((x) => x.p.id)).toEqual(["Gammel"]);
    expect(r.utenKalkyle.map((x) => x.id)).toEqual(["Uten kalkyle"]);
    expect(r.sum).toBe(184);
    // a1 og a2 har ført fakturerbare timer de siste 28 dagene
    expect(r.snekkere).toBe(2);
    expect(r.uker).toBe(2.5);
  });

  it("økt som pågår avrundes til kvarter, og prosjektRest regner med den", () => {
    expect(pagaendeTimer({ startet: "2026-12-03T10:50:00Z" } as never, naa)).toBe(1.25);
    expect(pagaendeTimer({ startet: "2026-12-04T10:50:00Z" } as never, naa)).toBe(0);
    const r = prosjektRest(d, d.prosjekter[2], naa);
    expect(r.pagaende).toBe(6);
    expect(r.igjen).toBe(44);
  });
});

describe("ingen arbeidstimer", () => {
  it("0 lagt inn i ByggLogg går foran Visma og holder prosjektet utenfor pipen", async () => {
    const { kalkyle, kalkyleFraVisma } = await import("../src/lib/timer");
    expect(kalkyle({ estimert_timer: 0, visma_kalkyle_timer: 33 })).toBe(0);
    expect(kalkyleFraVisma({ estimert_timer: 0, visma_kalkyle_timer: 33 })).toBe(false);
    expect(kalkyle({ estimert_timer: null, visma_kalkyle_timer: 33 })).toBe(33);
    const d = { prosjekter: [p("Varer", { estimert_timer: 0, visma_kalkyle_timer: 33 })], timer: [], tillegg: [], stempling: [] } as unknown as Data;
    const r = pipen(d, "2026-12-03");
    expect(r.venter).toHaveLength(0);
    expect(r.utenKalkyle).toHaveLength(0);
  });
});
