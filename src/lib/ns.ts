// ByggLogg Kontrakt: regler per NS-standard og fristmotoren.
// Appen holder orden på frister og varsler – den avgjør ingen juridiske spørsmål.
// Regeltabellen skal kvalitetssikres av advokat før bruk i drift. Teksten i standardene gjengis ikke,
// bare punktnumre (Standard Norge har opphavsretten).

export type Standard = "8405" | "8406" | "8407" | "8415" | "8416" | "8417";
export type SakType = "endring" | "irregulaer" | "medvirkning" | "forsering" | "plunder_heft" | "rigg_drift" | "indeks" | "mengde" | "annet";
export type SakStatus = "ny" | "varslet" | "krav" | "avklart" | "avvist" | "bestridt" | "lukket";

export const STANDARDER: Record<Standard, { navn: string; rolle: "hoved" | "under"; speiler: "8405" | "8406" | "8407" }> = {
  "8405": { navn: "NS 8405 Utførelsesentreprise", rolle: "hoved", speiler: "8405" },
  "8406": { navn: "NS 8406 Forenklet utførelsesentreprise", rolle: "hoved", speiler: "8406" },
  "8407": { navn: "NS 8407 Totalentreprise", rolle: "hoved", speiler: "8407" },
  "8415": { navn: "NS 8415 Underentreprise (utførelse)", rolle: "under", speiler: "8405" },
  "8416": { navn: "NS 8416 Forenklet underentreprise", rolle: "under", speiler: "8406" },
  "8417": { navn: "NS 8417 Underentreprise (totalentreprise)", rolle: "under", speiler: "8407" },
};

/** Den vi varsler: byggherren, eller hovedentreprenøren når vi er underentreprenør (NS 8415–8417) */
export const motpart = (std: Standard) => (STANDARDER[std].rolle === "under" ? "hovedentreprenøren" : "byggherren");
/** Skjermtekst skrevet for byggherren, tilpasset kontrakten: på NS 8415–8417 står «hovedentreprenøren» i stedet (alle bøyninger).
 *  «Byggherreforskriften» o.l. røres ikke. Uten standard står teksten urørt. */
export function mot(tekst: string, std: Standard | null | undefined): string {
  if (!std || STANDARDER[std]?.rolle !== "under") return tekst;
  return tekst.replace(/(?<!\p{L})([Bb])yggherre(ns|n)?(?!\p{L})/gu, (_m, b: string, e?: string) => `${b === "B" ? "H" : "h"}ovedentreprenør${e === "ns" ? "ens" : e === "n" ? "en" : ""}`);
}

export const SAKTYPER: Record<SakType, { navn: string; hjelp: string }> = {
  endring: { navn: "Endringsordre", hjelp: "Byggherren har bestilt en endring skriftlig." },
  irregulaer: { navn: "Pålegg uten endringsordre", hjelp: "Noen fra byggherren ber om noe som ikke står i kontrakten." },
  medvirkning: { navn: "Svikt fra byggherren", hjelp: "Tegninger, beslutninger, underlag eller andres arbeid kommer for sent eller er feil." },
  forsering: { navn: "Forsering", hjelp: "Byggherren holder fast på en frist vi mener vi har krav på å få forlenget." },
  plunder_heft: { navn: "Plunder og heft", hjelp: "Mange små forstyrrelser gjør arbeidet tregere enn planlagt." },
  rigg_drift: { navn: "Rigg og drift", hjelp: "Endringene gir økte kostnader til rigg og drift." },
  indeks: { navn: "Indeksregulering", hjelp: "Prisstigning som skal reguleres etter kontrakten." },
  mengde: { navn: "Økte mengder", hjelp: "Mengdene blir vesentlig større enn i kontrakten." },
  annet: { navn: "Annet", hjelp: "Noe annet som kan gi krav på tid eller penger." },
};

/** Er varslingsfristen for denne typen preklusiv (kravet kan tapes) etter standarden?
 *  NS 8405/8407 (og 8415/8417): stort sett ja. NS 8406 (og 8416): i langt mindre grad, men passivitet kan likevel koste. */
export function preklusiv(std: Standard, type: SakType): boolean {
  const s = STANDARDER[std].speiler;
  if (type === "endring" || type === "annet") return false;
  if (s === "8406") return false; // i langt mindre grad preklusivt – fristen vises likevel
  return true;
}

/** Punkt i standarden saken gjelder (der det er kontrollert). Tom streng = ikke kontrollert ennå. */
export function punkt(std: Standard, type: SakType): string {
  const s = STANDARDER[std].speiler;
  const t: Partial<Record<"8405" | "8406" | "8407", Partial<Record<SakType, string>>>> = {
    "8405": { endring: "pkt. 22.1", medvirkning: "pkt. 21.1", plunder_heft: "pkt. 25.3", rigg_drift: "pkt. 25.3" },
    "8406": { endring: "pkt. 19.1" },
    "8407": { endring: "pkt. 31.1", medvirkning: "pkt. 34.1.2", plunder_heft: "pkt. 34.1.3", rigg_drift: "pkt. 34.1.3" },
  };
  return t[s]?.[type] ?? "";
}

/** Skriftlighet: e-post gjelder bare som skriftlig hvis det er avtalt (NS 8405 pkt. 8, NS 8406 pkt. 7). */
export function epostHolder(std: Standard, avtalt: boolean): boolean {
  return avtalt || STANDARDER[std].speiler === "8407";
}

// ---------------------------------------------------------------------------
// Fristmotoren
// ---------------------------------------------------------------------------
export type Kontrakt = { id: string; standard: Standard; overtakelse: string | null; sluttfrist: string | null; varsel_dager: number;
  /** Når sluttoppstillingen ble sendt byggherren. Bare denne fjerner fristen – et forbehold på en enkeltsak gjør det ikke. */
  sluttoppstilling_sendt?: string | null };
export type Sak = { id: string; nr: number; type: SakType; tittel: string; oppdaget: string; status: SakStatus; /** Arbeidet gjøres på regning: ukeoppgaver til byggherren (regning.ts) */ regning?: boolean };
export type Varsel = { sak_id: string; retning: "ut" | "inn"; type: "varsel" | "krav" | "svar" | "innsigelse" | "forbehold"; sendt: string | null; svar_tid: string | null };
export type KFrist = { id: string; type: string; tittel: string; dato: string; dagmulkt: boolean; ferdig: boolean };
/** Byggemøte (byggemote.ts): er referatet kommet og ikke gått gjennom, gir det en frist for innsigelser */
export type Mote = { id: string; nr: number; tittel: string; dato: string; referat_mottatt: string | null; gjennomgatt: string | null; innsigelse_sendt: string | null };

export type Niva = "over" | "idag" | "snart" | "ok";
export type Frist = { hva: string; dato: string; niva: Niva; sak_id?: string; mote_id?: string; preklusiv: boolean; hvem: "prosjektleder" | "daglig_leder"; slag: FristSlag; /** Uka en ukeoppgave gjelder */ uke?: number };
/** Frist regnet ut et annet sted (regning.ts), som fristmotoren sorterer og purrer på */
export type EgenFrist = Omit<Frist, "niva" | "hvem"> & { kontrakt_id: string };
/** Hva fristen gjelder, så skjermen kan si det på vanlig norsk (gjorNaa.ts) */
export type FristSlag = "varsle" | "krav" | "svar" | "purring" | "soksmaal" | "kontrakt" | "sluttoppstilling" | "referat" | "regning" | "regningsvar" | "uesvar" | "uevidere";

const dag = (iso: string) => iso.slice(0, 10);
export function leggTil(iso: string, dager: number): string {
  const d = new Date(`${dag(iso)}T12:00:00Z`);
  d.setUTCDate(d.getUTCDate() + dager);
  return d.toISOString().slice(0, 10);
}
export function leggTilMnd(iso: string, mnd: number): string {
  const [a, m, d] = dag(iso).split("-").map(Number) as [number, number, number];
  const slutt = new Date(Date.UTC(a, m - 1 + mnd + 1, 0)).getUTCDate();
  return new Date(Date.UTC(a, m - 1 + mnd, Math.min(d, slutt), 12)).toISOString().slice(0, 10);
}
const dagerMellom = (fra: string, til: string) =>
  Math.round((Date.parse(`${dag(til)}T12:00:00Z`) - Date.parse(`${dag(fra)}T12:00:00Z`)) / 864e5);

export function niva(dato: string, idag: string, snartDager = 3): Niva {
  const n = dagerMellom(idag, dato);
  return n < 0 ? "over" : n === 0 ? "idag" : n <= snartDager ? "snart" : "ok";
}

/** Dagmulkt fra dagen etter fristen til og med `til`, hvis forsinkelsen er vår. Et anslag:
 *  per hverdag (mandag–lørdag, helligdager trekkes ikke fra), av kontraktssummen med mva, og med tak på 10 %
 *  (NS 8405 pkt. 34.2–34.3, NS 8406 pkt. 26.3, NS 8407 pkt. 40.3, kontrollert mot CMS Kluge). Kontrakten kan si noe annet.
 *  null = sum eller sats mangler. */
export function dagmulkt(k: { kontraktssum: number | null; dagmulkt_promille: number | null }, frist: string, til: string): { dager: number; perDag: number; sum: number; tak: boolean } | null {
  if (k.kontraktssum == null || k.dagmulkt_promille == null) return null;
  let dager = 0;
  for (let i = 1, n = dagerMellom(frist, til); i <= n; i++) if (new Date(`${leggTil(frist, i)}T12:00:00Z`).getUTCDay() !== 0) dager++;
  const medMva = k.kontraktssum * 1.25, perDag = (medMva * k.dagmulkt_promille) / 1000, maks = medMva * 0.1;
  return { dager, perDag, sum: Math.min(maks, perDag * dager), tak: perDag * dager > maks };
}

/** Så lenge gir vi oss på å tallfeste kravet etter varselet. Vår egen frist: standarden sier «uten ugrunnet opphold» når
 *  grunnlaget for å beregne kravet foreligger (NS 8405 pkt. 24.6, NS 8407 pkt. 33.6). */
export const KRAV_DAGER = 21;
/** Så lenge gir vi oss på å ta stilling til et svar fra byggherren */
export const SVAR_DAGER = 7;

/** Alle åpne frister for en kontrakt, sortert med det mest presserende først.
 *  Purring: er en frist passert, går den også til daglig leder. */
export function frister(k: Kontrakt, saker: Sak[], varsler: Varsel[], kfrister: KFrist[], idag: string, moter: Mote[] = [], egne: EgenFrist[] = []): Frist[] {
  const ut: Frist[] = [];
  const legg = (f: Omit<Frist, "niva" | "hvem">) => {
    const n = niva(f.dato, idag);
    ut.push({ ...f, niva: n, hvem: n === "over" ? "daglig_leder" : "prosjektleder" });
  };
  for (const { kontrakt_id: _k, ...f } of egne) legg(f);
  const mp = motpart(k.standard);
  for (const s of saker) {
    if (s.status === "lukket" || s.status === "avklart") continue;
    // Uenige om kravet etter overtakelse: søksmålsfristen på åtte måneder (NS 8405 og NS 8407, ikke NS 8406). Også avviste krav.
    if (k.overtakelse && STANDARDER[k.standard].speiler !== "8406" && (s.status === "avvist" || s.status === "bestridt" || s.status === "krav")) {
      legg({ slag: "soksmaal", hva: `Søksmålsfrist for krav som ikke er avklart (sak ${s.nr})`, dato: leggTilMnd(k.overtakelse, 8), sak_id: s.id, preklusiv: true });
    }
    if (s.status === "avvist") continue;
    const v = varsler.filter((x) => x.sak_id === s.id && x.sendt);
    const sendtVarsel = v.some((x) => x.retning === "ut" && (x.type === "varsel" || x.type === "krav"));
    if (!sendtVarsel && s.type !== "endring") {
      legg({ slag: "varsle", hva: `Varsle ${mp}: ${s.tittel} (sak ${s.nr})`, dato: leggTil(s.oppdaget, k.varsel_dager), sak_id: s.id, preklusiv: preklusiv(k.standard, s.type) });
    }
    // Venter vi på svar fra byggherren? Følg opp etter en uke.
    const sisteUt = v.filter((x) => x.retning === "ut").map((x) => x.sendt!).sort().pop();
    const fattSvar = v.some((x) => x.retning === "inn" || x.svar_tid);
    // På regning er det ukeoppgavene som er kravet (regning.ts).
    // Varslet (eller fått endringsordre), men kravet er ikke tallfestet og sendt
    const sendtKrav = v.some((x) => x.retning === "ut" && x.type === "krav");
    if (!sendtKrav && !s.regning && (s.status === "ny" || s.status === "varslet") && (sendtVarsel || s.type === "endring")) {
      const fra = s.type === "endring" && !sendtVarsel ? s.oppdaget : v.filter((x) => x.retning === "ut" && x.type === "varsel").map((x) => x.sendt!).sort()[0]!;
      legg({ slag: "krav", hva: `Send spesifisert krav (sak ${s.nr})`, dato: leggTil(fra, KRAV_DAGER), sak_id: s.id, preklusiv: false });
    }
    // Svaret er kommet, men vi har ikke gjort noe med det: saken skal avklares, bestrides eller følges opp med nytt brev
    const sisteSvar = sisteUt ? v.flatMap((x) => [x.retning === "inn" && (x.type === "svar" || x.type === "innsigelse") ? x.sendt! : null, x.retning === "ut" ? x.svar_tid : null])
      .filter((x): x is string => !!x && x > sisteUt).sort().pop() : undefined;
    if (sisteSvar && (s.status === "varslet" || s.status === "krav")) {
      legg({ slag: "svar", hva: `Ta stilling til svaret fra ${mp} (sak ${s.nr})`, dato: leggTil(sisteSvar, SVAR_DAGER), sak_id: s.id, preklusiv: false });
    }
    if (sisteUt && !fattSvar) {
      legg({ slag: "purring", hva: `Følg opp svar fra ${mp} (sak ${s.nr})`, dato: leggTil(sisteUt, 7), sak_id: s.id, preklusiv: false });
    }
  }
  for (const f of kfrister) {
    if (f.ferdig) continue;
    legg({ slag: "kontrakt", hva: f.tittel + (f.dagmulkt ? " (dagmulkt)" : ""), dato: f.dato, preklusiv: false });
  }
  // Referat fra byggemøtet: gå gjennom og si fra om noe er feil. Vår egen frist er kontraktens «uten ugrunnet opphold» (varsel_dager).
  // Ikke merket som preklusiv før advokaten har sett på det.
  for (const m of moter) {
    if (!m.referat_mottatt || m.gjennomgatt || m.innsigelse_sendt) continue;
    legg({ slag: "referat", hva: `Gå gjennom referatet fra ${m.tittel.trim() || `byggemøte ${m.nr}`}`, dato: leggTil(m.referat_mottatt, k.varsel_dager), mote_id: m.id, preklusiv: false });
  }
  if (k.overtakelse) {
    if (!k.sluttoppstilling_sendt) legg({ slag: "sluttoppstilling", hva: "Send sluttoppstilling med alle krav og forbehold", dato: leggTilMnd(k.overtakelse, 2), preklusiv: true });
  }
  const rang: Record<Niva, number> = { over: 0, idag: 1, snart: 2, ok: 3 };
  return ut.sort((a, b) => rang[a.niva] - rang[b.niva] || a.dato.localeCompare(b.dato));
}

// ---------------------------------------------------------------------------
// Radene slik de ligger i databasen (0087_kontrakt.sql)
// ---------------------------------------------------------------------------
export type FristType = "delfrist" | "sluttfrist" | "ettaarsbefaring" | "garanti" | "annet";
export type VarselType = Varsel["type"];

export interface NsKontrakt extends Kontrakt {
  prosjekt_id: string;
  kontraktssum: number | null;
  dagmulkt_promille: number | null;
  /** Fakturert til nå eks. mva, ført for hånd. Brukes når salgsordrene ikke kommer fra Visma */
  fakturert_hittil?: number | null;
  sikkerhet: string;
  /** Byggherrens representant */
  bh_navn: string; bh_epost: string; bh_telefon: string;
  /** Er det avtalt at e-post gjelder som skriftlig? */
  epost_skriftlig: boolean;
  /** Krever byggherren egne skjema for varsler? */
  bh_skjema: boolean;
  notat: string;
  opprettet_av: string | null; opprettet: string; oppdatert: string;
}
export interface KontraktFrist extends KFrist { kontrakt_id: string; type: FristType }
export interface NsSak extends Sak {
  kontrakt_id: string; prosjekt_id: string;
  beskrivelse: string;
  meldt_av: string | null; ansvarlig_id: string | null;
  avvik_id: string | null; dagbok_id: string | null;
  belop: number | null;
  /** Krav om fristforlengelse i dager */
  dager: number | null;
  opprettet: string;
}
export interface NsVarsel extends Varsel {
  id: string;
  tekst: string;
  sendt_til: string;
  lest: string | null;
  svar: string;
  opprettet_av: string | null; opprettet: string;
}

export type NyKontrakt = Partial<Omit<NsKontrakt, "id" | "opprettet_av" | "opprettet" | "oppdatert">> & { id?: string; prosjekt_id: string; standard: Standard };
export type NyKontraktFrist = Partial<Omit<KontraktFrist, "id">> & { id?: string; kontrakt_id: string; tittel: string; dato: string };
export type NySak = Partial<Pick<NsSak, "beskrivelse" | "ansvarlig_id" | "avvik_id" | "dagbok_id" | "status" | "belop" | "dager" | "oppdaget" | "regning">> & { id?: string; kontrakt_id: string; type: SakType; tittel: string };
export type NyttVarsel = Partial<Pick<NsVarsel, "tekst" | "sendt" | "sendt_til" | "lest" | "svar" | "svar_tid">> & { id?: string; sak_id: string; retning: NsVarsel["retning"]; type: VarselType };

/** Status saken får når et varsel sendes ut (samme regel som vakten i databasen) */
export function statusEtterVarsel(s: SakStatus, type: VarselType): SakStatus {
  if (type === "krav" && (s === "ny" || s === "varslet")) return "krav";
  if (type === "varsel" && s === "ny") return "varslet";
  return s;
}

// ---------------------------------------------------------------------------
// Visning og skjema (Kontrakt-fanen på prosjektet)
// ---------------------------------------------------------------------------
export const SAK_STATUS: Record<SakStatus, string> = {
  ny: "Ny", varslet: "Varslet", krav: "Krav sendt", avklart: "Avklart", avvist: "Avvist", bestridt: "Bestridt", lukket: "Lukket",
};
/** Fargen på statusbrikken (samme klasser som ellers i appen) */
export const SAK_CHIP: Record<SakStatus, "venter" | "godkjent" | "avslatt" | "demo"> = {
  ny: "avslatt", varslet: "venter", krav: "venter", avklart: "godkjent", avvist: "demo", bestridt: "avslatt", lukket: "demo",
};
export const NIVA_TEKST: Record<Niva, string> = { over: "Passert", idag: "I dag", snart: "Snart", ok: "" };
export const NIVA_CHIP: Record<Niva, "venter" | "godkjent" | "avslatt" | "demo"> = { over: "avslatt", idag: "avslatt", snart: "venter", ok: "demo" };
export const FRISTTYPER: Record<FristType, string> = {
  delfrist: "Delfrist", sluttfrist: "Sluttfrist", ettaarsbefaring: "Ettårsbefaring", garanti: "Garanti", annet: "Annet",
};
/** Åpen sak = noe som fortsatt skal følges opp */
export const aapenSak = (s: Pick<Sak, "status">) => s.status !== "lukket" && s.status !== "avklart" && s.status !== "avvist";
/** Åpne saker først, deretter nyeste først */
export function sorterSaker<T extends Pick<Sak, "status" | "nr">>(saker: T[]): T[] {
  return [...saker].sort((a, b) => Number(aapenSak(b)) - Number(aapenSak(a)) || b.nr - a.nr);
}

/** Feltene i kontraktsskjemaet slik de skrives inn */
export type KontraktSkjema = {
  standard: Standard; kontraktssum: string; dagmulkt: string; sluttfrist: string; overtakelse: string; varsel_dager: string;
  bh_navn: string; bh_epost: string; bh_telefon: string; epost_skriftlig: boolean; bh_skjema: boolean; sikkerhet: string; notat: string; fakturert: string;
};

export function tilSkjema(k?: NsKontrakt | null): KontraktSkjema {
  const tall = (n: number | null | undefined) => (n == null ? "" : String(n).replace(".", ","));
  return {
    standard: k?.standard ?? "8405", kontraktssum: tall(k?.kontraktssum), dagmulkt: tall(k?.dagmulkt_promille),
    sluttfrist: k?.sluttfrist ?? "", overtakelse: k?.overtakelse ?? "", varsel_dager: String(k?.varsel_dager ?? 5),
    bh_navn: k?.bh_navn ?? "", bh_epost: k?.bh_epost ?? "", bh_telefon: k?.bh_telefon ?? "",
    epost_skriftlig: k?.epost_skriftlig ?? false, bh_skjema: k?.bh_skjema ?? false, sikkerhet: k?.sikkerhet ?? "", notat: k?.notat ?? "", fakturert: tall(k?.fakturert_hittil),
  };
}

/** «2 450 000», «2450000,50» og «1,5» → tall. Tomt → null. Ugyldig → NaN. */
export function lesTall(s: string): number | null {
  const t = s.replace(/[\s ]/g, "").replace(/^kr/i, "").replace(",", ".");
  if (!t) return null;
  return /^\d+(\.\d+)?$/.test(t) ? Number(t) : NaN;
}

/** Skjemaet → rad som kan lagres, eller en feilmelding på norsk (samme grenser som databasen) */
export function fraSkjema(f: KontraktSkjema, prosjekt_id: string, id?: string): { ok: NyKontrakt } | { feil: string } {
  if (!(f.standard in STANDARDER)) return { feil: "Velg hvilken standard kontrakten bygger på." };
  const sum = lesTall(f.kontraktssum);
  if (Number.isNaN(sum)) return { feil: "Kontraktssummen må være et tall (kroner eks. mva)." };
  const dm = lesTall(f.dagmulkt);
  if (Number.isNaN(dm) || (dm != null && dm > 100)) return { feil: "Dagmulkten må være mellom 0 og 100 promille." };
  const fakt = lesTall(f.fakturert);
  if (Number.isNaN(fakt)) return { feil: "Fakturert til nå må være et tall (kroner eks. mva)." };
  const vd = lesTall(f.varsel_dager);
  if (vd == null || Number.isNaN(vd) || !Number.isInteger(vd) || vd < 1 || vd > 30) return { feil: "Egen varslingsfrist må være mellom 1 og 30 dager." };
  const epost = f.bh_epost.trim();
  if (epost && !/^[^\s@]+@[^\s@]+\.[^\s@]+$/.test(epost)) return { feil: "E-postadressen til byggherrens representant ser ikke riktig ut." };
  return { ok: {
    ...(id ? { id } : {}), prosjekt_id, standard: f.standard, kontraktssum: sum, dagmulkt_promille: dm, fakturert_hittil: fakt,
    sluttfrist: f.sluttfrist || null, overtakelse: f.overtakelse || null, varsel_dager: vd,
    bh_navn: f.bh_navn.trim(), bh_epost: epost, bh_telefon: f.bh_telefon.trim(),
    epost_skriftlig: f.epost_skriftlig, bh_skjema: f.bh_skjema, sikkerhet: f.sikkerhet.trim(), notat: f.notat.trim(),
  } };
}

// ---------------------------------------------------------------------------
// «Meld hendelse» (mobil): type, kort tekst, bilde
// ---------------------------------------------------------------------------
/** Typene snekkeren velger mellom på byggeplassen. Endringsordre, forsering, rigg og drift og indeks
 *  registreres av leder eller prosjektleder fra Kontrakt-fanen. */
export const MELD_TYPER: SakType[] = ["irregulaer", "medvirkning", "plunder_heft", "mengde", "annet"];

/** Den korte teksten → tittel (første linje, maks 80 tegn) og beskrivelse (resten, eller hele teksten hvis tittelen ble kuttet) */
export function delMelding(tekst: string): { tittel: string; beskrivelse: string } {
  const t = tekst.replace(/\r\n?/g, "\n").trim();
  if (!t) return { tittel: "", beskrivelse: "" };
  const [forste = "", ...rest] = t.split("\n");
  const linje = forste.trim();
  if (linje.length <= 80) return { tittel: linje, beskrivelse: rest.join("\n").trim() };
  const mellomrom = linje.lastIndexOf(" ", 77);
  return { tittel: `${linje.slice(0, mellomrom > 40 ? mellomrom : 77).trimEnd()} …`, beskrivelse: t };
}

/** Teksten som fylles inn når hendelsen meldes fra et avvik eller en dagbokside */
export function meldTekstFra(x: { tittel: string; beskrivelse?: string } | { tekst: string; hindringer?: string }): string {
  if ("tittel" in x) return [x.tittel.trim(), (x.beskrivelse ?? "").trim()].filter(Boolean).join("\n");
  return (x.hindringer ?? "").trim() || x.tekst.trim();
}

// ---------------------------------------------------------------------------
// Saksiden: historikk, oppfølging og varsler («marker som sendt»)
// ---------------------------------------------------------------------------
export const VARSELTYPER: Record<VarselType, string> = {
  varsel: "Varsel", krav: "Krav", svar: "Svar", innsigelse: "Innsigelse", forbehold: "Forbehold",
};
/** Det vi sender til byggherren */
export const UT_TYPER: VarselType[] = ["varsel", "krav", "forbehold"];
/** Det vi får fra byggherren (endringsordre/pålegg registreres som varsel inn) */
export const INN_TYPER: VarselType[] = ["varsel", "svar", "innsigelse"];

export type Hendelse = { tid: string; hva: string; detalj?: string; varsel_id?: string };

/** Alt som har skjedd på saken, eldste først. Tekstene i varslene tas ikke med (de vises på varselet). */
export function historikk(
  s: Pick<NsSak, "id" | "oppdaget" | "meldt_av">,
  varsler: Pick<NsVarsel, "id" | "sak_id" | "retning" | "type" | "sendt" | "sendt_til" | "lest" | "svar" | "svar_tid" | "opprettet" | "opprettet_av">[],
  navn: (id: string | null) => string = () => "",
): Hendelse[] {
  const ut: Hendelse[] = [];
  const av = (id: string | null) => (navn(id) ? ` av ${navn(id)}` : "");
  ut.push({ tid: s.oppdaget, hva: `Meldt${av(s.meldt_av)}` });
  for (const v of varsler.filter((x) => x.sak_id === s.id)) {
    const type = VARSELTYPER[v.type];
    if (v.retning === "ut") {
      if (!v.sendt) ut.push({ tid: v.opprettet, hva: `Utkast: ${type.toLowerCase()}${av(v.opprettet_av)}`, varsel_id: v.id });
      else ut.push({ tid: v.sendt, hva: `${type} sendt${v.sendt_til ? ` til ${v.sendt_til}` : ""}${av(v.opprettet_av)}`, varsel_id: v.id });
      if (v.lest) ut.push({ tid: v.lest, hva: "Lest av byggherren", varsel_id: v.id });
      if (v.svar_tid) ut.push({ tid: v.svar_tid, hva: "Svar fra byggherren", detalj: v.svar || undefined, varsel_id: v.id });
    } else {
      ut.push({ tid: v.sendt ?? v.opprettet, hva: `${type} fra byggherren registrert${av(v.opprettet_av)}`, varsel_id: v.id });
      if (v.svar_tid) ut.push({ tid: v.svar_tid, hva: "Vi svarte", detalj: v.svar || undefined, varsel_id: v.id });
    }
  }
  return ut.sort((a, b) => a.tid.localeCompare(b.tid));
}

/** Dato fra skjemaet → tidspunkt. I dag = nå, ellers midt på dagen (lokal tid). */
export function tidFraDato(dato: string, idag: string, naa: Date = new Date()): string {
  return dato === idag ? naa.toISOString() : new Date(`${dato}T12:00:00`).toISOString();
}

/** «Marker som sendt»: teksten, hvem/hvordan og dato må være med. Datoen kan ikke være fram i tid. */
export function markerSendt(f: { tekst: string; sendt_til: string; dato: string }, idag: string, naa: Date = new Date()): { ok: { tekst: string; sendt_til: string; sendt: string } } | { feil: string } {
  const tekst = f.tekst.trim(), til = f.sendt_til.trim();
  if (!tekst) return { feil: "Skriv inn teksten slik den ble sendt." };
  if (!til) return { feil: "Skriv hvem det ble sendt til, eller hvordan (f.eks. «Byggemøte 12. nov., referat pkt. 4»)." };
  if (!/^\d{4}-\d{2}-\d{2}$/.test(f.dato)) return { feil: "Velg datoen det ble sendt." };
  if (f.dato > idag) return { feil: "Datoen kan ikke være fram i tid." };
  return { ok: { tekst, sendt_til: til, sendt: tidFraDato(f.dato, idag, naa) } };
}

// ---------------------------------------------------------------------------
// Utkast til varsel, krav og forbehold (fylles ut fra saken, prosjektleder retter før sending)
// Varselmalen er godkjent av Ståle 2. des. 2026. Malene for krav og forbehold er forslag i samme stil.
// ---------------------------------------------------------------------------
export type UtkastGrunnlag = {
  standard: Standard; prosjekt: string;
  /** Datoen saken ble oppdaget, ferdig skrevet («12. november 2026») */
  oppdaget: string;
  tittel: string; beskrivelse?: string;
  type: SakType;
  belop?: number | null; dager?: number | null;
  /** Når forholdet ble varslet, ferdig skrevet – brukes i kravet */
  varslet?: string | null;
};

const utenPunktum = (t: string) => t.trim().replace(/[.!?:]+$/, "");
const kroner = (n: number) => `kr ${n.toLocaleString("nb-NO")}`;

/** Første linje: hvilken kontrakt det gjelder */
const kontraktLinje = (g: UtkastGrunnlag) => `Vi viser til kontrakt NS ${g.standard} for ${g.prosjekt.trim()}.`;
/** Forholdet: dato, tittel og beskrivelse */
const forholdet = (g: UtkastGrunnlag) =>
  [`Den ${g.oppdaget} ble vi kjent med følgende forhold: ${utenPunktum(g.tittel)}.`, (g.beskrivelse ?? "").trim()].filter(Boolean).join("\n");

/** Ferdig utfylt utkast for det vi sender til byggherren. Punktet er med bare når det er kontrollert i regeltabellen. */
export function varselUtkast(type: VarselType, g: UtkastGrunnlag): string {
  const pkt = punkt(g.standard, g.type);
  const ns = `NS ${g.standard}${pkt ? ` ${pkt}` : ""}`;
  if (type === "krav") {
    const linjer = [
      g.belop != null ? `- vederlagsjustering på ${kroner(g.belop)} eks. mva` : "- vederlagsjustering på kr [beløp] eks. mva",
      g.dager != null ? `- fristforlengelse på ${g.dager} ${g.dager === 1 ? "dag" : "dager"}` : "- fristforlengelse på [antall] dager",
    ];
    const vist = g.varslet ? `Vi viser til vårt varsel av ${g.varslet} om følgende forhold: ${utenPunktum(g.tittel)}.` : forholdet(g);
    return [
      kontraktLinje(g),
      vist,
      `Med dette fremmer vi krav etter ${ns}:\n${linjer.join("\n")}`,
      "Spesifikasjon og grunnlag for kravet følger vedlagt.",
    ].join("\n\n");
  }
  if (type === "forbehold") {
    return [
      kontraktLinje(g),
      forholdet(g),
      "Konsekvensene av forholdet er ikke avklart ennå. Vi tar med dette forbehold om krav på fristforlengelse og vederlagsjustering. Eventuelle krav med spesifikasjon ettersendes.",
    ].join("\n\n");
  }
  // Varsel (godkjent mal)
  return [
    kontraktLinje(g),
    forholdet(g),
    `Vi varsler med dette om forholdet etter ${ns}, og tar forbehold om krav på fristforlengelse og vederlagsjustering. Krav med spesifikasjon ettersendes.`,
  ].join("\n\n");
}

const MANEDER = ["januar", "februar", "mars", "april", "mai", "juni", "juli", "august", "september", "oktober", "november", "desember"];
/** Dato i brevet: «2026-11-29» → «29. november 2026» */
export function brevDato(iso: string): string {
  const [y, m, d] = iso.slice(0, 10).split("-").map(Number);
  return `${d}. ${MANEDER[m! - 1]} ${y}`;
}

/** Overskriften i brevet: «Varsel etter NS 8405 pkt. 32.1» */
export function brevOverskrift(type: VarselType, standard: Standard, saktype: SakType): string {
  const pkt = punkt(standard, saktype);
  const hva = type === "krav" ? "Krav" : type === "forbehold" ? "Forbehold" : "Varsel";
  return `${hva} etter NS ${standard}${pkt ? ` ${pkt}` : ""}`;
}

/** Filnavn for PDF-en: «Varsel sak 3 - Blomstergata 3 - 2026-12-02.pdf» */
export function brevFilnavn(type: VarselType, nr: number, prosjekt: string, dato: string): string {
  return `${VARSELTYPER[type]} sak ${nr} - ${prosjekt} - ${dato}.pdf`.replace(/[\\/:*?"<>|]/g, "-").replace(/\s+/g, " ");
}

/** Oppfølgingsfeltene på saken (leder og prosjektleder) */
export type SakSkjema = { status: SakStatus; ansvarlig_id: string; belop: string; dager: string };
export function tilSakSkjema(s: Pick<NsSak, "status" | "ansvarlig_id" | "belop" | "dager">): SakSkjema {
  return { status: s.status, ansvarlig_id: s.ansvarlig_id ?? "", belop: s.belop == null ? "" : String(s.belop).replace(".", ","), dager: s.dager == null ? "" : String(s.dager) };
}
export function fraSakSkjema(f: SakSkjema): { ok: Pick<NsSak, "status" | "ansvarlig_id" | "belop" | "dager"> } | { feil: string } {
  if (!(f.status in SAK_STATUS)) return { feil: "Velg status." };
  const belop = lesTall(f.belop);
  if (Number.isNaN(belop)) return { feil: "Beløpet må være et tall (kroner eks. mva)." };
  const dager = lesTall(f.dager);
  if (Number.isNaN(dager) || (dager != null && !Number.isInteger(dager))) return { feil: "Fristforlengelse må være et helt antall dager." };
  return { ok: { status: f.status, ansvarlig_id: f.ansvarlig_id || null, belop, dager } };
}

// ---------------------------------------------------------------------------
// Endringsregister: tillegg koblet til saker, med NS-status og sum
// ---------------------------------------------------------------------------
/** Tillegget slik endringsregisteret trenger det (samme felt som i `hms.ts`) */
export type RegTillegg = {
  id: string; prosjekt_id: string; tittel: string; pris: number | null; timer: number | null;
  status: "utkast" | "signert" | "avvist" | "fakturert"; sak_id?: string | null;
  signert_navn: string; signert_tid: string | null; bh_ref?: string;
};
export type RegisterRad<T extends RegTillegg = RegTillegg> = {
  sak: NsSak;
  tillegg: T[];
  /** Kravet på saken (beløp eks. mva), null hvis ikke satt */
  krav: number | null;
  /** Tillegg byggherren har godkjent (signert eller fakturert) */
  godkjent: number;
  fakturert: number;
  /** Tillegg som ikke er godkjent ennå */
  venter: number;
};
export type Endringsregister<T extends RegTillegg = RegTillegg> = {
  rader: RegisterRad<T>[];
  /** Tillegg på prosjektet som ikke er koblet til en sak */
  ukoblet: T[];
  sum: { krav: number; godkjent: number; fakturert: number; venter: number; dager: number };
};

const pris = (t: RegTillegg) => t.pris ?? 0;
const godkjentT = (t: RegTillegg) => t.status === "signert" || t.status === "fakturert";

/** Endringsregisteret for en kontrakt: én rad per sak (sortert på nr.), med tilleggene som hører til.
 *  Krav og dager fra avviste saker telles ikke med i summen. Avviste tillegg telles ikke. */
export function endringsregister<T extends RegTillegg>(k: Pick<NsKontrakt, "id" | "prosjekt_id">, saker: NsSak[], tillegg: T[]): Endringsregister<T> {
  const mine = saker.filter((s) => s.kontrakt_id === k.id).sort((a, b) => a.nr - b.nr);
  const ider = new Set(mine.map((s) => s.id));
  const paProsjekt = tillegg.filter((t) => t.prosjekt_id === k.prosjekt_id);
  const sum = { krav: 0, godkjent: 0, fakturert: 0, venter: 0, dager: 0 };
  const rader = mine.map((s) => {
    const tl = paProsjekt.filter((t) => t.sak_id === s.id);
    const telles = tl.filter((t) => t.status !== "avvist");
    const rad: RegisterRad<T> = {
      sak: s, tillegg: tl, krav: s.belop,
      godkjent: telles.filter(godkjentT).reduce((n, t) => n + pris(t), 0),
      fakturert: telles.filter((t) => t.status === "fakturert").reduce((n, t) => n + pris(t), 0),
      venter: telles.filter((t) => t.status === "utkast").reduce((n, t) => n + pris(t), 0),
    };
    if (s.status !== "avvist") { sum.krav += s.belop ?? 0; sum.dager += s.dager ?? 0; }
    sum.godkjent += rad.godkjent; sum.fakturert += rad.fakturert; sum.venter += rad.venter;
    return rad;
  });
  const ukoblet = paProsjekt.filter((t) => !t.sak_id || !ider.has(t.sak_id));
  return { rader, ukoblet, sum };
}

const csvCelle = (v: string | number) => { const s = String(v); return /[";\n\r]/.test(s) ? `"${s.replace(/"/g, '""')}"` : s; };
const csvTall = (n: number | null) => (n == null ? "" : String(n).replace(".", ","));
const csvDato = (iso: string | null) => (iso ? iso.slice(0, 10) : "");

/** Endringsregisteret som Excel-fil (semikolon og BOM, som de andre nedlastingene i appen): én linje per sak,
 *  og én linje per tillegg under saken. Tillegg uten sak og summen kommer til slutt. Beløp eks. mva. */
export function endringsregisterCsv<T extends RegTillegg>(reg: Endringsregister<T>, prosjekt: string, idag: string, std?: Standard): string {
  const rader: (string | number)[][] = [
    [`Endringsregister – ${prosjekt}`], [`Per ${idag}. Beløp eks. mva.`], [],
    ["Sak", "Type", "Tittel", "Status", "Krevd", "Dager", "Tillegg", "Pris", "Tilleggsstatus", "Godkjent av", "Godkjent dato", "Hvor godkjenningen står"],
  ];
  const tilleggLinje = (nr: string, t: T): (string | number)[] => [
    nr, "", "", "", "", "", t.tittel, csvTall(t.pris), mot(NS_TILLEGG_STATUS[t.status], std),
    t.signert_tid ? t.signert_navn : "", csvDato(t.signert_tid), t.bh_ref ?? "",
  ];
  for (const r of reg.rader) {
    const s = r.sak;
    rader.push([s.nr, mot(SAKTYPER[s.type].navn, std), s.tittel, SAK_STATUS[s.status], csvTall(r.krav), csvTall(s.dager), "", "", "", "", "", ""]);
    for (const t of r.tillegg) rader.push(tilleggLinje(String(s.nr), t));
  }
  const ukoblet = reg.ukoblet.filter((t) => t.status !== "avvist");
  if (ukoblet.length) { rader.push([], ["Tillegg uten sak"]); for (const t of ukoblet) rader.push(tilleggLinje("", t)); }
  rader.push([], ["Sum krevd", csvTall(reg.sum.krav)], ["Sum godkjent", csvTall(reg.sum.godkjent)], ["Sum fakturert", csvTall(reg.sum.fakturert)],
    ["Venter på godkjenning", csvTall(reg.sum.venter)], ["Fristforlengelse krevd (dager)", csvTall(reg.sum.dager)]);
  return "\uFEFF" + rader.map((r) => r.map(csvCelle).join(";")).join("\r\n") + "\r\n";
}

/** Teksten på tillegget på et NS-prosjekt (godkjennes av byggherrens representant, ikke kunden) */
export const NS_TILLEGG_STATUS: Record<RegTillegg["status"], string> = {
  utkast: "Venter på godkjenning", signert: "Godkjent av byggherren", avvist: "Avvist", fakturert: "Fakturert",
};

/** «Godkjent av byggherren»: navn på representanten og hvor godkjenningen står (EO-nr., e-post, møtereferat) */
export function bhGodkjenning(f: { navn: string; ref: string }): { ok: { signert_navn: string; bh_ref: string } } | { feil: string } {
  const navn = f.navn.trim(), ref = f.ref.trim();
  if (!navn) return { feil: "Skriv hvem hos byggherren som godkjente." };
  if (!ref) return { feil: "Skriv hvor godkjenningen står, f.eks. «Endringsordre nr. 2» eller «Byggemøte 19. nov., referat pkt. 4»." };
  return { ok: { signert_navn: navn, bh_ref: ref } };
}

// ---------------------------------------------------------------------------
// Fristoversikt for daglig leder: alle NS-prosjekter samlet
// ---------------------------------------------------------------------------
export type OversiktFrist = Frist & { prosjekt_id: string; prosjekt: string; kontrakt_id: string };

/** Frister på tvers av prosjektene, mest presserende først. Med `dager` tas også frister som kommer innen så mange dager med.
 *  Avsluttede prosjekter tas ikke med. */
export function fristoversikt(
  x: { kontrakter: (Kontrakt & { prosjekt_id: string })[]; saker: (Sak & { kontrakt_id: string })[]; varsler: Varsel[]; kfrister: (KFrist & { kontrakt_id: string })[];
    prosjekter: { id: string; navn: string; aktiv: boolean }[]; moter?: (Mote & { kontrakt_id: string })[]; egne?: EgenFrist[] },
  idag: string, dager = 0,
): OversiktFrist[] {
  const ut: OversiktFrist[] = [];
  for (const k of x.kontrakter) {
    const p = x.prosjekter.find((y) => y.id === k.prosjekt_id);
    if (!p || !p.aktiv) continue;
    const fs = frister(k, x.saker.filter((s) => s.kontrakt_id === k.id), x.varsler, x.kfrister.filter((f) => f.kontrakt_id === k.id), idag, (x.moter ?? []).filter((m) => m.kontrakt_id === k.id), (x.egne ?? []).filter((f) => f.kontrakt_id === k.id));
    for (const f of fs) if (f.niva !== "ok" || f.dato <= leggTil(idag, dager)) ut.push({ ...f, prosjekt_id: p.id, prosjekt: p.navn, kontrakt_id: k.id });
  }
  const rang: Record<Niva, number> = { over: 0, idag: 1, snart: 2, ok: 3 };
  return ut.sort((a, b) => rang[a.niva] - rang[b.niva] || a.dato.localeCompare(b.dato) || a.prosjekt.localeCompare(b.prosjekt, "nb"));
}
