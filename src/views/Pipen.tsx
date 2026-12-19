// Timer i pipen: hvor mye kalkulert arbeid som ligger klart (prosjekter som ikke er startet), hva som er igjen på
// prosjektene som pågår, og hvor mange timer som er igjen der folk er logget inn akkurat nå.
import { useEffect, useState } from "react";
import { useApp } from "../App";
import { api } from "../lib/api";
import { kortDato } from "../lib/ferie";
import { lesProsjektliste } from "../lib/prosjektliste";
import { lesXlsx } from "../lib/svenn";
import { pagaendeTimer, pipen, type PipeProsjekt } from "../lib/pipen";
import { t2 } from "../lib/timer";

const timer = (x: number) => `${t2(Math.round(x))} t`;

function Rad({ x, kunde, apne, navn, visInne }: { x: PipeProsjekt; kunde: string; apne: () => void; navn: (id: string) => string; visInne?: boolean }) {
  const pct = x.ramme ? Math.min(100, (x.fort / x.ramme) * 100) : 0;
  const st = x.over > 0 ? "over" : pct >= 80 ? "snart" : "ok";
  const l = x.liste;
  const klikk = x.bareListe ? undefined : apne;
  return (
    <div className="pipe-rad" role={klikk ? "button" : undefined} tabIndex={klikk ? 0 : undefined} onClick={klikk} onKeyDown={(e) => { if (e.key === "Enter") klikk?.(); }}>
      <div className="pipe-navn">
        <b>{x.p.visma_nr ? `${x.p.visma_nr} · ` : ""}{x.p.navn}</b>
        <span className="small muted">{[kunde || l?.kunde,
          x.bareListe ? (l?.status === "tilbud" ? "tilbud ute" : "bare i prosjektlista – ikke i Visma ennå")
            : x.status === "venter" ? (x.p.planlagt_start ? `planlagt start ${kortDato(x.p.planlagt_start)}` : "ikke startet") : x.sist ? `sist ført ${kortDato(x.sist)}` : "",
          x.fraListe && !x.bareListe ? "kalkyle fra prosjektlista" : "",
        ].filter(Boolean).join(" · ")}</span>
        {l && (l.merknad || l.dato || l.folk) && <span className="small muted">Lista: {[l.folk, l.merknad, l.dato].filter(Boolean).join(" · ")}</span>}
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
  const { d, idag, leder, kjor } = useApp();
  // Oppdater hvert minutt, så timene som pågår nå teller med
  const [naa, setNaa] = useState(() => new Date());
  useEffect(() => { const i = setInterval(() => setNaa(new Date()), 60_000); return () => clearInterval(i); }, []);
  const [vis, setVis] = useState<"venter" | "pagar" | "stille" | "uten" | "tilbud" | null>(null);
  const [feil, setFeil] = useState("");
  const lastOpp = async (f: File | undefined) => {
    setFeil("");
    if (!f) return;
    try {
      const rader = lesProsjektliste(await lesXlsx(await f.arrayBuffer()));
      if (!rader.length) throw new Error("Fant ingen jobber i fila. Første ark må ha kunde i kolonne A, jobb i B og timer i C.");
      const t = rader.filter((r) => r.status === "aktiv").reduce((n, r) => n + (r.timer ?? 0), 0);
      await kjor(() => api.lagreProsjektliste(f.name, rader), `Prosjektlista er lastet opp: ${rader.length} jobber, ${Math.round(t)} timer`);
    } catch (e) { setFeil(e instanceof Error ? e.message : String(e)); }
  };
  const pl = d.prosjektliste;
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
        Kalkulerte timer (fra ByggLogg, «Arbeid» på tilbud/ordre i Visma eller prosjektlista, pluss godkjente tillegg) minus det som er ført, inkludert økter som pågår nå.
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
      <div className="row small" style={{ gap: 8, flexWrap: "wrap", alignItems: "center" }}>
        <span className="muted">{pl ? `Prosjektlista: ${pl.filnavn}, lastet opp ${kortDato(pl.oppdatert.slice(0, 10))} – ${pl.rader.length} jobber` : "Har dere ei prosjektliste i Excel med kunde, jobb og timer? Last den opp, så kommer jobbene med i pipen."}</span>
        <label className="btn sm">{pl ? "Last opp ny prosjektliste" : "Last opp prosjektliste (Excel)"}
          <input type="file" accept=".xlsx,application/vnd.openxmlformats-officedocument.spreadsheetml.sheet" hidden onChange={(e) => { lastOpp(e.target.files?.[0]); e.target.value = ""; }} />
        </label>
      </div>
      {feil && <p className="small" style={{ color: "var(--no, #b42318)", margin: 0 }}>{feil}</p>}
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

      {(r.stille.length > 0 || r.utenKalkyle.length > 0 || r.tilbud.length > 0) && (
        <div className="row small" style={{ gap: 8, flexWrap: "wrap" }}>
          {r.tilbud.length > 0 && <button type="button" className="linkbtn small" aria-expanded={vis === "tilbud"} onClick={() => setVis(vis === "tilbud" ? null : "tilbud")}>
            {r.tilbud.length} tilbud ute i prosjektlista, {timer(r.sumTilbud)} (ikke med i summen)</button>}
          {r.stille.length > 0 && <button type="button" className="linkbtn small" aria-expanded={vis === "stille"} onClick={() => setVis(vis === "stille" ? null : "stille")}>
            {r.stille.length} prosjekt{r.stille.length === 1 ? "" : "er"} uten timer siste 90 dager (ikke med i summen)</button>}
          {r.utenKalkyle.length > 0 && <button type="button" className="linkbtn small" aria-expanded={vis === "uten"} onClick={() => setVis(vis === "uten" ? null : "uten")}>
            {r.utenKalkyle.length} aktive prosjekter uten kalkyle</button>}
        </div>
      )}
      {vis === "tilbud" && <><h3 className="pipe-h">Tilbud ute – ikke bekreftet</h3>{liste(r.tilbud)}</>}
      {vis === "stille" && <><h3 className="pipe-h">Uten timer siste 90 dager – ferdig, men ikke avsluttet?</h3>{liste(r.stille)}</>}
      {vis === "uten" && (
        <>
          <h3 className="pipe-h">Aktive prosjekter uten kalkyle</h3>
          <p className="small muted" style={{ margin: 0 }}>Legg inn estimerte timer på prosjektet (eller «Arbeid» på tilbudet/ordren i Visma, eller timer i prosjektlista med ordrenr), så kommer de med i pipen.</p>
          <div className="pipe-liste">{r.utenKalkyle.map((p) => (
            <div key={p.id} className="pipe-rad" role="button" tabIndex={0} onClick={() => apne(p.id)} onKeyDown={(e) => { if (e.key === "Enter") apne(p.id); }}>
              <div className="pipe-navn"><b>{p.visma_nr ? `${p.visma_nr} · ` : ""}{p.navn}</b><span className="small muted">{kunde(p.kunde_id)}</span></div>
            </div>))}</div>
        </>
      )}
    </section>
  );
}
