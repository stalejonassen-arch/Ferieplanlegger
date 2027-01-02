import { Befaringer } from "./views/Befaring";
import { MineServiceoppdrag, ServiceOppdrag } from "./views/Service";
import { MineTilbud, Tilbudsoppfolging } from "./views/Tilbud";
import { Ukesjekk } from "./views/Ukesjekk";
import { createContext, useCallback, useContext, useEffect, useMemo, useRef, useState } from "react";
import { api, feiltekst } from "./lib/api";
import { isoOf, type Ansatt, type Data, type Tema } from "./lib/ferie";
import { SPRAK, SPRAKENE, settSprak, type Sprak } from "./lib/sprak";
import { draktVariabler, SKIFER, SKOG } from "./lib/drakt";
import { Innlogging } from "./views/Innlogging";
import { MinFerie } from "./views/MinFerie";
import { Kalender } from "./views/Kalender";
import { Soknader } from "./views/Soknader";
import { Regler } from "./views/Regler";
import { Personvern } from "./views/Personvern";
import { Vilkar } from "./views/Vilkar";
import { Oppsett } from "./views/Oppsett";
import { Lonn } from "./views/Lonn";
import { Tidsplan } from "./views/Plan";
import { Ukestatus, Fristoversikt, Portefolje, passerteFrister } from "./views/Fristoversikt";
import { Leveranseoversikt } from "./views/Materiell";
import { Bestillingsoversikt } from "./views/Bestilling";
import { Reklamasjoner } from "./views/Reklamasjon";
import { bruker, type Modul } from "./lib/moduler";
import { Timer } from "./views/Timer";
import { Prosjekter } from "./views/Prosjekter";
import { Avvik } from "./views/Avvik";
import { AvvikOgHms, KvalitetFane, MineKontroller } from "./views/Egenkontroll";
import { Rapporter, lesRapport } from "./views/Rapporter";
import { Sykdom } from "./views/Sykdom";
import { Utstyr } from "./views/Utstyr";
import { Kompetanse } from "./views/Kompetanse";
import { trengerFornyelse } from "./lib/kompetanse";
import { periodeNavn, uleste } from "./lib/rapport";
import { ulestePerson } from "./lib/personrapport";
import { kanalNavn, uleste as ulesteMeldinger, type Lest, type Melding } from "./lib/chat";
import { Chat } from "./views/Chat";
import { FerieOversikt } from "./views/FerieOversikt";
import { LagreSomApp } from "./views/LagreSomApp";
import { KampanjeKort, KampanjerAv } from "./views/Kampanjer";
import { useSmal } from "./lib/useSmal";
import { Vaer, VaerVarsel } from "./views/Vaer";
import { firma, PROFIL } from "./lib/profil";
import { VarselBanner } from "./views/Varsler";
import { fornyPush } from "./lib/push";
import { anvendKo, erNettfeil, hentKo, hentKopi, koTekst, lagreKo, lagreKopi, slettKopi, type KoOp } from "./lib/offline";

type KoUtenId = { type: "stemple"; handling: "inn" | "bytt" | "ut"; prosjekt: string | null; beskrivelse: string; lunsj: number; til?: string } | { type: "time"; time: import("./lib/timer").NyTime };

/** Utfører én føring fra køen mot serveren */
async function utfor(op: KoOp) {
  if (op.type === "stemple") await api.stemple(op.handling, { prosjekt: op.prosjekt, beskrivelse: op.beskrivelse, lunsj: op.lunsj, til: op.til, tid: op.tid });
  else await api.lagreTime(op.time);
}

export interface Ctx {
  d: Data;
  meg: Ansatt;
  leder: boolean;
  aar: number;
  idag: string;
  /** Kjør en lagring, vis bekreftelse eller feilmelding, og hent data på nytt. */
  kjor: (fn: () => Promise<void>, ok?: string) => Promise<boolean>;
  /** Stempling og timeføring som legges i kø og sendes senere hvis det ikke er nett */
  kjorKo: (op: KoUtenId, ok?: string) => Promise<boolean>;
  /** Meldinger (chat) – lastes for seg selv og oppdateres i sanntid */
  chat: { meldinger: Melding[]; lest: Lest; oppdater: () => void; markerLest: (kanal: string) => void };
}
const AppCtx = createContext<Ctx>(null!);

/** Enkle strekikoner for hovedmenyen (vises i bunnmenyen på mobil) */
const IKON: Record<string, React.ReactNode> = {
  timer: <><circle cx="12" cy="13" r="8" /><path d="M12 9v4l3 2M9 2h6" /></>,
  chat: <><path d="M4 5h16v11H9l-5 4z" /><path d="M8 9h8M8 12h5" /></>,
  prosjekter: <><path d="M3 11 12 4l9 7" /><path d="M5 10v10h14V10" /><path d="M10 20v-5h4v5" /></>,
  befaring: <><rect x="5" y="4" width="14" height="17" rx="2" /><path d="M9 4V3h6v1" /><path d="M8.5 12.5l2.2 2.2 4.8-4.8" /><path d="M8 18h8" /></>,
  plan: <><rect x="3" y="5" width="18" height="15" rx="2" /><path d="M3 10h18M8 3v4M16 3v4" /><path d="M7 14h6M7 17h9" /></>,
  avvik: <><path d="M12 3 2 20h20L12 3z" /><path d="M12 10v4M12 17v.5" /></>,
  utstyr: <><path d="M14.7 6.3a4 4 0 0 0-5.4 5.2L3 17.8 6.2 21l6.3-6.3a4 4 0 0 0 5.2-5.4l-2.6 2.6-2.4-.6-.6-2.4z" /></>,
  rapporter: <><path d="M6 3h9l4 4v14H6z" /><path d="M9 12h7M9 16h7M9 8h3" /></>,
  min: <><rect x="3" y="5" width="18" height="16" rx="2" /><path d="M3 10h18M8 3v4M16 3v4" /></>,
  lonn: <><rect x="3" y="6" width="18" height="12" rx="2" /><circle cx="12" cy="12" r="2.5" /><path d="M6 9v.5M18 15v.5" /></>,
  oppsett: <><circle cx="12" cy="12" r="3" /><path d="M12 2v3M12 19v3M2 12h3M19 12h3M4.9 4.9l2.1 2.1M17 17l2.1 2.1M4.9 19.1 7 17M17 7l2.1-2.1" /></>,
};
/** Silhuett av kran og bygg i toppfeltet */
const SKYLINE = (
  <g fill="currentColor">
    <path d="M300 160V70h40v90zM345 160V95h30v65zM230 160v-50h55v50zM385 160V60h50v100zM440 160v-40h40v40z" opacity=".55" />
    <g fill="none" stroke="currentColor" strokeWidth="2.2">
      <path d="M408 160V18M418 160V18M408 30l10-10M408 50l10-10M408 70l10-10M408 90l10-10M408 110l10-10M408 130l10-10M408 150l10-10" />
      <path d="M300 18h210M300 28h210M330 18l-10 10M360 18l-10 10M390 18l-10 10M440 18l-10 10M470 18l-10 10M500 18l-10 10" />
      <path d="M413 4 300 18M413 4l97 14M413 4v14" />
      <path d="M330 28v34" /><path d="M324 62h12v8h-12z" />
    </g>
    <path d="M493 28h14v14h-14z" />
    <g opacity=".35"><path d="M306 80h6v6h-6zM318 80h6v6h-6zM306 96h6v6h-6zM318 96h6v6h-6zM393 72h7v7h-7zM407 72h7v7h-7zM393 88h7v7h-7zM421 88h7v7h-7z" fill="#FFCD00" /></g>
  </g>
);
export const useApp = () => useContext(AppCtx);

type Fane = "timer" | "chat" | "prosjekter" | "befaring" | "plan" | "avvik" | "utstyr" | "kurs" | "rapporter" | "syk" | "min" | "kal" | "sok" | "lonn" | "regler" | "oppsett" | "personvern" | "vilkar";
const lesFane = (): Fane => {
  const h = location.hash.slice(1);
  return (["timer", "chat", "prosjekter", "befaring", "plan", "avvik", "utstyr", "kurs", "rapporter", "syk", "min", "kal", "sok", "lonn", "regler", "oppsett", "personvern", "vilkar"] as const).includes(h as Fane) ? (h as Fane) : "timer";
};

export function App() {
  const [epost, setEpost] = useState<string | null | undefined>(undefined);
  const [d, setD] = useState<Data | null>(null);
  const [feil, setFeil] = useState<string | null>(null);
  const [fane, setFane] = useState<Fane>(lesFane);
  const idag = isoOf(new Date());
  const [aar, setAar] = useState(() => Number(idag.slice(0, 4)));
  const [toast, setToast] = useState<{ t: string; feil?: boolean } | null>(null);
  const toastTimer = useRef<number>();

  const visToast = (t: string, feil = false) => {
    setToast({ t, feil });
    clearTimeout(toastTimer.current);
    toastTimer.current = window.setTimeout(() => setToast(null), feil ? 5000 : 2600);
  };

  useEffect(() => {
    // Uten nett kan innloggingen ikke fornyes; da brukes sist innloggede e-post så appen kan vises og føre i kø
    const sist = () => { try { return localStorage.getItem("sist-epost"); } catch { return null; } };
    const sett = (e: string | null) => {
      if (e) { try { localStorage.setItem("sist-epost", e); } catch { /* privat modus */ } setEpost(e); }
      else setEpost(!navigator.onLine && api.modus !== "demo" ? sist() : null);
    };
    api.epost().then(sett).catch(() => sett(null));
    return api.onEpost((e) => { if (e) sett(e); else if (navigator.onLine) { const s = sist(); if (s) slettKopi(s); try { localStorage.removeItem("sist-epost"); } catch { /* */ } setEpost(null); } });
  }, []);

  // ---- Uten nett: sist hentede data og kø for stempling/timer
  const [ko, setKo] = useState<KoOp[]>([]);
  const koRef = useRef<KoOp[]>([]);
  const [utenNett, setUtenNett] = useState<string | null>(null);
  const [merApen, setMerApen] = useState(false);
  const smal = useSmal();
  const serverData = useRef<Data | null>(null);
  const megId = (x: Data | null) => x?.ansatte.find((a) => a.aktiv && a.epost?.toLowerCase() === epost?.toLowerCase())?.id;
  const settKo = (k: KoOp[]) => { koRef.current = k; setKo(k); if (epost) lagreKo(epost, k); };
  const vis = (x: Data) => setD(anvendKo(x, koRef.current, megId(x)));

  const last = useCallback(async () => {
    try {
      const x = await api.hent();
      serverData.current = x; vis(x); setFeil(null); setUtenNett(null);
      if (epost && api.modus !== "demo") lagreKopi(epost, x);
    } catch (e) {
      if (erNettfeil(e) && epost) {
        const k = serverData.current ? null : await hentKopi(epost);
        if (k) { serverData.current = k.d; vis(k.d); }
        setUtenNett((u) => u ?? k?.tid ?? new Date().toISOString());
        if (serverData.current) { setFeil(null); return; }
      }
      setFeil(feiltekst(e));
    }
  }, [epost]); // eslint-disable-line react-hooks/exhaustive-deps

  /** Sender køen i rekkefølge. Stopper ved nettfeil; avviste føringer tas ut og vises som feil. */
  const sender = useRef(false);
  const sendKo = useCallback(async () => {
    if (sender.current || !koRef.current.length) return;
    sender.current = true;
    let sendt = 0;
    try {
      while (koRef.current.length) {
        const op = koRef.current[0]!;
        try { await utfor(op); sendt++; }
        catch (e) {
          if (erNettfeil(e)) break;
          const kl = new Date(op.tid).toLocaleString("nb-NO", { weekday: "short", hour: "2-digit", minute: "2-digit" });
          visToast(`Kunne ikke lagre ${op.type === "stemple" ? "stemplingen" : "timeføringen"} fra ${kl}: ${feiltekst(e)}`, true);
        }
        settKo(koRef.current.slice(1));
      }
    } finally { sender.current = false; }
    if (sendt) { visToast(`${sendt} ${sendt === 1 ? "føring" : "føringer"} fra da du var uten nett er lagret`); await last(); }
  }, [last]); // eslint-disable-line react-hooks/exhaustive-deps

  useEffect(() => {
    if (!epost) { koRef.current = []; setKo([]); return; }
    // Vis siste kopi med en gang (rask oppstart), og hent køen som ikke er sendt
    if (api.modus !== "demo") {
      hentKo(epost).then((k) => { koRef.current = k; setKo(k); if (k.length) sendKo(); });
      hentKopi(epost).then((k) => { if (k && !serverData.current) { serverData.current = k.d; vis(k.d); } });
    }
    const paa = () => { sendKo().then(last); };
    window.addEventListener("online", paa);
    const i = window.setInterval(() => { if (koRef.current.length) sendKo(); }, 30000);
    return () => { window.removeEventListener("online", paa); clearInterval(i); };
  }, [epost]); // eslint-disable-line react-hooks/exhaustive-deps

  useEffect(() => {
    if (!epost) { setD(null); return; }
    last();
    const stopp = api.abonner(last);
    const synlig = () => { if (document.visibilityState === "visible") last(); };
    document.addEventListener("visibilitychange", synlig);
    return () => { stopp(); document.removeEventListener("visibilitychange", synlig); };
  }, [epost, last]);

  useEffect(() => {
    const f = () => setFane(lesFane());
    window.addEventListener("hashchange", f);
    return () => window.removeEventListener("hashchange", f);
  }, []);

  const meg = useMemo(
    () => d?.ansatte.find((a) => a.aktiv && a.epost?.toLowerCase() === epost?.toLowerCase()),
    [d, epost],
  );
  // Push-varsler: hold abonnementet oppdatert i databasen
  useEffect(() => { if (meg?.id) fornyPush(); }, [meg?.id]);
  // Den ansattes språk følger med fra databasen
  useEffect(() => { if (meg?.sprak) settSprak(meg.sprak); }, [meg?.sprak]);
  const [tema, settTema] = useState<Tema>(() => { if (PROFIL.id === "thaugland") return PROFIL.tema; try { return (localStorage.getItem("tema") as Tema) || "skog"; } catch { return "skog"; } });
  // Egen fargevalg vinner; ellers bedriftens standardfarger
  useEffect(() => { const t = meg?.tema ?? d?.bedrift?.tema; if (t) settTema(t); }, [meg?.tema, d?.bedrift?.tema]);
  const drakt = d?.drakt ?? null;
  // Firmafarger uten lagret drakt (fjernet av leder) blir ByggLogg-blå
  const visTema: Tema = tema === "egen" && !drakt && d ? "skog" : tema;
  useEffect(() => {
    const rot = document.documentElement;
    // «Skog og messing» og «Skifer og kobber» er firmafarge-oppsettet med ByggLoggs egne farger og egen bakgrunn
    const egne = visTema === "skifer" ? SKIFER : visTema === "skog" ? SKOG : null;
    rot.dataset.tema = egne ? "egen" : visTema;
    if (visTema === "skifer") rot.dataset.skifer = ""; else delete rot.dataset.skifer;
    if (visTema === "skog") rot.dataset.skog = ""; else delete rot.dataset.skog;
    const vars = egne ? draktVariabler(egne) : visTema === "egen" && drakt ? draktVariabler(drakt) : {};
    for (const k of Array.from(rot.style)) if (k.startsWith("--")) rot.style.removeProperty(k);
    for (const [k, v] of Object.entries(vars)) rot.style.setProperty(k, v);
    document.querySelector('meta[name="theme-color"]')?.setAttribute("content", visTema === "egen" || egne ? (vars["--navy"] ?? "#0B1F5C") : visTema === "fargerik" ? "#D6409F" : visTema === "mork" ? "#000000" : visTema === "byggfag" ? "#0B1F5C" : visTema === "bfportal" ? "#F8F9FA" : visTema === "thaugland" ? "#1D1D1B" : "#F6F2EB");
    if (PROFIL.id !== "thaugland") try { localStorage.setItem("tema", tema); } catch { /* privat modus */ }
  }, [tema, visTema, drakt?.hoved, drakt?.aksent]);

  const kjor = useCallback(async (fn: () => Promise<void>, ok?: string) => {
    try { await fn(); if (ok) visToast(ok); await last(); return true; }
    catch (e) { visToast(erNettfeil(e) ? "Ingen nett akkurat nå. Prøv igjen når du har dekning." : feiltekst(e), true); await last(); return false; }
  }, [last]);

  /** Stempling/timer: prøv med en gang; uten nett legges den i kø med tidspunktet nå og sendes senere */
  const kjorKo = useCallback(async (u: KoUtenId, ok?: string) => {
    const op = { ...u, id: Math.random().toString(36).slice(2), tid: new Date().toISOString() } as KoOp;
    if (!koRef.current.length) {
      try { await utfor(op); if (ok) visToast(ok); await last(); return true; }
      catch (e) { if (!erNettfeil(e)) { visToast(feiltekst(e), true); await last(); return false; } }
    }
    settKo([...koRef.current, op]);
    if (serverData.current) vis(serverData.current);
    setUtenNett((x) => x ?? new Date().toISOString());
    visToast("Uten nett – lagres automatisk når du får dekning igjen");
    if (navigator.onLine) sendKo();
    return true;
  }, [last]); // eslint-disable-line react-hooks/exhaustive-deps

  // ---- Meldinger
  const [meldinger, setMeldinger] = useState<Melding[]>([]);
  const [lest, setLest] = useState<Lest>({});
  const forrige = useRef<Set<string> | null>(null);
  const lastChat = useCallback(async () => {
    try { const [m, l] = await Promise.all([api.meldinger(), api.kanalLest()]); setMeldinger(m); setLest(l); } catch { /* prøver igjen senere */ }
  }, []);
  useEffect(() => {
    if (!epost) { setMeldinger([]); forrige.current = null; return; }
    lastChat();
    const stopp = api.abonnerMeldinger(lastChat);
    const synlig = () => { if (document.visibilityState === "visible") lastChat(); };
    document.addEventListener("visibilitychange", synlig);
    return () => { stopp(); document.removeEventListener("visibilitychange", synlig); };
  }, [epost, lastChat]);
  const markerLest = useCallback((kanal: string) => {
    setLest((l) => ({ ...l, [kanal]: new Date().toISOString() }));
    api.markerKanalLest(kanal).catch(() => {});
  }, []);
  // Varsel på telefon/PC når det kommer nye meldinger fra andre og appen ikke er i bruk
  useEffect(() => {
    if (!meg) return;
    const ids = new Set(meldinger.map((m) => m.id));
    if (forrige.current) {
      const nye = meldinger.filter((m) => !forrige.current!.has(m.id) && m.ansatt_id !== meg.id);
      const iChat = location.hash === "#chat";
      if (nye.length && (document.visibilityState !== "visible" || !iChat) && "Notification" in window && Notification.permission === "granted") {
        const m = nye[nye.length - 1]!;
        const fra = d?.ansatte.find((a) => a.id === m.ansatt_id)?.navn ?? "";
        const hvor = d ? kanalNavn(m.kanal, meg.id, d.ansatte, d.prosjekter) : "";
        try {
          navigator.serviceWorker?.getRegistration().then((reg) => {
            const tittel = m.kanal.startsWith("dm:") ? fra : `${fra} · ${hvor}`;
            const opts = { body: m.tekst || "📷 Bilde", tag: m.kanal, icon: "/icon-192.png", data: { url: "/#chat" } };
            if (reg) reg.showNotification(tittel, opts); else new Notification(tittel, opts);
          });
        } catch { /* ikke støttet */ }
      }
    }
    forrige.current = ids;
  }, [meldinger]); // eslint-disable-line react-hooks/exhaustive-deps

  if (epost === undefined) return <div className="wrap"><div className="empty">Starter …</div></div>;
  if (!epost) return <Innlogging />;
  if (feil && !d) return <Skall><div className="panel"><h2>Noe gikk galt</h2><p>{feil}</p><div><button className="btn" onClick={last}>Prøv igjen</button></div></div></Skall>;
  if (!d) return <Skall><div className="empty">Henter ByggLogg …</div></Skall>;
  if (!meg) {
    return (
      <Skall epost={epost}>
        <div className="panel">
          <h2>Du har ikke tilgang ennå</h2>
          <p>Du er logget inn som <b>{epost}</b>, men den adressen er ikke registrert som ansatt. Be leder legge den inn under Oppsett, og last siden på nytt.</p>
          <div className="row"><button className="btn" onClick={last}>Sjekk igjen</button><button className="btn" onClick={() => api.loggUt()}>Logg ut</button></div>
        </div>
      </Skall>
    );
  }

  const leder = meg.rolle === "leder";
  const venter = d.soknader.filter((s) => s.status === "venter").length;
  const aapneAvvik = d.avvik.filter((a) => (leder && a.status === "apen") || (a.ansvarlig_id === meg.id && a.status !== "lukket")).length;
  // Hovedfaner. Ferie, kalender, søknader og regler er samlet under «Ferie».
  const FERIE: Fane[] = ["min", "syk", "kal", "sok", "regler"];
  const planlegger = leder || !!meg?.prosjektleder;
  // Leder, prosjektleder og faglig leder styrer egenkontrollen (fanen heter «Kvalitet» for dem)
  const kontrollor = bruker(d, "egenkontroll") && (planlegger || !!meg?.faglig_leder);
  const b = (m: Modul) => bruker(d, m);
  // Reklamasjoner som er gitt til meg og ikke er ferdige
  const mineReklamasjoner = b("reklamasjon") ? (d.reklamasjoner ?? []).filter((r) => r.ansvarlig_id === meg.id && (r.status === "godkjent" || (r.status === "utbedret" && !r.signatur))).length : 0;
  // NS-frister på tvers av prosjektene (Kontrakt-modulen), for leder og prosjektleder
  const visFrister = planlegger && b("kontrakt") && (d.kontrakter ?? []).length > 0;
  const visPlanFane = b("plan") || (planlegger && (b("materiell") || b("bestilling") || b("reklamasjon"))) || mineReklamasjoner > 0 || visFrister;
  const faner: [Fane, string][] = [["timer", "Timer"], ...(b("chat") ? [["chat", "Chat"] as [Fane, string]] : []), ["prosjekter", "Prosjekter"],
    ...(b("befaring") ? [["befaring", "Befaring"] as [Fane, string]] : []),
    ...(visPlanFane ? [["plan", planlegger ? "Butikk/prosjektleder" : "Plan"] as [Fane, string]] : []),
    ...(b("avvik") || b("hms") || kontrollor ? [["avvik", kontrollor ? "Kvalitet" : b("hms") ? "HMS" : "Avvik"] as [Fane, string]] : []),
    ...(b("utstyr") ? [["utstyr", "Utstyr"] as [Fane, string]] : b("kurs") ? [["kurs", "Kurs og bevis"] as [Fane, string]] : []),
    ...(b("rapporter") ? [["rapporter", "Rapporter"] as [Fane, string]] : []),
    ["min", "Fravær"], ...(leder ? [["lonn", "Lønn"] as [Fane, string], ["oppsett", "Oppsett"] as [Fane, string]] : [])];
  const ferieFaner: [Fane, string][] = [["min", "Ferie"], ["syk", "Syk"], ["kal", "Kalender"], ...(leder ? [["sok", "Søknader"] as [Fane, string]] : []), ["regler", "Regler"]];
  const nyeRapporter = uleste(d.rapporter, d.lest, meg.id);
  const nyePersonlige = ulestePerson(d.personrapporter, meg.id);
  const aktiv = faner.some(([f]) => f === fane) || ferieFaner.some(([f]) => f === fane) || (fane === "kurs" && bruker(d, "kurs")) || fane === "personvern" || fane === "vilkar" ? fane : "timer";
  const iFerie = FERIE.includes(aktiv);
  const iUtstyr = aktiv === "utstyr" || aktiv === "kurs";
  const kursVarsel = trengerFornyelse((d.kompetanse ?? []).filter((k) => leder || k.ansatt_id === meg.id), idag).length;
  const velg = (f: Fane) => { history.replaceState(null, "", `#${f}`); setFane(f); };
  /** Mobil: med mer enn fem faner vises de fire første, resten under «Mer» */
  const mange = faner.length > 5;
  const valgt = (f: Fane) => aktiv === f || (f === "min" && iFerie) || (f === "utstyr" && iUtstyr);
  const y0 = Number(idag.slice(0, 4));
  // Butikk/prosjektleder: nye bestillinger. Alle andre: SJA de ikke har kvittert på.
  // Butikk/prosjektleder: også nye reklamasjoner som ikke er vurdert. Den som har fått en reklamasjon: den også.
  const planVarsel = (planlegger ? (bruker(d, "bestilling") ? (d.bestillinger ?? []).filter((x) => x.status === "ny").length : 0)
      + (bruker(d, "reklamasjon") ? (d.reklamasjoner ?? []).filter((r) => r.status === "ny").length : 0)
      + (visFrister ? passerteFrister(d, idag) : 0)
    : (bruker(d, "sja") ? (d.sja ?? []).filter((s) => s.deltakere.includes(meg.id) && !s.kvittert[meg.id]).length : 0) + mineReklamasjoner);
  const ulestChat = [...ulesteMeldinger(meldinger, lest, meg.id).values()].reduce((a, b) => a + b, 0);
  document.title = ulestChat ? `(${ulestChat}) ByggLogg` : "ByggLogg";
  const merke = (f: Fane) => f === "min" ? (leder ? venter : 0) : f === "chat" ? ulestChat : f === "avvik" ? aapneAvvik : f === "plan" ? planVarsel
    : f === "befaring" ? (d.befaringer ?? []).filter((x) => x.status === "apen" && x.utfort_av === meg.id).length
    : f === "utstyr" ? kursVarsel : f === "rapporter" ? nyeRapporter.length + nyePersonlige.length : 0;

  // Mobil: språk, farger og utlogging ligger under «Mer», så stemplingen kommer høyere opp. Uten «Mer» (få faner) står de i toppen som før.
  const iMer = smal && mange;
  const sprakvalg = (
    <select aria-label="Språk" className="sprakvalg" value={meg.sprak ?? "nb"} data-ikke-oversett
              onChange={(e) => { const s = e.target.value as Sprak; kjor(() => api.settMittSprak(s)).then(() => settSprak(s)); }}>
              {SPRAKENE.map((k) => <option key={k} value={k}>{SPRAK[k]}</option>)}
            </select>
  );
  const fargevalg = (
    <select aria-label="Farger" className="temavalg" value={visTema}
              onChange={(e) => { const t = e.target.value as Tema; settTema(t); kjor(() => api.settMittTema(t)); }}>
              {(PROFIL.id === "thaugland" || d.bedrift?.tema === "thaugland") && <option value="thaugland">{PROFIL.id === "thaugland" ? "Thaugland" : "Rød og grå"}</option>}{drakt && <option value="egen">Firmafarger</option>}<option value="skog">Skog og messing</option><option value="skifer">Skifer og kobber</option><option value="byggfag">ByggLogg-blå</option><option value="bfportal">Lys blå</option><option value="standard">Skandinavisk</option><option value="fargerik">Fargerik</option><option value="mork">Mørk</option>
            </select>
  );

  return (
    <AppCtx.Provider value={{ d, meg, leder, aar, idag, kjor, kjorKo, chat: { meldinger, lest, oppdater: lastChat, markerLest } }}>
      <div className="wrap">
        <div className={`toppfelt${iMer ? " lav" : ""}`}>
        <svg className="skyline" viewBox="0 0 520 160" preserveAspectRatio="xMaxYMax meet" aria-hidden="true">{SKYLINE}</svg>
        <header className="top">
          <div className={d.logo ? "brand-rad" : undefined}>
            {d.logo && <img className={d.logoMork ? "firmalogo" : "firmalogo plate"} src={d.logoMork ?? d.logo} alt={firma(d.bedrift).undertittel} />}
            <div className="brand"><small>{firma(d.bedrift).undertittel}</small>
              <h1><svg className="hjelm" viewBox="0 0 64 64" aria-hidden="true"><path d="M6 30 L32 9 L58 30" strokeWidth="7" /><path d="M15 27 V55 H49 V27" strokeWidth="6" /><path d="M23 41 L30 48 L42 35" strokeWidth="6" /></svg><span className="ord">Bygg<span>Logg</span></span></h1></div>
          </div>
          <div className="who">
            <span className="small muted" data-ikke-oversett>{meg.navn}</span>{leder && <span className="small muted">· leder</span>}
            {!iMer && <>{sprakvalg}{fargevalg}</>}
            {!iMer && <button className="btn sm" onClick={() => api.loggUt()}>Logg ut</button>}
          </div>
        </header>
        <nav className="tabs hoved" role="tablist">
          {faner.map(([f, navn], i) => (
            <button key={f} role="tab" className={mange && i >= 4 ? "ekstra" : undefined} aria-selected={valgt(f)} onClick={() => { setMerApen(false); velg(f); }}
              ref={(el) => { if (el && valgt(f)) el.scrollIntoView({ block: "nearest", inline: "nearest" }); }}>
              <svg className="ikon" viewBox="0 0 24 24" fill="none" stroke="currentColor" strokeWidth="1.8" strokeLinecap="round" strokeLinejoin="round" aria-hidden="true">{IKON[f]}</svg>
              {f === "plan" && navn.length > 12 ? <><span className="fane-lang">{navn}</span><span className="fane-kort">Plan</span></> : navn}{merke(f) > 0 && <span className="badge">{merke(f)}</span>}
            </button>
          ))}
          {mange && (
            <button className="mer" aria-expanded={merApen} aria-selected={!merApen && faner.slice(4).some(([f]) => valgt(f))} onClick={() => setMerApen(!merApen)}>
              <svg className="ikon" viewBox="0 0 24 24" fill="none" stroke="currentColor" strokeWidth="1.8" strokeLinecap="round" aria-hidden="true"><circle cx="5" cy="12" r="1.6" /><circle cx="12" cy="12" r="1.6" /><circle cx="19" cy="12" r="1.6" /></svg>
              Mer{faner.slice(4).reduce((s, [f]) => s + merke(f), 0) > 0 && <span className="badge">{faner.slice(4).reduce((s, [f]) => s + merke(f), 0)}</span>}
            </button>
          )}
        </nav>
        {mange && merApen && (
          <div className="mer-ark" role="menu" onClick={() => setMerApen(false)}>
            <div className="mer-liste" onClick={(e) => e.stopPropagation()}>
              {faner.slice(4).map(([f, navn]) => (
                <button key={f} role="menuitem" aria-current={valgt(f) || undefined} onClick={() => { setMerApen(false); velg(f); }}>
                  <svg className="ikon" viewBox="0 0 24 24" fill="none" stroke="currentColor" strokeWidth="1.8" strokeLinecap="round" strokeLinejoin="round" aria-hidden="true">{IKON[f]}</svg>
                  <span>{navn}</span>{merke(f) > 0 && <span className="badge">{merke(f)}</span>}
                </button>
              ))}
              {iMer && (
                <div className="mer-valg">
                  <label><span>Språk</span>{sprakvalg}</label>
                  <label><span>Farger</span>{fargevalg}</label>
                  <button className="btn" onClick={() => api.loggUt()}>Logg ut av appen</button>
                </div>
              )}
            </div>
          </div>
        )}
        </div>

        <LagreSomApp />

        {api.modus === "demo" && (
          <div className="banner"><span><span className="chip demo">Demo</span> Prøveversjon med eksempeldata. Alt du gjør her er bare på lek og forsvinner når du lukker siden – ingenting påvirker den ekte ByggLogg. <a href="https://bygglogg.app" target="_blank" rel="noopener">Les mer om ByggLogg</a></span>{import.meta.env.VITE_PLATTFORM_SUPABASE_URL && PROFIL.id !== "thaugland" && <a className="btn sm" href="?demo=av">Avslutt demo</a>}</div>
        )}

        {(utenNett || ko.length > 0) && (
          <div className="banner uten-nett" role="status"><span>{utenNett
            ? `📵 Uten nett – viser det som ble hentet ${new Date(utenNett).toLocaleString("nb-NO", { weekday: "short", hour: "2-digit", minute: "2-digit" })}.`
            : "Sender det du førte uten nett …"}{ko.length ? ` ${koTekst(ko)} venter og sendes automatisk.` : ""}</span>
            {utenNett && <button className="btn sm" onClick={() => { sendKo().then(last); }}>Prøv nå</button>}</div>
        )}
        {nyePersonlige[0] && aktiv !== "rapporter" && b("rapporter") && (
          <div className="banner"><span>Din månedsrapport for <b>{periodeNavn(nyePersonlige[0].periode)}</b> er klar</span>
            <button className="btn sm primary" onClick={() => velg("rapporter")}>Se den</button></div>
        )}
        {nyeRapporter[0] && aktiv !== "rapporter" && b("rapporter") && (
          <div className="banner"><span>Ny rapport: <b>{nyeRapporter[0].tittel}</b></span>
            <button className="btn sm primary" onClick={() => lesRapport(nyeRapporter[0], kjor)}>Les nå</button></div>
        )}


        {iUtstyr && b("utstyr") && b("kurs") && (
          <nav className="tabs undertabs" role="tablist">
            <button role="tab" aria-selected={aktiv === "utstyr"} onClick={() => velg("utstyr")}>Utstyr</button>
            <button role="tab" aria-selected={aktiv === "kurs"} onClick={() => velg("kurs")}>Kurs og bevis{kursVarsel > 0 && <span className="badge">{kursVarsel}</span>}</button>
          </nav>
        )}

        {aktiv === "timer" && <><VarselBanner /><Timer ukesjekk={leder && <Ukesjekk />} varsel={b("vaer") && <VaerVarsel />}
          oppgaver={<>{b("service") && <MineServiceoppdrag />}{b("egenkontroll") && <MineKontroller />}{b("tilbud") && <MineTilbud />}</>}
          info={<>{b("vaer") && <Vaer />}{b("kampanjer") && <KampanjeKort />}</>} />{b("kampanjer") && <KampanjerAv />}</>}
        {aktiv === "chat" && <Chat />}
        {aktiv === "befaring" && <Befaringer />}
        {aktiv === "prosjekter" && <Prosjekter etterListen={<>{b("service") && <ServiceOppdrag />}{b("tilbud") && <Tilbudsoppfolging />}</>} />}
        {aktiv === "avvik" && (kontrollor ? <KvalitetFane medAvvik={b("avvik")} medHms={b("hms")} /> : b("hms") ? <AvvikOgHms medAvvik={b("avvik")} /> : <Avvik />)}
        {aktiv === "utstyr" && <Utstyr />}
        {aktiv === "kurs" && <Kompetanse />}
        {aktiv === "rapporter" && <Rapporter />}
        {iFerie && (
          <div className="ferie-flate">
          <div className="row" style={{ justifyContent: "space-between" }}>
            <nav className="tabs undertabs" role="tablist" style={{ flex: 1 }}>
              {ferieFaner.map(([f, navn]) => (
                <button key={f} role="tab" aria-selected={aktiv === f} onClick={() => velg(f)}>
                  {navn}{f === "sok" && venter > 0 && <span className="badge">{venter}</span>}
                </button>
              ))}
            </nav>
            {aktiv !== "syk" && <select id="aar" aria-label="Ferieår" value={aar} onChange={(e) => setAar(Number(e.target.value))}>
              {[y0 - 1, y0, y0 + 1].map((y) => <option key={y} value={y}>Ferieår {y}</option>)}
            </select>}
          </div>
            {(aktiv === "min" || aktiv === "sok") && <FerieOversikt />}
            {aktiv === "syk" && <Sykdom />}
            {aktiv === "min" && <MinFerie />}
            {aktiv === "kal" && <Kalender />}
            {aktiv === "sok" && <Soknader />}
            {aktiv === "regler" && <Regler />}
          </div>
        )}
        {aktiv === "lonn" && <Lonn />}
        {aktiv === "plan" && <>{visFrister && <Fristoversikt />}{visFrister && leder && <Ukestatus />}{visFrister && leder && <Portefolje />}{planlegger && b("bestilling") && <Bestillingsoversikt />}{b("reklamasjon") && (planlegger || mineReklamasjoner > 0) && <Reklamasjoner />}{b("plan") && <Tidsplan />}{planlegger && b("materiell") && <Leveranseoversikt />}</>}
        {aktiv === "oppsett" && <Oppsett />}
        {aktiv === "personvern" && <Personvern bedrift={d.bedrift} sprak={meg.sprak ?? "nb"} lukk={() => velg("timer")} tilVilkar={() => { velg("vilkar"); window.scrollTo(0, 0); }} />}
        {aktiv === "vilkar" && <Vilkar sprak={meg.sprak ?? "nb"} lukk={() => velg("timer")} tilPersonvern={() => { velg("personvern"); window.scrollTo(0, 0); }} />}
        <div className="small muted" style={{ textAlign: "center", margin: "18px 0 90px" }}>
          <a href="#personvern" onClick={(e) => { e.preventDefault(); velg("personvern"); window.scrollTo(0, 0); }}>Personvern</a>
          {" · "}<a href="#vilkar" onClick={(e) => { e.preventDefault(); velg("vilkar"); window.scrollTo(0, 0); }}>Avtalevilkår</a>
          {" · "}<a href="https://bygglogg.app" target="_blank" rel="noopener">ByggLogg fra Jonassen AS</a>
        </div>
      </div>
      {toast && <div className={`toast${toast.feil ? " feil" : ""}`} role="status">{toast.t}</div>}
    </AppCtx.Provider>
  );
}

function Skall({ children, epost }: { children: React.ReactNode; epost?: string }) {
  return (
    <div className="wrap">
      <header className="top">
        <div className="brand"><small>{PROFIL.undertittel}</small><h1>ByggLogg</h1></div>
        {epost && <button className="btn sm" onClick={() => api.loggUt()}>Logg ut</button>}
      </header>
      {children}
    </div>
  );
}
