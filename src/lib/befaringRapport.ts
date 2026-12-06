// Befaringsrapport (PDF): punkter med svar, mål og merknader, notat, bilder og kundens signatur.
// Sendes til kunden etter befaring før tilbud, eller som protokoll ved overtakelse.
import { rgb } from "pdf-lib";
import type { Drakt } from "./drakt";
import type { Data } from "./ferie";
import { langDato } from "./ferie";
import { BEFARING_SVAR, BEFARING_TYPE, type Befaring } from "./befaring";
import { firma, orgnrVis } from "./profil";
import {
  A4, BREDDE, DEMPET, Flyt, GRA, GRONN, LINJE, M, ROD, TEKST, bilde, brytLinjer, ikon, nokkeltallRad, rammer, rundRekt,
  smultring, startRapport, tegnForside, type Fonter, type Logo,
} from "./pdfStil";
import { mengdeLinjer, romMaalTekst, romMengder, romSkisse, sumMengder, type BefaringRom } from "./befaringRom";

export interface BefaringRapportData {
  firma: string;
  tittel: string;
  type: string;
  info: [string, string][];
  notat: string;
  punkter: { tekst: string; svar: string; svarType: string; maal?: string; merknad?: string }[];
  bilder: { data: Uint8Array; tekst?: string }[];
  signatur?: { png: string; navn: string; tid: string };
  overtakelse: boolean;
  rom?: BefaringRom[];
  firmaLinje?: string;
  bunn?: string;
  logo?: Logo | null;
  drakt?: Drakt | null;
}

/** Samler det som skal i rapporten. Bildene hentes av den som kaller (de ligger i lagringen). */
export function befaringData(d: Data, b: Befaring, bilder: { data: Uint8Array; tekst?: string }[]): BefaringRapportData {
  const navn = (id?: string | null) => d.ansatte.find((a) => a.id === id)?.navn ?? "";
  const k = d.kunder.find((x) => x.id === b.kunde_id);
  const p = d.prosjekter.find((x) => x.id === b.prosjekt_id);
  const info: [string, string | undefined][] = [
    ["Kunde", k?.navn || b.kunde_navn],
    ["Adresse", b.adresse || p?.adresse],
    ["Telefon", b.telefon || k?.telefon],
    ["Prosjekt", p ? `${p.visma_nr ? `${p.visma_nr} · ` : ""}${p.navn}` : undefined],
    ["Dato", langDato(b.dato)],
    ["Utført av", navn(b.utfort_av)],
    ["Til stede", b.deltakere],
  ];
  return {
    firma: firma(d.bedrift).navn,
    tittel: b.tittel,
    type: BEFARING_TYPE[b.type],
    info: info.filter((x): x is [string, string] => !!x[1]),
    notat: b.notat.trim(),
    punkter: b.punkter.map((x) => ({
      tekst: x.tekst, svar: x.svar ? BEFARING_SVAR[x.svar] : "–", svarType: x.svar || "",
      maal: (x.maal ?? "").trim() || undefined, merknad: (x.merknad ?? "").trim() || undefined,
    })),
    bilder,
    signatur: b.signatur ? { png: b.signatur, navn: b.signert_navn, tid: b.signert_tid ? langDato(b.signert_tid.slice(0, 10)) : "" } : undefined,
    overtakelse: b.type === "overtakelse",
    rom: (b.rom ?? []).filter((r) => r.navn.trim()),
    firmaLinje: firma(d.bedrift).beskrivelse,
    bunn: (() => { const f = firma(d.bedrift); return [f.navn, f.orgnr && `Org.nr. ${orgnrVis(f.orgnr)}`, f.adresseLinje, f.telefon && `Tlf. ${f.telefon}`].filter(Boolean).join("  ·  "); })(),
    drakt: d.drakt ?? null,
  };
}

const FARGE: Record<string, ReturnType<typeof rgb>> = { ok: GRONN, avvik: ROD, na: DEMPET };
const IKON: Record<string, string> = { ok: "sjekk", avvik: "varsel", na: "liste" };

export async function lagBefaringRapport(d: BefaringRapportData, fonter?: Partial<Fonter>): Promise<Uint8Array> {
  const s = await startRapport({ drakt: d.drakt, logo: d.logo, fonter });
  const { doc, R, B } = s;
  doc.setTitle(`${d.type} – ${d.tittel}`);
  doc.setAuthor(d.firma);

  const ant = { ok: 0, avvik: 0, na: 0, ubesvart: 0 };
  for (const p of d.punkter) {
    if (p.svarType === "ok" || p.svarType === "avvik" || p.svarType === "na") ant[p.svarType]++; else ant.ubesvart++;
  }
  const sum = sumMengder(d.rom ?? []);
  const nt = [
    ...(d.punkter.length ? [{ ikon: "liste", tall: String(d.punkter.length), tekst: "punkter sjekket" }] : []),
    ...(d.punkter.length ? [{ ikon: ant.avvik ? "varsel" : "sjekk", tall: String(ant.avvik), tekst: ant.avvik === 1 ? "avvik" : "avvik funnet", farge: ant.avvik ? ROD : GRONN }] : []),
    ...((d.rom?.length ?? 0) ? [{ ikon: "rom", tall: String(d.rom!.length), tekst: d.rom!.length === 1 ? "rom målt" : "rom målt" }] : []),
    ...(sum.gulv > 0 ? [{ ikon: "linjal", tall: `${(Math.round(sum.gulv * 10) / 10).toLocaleString("nb-NO")} m²`, tekst: "gulvflate" }] : []),
    ...(d.bilder.length ? [{ ikon: "kamera", tall: String(d.bilder.length), tekst: d.bilder.length === 1 ? "bilde" : "bilder" }] : []),
  ].slice(0, 4);
  const forsideBilde = d.bilder.length ? await bilde(doc, d.bilder[0]!.data) : null;
  const info = d.info.filter(([k]) => k !== "Telefon");
  const { side: f } = tegnForside(s, {
    type: d.type, tittel: d.tittel, undertittel: d.info.find(([k]) => k === "Adresse")?.[1],
    firma: { navn: d.firma, linje: d.firmaLinje }, bilde: forsideBilde, nokkeltall: nt, fakta: info.slice(0, 6),
  });

  const fl = new Flyt(s);
  fl.sider.push(f);
  fl.nySide();

  if (d.notat) { fl.overskrift("Notat fra befaringen", "dokument", 60); fl.boks(d.notat); }

  if (d.punkter.length) {
    fl.overskrift(d.overtakelse ? "Kontroll ved overtakelse" : "Sjekkpunkter", "liste", 140);
    fl.plass(110);
    smultring(s, fl.side, M + 48, fl.y - 48, 44, [
      { navn: "OK", verdi: ant.ok, farge: GRONN }, { navn: "Avvik", verdi: ant.avvik, farge: ROD },
      { navn: "Ikke aktuelt", verdi: ant.na, farge: GRA }, ...(ant.ubesvart ? [{ navn: "Ikke besvart", verdi: ant.ubesvart, farge: LINJE }] : []),
    ], { tall: String(d.punkter.length), tekst: "punkter" });
    fl.y -= 112;
    for (const [i, pt] of d.punkter.entries()) {
      const linjer = brytLinjer(`${i + 1}. ${pt.tekst}`, R, 10, BREDDE - 110);
      const ekstra = [pt.maal ? `Mål: ${pt.maal}` : undefined, pt.merknad].filter((x): x is string => !!x).flatMap((x) => brytLinjer(x, R, 9, BREDDE - 40));
      fl.plass(linjer.length * 13 + ekstra.length * 12 + 10);
      const farge = FARGE[pt.svarType] ?? DEMPET;
      ikon(fl.side, IKON[pt.svarType] ?? "liste", M, fl.y + 9, 11, farge, 2);
      linjer.forEach((t, n) => fl.side.drawText(t, { x: M + 18, y: fl.y - n * 13, size: 10, font: R, color: TEKST }));
      const sw = B.widthOfTextAtSize(pt.svar, 8.5) + 14;
      rundRekt(fl.side, A4.w - M - sw, fl.y - 4, sw, 14, 7, { farge: rgb(1, 1, 1), kant: farge, kantB: 0.8 });
      fl.side.drawText(pt.svar, { x: A4.w - M - sw + 7, y: fl.y, size: 8.5, font: B, color: farge });
      fl.y -= linjer.length * 13;
      for (const e of ekstra) { fl.side.drawText(e, { x: M + 28, y: fl.y, size: 9, font: R, color: DEMPET }); fl.y -= 12; }
      fl.side.drawLine({ start: { x: M, y: fl.y + 4 }, end: { x: A4.w - M, y: fl.y + 4 }, thickness: 0.3, color: LINJE });
      fl.y -= 6;
    }
  }

  // Rom for rom: mål, mengder og skisse
  if (d.rom?.length) {
    fl.overskrift("Rom og mål", "rom", 120);
    const SK_B = 160, SK_H = 100;
    for (const r of d.rom) {
      const maal = romMaalTekst(r);
      const mengder = mengdeLinjer(romMengder(r));
      const notat = (r.notat ?? "").trim();
      const skisse = romSkisse(r, SK_B - 34, SK_H - 24);
      const tekstB = BREDDE - (skisse ? SK_B + 20 : 0) - 24;
      const linjer = [
        ...(maal ? brytLinjer(maal, R, 9.5, tekstB) : []),
        ...(notat ? notat.split("\n").flatMap((x) => brytLinjer(x, R, 9, tekstB)) : []),
      ];
      const h = Math.max(34 + linjer.length * 12 + Math.ceil(mengder.length / 2) * 13, skisse ? skisse.h + 40 : 0) + 12;
      fl.plass(h + 8);
      rundRekt(fl.side, M, fl.y - h + 12, BREDDE, h, 8, { farge: s.hovedLys });
      fl.side.drawText(r.navn, { x: M + 14, y: fl.y - 6, size: 12, font: B, color: s.hoved });
      let ly = fl.y - 22;
      for (const l of linjer) { fl.side.drawText(l, { x: M + 14, y: ly, size: 9.5, font: R, color: TEKST }); ly -= 12; }
      ly -= 4;
      mengder.forEach(([k, v], n) => {
        const kx = M + 14 + (n % 2) * (tekstB / 2);
        const yy = ly - Math.floor(n / 2) * 13;
        fl.side.drawText(k, { x: kx, y: yy, size: 8.5, font: R, color: DEMPET });
        fl.side.drawText(v, { x: kx + tekstB / 2 - 12 - B.widthOfTextAtSize(v, 9), y: yy, size: 9, font: B, color: TEKST });
      });
      if (skisse) {
        const x0 = A4.w - M - SK_B + (SK_B - skisse.w) / 2 - 6, top = fl.y - 14;
        fl.side.drawRectangle({ x: x0, y: top - skisse.h, width: skisse.w, height: skisse.h, borderColor: TEKST, borderWidth: 1.4, color: rgb(1, 1, 1) });
        for (const v of skisse.vinduer) fl.side.drawLine({ start: { x: x0 + v.x, y: top }, end: { x: x0 + v.x + v.w, y: top }, thickness: 3.5, color: rgb(0.23, 0.56, 0.85) });
        for (const v of skisse.dorer) {
          fl.side.drawLine({ start: { x: x0 + v.x, y: top - skisse.h }, end: { x: x0 + v.x + v.w, y: top - skisse.h }, thickness: 3.5, color: rgb(1, 1, 1) });
          fl.side.drawLine({ start: { x: x0 + v.x, y: top - skisse.h }, end: { x: x0 + v.x + v.w, y: top - skisse.h + v.w }, thickness: 1, color: rgb(0.71, 0.51, 0.16) });
        }
        const lt = `${String(r.lengde).replace(".", ",")} m`, bt = `${String(r.bredde).replace(".", ",")} m`;
        fl.side.drawText(lt, { x: x0 + skisse.w / 2 - R.widthOfTextAtSize(lt, 8) / 2, y: top + 4, size: 8, font: R, color: DEMPET });
        fl.side.drawText(bt, { x: x0 + skisse.w + 4, y: top - skisse.h / 2 - 3, size: 8, font: R, color: DEMPET });
      }
      fl.y -= h + 6;
    }
    if (d.rom.length > 1) {
      const s2 = mengdeLinjer(sum);
      if (s2.length) {
        fl.plass(80);
        nokkeltallRad(s, fl.side, fl.y, s2.slice(0, 4).map(([k, v]) => ({ ikon: k.startsWith("Gulv") ? "linjal" : k.startsWith("Vegg") ? "rom" : k.startsWith("Dør") ? "hus" : "graf", tall: v, tekst: `${k} totalt` })));
        fl.y -= 76;
      }
    }
  }

  if (d.bilder.length) { fl.overskrift("Bilder", "kamera", 210); await fl.bilder(d.bilder); }

  // Kundens signatur
  if (d.signatur?.png.startsWith("data:image/png")) {
    fl.overskrift(d.overtakelse ? "Overtatt av kunden" : "Kundens signatur", "signatur", 90);
    try {
      const img = await doc.embedPng(d.signatur.png);
      const h = 50, w = Math.min(200, (img.width / img.height) * h);
      fl.plass(h + 30);
      fl.side.drawImage(img, { x: M, y: fl.y - h + 10, width: w, height: h });
      fl.y -= h + 4;
      fl.side.drawLine({ start: { x: M, y: fl.y + 8 }, end: { x: M + 220, y: fl.y + 8 }, thickness: 0.8, color: TEKST });
    } catch { /* ingen signatur */ }
    fl.avsnitt(`${d.signatur.navn}${d.signatur.tid ? `, ${d.signatur.tid}` : ""}`, 10, R, DEMPET);
  }

  rammer(s, fl.sider, { tittel: d.tittel, type: d.type, bunn: d.bunn ?? d.firma });
  return doc.save();
}
