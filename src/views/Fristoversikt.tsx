// ByggLogg Kontrakt: fristoversikt for daglig leder (og prosjektledere) på tvers av NS-prosjektene.
// Viser frister som er passert, i dag eller snart, og eventuelt de neste 14 dagene. «Åpne» går rett til
// Kontrakt-fanen på prosjektet. Samme fristmotor som på prosjektet og i fristvarslene.
import { useState } from "react";
import { useApp } from "../App";
import { langDato } from "../lib/ferie";
import { apneProsjektDel } from "../lib/navigasjon";
import { NIVA_CHIP, NIVA_TEKST, fristoversikt } from "../lib/ns";
import { firma } from "../lib/profil";
import { timepris } from "../lib/faktura";
import { regningFrister } from "../lib/regning";
import { ukenr, ukeOppsummering, ukestatus, ukestatusEpost } from "../lib/ukestatus";

const egne = (d: ReturnType<typeof useApp>["d"], idag: string) => regningFrister({ saker: d.nsSaker ?? [], timer: d.timer, oppgaver: d.regningsoppgaver ?? [] }, idag);

/** Antall frister som er passert på tvers av prosjektene (tallet på fanen) */
export function passerteFrister(d: ReturnType<typeof useApp>["d"], idag: string): number {
  if (!(d.kontrakter ?? []).length) return 0;
  return fristoversikt({ kontrakter: d.kontrakter ?? [], saker: d.nsSaker ?? [], varsler: d.nsVarsler ?? [], kfrister: d.kontraktFrister ?? [], prosjekter: d.prosjekter, moter: d.byggemoter ?? [], egne: egne(d, idag) }, idag)
    .filter((f) => f.niva === "over").length;
}

export function Fristoversikt() {
  const { d, idag } = useApp();
  const [alle, setAlle] = useState(false);
  if (!(d.kontrakter ?? []).length) return null;
  const liste = fristoversikt({ kontrakter: d.kontrakter ?? [], saker: d.nsSaker ?? [], varsler: d.nsVarsler ?? [], kfrister: d.kontraktFrister ?? [], prosjekter: d.prosjekter, moter: d.byggemoter ?? [], egne: egne(d, idag) }, idag, alle ? 14 : 0);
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

/** Ukestatus: det daglig leder får på e-post og push hver mandag kl. 07, vist her for samme uke */
export function Ukestatus() {
  const { d, idag } = useApp();
  if (!(d.kontrakter ?? []).length) return null;
  const liste = ukestatus({
    kontrakter: d.kontrakter ?? [], saker: d.nsSaker ?? [], varsler: d.nsVarsler ?? [], kfrister: d.kontraktFrister ?? [],
    prosjekter: d.prosjekter, tillegg: d.tillegg, timer: d.timer, ordrer: d.ordrer, egetKundenr: d.egetKundenr,
    dagbok: d.dagbok, avvik: d.avvik, avvist: d.nsForslagAvvist ?? [],
    moter: d.byggemoter ?? [], egne: egne(d, idag),
    fremdrift: d.kontraktFremdrift, timepris: timepris(d, Number(idag.slice(0, 4))),
  }, idag);
  if (!liste.length) return null;
  const kr = (n: number) => `kr ${Math.round(n).toLocaleString("nb-NO")}`;
  const forhandsvis = () => {
    const { html } = ukestatusEpost(liste, { firma: firma(d.bedrift).navn, uke: ukenr(idag), lenke: location.href, hoved: d.drakt?.hoved });
    const w = window.open(URL.createObjectURL(new Blob([`<!doctype html><meta charset="utf-8"><title>Ukestatus</title><body style="margin:0">${html}`], { type: "text/html" })), "_blank");
    if (!w) alert("Nettleseren blokkerte vinduet. Tillat popup-vinduer for ByggLogg.");
  };
  return (
    <section className="panel">
      <div className="cal-head">
        <h2 style={{ margin: 0 }}>{`Ukestatus uke ${ukenr(idag)}`}</h2>
        <button type="button" className="btn sm" onClick={forhandsvis}>Se e-posten</button>
      </div>
      <p className="small muted" style={{ margin: 0 }}>{`${ukeOppsummering(liste)}. Sendes til daglig leder på e-post og push hver mandag kl. 07.`}</p>
      <div className="list">
        {liste.map((p) => (
          <div key={p.prosjekt_id} className="item">
            <div style={{ minWidth: 0 }}>
              <div className="t">{p.prosjekt}</div>
              <div className="s">{[p.apneSaker === 1 ? "1 åpen sak" : `${p.apneSaker} åpne saker`, p.iSpill ? `${kr(p.iSpill)} i spill` : "", p.forslag ? `${p.forslag} ${p.forslag === 1 ? "mulig" : "mulige"} krav å vurdere` : ""].filter(Boolean).join(" · ")}</div>
              {p.signaler.map((s, i) => <div key={i} className="s" style={s.niva === "hoy" ? { color: "var(--danger, #B42318)", fontWeight: 700 } : undefined}>{s.hva}</div>)}
            </div>
            <div className="acts"><button className="btn sm" onClick={() => apneProsjektDel(p.prosjekt_id, "kontrakt")}>Åpne</button></div>
          </div>
        ))}
      </div>
    </section>
  );
}
