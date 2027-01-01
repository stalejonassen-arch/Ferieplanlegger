// ByggLogg Kontrakt: varsel, krav eller forbehold til byggherren som PDF-brev.
// Brevhode med firmalogo og firmafarger som sluttdokumentasjonen, mottaker, dato, «Vedr.», teksten fra saken,
// hilsen fra den som skrev varselet, og firmaopplysninger nederst. Et utkast får «UTKAST» øverst.
// Appen sender ingenting: prosjektleder sender brevet selv og markerer det som sendt.
import { PDFDocument, rgb, type PDFFont, type PDFPage } from "pdf-lib";
import fontkit from "@pdf-lib/fontkit";
import { draktVariabler, rgb as rgbFraHex, type Drakt } from "./drakt";
import { brytLinjer } from "./sluttrapport";

export interface VarselBrevData {
  firma: { navn: string; linje: string; adresse: string; orgnr: string; tlf: string };
  logo?: { png: Uint8Array; plate: boolean } | null;
  drakt?: Drakt | null;
  mottaker: { navn: string; epost: string; /** Står når navnet mangler */ rolle?: string };
  /** «2. desember 2026» */
  dato: string;
  /** «Ny fasade og balkonger, Blomstergata 3 – sak 3: Manglende tegninger balkong» */
  vedr: string;
  /** «Varsel etter NS 8405 pkt. 22.1» */
  overskrift: string;
  tekst: string;
  avsender: { navn: string; epost?: string | null };
  /** Ikke sendt ennå: «UTKAST» øverst */
  utkast: boolean;
  /** Når og hvordan det ble sendt (står nederst på et sendt varsel) */
  sendt?: string;
}

const A4 = { w: 595.28, h: 841.89 };
const M = 56;
const BREDDE = A4.w - 2 * M;
const NAVY_STD = rgb(0x0b / 255, 0x1f / 255, 0x5c / 255);
const GUL_STD = rgb(1, 0xcd / 255, 0);
const TEKST = rgb(0x1b / 255, 0x22 / 255, 0x36 / 255);
const DEMPET = rgb(0x5a / 255, 0x62 / 255, 0x78 / 255);
const LINJE = rgb(0xd5 / 255, 0xda / 255, 0xe6 / 255);
const HVIT = rgb(1, 1, 1);
const ROD = rgb(0.75, 0.2, 0.15);
const hexRgb = (h: string) => { const [r, g, b] = rgbFraHex(h); return rgb(r / 255, g / 255, b / 255); };

async function hentFont(sti: string) {
  const r = await fetch(sti);
  if (!r.ok) throw new Error(`Fant ikke skrifttypen ${sti}`);
  return new Uint8Array(await r.arrayBuffer());
}

export async function lagVarselBrev(d: VarselBrevData, fonter?: { R: Uint8Array; B: Uint8Array }): Promise<Uint8Array> {
  const doc = await PDFDocument.create();
  doc.registerFontkit(fontkit);
  const dv = d.drakt ? draktVariabler(d.drakt) : null;
  const NAVY = dv ? hexRgb(dv["--navy"]!) : NAVY_STD;
  const GUL = dv ? hexRgb(dv["--bf-yellow"]!) : GUL_STD;
  const [fR, fB] = fonter ? [fonter.R, fonter.B] : await Promise.all([hentFont("/fonter/Barlow-Regular.ttf"), hentFont("/fonter/Barlow-SemiBold.ttf")]);
  const R = await doc.embedFont(fR, { subset: true });
  const B = await doc.embedFont(fB, { subset: true });
  doc.setTitle(`${d.overskrift} – ${d.vedr}`);
  doc.setAuthor(d.firma.navn);
  doc.setCreator("ByggLogg");
  doc.setLanguage("nb-NO");

  const sider: PDFPage[] = [];
  let side!: PDFPage;
  let y = 0;
  const nySide = (forste: boolean) => {
    side = doc.addPage([A4.w, A4.h]); sider.push(side);
    y = A4.h - (forste ? 0 : 60);
  };
  const plass = (h: number) => { if (y - h < 70) nySide(false); };
  const avsnitt = (t: string, str = 11, f: PDFFont = R, farge = TEKST) => {
    for (const l of brytLinjer(t, f, str, BREDDE)) { plass(str + 5); if (l) side.drawText(l, { x: M, y, size: str, font: f, color: farge }); y -= str + 5; }
  };

  // ------------------------------------------------ brevhode
  nySide(true);
  const HODE = 96;
  side.drawRectangle({ x: 0, y: A4.h - HODE, width: A4.w, height: HODE, color: NAVY });
  side.drawRectangle({ x: 0, y: A4.h - HODE - 5, width: A4.w, height: 5, color: GUL });
  let navnX = M;
  const logo = d.logo ? await doc.embedPng(d.logo.png).catch(() => null) : null;
  if (logo) {
    const sk = Math.min(52 / logo.height, 140 / logo.width);
    const w = logo.width * sk, h = logo.height * sk, y0 = A4.h - HODE / 2 - h / 2;
    if (d.logo!.plate) side.drawRectangle({ x: M - 5, y: y0 - 5, width: w + 10, height: h + 10, color: HVIT });
    side.drawImage(logo, { x: M, y: y0, width: w, height: h });
    navnX = M + w + 16;
  }
  side.drawText(d.firma.navn, { x: navnX, y: A4.h - 44, size: 17, font: B, color: HVIT });
  if (d.firma.linje) side.drawText(d.firma.linje, { x: navnX, y: A4.h - 62, size: 10, font: R, color: rgb(0.78, 0.81, 0.92) });
  if (d.utkast) {
    const t = "UTKAST – IKKE SENDT";
    side.drawText(t, { x: A4.w - M - B.widthOfTextAtSize(t, 10), y: A4.h - HODE - 24, size: 10, font: B, color: ROD });
  }

  // ------------------------------------------------ mottaker og dato
  y = A4.h - HODE - 50;
  const datoT = d.dato;
  side.drawText(datoT, { x: A4.w - M - R.widthOfTextAtSize(datoT, 11), y, size: 11, font: R, color: TEKST });
  side.drawText("Til", { x: M, y: y + 14, size: 8.5, font: B, color: DEMPET });
  for (const l of [d.mottaker.navn || d.mottaker.rolle || "Byggherrens representant", d.mottaker.epost].filter(Boolean)) {
    side.drawText(l, { x: M, y, size: 11, font: R, color: TEKST }); y -= 15;
  }
  y -= 22;

  // ------------------------------------------------ vedr. og overskrift
  for (const [i, l] of brytLinjer(`Vedr.: ${d.vedr}`, B, 11, BREDDE).entries()) { side.drawText(l, { x: M, y, size: 11, font: B, color: TEKST }); y -= 15; if (i > 2) break; }
  y -= 10;
  side.drawText(d.overskrift, { x: M, y, size: 17, font: B, color: NAVY });
  y -= 10;
  side.drawLine({ start: { x: M, y }, end: { x: A4.w - M, y }, thickness: 1, color: NAVY });
  y -= 24;

  // ------------------------------------------------ teksten
  avsnitt(d.tekst);
  y -= 18;
  plass(70);
  avsnitt("Med vennlig hilsen");
  y -= 14;
  avsnitt(d.avsender.navn, 11, B);
  avsnitt(d.firma.navn);
  if (d.avsender.epost) avsnitt(d.avsender.epost, 10, R, DEMPET);
  if (d.sendt) { y -= 14; avsnitt(d.sendt, 9, R, DEMPET); }

  // ------------------------------------------------ bunntekst og sidetall
  const bunn = [d.firma.navn, d.firma.orgnr && `Org.nr. ${d.firma.orgnr}`, d.firma.adresse, d.firma.tlf && `Tlf. ${d.firma.tlf}`].filter(Boolean).join("  ·  ");
  sider.forEach((s, i) => {
    if (i > 0) {
      s.drawText(d.overskrift, { x: M, y: A4.h - 36, size: 8.5, font: B, color: DEMPET });
      s.drawLine({ start: { x: M, y: A4.h - 42 }, end: { x: A4.w - M, y: A4.h - 42 }, thickness: 0.5, color: LINJE });
    }
    s.drawLine({ start: { x: M, y: 46 }, end: { x: A4.w - M, y: 46 }, thickness: 0.5, color: LINJE });
    s.drawText(bunn, { x: M, y: 32, size: 8, font: R, color: DEMPET });
    if (sider.length > 1) {
      const sn = `Side ${i + 1} av ${sider.length}`;
      s.drawText(sn, { x: A4.w - M - R.widthOfTextAtSize(sn, 8), y: 32, size: 8, font: R, color: DEMPET });
    }
  });
  return doc.save();
}
