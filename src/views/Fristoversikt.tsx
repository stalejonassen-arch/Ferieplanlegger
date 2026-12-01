// ByggLogg Kontrakt: fristoversikt for daglig leder (og prosjektledere) på tvers av NS-prosjektene.
// Viser frister som er passert, i dag eller snart, og eventuelt de neste 14 dagene. «Åpne» går rett til
// Kontrakt-fanen på prosjektet. Samme fristmotor som på prosjektet og i fristvarslene.
import { useState } from "react";
import { useApp } from "../App";
import { langDato } from "../lib/ferie";
import { apneProsjektDel } from "../lib/navigasjon";
import { NIVA_CHIP, NIVA_TEKST, fristoversikt } from "../lib/ns";

/** Antall frister som er passert på tvers av prosjektene (tallet på fanen) */
export function passerteFrister(d: ReturnType<typeof useApp>["d"], idag: string): number {
  if (!(d.kontrakter ?? []).length) return 0;
  return fristoversikt({ kontrakter: d.kontrakter ?? [], saker: d.nsSaker ?? [], varsler: d.nsVarsler ?? [], kfrister: d.kontraktFrister ?? [], prosjekter: d.prosjekter }, idag)
    .filter((f) => f.niva === "over").length;
}

export function Fristoversikt() {
  const { d, idag } = useApp();
  const [alle, setAlle] = useState(false);
  if (!(d.kontrakter ?? []).length) return null;
  const liste = fristoversikt({ kontrakter: d.kontrakter ?? [], saker: d.nsSaker ?? [], varsler: d.nsVarsler ?? [], kfrister: d.kontraktFrister ?? [], prosjekter: d.prosjekter }, idag, alle ? 14 : 0);
  const over = liste.filter((f) => f.niva === "over").length;
  const prosjekter = new Set(liste.map((f) => f.prosjekt_id)).size;
  return (
    <section className="panel">
      <div className="cal-head">
        <h2 style={{ margin: 0 }}>Frister på NS-prosjektene</h2>
        <label className="row small" style={{ gap: 6, alignItems: "center" }}>
          <input type="checkbox" checked={alle} onChange={(e) => setAlle(e.target.checked)} />
          <span>Vis også de neste 14 dagene</span></label>
      </div>
      {liste.length > 0 && (
        <p className="small muted" style={{ margin: 0 }}>
          {over > 0 ? `${over} passert` : "Ingen passerte frister"} · {`${liste.length} ${liste.length === 1 ? "frist" : "frister"} på ${prosjekter} ${prosjekter === 1 ? "prosjekt" : "prosjekter"}`}
        </p>
      )}
      {liste.length ? (
        <div className="list">
          {liste.map((f, i) => (
            <div key={`${f.kontrakt_id}${f.sak_id ?? ""}${f.hva}${i}`} className={`item ${f.niva === "over" || f.niva === "idag" ? "avslatt" : f.niva === "snart" ? "venter" : "godkjent"}`}>
              <div style={{ minWidth: 0 }}>
                <div className="t">{f.prosjekt}</div>
                <div className="s">{f.hva}</div>
                <div className="s">{langDato(f.dato)}{f.preklusiv ? " · kravet kan gå tapt hvis fristen ikke holdes" : ""}</div>
              </div>
              <div className="acts">
                {NIVA_TEKST[f.niva] && <span className={`chip ${NIVA_CHIP[f.niva]}`}>{NIVA_TEKST[f.niva]}</span>}
                <button className="btn sm" onClick={() => apneProsjektDel(f.prosjekt_id, "kontrakt")}>Åpne</button>
              </div>
            </div>
          ))}
        </div>
      ) : <div className="empty">{alle ? "Ingen frister de neste 14 dagene." : "Ingen frister som haster."}</div>}
    </section>
  );
}
