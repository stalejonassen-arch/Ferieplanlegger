import { useEffect, useMemo, useState } from "react";
import { useApp } from "../App";
import { api } from "../lib/api";
import { isoOf } from "../lib/ferie";
import { periodeNavn } from "../lib/rapport";
import { harVisma } from "../lib/visma";
import { lagInnhold, rapportType, type DgDel, type Innhold } from "../lib/personrapport";
import { kategoriFor, type DgKategori } from "../lib/dg";
import { t2 } from "../lib/timer";
import { PROFIL } from "../lib/profil";

/** Smultring i SVG: deler med farge (CSS-variabler) og tall i midten */
function Smultring({ deler, midt, under }: { deler: { verdi: number; farge: string; navn: string }[]; midt: string; under: string }) {
  const sum = deler.reduce((n, d) => n + d.verdi, 0) || 1, r = 42, o = 2 * Math.PI * r;
  let start = 0;
  return (
    <svg className="prapport-ring" viewBox="0 0 120 120" role="img" aria-label={deler.map((d) => `${d.navn} ${t2(d.verdi)}`).join(", ")}>
      <circle cx="60" cy="60" r={r} fill="none" stroke="var(--sunk)" strokeWidth="16" />
      {deler.filter((d) => d.verdi > 0).map((d) => {
        const l = (d.verdi / sum) * o;
        const el = <circle key={d.navn} cx="60" cy="60" r={r} fill="none" stroke={d.farge} strokeWidth="16" strokeDasharray={`${l} ${o - l}`} strokeDashoffset={-start} transform="rotate(-90 60 60)" />;
        start += l; return el;
      })}
      <text x="60" y="60" textAnchor="middle" className="prapport-ring-tall">{midt}</text>
      <text x="60" y="76" textAnchor="middle" className="prapport-ring-tekst">{under}</text>
    </svg>
  );
}

/** Liggende stolper for å sammenligne perioder */
function Sammenlign({ rader, enhet }: { rader: { navn: string; verdi: number | null; uthev?: boolean }[]; enhet: (n: number) => string }) {
  const maks = Math.max(...rader.map((r) => r.verdi ?? 0), 1);
  return (
    <div className="prapport-sml">
      {rader.filter((r) => r.verdi != null).map((r) => (
        <div key={r.navn} className={r.uthev ? "uthev" : ""}>
          <span>{r.navn}</span>
          <i><b style={{ width: `${Math.max(2, ((r.verdi ?? 0) / maks) * 100)}%` }} /></i>
          <em>{enhet(r.verdi ?? 0)}</em>
        </div>
      ))}
    </div>
  );
}

/** Lager rapporten som PDF og laster den ned */
async function lastNedPdf(innhold: Innhold, kommentar: string | undefined, d: { logo?: string | null; logoMork?: string | null; drakt?: import("../lib/drakt").Drakt | null }) {
  const [{ lagPersonrapportPdf }, { firmaLogo }] = await Promise.all([import("../lib/personrapportPdf"), import("../lib/pdfStil")]);
  const pdf = await lagPersonrapportPdf(innhold, {
    firma: PROFIL.firma, firmaLinje: PROFIL.bedrift.linje, kommentar, logo: await firmaLogo(d), drakt: d.drakt ?? null,
    bunn: [PROFIL.firma, PROFIL.bedrift.orgnr && `Org.nr. ${PROFIL.bedrift.orgnr}`, PROFIL.bedrift.adresse, PROFIL.bedrift.tlf && `Tlf. ${PROFIL.bedrift.tlf}`].filter(Boolean).join("  ·  "),
  });
  const u = URL.createObjectURL(new Blob([pdf as BlobPart], { type: "application/pdf" }));
  const a = document.createElement("a"); a.href = u; a.download = `Månedsrapport ${periodeNavn(innhold.periode)} ${innhold.navn}.pdf`; a.click();
  setTimeout(() => URL.revokeObjectURL(u), 60000);
}

const kr = (n: number) => `${Math.round(n).toLocaleString("nb-NO")} kr`;
const pst = (n: number | null) => (n == null ? "–" : `${n.toLocaleString("nb-NO", { maximumFractionDigits: 1 })} %`);
const kl = (iso: string) => new Date(iso).toLocaleString("nb-NO", { day: "numeric", month: "short", hour: "2-digit", minute: "2-digit" });
const forrigeMnd = (idag: string) => isoOf(new Date(Number(idag.slice(0, 4)), Number(idag.slice(5, 7)) - 2, 1));

/** Pil og tekst for endring: for interntid er ned bra, for DG er opp bra */
function Endring({ fra, til, lavErBra, enhet = " %-poeng" }: { fra: number | null; til: number | null; lavErBra?: boolean; enhet?: string }) {
  if (fra == null || til == null) return null;
  const d = Math.round((til - fra) * 10) / 10;
  if (Math.abs(d) < 0.1) return <span className="small muted">som forrige måned</span>;
  const bra = lavErBra ? d < 0 : d > 0;
  return <span className="small" style={{ color: bra ? "var(--approved)" : "var(--warn)", fontWeight: 700 }}>{`${d > 0 ? "▲" : "▼"} ${Math.abs(d).toLocaleString("nb-NO")}${enhet} fra forrige måned`}</span>;
}

/** Selve rapporten (samme visning for den ansatte og for leder) */
export function PersonrapportKort({ innhold, kommentar, egen }: { innhold: Innhold; kommentar?: string; egen?: boolean }) {
  const { d } = useApp();
  const t = innhold.timer;
  const [lager, setLager] = useState(false);
  const [feil, setFeil] = useState("");
  const mnd = periodeNavn(innhold.periode);
  return (
    <div className="prapport">
      <div className="prapport-hero">
        <svg className="prapport-hus" viewBox="0 0 200 120" aria-hidden="true"><path d="M10 60 L70 10 L130 60 M25 50 V115 H115 V50" /><path d="M100 70 L150 28 L200 70" /></svg>
        <div className="prapport-hero-topp">
          {d.logoMork || d.logo ? <img className={`prapport-logo${d.logoMork ? "" : " plate"}`} src={(d.logoMork ?? d.logo)!} alt={PROFIL.firma} /> : <b>{PROFIL.firma}</b>}
          <span className="prapport-merke"><svg viewBox="0 0 64 64" aria-hidden="true"><path d="M6 30 L32 9 L58 30" strokeWidth="7" /><path d="M15 27 V55 H49 V27" strokeWidth="6" /><path className="hake" d="M23 41 L30 48 L42 35" strokeWidth="6" /></svg>ByggLogg</span>
        </div>
        <span className="prapport-pille">{egen ? "Din månedsrapport" : "Månedsrapport"}</span>
        <h3>{mnd.charAt(0).toUpperCase() + mnd.slice(1)}</h3>
        <div className="prapport-navn">{innhold.navn}</div>
        <button type="button" className="btn sm prapport-pdf" disabled={lager} onClick={async () => {
          setLager(true); setFeil("");
          try { await lastNedPdf(innhold, kommentar, d); } catch (e) { setFeil(e instanceof Error ? e.message : String(e)); }
          setLager(false);
        }}>{lager ? "Lager PDF …" : "Last ned som PDF"}</button>
      </div>
      {feil && <p className="error" role="alert">{feil}</p>}
      {t && (
        <div className="prapport-del">
          <h4>Timer på kunde og interntid</h4>
          {t.sum === 0 ? <p className="small muted">Ingen timer ført denne måneden.</p> : (
            <>
              <div className="prapport-graf">
                <Smultring midt={t2(t.sum)} under="timer" deler={[
                  { navn: "På kunde", verdi: t.kunde, farge: "var(--approved)" },
                  { navn: "Ikke fakturerbart", verdi: t.ikkeFakturerbart, farge: "var(--pending)" },
                  { navn: "Interntid", verdi: t.intern, farge: "var(--info)" },
                ]} />
                <Sammenlign enhet={(n) => pst(n)} rader={[
                  { navn: "Interntid nå", verdi: t.andelIntern, uthev: true },
                  { navn: "Forrige måned", verdi: t.forrige?.andelIntern ?? null },
                  { navn: "Hittil i år", verdi: t.hittil.andelIntern },
                  { navn: "Snitt snekkerne", verdi: t.snittAndelIntern },
                ]} />
              </div>
              <div className="prapport-tall">
                <div><span className="label">På kunde</span><b>{t2(t.kunde)} t</b></div>
                <div><span className="label">Interntid</span><b>{t2(t.intern)} t</b></div>
                <div className={t.snittAndelIntern != null && t.andelIntern <= t.snittAndelIntern ? "bra" : ""}><span className="label">Andel interntid</span><b>{pst(t.andelIntern)}</b></div>
              </div>
              <div className="prapport-stolpe" aria-hidden="true">
                <span style={{ flex: t.kunde, background: "var(--approved)" }} />
                {t.ikkeFakturerbart > 0 && <span style={{ flex: t.ikkeFakturerbart, background: "var(--pending)" }} />}
                <span style={{ flex: t.intern, background: "var(--info)" }} />
              </div>
              <div className="small muted">{`${t2(t.sum)} timer i alt`}{t.ikkeFakturerbart ? <span>{` · ${t2(t.ikkeFakturerbart)} t på prosjekt som ikke faktureres`}</span> : null}</div>
              <ul className="prapport-punkt">
                {t.forrige && <li>Forrige måned: {pst(t.forrige.andelIntern)} interntid. <Endring fra={t.forrige.andelIntern} til={t.andelIntern} lavErBra /></li>}
                <li>Hittil i år: {pst(t.hittil.andelIntern)} interntid av {t2(t.hittil.sum)} timer.</li>
                {t.snittAndelIntern != null && <li>Snitt for snekkerne denne måneden: {pst(t.snittAndelIntern)}.{" "}
                  {t.andelIntern <= t.snittAndelIntern ? <b style={{ color: "var(--approved)" }}>Du ligger bedre enn snittet – bra jobba!</b> : "Lavere interntid betyr flere timer som kan faktureres."}</li>}
              </ul>
            </>
          )}
        </div>
      )}
      {innhold.ikkeSelger && <p className="small muted" style={{ margin: 0 }}>Fant ikke {egen ? "deg" : innhold.navn.split(" ")[0]} som selger i Visma (samme navn som Selger på ordrene), så salget er tomt.</p>}
      {innhold.dg && innhold.dg.map((k) => <DgBlokk key={k.id} k={k} />)}
      {innhold.totalt && <DgBlokk k={innhold.totalt} totalt />}
      {innhold.dg && <p className="small muted" style={{ margin: 0 }}>Ditt salg som selger på ordrene i Visma. Totalt er alt du har solgt i måneden – vinduer, dører og takplater er med i totalen. DG = dekningsbidrag delt på fakturert salg (eks. mva).</p>}
      {kommentar?.trim() && <div className="prapport-kommentar"><span className="label">Fra leder</span><p style={{ margin: 0, whiteSpace: "pre-wrap" }}>{kommentar}</p></div>}
    </div>
  );
}

function DgBlokk({ k, totalt }: { k: DgDel; totalt?: boolean }) {
  return (
    <div className={`prapport-del${totalt ? " prapport-totalt" : ""}`}>
      <h4>{totalt ? "Totalt – alt salg denne måneden" : `DG ${k.navn.toLowerCase()}`}</h4>
      {k.mnd.omsetning === 0 && k.hittil.omsetning === 0 ? <p className="small muted">Ikke noe salg registrert.</p> : (
        <>
          <div className="prapport-graf">
            <Smultring midt={pst(k.mnd.dg)} under="DG" deler={[
              { navn: "Dekningsbidrag", verdi: Math.max(0, k.mnd.db), farge: "var(--approved)" },
              { navn: "Kostnad", verdi: Math.max(0, k.mnd.omsetning - k.mnd.db), farge: "var(--sunk)" },
            ]} />
            <Sammenlign enhet={(n) => pst(n)} rader={[
              { navn: "DG nå", verdi: k.mnd.dg, uthev: true },
              { navn: "Forrige måned", verdi: k.forrige.dg },
              { navn: "Hittil i år", verdi: k.hittil.dg },
              ...(k.ifjor.omsetning > 0 ? [{ navn: "Samme mnd i fjor", verdi: k.ifjor.dg }] : []),
            ]} />
          </div>
          <div className="prapport-tall">
            <div className="stor"><span className="label">DG denne måneden</span><b>{pst(k.mnd.dg)}</b></div>
            <div><span className="label">Salg</span><b>{kr(k.mnd.omsetning)}</b></div>
            <div><span className="label">Dekningsbidrag</span><b>{kr(k.mnd.db)}</b></div>
          </div>
          <ul className="prapport-punkt">
            <li>Forrige måned: {pst(k.forrige.dg)} DG på {kr(k.forrige.omsetning)}. <Endring fra={k.forrige.dg} til={k.mnd.dg} /></li>
            <li>Hittil i år: <b>{pst(k.hittil.dg)}</b> DG på {kr(k.hittil.omsetning)}.</li>
            {k.ifjor.omsetning > 0 && <li>Samme måned i fjor: {pst(k.ifjor.dg)} DG på {kr(k.ifjor.omsetning)}.</li>}
          </ul>
        </>
      )}
    </div>
  );
}

/** Den ansattes egne rapporter. Åpner og merker den nyeste som lest. */
export function MinePersonrapporter() {
  const { d, meg, kjor } = useApp();
  const mine = (d.personrapporter ?? []).filter((r) => r.ansatt_id === meg.id && r.publisert).sort((a, b) => b.periode.localeCompare(a.periode));
  const [apen, setApen] = useState<string | null>(mine[0]?.id ?? null);
  useEffect(() => {
    const r = mine.find((x) => x.id === apen);
    if (r && !r.lest) kjor(() => api.markerPersonrapportLest(r.id));
  }, [apen]); // eslint-disable-line react-hooks/exhaustive-deps
  if (!mine.length) return null;
  return (
    <section className="panel" id="min-rapport">
      <h2 style={{ margin: 0 }}>Din rapport</h2>
      {mine.length > 1 && (
        <div className="hurtig" aria-label="Velg måned">
          {mine.slice(0, 12).map((r) => <button key={r.id} type="button" aria-pressed={apen === r.id} onClick={() => setApen(r.id)}>{periodeNavn(r.periode)}{!r.lest ? " •" : ""}</button>)}
        </div>
      )}
      {mine.filter((r) => r.id === apen).map((r) => <PersonrapportKort key={r.id} innhold={r.innhold} kommentar={r.kommentar} egen />)}
    </section>
  );
}

/** Leder: lag og publiser personlige rapporter for en måned */
export function PersonrapporterLeder() {
  const { d, meg, idag, kjor } = useApp();
  const [periode, setPeriode] = useState(forrigeMnd(idag));
  const kandidater = d.ansatte.filter((a) => a.aktiv && (rapportType(a, harVisma(d)).timer || rapportType(a, harVisma(d)).dg))
    .sort((a, b) => Number(a.id !== meg.id) - Number(b.id !== meg.id) || Number(rapportType(b, harVisma(d)).dg) - Number(rapportType(a, harVisma(d)).dg) || a.navn.localeCompare(b.navn, "nb"));
  const finnes = (id: string) => (d.personrapporter ?? []).find((r) => r.ansatt_id === id && r.periode === periode);
  const [valgt, setValgt] = useState<Set<string>>(new Set());
  const [kommentar, setKommentar] = useState<Record<string, string>>({});
  const [vis, setVis] = useState<string | null>(null);
  useEffect(() => {
    // Forhåndsvalgt: de som har noe å vise og ikke har fått rapporten ennå
    setValgt(new Set(kandidater.filter((a) => { const i = lagInnhold(a, d, periode); return !finnes(a.id)?.publisert && ((i.timer?.sum ?? 0) > 0 || (i.dg ?? []).some((k) => k.mnd.omsetning || k.hittil.omsetning)); }).map((a) => a.id)));
    setKommentar(Object.fromEntries(kandidater.map((a) => [a.id, finnes(a.id)?.kommentar ?? ""])));
  }, [periode, d.personrapporter?.length]); // eslint-disable-line react-hooks/exhaustive-deps
  const innhold = useMemo(() => new Map(kandidater.map((a) => [a.id, lagInnhold(a, d, periode)])), [periode, d]); // eslint-disable-line react-hooks/exhaustive-deps
  const salgOppdatert = (d.salgKategorier ?? []).reduce((m, x) => (x.oppdatert && x.oppdatert > m ? x.oppdatert : m), "");

  const publiser = async () => {
    const liste = kandidater.filter((a) => valgt.has(a.id));
    const nye = liste.filter((a) => !finnes(a.id)?.publisert).length, oppdateres = liste.length - nye;
    if (!liste.length || !window.confirm(`${[nye ? `Publisere ${nye} ${nye === 1 ? "ny" : "nye"}` : "", oppdateres ? `${nye ? "o" : "O"}ppdatere ${oppdateres} som allerede er publisert` : ""].filter(Boolean).join(" og ")} for ${periodeNavn(periode)}?\n\nTallene hentes på nytt. Hver ansatt ser bare sin egen rapport.`)) return;
    await kjor(() => api.lagrePersonrapporter(liste.map((a) => ({ ansatt_id: a.id, periode, innhold: innhold.get(a.id)!, kommentar: kommentar[a.id] ?? "", publiser: true }))), `${liste.length} rapporter er publisert`);
  };

  return (
    <section className="panel" id="personrapporter">
      <div className="row" style={{ justifyContent: "space-between", alignItems: "flex-end" }}>
        <h2 style={{ margin: 0 }}>Personlige rapporter</h2>
        <label className="field kort"><span className="label">Måned</span>
          <input type="month" value={periode.slice(0, 7)} max={idag.slice(0, 7)} onChange={(e) => e.target.value && setPeriode(`${e.target.value}-01`)} /></label>
      </div>
      <p className="small muted" style={{ margin: 0 }}>Hver ansatt får sin egen rapport og ser bare den. Snekkerne får timer på kunde mot interntid (lav interntid er bra).{harVisma(d) ? <> Butikk/prosjektleder, du og de som er merket «Salg i månedsrapporten» (f.eks. en snekker som står i butikken) får sitt eget salg fra Visma: totalt i måneden, og DG på vinduer, dører og takplater{salgOppdatert ? ` (oppdatert ${kl(salgOppdatert)})` : ""}.</> : null} Skriv gjerne et par ord til hver før du publiserer.</p>
      <div className="list">
        {kandidater.map((a) => {
          const f = finnes(a.id), i = innhold.get(a.id)!;
          const salg = i.dg ? (i.ikkeSelger ? "Ikke funnet som selger i Visma" : [i.totalt ? `Salg ${kr(i.totalt.mnd.omsetning)} (${pst(i.totalt.mnd.dg)})` : "", ...i.dg.map((k) => `${k.navn}: ${pst(k.mnd.dg)}`)].filter(Boolean).join(" · ")) : "";
          const timer = i.timer ? (i.timer.sum ? `${t2(i.timer.kunde)} t på kunde · ${pst(i.timer.andelIntern)} interntid` : "Ingen timer denne måneden") : "";
          const kort = [timer, salg].filter(Boolean).join(" · ");
          return (
            <div key={a.id} className="item" style={{ flexWrap: "wrap" }}>
              <label style={{ display: "flex", gap: 10, alignItems: "flex-start", minWidth: 0, flex: "1 1 240px" }}>
                <input type="checkbox" style={{ width: "auto", flex: "none", marginTop: 4 }} checked={valgt.has(a.id)}
                  onChange={(e) => { const n = new Set(valgt); if (e.target.checked) n.add(a.id); else n.delete(a.id); setValgt(n); }} />
                <div style={{ minWidth: 0 }}>
                  <div className="t">{a.navn} <span className="small muted">{`· ${[i.timer ? "timer" : "", i.dg ? "salg og DG" : ""].filter(Boolean).join(" og ")}`}</span></div>
                  <div className="s">{kort}</div>
                  {f?.publisert && <div className="s">Publisert {kl(f.publisert)} · {f.lest ? `lest ${kl(f.lest)}` : "ikke lest ennå"}</div>}
                </div>
              </label>
              <div className="acts">
                {f?.publisert && <button type="button" className="btn sm" onClick={() => kjor(() => api.sendPersonrapportEpost(f.id), `E-posten er sendt på nytt til ${a.navn.split(" ")[0]}`)}>Send e-post på nytt</button>}
                <button type="button" className="btn sm" onClick={() => setVis(vis === a.id ? null : a.id)}>{vis === a.id ? "Skjul" : "Vis"}</button>
              </div>
              {valgt.has(a.id) && (
                <div className="full"><input type="text" placeholder={`Et par ord til ${a.navn.split(" ")[0]} (valgfritt)`} value={kommentar[a.id] ?? ""} maxLength={4000}
                  onChange={(e) => setKommentar({ ...kommentar, [a.id]: e.target.value })} aria-label={`Kommentar til ${a.navn}`} /></div>
              )}
              {vis === a.id && <div className="full"><PersonrapportKort innhold={f?.publisert ? f.innhold : i} kommentar={f?.publisert ? f.kommentar : kommentar[a.id]} /></div>}
            </div>
          );
        })}
      </div>
      <div className="row">
        {(() => {
          const pub = kandidater.map((a) => finnes(a.id)).filter((f): f is NonNullable<typeof f> => !!f?.publisert);
          return pub.length > 0 && (
            <button className="btn" onClick={() => {
              if (!window.confirm(`Sende ${periodeNavn(periode)}-rapporten på e-post på nytt til ${pub.length} ansatte?`)) return;
              void kjor(async () => { for (const f of pub) await api.sendPersonrapportEpost(f.id); }, `${pub.length} e-poster er sendt på nytt`);
            }}>Send e-post på nytt til alle ({pub.length})</button>
          );
        })()}
        <button className="btn primary" disabled={!kandidater.some((a) => valgt.has(a.id))} onClick={publiser}>{kandidater.some((a) => valgt.has(a.id) && finnes(a.id)?.publisert) ? "Publiser / oppdater" : "Publiser"} for {kandidater.filter((a) => valgt.has(a.id)).length} valgte</button>
      </div>
      {harVisma(d) && <DgRegler />}
    </section>
  );
}

/** Leder: hvilke ord på ordrelinjene som gjør at salget regnes som vinduer, dører eller takplater */
function DgRegler() {
  const { d, kjor } = useApp();
  const [k, setK] = useState<DgKategori[]>(() => structuredClone(d.dgKategorier ?? []));
  useEffect(() => { setK(structuredClone(d.dgKategorier ?? [])); }, [d.dgKategorier]);
  // Siste måned med salg i kategorien, med de største linjene fra alle selgerne
  const siste = (id: string) => {
    const r = (d.salgKategorier ?? []).filter((x) => x.kategori === id);
    const m = r.reduce((n, x) => Math.max(n, x.aar * 12 + x.mnd), 0);
    const denne = r.filter((x) => x.aar * 12 + x.mnd === m);
    if (!denne.length) return undefined;
    const eksempler = denne.flatMap((x) => x.eksempler ?? []).sort((a, b) => Math.abs(b.omsetning) - Math.abs(a.omsetning));
    return { ...denne[0], eksempler };
  };
  const ord = (s: string) => s.split(",").map((x) => x.trim().toLowerCase()).filter(Boolean);
  const [prove, setProve] = useState("");
  const endret = JSON.stringify(k) !== JSON.stringify(d.dgKategorier ?? []);
  return (
    <details className="oppsett-under" style={{ marginTop: 12 }}>
      <summary><b>Hva regnes som vinduer, dører og takplater?</b> <span className="small muted">Salget sorteres etter teksten på ordrelinjen i Visma, så også «Diverse»-varenummer kommer med.</span></summary>
      {k.map((x, i) => {
        const s = siste(x.id);
        return (
          <fieldset key={x.id} style={{ border: "1px solid var(--line)", borderRadius: 10, padding: 12, marginTop: 10 }}>
            <legend className="label">{x.navn}</legend>
            <label className="field"><span className="label">Tas med når teksten inneholder (skill med komma)</span>
              <textarea rows={2} value={x.med.join(", ")} onChange={(e) => { const n = [...k]; n[i] = { ...x, med: ord(e.target.value) }; setK(n); }} /></label>
            <label className="field"><span className="label">… men ikke når den inneholder</span>
              <textarea rows={2} value={x.uten.join(", ")} onChange={(e) => { const n = [...k]; n[i] = { ...x, uten: ord(e.target.value) }; setK(n); }} /></label>
            {s?.eksempler?.length ? (
              <div className="small"><span className="label">Største linjer {periodeNavn(`${s.aar}-${String(s.mnd).padStart(2, "0")}-01`)}</span>
                <ul style={{ margin: "4px 0 0", paddingLeft: 18 }}>{s.eksempler.slice(0, 8).map((e, n) => <li key={`${n}-${e.tekst}`}>{e.tekst} – {kr(e.omsetning)} ({pst(e.omsetning ? Math.round((e.db / e.omsetning) * 1000) / 10 : null)})</li>)}</ul></div>
            ) : <p className="small muted" style={{ margin: 0 }}>Ingen salg hentet ennå.</p>}
          </fieldset>
        );
      })}
      <label className="field" style={{ marginTop: 10 }}><span className="label">Prøv en tekst fra en ordrelinje</span>
        <input type="text" value={prove} onChange={(e) => setProve(e.target.value)} placeholder="F.eks. Nordan vinduspakke ordre 123" />
        {prove.trim() && <span className="small">→ {k.find((x) => x.id === kategoriFor(prove, k))?.navn ?? "ikke med"}</span>}</label>
      <div className="row" style={{ marginTop: 8 }}>
        <button className="btn" disabled={!endret} onClick={() => kjor(() => api.lagreDgKategorier(k), "Lagret – tallene hentes på nytt fra Visma innen en time")}>Lagre reglene</button>
        {endret && <button className="btn" onClick={() => setK(structuredClone(d.dgKategorier ?? []))}>Angre</button>}
      </div>
    </details>
  );
}


