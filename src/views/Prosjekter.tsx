import { useEffect, useState } from "react";
import { harVisma } from "../lib/visma";
import { useApp } from "../App";
import { api } from "../lib/api";
import { kalkyle, prosjektTimer, sistAktiv, t2 } from "../lib/timer";
import { timeStatus } from "../lib/timer";
import { kortDato } from "../lib/ferie";
import { ProsjektSide } from "./ProsjektSide";
import { taNesteProsjekt } from "../lib/navigasjon";
import { Kunder } from "./Kunder";
import { usePlanlegger } from "./Plan";
import { favoritter, Stjerne } from "./Favoritt";
import { Fordeling } from "./Fordeling";
import { Maal } from "./Maal";
import { Omsetning } from "./Omsetning";
import { Finansiering } from "./Finansiering";
import { Pipen } from "./Pipen";
import { Fakturering } from "./Fakturering";
import { liteFakturert, prosjektFakturering } from "../lib/faktura";
import { PROFIL } from "../lib/profil";
import { avstandTekst, telLenke } from "../lib/kart";
import { useAvstander } from "../lib/useAvstander";
import { useSmal } from "../lib/useSmal";
import { ProsjektKort } from "./ProsjektKort";

/** Så mange kort vises på mobil før «Vis flere» */
const KORT_OM_GANGEN = 20;

/** etterListen: det som skal vises under prosjektlista (serviceoppdrag og tilbud) */
export function Prosjekter({ etterListen }: { etterListen?: React.ReactNode } = {}) {
  const { d, meg, leder, kjor } = useApp();
  const [sok, setSok] = useState("");
  const [visAvsluttet, setVisAvsluttet] = useState(false);
  const [navn, setNavn] = useState("");
  const [kundeId, setKundeId] = useState("");
  const [nyKunde, setNyKunde] = useState("");
  const [estimat, setEstimat] = useState("");
  const [valgt, setValgt] = useState<string | null>(() => taNesteProsjekt());
  useEffect(() => {
    const f = () => { const id = taNesteProsjekt(); if (id) setValgt(id); };
    window.addEventListener("hashchange", f);
    return () => window.removeEventListener("hashchange", f);
  }, []);
  const [nyApen, setNyApen] = useState(false);
  const smal = useSmal();
  const [antallKort, setAntallKort] = useState(KORT_OM_GANGEN);
  const planlegger = usePlanlegger();
  const brukt = prosjektTimer(d);
  const fakt = leder && (d.fakturerteTimer ?? []).length ? prosjektFakturering(d) : null;
  const [visma, setVisma] = useState<{ tid: string; ok: boolean; melding: string } | null>(null);
  useEffect(() => { if (leder) api.vismaStatus().then(setVisma).catch(() => {}); }, [leder, d]);
  const kunde = (id: string | null) => d.kunder.find((k) => k.id === id)?.navn ?? "";
  const q = sok.trim().toLowerCase();
  // Prosjekter med aktivitet nylig først, så resten etter prosjektnummer (nyeste først)
  const sist = sistAktiv(d);
  const fav = favoritter(d, meg.id);
  const favSet = new Set(fav);
  const mine = new Set(d.timer.filter((t) => t.ansatt_id === meg.id && t.prosjekt_id).map((t) => t.prosjekt_id as string));
  const liste = d.prosjekter
    .filter((p) => visAvsluttet || p.aktiv)
    .filter((p) => !q || `${p.visma_nr ?? ""} ${p.navn} ${kunde(p.kunde_id)} ${p.adresse}`.toLowerCase().includes(q))
    .sort((a, b) => Number(favSet.has(b.id)) - Number(favSet.has(a.id)) || (sist.get(b.id) ?? "").localeCompare(sist.get(a.id) ?? "") || (b.visma_nr ?? 0) - (a.visma_nr ?? 0));
  const fraVisma = harVisma(d);
  // Adresse for utførelse, ellers kundens adresse
  const adresseFor = (p: (typeof d.prosjekter)[number]) => { const kk = d.kunder.find((x) => x.id === p.kunde_id); return p.adresse || [kk?.adresse, [kk?.postnr, kk?.poststed].filter(Boolean).join(" ")].filter(Boolean).join(", "); };
  const avstand = useAvstander(PROFIL.base, d.prosjekter.filter((p) => p.aktiv).map((p) => ({ id: p.id, adresse: adresseFor(p), kommunenr: p.kommunenr, gnr: p.gnr, bnr: p.bnr })));

  type P = (typeof d.prosjekter)[number];
  const telefonFor = (p: P) => p.kontakt_telefon || (p.kontakt_navn ? "" : d.kunder.find((x) => x.id === p.kunde_id)?.telefon ?? "");
  const aapneAvvik = (p: P) => d.avvik.filter((a) => a.prosjekt_id === p.id && a.status !== "lukket").length;
  const avsluttKnapp = (p: P) => <button className="btn sm" onClick={() => kjor(() => api.lagreProsjekt({ id: p.id, navn: p.navn, aktiv: !p.aktiv }), p.aktiv ? "Avsluttet" : "Åpnet igjen")}>{p.aktiv ? "Avslutt" : "Åpne"}</button>;
  // Kontakt, folk, adresse, fakturering, aktivitet og avvik – i tabellen på PC og under «Mer» på mobil
  const detaljer = (p: P) => (
    <>
        {(() => { const kk = d.kunder.find((x) => x.id === p.kunde_id);
          const navn = p.kontakt_navn ?? "", tlf = p.kontakt_telefon || (p.kontakt_navn ? "" : kk?.telefon ?? "");
          return navn || tlf ? <div className="small">Kontakt: {navn && <b>{navn}</b>}{navn && tlf ? " · " : ""}{tlf && <a href={telLenke(tlf)}>{tlf}</a>}</div> : null; })()}
        {(p.selger_id || p.snekker_id) && <div className="small muted">{[p.selger_id && `Selger: ${d.ansatte.find((a) => a.id === p.selger_id)?.navn ?? ""}`, p.snekker_id && `Snekker: ${d.ansatte.find((a) => a.id === p.snekker_id)?.navn ?? ""}`].filter(Boolean).join(" · ")}</div>}
        {(() => { const a = adresseFor(p); const av = avstand.get(p.id);
          return a ? <div className="small"><a href={`https://www.google.com/maps/search/?api=1&query=${encodeURIComponent(a)}`} target="_blank" rel="noreferrer">{a}</a>{av && <span className="muted" title={av.luftlinje ? "Fant ikke kjørerute – rett linje" : `Kjøreavstand fra ${PROFIL.firma}`}> · {avstandTekst(av)}</span>}</div> : null; })()}
        {(() => { const f = fakt?.get(p.id); return f && liteFakturert(f) ? (
          <div className="small" style={{ color: "var(--warn)" }} title="Registrerte fakturerbare timer mot «Arbeid» fakturert og på ordre i Visma (og beregnet fastpris)">
            Lite fakturert: {t2(Math.round(f.fakturert + f.fastpris))} av {t2(Math.round(f.registrert))} t{f.aapent ? `, ${t2(Math.round(f.aapent))} t på åpen ordre` : ""}
            {" "}<button className="btn sm" style={{ marginLeft: 6 }} onClick={() => kjor(() => api.settFakturertFull(p.id, true), `${p.navn} er merket ferdig fakturert`)}>Merk som fakturert</button></div>) : null; })()}
        {sist.get(p.id) && <div className="small muted">Sist aktivitet {kortDato(sist.get(p.id)!)}{mine.has(p.id) ? " · du har ført timer her" : ""}</div>}
        {(() => { const n = d.avvik.filter((a) => a.prosjekt_id === p.id && a.status !== "lukket").length; const b = d.bilder.filter((x) => x.prosjekt_id === p.id).length;
          return (n || b) ? <div className="small muted">{b ? (b === 1 ? "1 bilde" : `${b} bilder`) : ""}{n && b ? " · " : ""}{n ? <span style={{ color: "var(--warn)" }}>{n === 1 ? "1 åpent avvik" : `${n} åpne avvik`}</span> : ""}</div> : null; })()}
    </>
  );

  const leggTil = async (e: React.FormEvent) => {
    e.preventDefault();
    if (!navn.trim()) return;
    const ok = await kjor(() => api.lagreProsjekt({ navn: navn.trim(), kunde_id: kundeId || null, estimert_timer: Number(estimat.replace(",", ".")) || null }, kundeId ? undefined : nyKunde),
      `Prosjektet «${navn.trim()}» er lagt til`);
    if (ok) { setNavn(""); setKundeId(""); setNyKunde(""); setEstimat(""); setNyApen(false); }
  };

  const vp = valgt ? d.prosjekter.find((p) => p.id === valgt) : undefined;
  if (vp) return <ProsjektSide p={vp} tilbake={() => setValgt(null)} />;

  return (
    <>
      {(
        <div style={{ display: "flex", justifyContent: "flex-end" }}>
          <button className={`btn ${nyApen ? "" : "primary"}`} aria-expanded={nyApen} onClick={() => setNyApen((x) => !x)}>{nyApen ? "Lukk" : "+ Nytt prosjekt"}</button>
        </div>
      )}
      {nyApen && (
        <form className="panel" onSubmit={leggTil} style={{ gap: 10 }}>
          <h2 style={{ margin: 0 }}>Nytt prosjekt</h2>
          <div className="row">
            <label className="field"><span className="label">Prosjektnavn</span>
              <input type="text" value={navn} onChange={(e) => setNavn(e.target.value)} placeholder="F.eks. Skifte vindu" required autoFocus /></label>
            <label className="field"><span className="label">Kunde</span>
              <select value={kundeId} onChange={(e) => setKundeId(e.target.value)}>
                <option value="">Ny kunde …</option>
                {d.kunder.map((k) => <option key={k.id} value={k.id}>{k.navn}</option>)}
              </select></label>
            {!kundeId && <label className="field"><span className="label">Navn på ny kunde</span>
              <input type="text" value={nyKunde} onChange={(e) => setNyKunde(e.target.value)} placeholder="Valgfritt" /></label>}
            <label className="field kort"><span className="label">Estimert (timer)</span>
              <input type="text" inputMode="decimal" value={estimat} onChange={(e) => setEstimat(e.target.value)} placeholder="Valgfritt" /></label>
          </div>
          <p className="small muted" style={{ margin: 0 }}>{!fraVisma ? "Prosjektet kan brukes med en gang." : leder ? "Når prosjektet er opprettet i Visma og dukker opp her, åpner du dette prosjektet og velger «Koble til Visma-prosjekt», så flyttes alt over." : "Prosjektet kan brukes med en gang. Leder kobler det til Visma-prosjektet senere, og da følger timer, bilder og dagbok med."}</p>
          <div className="row" style={{ gap: 8 }}>
            <button className="btn primary" disabled={!navn.trim()}>Legg til prosjekt</button>
            <button type="button" className="btn" onClick={() => setNyApen(false)}>Avbryt</button>
          </div>
        </form>
      )}
      {planlegger && <Pipen apne={setValgt} />}
      {fav.length > 0 && (
        <section className="panel">
          <h2 style={{ margin: 0 }}>Mine prosjekter</h2>
          <div className="list">
            {fav.map((id) => { const p = d.prosjekter.find((x) => x.id === id)!; const b = brukt.get(p.id) ?? 0, est = kalkyle(p); return (
              <div key={id} className="item mine-prosjekt" role="button" tabIndex={0} onClick={() => setValgt(id)} onKeyDown={(e) => { if (e.key === "Enter") setValgt(id); }}>
                <div style={{ minWidth: 0 }}><div className="t">{p.visma_nr ? `${p.visma_nr} · ` : ""}{p.navn}</div>
                  <div className="s">{[kunde(p.kunde_id), adresseFor(p), `${t2(b)}${est ? ` / ${t2(est)}` : ""} t`].filter(Boolean).join(" · ")}</div></div>
                <Stjerne prosjektId={id} navn={p.navn} />
              </div>); })}
          </div>
        </section>
      )}
      <section className="panel">
        <div className="cal-head">
          <h2 style={{ margin: 0 }}>Prosjekter</h2>
          <div className="row">
            <input type="search" aria-label="Søk i prosjekter" placeholder="Søk på nr, navn, kunde" value={sok} onChange={(e) => setSok(e.target.value)} />
            <label className="row small"><input type="checkbox" checked={visAvsluttet} onChange={(e) => setVisAvsluttet(e.target.checked)} /> Vis avsluttede</label>
          </div>
        </div>
        <p className="small muted ikke-mobil">{fraVisma ? "Prosjekter og kunder hentes automatisk fra Visma Business NXT." : "Lag prosjektene her med «+ Nytt prosjekt»."}{" Stjernemerkede prosjekter (dine) står øverst, så de med aktivitet sist. Trykk på stjernen for å gjøre et prosjekt til ditt."}</p>
        {leder && fraVisma && visma && (
          <p className="small" style={{ color: visma.ok ? "var(--muted)" : "var(--warn)" }}>
            Sist hentet fra Visma {new Date(visma.tid).toLocaleString("nb-NO", { dateStyle: "short", timeStyle: "short" })}: {visma.ok ? "OK" : visma.melding.includes("VISMA_CLIENT_SECRET") ? "venter på nøkkel fra Visma Developer Portal" : visma.melding.slice(0, 160)}
          </p>
        )}
        {liste.length && smal ? (
          <>
            <ul className="pkort-liste">
              {liste.slice(0, antallKort).map((p) => {
                const f = fakt?.get(p.id), av = avstand.get(p.id);
                return <ProsjektKort key={p.id} apne={setValgt} k={{ id: p.id, nr: p.visma_nr, navn: p.navn, aktiv: p.aktiv, kunde: kunde(p.kunde_id), adresse: adresseFor(p),
                  avstand: av ? avstandTekst(av) : "", telefon: telefonFor(p), brukt: brukt.get(p.id) ?? 0, kalkyle: kalkyle(p) ?? null, avvik: aapneAvvik(p), liteFakturert: !!f && liteFakturert(f),
                  mer: <>{!p.visma_nr && leder && fraVisma && <div><span className="chip venter">Ikke i Visma</span></div>}{detaljer(p)}{leder && <div>{avsluttKnapp(p)}</div>}</> }} />;
              })}
            </ul>
            {liste.length > antallKort && <button type="button" className="btn" onClick={() => setAntallKort((n) => n + KORT_OM_GANGEN)}>{`Vis flere (${liste.length - antallKort})`}</button>}
          </>
        ) : liste.length ? (
          <div className="scroll" style={{ border: 0 }}>
            <table className="tbl prosjekttabell">
              <thead><tr><th>Nr</th><th>Prosjekt</th><th>Timer</th>{leder && <th />}</tr></thead>
              <tbody>
                {liste.map((p) => {
                  const b = brukt.get(p.id) ?? 0, est = kalkyle(p);
                  return (
                    <tr key={p.id} style={p.aktiv ? undefined : { color: "var(--muted)" }}>
                      <td className="n">{p.visma_nr ?? (leder && fraVisma ? <span className="chip venter" title="Laget i appen. Koble til Visma-prosjektet når det er opprettet.">Ikke i Visma</span> : "–")}</td>
                      <td style={{ whiteSpace: "normal" }}><span className="row" style={{ gap: 4, flexWrap: "nowrap", alignItems: "center" }}><Stjerne prosjektId={p.id} navn={p.navn} /><button className="linkbtn" onClick={() => setValgt(p.id)}>{p.navn}</button></span>
                        {kunde(p.kunde_id) && <div className="small muted">{kunde(p.kunde_id)}</div>}
                        {detaljer(p)}</td>
                      {(() => { const st = timeStatus(b, est); return (
                        <td className={`n timecelle ${st.status}`} title={st.pct != null ? `${Math.round(st.pct)} % av kalkulerte timer · ${st.tekst}` : "Ingen kalkulerte timer"}>
                          {t2(b)}{est ? ` / ${t2(est)}` : ""}
                          {est ? <div className="tbar liten"><i style={{ width: `${Math.min(100, st.pct ?? 0)}%` }} /></div> : null}
                          {st.status === "snart" || st.status === "over" ? <div className="small">{st.tekst}</div> : null}</td>); })()}
                      {leder && <td>{avsluttKnapp(p)}</td>}
                    </tr>
                  );
                })}
              </tbody>
            </table>
          </div>
        ) : <div className="empty">{q ? "Ingen prosjekter passer søket." : "Ingen prosjekter ennå."}</div>}
      </section>
      {etterListen}
      {planlegger && <Kunder />}
      {leder && fraVisma && <Omsetning />}
      {leder && <Maal />}
      {leder && <Finansiering />}
      {leder && <Fordeling />}
      {leder && fraVisma && <Fakturering />}
    </>
  );
}
