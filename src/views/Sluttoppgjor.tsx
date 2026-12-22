// ByggLogg Kontrakt: «Sluttoppgjør» på Kontrakt-fanen (leder og prosjektleder). Viser sluttsummen med
// godkjente tillegg og åpne krav, fakturert og til gode, fristforlengelse, og hva som mangler før
// sluttoppstillingen kan sendes. «Last ned sluttoppstilling» lager PDF-en i rapportdrakten.
import { useState } from "react";
import { useApp } from "../App";
import { api } from "../lib/api";
import { kortDato, langDato } from "../lib/ferie";
import { NIVA_CHIP, STANDARDER, niva, type NsKontrakt } from "../lib/ns";
import { PROFIL } from "../lib/profil";
import { sluttoppgjor, type LinjeStatus } from "../lib/sluttoppgjor";
import type { Prosjekt } from "../lib/timer";

const kr = (n: number) => `kr ${Math.round(n).toLocaleString("nb-NO")}`;
const STATUS: Record<LinjeStatus, { tekst: string; chip: string }> = {
  godkjent: { tekst: "Godkjent", chip: "godkjent" }, krevd: { tekst: "Krevd", chip: "venter" },
  bestridt: { tekst: "Bestridt", chip: "avslatt" }, avvist: { tekst: "Avvist", chip: "" },
};

export function SluttoppgjorDel({ k, p, apne }: { k: NsKontrakt; p: Prosjekt; apne: (sakId: string) => void }) {
  const { d, idag, meg, kjor } = useApp();
  const [vis, setVis] = useState(!!k.overtakelse);
  const [lager, setLager] = useState(false);
  const [feil, setFeil] = useState("");
  const s = sluttoppgjor(k, { saker: d.nsSaker ?? [], varsler: d.nsVarsler ?? [], tillegg: d.tillegg, ordrer: d.ordrer, egetKundenr: d.egetKundenr });
  const n = s.frist && !s.sendt ? niva(s.frist, idag) : "ok";

  const merkSendt = (dato: string | null) => kjor(() => api.lagreKontrakt({ id: k.id, prosjekt_id: k.prosjekt_id, standard: k.standard, sluttoppstilling_sendt: dato }).then(() => {}),
    dato ? "Sluttoppstillingen er merket som sendt" : "Merket som ikke sendt");

  const lastNed = async () => {
    setFeil(""); setLager(true);
    try {
      const { lagSluttoppstilling } = await import("../lib/sluttoppstillingPdf");
      const { firmaLogo } = await import("../lib/pdfStil");
      const kunde = d.kunder.find((x) => x.id === p.kunde_id)?.navn;
      const data = await lagSluttoppstilling({
        firma: PROFIL.firma, firmaLinje: PROFIL.bedrift.linje,
        bunn: [PROFIL.firma, PROFIL.bedrift.orgnr && `Org.nr. ${PROFIL.bedrift.orgnr}`, PROFIL.bedrift.adresse, PROFIL.bedrift.tlf && `Tlf. ${PROFIL.bedrift.tlf}`].filter(Boolean).join("  ·  "),
        logo: await firmaLogo(d), drakt: d.drakt ?? null,
        prosjekt: `${p.visma_nr ? `${p.visma_nr} · ` : ""}${p.navn}`, adresse: p.adresse || undefined,
        byggherre: [kunde, k.bh_navn].filter(Boolean).join(", ") || "–", standard: STANDARDER[k.standard].navn,
        overtakelse: k.overtakelse ? langDato(k.overtakelse) : undefined, frist: s.frist ? langDato(s.frist) : undefined,
        dato: langDato(idag), utarbeidetAv: meg.navn, utkast: !s.sendt, s, dagTekst: (iso) => langDato(iso),
      });
      const u = URL.createObjectURL(new Blob([data as BlobPart], { type: "application/pdf" }));
      const a = document.createElement("a"); a.href = u;
      a.download = `Sluttoppstilling ${p.visma_nr ?? ""} ${p.navn}.pdf`.replace(/\s+/g, " ").replace(/[\\/:*?"<>|]/g, "-"); a.click();
      setTimeout(() => URL.revokeObjectURL(u), 60000);
    } catch (e) { setFeil(e instanceof Error ? e.message : String(e)); }
    setLager(false);
  };

  return (
    <section className="panel">
      <div className="cal-head">
        <h2 style={{ margin: 0 }}>Sluttoppgjør</h2>
        <div className="row" style={{ gap: 6, flexWrap: "wrap" }}>
          <button type="button" className="btn sm" onClick={() => setVis(!vis)}>{vis ? "Skjul detaljer" : "Vis detaljer"}</button>
          {k.overtakelse && <button type="button" className="btn sm" onClick={() => void merkSendt(s.sendt ? null : idag)}>{s.sendt ? "Angre sendt" : "Marker som sendt"}</button>}
          <button type="button" className="btn sm primary" disabled={lager} onClick={() => void lastNed()}>{lager ? "Lager PDF …" : "Last ned sluttoppstilling"}</button>
        </div>
      </div>
      <p className="small muted" style={{ margin: 0 }}>
        {s.sendt ? `Sluttoppstillingen er sendt ${langDato(k.sluttoppstilling_sendt!)}.`
          : s.frist ? `Sluttoppstillingen må sendes innen ${langDato(s.frist)}, to måneder etter overtakelsen. Krav som ikke er med, kan gå tapt.`
          : "Når overtakelsen er registrert på kontrakten, regner appen ut fristen for sluttoppstillingen."}
        {n !== "ok" && <> <span className={`chip ${NIVA_CHIP[n]}`}>{n === "over" ? "Fristen er passert" : n === "idag" ? "Frist i dag" : "Snart frist"}</span></>}
      </p>

      <div className="legend" style={{ gridTemplateColumns: "repeat(auto-fit, minmax(132px, 1fr))" }}>
        <div><span className="label">Sluttsum</span><span className="v">{s.sluttsum != null ? kr(s.sluttsum) : "–"}</span><span className="small muted">kontrakt, tillegg og krav</span></div>
        <div><span className="label">Godkjent</span><span className="v">{kr(s.godkjent)}</span></div>
        <div><span className="label">Krevd, ikke avklart</span><span className="v" style={s.krevd + s.bestridt > 0 ? { color: "var(--warn)" } : undefined}>{kr(s.krevd + s.bestridt)}</span>{s.bestridt > 0 && <span className="small muted">{`herav bestridt ${kr(s.bestridt)}`}</span>}</div>
        <div><span className="label">Til gode</span><span className="v">{s.tilgode != null ? kr(s.tilgode) : "–"}</span><span className="small muted">{`fakturert ${kr(s.fakturert)}`}</span></div>
        {(s.dagerKrevd > 0 || s.dagerGodkjent > 0) && <div><span className="label">Fristforlengelse</span><span className="v">{`${s.dagerGodkjent + s.dagerKrevd} dager`}</span><span className="small muted">{`${s.dagerGodkjent} godkjent, ${s.dagerKrevd} krevd`}</span></div>}
      </div>

      {s.advarsler.length > 0 && (
        <div className="list">
          {s.advarsler.map((a, i) => <div key={i} className="item venter"><div className="s" style={{ color: "inherit" }}>{a}</div></div>)}
        </div>
      )}

      {vis && (
        <div className="list">
          {s.linjer.map((l, i) => (
            <div key={i} className="item">
              <div style={{ minWidth: 0 }}>
                <div className="t">{STATUS[l.status].chip ? <span className={`chip ${STATUS[l.status].chip}`}>{STATUS[l.status].tekst}</span> : <span className="small muted">{STATUS[l.status].tekst}</span>} {l.tekst}</div>
                <div className="s">{[l.belop != null ? kr(l.belop) : "Ikke tallfestet", l.dager ? `${l.dager} dager` : ""].filter(Boolean).join(" · ")}</div>
                {l.historikk.length > 0 && <div className="s">{l.historikk.map((h) => `${kortDato(h.dato)} ${h.hva.toLowerCase()}`).join(" · ")}</div>}
              </div>
              {l.sak && <div className="acts"><button type="button" className="btn sm" onClick={() => apne(l.sak!.id)}>Åpne</button></div>}
            </div>
          ))}
          {!s.linjer.length && <div className="empty">Ingen tillegg eller krav på kontrakten ennå.</div>}
        </div>
      )}
      {feil && <p className="small" style={{ color: "var(--danger, #B42318)", margin: 0 }}>{feil}</p>}
    </section>
  );
}
