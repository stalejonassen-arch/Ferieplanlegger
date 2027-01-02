// ByggLogg Kontrakt: regningsarbeid på saken. Leder og prosjektleder lager én oppgave per uke til byggherren av timene som er ført,
// legger til materiell, laster ned PDF, sender selv og markerer den som sendt. Svaret registreres her.
import { useState } from "react";
import { useApp } from "../App";
import { api } from "../lib/api";
import { timepris } from "../lib/faktura";
import { kortDato, langDato, periode } from "../lib/ferie";
import { STANDARDER, leggTil, lesTall, mot, motpart, type NsKontrakt, type NsSak } from "../lib/ns";
import { firma, orgnrVis } from "../lib/profil";
import {
  KONTROLL_DAGER, endretEtterSending, regningHenvisning, regningMangler, regningStatus, regningSum, tilLinjer, usendteUker,
  type NyRegningsoppgave, type RegningLinje, type RegningUke, type Regningsoppgave,
} from "../lib/regning";
import { t2 } from "../lib/timer";
import { ukenr } from "../lib/ukestatus";
import { usePlanlegger } from "./Plan";

const kr = (n: number) => `kr ${Math.round(n).toLocaleString("nb-NO")}`;
const ukeTekst = (uke: string) => periode(uke, leggTil(uke, 6));
const felt = (n: number | null) => (n == null ? "" : String(n).replace(".", ","));

export function RegningDel({ k, s }: { k: NsKontrakt; s: NsSak }) {
  const { d, idag, kjor } = useApp();
  const planlegger = usePlanlegger();
  if (!planlegger) return s.regning ? (
    <section className="panel">
      <h2 style={{ margin: 0 }}>Arbeidet gjøres på regning</h2>
      <p className="small" style={{ margin: 0 }}>{mot("Før timene på denne saken hver dag, og skriv hva du gjorde. Byggherren får en oppgave hver uke.", k.standard)}</p>
    </section>
  ) : null;
  const settRegning = (regning: boolean) =>
    kjor(() => api.lagreNsSak({ id: s.id, kontrakt_id: s.kontrakt_id, type: s.type, tittel: s.tittel, regning }).then(() => {}), regning ? "Saken går på regning" : "Saken går ikke lenger på regning");
  const oppgaver = (d.regningsoppgaver ?? []).filter((o) => o.sak_id === s.id);
  const sendte = oppgaver.filter((o) => o.sendt).sort((a, b) => b.uke.localeCompare(a.uke) || b.opprettet.localeCompare(a.opprettet));
  const uker = usendteUker(s.id, d.timer, oppgaver);
  const punkt = regningHenvisning(k.standard);
  const sumSendt = sendte.reduce((n, o) => n + (regningSum(o).sum ?? 0), 0);
  return (
    <section className="panel" id="regning">
      <h2 style={{ margin: 0 }}>Regningsarbeid</h2>
      <label className="row small" style={{ gap: 8, alignItems: "center" }}>
        <input type="checkbox" checked={!!s.regning} disabled={sendte.length > 0} onChange={(e) => void settRegning(e.target.checked)} />
        <span>Arbeidet på saken gjøres på regning</span></label>
      {s.regning && <>
        <p className="small muted" style={{ margin: 0 }}>{mot(`Send byggherren en oppgave hver uke. Byggherren har vanligvis ${KONTROLL_DAGER} dager på å kontrollere den. Uten ukeoppgaver kan dere få mindre betalt.`, k.standard)}{punkt && <> <span>{punkt}</span></>}</p>
        {uker.map((u) => <UkeUtkast key={u.uke} k={k} s={s} u={u} forrige={sendte[0]} ferdig={leggTil(u.uke, 7) <= idag} ekstra={sendte.some((o) => o.uke === u.uke)} />)}
        {!uker.length && <div className="empty">Alle timene på saken er sendt.</div>}
        {sendte.length > 0 && <>
          <h3 style={{ margin: "6px 0 0" }}>Sendte ukeoppgaver</h3>
          {sumSendt > 0 && <p className="small" style={{ margin: 0 }}><b>{kr(sumSendt)}</b> <span className="muted">sendt til nå, eks. mva</span></p>}
          <div className="list">{sendte.map((o) => <Sendt key={o.id} k={k} s={s} o={o} />)}</div>
        </>}
      </>}
    </section>
  );
}

function usePdf(k: NsKontrakt, s: NsSak) {
  const { d, idag, meg, kjor } = useApp();
  const [lager, setLager] = useState(false);
  const last = async (o: Pick<Regningsoppgave, "uke" | "linjer" | "materiell" | "timepris" | "paaslag" | "merknad">, foer?: () => Promise<void>) => {
    setLager(true);
    await kjor(async () => {
      await foer?.();
      const [{ lagRegningPdf }, { firmaLogo }] = await Promise.all([import("../lib/regningPdf"), import("../lib/pdfStil")]);
      const p = d.prosjekter.find((x) => x.id === k.prosjekt_id), f = firma(d.bedrift);
      const pdf = await lagRegningPdf({
        firma: f.navn, logo: await firmaLogo(d), drakt: d.drakt ?? null,
        bunn: [f.navn, f.orgnr && `Org.nr. ${orgnrVis(f.orgnr)}`, f.telefon && `Tlf. ${f.telefon}`].filter(Boolean).join("  ·  "),
        prosjekt: p?.navn ?? "", adresse: p?.adresse, motpart: motpart(k.standard), motpartNavn: [d.kunder.find((x) => x.id === p?.kunde_id)?.navn, k.bh_navn].filter(Boolean).join(", "),
        kontrakt: STANDARDER[k.standard].navn, sak: s, ukenr: ukenr(o.uke), periode: ukeTekst(o.uke), dato: langDato(idag), utarbeidetAv: meg.navn, o, dag: kortDato,
      });
      const u = URL.createObjectURL(new Blob([pdf as BlobPart], { type: "application/pdf" }));
      const a = document.createElement("a"); a.href = u; a.download = `Regningsarbeid uke ${ukenr(o.uke)} - sak ${s.nr}.pdf`; a.click();
      setTimeout(() => URL.revokeObjectURL(u), 60000);
    });
    setLager(false);
  };
  return { lager, last };
}

function Linjer({ linjer }: { linjer: RegningLinje[] }) {
  return <div className="list">{linjer.map((l) => (
    <div key={l.time_id} className="item"><div style={{ minWidth: 0 }}>
      <div className="t">{`${t2(l.timer)} t · ${l.navn}`}</div>
      <div className="s">{kortDato(l.dato)}{" · "}{l.beskrivelse || <b>Mangler beskrivelse</b>}</div>
    </div></div>
  ))}</div>;
}

function Summer({ o }: { o: Pick<Regningsoppgave, "linjer" | "materiell" | "timepris" | "paaslag"> }) {
  const x = regningSum(o);
  return (
    <div className="legend">
      <div><span className="label">Timer</span><span className="v">{t2(x.timer)}</span></div>
      {x.arbeid != null && <div><span className="label">Arbeid</span><span className="v">{kr(x.arbeid)}</span></div>}
      {x.materiell > 0 && <div><span className="label">Materiell med påslag</span><span className="v">{kr(x.materiell + x.paaslag)}</span></div>}
      {x.sum != null && <div><span className="label">Sum</span><span className="v">{kr(x.sum)}</span><span className="small muted">eks. mva</span></div>}
    </div>
  );
}

/** Én uke som ikke er sendt: timene leses rett fra timeføringen til oppgaven markeres som sendt */
function UkeUtkast({ k, s, u, forrige, ferdig, ekstra }: { k: NsKontrakt; s: NsSak; u: RegningUke; forrige?: Regningsoppgave; ferdig: boolean; ekstra: boolean }) {
  const { d, idag, kjor } = useApp();
  const navn = (id: string) => d.ansatte.find((a) => a.id === id)?.navn ?? "";
  const [aapen, setAapen] = useState(false);
  const fra = u.utkast ?? forrige;
  const [pris, setPris] = useState(() => felt(fra ? fra.timepris : timepris(d, Number(idag.slice(0, 4))) || null));
  const [paaslag, setPaaslag] = useState(() => felt(fra?.paaslag ?? 0));
  const [mat, setMat] = useState(() => (u.utkast?.materiell ?? []).map((m) => ({ tekst: m.tekst, belop: felt(m.belop) })));
  const [merknad, setMerknad] = useState(u.utkast?.merknad ?? "");
  const [til, setTil] = useState(k.bh_epost);
  const [sendtDato, setSendtDato] = useState(idag);
  const [feil, setFeil] = useState("");
  const pdf = usePdf(k, s);
  const linjer = tilLinjer(u.usendt, navn);
  const pr = lesTall(pris), pa = lesTall(paaslag);
  const materiell = mat.filter((m) => m.tekst.trim() || m.belop.trim()).map((m) => ({ tekst: m.tekst.trim(), belop: lesTall(m.belop) ?? NaN }));
  const o = { uke: u.uke, linjer, materiell, timepris: pr, paaslag: pa ?? 0, merknad: merknad.trim() };
  const gyldig = (): boolean => {
    const f = Number.isNaN(pr) ? "Timeprisen må være et tall (kroner eks. mva)." : Number.isNaN(pa) ? "Påslaget må være et tall (prosent)."
      : materiell.some((m) => !m.tekst || Number.isNaN(m.belop)) ? "Skriv både hva materiellet er og beløpet." : !linjer.length && !materiell.length ? "Oppgaven har verken timer eller materiell." : "";
    setFeil(f);
    return !f;
  };
  const rad = (): NyRegningsoppgave => ({ ...(u.utkast ? { id: u.utkast.id } : {}), sak_id: s.id, uke: u.uke, materiell, timepris: pr, paaslag: pa ?? 0, merknad: merknad.trim() });
  const lagre = () => gyldig() && void kjor(() => api.lagreRegning(rad()).then(() => {}), "Utkastet er lagret");
  // Utkastet lagres når PDF-en lages, så materiellet ikke går tapt før oppgaven markeres som sendt
  const last = () => gyldig() && void pdf.last(o, async () => { await api.lagreRegning(rad()); });
  const send = () => {
    if (!gyldig()) return;
    if (!sendtDato || sendtDato > idag || sendtDato < u.uke) { setFeil("Velg datoen oppgaven ble sendt."); return; }
    if (linjer.some((l) => l.dato > sendtDato)) { setFeil("Oppgaven har timer fra etter datoen den ble sendt."); return; }
    void kjor(() => api.lagreRegning({ ...rad(), linjer, sendt: sendtDato, sendt_til: til.trim() }).then(() => {}), "Ukeoppgaven er markert som sendt");
  };
  const mangler = regningMangler(linjer);
  const frist = leggTil(u.uke, 9);
  return (
    <div className={`item ${!ferdig ? "godkjent" : frist <= idag ? "avslatt" : "venter"}`}>
      <div style={{ minWidth: 0 }}>
        <div className="t">{ekstra ? `Uke ${ukenr(u.uke)} – timer ført etter sending` : `Uke ${ukenr(u.uke)}`}</div>
        <div className="s">{ukeTekst(u.uke)}{" · "}<span>{`${t2(linjer.reduce((n, l) => n + l.timer, 0))} t`}</span>{!ferdig && <>{" · "}<span>uka er ikke ferdig</span></>}</div>
      </div>
      <div className="acts"><button type="button" className={`btn sm${ferdig && !aapen ? " primary" : ""}`} aria-expanded={aapen} onClick={() => setAapen(!aapen)}>{aapen ? "Lukk" : "Lag ukeoppgaven"}</button></div>
      {aapen && (
        <div className="full" style={{ display: "flex", flexDirection: "column", gap: 10, minWidth: 0, maxWidth: "100%" }}>
          <Linjer linjer={linjer} />
          {mangler.map((m) => <p key={m} className="small feil" style={{ margin: 0 }}>{m} <span>Rett det i timeføringen før du sender, ellers kan byggherren protestere.</span></p>)}
          <b className="small">Materiell og andre kostnader</b>
          {mat.map((m, i) => (
            <div key={i} className="row" style={{ alignItems: "end", flexWrap: "nowrap" }}>
              <label className="field" style={{ flex: 1, minWidth: 0 }}><span className="label">Hva</span>
                <input type="text" value={m.tekst} onChange={(e) => setMat(mat.map((x, n) => (n === i ? { ...x, tekst: e.target.value } : x)))} placeholder="F.eks. Lekter 36x48, 40 m" /></label>
              <label className="field" style={{ flex: "0 0 104px", minWidth: 0 }}><span className="label">Kr eks. mva</span>
                <input type="text" inputMode="decimal" value={m.belop} onChange={(e) => setMat(mat.map((x, n) => (n === i ? { ...x, belop: e.target.value } : x)))} /></label>
              <button type="button" className="btn sm no" aria-label="Fjern linjen" onClick={() => setMat(mat.filter((_, n) => n !== i))}>×</button>
            </div>
          ))}
          <div><button type="button" className="btn sm" onClick={() => setMat([...mat, { tekst: "", belop: "" }])}>+ Legg til materiell</button></div>
          <div className="row">
            <label className="field"><span className="label">Timepris eks. mva</span>
              <input type="text" inputMode="decimal" value={pris} onChange={(e) => setPris(e.target.value)} placeholder="Tomt = bare timer" /></label>
            <label className="field"><span className="label">Påslag på materiell (%)</span>
              <input type="text" inputMode="decimal" value={paaslag} onChange={(e) => setPaaslag(e.target.value)} /></label>
          </div>
          <label className="field"><span className="label">{mot("Merknad til byggherren (valgfritt)", k.standard)}</span>
            <textarea rows={2} value={merknad} onChange={(e) => setMerknad(e.target.value)} /></label>
          {!Number.isNaN(pr) && !Number.isNaN(pa) && materiell.every((m) => !Number.isNaN(m.belop)) && <Summer o={o} />}
          {feil && <p className="small feil" style={{ margin: 0 }}>{feil}</p>}
          <div className="row">
            <button type="button" className="btn sm primary" disabled={pdf.lager} onClick={last}>{pdf.lager ? "Lager PDF …" : "Last ned PDF"}</button>
            <button type="button" className="btn sm" onClick={lagre}>Lagre utkast</button>
            {u.utkast && <button type="button" className="btn sm no" onClick={() => void kjor(() => api.slettRegning(u.utkast!.id), "Utkastet er slettet")}>Slett utkastet</button>}
          </div>
          <div className="row" style={{ alignItems: "end" }}>
            <label className="field"><span className="label">Sendt til</span><input type="text" value={til} onChange={(e) => setTil(e.target.value)} /></label>
            <label className="field"><span className="label">Sendt dato</span><input type="date" value={sendtDato} max={idag} onChange={(e) => setSendtDato(e.target.value)} /></label>
            <button type="button" className="btn sm" onClick={send}>Marker som sendt</button>
          </div>
          <p className="small muted" style={{ margin: 0 }}>Appen sender ikke selv. Last ned PDF-en, send den slik kontrakten krever, og marker den som sendt. Da låses timene på oppgaven.</p>
        </div>
      )}
    </div>
  );
}

function Sendt({ k, s, o }: { k: NsKontrakt; s: NsSak; o: Regningsoppgave }) {
  const { d, idag, kjor } = useApp();
  const [aapen, setAapen] = useState(false);
  const [svar, setSvar] = useState<"godkjent" | "innsigelse" | null>(null);
  const [dato, setDato] = useState(idag);
  const [tekst, setTekst] = useState("");
  const pdf = usePdf(k, s);
  const st = regningStatus(o, idag), sum = regningSum(o), endret = endretEtterSending(o, d.timer);
  const lagre = (x: Partial<Regningsoppgave>, ok: string) => kjor(() => api.lagreRegning({ id: o.id, sak_id: o.sak_id, uke: o.uke, ...x }).then(() => {}), ok);
  const lagreSvar = async (e: React.FormEvent) => {
    e.preventDefault();
    if (!svar || !dato || dato > idag || dato < o.sendt! || (svar === "innsigelse" && !tekst.trim())) return;
    if (await lagre({ svar, svar_dato: dato, svar_tekst: tekst.trim(), avklart: null }, "Svaret er registrert")) setSvar(null);
  };
  return (
    <div className={`item ${st.chip === "demo" ? "godkjent" : st.chip}`}>
      <div style={{ minWidth: 0 }}>
        <div className="t">{`Uke ${ukenr(o.uke)}`}</div>
        <div className="s"><span>{`${t2(sum.timer)} t`}</span>{sum.sum != null && <>{" · "}<span>{kr(sum.sum)}</span></>}{" · "}<span>{`sendt ${kortDato(o.sendt!)}`}</span>{st.frist && st.slag === "venter" && <>{" · "}<span>{`frist for kontroll ${kortDato(st.frist)}`}</span></>}</div>
        {o.svar && <div className="s"><span>{`${o.svar === "godkjent" ? "Godkjent" : "Innsigelse"} ${kortDato(o.svar_dato!)}`}</span>{o.svar_tekst && <>: {o.svar_tekst}</>}</div>}
        {endret > 0 && <div className="s feil">{endret === 1 ? "1 timeføring er endret etter at oppgaven ble sendt." : `${endret} timeføringer er endret etter at oppgaven ble sendt.`}</div>}
      </div>
      <div className="acts"><span className={`chip ${st.chip}`}>{st.tekst}</span>
        <button type="button" className="btn sm" aria-expanded={aapen} onClick={() => setAapen(!aapen)}>{aapen ? "Lukk" : "Åpne"}</button></div>
      {aapen && (
        <div className="full" style={{ display: "flex", flexDirection: "column", gap: 10, minWidth: 0, maxWidth: "100%" }}>
          <Linjer linjer={o.linjer} />
          {o.materiell.length > 0 && <div className="list">{o.materiell.map((m, i) => <div key={i} className="item"><div className="t">{m.tekst}</div><span className="small">{kr(m.belop)}</span></div>)}</div>}
          <Summer o={o} />
          {st.slag === "stille" && <p className="small muted" style={{ margin: 0 }}>{mot("Byggherren har ikke innvendt noe innen fristen. Da legges oppgaven vanligvis til grunn, men det finnes unntak.", k.standard)}</p>}
          <div className="row">
            <button type="button" className="btn sm" disabled={pdf.lager} onClick={() => void pdf.last(o)}>{pdf.lager ? "Lager PDF …" : "Last ned PDF"}</button>
            {!svar && o.svar !== "godkjent" && <button type="button" className="btn sm" onClick={() => setSvar("godkjent")}>Registrer godkjenning</button>}
            {!svar && !o.svar && <button type="button" className="btn sm" onClick={() => setSvar("innsigelse")}>Registrer innsigelse</button>}
            {st.slag === "innsigelse" && <button type="button" className="btn sm primary" onClick={() => void lagre({ avklart: idag }, "Innsigelsen er merket som avklart")}>Besvart eller avklart</button>}
          </div>
          {svar && (
            <form onSubmit={lagreSvar} className="row" style={{ alignItems: "end" }}>
              <label className="field"><span className="label">Dato</span><input type="date" value={dato} min={o.sendt!} max={idag} onChange={(e) => setDato(e.target.value)} /></label>
              <label className="field" style={{ flex: "1 1 200px" }}><span className="label">{svar === "godkjent" ? "Hvem godkjente, og hvor står det?" : "Hva innvendes?"}</span>
                <input type="text" value={tekst} onChange={(e) => setTekst(e.target.value)} placeholder={svar === "godkjent" ? "F.eks. Eva Lie, e-post" : "F.eks. Bare én mann var til stede onsdag"} /></label>
              <button className="btn sm primary" disabled={svar === "innsigelse" && !tekst.trim()}>Lagre svaret</button>
              <button type="button" className="btn sm" onClick={() => setSvar(null)}>Avbryt</button>
            </form>
          )}
        </div>
      )}
    </div>
  );
}
