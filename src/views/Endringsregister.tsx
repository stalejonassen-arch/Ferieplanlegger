// ByggLogg Kontrakt: endringsregisteret på NS-prosjekter.
// Tilleggene (endringsordrene) koblet til sakene, med NS-status og sum: krevd, godkjent, fakturert og ikke godkjent.
// På NS-prosjekter godkjennes tillegget av byggherrens representant – ikke av kunden på skjermen.
// Godkjenningen registreres med navn og hvor den står (EO-nr., e-post, møtereferat).
import { useState } from "react";
import { useApp } from "../App";
import { api } from "../lib/api";
import { kortDato } from "../lib/ferie";
import { lokalDato } from "../lib/dag";
import type { Tillegg } from "../lib/hms";
import { t2 } from "../lib/timer";
import { lastNedCsv } from "../lib/lonn";
import {
  NS_TILLEGG_STATUS, SAK_CHIP, SAK_STATUS, bhGodkjenning, endringsregister, endringsregisterCsv,
  type NsKontrakt, type RegisterRad,
  mot,
} from "../lib/ns";
import { usePlanlegger } from "./Plan";

const kr = (n: number) => `kr ${n.toLocaleString("nb-NO")}`;
const tilleggKlasse: Record<Tillegg["status"], string> = { utkast: "venter", signert: "godkjent", avvist: "avslatt", fakturert: "godkjent" };

/** Endringsregisteret på Kontrakt-fanen (leder og prosjektleder – beløpene vises bare for dem) */
export function Endringsregister({ k, apne }: { k: NsKontrakt; apne: (sakId: string) => void }) {
  const { d } = useApp();
  const reg = endringsregister(k, d.nsSaker ?? [], d.tillegg);
  const rader = reg.rader.filter((r) => r.tillegg.length > 0 || r.krav != null || r.sak.dager != null || r.sak.type === "endring");
  const prosjekt = d.prosjekter.find((p) => p.id === k.prosjekt_id);
  const lastNed = () => {
    const navn = prosjekt?.navn ?? "prosjekt";
    const fil = `endringsregister-${(prosjekt?.visma_nr ?? navn).toString().replace(/[^\wæøåÆØÅ-]+/g, "-")}.csv`;
    lastNedCsv(endringsregisterCsv({ ...reg, rader }, navn, lokalDato(new Date().toISOString()), k.standard), fil);
  };
  return (
    <section className="panel">
      <div className="row" style={{ justifyContent: "space-between", alignItems: "center" }}>
        <h2 style={{ margin: 0 }}>Endringsregister</h2>
        {(rader.length > 0 || reg.ukoblet.length > 0) && <button className="btn sm" onClick={lastNed}>Last ned (Excel)</button>}
      </div>
      <p className="small muted" style={{ margin: 0 }}>{mot("Endringer og krav på kontrakten, med tilleggene som hører til. På NS-prosjekter godkjennes tillegget av byggherrens representant, ikke av kunden på skjermen.", k.standard)}</p>
      <div className="legend" style={{ gridTemplateColumns: "repeat(auto-fit, minmax(132px, 1fr))" }}>
        <div><span className="label">Krevd</span><span className="v">{kr(reg.sum.krav)}</span><span className="small muted">eks. mva</span></div>
        <div><span className="label">Godkjent</span><span className="v">{kr(reg.sum.godkjent)}</span><span className="small muted">eks. mva</span></div>
        <div><span className="label">Fakturert</span><span className="v">{kr(reg.sum.fakturert)}</span><span className="small muted">eks. mva</span></div>
        <div><span className="label">Venter på godkjenning</span><span className="v">{kr(reg.sum.venter)}</span><span className="small muted">eks. mva</span></div>
        {reg.sum.dager > 0 && <div><span className="label">Fristforlengelse krevd</span><span className="v">{reg.sum.dager} dager</span></div>}
      </div>
      {rader.length ? (
        <div className="list">
          {rader.map((r) => <RegisterRadVisning key={r.sak.id} k={k} r={r} apne={() => apne(r.sak.id)} />)}
        </div>
      ) : <div className="empty">Ingen endringer eller krav registrert ennå.</div>}
      {reg.ukoblet.filter((t) => t.status !== "avvist").length > 0 && (
        <>
          <h3 style={{ margin: "8px 0 0" }}>Tillegg uten sak</h3>
          <p className="small muted" style={{ margin: 0 }}>Koble tillegget til saken det hører til, så kommer det med i registeret.</p>
          <div className="list">
            {reg.ukoblet.filter((t) => t.status !== "avvist").map((t) => (
              <div key={t.id} className={`item ${tilleggKlasse[t.status]}`}>
                <div style={{ minWidth: 0 }}>
                  <div className="t">{t.tittel}</div>
                  <div className="s"><Deler deler={[t.pris != null ? `${kr(t.pris)} eks. mva` : "", mot(NS_TILLEGG_STATUS[t.status], k.standard)]} /></div>
                </div>
                <div className="acts"><KobleSak t={t} k={k} /></div>
              </div>
            ))}
          </div>
        </>
      )}
    </section>
  );
}

function RegisterRadVisning({ k, r, apne }: { k: NsKontrakt; r: RegisterRad<Tillegg>; apne: () => void }) {
  const s = r.sak;
  return (
    <div className={`item ${SAK_CHIP[s.status] === "demo" ? "godkjent" : SAK_CHIP[s.status]}`}>
      <div style={{ minWidth: 0 }}>
        <div className="t">Sak {s.nr}: {s.tittel}</div>
        <div className="s"><Deler deler={[r.krav != null ? `Krevd ${kr(r.krav)}` : "", r.godkjent ? `godkjent ${kr(r.godkjent)}` : "", r.fakturert ? `fakturert ${kr(r.fakturert)}` : "", s.dager != null ? `${s.dager} dager` : ""]} tom="Ikke priset ennå" /></div>
      </div>
      <div className="acts">
        <span className={`chip ${SAK_CHIP[s.status]}`}>{SAK_STATUS[s.status]}</span>
        <button className="btn sm" onClick={apne}>Åpne</button>
      </div>
      {r.tillegg.length > 0 && (
        <div className="full list">
          {r.tillegg.map((t) => <TilleggLinje key={t.id} t={t} k={k} />)}
        </div>
      )}
    </div>
  );
}

/** Ett tillegg i registeret og på saksiden: pris, NS-status og godkjenning fra byggherren */
export function TilleggLinje({ t, k }: { t: Tillegg; k: NsKontrakt }) {
  const planlegger = usePlanlegger();
  const [godkjenn, setGodkjenn] = useState(false);
  return (
    <div className={`item ${tilleggKlasse[t.status]}`}>
      <div style={{ minWidth: 0 }}>
        <div className="t">{t.tittel}</div>
        <div className="s"><Deler deler={[t.pris != null ? `${kr(t.pris)} eks. mva` : "Pris ikke satt", t.timer != null ? `anslått ${t2(t.timer)} t` : ""]} /></div>
        <Godkjent t={t} />
      </div>
      <div className="acts">
        <span className={`chip ${tilleggKlasse[t.status]}`}>{mot(NS_TILLEGG_STATUS[t.status], k.standard)}</span>
        {planlegger && t.status === "utkast" && !godkjenn && <button className="btn sm ok" onClick={() => setGodkjenn(true)}>{mot("Godkjent av byggherren", k.standard)}</button>}
      </div>
      {godkjenn && <div className="full"><GodkjennBh t={t} k={k} lukk={() => setGodkjenn(false)} /></div>}
    </div>
  );
}

/** «Godkjent av Eva Lie 3. nov. – Endringsordre nr. 1» */
export function Godkjent({ t }: { t: Tillegg }) {
  if (!t.signert_tid) return null;
  return <div className="s">{`Godkjent av ${t.signert_navn} ${kortDato(lokalDato(t.signert_tid))}${t.bh_ref ? ` – ${t.bh_ref}` : ""}`}</div>;
}

/** Deler skilt med « · », hver i sin egen tekstnode så de kan oversettes hver for seg */
function Deler({ deler, tom }: { deler: string[]; tom?: string }) {
  const d = deler.filter(Boolean);
  if (!d.length) return <>{tom ?? ""}</>;
  return <>{d.map((x, i) => <span key={i}>{i > 0 ? " · " : ""}<span>{x}</span></span>)}</>;
}

/** Skjemaet bak «Godkjent av byggherren»: hvem og hvor godkjenningen står (leder og prosjektleder) */
export function GodkjennBh({ t, k, lukk }: { t: Tillegg; k: NsKontrakt; lukk: () => void }) {
  const { kjor } = useApp();
  const [navn, setNavn] = useState(k.bh_navn);
  const [ref, setRef] = useState("");
  const [feil, setFeil] = useState("");
  const lagre = async () => {
    const r = bhGodkjenning({ navn, ref });
    if ("feil" in r) { setFeil(mot(r.feil, k.standard)); return; }
    setFeil("");
    if (await kjor(() => api.lagreTillegg({ id: t.id, prosjekt_id: t.prosjekt_id, tittel: t.tittel, status: "signert", ...r.ok }).then(() => {}), "Godkjenningen er registrert")) lukk();
  };
  return (
    <div style={{ display: "flex", flexDirection: "column", gap: 8 }}>
      <div className="row">
        <label className="field"><span className="label">{mot("Godkjent av (byggherrens representant)", k.standard)}</span>
          <input type="text" value={navn} onChange={(e) => setNavn(e.target.value)} /></label>
        <label className="field"><span className="label">Hvor står godkjenningen?</span>
          <input type="text" value={ref} onChange={(e) => setRef(e.target.value)} placeholder="F.eks. Endringsordre nr. 2, eller Byggemøte 19. nov., referat pkt. 4" /></label>
      </div>
      {feil && <p className="small feil" style={{ margin: 0 }}>{feil}</p>}
      <div className="row">
        <button className="btn primary sm" onClick={lagre}>Registrer godkjenning</button>
        <button className="btn sm" onClick={() => { setFeil(""); lukk(); }}>Avbryt</button>
      </div>
    </div>
  );
}

/** Velg hvilken sak tillegget hører til (leder og prosjektleder) */
export function KobleSak({ t, k }: { t: Tillegg; k: NsKontrakt }) {
  const { d, kjor } = useApp();
  const planlegger = usePlanlegger();
  const saker = (d.nsSaker ?? []).filter((s) => s.kontrakt_id === k.id).sort((a, b) => b.nr - a.nr);
  if (!planlegger || !saker.length) return null;
  const sett = (sak_id: string) =>
    kjor(() => api.lagreTillegg({ id: t.id, prosjekt_id: t.prosjekt_id, tittel: t.tittel, sak_id: sak_id || null }).then(() => {}), sak_id ? "Koblet til saken" : "Koblingen er fjernet");
  return (
    <select aria-label="Sak" value={t.sak_id ?? ""} onChange={(e) => sett(e.target.value)} style={{ maxWidth: 240 }}>
      <option value="">Ingen sak</option>
      {saker.map((s) => <option key={s.id} value={s.id}>{`Sak ${s.nr}: ${s.tittel}`}</option>)}
    </select>
  );
}

/** Tilleggene på én sak (saksiden), med sum */
export function SakTillegg({ k, sakId }: { k: NsKontrakt; sakId: string }) {
  const { d } = useApp();
  const rad = endringsregister(k, d.nsSaker ?? [], d.tillegg).rader.find((r) => r.sak.id === sakId);
  if (!rad || !rad.tillegg.length) return null;
  return (
    <section className="panel">
      <h2 style={{ margin: 0 }}>Tillegg på saken</h2>
      <div className="legend" style={{ gridTemplateColumns: "repeat(auto-fit, minmax(132px, 1fr))" }}>
        <div><span className="label">Godkjent</span><span className="v">{kr(rad.godkjent)}</span><span className="small muted">eks. mva</span></div>
        <div><span className="label">Venter på godkjenning</span><span className="v">{kr(rad.venter)}</span><span className="small muted">eks. mva</span></div>
        {rad.fakturert > 0 && <div><span className="label">Fakturert</span><span className="v">{kr(rad.fakturert)}</span><span className="small muted">eks. mva</span></div>}
      </div>
      <div className="list">{rad.tillegg.map((t) => <TilleggLinje key={t.id} t={t} k={k} />)}</div>
    </section>
  );
}
