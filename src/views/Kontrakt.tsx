// ByggLogg Kontrakt: siden «Kontrakt» på prosjektet. Øverst: «Gjør dette nå» (gjorNaa.ts).
// Kontraktskortet (standard, byggherrens representant, frister i kontrakten), fristlisten fra fristmotoren
// og sakene på prosjektet. Appen holder orden på frister og varsler – den avgjør ingen juridiske spørsmål.
import { useEffect, useState } from "react";
import { harVisma } from "../lib/visma";
import { useApp } from "../App";
import { api } from "../lib/api";
import { kortDato, langDato } from "../lib/ferie";
import { lokalDato } from "../lib/dag";
import {
  FRISTTYPER, NIVA_CHIP, NIVA_TEKST, SAKTYPER, SAK_CHIP, SAK_STATUS, STANDARDER,
  epostHolder, frister, fraSkjema, punkt, sorterSaker, tilSkjema,
  type FristType, type KontraktSkjema, type NsKontrakt, type Standard,
  mot,
} from "../lib/ns";
import type { Prosjekt } from "../lib/timer";
import { usePlanlegger } from "./Plan";
import { MeldHendelse } from "./MeldHendelse";
import { Bilder } from "./Bilder";
import { SakSide } from "./NsSak";
import { Endringsregister } from "./Endringsregister";
import { KontraktOkonomiDel, okonomiFor } from "./KontraktOkonomi";
import { KravForslagDel } from "./KravForslag";
import { kravForslag } from "../lib/kravForslag";
import { regningFrister } from "../lib/regning";
import { ueFrister } from "../lib/uekrav";
import { gjorNaa, naarTekst, type Gjoremal } from "../lib/gjorNaa";
import { SluttoppgjorDel } from "./Sluttoppgjor";
import { ByggemoterDel } from "./Byggemoter";
import { UnderentreprenorDel } from "./Underentreprenorer";

const kr = (n: number) => `kr ${n.toLocaleString("nb-NO")}`;
/** Frister utenfor fristmotoren: ukeoppgaver på regningsarbeid og krav fra underentreprenører (bare leder og prosjektleder får dem) */
const egneFor = (d: ReturnType<typeof useApp>["d"], kontraktId: string, idag: string) =>
  [...regningFrister({ saker: (d.nsSaker ?? []).filter((s) => s.kontrakt_id === kontraktId), timer: d.timer, oppgaver: d.regningsoppgaver ?? [] }, idag),
    ...ueFrister((d.kontrakter ?? []).filter((k) => k.id === kontraktId), d.ueKrav ?? [])];
const moterFor = (d: ReturnType<typeof useApp>["d"], kontraktId: string) => (d.byggemoter ?? []).filter((m) => m.kontrakt_id === kontraktId);

/** Antall frister som er passert, i dag eller snart – tallet på fanen */
export function presserendeFrister(d: ReturnType<typeof useApp>["d"], prosjektId: string, idag: string, planlegger = true): number {
  const k = (d.kontrakter ?? []).find((x) => x.prosjekt_id === prosjektId);
  if (!k) return 0;
  const saker = (d.nsSaker ?? []).filter((s) => s.kontrakt_id === k.id);
  return frister(k, saker, d.nsVarsler ?? [], (d.kontraktFrister ?? []).filter((f) => f.kontrakt_id === k.id), idag, moterFor(d, k.id), planlegger ? egneFor(d, k.id, idag) : []).filter((f) => f.niva !== "ok").length;
}

export function KontraktDel({ p, tilbake }: { p: Prosjekt; tilbake: () => void }) {
  const { d, idag } = useApp();
  const planlegger = usePlanlegger();
  const [fane, setFane] = useState<KontraktFane>("folg");
  const k = (d.kontrakter ?? []).find((x) => x.prosjekt_id === p.id);
  const [endre, setEndre] = useState(false);
  const [sakId, setSakId] = useState<string | null>(null);
  useEffect(() => { setEndre(false); setSakId(null); setFane("folg"); }, [p.id]);
  useEffect(() => { if (sakId) window.scrollTo(0, 0); }, [sakId]);
  const sak = k && sakId ? (d.nsSaker ?? []).find((s) => s.id === sakId && s.kontrakt_id === k.id) : undefined;

  const hode = (
    <>
      <div><button type="button" className="btn sm" onClick={tilbake}>‹ Tilbake til prosjektet</button></div>
      <section className="panel prosjekthode">
        <h2 style={{ margin: 0 }}>{p.visma_nr ? `${p.visma_nr} · ` : ""}{p.navn}</h2>
        <div className="small muted">{k ? STANDARDER[k.standard].navn : "NS-kontrakt"}</div>
      </section>
    </>
  );
  if (!k || endre) {
    if (!planlegger) return <>{hode}<section className="panel"><p className="muted" style={{ margin: 0 }}>Prosjektet har ingen NS-kontrakt registrert. Leder eller prosjektleder legger den inn.</p></section></>;
    return <>{hode}<KontraktSkjemaDel p={p} k={k} lukk={() => setEndre(false)} /></>;
  }
  if (sak) return <SakSide k={k} s={sak} tilbake={() => { setSakId(null); window.scrollTo(0, 0); }} />;
  // Snekkeren: det han skal bruke først (melde og se saker), kontrakten nederst
  if (!planlegger) return (
    <>
      {hode}
      <MeldHendelse prosjektId={p.id} />
      <Fristliste k={k} apne={setSakId} />
      <Saker k={k} apne={setSakId} />
      <Kontraktskort k={k} endre={() => setEndre(true)} />
    </>
  );
  const saker = (d.nsSaker ?? []).filter((s) => s.kontrakt_id === k.id);
  const liste = gjorNaa({
    standard: k.standard, saker,
    frister: frister(k, saker, d.nsVarsler ?? [], (d.kontraktFrister ?? []).filter((f) => f.kontrakt_id === k.id), idag, moterFor(d, k.id), egneFor(d, k.id, idag)),
    forslag: kravForslag(k, { dagbok: d.dagbok, avvik: d.avvik, timer: d.timer, saker: d.nsSaker ?? [], avvist: d.nsForslagAvvist ?? [] }, idag),
    signaler: okonomiFor(d, k, p, idag).signaler,
  }, idag);
  const gaTil = (m: Gjoremal["mal"]) => {
    if ("sak" in m) setSakId(m.sak);
    else if (m.fane === "forslag") document.getElementById("kan-gi-krav")?.scrollIntoView({ behavior: "smooth", block: "start" });
    else { setFane(m.fane); window.scrollTo(0, 0); }
  };
  return (
    <>
      {hode}
      <nav className="tabs undertabs kontrakt-faner" role="tablist" aria-label="Kontrakt">
        {(Object.keys(FANER) as KontraktFane[]).map((f) => (
          <button key={f} type="button" role="tab" aria-selected={fane === f} onClick={() => setFane(f)}>{FANER[f]}{f === "folg" && liste.length > 0 && <span className="badge">{liste.length}</span>}</button>
        ))}
      </nav>
      {fane === "folg" && <>
        <GjorNaa liste={liste} gaTil={gaTil} prosjektId={p.id} />
        <KravForslagDel k={k} apne={setSakId} />
        <Saker k={k} apne={setSakId} />
        <Fristliste k={k} apne={setSakId} bareSenere />
      </>}
      {fane === "okonomi" && <>
        <KontraktOkonomiDel k={k} p={p} apne={setSakId} />
        <Endringsregister k={k} apne={setSakId} />
        <SluttoppgjorDel k={k} p={p} apne={setSakId} />
      </>}
      {fane === "moter" && <ByggemoterDel k={k} apne={setSakId} />}
      {fane === "ue" && <UnderentreprenorDel k={k} apne={setSakId} />}
      {fane === "kontrakt" && <>
        <Kontraktskort k={k} endre={() => setEndre(true)} />
        <Kontraktsfrister k={k} />
      </>}
    </>
  );
}

type KontraktFane = "folg" | "okonomi" | "moter" | "ue" | "kontrakt";
const FANER: Record<KontraktFane, string> = { folg: "Gjør nå", okonomi: "Penger og prognose", moter: "Byggemøter", ue: "Underentreprenører", kontrakt: "Kontrakten" };

/** Så mange gjøremål vises før «Vis alle» */
const VIS_FORST = 5;

/** Det som haster, på vanlig norsk, med én knapp per linje */
function GjorNaa({ liste, gaTil, prosjektId }: { liste: Gjoremal[]; gaTil: (m: Gjoremal["mal"]) => void; prosjektId: string }) {
  const { idag } = useApp();
  const [alle, setAlle] = useState(false);
  const vis = alle ? liste : liste.slice(0, VIS_FORST);
  return (
    <section className="panel">
      <div className="cal-head">
        <h2 style={{ margin: 0 }}>Gjør dette nå</h2>
        <MeldHendelse liten prosjektId={prosjektId} />
      </div>
      {vis.length ? (
        <div className="list">
          {vis.map((g, i) => (
            <div key={g.id} className={`item ${g.niva === "snart" ? "venter" : "avslatt"}`}>
              <div style={{ minWidth: 0 }}>
                <div className="t">{g.tittel}</div>
                <div className="s">{g.hvorfor}</div>
                {g.dato && <div style={{ marginTop: 4 }}><span className={`chip ${NIVA_CHIP[g.niva]}`}>{naarTekst(g.dato, idag)}</span></div>}
              </div>
              <div className="acts"><button type="button" className={`btn sm${i === 0 ? " primary" : ""}`} onClick={() => gaTil(g.mal)}>{g.knapp}</button></div>
            </div>
          ))}
        </div>
      ) : <div className="empty">Ingenting haster på denne kontrakten.</div>}
      {liste.length > VIS_FORST && <div><button type="button" className="linkbtn small" onClick={() => setAlle(!alle)}>{alle ? "Vis færre" : `Vis alle (${liste.length})`}</button></div>}
    </section>
  );
}

// ------------------------------------------------------------ Kontraktskortet

function Kontraktskort({ k, endre }: { k: NsKontrakt; endre: () => void }) {
  const planlegger = usePlanlegger();
  const std = STANDARDER[k.standard];
  return (
    <section className="panel">
      <div className="cal-head">
        <h2 style={{ margin: 0 }}>{std.navn}</h2>
        {planlegger && <button className="btn sm" onClick={endre}>Endre kontrakten</button>}
      </div>
      <div className="legend">
        {planlegger && k.kontraktssum != null && <div><span className="label">Kontraktssum</span><span className="v">{kr(k.kontraktssum)}</span><span className="small muted">eks. mva</span></div>}
        <div><span className="label">Sluttfrist</span><span className="v">{k.sluttfrist ? kortDato(k.sluttfrist) : "–"}</span></div>
        {k.dagmulkt_promille != null && <div><span className="label">Dagmulkt</span><span className="v">{String(k.dagmulkt_promille).replace(".", ",")} ‰</span><span className="small muted">per dag</span></div>}
        <div><span className="label">Vår varslingsfrist</span><span className="v">{k.varsel_dager} dager</span></div>
        {k.overtakelse && <div><span className="label">Overtakelse</span><span className="v">{kortDato(k.overtakelse)}</span></div>}
      </div>
      <div className="small" style={{ display: "flex", flexDirection: "column", gap: 4 }}>
        <span>{std.rolle === "under" ? "Hovedentreprenørens representant" : "Byggherrens representant"}: {k.bh_navn ? <b>{k.bh_navn}</b> : <span className="muted">ikke registrert</span>}
          {k.bh_epost && <> · <a href={`mailto:${k.bh_epost}`}>{k.bh_epost}</a></>}
          {k.bh_telefon && <> · <a href={`tel:${k.bh_telefon.replace(/[^\d+]/g, "")}`}>{k.bh_telefon}</a></>}</span>
        {k.sikkerhet && <span>Sikkerhet: {k.sikkerhet}</span>}
        <span>{epostHolder(k.standard, k.epost_skriftlig) ? "E-post gjelder som skriftlig varsel på dette prosjektet." : "Det er ikke registrert at e-post gjelder som skriftlig. Sjekk kontrakten før du varsler på e-post."}</span>
        {k.bh_skjema && <span>{mot("Byggherren krever egne skjema for varsler.", k.standard)}</span>}
        {k.notat && <span style={{ whiteSpace: "pre-wrap" }}>{k.notat}</span>}
      </div>
      <p className="small muted" style={{ margin: 0 }}>Appen holder orden på frister og varsler. Den avgjør ingen juridiske spørsmål – er du i tvil, sjekk kontrakten eller spør daglig leder.</p>
    </section>
  );
}

function KontraktSkjemaDel({ p, k, lukk }: { p: Prosjekt; k?: NsKontrakt; lukk: () => void }) {
  const { d, leder, kjor } = useApp();
  const [f, setF] = useState<KontraktSkjema>(() => tilSkjema(k));
  const [feil, setFeil] = useState("");
  const [slett, setSlett] = useState(false);
  const sett = <K extends keyof KontraktSkjema>(n: K, v: KontraktSkjema[K]) => setF((x) => ({ ...x, [n]: v }));
  const lagre = async (e: React.FormEvent) => {
    e.preventDefault();
    const r = fraSkjema(f, p.id, k?.id);
    if ("feil" in r) { setFeil(mot(r.feil, f.standard)); return; }
    setFeil("");
    if (await kjor(() => api.lagreKontrakt(r.ok).then(() => {}), k ? "Kontrakten er lagret" : "Kontrakten er registrert")) lukk();
  };
  return (
    <form className="panel" onSubmit={lagre}>
      <h2 style={{ margin: 0 }}>{k ? "Endre kontrakten" : "Registrer NS-kontrakt"}</h2>
      {!k && <p className="small muted" style={{ margin: 0 }}>Er prosjektet på en NS-kontrakt, legg den inn her. Da holder appen orden på fristene, og snekkerne kan melde hendelser som kan gi krav på tid eller penger.</p>}
      <label className="field"><span className="label">Standard</span>
        <select value={f.standard} onChange={(e) => sett("standard", e.target.value as Standard)}>
          {(Object.keys(STANDARDER) as Standard[]).map((s) => <option key={s} value={s}>{STANDARDER[s].navn}</option>)}
        </select></label>
      <div className="row">
        <label className="field"><span className="label">Kontraktssum eks. mva</span>
          <input type="text" inputMode="decimal" value={f.kontraktssum} onChange={(e) => sett("kontraktssum", e.target.value)} placeholder="F.eks. 2 450 000" /></label>
        <label className="field"><span className="label">Dagmulkt (promille per hverdag)</span>
          <input type="text" inputMode="decimal" value={f.dagmulkt} onChange={(e) => sett("dagmulkt", e.target.value)} placeholder="F.eks. 1" /></label>
        {(!harVisma(d) || f.fakturert) && <label className="field"><span className="label">Fakturert til nå eks. mva</span>
          <input type="text" inputMode="decimal" value={f.fakturert} onChange={(e) => sett("fakturert", e.target.value)} placeholder="F.eks. 870 000" /></label>}
      </div>
      <div className="row">
        <label className="field"><span className="label">Sluttfrist</span>
          <input type="date" value={f.sluttfrist} onChange={(e) => sett("sluttfrist", e.target.value)} /></label>
        <label className="field"><span className="label">Overtakelse (når den er holdt)</span>
          <input type="date" value={f.overtakelse} onChange={(e) => sett("overtakelse", e.target.value)} /></label>
        <label className="field"><span className="label">Vår varslingsfrist (dager)</span>
          <input type="text" inputMode="numeric" value={f.varsel_dager} onChange={(e) => sett("varsel_dager", e.target.value)} /></label>
      </div>
      <p className="small muted" style={{ margin: 0 }}>{mot("Standarden sier ofte «uten ugrunnet opphold». Vår varslingsfrist er hvor mange dager vi selv gir oss på å varsle byggherren etter at noe er oppdaget.", f.standard)}</p>
      <h3 style={{ margin: "8px 0 0" }}>{STANDARDER[f.standard].rolle === "under" ? "Hovedentreprenørens representant" : "Byggherrens representant"}</h3>
      <div className="row">
        <label className="field"><span className="label">Navn og rolle</span>
          <input type="text" value={f.bh_navn} onChange={(e) => sett("bh_navn", e.target.value)} placeholder="F.eks. Eva Lie, byggeleder" /></label>
        <label className="field"><span className="label">E-post</span>
          <input type="email" value={f.bh_epost} onChange={(e) => sett("bh_epost", e.target.value)} /></label>
        <label className="field"><span className="label">Telefon</span>
          <input type="tel" value={f.bh_telefon} onChange={(e) => sett("bh_telefon", e.target.value)} /></label>
      </div>
      <label className="row small" style={{ gap: 8, alignItems: "center" }}>
        <input type="checkbox" checked={f.epost_skriftlig} onChange={(e) => sett("epost_skriftlig", e.target.checked)} />
        <span>Det er avtalt at e-post gjelder som skriftlig varsel</span></label>
      <label className="row small" style={{ gap: 8, alignItems: "center" }}>
        <input type="checkbox" checked={f.bh_skjema} onChange={(e) => sett("bh_skjema", e.target.checked)} />
        <span>{mot("Byggherren krever egne skjema for varsler", f.standard)}</span></label>
      <label className="field"><span className="label">Sikkerhet</span>
        <input type="text" value={f.sikkerhet} onChange={(e) => sett("sikkerhet", e.target.value)} placeholder="F.eks. Bankgaranti 10 % i byggetiden, 3 % i reklamasjonstiden" /></label>
      <label className="field"><span className="label">Notat</span>
        <textarea rows={2} value={f.notat} onChange={(e) => sett("notat", e.target.value)} placeholder="Byggemøter, hvem som kan gi beskjeder, spesielle avtaler …" /></label>
      {feil && <p className="small feil" style={{ margin: 0 }}>{feil}</p>}
      <div className="row">
        <button className="btn primary">{k ? "Lagre" : "Registrer kontrakten"}</button>
        {k && <button type="button" className="btn" onClick={lukk}>Avbryt</button>}
        {k && leder && !slett && <button type="button" className="btn no" onClick={() => setSlett(true)}>Slett kontrakten</button>}
      </div>
      {k && slett && (
        <div className="row small" style={{ gap: 8, alignItems: "center" }}>
          <span>Kontrakten, fristene, sakene og varslene på prosjektet slettes. Dette kan ikke angres.</span>
          <button type="button" className="btn sm no" onClick={() => kjor(() => api.slettKontrakt(k.id), "Kontrakten er slettet")}>Ja, slett</button>
          <button type="button" className="btn sm" onClick={() => setSlett(false)}>Avbryt</button>
        </div>
      )}
    </form>
  );
}

// ------------------------------------------------------------ Fristene fra fristmotoren

/** bareSenere: fristene som ikke haster ennå – resten står under «Gjør dette nå» */
function Fristliste({ k, apne, bareSenere }: { k: NsKontrakt; apne: (sakId: string) => void; bareSenere?: boolean }) {
  const { d, idag } = useApp();
  const planlegger = usePlanlegger();
  const saker = (d.nsSaker ?? []).filter((s) => s.kontrakt_id === k.id);
  const liste = frister(k, saker, d.nsVarsler ?? [], (d.kontraktFrister ?? []).filter((f) => f.kontrakt_id === k.id), idag, moterFor(d, k.id), planlegger ? egneFor(d, k.id, idag) : []).filter((f) => !bareSenere || f.niva === "ok");
  if (bareSenere && !liste.length) return null;
  return (
    <section className="panel">
      <h2 style={{ margin: 0 }}>{bareSenere ? "Frister senere" : "Frister"}</h2>
      {liste.length ? (
        <div className="list">
          {liste.map((f, i) => (
            <div key={`${f.sak_id ?? ""}${f.hva}${i}`} className={`item ${f.niva === "over" || f.niva === "idag" ? "avslatt" : f.niva === "snart" ? "venter" : "godkjent"}`}>
              <div style={{ minWidth: 0 }}>
                <div className="t">{f.hva}</div>
                <div className="s">{langDato(f.dato)}{f.preklusiv ? " · kravet kan gå tapt hvis fristen ikke holdes" : ""}{f.hvem === "daglig_leder" ? " · daglig leder er varslet" : ""}</div>
              </div>
              <div className="acts">
                {NIVA_TEKST[f.niva] && <span className={`chip ${NIVA_CHIP[f.niva]}`}>{NIVA_TEKST[f.niva]}</span>}
                {f.sak_id && <button className="btn sm" onClick={() => apne(f.sak_id!)}>Åpne saken</button>}
              </div>
            </div>
          ))}
        </div>
      ) : <div className="empty">Ingen åpne frister.</div>}
    </section>
  );
}

// ------------------------------------------------------------ Sakene

function Saker({ k, apne }: { k: NsKontrakt; apne: (sakId: string) => void }) {
  const { d } = useApp();
  const planlegger = usePlanlegger();
  const saker = sorterSaker((d.nsSaker ?? []).filter((s) => s.kontrakt_id === k.id));
  const navn = (id: string | null) => (id ? d.ansatte.find((a) => a.id === id)?.navn ?? "" : "");
  const varsler = d.nsVarsler ?? [];
  return (
    <section className="panel">
      <h2 style={{ margin: 0 }}>Saker</h2>
      <p className="small muted" style={{ margin: 0 }}>{mot("Hendelser som kan gi krav på tid eller penger: endringer, pålegg, forsinkelser fra byggherren og liknende.", k.standard)}</p>
      {saker.length ? (
        <div className="list">
          {saker.map((s) => {
            const pkt = punkt(k.standard, s.type);
            const v = varsler.filter((x) => x.sak_id === s.id);
            return (
              <div key={s.id} className={`item ${SAK_CHIP[s.status] === "demo" ? "godkjent" : SAK_CHIP[s.status]}`}>
                <div style={{ minWidth: 0 }}>
                  <div className="t">Sak {s.nr}: {s.tittel}</div>
                  <div className="s">{mot(SAKTYPER[s.type].navn, k.standard)}{pkt ? ` (NS ${k.standard} ${pkt})` : ""} · oppdaget {kortDato(lokalDato(s.oppdaget))}{navn(s.meldt_av) ? ` av ${navn(s.meldt_av)}` : ""}</div>
                  {(s.belop != null && planlegger) || s.dager != null ? (
                    <div className="s">{[s.belop != null && planlegger ? `${kr(s.belop)} eks. mva` : "", s.dager != null ? `${s.dager} dager fristforlengelse` : ""].filter(Boolean).join(" · ")}</div>
                  ) : null}
                  {v.length > 0 && <div className="s">{v.length} varsel{v.length === 1 ? "" : "er"} · ansvarlig {navn(s.ansvarlig_id) || "ikke valgt"}</div>}
                </div>
                <div className="acts">
                  <span className={`chip ${SAK_CHIP[s.status]}`}>{SAK_STATUS[s.status]}</span>
                  <button className="btn sm" onClick={() => apne(s.id)}>Åpne</button>
                </div>
                {s.beskrivelse && <p className="small full" style={{ margin: 0, whiteSpace: "pre-wrap" }}>{s.beskrivelse}</p>}
                {d.bilder.some((b) => b.sak_id === s.id) && (
                  <div className="full"><Bilder bilder={d.bilder.filter((b) => b.sak_id === s.id)} til={{ prosjekt_id: s.prosjekt_id, sak_id: s.id }} /></div>
                )}
              </div>
            );
          })}
        </div>
      ) : <div className="empty">Ingen saker på prosjektet ennå.</div>}
    </section>
  );
}

// ------------------------------------------------------------ Frister i kontrakten (delfrister, sluttfrist …)

function Kontraktsfrister({ k }: { k: NsKontrakt }) {
  const { d, kjor } = useApp();
  const liste = (d.kontraktFrister ?? []).filter((f) => f.kontrakt_id === k.id).sort((a, b) => Number(a.ferdig) - Number(b.ferdig) || a.dato.localeCompare(b.dato));
  const tom = { tittel: "", dato: "", type: "delfrist" as FristType, dagmulkt: false };
  const [ny, setNy] = useState(tom);
  const lagre = async (e: React.FormEvent) => {
    e.preventDefault();
    if (!ny.tittel.trim() || !ny.dato) return;
    if (await kjor(() => api.lagreKontraktFrist({ kontrakt_id: k.id, tittel: ny.tittel.trim(), dato: ny.dato, type: ny.type, dagmulkt: ny.dagmulkt }).then(() => {}), "Fristen er lagt til")) setNy(tom);
  };
  return (
    <section className="panel">
      <h2 style={{ margin: 0 }}>Frister i kontrakten</h2>
      <p className="small muted" style={{ margin: 0 }}>Delfrister, sluttfrist, ettårsbefaring og andre datoer fra kontrakten. Merk dem som ferdige når de er nådd.</p>
      {liste.length > 0 && (
        <div className="list">
          {liste.map((f) => (
            <div key={f.id} className={`item ${f.ferdig ? "godkjent" : "venter"}`}>
              <div style={{ minWidth: 0 }}>
                <div className="t">{f.tittel}</div>
                <div className="s">{FRISTTYPER[f.type]} · {langDato(f.dato)}{f.dagmulkt ? " · dagmulkt" : ""}{f.ferdig ? " · ferdig" : ""}</div>
              </div>
              <div className="acts">
                <button className="btn sm" onClick={() => kjor(() => api.lagreKontraktFrist({ ...f, ferdig: !f.ferdig }).then(() => {}), f.ferdig ? "Åpnet igjen" : "Merket som ferdig")}>{f.ferdig ? "Åpne igjen" : "Ferdig"}</button>
                <button className="btn sm no" onClick={() => kjor(() => api.slettKontraktFrist(f.id), "Slettet")}>Slett</button>
              </div>
            </div>
          ))}
        </div>
      )}
      <form onSubmit={lagre} style={{ display: "flex", flexDirection: "column", gap: 8 }}>
        <div className="row">
          <label className="field"><span className="label">Hva gjelder fristen?</span>
            <input type="text" value={ny.tittel} onChange={(e) => setNy({ ...ny, tittel: e.target.value })} placeholder="F.eks. Fasade nord ferdig" /></label>
          <label className="field"><span className="label">Dato</span>
            <input type="date" value={ny.dato} onChange={(e) => setNy({ ...ny, dato: e.target.value })} /></label>
          <label className="field"><span className="label">Type</span>
            <select value={ny.type} onChange={(e) => setNy({ ...ny, type: e.target.value as FristType })}>
              {(Object.keys(FRISTTYPER) as FristType[]).map((t) => <option key={t} value={t}>{FRISTTYPER[t]}</option>)}
            </select></label>
        </div>
        <label className="row small" style={{ gap: 8, alignItems: "center" }}>
          <input type="checkbox" checked={ny.dagmulkt} onChange={(e) => setNy({ ...ny, dagmulkt: e.target.checked })} />
          <span>Fristen er dagmulktbelagt</span></label>
        <div><button className="btn primary sm" disabled={!ny.tittel.trim() || !ny.dato}>Legg til frist</button></div>
      </form>
    </section>
  );
}
