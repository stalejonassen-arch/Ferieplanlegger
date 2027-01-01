// ByggLogg Kontrakt: «Hvor lander jobben?» under Økonomi (leder og prosjektleder).
// Prosjektleder anslår ferdiggraden, og appen regner timer ved ferdigstillelse, ferdigdato og mulig dagmulkt.
import { useState } from "react";
import { useApp } from "../App";
import { api } from "../lib/api";
import { kortDato, langDato } from "../lib/ferie";
import type { NsKontrakt } from "../lib/ns";
import { MIN_PROSENT, lesProsent, type Prognose } from "../lib/prognose";

const kr = (n: number) => `kr ${Math.round(n).toLocaleString("nb-NO")}`;
const heltall = (n: number) => Math.round(n).toLocaleString("nb-NO");
const pst = (n: number) => `${String(n).replace(".", ",")} %`;
const ADVARSEL = { color: "var(--warn)" };

export function PrognoseDel({ k, pr, ramme }: { k: NsKontrakt; pr: Prognose | null; ramme: number | null }) {
  const { d, idag, kjor } = useApp();
  const [prosent, setProsent] = useState("");
  const [merknad, setMerknad] = useState("");
  const [feil, setFeil] = useState("");
  const liste = (d.kontraktFremdrift ?? []).filter((f) => f.kontrakt_id === k.id).sort((a, b) => b.dato.localeCompare(a.dato));
  const navn = (id: string | null) => d.ansatte.find((a) => a.id === id)?.navn.split(" ")[0] ?? "";
  const lagre = async (e: React.FormEvent) => {
    e.preventDefault();
    const r = lesProsent(prosent);
    if ("feil" in r) { setFeil(r.feil); return; }
    setFeil("");
    if (await kjor(() => api.lagreFremdrift({ kontrakt_id: k.id, dato: idag, prosent: r.ok, merknad: merknad.trim() }), "Ferdiggraden er lagret")) { setProsent(""); setMerknad(""); }
  };

  return (
    <section className="panel">
      <h2 style={{ margin: 0 }}>Hvor lander jobben?</h2>
      <p className="small muted" style={{ margin: 0 }}>Anslå hvor mye av kontraktsarbeidet som er ferdig, gjerne én gang i uken. Appen regner ut hvor mange timer jobben ender på, og når den er ferdig med dagens tempo.</p>

      {pr && (
        <div className="legend" style={{ gridTemplateColumns: "repeat(auto-fit, minmax(150px, 1fr))" }}>
          <div><span className="label">Ferdiggrad</span><span className="v">{pst(pr.siste.prosent)}</span>
            <span className="small muted">{kortDato(pr.siste.dato)}</span></div>
          <div><span className="label">Timer ved ferdig jobb</span>
            <span className="v" style={pr.avvikTimer != null && pr.avvikTimer > 0 ? ADVARSEL : undefined}>{pr.timerVedSlutt != null ? `${heltall(pr.timerVedSlutt)} t` : "–"}</span>
            {ramme != null && <span className="small muted">{`kalkyle med tillegg ${heltall(ramme)} t`}</span>}</div>
          {pr.avvikTimer != null && <div><span className="label">{pr.avvikTimer > 0 ? "Timer over" : "Timer til gode"}</span>
            <span className="v" style={pr.avvikTimer > 0 ? ADVARSEL : undefined}>{`${heltall(Math.abs(pr.avvikTimer))} t`}</span>
            {pr.avvikKr != null && <span className="small muted">{`${kr(Math.abs(pr.avvikKr))} med egen timepris`}</span>}</div>}
          <div><span className="label">Ferdig med dagens tempo</span>
            <span className="v" style={pr.forsinket ? ADVARSEL : undefined}>{pr.ferdig ? kortDato(pr.ferdig) : "–"}</span>
            {pr.frist && <span className="small muted">{`frist ${kortDato(pr.frist)}${pr.dagerGodkjent ? ` med ${pr.dagerGodkjent} godkjente dager` : ""}`}</span>}</div>
          {pr.dagmulkt != null && <div><span className="label">Mulig dagmulkt</span><span className="v" style={ADVARSEL}>{kr(pr.dagmulkt)}</span>
            <span className="small muted">hvis forsinkelsen er vår</span></div>}
        </div>
      )}
      {pr && pr.siste.prosent < MIN_PROSENT && <p className="small muted" style={{ margin: 0 }}>{`Timene regnes ut når jobben er minst ${MIN_PROSENT} % ferdig.`}</p>}
      {pr && pr.tempo == null && pr.siste.prosent < 100 && <p className="small muted" style={{ margin: 0 }}>Ferdigdatoen kommer når det er to anslag med omtrent en uke mellom.</p>}
      {pr && pr.tempo != null && pr.tempo <= 0 && pr.siste.prosent < 100 && <p className="small" style={{ margin: 0, ...ADVARSEL }}>Ferdiggraden har ikke økt siden forrige anslag, så ferdigdatoen kan ikke regnes ut.</p>}

      <form onSubmit={lagre} style={{ display: "flex", flexDirection: "column", gap: 8 }}>
        <div className="row">
          <label className="field"><span className="label">Ferdiggrad i dag (%)</span>
            <input type="text" inputMode="decimal" value={prosent} onChange={(e) => setProsent(e.target.value)} placeholder="F.eks. 65" /></label>
          <label className="field"><span className="label">Hva gjenstår? (valgfritt)</span>
            <input type="text" value={merknad} onChange={(e) => setMerknad(e.target.value)} maxLength={500} placeholder="F.eks. Gavl vest og balkonger" /></label>
        </div>
        {feil && <p className="small feil" style={{ margin: 0 }}>{feil}</p>}
        <div><button className="btn primary sm" disabled={!prosent.trim()}>Lagre ferdiggraden</button></div>
      </form>

      {liste.length > 0 && (
        <details>
          <summary className="small">{`Tidligere anslag (${liste.length})`}</summary>
          <div className="list" style={{ marginTop: 8 }}>
            {liste.map((f) => (
              <div key={f.id} className="item">
                <div style={{ minWidth: 0 }}>
                  <div className="t">{pst(f.prosent)}</div>
                  <div className="s">{langDato(f.dato)}{navn(f.registrert_av) ? ` · ${navn(f.registrert_av)}` : ""}</div>
                  {f.merknad && <div className="s">{f.merknad}</div>}
                </div>
                <div className="acts"><button type="button" className="btn sm no" onClick={() => kjor(() => api.slettFremdrift(f.id), "Anslaget er slettet")}>Slett</button></div>
              </div>
            ))}
          </div>
        </details>
      )}
    </section>
  );
}
