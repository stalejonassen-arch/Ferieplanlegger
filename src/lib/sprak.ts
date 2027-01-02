// Språk i brukerflaten. Norsk er grunnspråket; for polsk, engelsk og litauisk oversettes teksten på skjermen fortløpende
// (tekstnoder og placeholder/title/aria-label), slik at alle visninger får det uten å endre hver komponent.
// Det de ansatte selv skriver (prosjektnavn, kommentarer o.l.) treffer ikke ordlista og står urørt.
// Ordlistene er store og lastes bare når språket er valgt, så appen starter raskere for dem som bruker norsk.

export type Sprak = "nb" | "pl" | "en" | "lt";
export const SPRAK: Record<Sprak, string> = { nb: "Norsk", pl: "Polski", en: "English", lt: "Lietuvių" };
export const SPRAKENE = Object.keys(SPRAK) as Sprak[];
export const erSprak = (s: unknown): s is Sprak => typeof s === "string" && s in SPRAK;

let aktivt: Sprak = "nb";
let observer: MutationObserver | null = null;
type Ordbok = { tekst: Record<string, string>; maler: [string, string][] };
const ORDBOK: Partial<Record<Sprak, Ordbok>> = {};
const HENT: Record<Exclude<Sprak, "nb">, () => Promise<Ordbok>> = {
  pl: () => import("./pl").then((m) => ({ tekst: m.PL_TEKST, maler: m.PL_MALER })),
  en: () => import("./en").then((m) => ({ tekst: m.EN_TEKST, maler: m.EN_MALER })),
  lt: () => import("./lt").then((m) => ({ tekst: m.LT_TEKST, maler: m.LT_MALER })),
};
const kompilert = new Map<Sprak, (readonly [RegExp, string])[]>();
const maler = () => { let m = kompilert.get(aktivt); if (!m) { m = (ORDBOK[aktivt]?.maler ?? []).map(([rx, ut]) => [new RegExp(rx), ut] as const); kompilert.set(aktivt, m); } return m; };
const ATTR = ["placeholder", "title", "aria-label"];
const MND = /\b(mandag|tirsdag|onsdag|torsdag|fredag|lørdag|søndag|januar|februar|mars|april|mai|juni|juli|august|september|oktober|november|desember|jan|feb|mar|apr|jun|jul|aug|sep|okt|nov|des|man|tir|ons|tor|fre|lør|søn|i dag|i går)\b\.?/gi;
const KORT_PL: Record<string, string> = {
  januar: "stycznia", februar: "lutego", mars: "marca", april: "kwietnia", mai: "maja", juni: "czerwca", juli: "lipca", august: "sierpnia",
  september: "września", oktober: "października", november: "listopada", desember: "grudnia",
  jan: "sty", feb: "lut", mar: "mar", apr: "kwi", jun: "cze", jul: "lip", aug: "sie", sep: "wrz", okt: "paź", nov: "lis", des: "gru",
  mandag: "poniedziałek", tirsdag: "wtorek", onsdag: "środa", torsdag: "czwartek", fredag: "piątek", lørdag: "sobota", søndag: "niedziela",
  man: "pon", tir: "wt", ons: "śr", tor: "czw", fre: "pt", lør: "sob", søn: "nd", "i dag": "dzisiaj", "i går": "wczoraj",
};
const KORT_EN: Record<string, string> = {
  januar: "January", februar: "February", mars: "March", april: "April", mai: "May", juni: "June", juli: "July", august: "August",
  september: "September", oktober: "October", november: "November", desember: "December",
  jan: "Jan", feb: "Feb", mar: "Mar", apr: "Apr", jun: "Jun", jul: "Jul", aug: "Aug", sep: "Sep", okt: "Oct", nov: "Nov", des: "Dec",
  mandag: "Monday", tirsdag: "Tuesday", onsdag: "Wednesday", torsdag: "Thursday", fredag: "Friday", lørdag: "Saturday", søndag: "Sunday",
  man: "Mon", tir: "Tue", ons: "Wed", tor: "Thu", fre: "Fri", lør: "Sat", søn: "Sun", "i dag": "today", "i går": "yesterday",
};
const KORT_LT: Record<string, string> = {
  januar: "sausio", februar: "vasario", mars: "kovo", april: "balandžio", mai: "gegužės", juni: "birželio", juli: "liepos", august: "rugpjūčio",
  september: "rugsėjo", oktober: "spalio", november: "lapkričio", desember: "gruodžio",
  jan: "saus.", feb: "vas.", mar: "kov.", apr: "bal.", jun: "birž.", jul: "liep.", aug: "rugp.", sep: "rugs.", okt: "spal.", nov: "lapkr.", des: "gruod.",
  mandag: "pirmadienis", tirsdag: "antradienis", onsdag: "trečiadienis", torsdag: "ketvirtadienis", fredag: "penktadienis", lørdag: "šeštadienis", søndag: "sekmadienis",
  man: "pr", tir: "an", ons: "tr", tor: "kt", fre: "pn", lør: "š", søn: "s", "i dag": "šiandien", "i går": "vakar",
};
const KORT: Record<Exclude<Sprak, "nb">, Record<string, string>> = { pl: KORT_PL, en: KORT_EN, lt: KORT_LT };

// NS 8415–8417: når vi er underentreprenør, er motparten hovedentreprenøren. Skjermtekstene er da de samme som for
// byggherren med ett ord byttet, så ordlistene trenger ikke hver tekst to ganger: finnes ikke teksten, slås
// byggherre-utgaven opp, og ordet for byggherren byttes i oversettelsen.
const HE = /(?<!\p{L})([Hh])ovedentreprenør(ens|en)?(?!\p{L})/gu;
/** «hovedentreprenøren» → «byggherren» (alle bøyninger), så teksten kan slås opp i ordlista */
export const tilByggherre = (s: string) =>
  s.replace(HE, (_m, h: string, e?: string) => `${h === "H" ? "B" : "b"}yggherre${e === "ens" ? "ns" : e === "en" ? "n" : ""}`);
/** Ordet for byggherren i oversettelsen → hovedentreprenøren (lengste bøyning først; venstre side er et regex-uttrykk) */
const HE_ORD: Record<Exclude<Sprak, "nb">, [string, string][]> = {
  en: [["Client", "Main contractor"], ["client", "main contractor"]],
  // «inwestora» er både genitiv og akkusativ; «wykonawca» har to former (wykonawcy / wykonawcę)
  pl: [["(?<=(?:przez|na|[Pp]owiadom|zawiadomi|zawiadomić) )inwestora", "głównego wykonawcę"], ["Inwestorowi", "Głównemu wykonawcy"], ["inwestorowi", "głównemu wykonawcy"], ["Inwestorem", "Głównym wykonawcą"], ["inwestorem", "głównym wykonawcą"],
    ["Inwestorze", "Głównym wykonawcy"], ["inwestorze", "głównym wykonawcy"], ["Inwestora", "Głównego wykonawcy"], ["inwestora", "głównego wykonawcy"],
    ["Inwestor", "Główny wykonawca"], ["inwestor", "główny wykonawca"]],
  lt: [["Užsakovas", "Generalinis rangovas"], ["užsakovas", "generalinis rangovas"], ["Užsakovo", "Generalinio rangovo"], ["užsakovo", "generalinio rangovo"],
    ["Užsakovui", "Generaliniam rangovui"], ["užsakovui", "generaliniam rangovui"], ["Užsakovą", "Generalinį rangovą"], ["užsakovą", "generalinį rangovą"],
    ["Užsakovu", "Generaliniu rangovu"], ["užsakovu", "generaliniu rangovu"], ["Užsakove", "Generaliniame rangove"], ["užsakove", "generaliniame rangove"]],
};
export function hovedentreprenorI(s: string, sp: Exclude<Sprak, "nb">): string {
  return HE_ORD[sp].reduce((t, [fra, til]) => t.replace(new RegExp(`(?<!\\p{L})${fra}(?!\\p{L})`, "gu"), til), s);
}

/** Direkte treff i ordlista eller en mal (eventuelt bare malene `bare` godtar); null når teksten ikke finnes */
function slaaOpp(bok: Ordbok, s: string, bare?: (rx: RegExp) => boolean): string | null {
  const direkte = bok.tekst[s];
  if (direkte) return direkte;
  for (const [rx, ut] of maler()) if ((!bare || bare(rx)) && rx.test(s)) {
    // Datoer som settes inn i en mal («Innen mandag 4. jan.») må også oversettes.
    const kilde = s.includes("«") ? s : s.replace(DATO, datoOrd); // «…» er skrevet av brukeren
    return (rx.test(kilde) ? kilde : s).replace(rx, ut).replace(/\$\d/g, "");
  }
  return null;
}
const DATO = /(?:\b(?:man|tirs|ons|tors|fre|lør|søn)dag )?\b\d{1,2}\. (?:jan|feb|mar|apr|mai|jun|jul|aug|sep|okt|nov|des)\./g;
const datoOrd = (s: string) => { const k = KORT[aktivt as Exclude<Sprak, "nb">]; return s.replace(MND, (m) => k[m.toLowerCase().replace(/\.$/, "")] ?? m); };

/** Oversetter én tekst til det valgte språket, eller gir den tilbake uendret */
export function oversett(tekst: string): string {
  const bok = ORDBOK[aktivt];
  if (aktivt === "nb" || !bok) return tekst;
  const s = tekst.replace(/\s+/g, " ").trim();
  if (!s) return tekst;
  const fore = tekst.match(/^\s*/)![0], etter = tekst.match(/\s*$/)![0];
  HE.lastIndex = 0;
  if (HE.test(s)) {
    // Egne tekster og maler for hovedentreprenøren først, så byggherre-utgaven – før generelle maler som «Godkjent av (.+)»
    const egen = slaaOpp(bok, s, (rx) => rx.source.includes("hovedentrepren"));
    if (egen != null) return fore + egen + etter;
    const b = slaaOpp(bok, tilByggherre(s));
    if (b != null) return fore + hovedentreprenorI(b, aktivt) + etter;
  }
  const funnet = slaaOpp(bok, s);
  if (funnet != null) return fore + funnet + etter;
  // Datoer og korte tekster med måned/ukedag, f.eks. «10. okt.» eller «man 6.10»
  if (s.length < 300 && /\d/.test(s)) {
    const k = KORT[aktivt];
    const ny = s.replace(MND, (m) => k[m.toLowerCase().replace(/\.$/, "")] ?? m);
    if (ny !== s) return fore + ny + etter;
  }
  return tekst;
}

const original = new WeakMap<Node, string>();
function oversettNode(n: Node) {
  if (n.nodeType === Node.TEXT_NODE) {
    const p = n.parentElement;
    if (!p || p.closest("script, style, textarea, [data-ikke-oversett]")) return;
    const v = n.nodeValue ?? "";
    const ny = oversett(v);
    if (ny !== v) { original.set(n, v); n.nodeValue = ny; }
  } else if (n.nodeType === Node.ELEMENT_NODE) {
    const el = n as Element;
    if (el.closest("[data-ikke-oversett]")) return;
    for (const a of ATTR) { const v = el.getAttribute(a); if (v) { const ny = oversett(v); if (ny !== v) el.setAttribute(a, ny); } }
    const w = document.createTreeWalker(el, NodeFilter.SHOW_TEXT | NodeFilter.SHOW_ELEMENT);
    for (let c = w.nextNode(); c; c = w.nextNode()) {
      if (c.nodeType === Node.TEXT_NODE) oversettNode(c);
      else for (const a of ATTR) { const e = c as Element; const v = e.getAttribute(a); if (v) { const ny = oversett(v); if (ny !== v) e.setAttribute(a, ny); } }
    }
  }
}

/** Skru på språket for hele siden. Bytte tilbake til norsk laster siden på nytt. */
export async function settSprak(s: Sprak): Promise<void> {
  if (s === aktivt) return;
  const forrige = aktivt;
  aktivt = s;
  try { localStorage.setItem("sprak", s); } catch { /* privat modus */ }
  document.documentElement.lang = s;
  if (s === "nb" || forrige !== "nb") { observer?.disconnect(); observer = null; if (forrige !== "nb") { location.reload(); return; } }
  if (s === "nb") return;
  try { ORDBOK[s] ??= await HENT[s](); } catch { if (aktivt === s) aktivt = "nb"; return; } // uten nett: norsk til neste forsøk
  if (aktivt !== s) return;
  oversettNode(document.body);
  observer = new MutationObserver((ms) => {
    for (const m of ms) {
      if (m.type === "characterData") oversettNode(m.target);
      else if (m.type === "attributes") oversettNode(m.target);
      else m.addedNodes.forEach(oversettNode);
    }
  });
  observer.observe(document.body, { subtree: true, childList: true, characterData: true, attributes: true, attributeFilter: ATTR });
}

export const sprak = () => aktivt;
/** For tester: velg språk og ordliste uten å røre siden */
export function _settOrdbokForTest(s: Sprak, bok?: Ordbok) { aktivt = s; if (bok && s !== "nb") { ORDBOK[s] = bok; kompilert.delete(s); } }
/** Språket som sist ble brukt i denne nettleseren (før innlogging) */
export function lagretSprak(): Sprak {
  try { const s = localStorage.getItem("sprak"); return erSprak(s) ? s : "nb"; } catch { return "nb"; }
}
