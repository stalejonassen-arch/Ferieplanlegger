// ByggLogg Kontrakt: «Kan gi krav?» på Kontrakt-fanen (leder og prosjektleder).
// Appen leser dagbok, avvik og timebeskrivelser på prosjektet og foreslår saker. Prosjektleder oppretter saken
// eller sier at det ikke er relevant. Det er bare forslag – appen avgjør ingen juridiske spørsmål.
import { useApp } from "../App";
import { api } from "../lib/api";
import { kortDato } from "../lib/ferie";
import { NIVA_CHIP, SAKTYPER, mot, niva, type NsKontrakt } from "../lib/ns";
import { kravForslag, sakFraForslag, SE_TILBAKE, type KravForslag } from "../lib/kravForslag";

const KILDE: Record<KravForslag["kilde"], string> = { dagbok: "Dagbok", avvik: "Avvik", timer: "Timeføring" };

function fristTekst(f: KravForslag): string {
  if (f.dagerIgjen < 0) return `Varslingsfristen gikk ut ${kortDato(f.varsleInnen)}`;
  if (f.dagerIgjen === 0) return "Varsle i dag";
  return f.dagerIgjen === 1 ? "Varsle innen i morgen" : `Varsle innen ${kortDato(f.varsleInnen)}`;
}

export function KravForslagDel({ k, apne }: { k: NsKontrakt; apne: (sakId: string) => void }) {
  const { d, idag, kjor } = useApp();
  const liste = kravForslag(k, {
    dagbok: d.dagbok, avvik: d.avvik, timer: d.timer, saker: d.nsSaker ?? [], avvist: d.nsForslagAvvist ?? [],
  }, idag);
  const avvistAntall = (d.nsForslagAvvist ?? []).filter((x) => x.kontrakt_id === k.id).length;
  if (!liste.length) return null;
  const navn = (id: string | null) => d.ansatte.find((a) => a.id === id)?.navn.split(" ")[0] ?? "";

  const opprett = (f: KravForslag) => {
    let ny = "";
    return kjor(async () => {
      ny = await api.lagreNsSak({ kontrakt_id: k.id, ...sakFraForslag(f) });
      // Saken kan ikke kobles til en timeføring, så forslaget merkes som behandlet
      if (f.kilde === "timer") await api.avvisKravForslag({ kontrakt_id: k.id, kilde: f.kilde, kilde_id: f.kilde_id });
    }, mot("Saken er opprettet. Vurder den og varsle byggherren.", k.standard))
      .then((ok) => { if (ok && ny) setTimeout(() => apne(ny), 300); });
  };
  const avvis = (f: KravForslag) => kjor(() => api.avvisKravForslag({ kontrakt_id: k.id, kilde: f.kilde, kilde_id: f.kilde_id }), "Forslaget er fjernet");

  return (
    <section className="panel" id="kan-gi-krav">
      <h2 style={{ margin: 0 }}>Kan gi krav?</h2>
      <p className="small muted" style={{ margin: 0 }}>
        {mot(`Appen har lest dagbok, avvik og timeføringer de siste ${SE_TILBAKE} dagene og funnet noe som kan gi krav på tid eller penger, men som ikke er meldt som sak. Vurder hver av dem – fristen for å varsle byggherren går fra den dagen det skjedde.`, k.standard)}
      </p>
      <div className="list">
        {liste.map((f) => {
          const n = niva(f.varsleInnen, idag);
          const i = f.tekst.toLowerCase().indexOf(f.treff.toLowerCase());
          return (
            <div key={`${f.kilde}:${f.kilde_id}`} className="item" style={{ flexWrap: "wrap" }}>
              <div style={{ minWidth: 0, flex: "1 1 260px" }}>
                <div className="t">
                  {n !== "ok" && <span className={`chip ${NIVA_CHIP[n]}`}>{fristTekst(f)}</span>} {f.grunn}
                  <span className="small muted">{` · forslag: ${mot(SAKTYPER[f.type].navn, k.standard)}`}</span>
                </div>
                <div className="s">{`${KILDE[f.kilde]} ${kortDato(f.dato)}${navn(f.ansatt_id) ? ` · ${navn(f.ansatt_id)}` : ""}${n === "ok" ? ` · ${fristTekst(f)}` : ""}`}</div>
                <div className="s" style={{ whiteSpace: "pre-wrap" }}>
                  {i >= 0 ? <>«{f.tekst.slice(0, i)}<b>{f.tekst.slice(i, i + f.treff.length)}</b>{f.tekst.slice(i + f.treff.length)}»</> : `«${f.tekst}»`}
                </div>
              </div>
              <div className="acts">
                <button type="button" className="btn sm primary" onClick={() => void opprett(f)}>Opprett sak</button>
                <button type="button" className="btn sm" onClick={() => void avvis(f)}>Ikke relevant</button>
              </div>
            </div>
          );
        })}
      </div>
      {avvistAntall > 0 && <p className="small muted" style={{ margin: 0 }}>{avvistAntall === 1 ? "1 forslag er merket ikke relevant." : `${avvistAntall} forslag er merket ikke relevant.`}</p>}
    </section>
  );
}
