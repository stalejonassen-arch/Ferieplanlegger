// ByggLogg Kontrakt: sluttoppstilling som PDF i ByggLogg-rapportdrakten. Kontraktssum, godkjente tillegg,
// krav som står åpne og bestridte krav, fristforlengelse, fakturert og til gode, og varslene på hver sak.
// Et utkast får «UTKAST» på forsiden. Prosjektleder sender selv, og markerer det som sendt i appen.
import { rgb } from "pdf-lib";
import type { Drakt } from "./drakt";
import {
  BREDDE, DEMPET, Flyt, GRONN, M, ORANSJE, ROD, TEKST, brytLinjer, rammer, rundRekt, startRapport, tegnForside,
  type Fonter, type Logo,
} from "./pdfStil";
import { mot, type Standard } from "./ns";
import type { LinjeStatus, Sluttoppgjor } from "./sluttoppgjor";

export interface SluttoppstillingData {
  firma: string; firmaLinje?: string; bunn?: string; logo?: Logo | null; drakt?: Drakt | null;
  prosjekt: string; adresse?: string; byggherre: string; standard: string;
  /** Standarden (8405 …). På NS 8415–8417 står «hovedentreprenøren» der det ellers står «byggherren». */
  std?: Standard;
  overtakelse?: string; frist?: string; dato: string; utarbeidetAv: string; utkast: boolean;
  s: Sluttoppgjor;
  /** «12.3.2027» – datoformat fra appen */
  dagTekst: (iso: string) => string;
}

const kr = (n: number) => `kr ${Math.round(n).toLocaleString("nb-NO").replace(/\u00a0/g, " ")}`;
/** Kort beløp til nøkkeltallene på forsiden: «kr 2,60 mill.» */
const krKort = (n: number) => (Math.abs(n) >= 1e6 ? `kr ${(n / 1e6).toFixed(2).replace(".", ",")} mill.` : kr(n));
const STATUS: Record<LinjeStatus, string> = { godkjent: "Godkjent", krevd: "Krevd", bestridt: "Bestridt", avvist: "Avvist" };
const FARGE: Record<LinjeStatus, ReturnType<typeof rgb>> = { godkjent: GRONN, krevd: ORANSJE, bestridt: ROD, avvist: DEMPET };

export async function lagSluttoppstilling(d: SluttoppstillingData, fonter?: Partial<Fonter>): Promise<Uint8Array> {
  const st = await startRapport({ drakt: d.drakt, logo: d.logo, fonter });
  const { doc, R, B } = st;
  const s = d.s;
  doc.setTitle(`Sluttoppstilling – ${d.prosjekt}`);
  doc.setAuthor(d.firma);
  const { side: f } = tegnForside(st, {
    type: d.utkast ? "Sluttoppstilling · utkast" : "Sluttoppstilling", tittel: d.prosjekt, undertittel: d.adresse,
    firma: { navn: d.firma, linje: d.firmaLinje },
    nokkeltall: [
      { ikon: "dokument", tall: s.sluttsum != null ? krKort(s.sluttsum) : "–", tekst: "sluttsum eks. mva." },
      { ikon: "sjekk", tall: krKort(s.fakturert), tekst: "fakturert", farge: GRONN },
      { ikon: "graf", tall: s.tilgode != null ? krKort(s.tilgode) : "–", tekst: "til gode", farge: (s.tilgode ?? 0) > 0 ? ORANSJE : GRONN },
      { ikon: "kalender", tall: String(s.dagerKrevd), tekst: s.dagerKrevd === 1 ? "dag fristforlengelse krevd" : "dager fristforlengelse krevd" },
    ],
    fakta: ([[mot("Byggherre", d.std), d.byggherre], ["Kontrakt", d.standard], ["Overtakelse", d.overtakelse ?? ""], ["Sendes innen", d.frist ?? ""], ["Utarbeidet av", d.utarbeidetAv], ["Dato", d.dato]] as [string, string][]).filter(([, v]) => v),
  });

  const fl = new Flyt(st);
  fl.sider.push(f);
  fl.nySide();
  if (d.utkast) fl.boks(mot("Dette er et utkast laget av ByggLogg. Merk sluttoppstillingen som sendt i appen for å fjerne utkastmerket. Gå gjennom tallene og forbeholdene før sluttoppstillingen sendes byggherren.", d.std), { tittel: "Utkast", farge: ORANSJE, str: 10 });

  // Oppstillingen
  fl.overskrift("Oppstilling", "liste", 80);
  const kx = [M, M + 270, M + 345, M + 395];
  const hode = () => {
    rundRekt(fl.side, M, fl.y - 7, BREDDE, 22, 5, { farge: st.hoved });
    ["Post", "Status", "Dager", "Beløp eks. mva."].forEach((t, n) => {
      const x = n === 3 ? M + BREDDE - 6 - B.widthOfTextAtSize(t, 9) : kx[n]! + 6;
      fl.side.drawText(t, { x, y: fl.y, size: 9, font: B, color: rgb(1, 1, 1) });
    });
    fl.y -= 22;
  };
  hode();
  let rad = 0;
  const linje = (tekst: string, status: string, farge: ReturnType<typeof rgb>, dager: string, belop: string, fet = false) => {
    const t = brytLinjer(tekst, fet ? B : R, 9.5, 260);
    const h = t.length * 12 + 8;
    if (fl.y - h < M + 34) { fl.nySide(); hode(); }
    if (rad++ % 2 === 1) fl.side.drawRectangle({ x: M, y: fl.y - h + 10, width: BREDDE, height: h, color: st.hovedLys });
    t.forEach((l, n) => fl.side.drawText(l, { x: kx[0]! + 6, y: fl.y - n * 12, size: 9.5, font: fet ? B : R, color: TEKST }));
    if (status) fl.side.drawText(status, { x: kx[1]! + 6, y: fl.y, size: 9.5, font: B, color: farge });
    if (dager) fl.side.drawText(dager, { x: kx[2]! + 6, y: fl.y, size: 9.5, font: R, color: TEKST });
    if (belop) fl.side.drawText(belop, { x: M + BREDDE - 6 - (fet ? B : R).widthOfTextAtSize(belop, 9.5), y: fl.y, size: 9.5, font: fet ? B : R, color: TEKST });
    fl.y -= h;
  };
  linje("Kontraktssum", "", TEKST, "", s.kontraktssum != null ? kr(s.kontraktssum) : "–", true);
  for (const l of s.linjer.filter((x) => x.status !== "avvist"))
    linje(l.tekst, STATUS[l.status], FARGE[l.status], l.dager ? String(l.dager) : "", l.belop != null ? kr(l.belop) : "ikke tallfestet");
  fl.y -= 4;
  fl.side.drawLine({ start: { x: M, y: fl.y + 10 }, end: { x: M + BREDDE, y: fl.y + 10 }, thickness: 1, color: st.hoved });
  rad = 0;
  linje("Sluttsum", "", TEKST, s.dagerKrevd + s.dagerGodkjent ? String(s.dagerKrevd + s.dagerGodkjent) : "", s.sluttsum != null ? kr(s.sluttsum) : "–", true);
  linje("Fakturert hittil", "", TEKST, "", kr(-s.fakturert));
  linje("Til gode", "", TEKST, "", s.tilgode != null ? kr(s.tilgode) : "–", true);

  const avvist = s.linjer.filter((x) => x.status === "avvist");
  if (avvist.length) {
    fl.y -= 8;
    fl.avsnitt(mot("Krav byggherren har avvist (ikke med i sluttsummen, men opprettholdt ved forbehold):", d.std), 9.5, B, DEMPET);
    for (const l of avvist) fl.avsnitt(`• ${l.tekst}${l.belop != null ? ` – ${kr(l.belop)}` : ""}${l.dager ? `, ${l.dager} dager` : ""}`, 9.5, R, DEMPET, 8);
  }

  // Saker og varsler
  const medHist = s.linjer.filter((l) => l.sak && l.historikk.length);
  if (medHist.length) {
    fl.overskrift("Varsler og svar", "varsel", 60);
    for (const l of medHist) {
      fl.plass(34);
      fl.side.drawText(brytLinjer(l.tekst, B, 10.5, BREDDE)[0]!, { x: M, y: fl.y, size: 10.5, font: B, color: TEKST });
      fl.y -= 15;
      for (const h of l.historikk) fl.avsnitt(`${d.dagTekst(h.dato)}  ${h.hva}`, 9.5, R, DEMPET, 10);
      fl.y -= 6;
    }
  }

  fl.overskrift("Forbehold", "skjold", 60);
  fl.avsnitt(mot("Vi tar forbehold om å fremme krav som følger av forhold vi ikke kjente til da sluttoppstillingen ble laget, og om å opprettholde krav byggherren har avvist eller bestridt.", d.std), 10);

  rammer(st, fl.sider, { tittel: d.prosjekt, type: "Sluttoppstilling", bunn: d.bunn ?? d.firma });
  return doc.save();
}
