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
import { ueFrister } from "../lib/uekrav";
import { ukenr, ukeOppsummering, ukestatus, ukestatusEpost } from "../lib/ukestatus";
import { portefolje, portefoljeCsv } from "../lib/portefolje";
import { lastNedCsv } from "../lib/lonn";
import { useSmal } from "../lib/useSmal";

const egne = (d: ReturnType<typeof useApp>["d"], idag: string) =>
  [...regningFrister({ saker: d.nsSaker ?? [], timer: d.timer, oppgaver: d.regningsoppgaver ?? [] }, idag), ...ueFrister(d.kontrakter ?? [], d.ueKrav ?? [])];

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

/** Porteføljen i kroner: alle NS-kontraktene i bedriften med kontraktsverdi, fakturert, gjenstår, i spill og mulig dagmulkt */
export function Portefolje() {
  const { d, idag } = useApp();
  const smal = useSmal();
  const [alle, setAlle] = useState(false);
  if (!(d.kontrakter ?? []).length) return null;
  const pf = portefolje({
    kontrakter: d.kontrakter ?? [], saker: d.nsSaker ?? [], prosjekter: d.prosjekter, tillegg: d.tillegg, timer: d.timer,
    ordrer: d.ordrer, egetKundenr: d.egetKundenr, fremdrift: d.kontraktFremdrift, timepris: timepris(d, Number(idag.slice(0, 4))), alle,
  }, idag);
  const kr = (n: number | null) => (n == null ? "–" : `kr ${Math.round(n).toLocaleString("nb-NO")}`);
  const lastNed = () => lastNedCsv(portefoljeCsv(pf, firma(d.bedrift).navn, idag), `portefolje-ns-${idag}.csv`);
  const dm = (r: (typeof pf.rader)[number]) => r.dagmulkt == null ? "–" : `${kr(r.dagmulkt)}${r.dagmulktKilde === "prognose" ? " *" : ""}`;
  return (
    <section className="panel">
      <div className="cal-head">
        <h2 style={{ margin: 0 }}>Porteføljen i kroner</h2>
        <div className="row" style={{ gap: 10, alignItems: "center" }}>
          <label className="row small" style={{ gap: 6, alignItems: "center" }}>
            <input type="checkbox" checked={alle} onChange={(e) => setAlle(e.target.checked)} />
            <span>Ta med avsluttede</span></label>
          {pf.rader.length > 0 && <button type="button" className="btn sm" onClick={lastNed}>Last ned (Excel)</button>}
        </div>
      </div>
      {pf.rader.length ? <>
        <p className="small muted" style={{ margin: 0 }}>
          {`${kr(pf.sum.gjenstar)} gjenstår å fakturere av ${kr(pf.sum.kontraktsverdi)} · ${kr(pf.sum.iSpill)} i spill`}
          {pf.sum.dagmulkt > 0 ? ` · ${kr(pf.sum.dagmulkt)} i mulig dagmulkt` : ""}
        </p>
        {smal ? (
          <div className="list">
            {pf.rader.map((r) => (
              <div key={r.kontrakt_id} className={`item ${r.viktige ? "avslatt" : r.iSpill ? "venter" : ""}`}>
                <div style={{ minWidth: 0 }}>
                  <div className="t">{r.prosjekt}</div>
                  <div className="s">{`Gjenstår ${kr(r.gjenstar)} av ${kr(r.kontraktsverdi)}`}</div>
                  <div className="s">{(() => {
                    // Hver del i egen tekstnode, så den blir oversatt
                    const deler = [r.iSpill ? `${kr(r.iSpill)} i spill` : "", r.ikkeFakturert ? `${kr(r.ikkeFakturert)} godkjent, ikke fakturert` : "", r.dagmulkt != null ? `Mulig dagmulkt ${dm(r)}` : ""].filter(Boolean);
                    return deler.length ? deler.map((t, i) => <span key={i}>{i > 0 && " · "}<span>{t}</span></span>) : "Ingenting i spill";
                  })()}</div>
                </div>
                <div className="acts"><button className="btn sm" onClick={() => apneProsjektDel(r.prosjekt_id, "kontrakt")}>Åpne</button></div>
              </div>
            ))}
          </div>
        ) : (
          <div className="scroll" style={{ border: 0 }}>
            <table className="tbl" style={{ whiteSpace: "nowrap" }}>
              <thead><tr><th>Prosjekt</th><th style={{ textAlign: "right" }}>Kontraktsverdi</th><th style={{ textAlign: "right" }}>Fakturert</th><th style={{ textAlign: "right" }}>Gjenstår</th><th style={{ textAlign: "right" }}>I spill</th><th style={{ textAlign: "right" }} title="Godkjent, ikke fakturert">Ikke fakturert</th><th style={{ textAlign: "right" }} title="Mulig dagmulkt">Dagmulkt</th><th /></tr></thead>
              <tbody>
                {pf.rader.map((r) => (
                  <tr key={r.kontrakt_id}>
                    <td style={{ whiteSpace: "normal", minWidth: 180 }}><b>{r.prosjekt}</b><div className="small muted">{`NS ${r.standard}`}{r.aktiv ? "" : " · avsluttet"}{r.viktige ? ` · ${r.viktige} ${r.viktige === 1 ? "viktig signal" : "viktige signaler"}` : ""}</div></td>
                    <td style={{ textAlign: "right" }}>{kr(r.kontraktsverdi)}</td>
                    <td style={{ textAlign: "right" }}>{kr(r.fakturert)}{r.andelFakturert != null && <div className="small muted">{`${Math.round(r.andelFakturert)} %`}</div>}</td>
                    <td style={{ textAlign: "right" }}>{kr(r.gjenstar)}</td>
                    <td style={{ textAlign: "right" }}>{r.iSpill ? kr(r.iSpill) : "–"}</td>
                    <td style={{ textAlign: "right" }}>{r.ikkeFakturert ? kr(r.ikkeFakturert) : "–"}</td>
                    <td style={{ textAlign: "right", ...(r.dagmulkt ? { color: "var(--danger, #B42318)", fontWeight: 700 } : {}) }}>{dm(r)}</td>
                    <td><button className="btn sm" onClick={() => apneProsjektDel(r.prosjekt_id, "kontrakt")}>Åpne</button></td>
                  </tr>
                ))}
                <tr>
                  <td><b>Sum</b></td>
                  <td style={{ textAlign: "right" }}><b>{kr(pf.sum.kontraktsverdi)}</b></td>
                  <td style={{ textAlign: "right" }}><b>{kr(pf.sum.fakturert)}</b></td>
                  <td style={{ textAlign: "right" }}><b>{kr(pf.sum.gjenstar)}</b></td>
                  <td style={{ textAlign: "right" }}><b>{kr(pf.sum.iSpill)}</b></td>
                  <td style={{ textAlign: "right" }}><b>{kr(pf.sum.ikkeFakturert)}</b></td>
                  <td style={{ textAlign: "right" }}><b>{pf.sum.dagmulkt ? kr(pf.sum.dagmulkt) : "–"}</b></td>
                  <td />
                </tr>
              </tbody>
            </table>
          </div>
        )}
        <p className="small muted" style={{ margin: 0 }}>
          {"Beløp eks. mva. «I spill» er tillegg som venter på godkjenning og krav på åpne saker. Dagmulkt regnes med mva. bare hvis forsinkelsen er vår; * betyr at den kommer fra prognosen."}
          {pf.utenSum ? ` ${pf.utenSum} ${pf.utenSum === 1 ? "kontrakt mangler" : "kontrakter mangler"} kontraktssum og er ikke med i summen.` : ""}
        </p>
      </> : <div className="empty">{alle ? "Ingen NS-kontrakter." : "Ingen pågående NS-kontrakter."}</div>}
    </section>
  );
}
