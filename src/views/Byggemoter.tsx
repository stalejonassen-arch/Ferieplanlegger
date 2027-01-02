// ByggLogg Kontrakt: byggemøter og referater (fanen «Byggemøter» på Kontrakt-siden, leder og prosjektleder).
// Møtet, når referatet kom og fristen for innsigelser. Punkter i referatet kan bli saker eller få innsigelse.
import { Fragment, useState } from "react";
import { useApp } from "../App";
import { api } from "../lib/api";
import { kortDato, langDato } from "../lib/ferie";
import { SAKTYPER, mot, type NsKontrakt, type SakType } from "../lib/ns";
import {
  fraMoteSkjema, markerReferat, moteNavn, moteStatus, punktTall, referatFrist, sakFraPunkt, sorterMoter, sorterPunkter, tilMoteSkjema,
  type Byggemote, type MotePunkt, type MoteSkjema,
} from "../lib/byggemote";

/** Sakstyper som passer for et punkt i et referat */
const PUNKT_TYPER: SakType[] = ["endring", "irregulaer", "medvirkning", "plunder_heft", "mengde", "annet"];

export function ByggemoterDel({ k, apne }: { k: NsKontrakt; apne: (sakId: string) => void }) {
  const { d, idag } = useApp();
  const moter = sorterMoter((d.byggemoter ?? []).filter((m) => m.kontrakt_id === k.id));
  const [ny, setNy] = useState(false);
  const [aapen, setAapen] = useState<string | null>(() => moter.find((m) => moteStatus(m, k.varsel_dager, idag).niva)?.id ?? null);
  return (
    <section className="panel">
      <div className="cal-head">
        <h2 style={{ margin: 0 }}>Byggemøter</h2>
        {!ny && <button type="button" className="btn sm primary" onClick={() => setNy(true)}>Nytt møte</button>}
      </div>
      <p className="small muted" style={{ margin: 0 }}>{mot(`Les referatet når det kommer, og si fra med en gang hvis noe er feil. Vi gir oss ${k.varsel_dager} dager (vår varslingsfrist i kontrakten). Punkter som kan gi krav, gjør du om til saker.`, k.standard)}</p>
      {ny && <MoteSkjemaDel k={k} lukk={(id) => { setNy(false); if (id) setAapen(id); }} />}
      {moter.length ? (
        <div className="list">
          {moter.map((m) => <MoteRad key={m.id} k={k} m={m} aapen={aapen === m.id} veksle={() => setAapen(aapen === m.id ? null : m.id)} apne={apne} />)}
        </div>
      ) : !ny && <div className="empty">Ingen byggemøter er ført ennå.</div>}
    </section>
  );
}

function MoteSkjemaDel({ k, m, lukk }: { k: NsKontrakt; m?: Byggemote; lukk: (id?: string) => void }) {
  const { idag, kjor } = useApp();
  const [f, setF] = useState<MoteSkjema>(() => tilMoteSkjema(m, idag));
  const [feil, setFeil] = useState("");
  const sett = <K extends keyof MoteSkjema>(n: K, v: MoteSkjema[K]) => setF((x) => ({ ...x, [n]: v }));
  const lagre = async (e: React.FormEvent) => {
    e.preventDefault();
    const r = fraMoteSkjema(f, k.id, m?.id);
    if ("feil" in r) { setFeil(r.feil); return; }
    setFeil("");
    let id = "";
    if (await kjor(async () => { id = await api.lagreMote(r.ok); }, m ? "Møtet er lagret" : "Møtet er lagt til")) lukk(id);
  };
  return (
    <form onSubmit={lagre} style={{ display: "flex", flexDirection: "column", gap: 8 }}>
      <div className="row">
        <label className="field"><span className="label">Dato for møtet</span>
          <input type="date" value={f.dato} onChange={(e) => sett("dato", e.target.value)} /></label>
        <label className="field"><span className="label">Navn (valgfritt)</span>
          <input type="text" value={f.tittel} onChange={(e) => sett("tittel", e.target.value)} placeholder="F.eks. Byggemøte 4" /></label>
        <label className="field"><span className="label">Referatet kom</span>
          <input type="date" value={f.referat_mottatt} onChange={(e) => sett("referat_mottatt", e.target.value)} /></label>
      </div>
      <label className="field"><span className="label">Notat</span>
        <textarea rows={2} value={f.notat} onChange={(e) => sett("notat", e.target.value)} placeholder="Hva som ble sagt som ikke står i referatet, hvem som var der …" /></label>
      {feil && <p className="small feil" style={{ margin: 0 }}>{feil}</p>}
      <div className="row">
        <button className="btn primary sm">{m ? "Lagre" : "Legg til møtet"}</button>
        <button type="button" className="btn sm" onClick={() => lukk()}>Avbryt</button>
      </div>
    </form>
  );
}

function MoteRad({ k, m, aapen, veksle, apne }: { k: NsKontrakt; m: Byggemote; aapen: boolean; veksle: () => void; apne: (sakId: string) => void }) {
  const { d, idag, kjor } = useApp();
  const [endre, setEndre] = useState(false);
  const [slett, setSlett] = useState(false);
  const punkter = sorterPunkter((d.motePunkter ?? []).filter((p) => p.mote_id === m.id));
  const st = moteStatus(m, k.varsel_dager, idag);
  const frist = referatFrist(m, k.varsel_dager);
  const tall = punktTall(punkter);
  const merk = (hva: "gjennomgatt" | "innsigelse_sendt") => {
    const r = markerReferat(m, hva, idag);
    if ("feil" in r) return kjor(() => Promise.reject(new Error(r.feil)), "");
    return kjor(() => api.lagreMote({ id: m.id, kontrakt_id: m.kontrakt_id, dato: m.dato, ...r.ok }).then(() => {}), hva === "gjennomgatt" ? "Referatet er merket som gått gjennom" : "Innsigelsen er registrert som sendt");
  };
  const angre = () => kjor(() => api.lagreMote({ id: m.id, kontrakt_id: m.kontrakt_id, dato: m.dato, gjennomgatt: null, innsigelse_sendt: null }).then(() => {}), "Åpnet igjen");
  const detaljer = [
    langDato(m.dato),
    m.referat_mottatt ? `referatet kom ${kortDato(m.referat_mottatt)}` : "",
    frist && !m.gjennomgatt && !m.innsigelse_sendt ? `gå gjennom innen ${kortDato(frist)}` : "",
    m.gjennomgatt ? `gått gjennom ${kortDato(m.gjennomgatt)}` : "",
    m.innsigelse_sendt ? `innsigelse sendt ${kortDato(m.innsigelse_sendt)}` : "",
  ].filter(Boolean);
  const antall = tall.punkter ? [`${tall.punkter} punkt${tall.punkter === 1 ? "" : "er"}`, tall.saker ? `${tall.saker} som sak` : "", tall.innsigelser ? `${tall.innsigelser} med innsigelse` : ""].filter(Boolean) : [];
  return (
    <div className={`item ${st.niva === "over" || st.niva === "idag" ? "avslatt" : st.niva ? "venter" : "godkjent"}`}>
      <div style={{ minWidth: 0 }}>
        <div className="t">{moteNavn(m)}</div>
        <div className="s"><Deler deler={detaljer} /></div>
        {antall.length > 0 && <div className="s"><Deler deler={antall} /></div>}
      </div>
      <div className="acts">
        <span className={`chip ${st.chip}`}>{st.tekst}</span>
        <button type="button" className="btn sm" aria-expanded={aapen} onClick={veksle}>{aapen ? "Lukk" : "Åpne"}</button>
      </div>
      {aapen && (
        <div className="full" style={{ display: "flex", flexDirection: "column", gap: 8 }}>
          {endre ? <MoteSkjemaDel k={k} m={m} lukk={() => setEndre(false)} /> : <>
            {m.notat && <p className="small" style={{ margin: 0, whiteSpace: "pre-wrap" }}>{m.notat}</p>}
            <div className="row">
              {m.referat_mottatt && !m.gjennomgatt && !m.innsigelse_sendt && <>
                <button type="button" className="btn sm primary" onClick={() => merk("gjennomgatt")}>Gått gjennom – alt stemmer</button>
                <button type="button" className="btn sm" onClick={() => merk("innsigelse_sendt")}>Innsigelse er sendt</button>
              </>}
              {!m.referat_mottatt && <button type="button" className="btn sm primary" onClick={() => kjor(() => api.lagreMote({ id: m.id, kontrakt_id: m.kontrakt_id, dato: m.dato, referat_mottatt: idag < m.dato ? m.dato : idag }).then(() => {}), "Referatet er registrert")}>Referatet kom i dag</button>}
              {(m.gjennomgatt || m.innsigelse_sendt) && <button type="button" className="btn sm" onClick={angre}>Åpne igjen</button>}
              <button type="button" className="btn sm" onClick={() => setEndre(true)}>Endre møtet</button>
              {!slett && <button type="button" className="btn sm no" onClick={() => setSlett(true)}>Slett</button>}
            </div>
            {slett && (
              <div className="row small" style={{ gap: 8, alignItems: "center" }}>
                <span>Møtet og punktene slettes. Sakene blir stående.</span>
                <button type="button" className="btn sm no" onClick={() => kjor(() => api.slettMote(m.id), "Møtet er slettet")}>Ja, slett</button>
                <button type="button" className="btn sm" onClick={() => setSlett(false)}>Avbryt</button>
              </div>
            )}
          </>}
          <h3 style={{ margin: "4px 0 0" }}>Punkter i referatet</h3>
          {punkter.length > 0 && <div className="list">{punkter.map((p) => <PunktRad key={p.id} k={k} m={m} p={p} apne={apne} />)}</div>}
          <NyttPunkt moteId={m.id} />
        </div>
      )}
    </div>
  );
}

/** Tekstbiter med « · » mellom, som egne tekster så de kan oversettes hver for seg */
function Deler({ deler }: { deler: string[] }) {
  return <>{deler.map((x, i) => <Fragment key={i}>{i > 0 && " · "}{x}</Fragment>)}</>;
}

function PunktRad({ k, m, p, apne }: { k: NsKontrakt; m: Byggemote; p: MotePunkt; apne: (sakId: string) => void }) {
  const { d, kjor } = useApp();
  const [velgType, setVelgType] = useState(false);
  const [type, setType] = useState<SakType>("endring");
  const [merknad, setMerknad] = useState<string | null>(null);
  const sak = p.sak_id ? (d.nsSaker ?? []).find((s) => s.id === p.sak_id) : undefined;
  const lagSak = () => kjor(async () => {
    const id = await api.lagreNsSak(sakFraPunkt(p, m, type));
    await api.lagrePunkt({ id: p.id, mote_id: p.mote_id, tekst: p.tekst, sak_id: id });
    setVelgType(false);
  }, "Saken er opprettet");
  const lagreMerknad = (innsigelse: boolean, tekst: string) =>
    kjor(() => api.lagrePunkt({ id: p.id, mote_id: p.mote_id, tekst: p.tekst, innsigelse, merknad: tekst.trim() }).then(() => setMerknad(null)), innsigelse ? "Innsigelsen er lagret" : "Innsigelsen er fjernet");
  return (
    <div className={`item ${p.innsigelse ? "avslatt" : sak ? "godkjent" : "venter"}`}>
      <div style={{ minWidth: 0 }}>
        <div className="t">{p.nr ? `${p.nr}. ` : ""}{p.tekst}</div>
        {sak && <div className="s">Sak {sak.nr}: {sak.tittel}</div>}
        {p.innsigelse && <div className="s">Innsigelse{p.merknad ? `: ${p.merknad}` : ""}</div>}
      </div>
      <div className="acts">
        {sak ? <button type="button" className="btn sm" onClick={() => apne(sak.id)}>Åpne saken</button>
          : !velgType && <button type="button" className="btn sm" onClick={() => setVelgType(true)}>Lag sak</button>}
        {merknad === null && <button type="button" className="btn sm" onClick={() => (p.innsigelse ? lagreMerknad(false, "") : setMerknad(p.merknad))}>{p.innsigelse ? "Fjern innsigelse" : "Innsigelse"}</button>}
        <button type="button" className="btn sm no" aria-label={`Slett punkt ${p.nr}`} onClick={() => kjor(() => api.slettPunkt(p.id), "Punktet er slettet")}>Slett</button>
      </div>
      {velgType && (
        <div className="full row" style={{ gap: 8, alignItems: "end" }}>
          <label className="field"><span className="label">Hva slags sak?</span>
            <select value={type} onChange={(e) => setType(e.target.value as SakType)}>
              {PUNKT_TYPER.map((t) => <option key={t} value={t}>{mot(SAKTYPER[t].navn, k.standard)}</option>)}
            </select></label>
          <button type="button" className="btn sm primary" onClick={lagSak}>Opprett sak</button>
          <button type="button" className="btn sm" onClick={() => setVelgType(false)}>Avbryt</button>
        </div>
      )}
      {merknad !== null && (
        <div className="full row" style={{ gap: 8, alignItems: "end" }}>
          <label className="field" style={{ flex: 1 }}><span className="label">Hva er feil i referatet?</span>
            <input type="text" value={merknad} onChange={(e) => setMerknad(e.target.value)} placeholder="F.eks. Dette ble ikke avtalt på møtet" /></label>
          <button type="button" className="btn sm primary" onClick={() => lagreMerknad(true, merknad)}>Lagre innsigelse</button>
          <button type="button" className="btn sm" onClick={() => setMerknad(null)}>Avbryt</button>
        </div>
      )}
    </div>
  );
}

function NyttPunkt({ moteId }: { moteId: string }) {
  const { kjor } = useApp();
  const [nr, setNr] = useState("");
  const [tekst, setTekst] = useState("");
  const lagre = async (e: React.FormEvent) => {
    e.preventDefault();
    if (!tekst.trim()) return;
    if (await kjor(() => api.lagrePunkt({ mote_id: moteId, nr: nr.trim(), tekst: tekst.trim() }).then(() => {}), "Punktet er lagt til")) { setNr(""); setTekst(""); }
  };
  return (
    <form onSubmit={lagre} className="row" style={{ gap: 8, alignItems: "end", flexWrap: "wrap" }}>
      <label className="field" style={{ maxWidth: 90 }}><span className="label">Punkt</span>
        <input type="text" value={nr} onChange={(e) => setNr(e.target.value)} placeholder="4.2" /></label>
      <label className="field" style={{ flex: "1 1 220px" }}><span className="label">Hva står i referatet?</span>
        <input type="text" value={tekst} onChange={(e) => setTekst(e.target.value)} placeholder="Kort, med egne ord eller klipt fra referatet" /></label>
      <button className="btn sm" disabled={!tekst.trim()}>Legg til punkt</button>
    </form>
  );
}
