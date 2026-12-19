import { describe, expect, it } from "vitest";
import { lesOrdrenr, lesProsjektliste, lesTimer, sammeKunde } from "../src/lib/prosjektliste";
import { pipen } from "../src/lib/pipen";
import type { Data } from "../src/lib/ferie";

// Utdrag av Haralds «Timer prosjekt 2025.xlsx» (Ark1): A kunde, B jobb, C timer, D dager/folk, E ordrenr, F selger, G merknad, H dato
const ark: (string | number | null)[][] = [
  ["Kunde:", "Prosjekt: Type", "Timer", "Ant dager", "Ordrenr:", "Selger", "Merknad", "Dato:"],
  [null, "Stan og David"],
  ["Kamilla Haram", "Dør og vindu", 50, "6,25 dager", null, "Harald", "Dører og vindu står på NL", "17.  18  19. Sept"],
  ["Maria Hellevik", "Reparere løtak", 32, "2 dager 2- mann", null, null, "Ta med stilas", "29.09.2025  Ferdig"],
  ["Svein Hugo Flem", "Vindu og pipe/luftehatter", "36 + 4", "5 dager", null, "Harald", "tilegg", "Pipe/Luftehatter ferdig"],
  ["Kjell Arne Olsen", "Skifte av takvindu", 26, null, 4258, "Harald", "(Haster)", "Ferdig, men lekkasje"],
  [null, "År 2026"],
  ["Jan Arne Longva", "Skifte vindu og bordkledning", 174, "ca 22 dager", null, "Harald", "Vindu ikkje bestilt", "Utgår"],
  ["Peter Klokk", "Skifte vindu", 42, null, 3970, "Harald", "Vindu står på NL", "PÅBEGYNT"],
  ["Åsmuind Ulla", "Skifte vindu og dører + altan", 103, null, "5942+5592", "Harald", "Etter sommerferie?", "August /Sept"],
  ["Kyrre Rogne ", "Pipehatt lekkasje", "Timebasis"],
  [null, "År 2027"],
  ["Åsrunn Myklebust", "Oppussing av bad", 140, "kr 198,625", null, null, "Tilbud sendt 05.11.2026"],
  ["NL Austnes", "Nytt tak og vegger", 360, "?", null, "Jim Kato"],
  ["Rolf Vegard Verpeide", "Råteskade hytte Ulla", "Ca            24", "3 dager", null, "Harald", "Utførast pr time"],
  [null, null, "1902t"],
  [null, "REKLAMASJON:"],
  ["Marianne Rønstad", "Portfelt øydelagt", "Reklamasjon", "Svein"],
  [null, "Svein"],
  ["Arild Flem", "Skifte ytterdør og 1 stk vindu", 23, "ca 3 dager", null, "Harald", "Svein  dør og vindu komt"],
  [null, "MATERIALLVEVERANSER"],
  ["Mowi", "Mannskaps hus", null, null, null, null, "Precut og Takstoler"],
  [null, "\" LEVERTE TILBUD  2025 / 26\""],
  ["Kunde:", "Prosjekt: Type", "Timer"],
  ["Knut anders Hjelsseth", "Skifte vindu ", 16, null, null, "Harald", "Tilbud sendt 02.10.25"],
  ["Severin Longva", "Garasje og tilbygg soverom", null, null, "592 t", null, "Tilbud sendt 30.03.2026"],
  ["Magne Åkre", "Garasje kun material", "ikkje arb", 464395, null, "Harald", "Tilbud sendt 02.12.2025"],
  [null, "Bestillinger"],
  ["Gunnar standal", "Vindu nordan", null, null, 4844, null, "Levering 3.-7. nov"],
  [null, "TILBUD / SYNFARING VI SKAL PÅ:"],
  ["Lisa Alvestad", "Gamlebanken 2 vegger + 1 stk vindu", null, "95 22 99 26"],
];

describe("prosjektlista i Excel", () => {
  it("leser timer og ordrenr", () => {
    expect(lesTimer("36 + 4")).toBe(40);
    expect(lesTimer("Ca            24")).toBe(24);
    expect(lesTimer("480 t")).toBe(480);
    expect(lesTimer("Timebasis")).toBeNull();
    expect(lesTimer("ikkje arb")).toBeNull();
    expect(lesTimer("kr 198,625")).toBeNull();
    expect(lesOrdrenr("5942+5592")).toEqual([5942, 5592]);
    expect(lesOrdrenr(4258)).toEqual([4258]);
  });

  it("tar med aktive jobber og tilbud, men ikke ferdige, utgåtte, reklamasjoner, materialer og bestillinger", () => {
    const r = lesProsjektliste(ark);
    const navn = r.map((x) => `${x.kunde.trim()}|${x.status}|${x.timer}`);
    expect(navn).toEqual([
      "Kamilla Haram|aktiv|50",
      "Svein Hugo Flem|aktiv|40",
      "Peter Klokk|aktiv|42",
      "Åsmuind Ulla|aktiv|103",
      "Kyrre Rogne|aktiv|null",
      "Åsrunn Myklebust|tilbud|140",
      "NL Austnes|aktiv|360",
      "Rolf Vegard Verpeide|aktiv|24",
      "Arild Flem|aktiv|23",
      "Knut anders Hjelsseth|tilbud|16",
      "Severin Longva|tilbud|592",
    ]);
    expect(r.find((x) => x.kunde === "Åsmuind Ulla")!.ordrenr).toEqual([5942, 5592]);
    expect(r.find((x) => x.kunde === "Arild Flem")!.seksjon).toBe("Svein");
  });

  it("kjenner igjen kunden", () => {
    expect(sammeKunde("Peter Klokk", "Klokk, Peter")).toBe(true);
    expect(sammeKunde("Kamilla Haram", "Anne Kristina Haram")).toBe(false);
    expect(sammeKunde("Pettersen", "Ola Pettersen")).toBe(true);
    expect(sammeKunde("Lie", "Ola Lie")).toBe(false);
  });

  it("gir kalkyle til prosjekter uten, og tar jobber som bare står i lista med i pipen", () => {
    const rader = lesProsjektliste(ark);
    const p = (id: string, x: Record<string, unknown> = {}) => ({ id, visma_nr: null, navn: id, kunde_id: null, adresse: "", estimert_timer: null, start: null, slutt: null, aktiv: true, ...x });
    const d = {
      prosjekter: [
        p("ulla", { kunde_id: "k1", navn: "Vindu og altan" }),               // ordrenr 5592 → 103 t fra lista
        p("klokk", { kunde_id: "k2", estimert_timer: 50 }),                  // har egen kalkyle → 50, lista dekket
        p("arild", { kunde_id: "k3" }),                                      // kundenavn → 23 t fra lista
      ],
      kunder: [{ id: "k1", navn: "Åsmuind Ulla" }, { id: "k2", navn: "Klokk Peter" }, { id: "k3", navn: "Flem, Arild" }],
      ordrer: [{ visma_ordrenr: 5592, prosjekt_id: "ulla" }, { visma_ordrenr: 3970, prosjekt_id: "klokk" }],
      timer: [{ prosjekt_id: "klokk", dato: "2026-12-01", timer: 10, ansatt_id: "a1", fakturerbar: true }],
      tillegg: [], stempling: [], reklamasjonProsjekt: null, serviceProsjekt: null,
      prosjektliste: { filnavn: "Timer prosjekt 2025.xlsx", rader, oppdatert: "2026-12-06T12:00:00Z" },
    } as unknown as Data;
    const r = pipen(d, "2026-12-06", new Date("2026-12-06T12:00:00Z"));
    const ulla = r.venter.find((x) => x.p.id === "ulla")!;
    expect(ulla.ramme).toBe(103);
    expect(ulla.fraListe).toBe(true);
    expect(r.venter.find((x) => x.p.id === "arild")!.ramme).toBe(23);
    expect(r.pagar.find((x) => x.p.id === "klokk")!.ramme).toBe(50);
    // Bare i lista: Kamilla 50, Svein Hugo 40, Rolf Vegard 24 (NL Austnes er internt, Kyrre har ingen timer)
    const bare = r.venter.filter((x) => x.bareListe).map((x) => x.liste!.kunde);
    expect(bare).toEqual(["Kamilla Haram", "Svein Hugo Flem", "Rolf Vegard Verpeide"]);
    expect(r.sumVenter).toBe(103 + 23 + 50 + 40 + 24);
    expect(r.tilbud.map((x) => x.liste!.kunde)).toEqual(["Åsrunn Myklebust", "Knut anders Hjelsseth", "Severin Longva"]);
    expect(r.sumTilbud).toBe(140 + 16 + 592);
    expect(r.utenKalkyle).toHaveLength(0);
  });
});
