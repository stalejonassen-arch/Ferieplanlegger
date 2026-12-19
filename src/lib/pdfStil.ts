// Felles utseende for ByggLogg-rapportene (PDF): forside med firmalogo, ByggLogg-merket og grafikk,
// nøkkeltall med ikoner, kapitteloverskrifter, diagrammer (stolper, smultring, fremdrift), topp- og bunntekst.
// Brukes av sluttrapporten, befaringsrapporten og egenkontroll-rapporten.
import { PDFDocument, clip, endPath, popGraphicsState, pushGraphicsState, rectangle, rgb, type PDFFont, type PDFImage, type PDFPage, type RGB } from "pdf-lib";
import fontkit from "@pdf-lib/fontkit";
import { draktVariabler, logoSomPng, rgb as rgbFraHex, type Drakt } from "./drakt";

export const A4 = { w: 595.28, h: 841.89 };
export const M = 48;
export const BREDDE = A4.w - 2 * M;

export const TEKST = rgb(0x1b / 255, 0x22 / 255, 0x36 / 255);
export const DEMPET = rgb(0x5a / 255, 0x62 / 255, 0x78 / 255);
export const LINJE = rgb(0xd9 / 255, 0xde / 255, 0xe8 / 255);
export const LYS = rgb(0xf4 / 255, 0xf6 / 255, 0xfa / 255);
export const HVIT = rgb(1, 1, 1);
export const GRONN = rgb(0.13, 0.55, 0.3);
export const ROD = rgb(0.78, 0.22, 0.16);
export const GRA = rgb(0.66, 0.69, 0.76);
export const ORANSJE = rgb(0.86, 0.52, 0.1);

export interface Fonter { R: Uint8Array; B: Uint8Array; T: Uint8Array }
export interface Logo { png: Uint8Array; plate: boolean }

export interface Stil {
  doc: PDFDocument;
  R: PDFFont; B: PDFFont; T: PDFFont;
  /** Hovedfarge (mørk) og aksent fra firmafargene */
  hoved: RGB; aksent: RGB; hovedLys: RGB;
  logo: PDFImage | null; logoPlate: boolean;
}

const hexRgb = (h: string) => { const [r, g, b] = rgbFraHex(h); return rgb(r / 255, g / 255, b / 255); };
/** Blander en farge mot hvitt (t = 0 → fargen, 1 → hvit) */
export const lysere = (c: RGB, t: number) => rgb(c.red + (1 - c.red) * t, c.green + (1 - c.green) * t, c.blue + (1 - c.blue) * t);

async function hentFont(sti: string) {
  const r = await fetch(sti);
  if (!r.ok) throw new Error(`Fant ikke skrifttypen ${sti}`);
  return new Uint8Array(await r.arrayBuffer());
}

/** Bedriftens logo som PNG for rapportene (den for mørk bunn hvis den finnes, ellers med hvit plate) */
export async function firmaLogo(d: { logo?: string | null; logoMork?: string | null }): Promise<Logo | null> {
  const kilde = d.logoMork ?? d.logo ?? null;
  const png = kilde ? await logoSomPng(kilde) : null;
  return png ? { png, plate: !d.logoMork } : null;
}

/** Lager dokumentet med skrifter, firmafarger og logo */
export async function startRapport(o: { drakt?: Drakt | null; logo?: Logo | null; fonter?: Partial<Fonter> }): Promise<Stil> {
  const doc = await PDFDocument.create();
  doc.registerFontkit(fontkit);
  const [fR, fB, fT] = await Promise.all([
    o.fonter?.R ?? hentFont("/fonter/Barlow-Regular.ttf"),
    o.fonter?.B ?? hentFont("/fonter/Barlow-SemiBold.ttf"),
    o.fonter?.T ?? hentFont("/fonter/BarlowCondensed-ExtraBoldItalic.ttf"),
  ]);
  const R = await doc.embedFont(fR, { subset: true });
  const B = await doc.embedFont(fB, { subset: true });
  const T = await doc.embedFont(fT, { subset: true });
  const dv = o.drakt ? draktVariabler(o.drakt) : null;
  const hoved = dv?.["--navy"] ? hexRgb(dv["--navy"]) : rgb(0x0b / 255, 0x1f / 255, 0x5c / 255);
  const aksent = dv?.["--bf-yellow"] ? hexRgb(dv["--bf-yellow"]) : rgb(1, 0xcd / 255, 0);
  const logo = o.logo ? await doc.embedPng(o.logo.png).catch(() => null) : null;
  doc.setCreator("ByggLogg");
  doc.setProducer("ByggLogg (bygglogg.app)");
  doc.setLanguage("nb-NO");
  return { doc, R, B, T, hoved, aksent, hovedLys: lysere(hoved, 0.9), logo, logoPlate: !!o.logo?.plate };
}

export async function bilde(doc: PDFDocument, data: Uint8Array): Promise<PDFImage | null> {
  try {
    if (data[0] === 0xff && data[1] === 0xd8) return await doc.embedJpg(data);
    if (data[0] === 0x89 && data[1] === 0x50) return await doc.embedPng(data);
  } catch { /* ødelagt bilde: hoppes over */ }
  return null;
}

/** Rektangel med runde hjørner (x, y = nedre venstre hjørne) */
export function rundRekt(page: PDFPage, x: number, y: number, w: number, h: number, r: number, o: { farge?: RGB; kant?: RGB; kantB?: number; opasitet?: number }) {
  r = Math.max(0, Math.min(r, w / 2, h / 2));
  const d = `M ${r} 0 H ${w - r} A ${r} ${r} 0 0 1 ${w} ${r} V ${h - r} A ${r} ${r} 0 0 1 ${w - r} ${h} H ${r} A ${r} ${r} 0 0 1 0 ${h - r} V ${r} A ${r} ${r} 0 0 1 ${r} 0 Z`;
  // drawSvgPath har y nedover fra (x, y): tegn fra øvre venstre hjørne
  page.drawSvgPath(d, { x, y: y + h, color: o.farge, borderColor: o.kant, borderWidth: o.kant ? (o.kantB ?? 0.8) : 0, opacity: o.opasitet, borderOpacity: o.opasitet });
}

// Ikoner tegnet med streker i et 24 × 24-rutenett (y nedover)
const IKON: Record<string, string> = {
  kalender: "M4 6 H20 V20 H4 Z M4 10 H20 M8 3 V7 M16 3 V7",
  klokke: "M12 3 A9 9 0 1 1 11.99 3 Z M12 7 V12 L15.5 14",
  person: "M12 4 A4 4 0 1 1 11.99 4 Z M4 21 C4 16 8 14 12 14 C16 14 20 16 20 21",
  hus: "M3 11 L12 3 L21 11 M6 9 V21 H18 V9",
  kamera: "M3 8 H7 L9 5 H15 L17 8 H21 V19 H3 Z M12 10 A3.5 3.5 0 1 1 11.99 10 Z",
  sjekk: "M4 12 L10 18 L20 6",
  varsel: "M12 3 L22 20 H2 Z M12 9 V14 M12 17 V17.5",
  dokument: "M6 3 H14 L19 8 V21 H6 Z M14 3 V8 H19 M9 13 H16 M9 17 H16",
  linjal: "M3 15 L15 3 L21 9 L9 21 Z M7 11 L9 13 M10 8 L12 10 M13 5 L15 7",
  verktoy: "M14 6 A4 4 0 0 0 19 11 L21 9 A6 6 0 0 1 13 4 Z M14 6 L4 16 L8 20 L18 10",
  pluss: "M12 5 V19 M5 12 H19",
  liste: "M9 6 H20 M9 12 H20 M9 18 H20 M4 6 H5 M4 12 H5 M4 18 H5",
  skjold: "M12 3 L20 6 V12 C20 17 16 20 12 21 C8 20 4 17 4 12 V6 Z M8.5 12 L11 14.5 L15.5 9.5",
  graf: "M4 20 H20 M7 20 V13 M12 20 V8 M17 20 V4",
  rom: "M4 4 H20 V20 H4 Z M4 13 H12 V20 M12 4 V9",
  signatur: "M3 18 C6 10 8 10 9 14 C10 18 12 18 14 12 C15 9 17 9 18 13 M3 21 H21",
};

/** Ikon med øvre venstre hjørne i (x, y) og størrelse s pt */
export function ikon(page: PDFPage, navn: keyof typeof IKON | string, x: number, y: number, s: number, farge: RGB, tykk = 2) {
  const d = IKON[navn]; if (!d) return;
  const k = s / 24;
  page.drawSvgPath(d, { x, y, scale: k, borderColor: farge, borderWidth: tykk, borderLineCap: 1 });
}

/** ByggLogg-merket: huset med haken. (x, y) = nedre venstre hjørne, s = størrelse i pt */
export function merke(page: PDFPage, x: number, y: number, s: number, farge: RGB, hake: RGB) {
  const k = s / 64;
  const p = (px: number, py: number) => ({ x: x + px * k, y: y + (64 - py) * k });
  const strek = (a: [number, number], b: [number, number], t: number, c = farge) =>
    page.drawLine({ start: p(...a), end: p(...b), thickness: t * k, color: c, lineCap: 1 });
  strek([6, 30], [32, 9], 7); strek([32, 9], [58, 30], 7);
  strek([15, 27], [15, 55], 6); strek([15, 55], [49, 55], 6); strek([49, 55], [49, 27], 6);
  strek([23, 41], [30, 48], 6, hake); strek([30, 48], [42, 35], 6, hake);
}

/** Tegner et bilde som fyller boksen, beskåret til boksen. fokusY: 0 = bunnen, 0.5 = midten, 1 = toppen av bildet. */
export function bildeFyll(page: PDFPage, img: PDFImage, x: number, y: number, w: number, h: number, fokusY = 0.5) {
  const s = Math.max(w / img.width, h / img.height);
  const iw = img.width * s, ih = img.height * s;
  page.pushOperators(pushGraphicsState(), rectangle(x, y, w, h), clip(), endPath());
  page.drawImage(img, { x: x + (w - iw) / 2, y: y - (ih - h) * (1 - fokusY), width: iw, height: ih });
  page.pushOperators(popGraphicsState());
}

/** Tegner bildet innenfor boksen med hele bildet synlig */
export function bildeInni(page: PDFPage, img: PDFImage, x: number, y: number, w: number, h: number) {
  const s = Math.min(w / img.width, h / img.height);
  const iw = img.width * s, ih = img.height * s;
  page.drawImage(img, { x: x + (w - iw) / 2, y: y + (h - ih) / 2, width: iw, height: ih });
}

/** Deler tekst i linjer som får plass i en gitt bredde (beholder linjeskift) */
export function brytLinjer(tekst: string, font: { widthOfTextAtSize(t: string, s: number): number }, str: number, maks: number): string[] {
  const ut: string[] = [];
  for (const avsnitt of tekst.replace(/\r/g, "").split("\n")) {
    const ord = avsnitt.split(/\s+/).filter(Boolean);
    if (!ord.length) { ut.push(""); continue; }
    let linje = "";
    for (const o of ord) {
      const prov = linje ? `${linje} ${o}` : o;
      if (font.widthOfTextAtSize(prov, str) <= maks) { linje = prov; continue; }
      if (linje) ut.push(linje);
      let rest = o;
      while (font.widthOfTextAtSize(rest, str) > maks) {
        let n = rest.length - 1;
        while (n > 1 && font.widthOfTextAtSize(rest.slice(0, n), str) > maks) n--;
        ut.push(rest.slice(0, n)); rest = rest.slice(n);
      }
      linje = rest;
    }
    ut.push(linje);
  }
  return ut;
}

export interface Nokkeltall { ikon: string; tall: string; tekst: string; farge?: RGB }

export interface Forside {
  /** Liten linje over tittelen, f.eks. «SLUTTDOKUMENTASJON» */
  type: string;
  tittel: string;
  undertittel?: string;
  firma: { navn: string; linje?: string };
  fakta: [string, string][];
  /** Stort bilde nederst i det mørke feltet */
  bilde?: PDFImage | null;
  nokkeltall?: Nokkeltall[];
}

/**
 * Forsiden: mørkt felt i firmafargen med takgrafikk, logo, ByggLogg-merket, rapporttype og tittel,
 * eventuelt et stort bilde, så nøkkeltall og fakta. Gir y-koordinaten der innholdet under kan fortsette.
 */
export function tegnForside(s: Stil, f: Forside): { side: PDFPage; y: number } {
  const side = s.doc.addPage([A4.w, A4.h]);
  const feltH = f.bilde ? 470 : 340;
  const bunnFelt = A4.h - feltH;
  side.drawRectangle({ x: 0, y: bunnFelt, width: A4.w, height: feltH, color: s.hoved });
  // Takgrafikk: store husprofiler i lys strek
  for (const [x0, w, o] of [[300, 260, 0.08], [400, 220, 0.06], [180, 200, 0.05]] as const) {
    const top = A4.h - 60;
    side.drawSvgPath(`M 0 ${w * 0.42} L ${w / 2} 0 L ${w} ${w * 0.42} M ${w * 0.15} ${w * 0.3} V ${w * 0.75} H ${w * 0.85} V ${w * 0.3}`,
      { x: x0, y: top, borderColor: HVIT, borderWidth: 6, borderOpacity: o });
  }
  // Målebånd i aksentfargen
  side.drawRectangle({ x: 0, y: bunnFelt - 12, width: A4.w, height: 12, color: s.aksent });
  for (let x = 0, i = 0; x < A4.w; x += 7.5, i++) side.drawLine({ start: { x, y: bunnFelt }, end: { x, y: bunnFelt - (i % 10 === 0 ? 9 : i % 5 === 0 ? 6 : 3.5) }, thickness: 0.7, color: TEKST });

  // Logo øverst til venstre, ByggLogg-merket øverst til høyre
  let navnX = M;
  if (s.logo) {
    const sk = Math.min(54 / s.logo.height, 160 / s.logo.width);
    const w = s.logo.width * sk, h = s.logo.height * sk, y0 = A4.h - 40 - h;
    if (s.logoPlate) rundRekt(side, M - 8, y0 - 8, w + 16, h + 16, 8, { farge: HVIT });
    side.drawImage(s.logo, { x: M, y: y0, width: w, height: h });
    navnX = M + w + 22;
  }
  side.drawText(f.firma.navn, { x: navnX, y: A4.h - 62, size: 16, font: s.B, color: HVIT });
  if (f.firma.linje) side.drawText(f.firma.linje, { x: navnX, y: A4.h - 79, size: 10, font: s.R, color: lysere(s.hoved, 0.7) });
  const bl = "ByggLogg";
  const blW = s.T.widthOfTextAtSize(bl, 15);
  merke(side, A4.w - M - blW - 26, A4.h - 66, 22, HVIT, s.aksent);
  side.drawText(bl, { x: A4.w - M - blW, y: A4.h - 60, size: 15, font: s.T, color: HVIT });

  // Rapporttype som merkelapp, tittel og undertittel
  let ty = A4.h - 150;
  const typ = f.type.toUpperCase();
  const tw = s.B.widthOfTextAtSize(typ, 10) + 24;
  rundRekt(side, M, ty - 7, tw, 22, 11, { farge: s.aksent });
  side.drawText(typ, { x: M + 12, y: ty, size: 10, font: s.B, color: s.hoved });
  ty -= 46;
  for (const l of brytLinjer(f.tittel, s.T, 38, BREDDE).slice(0, 3)) { side.drawText(l, { x: M, y: ty, size: 38, font: s.T, color: HVIT }); ty -= 40; }
  if (f.undertittel) for (const l of brytLinjer(f.undertittel, s.R, 13, BREDDE).slice(0, 2)) { side.drawText(l, { x: M, y: ty, size: 13, font: s.R, color: lysere(s.hoved, 0.75) }); ty -= 17; }

  // Stort bilde i feltet, med lys ramme
  if (f.bilde) {
    const bx = M, bw = BREDDE, bh = Math.min(210, ty - bunnFelt - 34), by = bunnFelt + 26;
    if (bh > 80) {
      rundRekt(side, bx - 4, by - 4, bw + 8, bh + 8, 6, { farge: HVIT });
      bildeFyll(side, f.bilde, bx, by, bw, bh, 0.55);
    }
  }

  let y = bunnFelt - 40;
  if (f.nokkeltall?.length) { y = nokkeltallRad(s, side, y, f.nokkeltall) - 18; }

  // Fakta i to kolonner med små ikoner
  const kol = BREDDE / 2;
  const IK: Record<string, string> = { Kunde: "person", Adresse: "hus", "Adresse for utførelse": "hus", Dato: "kalender", Utført: "kalender", "Utført av": "person", "Utarbeidet av": "person", Prosjekt: "dokument", "Prosjektnr.": "dokument", Fag: "verktoy", Telefon: "person", "Til stede": "person", "Eiendom (matrikkel)": "hus" };
  f.fakta.forEach(([k, v], i) => {
    const x = M + (i % 2) * kol, yy = y - Math.floor(i / 2) * 50;
    ikon(side, IK[k] ?? "dokument", x, yy + 10, 14, s.hoved, 1.8);
    side.drawText(k.toUpperCase(), { x: x + 22, y: yy, size: 8, font: s.B, color: DEMPET });
    brytLinjer(v, s.R, 11.5, kol - 30).slice(0, 2).forEach((l, n) => side.drawText(l, { x: x + 22, y: yy - 15 - n * 13.5, size: 11.5, font: s.R, color: TEKST }));
  });
  y -= Math.ceil(f.fakta.length / 2) * 50;
  return { side, y };
}

/** Rad med nøkkeltall-kort. Gir y under raden. */
export function nokkeltallRad(s: Stil, side: PDFPage, y: number, tall: Nokkeltall[]): number {
  const gap = 10, n = tall.length, w = (BREDDE - gap * (n - 1)) / n, h = 62;
  tall.forEach((t, i) => {
    const x = M + i * (w + gap), farge = t.farge ?? s.hoved;
    rundRekt(side, x, y - h, w, h, 8, { farge: lysere(farge, 0.92) });
    side.drawRectangle({ x, y: y - h + 8, width: 3, height: h - 16, color: farge });
    ikon(side, t.ikon, x + w - 26, y - 10, 16, farge, 1.8);
    const str = t.tall.length > 9 ? 16 : 22;
    side.drawText(t.tall, { x: x + 12, y: y - 32, size: str, font: s.B, color: TEKST });
    brytLinjer(t.tekst, s.R, 8.5, w - 18).slice(0, 2).forEach((l, k) => side.drawText(l, { x: x + 12, y: y - 46 - k * 10, size: 8.5, font: s.R, color: DEMPET }));
  });
  return y - h;
}

/** Stolpediagram. (x, y) = øvre venstre hjørne. */
export function stolper(s: Stil, side: PDFPage, x: number, y: number, w: number, h: number, data: { navn: string; verdi: number }[], o: { enhet?: string; farge?: RGB; tittel?: string } = {}) {
  if (!data.length) return;
  let top = y;
  if (o.tittel) { side.drawText(o.tittel, { x, y: top - 10, size: 10, font: s.B, color: TEKST }); top -= 22; }
  const bunn = y - h + 18, hoyde = top - bunn - 12;
  const maks = Math.max(...data.map((d) => d.verdi), 1);
  const gap = Math.min(10, w / data.length * 0.3), bw = (w - gap * (data.length - 1)) / data.length;
  // hjelpelinjer
  for (let i = 0; i <= 2; i++) {
    const yy = bunn + (hoyde * i) / 2;
    side.drawLine({ start: { x, y: yy }, end: { x: x + w, y: yy }, thickness: 0.4, color: LINJE });
  }
  const farge = o.farge ?? s.hoved;
  data.forEach((d, i) => {
    const bx = x + i * (bw + gap), bh = (d.verdi / maks) * hoyde;
    if (bh > 0) rundRekt(side, bx, bunn, bw, Math.max(bh, 2), Math.min(3, bw / 3), { farge });
    const v = `${fmt(d.verdi)}${o.enhet ?? ""}`;
    const vs = bw < 26 ? 6.5 : 8;
    side.drawText(v, { x: bx + bw / 2 - s.B.widthOfTextAtSize(v, vs) / 2, y: bunn + bh + 3, size: vs, font: s.B, color: TEKST });
    let navn = d.navn; const ns = bw < 26 ? 6.5 : 7.5;
    while (navn.length > 2 && s.R.widthOfTextAtSize(navn, ns) > bw + gap - 2) navn = navn.slice(0, -2) + "…";
    side.drawText(navn, { x: bx + bw / 2 - s.R.widthOfTextAtSize(navn, ns) / 2, y: bunn - 11, size: ns, font: s.R, color: DEMPET });
  });
}

const fmt = (x: number) => (Math.round(x * 10) / 10).toLocaleString("nb-NO");

/** Smultringdiagram med forklaring til høyre. (cx, cy) = sentrum. */
export function smultring(s: Stil, side: PDFPage, cx: number, cy: number, r: number, deler: { navn: string; verdi: number; farge: RGB }[], midt?: { tall: string; tekst: string }) {
  const sum = deler.reduce((n, d) => n + d.verdi, 0);
  const tykk = r * 0.34;
  if (!sum) { side.drawCircle({ x: cx, y: cy, size: r - tykk / 2, borderColor: LINJE, borderWidth: tykk }); }
  let a = -Math.PI / 2;
  for (const d of deler) {
    if (!d.verdi) continue;
    const v = (d.verdi / sum) * Math.PI * 2;
    if (v >= Math.PI * 2 - 1e-6) { side.drawCircle({ x: cx, y: cy, size: r - tykk / 2, borderColor: d.farge, borderWidth: tykk }); break; }
    const rr = r - tykk / 2;
    const p = (t: number) => [rr * Math.cos(t), rr * Math.sin(t)] as const;
    const [x1, y1] = p(a), [x2, y2] = p(a + v);
    // drawSvgPath har y nedover: speil y
    side.drawSvgPath(`M ${x1} ${-y1} A ${rr} ${rr} 0 ${v > Math.PI ? 1 : 0} 0 ${x2} ${-y2}`, { x: cx, y: cy, borderColor: d.farge, borderWidth: tykk });
    a += v;
  }
  if (midt) {
    side.drawText(midt.tall, { x: cx - s.B.widthOfTextAtSize(midt.tall, 16) / 2, y: cy - 2, size: 16, font: s.B, color: TEKST });
    side.drawText(midt.tekst, { x: cx - s.R.widthOfTextAtSize(midt.tekst, 7.5) / 2, y: cy - 13, size: 7.5, font: s.R, color: DEMPET });
  }
  let ly = cy + (deler.length * 16) / 2 - 8;
  for (const d of deler) {
    rundRekt(side, cx + r + 16, ly - 1, 9, 9, 2, { farge: d.farge });
    side.drawText(`${d.navn}`, { x: cx + r + 31, y: ly, size: 9, font: s.R, color: TEKST });
    const t = fmt(d.verdi);
    side.drawText(t, { x: cx + r + 130 - s.B.widthOfTextAtSize(t, 9), y: ly, size: 9, font: s.B, color: TEKST });
    ly -= 16;
  }
}

/** Fremdriftslinje med tekst over. (x, y) = øvre venstre hjørne. Gir y under. */
export function fremdrift(s: Stil, side: PDFPage, x: number, y: number, w: number, andel: number, venstre: string, hoyre: string, farge?: RGB): number {
  side.drawText(venstre, { x, y: y - 10, size: 9.5, font: s.B, color: TEKST });
  side.drawText(hoyre, { x: x + w - s.R.widthOfTextAtSize(hoyre, 9), y: y - 10, size: 9, font: s.R, color: DEMPET });
  rundRekt(side, x, y - 26, w, 9, 4.5, { farge: LYS });
  const a = Math.max(0, Math.min(1, andel));
  if (a > 0) rundRekt(side, x, y - 26, Math.max(9, w * a), 9, 4.5, { farge: farge ?? (andel > 1 ? ROD : s.hoved) });
  return y - 34;
}

/** Sideflyt med automatisk ny side, kapitteloverskrifter og tekstavsnitt */
export class Flyt {
  sider: PDFPage[] = [];
  side!: PDFPage;
  y = 0;
  kapittel = 0;
  constructor(public s: Stil, private nummerert = true) {}
  nySide() { this.side = this.s.doc.addPage([A4.w, A4.h]); this.sider.push(this.side); this.y = A4.h - M - 26; }
  plass(h: number) { if (!this.side || this.y - h < M + 34) this.nySide(); }
  /** Kapitteloverskrift med ikon i en farget rute. behov = plass til første innhold under. */
  overskrift(t: string, ik = "dokument", behov = 60) {
    if (this.side && this.y < A4.h - M - 40) this.y -= 16;
    this.plass(48 + behov);
    this.kapittel++;
    const { side, s } = this;
    rundRekt(side, M, this.y - 9, 28, 28, 7, { farge: s.hoved });
    ikon(side, ik, M + 6, this.y + 15, 16, HVIT, 2);
    side.drawText(t, { x: M + 40, y: this.y, size: 17, font: s.B, color: TEKST });
    if (this.nummerert) {
      const nr = String(this.kapittel).padStart(2, "0");
      side.drawText(nr, { x: A4.w - M - s.T.widthOfTextAtSize(nr, 18), y: this.y - 1, size: 18, font: s.T, color: lysere(s.hoved, 0.6) });
    }
    this.y -= 18;
    side.drawRectangle({ x: M, y: this.y, width: 60, height: 2.5, color: s.aksent });
    side.drawLine({ start: { x: M + 60, y: this.y + 1.2 }, end: { x: A4.w - M, y: this.y + 1.2 }, thickness: 0.6, color: LINJE });
    this.y -= 20;
  }
  avsnitt(t: string, str = 10.5, font?: PDFFont, farge = TEKST, innrykk = 0) {
    for (const l of brytLinjer(t, font ?? this.s.R, str, BREDDE - innrykk)) {
      this.plass(str + 4);
      this.side.drawText(l, { x: M + innrykk, y: this.y, size: str, font: font ?? this.s.R, color: farge });
      this.y -= str + 4.5;
    }
  }
  /** Tekst i en lys boks med farget kant til venstre */
  boks(t: string, o: { tittel?: string; farge?: RGB; str?: number } = {}) {
    const str = o.str ?? 10.5;
    const linjer = brytLinjer(t, this.s.R, str, BREDDE - 32);
    const h = linjer.length * (str + 5) + (o.tittel ? 22 : 0) + 22;
    this.plass(Math.min(h, 300));
    rundRekt(this.side, M, this.y - h + 12, BREDDE, h, 8, { farge: lysere(o.farge ?? this.s.hoved, 0.93) });
    this.side.drawRectangle({ x: M, y: this.y - h + 20, width: 3.5, height: h - 16, color: o.farge ?? this.s.aksent });
    let yy = this.y - 6;
    if (o.tittel) { this.side.drawText(o.tittel, { x: M + 18, y: yy, size: 11.5, font: this.s.B, color: TEKST }); yy -= 20; }
    for (const l of linjer) { this.side.drawText(l, { x: M + 18, y: yy, size: str, font: this.s.R, color: TEKST }); yy -= str + 5; }
    this.y -= h + 4;
  }
  /** Bilderutenett, to i bredden, med bildetekst */
  async bilder(liste: { data: Uint8Array; tekst?: string }[], bh = 175) {
    const gap = 14, bw = (BREDDE - gap) / 2;
    let i = 0;
    for (const b of liste) {
      const img = await bilde(this.s.doc, b.data);
      if (!img) continue;
      if (i % 2 === 0) this.plass(bh + 36);
      const x = M + (i % 2) * (bw + gap), top = this.y;
      rundRekt(this.side, x, top - bh, bw, bh, 6, { farge: LYS });
      bildeInni(this.side, img, x + 3, top - bh + 3, bw - 6, bh - 6);
      if (b.tekst) brytLinjer(b.tekst, this.s.R, 8.5, bw).slice(0, 2).forEach((l, n) => this.side.drawText(l, { x, y: top - bh - 12 - n * 10.5, size: 8.5, font: this.s.R, color: DEMPET }));
      if (i % 2 === 1) this.y -= bh + 38;
      i++;
    }
    if (i % 2 === 1) this.y -= bh + 38;
  }
}

/** Topptekst (fra side 2) og bunntekst med sidetall og «Laget med ByggLogg» på alle rapportsidene */
export function rammer(s: Stil, sider: PDFPage[], o: { tittel: string; type: string; bunn: string; totalt?: number; forside?: boolean }) {
  const totalt = o.totalt ?? sider.length;
  sider.forEach((p, i) => {
    const forsiden = i === 0 && o.forside !== false;
    if (!forsiden) {
      // Toppfelt: smal stripe i firmafargen, logo eller merke, tittel og rapporttype
      p.drawRectangle({ x: 0, y: A4.h - 6, width: A4.w, height: 6, color: s.hoved });
      p.drawRectangle({ x: 0, y: A4.h - 8, width: A4.w * 0.22, height: 2, color: s.aksent });
      let tx = M;
      if (s.logo) {
        const sk = Math.min(18 / s.logo.height, 70 / s.logo.width);
        const w = s.logo.width * sk, h = s.logo.height * sk;
        if (s.logoPlate) { /* hvit side: logoen står fint uten plate */ }
        p.drawImage(s.logo, { x: M, y: A4.h - 34 - h / 2 + 4, width: w, height: h });
        tx = M + w + 10;
      }
      const t = o.tittel.length > 58 ? o.tittel.slice(0, 57) + "…" : o.tittel;
      p.drawText(t, { x: tx, y: A4.h - 33, size: 8.5, font: s.R, color: DEMPET });
      const ty = o.type.toUpperCase();
      p.drawText(ty, { x: A4.w - M - s.B.widthOfTextAtSize(ty, 8), y: A4.h - 33, size: 8, font: s.B, color: s.hoved });
      p.drawLine({ start: { x: M, y: A4.h - 42 }, end: { x: A4.w - M, y: A4.h - 42 }, thickness: 0.5, color: LINJE });
    }
    p.drawLine({ start: { x: M, y: 40 }, end: { x: A4.w - M, y: 40 }, thickness: 0.5, color: LINJE });
    const bunn = s.R.widthOfTextAtSize(o.bunn, 7.5) > BREDDE - 170 ? o.bunn.slice(0, 80) + "…" : o.bunn;
    p.drawText(bunn, { x: M, y: 27, size: 7.5, font: s.R, color: DEMPET });
    const sn = `${i + 1} / ${totalt}`;
    p.drawText(sn, { x: A4.w - M - s.B.widthOfTextAtSize(sn, 8), y: 27, size: 8, font: s.B, color: TEKST });
    const lm = "Laget med ByggLogg";
    const lx = A4.w - M - s.B.widthOfTextAtSize(sn, 8) - 18 - s.R.widthOfTextAtSize(lm, 7.5);
    merke(p, lx - 13, 24.5, 10, s.hoved, s.aksent);
    p.drawText(lm, { x: lx, y: 27, size: 7.5, font: s.R, color: DEMPET });
  });
}
