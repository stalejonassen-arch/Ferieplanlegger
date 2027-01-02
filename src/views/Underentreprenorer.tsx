// ByggLogg Kontrakt: krav fra våre underentreprenører (fanen «Underentreprenører», leder og prosjektleder).
// Registrer kravet når det kommer, svar i tide, og send det videre til byggherren når det skyldes ham.
import { useState } from "react";
import { useApp } from "../App";
import { api } from "../lib/api";
import { kortDato, langDato } from "../lib/ferie";
import { NIVA_CHIP, SAKTYPER, SAK_STATUS, mot, niva, type NsKontrakt, type SakType } from "../lib/ns";
import {
  UE_STANDARD, UE_SVAR, fraUeSkjema, fraUeSvar, sakFraUe, sorterUe, tilUeSkjema, udekket, ueFrist, ueSummer, ueTap,
  type UeKrav, type UeSkjema, type UeStandard, type UeSvar, type UeSvarSkjema,
} from "../lib/uekrav";

const kr = (n: number) => `kr ${Math.round(n).toLocaleString("nb-NO")}`;
const TYPER: SakType[] = ["medvirkning", "irregulaer", "plunder_heft", "mengde", "forsering", "annet"];
const krav = (b: number | null, d: number | null) => [b != null ? `${kr(b)} eks. mva` : "", d != null ? `${d} ${d === 1 ? "dag" : "dager"} fristforlengelse` : ""].filter(Boolean);

export function UnderentreprenorDel({ k, apne }: { k: NsKontrakt; apne: (sakId: string) => void }) {
  const { d } = useApp();
  const liste = sorterUe((d.ueKrav ?? []).filter((u) => u.kontrakt_id === k.id));
  const [ny, setNy] = useState(false);
  const s = ueSummer(liste, d.nsSaker ?? []);
  return (
    <section className="panel">
      <div className="cal-head">
        <h2 style={{ margin: 0 }}>Krav fra underentreprenører</h2>
        {!ny && <button type="button" className="btn sm primary" onClick={() => setNy(true)}>Nytt krav</button>}
      </div>
      <p className="small muted" style={{ margin: 0 }}>{mot("Svar underentreprenøren raskt, ellers kan dere miste retten til å protestere. Skyldes kravet byggherren, må dere varsle videre i tide for å få det dekket.", k.standard)}</p>
      {ny && <Skjema k={k} lukk={() => setNy(false)} />}
      {liste.length > 0 && (
        <div className="legend">
          <div><span className="label">Krevd av dem</span><span className="v">{kr(s.krevd)}</span></div>
          <div><span className="label">Godtatt av oss</span><span className="v">{kr(s.godtatt)}</span></div>
          <div><span className="label">{mot("Ikke dekket av byggherren", k.standard)}</span><span className="v" style={s.udekket > 0 ? { color: "var(--warn)" } : undefined}>{kr(s.udekket)}</span><span className="small muted">godtatt av oss, ikke godkjent videre</span></div>
        </div>
      )}
      {liste.length ? <div className="list">{liste.map((u) => <Rad key={u.id} k={k} u={u} apne={apne} />)}</div>
        : !ny && <div className="empty">Ingen krav fra underentreprenører er registrert.</div>}
    </section>
  );
}

function Skjema({ k, u, lukk }: { k: NsKontrakt; u?: UeKrav; lukk: () => void }) {
  const { d, idag, kjor } = useApp();
  const [f, setF] = useState<UeSkjema>(() => tilUeSkjema(u, idag));
  const [feil, setFeil] = useState("");
  const sett = <K extends keyof UeSkjema>(n: K, v: UeSkjema[K]) => setF((x) => ({ ...x, [n]: v }));
  const firmaer = [...new Set((d.ueKrav ?? []).map((x) => x.firma))].sort((a, b) => a.localeCompare(b, "nb"));
  const lagre = async (e: React.FormEvent) => {
    e.preventDefault();
    const r = fraUeSkjema(f, k.id, idag, u?.id);
    if ("feil" in r) { setFeil(r.feil); return; }
    setFeil("");
    if (await kjor(() => api.lagreUeKrav(r.ok).then(() => {}), u ? "Kravet er lagret" : "Kravet er registrert")) lukk();
  };
  return (
    <form onSubmit={lagre} style={{ display: "flex", flexDirection: "column", gap: 8 }}>
      <div className="row">
        <label className="field"><span className="label">Underentreprenør</span>
          <input type="text" list="ue-firmaer" value={f.firma} onChange={(e) => sett("firma", e.target.value)} /></label>
        <datalist id="ue-firmaer">{firmaer.map((x) => <option key={x} value={x} />)}</datalist>
        <label className="field"><span className="label">Avtale</span>
          <select value={f.standard} onChange={(e) => sett("standard", e.target.value as UeStandard)}>
            {(Object.keys(UE_STANDARD) as UeStandard[]).map((x) => <option key={x} value={x}>{UE_STANDARD[x]}</option>)}
          </select></label>
        <label className="field"><span className="label">Kravet kom</span>
          <input type="date" value={f.mottatt} max={idag} onChange={(e) => sett("mottatt", e.target.value)} /></label>
      </div>
      <label className="field"><span className="label">Hva gjelder det?</span>
        <input type="text" value={f.tittel} onChange={(e) => sett("tittel", e.target.value)} placeholder="F.eks. Ventetid fordi underlaget ikke var klart" /></label>
      <label className="field"><span className="label">Beskrivelse</span>
        <textarea rows={3} value={f.beskrivelse} onChange={(e) => sett("beskrivelse", e.target.value)} /></label>
      <div className="row">
        <label className="field"><span className="label">Krav i kroner eks. mva</span>
          <input type="text" inputMode="decimal" value={f.belop} onChange={(e) => sett("belop", e.target.value)} placeholder="Tomt = ikke tallfestet" /></label>
        <label className="field"><span className="label">Fristforlengelse (dager)</span>
          <input type="text" inputMode="numeric" value={f.dager} onChange={(e) => sett("dager", e.target.value)} /></label>
      </div>
      {feil && <p className="small feil" style={{ margin: 0 }}>{feil}</p>}
      <div className="row">
        <button className="btn sm primary">{u ? "Lagre" : "Registrer kravet"}</button>
        <button type="button" className="btn sm" onClick={lukk}>Avbryt</button>
      </div>
    </form>
  );
}

function Rad({ k, u, apne }: { k: NsKontrakt; u: UeKrav; apne: (sakId: string) => void }) {
  const { d, idag, kjor } = useApp();
  const ferdig = !!u.svar && u.videre !== null;
  const [modus, setModus] = useState<"svar" | "videre" | "endre" | "slett" | null>(null);
  const [type, setType] = useState<SakType>("medvirkning");
  const frist = ueFrist(u, k), n = niva(frist, idag);
  const sak = (d.nsSaker ?? []).find((s) => s.id === u.sak_id);
  const risiko = udekket(u, d.nsSaker ?? []);
  const lagre = (x: Partial<UeKrav>, ok: string) => kjor(() => api.lagreUeKrav({ id: u.id, kontrakt_id: u.kontrakt_id, ...x }).then(() => setModus(null)), ok);
  const sendVidere = () => kjor(async () => {
    const sak_id = await api.lagreNsSak(sakFraUe(u, type));
    await api.lagreUeKrav({ id: u.id, kontrakt_id: u.kontrakt_id, videre: true, sak_id });
    setModus(null);
  }, mot("Saken er opprettet. Vurder den og varsle byggherren.", k.standard));
  return (
    <div className={`item ${ferdig ? "godkjent" : n === "over" || n === "idag" ? "avslatt" : "venter"}`}>
      <div style={{ minWidth: 0 }}>
        <div className="t">{u.firma}: {u.tittel}</div>
        <div className="s"><span>{`Krav ${u.nr}`}</span>{" · "}<span>{UE_STANDARD[u.standard]}</span>{" · "}<span>{`kom ${langDato(u.mottatt)}`}</span></div>
        {krav(u.belop, u.dager).length > 0 && <div className="s"><span>Krever</span> {krav(u.belop, u.dager).map((x, i) => <span key={x}>{i > 0 && " · "}<span>{x}</span></span>)}</div>}
        {u.svar && <div className="s"><span>{`Svart ${kortDato(u.svar_dato!)}`}</span>: <span>{UE_SVAR[u.svar]}</span>{u.svar !== "avvist" && krav(u.belop_godtatt, u.dager_godtatt).map((x) => <span key={x}>{" · "}<span>{x}</span></span>)}{u.svar_tekst && ` · ${u.svar_tekst}`}</div>}
        {sak && <div className="s"><span>{mot("Sendt videre til byggherren som", k.standard)}</span> <span>{`sak ${sak.nr}`}</span> (<span>{SAK_STATUS[sak.status]}</span>)</div>}
        {u.videre === false && <div className="s">{mot("Skal ikke videre til byggherren", k.standard)}</div>}
        {risiko > 0 && <div className="s feil">{mot(`Dere har godtatt ${kr(risiko)} som byggherren ikke har godkjent.`, k.standard)}</div>}
      </div>
      <div className="acts">
        {!u.svar && <span className={`chip ${NIVA_CHIP[n]}`}>{n === "over" ? `Skulle vært besvart ${kortDato(frist)}` : `Svar innen ${kortDato(frist)}`}</span>}
        {sak && <button type="button" className="btn sm" onClick={() => apne(sak.id)}>Åpne saken</button>}
      </div>
      <div className="full">
        {u.beskrivelse && <p className="small" style={{ margin: 0, whiteSpace: "pre-wrap" }}>{u.beskrivelse}</p>}
        {!modus && (
          <div className="row">
            {!u.svar && <button type="button" className="btn sm primary" onClick={() => setModus("svar")}>Registrer svaret vårt</button>}
            {!sak && <button type="button" className={`btn sm${u.svar && u.videre === null ? " primary" : ""}`} onClick={() => setModus("videre")}>{mot("Send videre til byggherren", k.standard)}</button>}
            {u.videre === null && <button type="button" className="btn sm" onClick={() => void lagre({ videre: false }, "Lagret")}>Skal ikke videre</button>}
            <button type="button" className="btn sm" onClick={() => setModus(u.svar ? "svar" : "endre")}>{u.svar ? "Endre svaret" : "Endre"}</button>
            <button type="button" className="btn sm no" onClick={() => setModus("slett")}>Slett</button>
          </div>
        )}
        {modus === "endre" && <Skjema k={k} u={u} lukk={() => setModus(null)} />}
        {modus === "svar" && <Svar u={u} lukk={() => setModus(null)} />}
        {modus === "videre" && (
          <div className="row" style={{ alignItems: "end" }}>
            <label className="field"><span className="label">Hva er årsaken?</span>
              <select value={type} onChange={(e) => setType(e.target.value as SakType)}>{TYPER.map((t) => <option key={t} value={t}>{mot(SAKTYPER[t].navn, k.standard)}</option>)}</select></label>
            <button type="button" className="btn sm primary" onClick={() => void sendVidere()}>Opprett sak</button>
            <button type="button" className="btn sm" onClick={() => setModus(null)}>Avbryt</button>
            <span className="small muted">{mot("Appen lager en sak med samme beløp og dager. Legg til eget påslag der, og varsle byggherren.", k.standard)}</span>
          </div>
        )}
        {modus === "slett" && (
          <div className="row small" style={{ alignItems: "center" }}>
            <span>{mot("Kravet slettes. En sak mot byggherren blir stående.", k.standard)}</span>
            <button type="button" className="btn sm no" onClick={() => void kjor(() => api.slettUeKrav(u.id), "Kravet er slettet")}>Ja, slett</button>
            <button type="button" className="btn sm" onClick={() => setModus(null)}>Avbryt</button>
          </div>
        )}
      </div>
    </div>
  );
}

function Svar({ u, lukk }: { u: UeKrav; lukk: () => void }) {
  const { idag, kjor } = useApp();
  const t = (n: number | null) => (n == null ? "" : String(n).replace(".", ","));
  const [f, setF] = useState<UeSvarSkjema>(() => ({ svar: u.svar ?? "avvist", dato: u.svar_dato ?? idag, tekst: u.svar_tekst, belop: t(u.svar ? u.belop_godtatt : u.belop), dager: t(u.svar ? u.dager_godtatt : u.dager) }));
  const [feil, setFeil] = useState("");
  const lagre = async (e: React.FormEvent) => {
    e.preventDefault();
    const r = fraUeSvar(f, u, idag);
    if ("feil" in r) { setFeil(r.feil); return; }
    setFeil("");
    if (await kjor(() => api.lagreUeKrav(r.ok).then(() => {}), "Svaret er registrert")) lukk();
  };
  return (
    <form onSubmit={lagre} style={{ display: "flex", flexDirection: "column", gap: 8 }}>
      <div className="row">
        <label className="field"><span className="label">Hva svarte dere?</span>
          <select value={f.svar} onChange={(e) => setF({ ...f, svar: e.target.value as UeSvar })}>{(Object.keys(UE_SVAR) as UeSvar[]).map((x) => <option key={x} value={x}>{UE_SVAR[x]}</option>)}</select></label>
        <label className="field"><span className="label">Svaret ble sendt</span>
          <input type="date" value={f.dato} min={u.mottatt} max={idag} onChange={(e) => setF({ ...f, dato: e.target.value })} /></label>
      </div>
      {f.svar !== "avvist" && <div className="row">
        <label className="field"><span className="label">Godtatt beløp eks. mva</span><input type="text" inputMode="decimal" value={f.belop} onChange={(e) => setF({ ...f, belop: e.target.value })} /></label>
        <label className="field"><span className="label">Godtatte dager</span><input type="text" inputMode="numeric" value={f.dager} onChange={(e) => setF({ ...f, dager: e.target.value })} /></label>
      </div>}
      <label className="field"><span className="label">{f.svar === "godtatt" ? "Merknad (valgfritt)" : "Hva er dere uenige i?"}</span>
        <textarea rows={2} value={f.tekst} onChange={(e) => setF({ ...f, tekst: e.target.value })} /></label>
      <p className="small muted" style={{ margin: 0 }}>Appen sender ikke svaret. Send det skriftlig selv, og registrer det her.{ueTap(u.standard) && <> <span>Mener dere at varselet kom for sent, må det stå i svaret.</span></>}</p>
      {feil && <p className="small feil" style={{ margin: 0 }}>{feil}</p>}
      <div className="row"><button className="btn sm primary">Lagre svaret</button><button type="button" className="btn sm" onClick={lukk}>Avbryt</button></div>
    </form>
  );
}
