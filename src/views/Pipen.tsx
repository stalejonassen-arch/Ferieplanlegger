// Timer i pipen: hvor mye kalkulert arbeid som ligger klart (prosjekter som ikke er startet), hva som er igjen på
// prosjektene som pågår, og hvor mange timer som er igjen der folk er logget inn akkurat nå.
import { useEffect, useState } from "react";
import { useApp } from "../App";
import { kortDato } from "../lib/ferie";
import { pagaendeTimer, pipen, type PipeProsjekt } from "../lib/pipen";
import { t2 } from "../lib/timer";

const timer = (x: number) => `${t2(Math.round(x))} t`;

function Rad({ x, kunde, apne, navn, visInne }: { x: PipeProsjekt; kunde: string; apne: () => void; navn: (id: string) => string; visInne?: boolean }) {
  const pct = x.ramme ? Math.min(100, (x.fort / x.ramme) * 100) : 0;
  const st = x.over > 0 ? "over" : pct >= 80 ? "snart" : "ok";
  return (
    <div className="pipe-rad" role="button" tabIndex={0} onClick={apne} onKeyDown={(e) => { if (e.key === "Enter") apne(); }}>
      <div className="pipe-navn">
        <b>{x.p.visma_nr ? `${x.p.visma_nr} · ` : ""}{x.p.navn}</b>
        <span className="small muted">{[kunde,
          x.status === "venter" ? (x.p.planlagt_start ? `planlagt start ${kortDato(x.p.planlagt_start)}` : "ikke startet") : x.sist ? `sist ført ${kortDato(x.sist)}` : "",
        ].filter(Boolean).join(" · ")}</span>
        {visInne && x.inne.length > 0 && <span className="small pipe-inne">Inne nå: {x.inne.map((s) => `${navn(s.ansatt_id)} fra ${s.fra}`).join(", ")}</span>}
      </div>
      <div className={`pipe-tall ${st}`}>
        <b>{x.over > 0 ? `${timer(x.over)} over` : `${timer(x.igjen)} igjen`}</b>
        <span className="small muted">{x.status === "venter" ? `kalkyle ${timer(x.ramme)}` : `${timer(x.fort)} av ${timer(x.ramme)}`}</span>
        {x.status !== "venter" && <div className="tbar liten"><i style={{ width: `${pct}%` }} /></div>}
      </div>
    </div>
  );
}

/** Oversikten. apne: åpner prosjektet. */
export function Pipen({ apne }: { apne: (id: string) => void }) {
  const { d, idag, leder } = useApp();
  // Oppdater hvert minutt, så timene som pågår nå teller med
  const [naa, setNaa] = useState(() => new Date());
  useEffect(() => { const i = setInterval(() => setNaa(new Date()), 60_000); return () => clearInterval(i); }, []);
  const [vis, setVis] = useState<"venter" | "pagar" | "stille" | "uten" | null>(null);
  const r = pipen(d, idag, naa);
  const kunde = (id: string | null) => d.kunder.find((k) => k.id === id)?.navn ?? "";
  const navn = (id: string) => d.ansatte.find((a) => a.id === id)?.navn.split(" ")[0] ?? "?";
  const inneNa = r.pagar.filter((x) => x.inne.length);
  // Logget inn uten prosjekt eller på prosjekt uten kalkyle
  const inneAndre = (d.stempling ?? []).filter((s) => !inneNa.some((x) => x.p.id === s.prosjekt_id));

  const liste = (l: PipeProsjekt[], visInne = false) => l.length
    ? <div className="pipe-liste">{l.map((x) => <Rad key={x.p.id} x={x} kunde={kunde(x.p.kunde_id)} apne={() => apne(x.p.id)} navn={navn} visInne={visInne} />)}</div>
    : <div className="empty">Ingen.</div>;

  return (
    <section className="panel pipen">
      <h2 style={{ margin: 0 }}>Timer i pipen</h2>
      <p className="small muted" style={{ margin: 0 }}>
        Kalkulerte timer (fra ByggLogg eller «Arbeid» på tilbud/ordre i Visma, pluss godkjente tillegg) minus det som er ført, inkludert økter som pågår nå.
      </p>
      <div className="pipe-kort">
        <button type="button" className={`pipe-tile${vis === "venter" ? " valgt" : ""}`} aria-expanded={vis === "venter"} onClick={() => setVis(vis === "venter" ? null : "venter")}>
          <span className="small">Klar i pipen</span><b>{timer(r.sumVenter)}</b><span className="small muted">{r.venter.length} prosjekt{r.venter.length === 1 ? "" : "er"} ikke startet</span>
        </button>
        <button type="button" className={`pipe-tile${vis === "pagar" ? " valgt" : ""}`} aria-expanded={vis === "pagar"} onClick={() => setVis(vis === "pagar" ? null : "pagar")}>
          <span className="small">Igjen på pågående</span><b>{timer(r.sumPagar)}</b><span className="small muted">{r.pagar.length} prosjekt{r.pagar.length === 1 ? "" : "er"}</span>
        </button>
        <div className="pipe-tile sum">
          <span className="small">Totalt</span><b>{timer(r.sum)}</b>
          <span className="small muted">{r.uker != null ? `≈ ${t2(r.uker)} uker for ${r.snekkere} mann` : "–"}</span>
        </div>
      </div>
      {r.uker != null && <p className="small muted" style={{ margin: 0 }}>Antall mann er de som har ført timer på kundeprosjekter de siste fire ukene ({r.snekkere}), med 37,5 timer i uka.</p>}

      {vis === "venter" && <><h3 className="pipe-h">Klar i pipen – ikke startet</h3>{liste(r.venter)}</>}
      {vis === "pagar" && <><h3 className="pipe-h">Pågår – timer igjen</h3>{liste(r.pagar, leder)}</>}

      {(inneNa.length > 0 || inneAndre.length > 0) && (
        <>
          <h3 className="pipe-h">Logget inn nå – timer igjen</h3>
          {inneNa.length ? liste(inneNa, true) : null}
          {inneAndre.length > 0 && (
            <p className="small muted" style={{ margin: 0 }}>
              {inneAndre.map((s) => `${navn(s.ansatt_id)} (${s.prosjekt_id ? d.prosjekter.find((p) => p.id === s.prosjekt_id)?.navn ?? "prosjekt" : "internt"}, ${t2(pagaendeTimer(s, naa))} t så langt)`).join(" · ")} – uten kalkyle.
            </p>
          )}
        </>
      )}

      {(r.stille.length > 0 || r.utenKalkyle.length > 0) && (
        <div className="row small" style={{ gap: 8, flexWrap: "wrap" }}>
          {r.stille.length > 0 && <button type="button" className="linkbtn small" aria-expanded={vis === "stille"} onClick={() => setVis(vis === "stille" ? null : "stille")}>
            {r.stille.length} prosjekt{r.stille.length === 1 ? "" : "er"} uten timer siste 90 dager (ikke med i summen)</button>}
          {r.utenKalkyle.length > 0 && <button type="button" className="linkbtn small" aria-expanded={vis === "uten"} onClick={() => setVis(vis === "uten" ? null : "uten")}>
            {r.utenKalkyle.length} aktive prosjekter uten kalkyle</button>}
        </div>
      )}
      {vis === "stille" && <><h3 className="pipe-h">Uten timer siste 90 dager – ferdig, men ikke avsluttet?</h3>{liste(r.stille)}</>}
      {vis === "uten" && (
        <>
          <h3 className="pipe-h">Aktive prosjekter uten kalkyle</h3>
          <p className="small muted" style={{ margin: 0 }}>Legg inn estimerte timer på prosjektet (eller «Arbeid» på tilbudet/ordren i Visma), så kommer de med i pipen.</p>
          <div className="pipe-liste">{r.utenKalkyle.map((p) => (
            <div key={p.id} className="pipe-rad" role="button" tabIndex={0} onClick={() => apne(p.id)} onKeyDown={(e) => { if (e.key === "Enter") apne(p.id); }}>
              <div className="pipe-navn"><b>{p.visma_nr ? `${p.visma_nr} · ` : ""}{p.navn}</b><span className="small muted">{kunde(p.kunde_id)}</span></div>
            </div>))}</div>
        </>
      )}
    </section>
  );
}
