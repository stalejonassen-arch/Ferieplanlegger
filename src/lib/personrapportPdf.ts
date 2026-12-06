// Personlig månedsrapport som PDF, i samme stil som de andre ByggLogg-rapportene:
// forside med logo og nøkkeltall, timer på kunde mot interntid, og salg og DG med diagrammer.
import type { Drakt } from "./drakt";
import {
  BREDDE, DEMPET, Flyt, GRA, GRONN, M, ORANSJE, ROD, TEKST, fremdrift, nokkeltallRad, rammer, smultring, startRapport, stolper, tegnForside,
  type Fonter, type Logo, type Nokkeltall,
} from "./pdfStil";
import type { DgDel, Innhold } from "./personrapport";
import { periodeNavn } from "./rapport";

const kr = (n: number) => `${Math.round(n).toLocaleString("nb-NO")} kr`;
const pst = (n: number | null) => (n == null ? "–" : `${n.toLocaleString("nb-NO", { maximumFractionDigits: 1 })} %`);
const t1 = (n: number) => n.toLocaleString("nb-NO", { maximumFractionDigits: 1 });

export interface PersonPdfValg {
  firma: string; firmaLinje?: string; bunn: string;
  logo?: Logo | null; drakt?: Drakt | null; kommentar?: string; fonter?: Partial<Fonter>;
}

export async function lagPersonrapportPdf(i: Innhold, o: PersonPdfValg): Promise<Uint8Array> {
  const s = await startRapport({ drakt: o.drakt, logo: o.logo, fonter: o.fonter });
  const { doc, R, B } = s;
  const mnd = periodeNavn(i.periode);
  doc.setTitle(`Månedsrapport ${mnd} – ${i.navn}`);
  doc.setAuthor(o.firma);

  const t = i.timer, tot = i.totalt;
  const nt: Nokkeltall[] = [];
  if (t && t.sum) {
    nt.push({ ikon: "klokke", tall: t1(t.sum), tekst: "timer i alt" });
    nt.push({ ikon: "hus", tall: t1(t.kunde), tekst: "timer på kunde", farge: GRONN });
    nt.push({ ikon: "verktoy", tall: pst(t.andelIntern), tekst: "interntid", farge: t.snittAndelIntern != null && t.andelIntern <= t.snittAndelIntern ? GRONN : ORANSJE });
  }
  if (tot && (tot.mnd.omsetning || tot.hittil.omsetning)) {
    nt.push({ ikon: "graf", tall: kr(tot.mnd.omsetning), tekst: "salg denne måneden" });
    nt.push({ ikon: "sjekk", tall: pst(tot.mnd.dg), tekst: "DG denne måneden", farge: GRONN });
  }
  const { side: f } = tegnForside(s, {
    type: "Månedsrapport", tittel: mnd.charAt(0).toUpperCase() + mnd.slice(1), undertittel: i.navn,
    firma: { navn: o.firma, linje: o.firmaLinje }, nokkeltall: nt.slice(0, 4),
    fakta: [["Ansatt", i.navn], ["Periode", mnd]],
  });

  const fl = new Flyt(s);
  fl.sider.push(f);
  fl.nySide();

  if (o.kommentar?.trim()) { fl.overskrift("Fra leder", "person", 50); fl.boks(o.kommentar.trim()); }

  if (t) {
    fl.overskrift("Timer på kunde og interntid", "klokke", 140);
    if (!t.sum) fl.avsnitt("Ingen timer ført denne måneden.", 10, R, DEMPET);
    else {
      fl.plass(110);
      smultring(s, fl.side, M + 48, fl.y - 48, 44, [
        { navn: "På kunde", verdi: t.kunde, farge: GRONN },
        ...(t.ikkeFakturerbart ? [{ navn: "Ikke fakturerbart", verdi: t.ikkeFakturerbart, farge: ORANSJE }] : []),
        { navn: "Interntid", verdi: t.intern, farge: s.hoved },
      ], { tall: t1(t.sum), tekst: "timer" });
      fl.y -= 112;
      const rader: [string, number | null][] = [["Denne måneden", t.andelIntern], ["Forrige måned", t.forrige?.andelIntern ?? null], ["Hittil i år", t.hittil.andelIntern], ["Snitt for snekkerne", t.snittAndelIntern]];
      fl.side.drawText("Andel interntid (lavere er bedre)", { x: M, y: fl.y - 10, size: 10, font: B, color: TEKST });
      fl.y -= 22;
      const maks = Math.max(...rader.map(([, v]) => v ?? 0), 10);
      for (const [k, v] of rader) if (v != null) fl.y = fremdrift(s, fl.side, M, fl.y, BREDDE, v / maks, k, pst(v), k === "Denne måneden" ? (t.snittAndelIntern != null && v <= t.snittAndelIntern ? GRONN : ORANSJE) : GRA) + 2;
      if (t.snittAndelIntern != null) {
        fl.y -= 8;
        fl.boks(t.andelIntern <= t.snittAndelIntern ? "Du ligger bedre enn snittet – bra jobba!" : "Lavere interntid betyr flere timer som kan faktureres.", { farge: t.andelIntern <= t.snittAndelIntern ? GRONN : ORANSJE, str: 10.5 });
      }
    }
  }

  const dgDel = (k: DgDel, tittel: string) => {
    fl.overskrift(tittel, "graf", 200);
    if (!k.mnd.omsetning && !k.hittil.omsetning) { fl.avsnitt("Ikke noe salg registrert.", 10, R, DEMPET); return; }
    fl.plass(70);
    fl.y = nokkeltallRad(s, fl.side, fl.y, [
      { ikon: "sjekk", tall: pst(k.mnd.dg), tekst: "DG denne måneden", farge: k.forrige.dg != null && k.mnd.dg != null && k.mnd.dg < k.forrige.dg ? ORANSJE : GRONN },
      { ikon: "graf", tall: kr(k.mnd.omsetning), tekst: "salg (eks. mva)" },
      { ikon: "pluss", tall: kr(k.mnd.db), tekst: "dekningsbidrag" },
    ]) - 16;
    const s1 = [
      { navn: "Forrige mnd", verdi: k.forrige.dg ?? 0 }, { navn: "Denne mnd", verdi: k.mnd.dg ?? 0 },
      { navn: "Hittil i år", verdi: k.hittil.dg ?? 0 }, ...(k.ifjor.omsetning > 0 ? [{ navn: "Samme mnd i fjor", verdi: k.ifjor.dg ?? 0 }] : []),
    ];
    const s2 = [
      { navn: "Forrige mnd", verdi: k.forrige.omsetning / 1000 }, { navn: "Denne mnd", verdi: k.mnd.omsetning / 1000 },
      ...(k.ifjor.omsetning > 0 ? [{ navn: "Samme mnd i fjor", verdi: k.ifjor.omsetning / 1000 }] : []),
    ];
    fl.plass(150);
    const w = (BREDDE - 24) / 2;
    stolper(s, fl.side, M, fl.y, w, 140, s1, { tittel: "DG i prosent", enhet: " %", farge: GRONN });
    stolper(s, fl.side, M + w + 24, fl.y, w, 140, s2, { tittel: "Salg i tusen kroner", farge: s.hoved });
    fl.y -= 150;
    fl.avsnitt(`Hittil i år: ${pst(k.hittil.dg)} DG på ${kr(k.hittil.omsetning)}.`, 10, R, TEKST);
  };
  for (const k of i.dg ?? []) dgDel(k, `DG ${k.navn.toLowerCase()}`);
  if (tot) dgDel(tot, "Totalt – alt salg denne måneden");
  if (i.dg) { fl.y -= 6; fl.avsnitt("Ditt salg som selger på ordrene i Visma. Totalt er alt du har solgt i måneden. DG = dekningsbidrag delt på fakturert salg (eks. mva).", 9, R, DEMPET); }
  if (i.ikkeSelger) fl.boks("Fant deg ikke som selger i Visma (samme navn som Selger på ordrene), så salget er tomt.", { farge: ROD, str: 10 });

  rammer(s, fl.sider, { tittel: `${i.navn} – ${mnd}`, type: "Månedsrapport", bunn: o.bunn });
  return doc.save();
}
