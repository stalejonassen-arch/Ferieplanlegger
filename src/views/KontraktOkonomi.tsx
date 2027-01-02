// ByggLogg Kontrakt: «Økonomi og signaler» på Kontrakt-fanen (leder og prosjektleder).
// Kontraktsverdi, fakturert, penger i spill og timer mot kalkyle – og signaler når tallene spriker.
import { useApp } from "../App";
import { kalkyle, t2, type Prosjekt } from "../lib/timer";
import { PrognoseDel } from "./Prognose";
import { kontraktOkonomi, type Signal } from "../lib/kontraktOkonomi";
import { timepris } from "../lib/faktura";
import type { NsKontrakt } from "../lib/ns";

const kr = (n: number) => `kr ${Math.round(n).toLocaleString("nb-NO")}`;
const pst = (n: number) => `${Math.round(n)} %`;

/** Økonomien på kontrakten med alt appen vet (brukes også av «Gjør dette nå») */
export const okonomiFor = (d: ReturnType<typeof useApp>["d"], k: NsKontrakt, p: Prosjekt, idag: string) => kontraktOkonomi(k, {
  prosjekt: p, saker: d.nsSaker ?? [], tillegg: d.tillegg, timer: d.timer,
  ordrer: d.ordrer, egetKundenr: d.egetKundenr, kalkyle: kalkyle(p),
  fremdrift: d.kontraktFremdrift, timepris: timepris(d, Number(idag.slice(0, 4))),
}, idag);

export function KontraktOkonomiDel({ k, p, apne }: { k: NsKontrakt; p: Prosjekt; apne: (sakId: string) => void }) {
  const { d, idag } = useApp();
  const o = okonomiFor(d, k, p, idag);
  const fakt = o.andelFakturert != null ? Math.min(100, o.andelFakturert) : null;
  const brukt = o.timer.andel != null ? Math.min(100, o.timer.andel) : null;

  return (
    <>
    <section className="panel">
      <h2 style={{ margin: 0 }}>Økonomi og signaler</h2>
      <p className="small muted" style={{ margin: 0 }}>Tallene er eks. mva. {o.fakturertKilde === "visma" ? "Fakturert er salgsordrene i Visma på prosjektet." : o.fakturertKilde === "manuell" ? "Fakturert er beløpet som er ført på kontrakten." : "Fakturert beløp er ikke registrert. Legg inn fakturert til nå under Kontrakten."}</p>

      {o.signaler.length > 0 && (
        <div className="list">
          {o.signaler.map((s, i) => <SignalRad key={i} s={s} apne={apne} />)}
        </div>
      )}
      {o.signaler.length === 0 && <p className="small" style={{ margin: 0 }}>Ingen signaler: timer, fakturering og tillegg ser ut til å henge sammen.</p>}

      <div className="legend" style={{ gridTemplateColumns: "repeat(auto-fit, minmax(132px, 1fr))" }}>
        <div><span className="label">Kontraktsverdi</span><span className="v">{o.kontraktsverdi != null ? kr(o.kontraktsverdi) : "–"}</span>
          {o.godkjenteTillegg > 0 && o.kontraktssum != null && <span className="small muted">{kr(o.kontraktssum)} + tillegg {kr(o.godkjenteTillegg)}</span>}</div>
        <div><span className="label">Fakturert</span><span className="v">{kr(o.fakturert)}</span>{o.andelFakturert != null && <span className="small muted">{pst(o.andelFakturert)}</span>}</div>
        <div><span className="label">Gjenstår å fakturere</span><span className="v">{o.gjenstar != null ? kr(o.gjenstar) : "–"}</span></div>
        <div><span className="label">I spill</span><span className="v" style={o.iSpill > 0 ? { color: "var(--warn)" } : undefined}>{kr(o.iSpill)}</span><span className="small muted">tillegg og krav som ikke er godkjent</span></div>
        {o.materiell > 0 && <div><span className="label">Materiell</span><span className="v">{kr(o.materiell)}</span><span className="small muted">kostnad i Visma</span></div>}
      </div>

      {(fakt != null || brukt != null) && (
        <div style={{ display: "flex", flexDirection: "column", gap: 6 }}>
          {brukt != null && <Stolpe navn="Timer brukt" pct={brukt} tekst={`${t2(o.timer.brukt)} av ${t2(o.timer.ramme!)} t`} varsel={o.timer.brukt > (o.timer.ramme ?? Infinity)} />}
          {fakt != null && <Stolpe navn="Fakturert" pct={fakt} tekst={pst(o.andelFakturert!)} />}
        </div>
      )}
      {o.timer.ramme == null && <p className="small muted" style={{ margin: 0 }}>Prosjektet har ingen kalkyle, så timene kan ikke sammenlignes. Legg inn kalkulerte timer under Oversikt.</p>}
    </section>
    <PrognoseDel k={k} pr={o.prognose} ramme={o.timer.ramme} />
    </>
  );
}

function SignalRad({ s, apne }: { s: Signal; apne: (sakId: string) => void }) {
  return (
    <div className="item">
      <div style={{ minWidth: 0 }}>
        <div className="t"><span className={`chip ${s.niva === "hoy" ? "avslatt" : "venter"}`}>{s.niva === "hoy" ? "Viktig" : "Følg med"}</span> {s.hva}</div>
        {s.detalj && <div className="s">{s.detalj}</div>}
      </div>
      {s.sak_id && <div className="acts"><button type="button" className="btn sm" onClick={() => apne(s.sak_id!)}>Åpne saken</button></div>}
    </div>
  );
}

function Stolpe({ navn, pct, tekst, varsel }: { navn: string; pct: number; tekst: string; varsel?: boolean }) {
  return (
    <div style={{ display: "grid", gridTemplateColumns: "120px 1fr auto", gap: 10, alignItems: "center" }}>
      <span className="small">{navn}</span>
      <div className="bar" aria-label={`${navn}: ${tekst}`}><span className={varsel ? "bg-warn" : "bg-approved"} style={{ width: `${pct}%` }} /></div>
      <span className="small" style={{ fontWeight: 700, whiteSpace: "nowrap" }}>{tekst}</span>
    </div>
  );
}
