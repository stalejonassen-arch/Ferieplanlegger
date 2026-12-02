import { useState } from "react";
import { useApp } from "../App";
import { api } from "../lib/api";
import { maanedssum, medMva, nedtelling, sorter, status, trapp, type NyFinansiering } from "../lib/finansiering";

const kr = (n: number) => Math.round(n).toLocaleString("nb-NO") + " kr";
const dato = (iso: string) => new Date(`${iso}T12:00`).toLocaleDateString("nb-NO", { day: "numeric", month: "short", year: "numeric" });
const mndAar = (iso: string) => new Date(`${iso}T12:00`).toLocaleDateString("nb-NO", { month: "long", year: "numeric" });
const TYPE = { leasing: "Leasing", lan: "Lån", leie: "Leie" } as const;

const tom = (): NyFinansiering => ({ kreditor: "", avtalenr: "", type: "leasing", objekt: "", regnr: "", startdato: "", sluttdato: "", terminbelop: 0, mva: true, merknad: "" });

/** Leasing og lån på biler og maskiner: nedtelling til hver avtale er ferdig nedbetalt. Bare leder. */
export function Finansiering() {
  const { d, idag, kjor } = useApp();
  const [skjema, setSkjema] = useState<NyFinansiering | null>(null);
  const [belop, setBelop] = useState("");
  const [visFerdige, setVisFerdige] = useState(false);
  const alle = sorter(d.finansiering ?? [], idag);
  const aktive = alle.filter((f) => !status(f, idag).ferdig);
  const ferdige = alle.filter((f) => status(f, idag).ferdig);
  const sum = maanedssum(alle, idag);
  const steg = trapp(alle, idag);
  const sist = aktive[aktive.length - 1];

  const apne = (f: NyFinansiering) => { setSkjema(f); setBelop(f.terminbelop ? String(f.terminbelop).replace(".", ",") : ""); };
  const tall = Number(belop.replace(/\s/g, "").replace(",", "."));
  const kanLagre = skjema && skjema.objekt.trim() && /^\d{4}-\d{2}-\d{2}$/.test(skjema.startdato) && /^\d{4}-\d{2}-\d{2}$/.test(skjema.sluttdato)
    && skjema.sluttdato > skjema.startdato && tall > 0;
  const lagre = async (e: React.FormEvent) => {
    e.preventDefault();
    if (!skjema || !kanLagre) return;
    if (await kjor(() => api.lagreFinansiering({ ...skjema, terminbelop: tall }), "Avtalen er lagret")) setSkjema(null);
  };

  const rad = (f: (typeof alle)[number]) => {
    const s = status(f, idag);
    return (
      <div key={f.id} className={`fin-rad${s.snart ? " snart" : ""}${s.ferdig ? " ferdig" : ""}`}>
        <div className="fin-topp">
          <div>
            <b>{f.objekt}</b>{f.regnr && <span className="muted"> · {f.regnr}</span>}
            <div className="small muted">{TYPE[f.type]} hos {f.kreditor || "–"}{f.avtalenr ? `, avtale ${f.avtalenr}` : ""} · {kr(f.terminbelop)}/mnd eks. mva{f.mva ? ` (${kr(medMva(f))} inkl.)` : ""}</div>
          </div>
          <div className="fin-ned">
            <div className="fin-tall">{nedtelling(s)}</div>
            <div className="small muted">{s.ferdig ? `Siste termin ${dato(f.sluttdato)}` : `til ${dato(f.sluttdato)}`}</div>
          </div>
        </div>
        <div className="tbar"><i style={{ width: `${s.pct}%` }} /></div>
        <div className="row small muted" style={{ justifyContent: "space-between" }}>
          <span>{s.ferdig ? `${s.totalt} av ${s.totalt} måneder` : `${s.totalt - s.igjen} av ${s.totalt} måneder gått · ${s.igjen} igjen · ca. ${kr(s.rest)} eks. mva gjenstår`}</span>
          <span className="row" style={{ gap: 6 }}>
            <button className="btn sm" onClick={() => apne(f)}>Endre</button>
            <button className="btn sm no" onClick={() => window.confirm(`Slette avtalen for «${f.objekt}»?`) && kjor(() => api.slettFinansiering(f.id), "Slettet")}>Slett</button>
          </span>
        </div>
        {f.merknad && <div className="small">{f.merknad}</div>}
      </div>
    );
  };

  return (
    <section className="panel finansiering">
      <div className="cal-head">
        <h2 style={{ margin: 0 }}>Leasing og lån – nedtelling</h2>
        {!skjema && <button className="btn sm" onClick={() => apne(tom())}>Ny avtale</button>}
      </div>

      {aktive.length > 0 && (
        <div className="legend">
          <div><span className="label">Per måned nå</span><span className="v">{kr(sum.ink)}</span><span className="small muted">{kr(sum.eks)} eks. mva, {sum.antall} avtaler</span></div>
          <div><span className="label">Neste ferdig</span><span className="v">{nedtelling(status(aktive[0]!, idag))}</span><span className="small muted">{aktive[0]!.objekt}</span></div>
          {sist && <div><span className="label">Alt nedbetalt</span><span className="v">{mndAar(sist.sluttdato)}</span><span className="small muted">{nedtelling(status(sist, idag))} igjen</span></div>}
        </div>
      )}

      {skjema && (
        <form className="panel" style={{ background: "var(--sunk)" }} onSubmit={lagre}>
          <h3 style={{ margin: 0 }}>{skjema.id ? "Endre avtale" : "Ny avtale"}</h3>
          <div className="row" style={{ alignItems: "flex-end" }}>
            <label className="field" style={{ flex: 2 }}><span className="label">Bil eller maskin</span>
              <input value={skjema.objekt} onChange={(e) => setSkjema({ ...skjema, objekt: e.target.value })} placeholder="Ford Transit" autoFocus /></label>
            <label className="field" style={{ flex: 1 }}><span className="label">Reg.nr</span>
              <input value={skjema.regnr} onChange={(e) => setSkjema({ ...skjema, regnr: e.target.value.toUpperCase() })} placeholder="EE36373" /></label>
          </div>
          <div className="row" style={{ alignItems: "flex-end" }}>
            <label className="field" style={{ flex: 2 }}><span className="label">Finansiert av</span>
              <input value={skjema.kreditor} onChange={(e) => setSkjema({ ...skjema, kreditor: e.target.value })} placeholder="Brage Finans" /></label>
            <label className="field" style={{ flex: 1 }}><span className="label">Avtalenr.</span>
              <input value={skjema.avtalenr} onChange={(e) => setSkjema({ ...skjema, avtalenr: e.target.value })} /></label>
            <label className="field" style={{ flex: 1 }}><span className="label">Type</span>
              <select value={skjema.type} onChange={(e) => setSkjema({ ...skjema, type: e.target.value as NyFinansiering["type"] })}>
                <option value="leasing">Leasing</option><option value="lan">Lån</option><option value="leie">Leie</option></select></label>
          </div>
          <div className="row" style={{ alignItems: "flex-end" }}>
            <label className="field"><span className="label">Første termin</span>
              <input type="date" value={skjema.startdato} onChange={(e) => setSkjema({ ...skjema, startdato: e.target.value })} /></label>
            <label className="field"><span className="label">Sluttdato</span>
              <input type="date" value={skjema.sluttdato} onChange={(e) => setSkjema({ ...skjema, sluttdato: e.target.value })} /></label>
            <label className="field"><span className="label">Per måned eks. mva</span>
              <input inputMode="decimal" value={belop} onChange={(e) => setBelop(e.target.value)} style={{ width: 120 }} /></label>
            <label className="row small" style={{ gap: 6, paddingBottom: 10 }}>
              <input type="checkbox" checked={skjema.mva} onChange={(e) => setSkjema({ ...skjema, mva: e.target.checked })} /> + 25 % mva</label>
          </div>
          <label className="field"><span className="label">Merknad</span>
            <input value={skjema.merknad} onChange={(e) => setSkjema({ ...skjema, merknad: e.target.value })} placeholder="F.eks. leasing til 0, flytende rente" /></label>
          <div className="row">
            <button className="btn primary" disabled={!kanLagre}>Lagre</button>
            <button type="button" className="btn" onClick={() => setSkjema(null)}>Avbryt</button>
          </div>
        </form>
      )}

      {alle.length === 0 && !skjema && <p className="muted" style={{ margin: 0 }}>Ingen avtaler ennå. Legg inn leasing og lån på biler og maskiner, så ser du hvor lenge det er igjen til hver er nedbetalt.</p>}

      {aktive.map(rad)}

      {steg.length > 1 && (
        <div>
          <div className="label">Slik faller de faste kostnadene</div>
          <table className="fin-trapp small">
            <tbody>
              {steg.map((x) => (
                <tr key={x.fra + x.objekt}>
                  <td>Fra {mndAar(x.fra)}</td>
                  <td>{x.objekt} ferdig</td>
                  <td className="tall">−{kr(x.spart)}</td>
                  <td className="tall"><b>{kr(x.igjen)}</b>/mnd</td>
                </tr>
              ))}
            </tbody>
          </table>
        </div>
      )}

      {ferdige.length > 0 && (
        <div>
          <button className="btn sm" onClick={() => setVisFerdige(!visFerdige)}>Ferdig nedbetalt ({ferdige.length}) {visFerdige ? "▲" : "▼"}</button>
          {visFerdige && ferdige.map(rad)}
        </div>
      )}

      <p className="small muted" style={{ margin: 0 }}>Månedsbeløpene er inkl. mva der det er krysset av. Flytende rente gjør at beløpet kan endre seg litt. «Måneder igjen» teller måneder fram til sluttdato; finansselskapet fakturerer ofte et par terminer på forskudd, så deres «resterende terminer» kan være litt lavere.</p>
    </section>
  );
}
