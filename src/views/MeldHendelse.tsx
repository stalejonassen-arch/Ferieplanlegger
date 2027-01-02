// ByggLogg Kontrakt: «Meld hendelse» – snekkeren melder fra byggeplassen noe som kan gi krav på tid eller penger.
// Tre trykk: «Meld hendelse» → type → «Send». Kort tekst og bilde. Prosjektleder følger opp og varsler byggherren.
// Brukes på prosjektet (Oversikt og Kontrakt-fanen) og som knapp fra avvik og dagbok.
import { useEffect, useRef, useState } from "react";
import { useApp } from "../App";
import { api } from "../lib/api";
import { bruker } from "../lib/moduler";
import { MELD_TYPER, SAKTYPER, delMelding, mot, type NsKontrakt, type SakType } from "../lib/ns";

/** NS-kontrakten på prosjektet, hvis modulen er på og prosjektet har en */
export function useNsKontrakt(prosjektId: string | null | undefined): NsKontrakt | undefined {
  const { d } = useApp();
  if (!prosjektId || !bruker(d, "kontrakt")) return undefined;
  return (d.kontrakter ?? []).find((k) => k.prosjekt_id === prosjektId);
}

type Fra = { avvik_id?: string; dagbok_id?: string; tekst?: string };

/** Stor = eget panel med forklaring (på prosjektet). Liten = knapp i en rad (avvik, dagbok). */
export function MeldHendelse({ prosjektId, fra, liten }: { prosjektId: string | null | undefined; fra?: Fra; liten?: boolean }) {
  const { d, kjor } = useApp();
  const k = useNsKontrakt(prosjektId);
  const [apen, setApen] = useState(false);
  const [type, setType] = useState<SakType | null>(null);
  const [tekst, setTekst] = useState(fra?.tekst ?? "");
  const [filer, setFiler] = useState<File[]>([]);
  const [sender, setSender] = useState(false);
  const felt = useRef<HTMLTextAreaElement>(null);
  useEffect(() => { if (type && !tekst.trim()) felt.current?.focus(); }, [type]); // eslint-disable-line react-hooks/exhaustive-deps
  if (!k) return null;

  // Allerede meldt fra dette avviket eller denne dagboksiden?
  const meldt = fra && (d.nsSaker ?? []).find((s) => (fra.avvik_id && s.avvik_id === fra.avvik_id) || (fra.dagbok_id && s.dagbok_id === fra.dagbok_id));
  if (meldt) return <span className="small muted">{`Meldt som sak ${meldt.nr} på kontrakten`}</span>;

  const lukk = () => { setApen(false); setType(null); setTekst(fra?.tekst ?? ""); setFiler([]); };
  const { tittel, beskrivelse } = delMelding(tekst);
  const send = async (e: React.FormEvent) => {
    e.preventDefault();
    if (!type || !tittel) return;
    setSender(true);
    const ok = await kjor(async () => {
      const id = await api.lagreNsSak({ kontrakt_id: k.id, type, tittel, beskrivelse, avvik_id: fra?.avvik_id ?? null, dagbok_id: fra?.dagbok_id ?? null });
      for (const f of filer) await api.lastOppBilde(f, { prosjekt_id: k.prosjekt_id, sak_id: id });
    }, "Hendelsen er meldt. Prosjektleder følger den opp.");
    setSender(false);
    if (ok) lukk();
  };

  if (!apen) {
    const knapp = <button type="button" className={liten ? "btn sm" : "btn primary"} onClick={() => setApen(true)}>Meld hendelse</button>;
    if (liten) return knapp;
    return (
      <section className="panel">
        <div className="cal-head">
          <h2 style={{ margin: 0 }}>Har det skjedd noe?</h2>
          {knapp}
        </div>
        <p className="small muted" style={{ margin: 0 }}>{mot("Prosjektet er på NS-kontrakt. Ber byggherren om noe ekstra, mangler tegninger eller blir dere hindret, meld det med en gang – fristen for å varsle er kort.", k.standard)}</p>
      </section>
    );
  }

  return (
    <form className={liten ? "" : "panel"} onSubmit={send} style={{ display: "flex", flexDirection: "column", gap: 10, ...(liten ? { width: "100%" } : {}) }}>
      <div className="cal-head">
        <h2 style={{ margin: 0, fontSize: liten ? 16 : undefined }}>Meld hendelse</h2>
        <button type="button" className="linkbtn small" onClick={lukk}>Avbryt</button>
      </div>
      <div className="meld-typer" role="group" aria-label="Hva gjelder det?">
        {MELD_TYPER.map((t) => (
          <button key={t} type="button" aria-pressed={type === t} onClick={() => setType(t)}>
            <b>{mot(SAKTYPER[t].navn, k.standard)}</b><span>{mot(SAKTYPER[t].hjelp, k.standard)}</span>
          </button>
        ))}
      </div>
      {type && <>
        <label className="field"><span className="label">Hva har skjedd?</span>
          <textarea ref={felt} rows={3} value={tekst} onChange={(e) => setTekst(e.target.value)}
            placeholder="F.eks. «Byggeleder ba oss flytte vinduet 30 cm. Står ikke på tegningen.» Skriv hvem som sa det." /></label>
        <div className="row" style={{ alignItems: "center" }}>
          <label className="btn sm">{filer.length ? `${filer.length} bilde${filer.length > 1 ? "r" : ""} valgt` : "Legg ved bilde"}
            <input type="file" accept="image/*" multiple hidden onChange={(e) => setFiler(Array.from(e.target.files ?? []))} /></label>
          {filer.length > 0 && <button type="button" className="linkbtn small" onClick={() => setFiler([])}>Fjern</button>}
          <button className="btn primary" disabled={!tittel || sender}>{sender ? "Sender …" : "Send"}</button>
        </div>
      </>}
      <p className="small muted" style={{ margin: 0 }}>{mot("Saken går til prosjektleder, som vurderer den og varsler byggherren. Appen avgjør ingen juridiske spørsmål.", k.standard)}</p>
    </form>
  );
}
