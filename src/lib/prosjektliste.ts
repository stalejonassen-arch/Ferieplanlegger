// Prosjektlista i Excel som prosjektlederen fører selv (Haralds «Timer prosjekt»): én rad per jobb med kunde,
// type jobb, kalkulerte timer, ordrenr, selger, merknad og status. Lista er delt i seksjoner med en overskrift i
// kolonne B (År 2026, År 2027, Svein, Reklamasjon, Materialleveranser, Leverte tilbud, Bestillinger, Synfaring …).
// Kolonner: A kunde · B jobb · C timer · D dager/folk · E ordrenr · F selger · G merknad · H dato/status.

type Celle = string | number | null;

export type ListeStatus = "aktiv" | "tilbud";

export interface ListeRad {
  rad: number;          // radnummer i Excel
  kunde: string;
  jobb: string;
  timer: number | null; // null = timebasis, reklamasjon, ukjent
  ordrenr: number[];
  folk: string;         // kolonne D (dager/hvem), som tekst
  selger: string;
  merknad: string;
  dato: string;         // kolonne H, som tekst
  seksjon: string;
  status: ListeStatus;
}

export interface Prosjektliste { filnavn: string; rader: ListeRad[]; oppdatert: string }

const tekst = (c: Celle) => (c == null ? "" : String(c)).replace(/\s+/g, " ").trim();

/** «36 + 4» → 40, «Ca 24» → 24, «480 t» → 480, 50 → 50. Tekst uten tall (Timebasis, ?) → null. */
export function lesTimer(c: Celle): number | null {
  if (typeof c === "number") return c > 0 && c < 20000 ? c : null;
  const s = tekst(c).toLowerCase().replace(/,/g, ".");
  if (!s || /ikkje arb|ikke arb|kun mat|kr\b|kr /.test(s)) return null;
  const tall = s.match(/\d+(?:\.\d+)?/g);
  if (!tall) return null;
  // Bare tall, pluss, «ca», «t»/«timer» og mellomrom
  if (!/^(ca\.?\s*)?[\d.\s+]+(t|timar|timer)?\s*$/.test(s)) return null;
  const sum = tall.reduce((n, x) => n + Number(x), 0);
  return sum > 0 && sum < 20000 ? sum : null;
}

/** «5942+5592» → [5942, 5592]. Bare 3–6-sifrede tall. */
export const lesOrdrenr = (c: Celle): number[] =>
  typeof c === "number" ? (c >= 100 && c < 1e6 ? [Math.round(c)] : []) : (tekst(c).match(/\b\d{3,6}\b/g) ?? []).map(Number);

type Seksjon = "arbeid" | "tilbud" | "hopp";

/** Hva slags seksjon en overskrift starter */
export function seksjonFor(overskrift: string): Seksjon {
  const s = overskrift.toLowerCase();
  if (/reklamasjon/.test(s)) return "hopp";
  if (/materi[ae]l|material/.test(s)) return "hopp";
  if (/leverte tilbud/.test(s)) return "tilbud";
  if (/bestilling/.test(s)) return "hopp";
  if (/synfaring|befaring|tilbud\s*\//.test(s)) return "hopp";
  return "arbeid";
}

/** Ferdig: H er «FERDIG», «Ferdig, men …» eller «29.09.2025 Ferdig». Utgått: «Utgår». */
const ferdig = (h: string) => /^ferdig\b/i.test(h) || /^[\d.\-/ ]+ferdig\s*$/i.test(h) || /^utg[åa]r\b/i.test(h) || /^(avlyst|kansellert)\b/i.test(h);

/** Leser arket til jobbrader. Ferdige og utgåtte jobber, reklamasjoner, rene materialleveranser og bestillinger tas ikke med. */
export function lesProsjektliste(rader: Celle[][]): ListeRad[] {
  const ut: ListeRad[] = [];
  let seksjon: Seksjon = "arbeid";
  let navn = "";
  rader.forEach((r, i) => {
    const [a, b, c, dd, e, f, g, h] = Array.from({ length: 8 }, (_, k) => r[k] ?? null);
    const kunde = tekst(a), jobb = tekst(b);
    if (!kunde) {
      // Overskrift i kolonne B (og ingen kunde): ny seksjon. Sumlinjer («1902t») har ingen tekst i B.
      if (jobb && !/^"?\s*$/.test(jobb) && !/^\d/.test(jobb)) { seksjon = seksjonFor(jobb); navn = jobb.replace(/^"+|"+$/g, "").trim(); }
      return;
    }
    if (/^kunde:?$/i.test(kunde)) return; // kolonneoverskrift
    if (seksjon === "hopp") return;
    const merknad = tekst(g), dato = tekst(h);
    if (ferdig(dato) || /^utg[åa]r\b/i.test(merknad)) return;
    if (/^reklamasjon$/i.test(tekst(c))) return;
    let timer = lesTimer(c);
    // I «Leverte tilbud» står timene ofte i kolonne E («480 t»)
    if (seksjon === "tilbud" && timer == null) timer = lesTimer(e);
    const tilbud = seksjon === "tilbud" || /tilbud sendt|synfaring og pris/i.test(merknad);
    if (seksjon === "tilbud" && timer == null) return; // rene materialtilbud
    ut.push({
      rad: i + 1, kunde, jobb, timer,
      ordrenr: seksjon === "tilbud" ? [] : lesOrdrenr(e),
      folk: tekst(dd), selger: tekst(f), merknad, dato, seksjon: navn, status: tilbud ? "tilbud" : "aktiv",
    });
  });
  return ut;
}

/** Normaliserte ord i et kundenavn, for å finne kunden i ByggLogg */
export const navneord = (s: string) =>
  s.toLowerCase().normalize("NFKC").replace(/[^a-zæøåäöüéèáàóò0-9 ]+/g, " ").split(/\s+/).filter((w) => w.length > 1 && w !== "v" && w !== "as");

/** Alle ordene i lista-navnet finnes i kundenavnet (minst to ord, eller ett ord på minst fem bokstaver) */
export function sammeKunde(liste: string, kunde: string): boolean {
  const a = navneord(liste), b = new Set(navneord(kunde));
  if (!a.length || !b.size) return false;
  if (a.length === 1 && a[0].length < 5) return false;
  return a.every((w) => b.has(w));
}
