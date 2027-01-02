// ByggLogg Kontrakt: ukeoppgaven for regningsarbeid som PDF, én til to sider: timene dag for dag, materiell, sum og plass til
// byggherrens kvittering. Interne merknader om hva som mangler, tas aldri med.
import type { Drakt } from "./drakt";
import { A4, BREDDE, DEMPET, Flyt, HVIT, LINJE, M, TEKST, brytLinjer, lysere, rammer, rundRekt, startRapport, type Fonter, type Logo } from "./pdfStil";
import { regningSum, type Regningsoppgave } from "./regning";

export interface RegningPdfData {
  firma: string; bunn: string; logo?: Logo | null; drakt?: Drakt | null;
  prosjekt: string; adresse?: string; motpart: "byggherren" | "hovedentreprenøren"; motpartNavn: string; kontrakt: string;
  sak: { nr: number; tittel: string };
  ukenr: number; periode: string; dato: string; utarbeidetAv: string;
  o: Pick<Regningsoppgave, "linjer" | "materiell" | "timepris" | "paaslag" | "merknad">;
  dag: (iso: string) => string;
}
const tall = (n: number, des = 2) => n.toLocaleString("nb-NO", { minimumFractionDigits: des, maximumFractionDigits: des }).replace(/[\u00a0\u202f]/g, " ");
const t2 = (n: number) => (Math.round(n * 100) / 100).toLocaleString("nb-NO");

export async function lagRegningPdf(d: RegningPdfData, fonter?: Partial<Fonter>): Promise<Uint8Array> {
  const st = await startRapport({ drakt: d.drakt, logo: d.logo, fonter });
  const { R, B } = st, { o } = d, s = regningSum(o);
  st.doc.setTitle(`Regningsarbeid uke ${d.ukenr} – sak ${d.sak.nr}`);
  st.doc.setAuthor(d.firma);
  const fl = new Flyt(st, false);
  fl.nySide();
  fl.avsnitt(`Regningsarbeid uke ${d.ukenr}`, 22, B, st.hoved);
  fl.avsnitt(d.periode, 11, R, DEMPET);
  fl.y -= 10;
  const fakta: [string, string][] = [["Fra", d.firma], [d.motpart === "byggherren" ? "Byggherre" : "Hovedentreprenør", d.motpartNavn], ["Prosjekt", [d.prosjekt, d.adresse].filter(Boolean).join(", ")], ["Kontrakt", d.kontrakt],
    ["Gjelder", `Sak ${d.sak.nr}: ${d.sak.tittel}`], ["Utarbeidet av", `${d.utarbeidetAv}, ${d.dato}`]];
  for (const [n, v] of fakta) if (v) {
    const l = brytLinjer(v, R, 10.5, BREDDE - 110);
    fl.plass(l.length * 15);
    fl.side.drawText(n, { x: M, y: fl.y, size: 10.5, font: B, color: TEKST });
    for (const x of l) { fl.side.drawText(x, { x: M + 110, y: fl.y, size: 10.5, font: R, color: TEKST }); fl.y -= 15; }
  }

  const hoyre = (t: string, y: number, f = R, str = 10) => fl.side.drawText(t, { x: A4.w - M - 8 - f.widthOfTextAtSize(t, str), y, size: str, font: f, color: TEKST });
  const kol = [M + 8, M + 100, M + 225];
  const hode = (k: string[], siste: string) => {
    rundRekt(fl.side, M, fl.y - 7, BREDDE, 22, 5, { farge: st.hoved });
    k.forEach((t, i) => fl.side.drawText(t, { x: kol[i]!, y: fl.y, size: 9.5, font: B, color: HVIT }));
    fl.side.drawText(siste, { x: A4.w - M - 8 - B.widthOfTextAtSize(siste, 9.5), y: fl.y, size: 9.5, font: B, color: HVIT });
    fl.y -= 24;
  };
  const strek = () => { fl.side.drawLine({ start: { x: M, y: fl.y + 9 }, end: { x: A4.w - M, y: fl.y + 9 }, thickness: 0.5, color: LINJE }); fl.y -= 5; };

  if (o.linjer.length) {
    fl.overskrift("Timer", "klokke", 70);
    const th = () => hode(["Dato", "Navn", "Utført arbeid"], "Timer");
    th();
    for (const l of o.linjer) {
      const tekst = brytLinjer(l.beskrivelse || "–", R, 10, BREDDE - 225 - 60), navn = brytLinjer(l.navn, R, 10, 115);
      const n = Math.max(tekst.length, navn.length), foer = fl.side;
      fl.plass(n * 14 + 8);
      if (fl.side !== foer) th();
      fl.side.drawText(d.dag(l.dato), { x: kol[0]!, y: fl.y, size: 10, font: R, color: TEKST });
      navn.forEach((x, i) => fl.side.drawText(x, { x: kol[1]!, y: fl.y - i * 14, size: 10, font: R, color: TEKST }));
      tekst.forEach((x, i) => fl.side.drawText(x, { x: kol[2]!, y: fl.y - i * 14, size: 10, font: R, color: TEKST }));
      hoyre(t2(l.timer), fl.y);
      fl.y -= n * 14;
      strek();
    }
    fl.plass(20);
    fl.side.drawText("Sum timer", { x: kol[0]!, y: fl.y, size: 10.5, font: B, color: TEKST });
    hoyre(t2(s.timer), fl.y, B, 10.5);
    fl.y -= 18;
  }
  if (o.materiell.length) {
    fl.overskrift("Materiell og andre kostnader", "liste", 70);
    hode(["Hva"], "Kr eks. mva.");
    for (const m of o.materiell) {
      const l = brytLinjer(m.tekst, R, 10, BREDDE - 110);
      fl.plass(l.length * 14 + 8);
      l.forEach((x, i) => fl.side.drawText(x, { x: kol[0]!, y: fl.y - i * 14, size: 10, font: R, color: TEKST }));
      hoyre(tall(m.belop), fl.y);
      fl.y -= l.length * 14;
      strek();
    }
  }
  if (s.sum != null || o.materiell.length) {
    const rader: [string, string][] = [
      ...(s.arbeid != null ? [[`Arbeid: ${t2(s.timer)} timer à kr ${tall(o.timepris!)}`, tall(s.arbeid)] as [string, string]] : []),
      ...(s.materiell ? [["Materiell og andre kostnader", tall(s.materiell)] as [string, string]] : []),
      ...(s.paaslag ? [[`Påslag ${t2(o.paaslag)} %`, tall(s.paaslag)] as [string, string]] : []),
    ];
    const sum = s.sum ?? s.materiell + s.paaslag;
    fl.y -= 12;
    fl.plass(rader.length * 17 + 44); // summene står samlet
    for (const [n, v] of rader) { fl.side.drawText(n, { x: kol[0]!, y: fl.y, size: 10.5, font: R, color: TEKST }); hoyre(v, fl.y, R, 10.5); fl.y -= 17; }
    fl.y -= 6;
    rundRekt(fl.side, M, fl.y - 8, BREDDE, 24, 5, { farge: lysere(st.hoved, 0.9) });
    fl.side.drawText(s.arbeid == null ? "Sum materiell eks. mva. (timene er ikke priset)" : "Sum eks. mva.", { x: kol[0]!, y: fl.y, size: 11, font: B, color: TEKST });
    hoyre(`kr ${tall(sum)}`, fl.y, B, 11);
    fl.y -= 26;
  }
  if (o.merknad.trim()) { fl.overskrift("Merknad", "dokument"); fl.avsnitt(o.merknad.trim(), 10.5); }

  // Kvittering: stiller samlet, aldri delt over to sider
  fl.overskrift("Kvittering", "sjekk", 100);
  fl.avsnitt(`Har ${d.motpart} innvendinger mot timene eller kostnadene, ber vi om skriftlig tilbakemelding innen fristen i kontrakten.`, 10, R, DEMPET);
  fl.y -= 34;
  const b = (BREDDE - 24) / 2;
  [["Dato og underskrift for " + d.motpart, M], ["Navn med blokkbokstaver", M + b + 24]].forEach(([t, x]) => {
    fl.side.drawLine({ start: { x: x as number, y: fl.y }, end: { x: (x as number) + b, y: fl.y }, thickness: 0.8, color: TEKST });
    fl.side.drawText(t as string, { x: x as number, y: fl.y - 13, size: 9, font: R, color: DEMPET });
  });
  rammer(st, fl.sider, { tittel: `${d.prosjekt} – sak ${d.sak.nr}`, type: "Regningsarbeid", bunn: d.bunn, forside: false });
  return st.doc.save();
}
