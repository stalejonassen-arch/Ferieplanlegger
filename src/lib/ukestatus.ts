// ByggLogg Kontrakt: ukestatus til daglig leder. Hver mandag kl. 07 får daglig leder én e-post (og ett push)
// med alle aktive NS-prosjekter: frister denne uken og passerte frister, åpne saker, penger i spill,
// signaler fra økonomien og «Kan gi krav?»-forslag som ikke er behandlet.
// Brukes av `supabase/functions/paaminnelse` (?jobb=ukestatus) og av appen (forhåndsvisning).
// Filen importeres også av Deno, så importene må ha filendelse og ingen avhengigheter.
import { frister, leggTil, type EgenFrist, type Frist, type KontraktFrist, type Mote, type NsKontrakt, type NsSak, type NsVarsel, type RegTillegg } from "./ns.ts";
import { kontraktOkonomi, type OkonomiOrdre, type Signal } from "./kontraktOkonomi.ts";
import { kravForslag, type ForslagKilde } from "./kravForslag.ts";
import type { Fremdrift } from "./prognose.ts";

export type UsProsjekt = { id: string; navn: string; aktiv: boolean; estimert_timer: number | null; visma_kalkyle_timer?: number | null };
export type UkeProsjekt = {
  prosjekt_id: string;
  prosjekt: string;
  /** Passerte frister og frister de neste 7 dagene, tidligste først */
  frister: Frist[];
  apneSaker: number;
  iSpill: number;
  kontraktsverdi: number | null;
  fakturert: number;
  signaler: Signal[];
  forslag: number;
  /** Det mest presserende først: passert frist, viktig signal, frist denne uken, resten */
  vekt: number;
};

/** Kalkyle som i timer.ts (0 = ingen arbeidstimer, ellers ByggLogg før Visma) */
const kalk = (p: UsProsjekt): number | null =>
  p.estimert_timer != null && Number(p.estimert_timer) === 0 ? 0
    : p.estimert_timer ? Number(p.estimert_timer) : p.visma_kalkyle_timer ? Number(p.visma_kalkyle_timer) : null;

const APNE: NsSak["status"][] = ["ny", "varslet", "krav", "bestridt"];

export function ukestatus(x: {
  kontrakter: NsKontrakt[]; saker: NsSak[]; varsler: NsVarsel[]; kfrister: KontraktFrist[]; prosjekter: UsProsjekt[];
  tillegg: (RegTillegg & { opprettet?: string })[];
  timer: { id: string; prosjekt_id: string | null; ansatt_id: string; dato: string; timer: number | string; beskrivelse: string }[];
  ordrer?: OkonomiOrdre[]; egetKundenr?: number | null;
  dagbok: { id: string; prosjekt_id: string; ansatt_id: string; dato: string; tekst: string; hindringer: string }[];
  avvik: { id: string; prosjekt_id: string | null; meldt_av: string; tittel: string; beskrivelse: string; opprettet: string }[];
  avvist: { kontrakt_id: string; kilde: ForslagKilde; kilde_id: string }[];
  fremdrift?: Fremdrift[]; timepris?: number | null;
  moter?: (Mote & { kontrakt_id: string })[]; egne?: EgenFrist[];
}, idag: string): UkeProsjekt[] {
  const uke = leggTil(idag, 7);
  const ut: UkeProsjekt[] = [];
  for (const k of x.kontrakter) {
    const p = x.prosjekter.find((y) => y.id === k.prosjekt_id);
    if (!p || !p.aktiv) continue;
    const saker = x.saker.filter((s) => s.kontrakt_id === k.id);
    const fs = frister(k, saker, x.varsler, x.kfrister.filter((f) => f.kontrakt_id === k.id), idag, (x.moter ?? []).filter((m) => m.kontrakt_id === k.id), (x.egne ?? []).filter((f) => f.kontrakt_id === k.id))
      .filter((f) => f.niva === "over" || f.dato <= uke)
      .sort((a, b) => a.dato.localeCompare(b.dato));
    const o = kontraktOkonomi(k, { prosjekt: p, saker: x.saker, tillegg: x.tillegg, timer: x.timer, ordrer: x.ordrer, egetKundenr: x.egetKundenr, kalkyle: kalk(p), fremdrift: x.fremdrift, timepris: x.timepris }, idag);
    const forslag = kravForslag(k, { dagbok: x.dagbok, avvik: x.avvik, timer: x.timer, saker: x.saker, avvist: x.avvist }, idag).length;
    const passert = fs.some((f) => f.niva === "over");
    const viktig = o.signaler.some((s) => s.niva === "hoy");
    ut.push({
      prosjekt_id: p.id, prosjekt: p.navn, frister: fs, apneSaker: saker.filter((s) => APNE.includes(s.status)).length,
      iSpill: o.iSpill, kontraktsverdi: o.kontraktsverdi, fakturert: o.fakturert, signaler: o.signaler, forslag,
      vekt: (passert ? 8 : 0) + (viktig ? 4 : 0) + (fs.length ? 2 : 0) + (forslag || o.signaler.length ? 1 : 0),
    });
  }
  return ut.sort((a, b) => b.vekt - a.vekt || a.prosjekt.localeCompare(b.prosjekt, "nb"));
}

/** Kort oppsummering til push og emnefelt */
export function ukeOppsummering(liste: UkeProsjekt[]): string {
  const passert = liste.reduce((n, p) => n + p.frister.filter((f) => f.niva === "over").length, 0);
  const uke = liste.reduce((n, p) => n + p.frister.filter((f) => f.niva !== "over").length, 0);
  const forslag = liste.reduce((n, p) => n + p.forslag, 0);
  const deler = [
    passert ? `${passert} passert${passert === 1 ? "" : "e"} frist${passert === 1 ? "" : "er"}` : "",
    uke ? `${uke} frist${uke === 1 ? "" : "er"} denne uken` : "",
    forslag ? `${forslag} mulig${forslag === 1 ? "" : "e"} krav å vurdere` : "",
  ].filter(Boolean);
  return deler.length ? deler.join(", ") : "Ingen frister denne uken";
}

const esc = (s: string) => s.replace(/&/g, "&amp;").replace(/</g, "&lt;").replace(/>/g, "&gt;");
const kr = (n: number) => `kr ${Math.round(n).toLocaleString("nb-NO")}`;
const dato = (iso: string) => { const [, m, d] = iso.split("-"); return `${Number(d)}.${Number(m)}.`; };
const NIVA_FARGE: Record<string, string> = { over: "#B42318", idag: "#B42318", snart: "#B54708", ok: "#5B6275" };

/** E-posten til daglig leder. Enkle tabeller og innebygde stiler, så den ser lik ut i Outlook og Gmail. */
export function ukestatusEpost(liste: UkeProsjekt[], o: { firma: string; uke: number; lenke: string; hoved?: string }): { emne: string; html: string } {
  const hoved = o.hoved ?? "#1F4D3A";
  const emne = `Ukestatus NS-kontrakter uke ${o.uke}: ${ukeOppsummering(liste)}`;
  const prosjekt = (p: UkeProsjekt) => {
    const frister = p.frister.length
      ? p.frister.map((f) => `<tr><td style="padding:4px 10px 4px 0;font-size:13px;font-weight:700;white-space:nowrap;color:${NIVA_FARGE[f.niva]}">${f.niva === "over" ? "Passert " : ""}${dato(f.dato)}</td><td style="padding:4px 0;font-size:13px;color:#111827">${esc(f.hva)}${f.preklusiv ? ' <span style="color:#B42318">(kan tape kravet)</span>' : ""}</td></tr>`).join("")
      : `<tr><td style="padding:4px 0;font-size:13px;color:#5B6275">Ingen frister de neste 7 dagene.</td></tr>`;
    const signaler = p.signaler.map((s) => `<li style="margin:2px 0;font-size:13px;color:${s.niva === "hoy" ? "#B42318" : "#111827"}">${esc(s.hva)}</li>`).join("");
    const nokkel = [
      p.apneSaker === 1 ? "1 åpen sak" : `${p.apneSaker} åpne saker`,
      p.iSpill ? `${kr(p.iSpill)} i spill` : "",
      p.kontraktsverdi != null ? `fakturert ${kr(p.fakturert)} av ${kr(p.kontraktsverdi)}` : "",
      p.forslag ? `${p.forslag} mulig${p.forslag === 1 ? "" : "e"} krav å vurdere` : "",
    ].filter(Boolean).join(" · ");
    return `<tr><td style="padding:16px 24px;border-top:1px solid #E5E7EB">
      <div style="font-size:16px;font-weight:800;color:#111827">${esc(p.prosjekt)}</div>
      <div style="font-size:12px;color:#5B6275;margin:2px 0 8px">${esc(nokkel)}</div>
      <table style="border-collapse:collapse">${frister}</table>
      ${signaler ? `<ul style="margin:8px 0 0;padding-left:18px">${signaler}</ul>` : ""}
    </td></tr>`;
  };
  const html = `<table style="width:100%;background:#F1F3EE;font-family:Arial,Helvetica,sans-serif"><tr><td style="padding:24px 12px">
  <table style="width:100%;max-width:600px;margin:0 auto;background:#FFFFFF;border-radius:14px;overflow:hidden">
    <tr><td style="background:${hoved};padding:20px 24px;color:#FFFFFF">
      <div style="font-size:13px;opacity:.85">ByggLogg Kontrakt · ${esc(o.firma)}</div>
      <div style="font-size:24px;font-weight:900;margin-top:6px">Ukestatus uke ${o.uke}</div>
      <div style="font-size:14px;margin-top:4px">${esc(ukeOppsummering(liste))}</div>
    </td></tr>
    ${liste.map(prosjekt).join("")}
    <tr><td style="padding:20px 24px">
      <a href="${esc(o.lenke)}" style="display:inline-block;background:${hoved};color:#FFFFFF;font-weight:800;font-size:15px;text-decoration:none;padding:12px 22px;border-radius:10px">Åpne fristoversikten</a>
      <p style="font-size:12px;color:#5B6275;margin:14px 0 0">Appen holder orden på frister og tall. Den avgjør ingen juridiske spørsmål.</p>
    </td></tr>
  </table></td></tr></table>`;
  return { emne, html };
}

/** ISO-ukenummer */
export function ukenr(iso: string): number {
  const d = new Date(`${iso}T12:00:00Z`);
  const dag = (d.getUTCDay() + 6) % 7;
  d.setUTCDate(d.getUTCDate() - dag + 3);
  const forste = new Date(Date.UTC(d.getUTCFullYear(), 0, 4));
  return 1 + Math.round(((d.getTime() - forste.getTime()) / 864e5 - 3 + ((forste.getUTCDay() + 6) % 7)) / 7);
}
