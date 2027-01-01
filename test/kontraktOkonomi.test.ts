import { describe, expect, it } from "vitest";
import { kontraktOkonomi } from "../src/lib/kontraktOkonomi";
import type { NsSak, RegTillegg } from "../src/lib/ns";

const idag = "2026-12-19";
const k = { id: "k1", prosjekt_id: "p1", kontraktssum: 1_000_000, dagmulkt_promille: 1, sluttfrist: "2027-03-01", overtakelse: null };
const prosjekt = { id: "p1", aktiv: true, estimert_timer: 400, visma_kalkyle_timer: null };
const sak = (id: string, nr: number, status: NsSak["status"], belop: number | null, type: NsSak["type"] = "endring"): NsSak =>
  ({ id, nr, kontrakt_id: "k1", prosjekt_id: "p1", type, tittel: `Sak ${nr}`, oppdaget: "2026-11-01", status, beskrivelse: "", meldt_av: null, ansvarlig_id: null, avvik_id: null, dagbok_id: null, belop, dager: null, opprettet: "2026-11-01T10:00:00Z" });
const till = (id: string, status: RegTillegg["status"], pris: number, timer: number, sak_id: string | null = null, opprettet = "2026-12-15T10:00:00Z"): RegTillegg & { opprettet: string } =>
  ({ id, prosjekt_id: "p1", tittel: id, pris, timer, status, sak_id, signert_navn: "", signert_tid: null, opprettet });
/** toLocaleString("nb-NO") bruker hardt mellomrom */
const ms = (s: string | undefined) => (s ?? "").replace(/\u00a0/g, " ");
const timer = (n: number) => [{ prosjekt_id: "p1", timer: n }, { prosjekt_id: "p2", timer: 999 }];

describe("kontraktOkonomi", () => {
  it("regner kontraktsverdi, fakturert fra Visma, i spill og timer mot ramme", () => {
    const o = kontraktOkonomi(k, {
      prosjekt, kalkyle: 400, timer: timer(200),
      saker: [sak("s1", 1, "krav", 80_000), sak("s2", 2, "avklart", 50_000), sak("s3", 3, "varslet", 30_000)],
      tillegg: [till("t1", "signert", 50_000, 40, "s2"), till("t2", "fakturert", 20_000, 10), till("t3", "utkast", 30_000, 20, "s1"), till("t4", "avvist", 99_000, 99)],
      ordrer: [
        { prosjekt_id: "p1", kunde_nr: 500, transaksjonstype: 1, ordretype: 1, fakturert: 300_000, kostnad: 0 },
        { prosjekt_id: "p1", kunde_nr: 500, transaksjonstype: 1, ordretype: 5, fakturert: 999_999, kostnad: 0 }, // tilbud
        { prosjekt_id: "p1", kunde_nr: 1, transaksjonstype: 1, ordretype: 1, fakturert: 0, kostnad: 120_000 },     // eget kundenr
      ],
      egetKundenr: 1,
    }, idag);
    expect(o.godkjenteTillegg).toBe(70_000);
    expect(o.kontraktsverdi).toBe(1_070_000);
    expect(o.fakturertKilde).toBe("visma");
    expect(o.fakturert).toBe(300_000);
    expect(o.gjenstar).toBe(770_000);
    expect(o.materiell).toBe(120_000);
    expect(o.ikkeFakturerteTillegg).toBe(50_000);
    expect(o.venterTillegg).toBe(30_000);
    // Sak 1: krav 80 000 minus tillegg 30 000 på saken = 50 000; sak 3: 30 000; sak 2 er avklart
    expect(o.apneKrav).toBe(80_000);
    expect(o.iSpill).toBe(110_000);
    expect(o.timer).toMatchObject({ brukt: 200, kalkyle: 400, tillegg: 50, ramme: 450, igjen: 250 });
    expect(o.signaler.map((s) => ms(s.hva))).toContain("kr 50 000 i godkjente tillegg er ikke fakturert");
  });

  it("bruker fakturerte tillegg når Visma ikke har salgsordrer", () => {
    const o = kontraktOkonomi(k, { prosjekt, kalkyle: 400, timer: [], saker: [], tillegg: [till("t2", "fakturert", 20_000, 10)] }, idag);
    expect(o.fakturertKilde).toBe("tillegg");
    expect(o.fakturert).toBe(20_000);
  });

  it("gir signal når timene er brukt opp, og når arbeidet ligger foran faktureringen", () => {
    const over = kontraktOkonomi(k, { prosjekt, kalkyle: 400, timer: timer(430), saker: [], tillegg: [] }, idag);
    expect(over.signaler[0]).toMatchObject({ niva: "hoy", hva: "30 t over kalkylen" });

    const foran = kontraktOkonomi(k, {
      prosjekt, kalkyle: 400, timer: timer(300), saker: [], tillegg: [],
      ordrer: [{ prosjekt_id: "p1", kunde_nr: 500, transaksjonstype: 1, ordretype: 1, fakturert: 200_000, kostnad: 0 }],
    }, idag);
    expect(foran.signaler.map((s) => s.hva)).toContain("Arbeidet ligger foran faktureringen");
  });

  it("gir signal for tillegg som har ventet lenge og varslede saker uten beløp", () => {
    const o = kontraktOkonomi(k, {
      prosjekt, kalkyle: 400, timer: [], saker: [sak("s1", 1, "varslet", null), sak("s2", 2, "varslet", null)],
      tillegg: [till("t1", "utkast", 24_500, 22, "s1", "2026-11-20T10:00:00Z"), till("t2", "utkast", 5_000, 2, null, "2026-12-18T10:00:00Z")],
    }, idag);
    const hva = o.signaler.map((s) => s.hva);
    expect(hva).toContain("1 tillegg har ventet på byggherren i over 14 dager");
    expect(hva).toContain("Sak 2 er varslet uten beløp");
    expect(o.signaler.find((s) => s.hva.startsWith("1 tillegg"))?.sak_id).toBe("s1");
  });

  it("regner dagmulkt når sluttfristen er passert og prosjektet ikke er overtatt", () => {
    const o = kontraktOkonomi({ ...k, sluttfrist: "2026-12-09" }, { prosjekt, kalkyle: null, timer: [], saker: [], tillegg: [] }, idag);
    expect(o.signaler[0]).toMatchObject({ niva: "hoy", hva: "Sluttfristen er passert med 10 dager" });
    expect(ms(o.signaler[0]!.detalj)).toContain("kr 1 250 per hverdag, kr 11 250 så langt");
    const overtatt = kontraktOkonomi({ ...k, sluttfrist: "2026-12-09", overtakelse: "2026-12-08" }, { prosjekt, kalkyle: null, timer: [], saker: [], tillegg: [] }, idag);
    expect(overtatt.signaler).toHaveLength(0);
  });

  it("sier fra om timer på en sak som ikke er varslet, og når tilleggene nærmer seg 15 %", () => {
    const x = { prosjekt, kalkyle: null, timer: [{ prosjekt_id: "p1", timer: 9, sak_id: "s1" }, { prosjekt_id: "p1", timer: 4, sak_id: "s2" }], saker: [sak("s1", 1, "ny", null, "irregulaer"), sak("s2", 2, "varslet", 1, "irregulaer")] };
    const o = kontraktOkonomi(k, { ...x, tillegg: [till("t1", "signert", 160_000, 0)] }, idag);
    expect(o.signaler.filter((s) => s.niva === "hoy").map((s) => s.hva)).toEqual(["9 t er ført på sak 1 uten at den er varslet", "Tilleggene er 16 % av kontraktssummen"]);
    expect(kontraktOkonomi(k, { ...x, tillegg: [till("t1", "signert", 110_000, 0)] }, idag).signaler.some((s) => s.hva.startsWith("Tilleggene er"))).toBe(false);
  });

  it("sluttfristen flyttes med godkjent fristforlengelse", () => {
    const x = { prosjekt, kalkyle: null, timer: [], tillegg: [], saker: [{ ...sak("s1", 1, "avklart", null), dager: 20 }] };
    const o = kontraktOkonomi({ ...k, sluttfrist: "2026-12-09" }, x, idag);
    expect(o.signaler.some((s) => s.hva.startsWith("Sluttfristen er passert"))).toBe(false);
  });

  it("uten Visma brukes beløpet ført på kontrakten, og Visma går foran når ordrene finnes", () => {
    const x = { prosjekt, kalkyle: 100, timer: [{ prosjekt_id: "p1", timer: 60 }], tillegg: [], saker: [] };
    const o = kontraktOkonomi({ ...k, fakturert_hittil: 200_000 }, x, idag);
    expect(o).toMatchObject({ fakturertKilde: "manuell", fakturert: 200_000, gjenstar: 800_000 });
    expect(o.signaler.map((s) => s.hva)).toContain("Arbeidet ligger foran faktureringen");
    const ordrer = [{ prosjekt_id: "p1", kunde_nr: 1, transaksjonstype: 1, ordretype: 1, fakturert: 500_000, kostnad: 0 }];
    expect(kontraktOkonomi({ ...k, fakturert_hittil: 200_000 }, { ...x, ordrer }, idag)).toMatchObject({ fakturertKilde: "visma", fakturert: 500_000 });
    // Ikke ført noe sted: ingen falske signaler om at faktureringen henger etter
    expect(kontraktOkonomi(k, x, idag).signaler.map((s) => s.hva)).not.toContain("Arbeidet ligger foran faktureringen");
  });
});
