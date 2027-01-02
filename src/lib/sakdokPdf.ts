// ByggLogg Kontrakt: saksdokumentasjonen som PDF i rapportdrakten. Interne mangler tas aldri med i PDF-en.
import type { Drakt } from "./drakt";
import { DEMPET, Flyt, rammer, startRapport, tegnForside, type Fonter, type Logo } from "./pdfStil";
import { SAKTYPER, SAK_STATUS, VARSELTYPER, mot, punkt, type NsSak, type Standard } from "./ns";
import type { Sakdok } from "./sakdok";

export interface SakdokData {
  firma: string; firmaLinje?: string; bunn: string; logo?: Logo | null; drakt?: Drakt | null;
  prosjekt: string; adresse?: string; motpart: string; motpartNavn: string; standard: Standard; standardNavn: string;
  s: NsSak; dok: Sakdok; dato: string; utarbeidetAv: string;
  navn: (ansattId: string) => string; dag: (iso: string) => string;
  bilder: { data: Uint8Array; tekst?: string }[];
}
const kr = (n: number) => `kr ${Math.round(n).toLocaleString("nb-NO").replace(/\u00a0/g, " ")}`;
const t2 = (n: number) => (Math.round(n * 100) / 100).toLocaleString("nb-NO");

export async function lagSakdok(d: SakdokData, fonter?: Partial<Fonter>): Promise<Uint8Array> {
  const st = await startRapport({ drakt: d.drakt, logo: d.logo, fonter });
  const { B } = st, { s, dok } = d, under = d.motpart === "hovedentreprenøren";
  const pkt = punkt(d.standard, s.type);
  st.doc.setTitle(`Sak ${s.nr} – ${s.tittel}`);
  st.doc.setAuthor(d.firma);
  const { side } = tegnForside(st, {
    type: `Dokumentasjon · sak ${s.nr}`, tittel: s.tittel, undertittel: d.prosjekt, firma: { navn: d.firma, linje: d.firmaLinje },
    nokkeltall: [
      { ikon: "dokument", tall: s.belop != null ? kr(s.belop) : "–", tekst: "krav eks. mva." },
      { ikon: "kalender", tall: s.dager != null ? String(s.dager) : "–", tekst: "dager fristforlengelse" },
      { ikon: "klokke", tall: t2(dok.sumTimer), tekst: "timer ført på saken" },
    ],
    fakta: ([[under ? "Hovedentreprenør" : "Byggherre", d.motpartNavn], ["Kontrakt", d.standardNavn], ["Gjelder", `${mot(SAKTYPER[s.type].navn, d.standard)}${pkt ? `, NS ${d.standard} ${pkt}` : ""}`],
      ["Oppdaget", d.dag(s.oppdaget.slice(0, 10))], ["Status", SAK_STATUS[s.status]], ["Adresse", d.adresse ?? ""], ["Utarbeidet av", d.utarbeidetAv], ["Dato", d.dato]] as [string, string][]).filter(([, v]) => v),
  });
  const fl = new Flyt(st);
  fl.sider.push(side);
  fl.nySide();

  fl.overskrift("Hva saken gjelder", "liste");
  fl.avsnitt([s.tittel, s.beskrivelse].filter(Boolean).join("\n"));
  if (dok.avvik) { fl.y -= 6; fl.avsnitt(`Avvik meldt ${d.dag(dok.avvik.opprettet.slice(0, 10))}`, 10.5, B); fl.avsnitt([dok.avvik.tittel, dok.avvik.beskrivelse].filter(Boolean).join("\n")); }

  if (dok.varsler.length) {
    fl.overskrift("Varsler og svar", "varsel");
    for (const v of dok.varsler) {
      fl.plass(50);
      fl.avsnitt(`${d.dag(v.sendt!.slice(0, 10))}  ${VARSELTYPER[v.type]} ${v.retning === "ut" ? "sendt" : "mottatt"}${v.retning === "ut" && v.sendt_til ? ` til ${v.sendt_til}` : ""}`, 10.5, B);
      if (v.tekst) fl.avsnitt(v.tekst, 10, undefined, undefined, 10);
      if (v.svar_tid) fl.avsnitt(`${v.retning === "ut" ? "Svar" : "Vårt svar"} ${d.dag(v.svar_tid.slice(0, 10))}: ${v.svar}`, 10, undefined, DEMPET, 10);
      fl.y -= 8;
    }
  }
  if (dok.timer.length) {
    fl.overskrift("Timer ført på saken", "klokke");
    for (const t of dok.timer) fl.avsnitt(`${d.dag(t.dato)}  ${t2(t.timer)} t  ${d.navn(t.ansatt_id)}${t.beskrivelse ? ` – ${t.beskrivelse}` : ""}`, 10);
    fl.y -= 4;
    fl.avsnitt(`Sum ${t2(dok.sumTimer)} timer`, 10.5, B);
  }
  if (dok.tillegg.length) {
    fl.overskrift("Tilleggsarbeid på saken", "dokument");
    for (const t of dok.tillegg) fl.avsnitt(`${t.tittel}${t.pris != null ? ` – ${kr(t.pris)} eks. mva.` : ""}${t.bh_ref ? ` (${t.bh_ref})` : ""}`, 10);
  }
  if (dok.dagbok.length) {
    fl.overskrift("Dagbok for dagene saken gjelder", "dokument");
    for (const b of dok.dagbok) {
      fl.plass(40);
      fl.avsnitt(`${d.dag(b.dato)}  ${d.navn(b.ansatt_id)}${b.vaer ? `, ${b.vaer.toLowerCase()}` : ""}`, 10.5, B);
      fl.avsnitt([b.tekst, b.hindringer && `Hindringer: ${b.hindringer}`].filter(Boolean).join("\n"), 10, undefined, undefined, 10);
      fl.y -= 6;
    }
  }
  if (d.bilder.length) { fl.overskrift("Bilder", "kamera", 210); await fl.bilder(d.bilder); }
  rammer(st, fl.sider, { tittel: `Sak ${s.nr}: ${s.tittel}`, type: "Saksdokumentasjon", bunn: d.bunn });
  return st.doc.save();
}
