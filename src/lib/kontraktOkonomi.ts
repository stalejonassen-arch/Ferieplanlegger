// ByggLogg Kontrakt: økonomien på en NS-kontrakt, og signaler når noe ser ut til å gå feil vei.
// Samler kontraktssum, tillegg, krav, timer mot kalkyle og fakturering (Visma når den finnes).
// Appen avgjør ingen juridiske spørsmål – den viser tallene og sier fra når de spriker.
import { dagmulkt, leggTil, mot, type NsKontrakt, type NsSak, type RegTillegg, type Standard } from "./ns.ts";
import { FORNY_DAGER, prognose, type Fremdrift, type Prognose } from "./prognose.ts";

export type OkonomiTime = { prosjekt_id: string | null; dato?: string; timer: number | string; sak_id?: string | null; fakturerbar?: boolean };
export type OkonomiOrdre = { prosjekt_id: string; kunde_nr: number | null; transaksjonstype: number; ordretype: number; fakturert: number; kostnad: number };
export type OkonomiProsjekt = { id: string; aktiv: boolean; estimert_timer: number | null; visma_kalkyle_timer?: number | null };

export type SignalNiva = "hoy" | "middels";
export type Signal = { niva: SignalNiva; hva: string; detalj?: string; sak_id?: string };

export type KontraktOkonomi = {
  kontraktssum: number | null;
  /** Tillegg byggherren har godkjent (signert eller fakturert) */
  godkjenteTillegg: number;
  /** Kontraktssum + godkjente tillegg */
  kontraktsverdi: number | null;
  /** Fakturert kunden: salgsordrer i Visma når de finnes, ellers beløpet ført på kontrakten, ellers fakturerte tillegg */
  fakturert: number;
  fakturertKilde: "visma" | "manuell" | "tillegg";
  /** Kontraktsverdi minus fakturert */
  gjenstar: number | null;
  andelFakturert: number | null;
  /** Godkjente tillegg som ikke er fakturert */
  ikkeFakturerteTillegg: number;
  /** Tillegg som venter på byggherren */
  venterTillegg: number;
  /** Krav på åpne saker som ikke er dekket av godkjente tillegg */
  apneKrav: number;
  /** Penger i spill: tillegg som venter + åpne krav */
  iSpill: number;
  /** Materiell ført på eget kundenummer i Visma (kostnad) */
  materiell: number;
  timer: { brukt: number; kalkyle: number | null; tillegg: number; ramme: number | null; igjen: number | null; andel: number | null };
  /** Hvor jobben lander, når prosjektleder har anslått ferdiggraden */
  prognose: Prognose | null;
  signaler: Signal[];
};

const kr = (n: number) => `kr ${Math.round(n).toLocaleString("nb-NO")}`;
const t1 = (n: number) => (Math.round(n * 10) / 10).toLocaleString("nb-NO");
const godkjent = (t: RegTillegg) => t.status === "signert" || t.status === "fakturert";
const APNE: NsSak["status"][] = ["ny", "varslet", "krav", "bestridt"];
/** Dager et tillegg kan vente på byggherren før det blir et signal */
export const VENTE_DAGER = 14;
/** Hvor mange prosentpoeng timene kan ligge foran faktureringen før det blir et signal */
export const FORAN_PP = 15;

/** Andelen endringer av kontraktssummen der appen begynner å si fra, og grensen for hva byggherren kan pålegge (NS 8407 pkt. 31.1 m.fl.) */
export const ENDRING_VARSEL = 12;
export const ENDRING_GRENSE = 15;

/** Økonomien på kontrakten. `opprettet` på tilleggene brukes til å finne dem som har ventet lenge. */
export function kontraktOkonomi(
  k: Pick<NsKontrakt, "id" | "prosjekt_id" | "kontraktssum" | "dagmulkt_promille" | "sluttfrist" | "overtakelse" | "fakturert_hittil"> & { standard?: Standard },
  x: {
    prosjekt: OkonomiProsjekt;
    saker: NsSak[];
    tillegg: (RegTillegg & { opprettet?: string })[];
    timer: OkonomiTime[];
    ordrer?: OkonomiOrdre[];
    egetKundenr?: number | null;
    kalkyle: number | null;
    fremdrift?: Fremdrift[];
    timepris?: number | null;
  },
  idag: string,
): KontraktOkonomi {
  const tl = x.tillegg.filter((t) => t.prosjekt_id === k.prosjekt_id && t.status !== "avvist");
  const pris = (t: RegTillegg) => t.pris ?? 0;
  const godkjenteTillegg = tl.filter(godkjent).reduce((n, t) => n + pris(t), 0);
  const fakturerteTillegg = tl.filter((t) => t.status === "fakturert").reduce((n, t) => n + pris(t), 0);
  const ikkeFakturerteTillegg = tl.filter((t) => t.status === "signert").reduce((n, t) => n + pris(t), 0);
  const venterTillegg = tl.filter((t) => t.status === "utkast").reduce((n, t) => n + pris(t), 0);

  // Krav på åpne saker, minus det som allerede er godkjent som tillegg på saken
  const saker = x.saker.filter((s) => s.kontrakt_id === k.id);
  let apneKrav = 0;
  for (const s of saker) {
    if (!APNE.includes(s.status) || s.belop == null) continue;
    const dekket = tl.filter((t) => t.sak_id === s.id).reduce((n, t) => n + pris(t), 0);
    apneKrav += Math.max(0, s.belop - dekket);
  }

  // Fakturering: salgsordrer i Visma på prosjektet (ikke tilbud), fordelt på kunde og eget kundenummer
  const ordrer = (x.ordrer ?? []).filter((o) => o.prosjekt_id === k.prosjekt_id && o.transaksjonstype === 1 && o.ordretype !== 5);
  const eget = x.egetKundenr ?? null;
  const kundeOrdrer = ordrer.filter((o) => eget == null || o.kunde_nr !== eget);
  const vismaFakturert = kundeOrdrer.reduce((n, o) => n + o.fakturert, 0);
  const materiell = eget == null ? 0 : ordrer.filter((o) => o.kunde_nr === eget).reduce((n, o) => n + o.kostnad, 0);
  const fakturertKilde: KontraktOkonomi["fakturertKilde"] = kundeOrdrer.length ? "visma" : k.fakturert_hittil != null ? "manuell" : "tillegg";
  const fakturert = fakturertKilde === "visma" ? vismaFakturert : fakturertKilde === "manuell" ? k.fakturert_hittil! : fakturerteTillegg;

  const kontraktsverdi = k.kontraktssum != null ? k.kontraktssum + godkjenteTillegg : null;
  const gjenstar = kontraktsverdi != null ? kontraktsverdi - fakturert : null;
  const andelFakturert = kontraktsverdi ? (fakturert / kontraktsverdi) * 100 : null;

  // Timer mot kalkyle + godkjente tillegg
  const brukt = x.timer.filter((t) => t.prosjekt_id === k.prosjekt_id).reduce((n, t) => n + Number(t.timer), 0);
  const tilleggTimer = tl.filter(godkjent).reduce((n, t) => n + (t.timer ?? 0), 0);
  const ramme = x.kalkyle != null && x.kalkyle + tilleggTimer > 0 ? x.kalkyle + tilleggTimer : null;
  const timer = { brukt, kalkyle: x.kalkyle, tillegg: tilleggTimer, ramme, igjen: ramme != null ? ramme - brukt : null, andel: ramme ? (brukt / ramme) * 100 : null };

  const pr = prognose(k, { fremdrift: x.fremdrift ?? [], timer: x.timer, ramme, saker, timepris: x.timepris }, idag);
  const pagar = x.prosjekt.aktiv && !k.overtakelse;

  // Signaler
  const signaler: Signal[] = [];
  if (ramme != null && brukt > ramme)
    signaler.push({ niva: "hoy", hva: `${t1(brukt - ramme)} t over kalkylen`, detalj: "Timene er brukt opp, også med godkjente tillegg. Sjekk om noe av arbeidet er endringer som skal varsles." });
  else if (timer.andel != null && timer.andel >= 85 && x.prosjekt.aktiv)
    signaler.push({ niva: "middels", hva: `${Math.round(timer.andel)} % av timene er brukt`, detalj: `${t1(ramme! - brukt)} t igjen av kalkylen med godkjente tillegg.` });
  if (fakturertKilde !== "tillegg" && timer.andel != null && andelFakturert != null && timer.andel - andelFakturert > FORAN_PP)
    signaler.push({ niva: "middels", hva: "Arbeidet ligger foran faktureringen", detalj: `${Math.round(timer.andel)} % av timene er brukt, men bare ${Math.round(andelFakturert)} % av kontraktsverdien er fakturert.` });
  if (ikkeFakturerteTillegg > 0)
    signaler.push({ niva: "middels", hva: `${kr(ikkeFakturerteTillegg)} i godkjente tillegg er ikke fakturert` });
  const gamle = tl.filter((t) => t.status === "utkast" && t.opprettet && t.opprettet.slice(0, 10) <= leggTil(idag, -VENTE_DAGER));
  if (gamle.length)
    signaler.push({ niva: "middels", hva: gamle.length === 1 ? `1 tillegg har ventet på byggherren i over ${VENTE_DAGER} dager` : `${gamle.length} tillegg har ventet på byggherren i over ${VENTE_DAGER} dager`, detalj: `${kr(gamle.reduce((n, t) => n + pris(t), 0))} som ikke er godkjent.`, sak_id: gamle[0]!.sak_id ?? undefined });
  const utenBelop = saker.filter((s) => (s.status === "varslet" || s.status === "krav") && s.belop == null && !s.regning && !(s.dager ?? 0) && s.type !== "annet"
    && !tl.some((t) => t.sak_id === s.id && pris(t) > 0));
  if (utenBelop.length)
    signaler.push({ niva: "middels", hva: utenBelop.length === 1 ? `Sak ${utenBelop[0]!.nr} er varslet uten beløp` : `${utenBelop.length} varslede saker mangler beløp`, detalj: "Uten beløp er kravet vanskelig å følge opp i sluttoppgjøret.", sak_id: utenBelop[0]!.id });
  // Arbeid på en sak som ikke er varslet: da jobber vi på egen risiko
  for (const s of saker.filter((s) => s.status === "ny" && s.type !== "endring")) {
    const t = x.timer.filter((y) => y.sak_id === s.id).reduce((n, y) => n + Number(y.timer), 0);
    if (t > 0) signaler.push({ niva: "hoy", hva: `${t1(t)} t er ført på sak ${s.nr} uten at den er varslet`, detalj: "Varsle før arbeidet fortsetter, ellers kan kravet gå tapt.", sak_id: s.id });
  }
  const endringer = k.kontraktssum ? ((godkjenteTillegg + venterTillegg) / k.kontraktssum) * 100 : 0;
  if (endringer >= ENDRING_VARSEL)
    signaler.push({ niva: endringer >= ENDRING_GRENSE ? "hoy" : "middels", hva: `Tilleggene er ${Math.round(endringer)} % av kontraktssummen`, detalj: `Standarden har en grense på ${ENDRING_GRENSE} % netto for hva som kan pålegges som endringer. Sjekk kontrakten før dere tar på dere mer.` });
  // Sluttfristen flyttes med godkjent fristforlengelse
  const frist = k.sluttfrist ? leggTil(k.sluttfrist, saker.filter((s) => s.status === "avklart").reduce((n, s) => n + (s.dager ?? 0), 0)) : null;
  if (frist && !k.overtakelse && x.prosjekt.aktiv && frist < idag) {
    const dager = Math.round((Date.parse(idag) - Date.parse(frist)) / 864e5);
    const dm = dagmulkt(k, frist, idag);
    signaler.push({ niva: "hoy", hva: `Sluttfristen er passert med ${dager} ${dager === 1 ? "dag" : "dager"}`,
      detalj: dm ? `Dagmulkt etter kontrakten: ${kr(dm.perDag)} per hverdag, ${kr(dm.sum)} så langt, hvis forsinkelsen er vår.` : "Sjekk om det er krevd fristforlengelse for forsinkelsen." });
  }
  // Prognosen: sier fra før det skjer. Er fristen eller kalkylen alt passert, holder signalene over.
  if (pr && pagar) {
    if (pr.forsinket && !(frist! < idag))
      signaler.push({ niva: "hoy", hva: `Prognose: ferdig ${pr.forsinket} ${pr.forsinket === 1 ? "dag" : "dager"} etter fristen`,
        detalj: [pr.dagmulkt != null ? `Kan gi ${kr(pr.dagmulkt)} i dagmulkt hvis forsinkelsen er vår.` : "",
          pr.dagerKrevd ? `${pr.dagerKrevd} ${pr.dagerKrevd === 1 ? "dag" : "dager"} fristforlengelse er meldt, men ikke godkjent.` : "Ingen åpne saker krever fristforlengelse. Skyldes forsinkelsen byggherren, må det varsles."].filter(Boolean).join(" ") });
    if (pr.avvikTimer != null && ramme != null && brukt <= ramme && pr.avvikTimer > ramme * 0.05)
      signaler.push({ niva: pr.avvikTimer > ramme * 0.15 ? "hoy" : "middels", hva: `Prognose: ${Math.round(pr.avvikTimer)} t over kalkylen når jobben er ferdig`,
        detalj: "Sjekk om noe av arbeidet er endringer som skal varsles, mens fristen fortsatt løper." });
    if (pr.siste.prosent < 100 && pr.alder > FORNY_DAGER)
      signaler.push({ niva: "middels", hva: `Ferdiggraden er ikke oppdatert på ${pr.alder} dager`, detalj: "Prognosen blir ikke bedre enn siste anslag." });
  }
  signaler.sort((a, b) => (a.niva === b.niva ? 0 : a.niva === "hoy" ? -1 : 1));

  return {
    kontraktssum: k.kontraktssum, godkjenteTillegg, kontraktsverdi, fakturert, fakturertKilde, gjenstar, andelFakturert,
    ikkeFakturerteTillegg, venterTillegg, apneKrav, iSpill: venterTillegg + apneKrav, materiell, timer, prognose: pr,
    // NS 8415–8417: motparten er hovedentreprenøren
    signaler: signaler.map((s) => ({ ...s, hva: mot(s.hva, k.standard), ...(s.detalj ? { detalj: mot(s.detalj, k.standard) } : {}) })),
  };
}
