// ByggLogg Kontrakt: siden for én NS-sak.
// Historikk (meldt, varsler sendt og mottatt, svar), oppfølging (status, ansvarlig, beløp, dager) og varslene på saken.
// «Marker som sendt» låser varselet: et sendt varsel kan ikke endres eller slettes (bevis), bare få svar.
// Nytt varsel, krav eller forbehold fylles ut fra saken (malene i ns.ts), og kan lastes ned som PDF-brev med firmalogo.
// Selve e-postsendingen fra appen venter på Ståle. Appen avgjør ingen juridiske spørsmål.
import { useState } from "react";
import { useApp } from "../App";
import { api } from "../lib/api";
import { kortDato, langDato } from "../lib/ferie";
import { lokalDato } from "../lib/dag";
import {
  INN_TYPER, NIVA_CHIP, STANDARDER, NIVA_TEKST, SAKTYPER, SAK_CHIP, SAK_STATUS, UT_TYPER, VARSELTYPER,
  brevDato, brevFilnavn, brevOverskrift, epostHolder, frister, fraSakSkjema, historikk, markerSendt, punkt, tidFraDato, tilSakSkjema, varselUtkast,
  type NsKontrakt, type NsSak, type NsVarsel, type SakSkjema, type SakStatus, type UtkastGrunnlag, type VarselType,
  mot,
} from "../lib/ns";
import { logoSomPng } from "../lib/drakt";
import { firma, orgnrVis } from "../lib/profil";
import type { Data } from "../lib/ferie";
import { usePlanlegger } from "./Plan";
import { Bilder } from "./Bilder";
import { SakTillegg } from "./Endringsregister";
import { SakTimer } from "./SakTimer";
import { RegningDel } from "./Regning";
import { regningFrister } from "../lib/regning";

const kr = (n: number) => `kr ${n.toLocaleString("nb-NO")}`;
const klokke = (iso: string) => new Date(iso).toLocaleTimeString("nb-NO", { hour: "2-digit", minute: "2-digit" });
const prosjektNavn = (d: Data, k: NsKontrakt) => d.prosjekter.find((p) => p.id === k.prosjekt_id)?.navn ?? "";

/** Det malene trenger fra saken. «Varslet» = første varsel vi har sendt på saken. */
function grunnlag(d: Data, k: NsKontrakt, s: NsSak): UtkastGrunnlag {
  const forste = (d.nsVarsler ?? []).filter((v) => v.sak_id === s.id && v.retning === "ut" && v.type === "varsel" && v.sendt).map((v) => v.sendt!).sort()[0];
  return {
    standard: k.standard, prosjekt: prosjektNavn(d, k), oppdaget: brevDato(lokalDato(s.oppdaget)),
    tittel: s.tittel, beskrivelse: s.beskrivelse, type: s.type, belop: s.belop, dager: s.dager,
    varslet: forste ? brevDato(lokalDato(forste)) : null,
  };
}

export function SakSide({ k, s, tilbake }: { k: NsKontrakt; s: NsSak; tilbake: () => void }) {
  const { d, idag } = useApp();
  const planlegger = usePlanlegger();
  const navn = (id: string | null) => (id ? d.ansatte.find((a) => a.id === id)?.navn ?? "" : "");
  const varsler = (d.nsVarsler ?? []).filter((v) => v.sak_id === s.id);
  const pkt = punkt(k.standard, s.type);
  const fristene = frister({ ...k, sluttoppstilling_sendt: idag }, [s], varsler, [], idag, [], planlegger ? regningFrister({ saker: [s], timer: d.timer, oppgaver: d.regningsoppgaver ?? [] }, idag) : []);
  const hist = historikk(s, varsler, navn).map((h) => ({ ...h, hva: mot(h.hva, k.standard) }));
  const bilder = d.bilder.filter((b) => b.sak_id === s.id);
  return (
    <>
      <div><button type="button" className="linkbtn small" onClick={tilbake}>← Alle saker</button></div>
      <section className="panel">
        <div className="cal-head">
          <h2 style={{ margin: 0 }}>Sak {s.nr}: {s.tittel}</h2>
          <span className={`chip ${SAK_CHIP[s.status]}`}>{SAK_STATUS[s.status]}</span>
        </div>
        <div className="small" style={{ display: "flex", flexDirection: "column", gap: 4 }}>
          <span>{mot(SAKTYPER[s.type].navn, k.standard)}{pkt ? ` · gjelder NS ${k.standard} ${pkt}` : ` · punkt i NS ${k.standard} er ikke kontrollert ennå`}</span>
          <span>Oppdaget {langDato(lokalDato(s.oppdaget))}{navn(s.meldt_av) ? ` · meldt av ${navn(s.meldt_av)}` : ""} · ansvarlig {navn(s.ansvarlig_id) || "ikke valgt"}</span>
          {((s.belop != null && planlegger) || s.dager != null) && (
            <span>{[s.belop != null && planlegger ? `${kr(s.belop)} eks. mva` : "", s.dager != null ? `${s.dager} dager fristforlengelse` : ""].filter(Boolean).join(" · ")}</span>
          )}
        </div>
        {s.beskrivelse && <p className="small" style={{ margin: 0, whiteSpace: "pre-wrap" }}>{s.beskrivelse}</p>}
        {bilder.length > 0 && <Bilder bilder={bilder} til={{ prosjekt_id: s.prosjekt_id, sak_id: s.id }} />}
        {fristene.length > 0 && (
          <div className="list">
            {fristene.map((f) => (
              <div key={f.hva} className={`item ${f.niva === "over" || f.niva === "idag" ? "avslatt" : f.niva === "snart" ? "venter" : "godkjent"}`}>
                <div style={{ minWidth: 0 }}>
                  <div className="t">{f.hva}</div>
                  <div className="s">{langDato(f.dato)}{f.preklusiv ? " · kravet kan gå tapt hvis fristen ikke holdes" : ""}</div>
                </div>
                <div className="acts">{NIVA_TEKST[f.niva] && <span className={`chip ${NIVA_CHIP[f.niva]}`}>{NIVA_TEKST[f.niva]}</span>}</div>
              </div>
            ))}
          </div>
        )}
      </section>
      {planlegger && <Oppfolging key={`${s.status}|${s.ansvarlig_id}|${s.belop}|${s.dager}`} s={s} />}
      <RegningDel k={k} s={s} />
      <SakTimer k={k} s={s} />
      {planlegger && <Varsler k={k} s={s} varsler={varsler} />}
      {planlegger && <SakTillegg k={k} sakId={s.id} />}
      <section className="panel">
        <h2 style={{ margin: 0 }}>Historikk</h2>
        <div className="list">
          {hist.map((h, i) => (
            <div key={`${h.tid}${i}`} className="item">
              <div style={{ minWidth: 0 }}>
                <div className="t">{h.hva}</div>
                <div className="s">{kortDato(lokalDato(h.tid))} kl. {klokke(h.tid)}</div>
              </div>
              {h.detalj && <p className="small full" style={{ margin: 0, whiteSpace: "pre-wrap" }}>{h.detalj}</p>}
            </div>
          ))}
        </div>
      </section>
    </>
  );
}

// ------------------------------------------------------------ Oppfølging (leder og prosjektleder)

function Oppfolging({ s }: { s: NsSak }) {
  const { d, kjor } = useApp();
  const [f, setF] = useState<SakSkjema>(() => tilSakSkjema(s));
  const [feil, setFeil] = useState("");
  const sett = <K extends keyof SakSkjema>(n: K, v: SakSkjema[K]) => setF((x) => ({ ...x, [n]: v }));
  const aktuelle = d.ansatte.filter((a) => a.aktiv || a.id === s.ansvarlig_id);
  const lagre = async (e: React.FormEvent) => {
    e.preventDefault();
    const r = fraSakSkjema(f);
    if ("feil" in r) { setFeil(r.feil); return; }
    setFeil("");
    await kjor(() => api.lagreNsSak({ id: s.id, kontrakt_id: s.kontrakt_id, type: s.type, tittel: s.tittel, ...r.ok }).then(() => {}), "Saken er lagret");
  };
  return (
    <form className="panel" onSubmit={lagre}>
      <h2 style={{ margin: 0 }}>Oppfølging</h2>
      <div className="row">
        <label className="field"><span className="label">Status</span>
          <select value={f.status} onChange={(e) => sett("status", e.target.value as SakStatus)}>
            {(Object.keys(SAK_STATUS) as SakStatus[]).map((x) => <option key={x} value={x}>{SAK_STATUS[x]}</option>)}
          </select></label>
        <label className="field"><span className="label">Ansvarlig</span>
          <select value={f.ansvarlig_id} onChange={(e) => sett("ansvarlig_id", e.target.value)}>
            <option value="">Ikke valgt</option>
            {aktuelle.map((a) => <option key={a.id} value={a.id}>{a.navn}</option>)}
          </select></label>
      </div>
      <div className="row">
        <label className="field"><span className="label">Krav i kroner eks. mva</span>
          <input type="text" inputMode="decimal" value={f.belop} onChange={(e) => sett("belop", e.target.value)} placeholder="F.eks. 24 500" /></label>
        <label className="field"><span className="label">Fristforlengelse (dager)</span>
          <input type="text" inputMode="numeric" value={f.dager} onChange={(e) => sett("dager", e.target.value)} /></label>
      </div>
      <p className="small muted" style={{ margin: 0 }}>Status flyttes av seg selv når du markerer et varsel eller krav som sendt. Sett «Avklart», «Avvist» eller «Lukket» når saken er ferdig.</p>
      {feil && <p className="small feil" style={{ margin: 0 }}>{feil}</p>}
      <div><button className="btn primary sm">Lagre</button></div>
    </form>
  );
}

// ------------------------------------------------------------ Varslene på saken

function Varsler({ k, s, varsler }: { k: NsKontrakt; s: NsSak; varsler: NsVarsel[] }) {
  const { kjor, idag } = useApp();
  const [ny, setNy] = useState<"ut" | "inn" | null>(null);
  const liste = [...varsler].sort((a, b) => (b.sendt ?? b.opprettet).localeCompare(a.sendt ?? a.opprettet));
  return (
    <section className="panel">
      <div className="cal-head">
        <h2 style={{ margin: 0 }}>Varsler</h2>
        {!ny && (
          <div className="row" style={{ gap: 6 }}>
            <button type="button" className="btn primary sm" onClick={() => setNy("ut")}>Nytt varsel</button>
            <button type="button" className="btn sm" onClick={() => setNy("inn")}>{mot("Registrer fra byggherren", k.standard)}</button>
          </div>
        )}
      </div>
      {!epostHolder(k.standard, k.epost_skriftlig) && <p className="small muted" style={{ margin: 0 }}>Det er ikke registrert at e-post gjelder som skriftlig på dette prosjektet. Send varselet slik kontrakten krever, og marker det som sendt her.</p>}
      {k.bh_skjema && <p className="small muted" style={{ margin: 0 }}>{mot("Byggherren krever egne skjema for varsler.", k.standard)}</p>}
      {ny === "ut" && <NyttUt k={k} s={s} lukk={() => setNy(null)} />}
      {ny === "inn" && <NyttInn k={k} s={s} idag={idag} lukk={() => setNy(null)} />}
      {liste.length ? (
        <div className="list">
          {liste.map((v) => <VarselRad key={v.id} k={k} s={s} v={v} slett={() => kjor(() => api.slettNsVarsel(v.id), "Utkastet er slettet")} />)}
        </div>
      ) : !ny && <div className="empty">Ingen varsler på saken ennå.</div>}
    </section>
  );
}

function NyttUt({ k, s, lukk }: { k: NsKontrakt; s: NsSak; lukk: () => void }) {
  const { d, kjor } = useApp();
  const g = grunnlag(d, k, s);
  const [type, setType] = useState<VarselType>(s.status === "ny" ? "varsel" : "krav");
  const [tekst, setTekst] = useState(() => varselUtkast(s.status === "ny" ? "varsel" : "krav", g));
  // Bytter du type før du har rettet i teksten, byttes malen også
  const byttType = (t: VarselType) => { if (tekst === varselUtkast(type, g)) setTekst(varselUtkast(t, g)); setType(t); };
  const lagre = async (e: React.FormEvent) => {
    e.preventDefault();
    if (await kjor(() => api.lagreNsVarsel({ sak_id: s.id, retning: "ut", type, tekst: tekst.trim(), sendt_til: k.bh_epost }).then(() => {}), "Utkastet er lagret")) lukk();
  };
  return (
    <form onSubmit={lagre} style={{ display: "flex", flexDirection: "column", gap: 8 }}>
      <label className="field"><span className="label">Hva sender du?</span>
        <select value={type} onChange={(e) => byttType(e.target.value as VarselType)}>
          {UT_TYPER.map((t) => <option key={t} value={t}>{VARSELTYPER[t]}</option>)}
        </select></label>
      <label className="field"><span className="label">Tekst</span>
        <textarea rows={10} value={tekst} onChange={(e) => setTekst(e.target.value)} /></label>
      <p className="small muted" style={{ margin: 0 }}>{mot(type === "krav"
        ? "Teksten er fylt ut fra saken. Les den, rett det som trengs (beløp og dager), og lagre som utkast. Last ned PDF eller kopier teksten, send til byggherren, og marker det som sendt her etterpå."
        : "Teksten er fylt ut fra saken. Les den, rett det som trengs, og lagre som utkast. Last ned PDF eller kopier teksten, send til byggherren, og marker det som sendt her etterpå.", k.standard)}</p>
      <div className="row">
        <button className="btn primary sm" disabled={!tekst.trim()}>Lagre utkast</button>
        <button type="button" className="btn sm" onClick={lukk}>Avbryt</button>
      </div>
    </form>
  );
}

function NyttInn({ k, s, idag, lukk }: { k: NsKontrakt; s: NsSak; idag: string; lukk: () => void }) {
  const { kjor } = useApp();
  const [type, setType] = useState<VarselType>("svar");
  const [tekst, setTekst] = useState("");
  const [dato, setDato] = useState(idag);
  const lagre = async (e: React.FormEvent) => {
    e.preventDefault();
    if (!tekst.trim() || !dato || dato > idag) return;
    if (await kjor(() => api.lagreNsVarsel({ sak_id: s.id, retning: "inn", type, tekst: tekst.trim(), sendt: tidFraDato(dato, idag) }).then(() => {}), "Registrert på saken")) lukk();
  };
  return (
    <form onSubmit={lagre} style={{ display: "flex", flexDirection: "column", gap: 8 }}>
      <div className="row">
        <label className="field"><span className="label">{mot("Hva har byggherren sendt?", k.standard)}</span>
          <select value={type} onChange={(e) => setType(e.target.value as VarselType)}>
            {INN_TYPER.map((t) => <option key={t} value={t}>{t === "varsel" ? "Endringsordre eller pålegg" : VARSELTYPER[t]}</option>)}
          </select></label>
        <label className="field"><span className="label">Mottatt</span>
          <input type="date" value={dato} max={idag} onChange={(e) => setDato(e.target.value)} /></label>
      </div>
      <label className="field"><span className="label">Tekst (lim inn eller skriv kort hva det står)</span>
        <textarea rows={4} value={tekst} onChange={(e) => setTekst(e.target.value)} /></label>
      <div className="row">
        <button className="btn primary sm" disabled={!tekst.trim() || !dato || dato > idag}>Registrer</button>
        <button type="button" className="btn sm" onClick={lukk}>Avbryt</button>
      </div>
    </form>
  );
}

function VarselRad({ k, s, v, slett }: { k: NsKontrakt; s: NsSak; v: NsVarsel; slett: () => void }) {
  const { d, kjor, idag, meg } = useApp();
  const [lager, setLager] = useState(false);
  const [modus, setModus] = useState<"" | "endre" | "sendt" | "svar">("");
  const [tekst, setTekst] = useState(v.tekst);
  const [til, setTil] = useState(v.sendt_til || k.bh_epost);
  const [dato, setDato] = useState(idag);
  const [svar, setSvar] = useState(v.svar);
  const [feil, setFeil] = useState("");
  const utkast = !v.sendt;
  const tittel = mot(v.retning === "ut" ? `${VARSELTYPER[v.type]} til byggherren` : `${v.type === "varsel" ? "Endringsordre eller pålegg" : VARSELTYPER[v.type]} fra byggherren`, k.standard);
  const status = v.retning === "inn" ? `Mottatt ${kortDato(lokalDato(v.sendt ?? v.opprettet))}`
    : utkast ? "Utkast – ikke sendt" : `Sendt ${kortDato(lokalDato(v.sendt!))}${v.sendt_til ? ` til ${v.sendt_til}` : ""}${v.lest ? " · lest" : ""}`;

  const lagreUtkast = () => kjor(() => api.lagreNsVarsel({ id: v.id, sak_id: v.sak_id, retning: v.retning, type: v.type, tekst: tekst.trim() }).then(() => {}), "Utkastet er lagret").then((ok) => ok && setModus(""));
  const send = async () => {
    const r = markerSendt({ tekst, sendt_til: til, dato }, idag);
    if ("feil" in r) { setFeil(r.feil); return; }
    setFeil("");
    if (await kjor(() => api.lagreNsVarsel({ id: v.id, sak_id: v.sak_id, retning: v.retning, type: v.type, ...r.ok }).then(() => {}), "Markert som sendt")) setModus("");
  };
  const lastNed = async () => {
    setLager(true);
    await kjor(async () => {
      const { lagVarselBrev } = await import("../lib/varselBrev");
      const logoKilde = d.logoMork ?? d.logo ?? null;
      const logoPng = logoKilde ? await logoSomPng(logoKilde) : null;
      const forfatter = d.ansatte.find((a) => a.id === v.opprettet_av) ?? meg;
      const dato = v.sendt ? lokalDato(v.sendt) : idag;
      const pdf = await lagVarselBrev({
        firma: (() => { const f = firma(d.bedrift); return { navn: f.navn, linje: f.beskrivelse, adresse: f.adresseLinje, orgnr: orgnrVis(f.orgnr), tlf: f.telefon }; })(),
        logo: logoPng ? { png: logoPng, plate: !d.logoMork } : null, drakt: d.drakt ?? null,
        mottaker: { rolle: STANDARDER[k.standard].rolle === "under" ? "Hovedentreprenørens representant" : undefined, navn: k.bh_navn, epost: v.sendt_til && v.sendt_til.includes("@") ? v.sendt_til : k.bh_epost },
        dato: brevDato(dato),
        vedr: `${prosjektNavn(d, k)} – sak ${s.nr}: ${s.tittel}`,
        overskrift: brevOverskrift(v.type, k.standard, s.type),
        tekst: (modus === "endre" ? tekst : v.tekst).trim(),
        avsender: { navn: forfatter.navn, epost: forfatter.epost },
        utkast: !v.sendt,
        sendt: v.sendt ? `Sendt ${brevDato(lokalDato(v.sendt))}${v.sendt_til ? ` til ${v.sendt_til}` : ""}.` : undefined,
      });
      const u = URL.createObjectURL(new Blob([pdf as BlobPart], { type: "application/pdf" }));
      const a = document.createElement("a"); a.href = u; a.download = brevFilnavn(v.type, s.nr, prosjektNavn(d, k), dato); a.click();
      setTimeout(() => URL.revokeObjectURL(u), 10000);
    });
    setLager(false);
  };
  const lagreSvar = async () => {
    if (!svar.trim()) return;
    if (await kjor(() => api.lagreNsVarsel({ id: v.id, sak_id: v.sak_id, retning: v.retning, type: v.type, svar: svar.trim(), svar_tid: v.svar_tid ?? new Date().toISOString() }).then(() => {}), "Svaret er registrert")) setModus("");
  };

  return (
    <div className={`item ${utkast && v.retning === "ut" ? "venter" : "godkjent"}`}>
      <div style={{ minWidth: 0 }}>
        <div className="t">{tittel}</div>
        <div className="s">{status}</div>
      </div>
      <div className="acts">
        {utkast && v.retning === "ut" && !modus && <>
          <button className="btn sm" onClick={() => setModus("endre")}>Endre</button>
          <button className="btn primary sm" onClick={() => setModus("sendt")}>Marker som sendt</button>
        </>}
        {v.retning === "ut" && modus !== "endre" && <button className="btn sm" disabled={lager} onClick={lastNed}>{lager ? "Lager PDF …" : "Last ned PDF"}</button>}
        {!utkast && !v.svar_tid && !modus && <button className="btn sm" onClick={() => setModus("svar")}>{v.retning === "ut" ? "Registrer svar" : "Registrer vårt svar"}</button>}
      </div>
      {modus === "endre" ? (
        <div className="full" style={{ display: "flex", flexDirection: "column", gap: 8 }}>
          <textarea rows={5} value={tekst} onChange={(e) => setTekst(e.target.value)} />
          <div className="row">
            <button className="btn primary sm" onClick={lagreUtkast} disabled={!tekst.trim()}>Lagre utkast</button>
            <button className="btn sm" onClick={() => { setTekst(v.tekst); setModus(""); }}>Avbryt</button>
            <button className="btn sm no" onClick={slett}>Slett utkastet</button>
          </div>
        </div>
      ) : v.tekst && <p className="small full" style={{ margin: 0, whiteSpace: "pre-wrap" }}>{v.tekst}</p>}
      {modus === "sendt" && (
        <div className="full" style={{ display: "flex", flexDirection: "column", gap: 8 }}>
          <div className="row">
            <label className="field"><span className="label">Sendt til (eller hvordan)</span>
              <input type="text" value={til} onChange={(e) => setTil(e.target.value)} placeholder="E-post, eller f.eks. «Byggemøte 12. nov., referat pkt. 4»" /></label>
            <label className="field"><span className="label">Dato</span>
              <input type="date" value={dato} max={idag} onChange={(e) => setDato(e.target.value)} /></label>
          </div>
          <p className="small muted" style={{ margin: 0 }}>Teksten over lagres slik den står, og kan ikke endres etterpå. Sjekk at den er lik det som ble sendt.</p>
          {feil && <p className="small feil" style={{ margin: 0 }}>{feil}</p>}
          <div className="row">
            <button className="btn primary sm" onClick={send}>Marker som sendt</button>
            <button className="btn sm" onClick={() => { setFeil(""); setModus(""); }}>Avbryt</button>
          </div>
        </div>
      )}
      {v.svar_tid && <p className="small full" style={{ margin: 0, whiteSpace: "pre-wrap" }}><b>{v.retning === "ut" ? "Svar" : "Vårt svar"} {kortDato(lokalDato(v.svar_tid))}:</b> {v.svar}</p>}
      {modus === "svar" && (
        <div className="full" style={{ display: "flex", flexDirection: "column", gap: 8 }}>
          <textarea rows={3} value={svar} onChange={(e) => setSvar(e.target.value)} placeholder={v.retning === "ut" ? mot("Hva svarte byggherren? F.eks. «Godkjent på byggemøte 19. nov.»", k.standard) : "Hva svarte vi?"} />
          <div className="row">
            <button className="btn primary sm" onClick={lagreSvar} disabled={!svar.trim()}>Lagre svaret</button>
            <button className="btn sm" onClick={() => setModus("")}>Avbryt</button>
          </div>
        </div>
      )}
    </div>
  );
}
