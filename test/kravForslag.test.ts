import { describe, expect, it } from "vitest";
import { kravForslag, sakFraForslag, vurderTekst } from "../src/lib/kravForslag";

const idag = "2026-12-19";
const k = { id: "k1", prosjekt_id: "p1", varsel_dager: 5 };
const tom = { dagbok: [], avvik: [], timer: [], saker: [], avvist: [] };
const db = (id: string, dato: string, tekst: string, hindringer = "", prosjekt_id = "p1") => ({ id, prosjekt_id, ansatt_id: "a1", dato, tekst, hindringer });

describe("vurderTekst", () => {
  it.each([
    ["Byggeleder ba oss flytte vinduet 30 cm.", "Arbeid utenfor beskrivelsen", "irregulaer"],
    ["Ekstra lekting på gavlen. Ikke med i beskrivelsen.", "Arbeid utenfor beskrivelsen", "irregulaer"],
    ["Styret vil ha annen farge på beslagene", "Arbeid utenfor beskrivelsen", "irregulaer"],
    ["Feil på tegning for balkong 3", "Manglende eller feil underlag", "medvirkning"],
    ["Venter på svar fra arkitekten om rekkverk", "Manglende eller feil underlag", "medvirkning"],
    ["Ingen forsinkelser på morgenen, men ventet på kran etter lunsj", "Venting og hindringer", "medvirkning"],
    ["Czekaliśmy 3 godziny na rusztowanie", "Venting og hindringer", "medvirkning"],
    ["Brak rysunków balkonu", "Manglende eller feil underlag", "medvirkning"],
    ["Ventet 3 timer på stillaset", "Venting og hindringer", "medvirkning"],
    ["Rørleggeren var ikke ferdig på badet", "Venting og hindringer", "medvirkning"],
    ["Fant råte i svillen under vinduet", "Uforutsette forhold", "annet"],
    ["Måtte jobbe helg for å rekke fristen", "Forsering", "forsering"],
    ["Mye plunder med adkomsten i dag", "Plunder og heft", "plunder_heft"],
    ["Mer enn beskrevet: 40 m² ekstra kledning", "Arbeid utenfor beskrivelsen", "irregulaer"],
  ] as [string, string, string][])("«%s» → %s", (tekst, grunn, type) => {
    expect(vurderTekst(tekst)).toMatchObject({ grunn, type });
  });

  it("vanlig arbeid gir ikke forslag", () => {
    for (const t of ["Montert kledning på østveggen.", "Lektet og beiset vindskier.", "Rydding og avfall til container", "", "Ingen venting i dag", "Uten forsinkelser", "Hengt opp stoppeklosser og heftet duk",
      "Montert ventilasjon", "Fant ikke råte", "Bytte ut skruer i lister"])
      expect(vurderTekst(t)).toBeNull();
  });
});

describe("kravForslag", () => {
  it("finner forslag i dagbok, avvik og timer på prosjektet, og regner fristen for å varsle", () => {
    const ut = kravForslag(k, {
      ...tom,
      dagbok: [db("d1", "2026-12-17", "Montert kledning.", "Ventet på stillaset hele formiddagen."), db("d2", "2026-12-18", "Montert kledning."), db("d3", "2026-12-18", "Ventet", "", "p2")],
      avvik: [{ id: "a1", prosjekt_id: "p1", meldt_av: "a2", tittel: "Råte i bunnsvill", beskrivelse: "", opprettet: "2026-12-14T08:00:00Z" }],
      timer: [
        { id: "t1", prosjekt_id: "p1", ansatt_id: "a1", dato: "2026-12-16", beskrivelse: "Ekstra beslag byggeleder ba om" },
        { id: "t2", prosjekt_id: "p1", ansatt_id: "a2", dato: "2026-12-16", beskrivelse: "Ekstra beslag byggeleder ba om" },
      ],
    }, idag);
    expect(ut.map((f) => `${f.kilde}:${f.kilde_id}`)).toEqual(["avvik:a1", "timer:t1", "dagbok:d1"]);
    expect(ut[0]).toMatchObject({ varsleInnen: "2026-12-19", dagerIgjen: 0, grunn: "Uforutsette forhold" });
    expect(ut[2]).toMatchObject({ varsleInnen: "2026-12-22", dagerIgjen: 3, treff: "Ventet" });
  });

  it("hopper over det som allerede er en sak, er avvist eller er eldre enn 30 dager", () => {
    const ut = kravForslag(k, {
      ...tom,
      dagbok: [db("d1", "2026-12-17", "Ventet på stillaset"), db("d2", "2026-12-17", "Byggeleder ba om noe nytt"), db("d3", "2026-11-01", "Ventet på stillaset"), db("d4", "2026-12-18", "Ventet igjen")],
      saker: [{ kontrakt_id: "k1", dagbok_id: "d1", avvik_id: null }],
      avvist: [{ kontrakt_id: "k1", kilde: "dagbok", kilde_id: "d2" }, { kontrakt_id: "annen", kilde: "dagbok", kilde_id: "d4" }],
    }, idag);
    expect(ut.map((f) => f.kilde_id)).toEqual(["d4"]);
  });

  it("foreslår ikke timer som alt er ført på en sak", () => {
    const t = { id: "t1", prosjekt_id: k.prosjekt_id, ansatt_id: "a", dato: "2026-12-17", beskrivelse: "Ventet på tegninger" };
    expect(kravForslag(k, { ...tom, timer: [t] }, idag)).toHaveLength(1);
    expect(kravForslag(k, { ...tom, timer: [{ ...t, sak_id: "s1" }] }, idag)).toHaveLength(0);
  });

  it("lager tittel og beskrivelse til saken, koblet til dagboken", () => {
    const [f] = kravForslag(k, { ...tom, dagbok: [db("d1", "2026-12-18", "Montert kledning.", "Ventet over 3 timer på at stillaset på gavlen ble flyttet.")] }, idag);
    const s = sakFraForslag(f!);
    expect(s).toMatchObject({ type: "medvirkning", tittel: "Ventet over 3 timer på at stillaset på gavlen ble flyttet.", dagbok_id: "d1", avvik_id: null });
    expect(s.beskrivelse).toBe("Montert kledning.");
    expect(new Date(s.oppdaget).getDate()).toBe(18);
  });
});
