// Sluttrapport som ekte PDF (A4), laget i nettleseren med pdf-lib.
// Én fil med forside, nøkkeltall og diagrammer, utført arbeid, tilleggsarbeid, bilder, egenkontroll, FDV, garanti og
// signatur, og med FDV-dokumenter og sjekklister lagt ved bakerst. Klar til å lastes opp i Boligmappa som ett dokument.
import { PDFDocument, PDFName, PDFString, rgb, type PDFPage } from "pdf-lib";
import type { Drakt } from "./drakt";
import {
  A4, BREDDE, DEMPET, Flyt, GRA, GRONN, LINJE, LYS, M, ROD, TEKST, bilde, brytLinjer, fremdrift, ikon, nokkeltallRad, rammer,
  rundRekt, smultring, startRapport, stolper, tegnForside, type Fonter, type Nokkeltall,
} from "./pdfStil";

export { brytLinjer };

export interface RapportData {
  firma: { navn: string; linje: string; adresse: string; orgnr: string; tlf: string };
  tittel: string;
  prosjektnr?: string;
  kunde?: string;
  adresse?: string;
  matrikkel?: string;
  fag: string;
  utfort?: string;          // «2. september – 14. oktober 2026»
  timer?: string;           // «312,5 timer»
  /** For nøkkeltall og diagrammer */
  timerTall?: number;
  kalkyle?: number | null;
  arbeidsdager?: number;
  timerPerUke?: { navn: string; verdi: number }[];
  timerPerPerson?: { navn: string; verdi: number }[];
  utarbeidetAv: string;
  dato: string;             // «15. oktober 2026»
  innledning?: string;
  dagbok: { dato: string; tekst: string }[];
  tillegg: { tittel: string; beskrivelse?: string; detaljer?: string; godkjent?: string; signatur?: string | null }[];
  bilder: { data: Uint8Array; tekst?: string }[];
  varer: { navn: string; nobb: string; antall: string; lenke: string }[];
  /** Signerte sjekklister (egenkontroll) */
  egenkontroll?: { navn: string; signert: string; punkter: { tekst: string; svar: "ok" | "avvik" | "na"; kommentar?: string }[] }[];
  vedlegg: { navn: string; data: Uint8Array }[];
  boligmappa: boolean;
  /** Bedriftens logo som PNG (plate = trenger hvit bunn på det mørke feltet) og firmafarger */
  logo?: { png: Uint8Array; plate: boolean } | null;
  drakt?: Drakt | null;
}

function erPng(b: Uint8Array) { return b[0] === 0x89 && b[1] === 0x50 && b[2] === 0x4e && b[3] === 0x47; }
function erJpg(b: Uint8Array) { return b[0] === 0xff && b[1] === 0xd8; }
function erPdf(b: Uint8Array) { return b[0] === 0x25 && b[1] === 0x50 && b[2] === 0x44 && b[3] === 0x46; }

function lenke(page: PDFPage, x: number, y: number, w: number, h: number, url: string) {
  const ctx = page.doc.context;
  const annot = ctx.register(ctx.obj({
    Type: "Annot", Subtype: "Link", Rect: [x, y, x + w, y + h], Border: [0, 0, 0],
    A: { Type: "Action", S: "URI", URI: PDFString.of(url) },
  }));
  const eks = page.node.lookup(PDFName.of("Annots"));
  if (eks && "push" in (eks as object)) (eks as unknown as { push(a: unknown): void }).push(annot);
  else page.node.set(PDFName.of("Annots"), ctx.obj([annot]));
}

const tall = (x: number) => (Math.round(x * 10) / 10).toLocaleString("nb-NO");

export async function lagSluttrapport(d: RapportData, fonter?: Fonter): Promise<Uint8Array> {
  const s = await startRapport({ drakt: d.drakt, logo: d.logo, fonter });
  const { doc, R, B } = s;
  doc.setTitle(`Sluttdokumentasjon – ${d.tittel}`);
  doc.setAuthor(d.firma.navn);
  doc.setSubject([d.adresse, d.matrikkel].filter(Boolean).join(" · "));

  // ---------------------------------------------------------------- forside
  const forsideBilde = d.bilder.length ? await bilde(doc, d.bilder[0]!.data) : null;
  const okPunkter = (d.egenkontroll ?? []).flatMap((k) => k.punkter);
  const nt: Nokkeltall[] = [];
  if (d.timerTall) nt.push({ ikon: "klokke", tall: tall(d.timerTall), tekst: "timer på jobben" });
  if (d.arbeidsdager) nt.push({ ikon: "kalender", tall: String(d.arbeidsdager), tekst: d.arbeidsdager === 1 ? "arbeidsdag" : "arbeidsdager" });
  if (d.bilder.length) nt.push({ ikon: "kamera", tall: String(d.bilder.length), tekst: d.bilder.length === 1 ? "bilde" : "bilder" });
  if (d.egenkontroll?.length) nt.push({ ikon: "skjold", tall: String(d.egenkontroll.length), tekst: d.egenkontroll.length === 1 ? "signert sjekkliste" : "signerte sjekklister", farge: GRONN });
  else if (d.varer.length) nt.push({ ikon: "dokument", tall: String(d.varer.length), tekst: "produkter med FDV" });
  const { side: f, y: fy } = tegnForside(s, {
    type: "Sluttdokumentasjon", tittel: d.tittel, undertittel: d.adresse,
    firma: { navn: d.firma.navn, linje: d.firma.linje }, bilde: forsideBilde, nokkeltall: nt.slice(0, 4),
    fakta: ([
      ["Kunde", d.kunde ?? ""], ["Eiendom (matrikkel)", d.matrikkel ?? ""], ["Fag", d.fag], ["Utført", d.utfort ?? ""],
      ["Prosjektnr.", d.prosjektnr ?? ""], ["Utarbeidet av", `${d.utarbeidetAv}, ${d.dato}`],
    ] as [string, string][]).filter(([, v]) => v),
  });
  let innledningVist = false;
  if (d.innledning) {
    const linjer = brytLinjer(d.innledning, R, 10.5, BREDDE - 34).slice(0, Math.max(2, Math.floor((fy - M - 50) / 15)));
    const h = linjer.length * 15 + 22;
    if (fy - h > M + 40) {
      rundRekt(f, M, fy - h + 6, BREDDE, h, 8, { farge: LYS });
      f.drawRectangle({ x: M, y: fy - h + 14, width: 3.5, height: h - 16, color: s.aksent });
      linjer.forEach((l, n) => f.drawText(l, { x: M + 18, y: fy - 12 - n * 15, size: 10.5, font: R, color: TEKST }));
      innledningVist = brytLinjer(d.innledning, R, 10.5, BREDDE - 34).length === linjer.length;
    }
  }

  // ---------------------------------------------------------------- innholdssider
  const fl = new Flyt(s);
  fl.sider.push(f);
  fl.nySide();
  if (d.innledning && !innledningVist) { fl.boks(d.innledning); fl.y -= 6; }

  // Timer og fremdrift med diagrammer
  const harUker = (d.timerPerUke?.length ?? 0) > 1, harPers = (d.timerPerPerson?.length ?? 0) > 0;
  if (d.timerTall && (harUker || harPers || d.kalkyle)) {
    fl.overskrift("Arbeidet i tall", "graf", 180);
    if (d.kalkyle) {
      fl.y = fremdrift(s, fl.side, M, fl.y, BREDDE, d.timerTall / d.kalkyle, `${tall(d.timerTall)} av ${tall(d.kalkyle)} kalkulerte timer`,
        d.timerTall <= d.kalkyle ? `${Math.round((d.timerTall / d.kalkyle) * 100)} %` : `${tall(d.timerTall - d.kalkyle)} t over`) - 10;
    }
    if (harUker) {
      fl.plass(170);
      stolper(s, fl.side, M, fl.y, BREDDE, 160, d.timerPerUke!.slice(-16), { tittel: "Timer per uke", enhet: "" });
      fl.y -= 176;
    }
    if (harPers) {
      const pers = d.timerPerPerson!.slice(0, 6);
      fl.plass(40 + pers.length * 30);
      fl.side.drawText("Hvem gjorde jobben", { x: M, y: fl.y - 10, size: 10, font: B, color: TEKST });
      fl.y -= 22;
      const maks = Math.max(...pers.map((p) => p.verdi), 1);
      for (const p of pers) fl.y = fremdrift(s, fl.side, M, fl.y, BREDDE, p.verdi / maks, p.navn, `${tall(p.verdi)} t`, s.hoved) + 2;
      fl.y -= 8;
    }
  }

  if (d.dagbok.length) {
    fl.overskrift("Utført arbeid", "verktoy");
    const datoB = 112;
    for (const x of d.dagbok) {
      const linjer = brytLinjer(x.tekst, R, 10.5, BREDDE - datoB - 4);
      fl.plass(Math.min(linjer.length, 3) * 15 + 12);
      // tidslinje: prikk og strek
      fl.side.drawCircle({ x: M + datoB - 14, y: fl.y + 3.5, size: 3.6, color: s.hoved });
      fl.side.drawText(x.dato, { x: M, y: fl.y, size: 9.5, font: B, color: DEMPET });
      const y0 = fl.y;
      for (const l of linjer) { fl.plass(15); fl.side.drawText(l, { x: M + datoB, y: fl.y, size: 10.5, font: R, color: TEKST }); fl.y -= 15; }
      if (fl.y < y0) fl.side.drawLine({ start: { x: M + datoB - 14, y: y0 - 2 }, end: { x: M + datoB - 14, y: fl.y + 2 }, thickness: 1.2, color: LINJE });
      fl.y -= 8;
    }
    fl.y -= 6;
  }

  if (d.tillegg.length) {
    fl.overskrift("Godkjent tilleggsarbeid", "pluss", 110);
    for (const t of d.tillegg) {
      fl.plass(80);
      const top = fl.y;
      fl.avsnitt(t.tittel, 11.5, B, TEKST, 14);
      if (t.beskrivelse) fl.avsnitt(t.beskrivelse, 10.5, R, TEKST, 14);
      if (t.detaljer) fl.avsnitt(t.detaljer, 9.5, R, DEMPET, 14);
      if (t.signatur?.startsWith("data:image/png")) {
        try {
          const img = await doc.embedPng(t.signatur);
          const h = 34, w = Math.min(160, (img.width / img.height) * h);
          fl.plass(h + 20);
          fl.side.drawImage(img, { x: M + 14, y: fl.y - h + 10, width: w, height: h });
          fl.y -= h + 4;
        } catch { /* ingen signatur */ }
      }
      if (t.godkjent) fl.avsnitt(t.godkjent, 9.5, R, GRONN, 14);
      if (fl.side === fl.sider[fl.sider.length - 1] && fl.y < top) fl.side.drawRectangle({ x: M, y: fl.y + 6, width: 3, height: Math.min(top - fl.y + 6, top - M), color: s.aksent });
      fl.y -= 16;
    }
  }

  if (d.bilder.length) {
    fl.overskrift("Bilder fra arbeidet", "kamera", 210);
    await fl.bilder(d.bilder);
  }

  if (d.egenkontroll?.length) {
    fl.overskrift("Egenkontroll", "skjold", 140);
    const ant = { ok: okPunkter.filter((p) => p.svar === "ok").length, avvik: okPunkter.filter((p) => p.svar === "avvik").length, na: okPunkter.filter((p) => p.svar === "na").length };
    fl.plass(110);
    smultring(s, fl.side, M + 48, fl.y - 48, 44, [
      { navn: "OK", verdi: ant.ok, farge: GRONN }, { navn: "Avvik (lukket)", verdi: ant.avvik, farge: ROD }, { navn: "Ikke aktuelt", verdi: ant.na, farge: GRA },
    ], { tall: String(okPunkter.length), tekst: "kontrollpunkter" });
    fl.side.drawText("Sjekklistene er fylt ut og signert på byggeplassen underveis i arbeidet.", { x: M + 280, y: fl.y - 30, size: 9, font: R, color: DEMPET });
    fl.y -= 110;
    const SVAR = { ok: "OK", avvik: "Avvik", na: "Ikke aktuelt" } as const;
    const FARGE = { ok: GRONN, avvik: ROD, na: DEMPET } as const;
    for (const k of d.egenkontroll) {
      fl.plass(60);
      fl.avsnitt(k.navn, 11.5, B);
      fl.avsnitt(k.signert, 9, R, GRONN);
      fl.y -= 4;
      for (const pt of k.punkter) {
        const linjer = brytLinjer(pt.tekst, R, 10, BREDDE - 100);
        const kom = pt.kommentar ? brytLinjer(pt.kommentar, R, 9, BREDDE - 110) : [];
        fl.plass(linjer.length * 13 + kom.length * 11 + 8);
        ikon(fl.side, pt.svar === "ok" ? "sjekk" : pt.svar === "avvik" ? "varsel" : "liste", M, fl.y + 9, 11, FARGE[pt.svar] ?? DEMPET, 2);
        linjer.forEach((l, n) => fl.side.drawText(l, { x: M + 18, y: fl.y - n * 13, size: 10, font: R, color: TEKST }));
        const sv = SVAR[pt.svar] ?? "";
        const sw = B.widthOfTextAtSize(sv, 8.5) + 14;
        rundRekt(fl.side, A4.w - M - sw, fl.y - 4, sw, 14, 7, { farge: rgb(1, 1, 1), kant: FARGE[pt.svar] ?? DEMPET, kantB: 0.8 });
        fl.side.drawText(sv, { x: A4.w - M - sw + 7, y: fl.y, size: 8.5, font: B, color: FARGE[pt.svar] ?? DEMPET });
        fl.y -= linjer.length * 13;
        kom.forEach((l) => { fl.side.drawText(l, { x: M + 28, y: fl.y, size: 9, font: R, color: DEMPET }); fl.y -= 11; });
        fl.side.drawLine({ start: { x: M, y: fl.y + 4 }, end: { x: A4.w - M, y: fl.y + 4 }, thickness: 0.3, color: LINJE });
        fl.y -= 6;
      }
      fl.y -= 12;
    }
  }

  if (d.varer.length || d.vedlegg.length) {
    fl.overskrift("FDV – forvaltning, drift og vedlikehold", "dokument", 110);
    fl.avsnitt("Produktene som er brukt i arbeidet. Klikk på lenken for produktdatablad, FDV og monteringsanvisning hos NOBB.", 10, R, DEMPET);
    fl.y -= 6;
    if (d.varer.length) {
      const kx = [M, M + 250, M + 320, M + 380];
      fl.plass(60);
      rundRekt(fl.side, M, fl.y - 7, BREDDE, 22, 5, { farge: s.hoved });
      ["Produkt", "NOBB", "Antall", "Dokumentasjon"].forEach((t, n) => fl.side.drawText(t, { x: kx[n]! + 6, y: fl.y, size: 9, font: B, color: rgb(1, 1, 1) }));
      fl.y -= 22;
      let rad = 0;
      for (const v of d.varer) {
        const linjer = brytLinjer(v.navn, R, 9.5, 240);
        const h = linjer.length * 13 + 6;
        fl.plass(h);
        if (rad++ % 2 === 1) fl.side.drawRectangle({ x: M, y: fl.y - h + 10, width: BREDDE, height: h, color: LYS });
        linjer.forEach((l, n) => fl.side.drawText(l, { x: kx[0]! + 6, y: fl.y - n * 13, size: 9.5, font: R, color: TEKST }));
        fl.side.drawText(v.nobb, { x: kx[1]! + 6, y: fl.y, size: 9.5, font: R, color: TEKST });
        fl.side.drawText(v.antall, { x: kx[2]! + 6, y: fl.y, size: 9.5, font: R, color: TEKST });
        if (v.lenke) {
          const vis = "Åpne FDV hos NOBB";
          fl.side.drawText(vis, { x: kx[3]! + 6, y: fl.y, size: 9.5, font: B, color: rgb(0.04, 0.12, 0.75) });
          lenke(fl.side, kx[3]! + 6, fl.y - 3, B.widthOfTextAtSize(vis, 9.5), 13, v.lenke);
        }
        fl.y -= h;
      }
      fl.y -= 10;
    }
  }

  // Vedlegg: last dem inn nå, så sidetallene kan stå i oversikten
  const lastet: { navn: string; doc?: PDFDocument; img?: Uint8Array }[] = [];
  for (const v of d.vedlegg) {
    if (erPdf(v.data)) {
      try { lastet.push({ navn: v.navn, doc: await PDFDocument.load(v.data, { ignoreEncryption: true }) }); continue; } catch { /* hoppes over */ }
    } else if (erJpg(v.data) || erPng(v.data)) { lastet.push({ navn: v.navn, img: v.data }); continue; }
    lastet.push({ navn: v.navn });
  }

  fl.overskrift("Garanti og reklamasjon", "skjold", 160);
  fl.avsnitt("Arbeidet er utført i henhold til avtale, gjeldende forskrifter og produsentenes monteringsanvisninger. Oppdager du feil eller mangler, gi oss beskjed så snart som mulig. Reklamasjon behandles etter avtalen og gjeldende lov. For forbrukere gjelder håndverkertjenesteloven, med en absolutt frist på fem år for arbeid som skal vare vesentlig lenger. Følg FDV-dokumentasjonen for riktig vedlikehold.");
  fl.y -= 34;
  fl.plass(70);
  const sb = (BREDDE - 40) / 3;
  [["Overlevert av", `${d.utarbeidetAv}, ${d.firma.navn}`], ["Mottatt av kunde", d.kunde ?? ""], ["Sted og dato", ""]].forEach(([k, v], n) => {
    const x = M + n * (sb + 20);
    ikon(fl.side, "signatur", x, fl.y + 26, 16, s.hoved, 1.6);
    fl.side.drawLine({ start: { x, y: fl.y }, end: { x: x + sb, y: fl.y }, thickness: 0.8, color: TEKST });
    fl.side.drawText(k!, { x, y: fl.y - 13, size: 8.5, font: B, color: DEMPET });
    if (v) brytLinjer(v, R, 9, sb).slice(0, 2).forEach((l, i) => fl.side.drawText(l, { x, y: fl.y - 25 - i * 11, size: 9, font: R, color: TEKST }));
  });
  fl.y -= 64;

  if (d.boligmappa) {
    fl.boks([
      "1. Logg inn på boligmappa.no eller i Boligmappa-appen med BankID.",
      `2. Velg boligen${d.matrikkel ? ` (${d.matrikkel})` : ""}.`,
      `3. Last opp denne PDF-en som ett dokument. Velg «Sluttdokumentasjon» og faget «${d.fag}» hvis du blir spurt.`,
      "4. Ta vare på den. Dokumentasjonen følger boligen og er nyttig ved salg, forsikring og vedlikehold.",
    ].join("\n"), { tittel: "Legg dokumentasjonen i Boligmappa", farge: s.hoved, str: 10 });
  }

  // Vedleggsoversikt med sidetall
  if (lastet.length) {
    let start = fl.sider.length + 1 + (fl.y - 40 - lastet.length * 16 < M + 40 ? 1 : 0);
    const oversikt = lastet.map((v) => {
      const n = v.doc ? v.doc.getPageCount() : v.img ? 1 : 0;
      const r = { navn: v.navn, side: n ? start : null }; start += n; return r;
    });
    fl.plass(40 + oversikt.length * 16);
    fl.y -= 8;
    fl.side.drawText("Vedlegg", { x: M, y: fl.y, size: 12.5, font: B, color: TEKST }); fl.y -= 18;
    oversikt.forEach((v, i) => {
      fl.plass(16);
      fl.side.drawText(`${i + 1}. ${v.navn}`, { x: M, y: fl.y, size: 10, font: R, color: TEKST });
      const t = v.side ? `side ${v.side}` : "kunne ikke legges ved";
      fl.side.drawText(t, { x: A4.w - M - R.widthOfTextAtSize(t, 10), y: fl.y, size: 10, font: R, color: DEMPET });
      fl.y -= 16;
    });
  }

  const vedleggSider = lastet.reduce((n, v) => n + (v.doc ? v.doc.getPageCount() : v.img ? 1 : 0), 0);
  rammer(s, fl.sider, {
    tittel: d.tittel, type: "Sluttdokumentasjon", totalt: fl.sider.length + vedleggSider,
    bunn: [d.firma.navn, d.firma.orgnr && `Org.nr. ${d.firma.orgnr}`, d.firma.adresse, d.firma.tlf && `Tlf. ${d.firma.tlf}`].filter(Boolean).join("  ·  "),
  });

  // Legg ved FDV-dokumenter og sjekklister
  for (const v of lastet) {
    if (v.doc) {
      const kopier = await doc.copyPages(v.doc, v.doc.getPageIndices());
      kopier.forEach((p) => doc.addPage(p));
    } else if (v.img) {
      const img = await bilde(doc, v.img);
      if (!img) continue;
      const p = doc.addPage([A4.w, A4.h]);
      const sk = Math.min((A4.w - 2 * M) / img.width, (A4.h - 2 * M - 20) / img.height);
      p.drawText(v.navn, { x: M, y: A4.h - 32, size: 9, font: B, color: DEMPET });
      p.drawImage(img, { x: (A4.w - img.width * sk) / 2, y: (A4.h - img.height * sk) / 2 - 10, width: img.width * sk, height: img.height * sk });
    }
  }
  return doc.save();
}
