// Egenkontroll-rapport (PDF) for ett prosjekt: kontrollplan, avvik fra egenkontrollen og hver sjekkliste
// med svar, målinger, hvem som utførte og signerte, og kontroll av faglig leder.
// Dokumentasjon av egenkontroll etter byggesaksforskriften (sentral godkjenning / tilsyn).
import { rgb } from "pdf-lib";
import type { Drakt } from "./drakt";
import type { Data } from "./ferie";
import { langDato } from "./ferie";
import { AVVIK_STATUS } from "./hms";
import { KONTROLL_STATUS, SVAR, kontrollStatus, type Svar } from "./kvalitet";
import { firma, orgnrVis } from "./profil";
import {
  A4, BREDDE, DEMPET, Flyt, GRA, GRONN, LINJE, M, ORANSJE, ROD, TEKST, brytLinjer, ikon, rammer, rundRekt, smultring, startRapport,
  tegnForside, type Fonter, type Logo,
} from "./pdfStil";
import type { Prosjekt } from "./timer";

export interface EgenkontrollData {
  firma: string;
  firmaLinje?: string;
  bunn?: string;
  logo?: Logo | null;
  drakt?: Drakt | null;
  prosjekt: string;
  adresse?: string;
  kunde?: string;
  utarbeidetAv: string;
  dato: string;
  plan: { navn: string; dok: string; ansvarlig: string; frist: string; status: string }[];
  avvik: { tittel: string; status: string; tiltak: string; lukket: string }[];
  lister: {
    navn: string; dok: string; signert: string; godkjent: string;
    punkter: { seksjon?: string; tekst: string; svar: string; svarType?: Svar | null; maaling?: string; kommentar?: string; utfort?: string; avvik?: string }[];
  }[];
}

const dato = (t?: string | null) => (t ? langDato(t.slice(0, 10)) : "");

/** Samler det som skal i rapporten fra appens data */
export function egenkontrollData(d: Data, p: Prosjekt, utarbeidetAv: string, idag: string): EgenkontrollData {
  const navn = (id?: string | null) => d.ansatte.find((a) => a.id === id)?.navn ?? "";
  const k = d.kunder.find((x) => x.id === p.kunde_id);
  const lister = (d.sjekklister ?? []).filter((s) => s.prosjekt_id === p.id)
    .sort((a, b) => (a.frist ?? "9999").localeCompare(b.frist ?? "9999") || a.opprettet.localeCompare(b.opprettet));
  const ider = new Set(lister.map((s) => s.id));
  return {
    firma: firma(d.bedrift).navn,
    prosjekt: `${p.visma_nr ? `${p.visma_nr} · ` : ""}${p.navn}`,
    adresse: p.adresse || undefined,
    kunde: k?.navn || undefined,
    firmaLinje: firma(d.bedrift).beskrivelse,
    bunn: (() => { const f = firma(d.bedrift); return [f.navn, f.orgnr && `Org.nr. ${orgnrVis(f.orgnr)}`, f.adresseLinje, f.telefon && `Tlf. ${f.telefon}`].filter(Boolean).join("  ·  "); })(),
    drakt: d.drakt ?? null,
    utarbeidetAv, dato: langDato(idag),
    plan: lister.map((s) => ({
      navn: s.navn, dok: s.dok_nr ? `${s.dok_nr}${s.revisjon ? ` rev. ${s.revisjon}` : ""}` : "",
      ansvarlig: navn(s.ansvarlig_id ?? s.opprettet_av), frist: s.frist ? langDato(s.frist) : "", status: KONTROLL_STATUS[kontrollStatus(s)],
    })),
    avvik: d.avvik.filter((a) => a.sjekkliste_id && ider.has(a.sjekkliste_id)).map((a) => ({
      tittel: a.tittel, status: AVVIK_STATUS[a.status], tiltak: a.tiltak,
      lukket: a.status === "lukket" ? `Lukket av ${navn(a.lukket_av)}${a.lukket_tid ? `, ${dato(a.lukket_tid)}` : ""}` : "",
    })),
    lister: lister.filter((s) => s.status !== "planlagt").map((s) => ({
      navn: s.navn, dok: s.dok_nr ? `${s.dok_nr}${s.revisjon ? ` rev. ${s.revisjon}` : ""}` : "",
      signert: s.signert_av ? `Signert av ${navn(s.signert_av)}${s.signert_tid ? `, ${dato(s.signert_tid)}` : ""}` : "Ikke signert",
      godkjent: s.godkjent_av ? `Kontrollert og godkjent av ${navn(s.godkjent_av)}${s.godkjent_tid ? `, ${dato(s.godkjent_tid)}` : ""}` : "Ikke kontrollert av faglig leder",
      punkter: s.punkter.map((x) => {
        const a = x.avvik_id ? d.avvik.find((y) => y.id === x.avvik_id) : undefined;
        return {
          seksjon: x.seksjon, tekst: x.tekst, svar: x.svar ? SVAR[x.svar] : "Ikke besvart", svarType: x.svar ?? null,
          maaling: x.maal ? `Målt: ${(x.verdi ?? "").trim() || "–"} ${x.maal}` : undefined,
          kommentar: (x.kommentar ?? "").trim() || undefined,
          utfort: x.av ? `${navn(x.av)}${x.tid ? ` ${dato(x.tid)}` : ""}` : undefined,
          avvik: a ? `Avvik ${AVVIK_STATUS[a.status].toLowerCase()}${a.tiltak ? ` – tiltak: ${a.tiltak}` : ""}` : undefined,
        };
      }),
    })),
  };
}

const FARGE: Record<string, ReturnType<typeof rgb>> = { ok: GRONN, avvik: ROD, na: DEMPET };
const IKON: Record<string, string> = { ok: "sjekk", avvik: "varsel", na: "liste" };

export async function lagEgenkontrollRapport(d: EgenkontrollData, fonter?: Partial<Fonter>): Promise<Uint8Array> {
  const s = await startRapport({ drakt: d.drakt, logo: d.logo, fonter });
  const { doc, R, B } = s;
  doc.setTitle(`Egenkontroll – ${d.prosjekt}`);
  doc.setAuthor(d.firma);

  const punkter = d.lister.flatMap((l) => l.punkter);
  const ant = { ok: 0, avvik: 0, na: 0, ubesvart: 0 };
  for (const p of punkter) { if (p.svarType === "ok" || p.svarType === "avvik" || p.svarType === "na") ant[p.svarType]++; else ant.ubesvart++; }
  const godkjent = d.lister.filter((l) => !l.godkjent.startsWith("Ikke")).length;
  const apneAvvik = d.avvik.filter((a) => !a.lukket).length;
  const { side: f } = tegnForside(s, {
    type: "Egenkontroll", tittel: d.prosjekt, undertittel: d.adresse,
    firma: { navn: d.firma, linje: d.firmaLinje },
    nokkeltall: [
      { ikon: "liste", tall: String(d.plan.length), tekst: d.plan.length === 1 ? "kontroll i planen" : "kontroller i planen" },
      { ikon: "sjekk", tall: String(punkter.length), tekst: "kontrollpunkter" },
      { ikon: "skjold", tall: `${godkjent}/${d.lister.length}`, tekst: "godkjent av faglig leder", farge: godkjent === d.lister.length && d.lister.length ? GRONN : ORANSJE },
      { ikon: "varsel", tall: String(d.avvik.length), tekst: apneAvvik ? `avvik, ${apneAvvik} åpne` : "avvik, alle lukket", farge: apneAvvik ? ROD : GRONN },
    ],
    fakta: ([["Kunde", d.kunde ?? ""], ["Adresse", d.adresse ?? ""], ["Utarbeidet av", d.utarbeidetAv], ["Dato", d.dato]] as [string, string][]).filter(([, v]) => v),
  });

  const fl = new Flyt(s);
  fl.sider.push(f);
  fl.nySide();
  fl.boks("Dokumentasjon av egenkontroll for arbeidet på prosjektet: kontrollplan, utførte kontroller med svar og målinger, avvik og hvordan de er lukket, og kontroll av faglig leder.", { str: 10 });

  if (punkter.length) {
    fl.overskrift("Resultat", "graf", 110);
    fl.plass(110);
    smultring(s, fl.side, M + 48, fl.y - 48, 44, [
      { navn: "OK", verdi: ant.ok, farge: GRONN }, { navn: "Avvik", verdi: ant.avvik, farge: ROD },
      { navn: "Ikke aktuelt", verdi: ant.na, farge: GRA }, ...(ant.ubesvart ? [{ navn: "Ikke besvart", verdi: ant.ubesvart, farge: LINJE }] : []),
    ], { tall: String(punkter.length), tekst: "kontrollpunkter" });
    fl.y -= 112;
  }

  // Kontrollplan
  fl.overskrift("Kontrollplan", "kalender", 60);
  if (!d.plan.length) fl.avsnitt("Ingen kontroller er registrert.", 10, R, DEMPET);
  else {
    const kx = [M, M + 200, M + 305, M + 390];
    rundRekt(fl.side, M, fl.y - 7, BREDDE, 22, 5, { farge: s.hoved });
    ["Kontroll", "Ansvarlig", "Frist", "Status"].forEach((t, n) => fl.side.drawText(t, { x: kx[n]! + 6, y: fl.y, size: 9, font: B, color: rgb(1, 1, 1) }));
    fl.y -= 22;
    let rad = 0;
    for (const r of d.plan) {
      const linjer = brytLinjer(r.dok ? `${r.navn} (${r.dok})` : r.navn, R, 9.5, 190);
      const st = brytLinjer(r.status, R, 9.5, BREDDE - (kx[3]! - M) - 8);
      const h = Math.max(linjer.length, st.length) * 12 + 8;
      fl.plass(h);
      if (rad++ % 2 === 1) fl.side.drawRectangle({ x: M, y: fl.y - h + 10, width: BREDDE, height: h, color: s.hovedLys });
      linjer.forEach((l, n) => fl.side.drawText(l, { x: kx[0]! + 6, y: fl.y - n * 12, size: 9.5, font: R, color: TEKST }));
      fl.side.drawText(brytLinjer(r.ansvarlig || "–", R, 9.5, 100)[0]!, { x: kx[1]! + 6, y: fl.y, size: 9.5, font: R, color: TEKST });
      fl.side.drawText(r.frist || "–", { x: kx[2]! + 6, y: fl.y, size: 9.5, font: R, color: TEKST });
      st.forEach((l, n) => fl.side.drawText(l, { x: kx[3]! + 6, y: fl.y - n * 12, size: 9.5, font: B, color: TEKST }));
      fl.y -= h;
    }
  }

  // Avvik
  fl.overskrift("Avvik fra egenkontrollen", "varsel", 50);
  if (!d.avvik.length) fl.boks("Ingen avvik er registrert i egenkontrollen.", { farge: GRONN, str: 10 });
  for (const a of d.avvik) {
    fl.boks([a.tiltak ? `Tiltak: ${a.tiltak}` : "", a.lukket].filter(Boolean).join("\n") || a.status, { tittel: `${a.tittel} – ${a.status}`, farge: a.lukket ? GRONN : ROD, str: 9.5 });
  }

  // Sjekklistene
  for (const l of d.lister) {
    fl.overskrift(l.dok ? `${l.navn} (${l.dok})` : l.navn, "skjold", 80);
    fl.avsnitt(l.signert, 9.5, R, l.signert.startsWith("Ikke") ? ORANSJE : GRONN);
    fl.avsnitt(l.godkjent, 9.5, R, l.godkjent.startsWith("Ikke") ? ORANSJE : GRONN);
    fl.y -= 6;
    let sek: string | undefined;
    for (const [i, pt] of l.punkter.entries()) {
      if (pt.seksjon && pt.seksjon !== sek) {
        sek = pt.seksjon; fl.plass(30); fl.y -= 2;
        fl.side.drawText(pt.seksjon.toUpperCase(), { x: M, y: fl.y, size: 8.5, font: B, color: s.hoved }); fl.y -= 14;
      }
      const linjer = brytLinjer(`${i + 1}. ${pt.tekst}`, R, 10, BREDDE - 110);
      const ekstra = [pt.maaling, pt.kommentar, pt.avvik, pt.utfort ? `Utført av ${pt.utfort}` : undefined].filter((x): x is string => !!x)
        .flatMap((x) => brytLinjer(x, R, 8.5, BREDDE - 110));
      fl.plass(linjer.length * 13 + ekstra.length * 11 + 10);
      const farge = (pt.svarType && FARGE[pt.svarType]) || DEMPET;
      ikon(fl.side, (pt.svarType && IKON[pt.svarType]) || "liste", M, fl.y + 9, 11, farge, 2);
      linjer.forEach((t, n) => fl.side.drawText(t, { x: M + 18, y: fl.y - n * 13, size: 10, font: R, color: TEKST }));
      const sw = B.widthOfTextAtSize(pt.svar, 8.5) + 14;
      rundRekt(fl.side, A4.w - M - sw, fl.y - 4, sw, 14, 7, { farge: rgb(1, 1, 1), kant: farge, kantB: 0.8 });
      fl.side.drawText(pt.svar, { x: A4.w - M - sw + 7, y: fl.y, size: 8.5, font: B, color: farge });
      fl.y -= linjer.length * 13;
      for (const e of ekstra) { fl.side.drawText(e, { x: M + 28, y: fl.y, size: 8.5, font: R, color: DEMPET }); fl.y -= 11; }
      fl.side.drawLine({ start: { x: M, y: fl.y + 4 }, end: { x: A4.w - M, y: fl.y + 4 }, thickness: 0.3, color: LINJE });
      fl.y -= 6;
    }
  }

  rammer(s, fl.sider, { tittel: d.prosjekt, type: "Egenkontroll", bunn: d.bunn ?? d.firma });
  return doc.save();
}
