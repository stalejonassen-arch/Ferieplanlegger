// ByggLogg Kontrakt: timene som er ført på saken, og dokumentasjonen på saken samlet i én PDF.
import { useState } from "react";
import { useApp } from "../App";
import { api } from "../lib/api";
import { timepris } from "../lib/faktura";
import { kortDato, langDato } from "../lib/ferie";
import { STANDARDER, motpart, type NsKontrakt, type NsSak } from "../lib/ns";
import { PROFIL } from "../lib/profil";
import { sakdok } from "../lib/sakdok";
import { t2 } from "../lib/timer";
import { usePlanlegger } from "./Plan";

const kr = (n: number) => `kr ${Math.round(n).toLocaleString("nb-NO")}`;

export function SakTimer({ k, s }: { k: NsKontrakt; s: NsSak }) {
  const { d, idag, meg, kjor } = useApp();
  const planlegger = usePlanlegger();
  const [lager, setLager] = useState(false);
  const bilder = d.bilder.filter((b) => b.sak_id === s.id);
  const dok = sakdok(s, { varsler: d.nsVarsler ?? [], timer: d.timer, dagbok: d.dagbok, avvik: d.avvik, tillegg: d.tillegg, antallBilder: bilder.length });
  const navn = (id: string) => d.ansatte.find((a) => a.id === id)?.navn ?? "";
  const pris = timepris(d, Number(idag.slice(0, 4)));
  const p = d.prosjekter.find((x) => x.id === k.prosjekt_id);

  const lastNed = async () => {
    setLager(true);
    await kjor(async () => {
      const [{ lagSakdok }, { firmaLogo }] = await Promise.all([import("../lib/sakdokPdf"), import("../lib/pdfStil")]);
      const urler = bilder.length ? await api.bildeUrler(bilder.map((b) => b.sti)) : {};
      const medData = [];
      for (const b of bilder) if (urler[b.sti]) {
        const r = await fetch(urler[b.sti]!);
        // Mangler et bilde i dokumentasjonen, skal det sies fra – ikke hoppes stille over
        if (!r.ok) throw new Error("Et av bildene på saken kunne ikke hentes. Prøv igjen.");
        medData.push({ data: new Uint8Array(await r.arrayBuffer()), tekst: [b.tekst, langDato(b.opprettet.slice(0, 10))].filter(Boolean).join(" · ") });
      }
      const pdf = await lagSakdok({
        firma: PROFIL.firma, firmaLinje: PROFIL.bedrift.linje, logo: await firmaLogo(d), drakt: d.drakt ?? null,
        bunn: [PROFIL.firma, PROFIL.bedrift.orgnr && `Org.nr. ${PROFIL.bedrift.orgnr}`, PROFIL.bedrift.tlf && `Tlf. ${PROFIL.bedrift.tlf}`].filter(Boolean).join("  ·  "),
        prosjekt: p?.navn ?? "", adresse: p?.adresse, motpart: motpart(k.standard), motpartNavn: [d.kunder.find((x) => x.id === p?.kunde_id)?.navn, k.bh_navn].filter(Boolean).join(", "), standard: k.standard, standardNavn: STANDARDER[k.standard].navn,
        s, dok, dato: langDato(idag), utarbeidetAv: meg.navn, navn, dag: langDato, bilder: medData,
      });
      const u = URL.createObjectURL(new Blob([pdf as BlobPart], { type: "application/pdf" }));
      const a = document.createElement("a"); a.href = u; a.download = `Sak ${s.nr} - ${s.tittel}.pdf`.replace(/[\\/:*?"<>|]/g, "-"); a.click();
      setTimeout(() => URL.revokeObjectURL(u), 60000);
    });
    setLager(false);
  };

  return (
    <section className="panel">
      <div className="cal-head">
        <h2 style={{ margin: 0 }}>Dokumentasjon på saken</h2>
        {planlegger && <button type="button" className="btn sm" disabled={lager} onClick={() => void lastNed()}>{lager ? "Lager PDF …" : "Last ned dokumentasjonen"}</button>}
      </div>
      {planlegger && dok.mangler.length > 0 && (
        <div className="small">
          <b>Dette svekker saken:</b>
          <ul style={{ margin: "4px 0 0", paddingLeft: 18 }}>{dok.mangler.map((m) => <li key={m}>{m}</li>)}</ul>
        </div>
      )}
      {dok.timer.length > 0 ? <>
        <p className="small" style={{ margin: 0 }}><b>{`${t2(dok.sumTimer)} t ført på saken`}</b>{planlegger && pris > 0 && <span className="muted">{` · ${kr(dok.sumTimer * pris)} med egen timepris`}</span>}</p>
        <div className="list">
          {dok.timer.map((t, i) => (
            <div key={i} className="item"><div style={{ minWidth: 0 }}>
              <div className="t">{`${t2(t.timer)} t · ${navn(t.ansatt_id)}`}</div>
              <div className="s">{kortDato(t.dato)}{t.beskrivelse ? ` · ${t.beskrivelse}` : ""}</div>
            </div></div>
          ))}
        </div>
      </> : <p className="small muted" style={{ margin: 0 }}>Når snekkerne fører timer på prosjektet, kan de velge denne saken. Da blir timene dokumentasjon på kravet.</p>}
    </section>
  );
}
