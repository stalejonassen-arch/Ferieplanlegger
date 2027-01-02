// ByggLogg Kontrakt: dokumentasjonen på én sak. Samler det som alt er ført på byggeplassen – varsler, svar, timer, dagbok,
// avvik og tillegg – i rekkefølge, så kravet kan begrunnes overfor byggherren (eller gis til advokat) uten å lete.
import type { NsSak, NsVarsel, RegTillegg } from "./ns.ts";

export type SakTimerad = { dato: string; ansatt_id: string; timer: number; beskrivelse: string };
export type Sakdok = {
  varsler: NsVarsel[];
  timer: SakTimerad[];
  sumTimer: number;
  /** Dagboksider for dagene saken gjelder: siden saken kom fra, og dagene det er ført timer på saken */
  dagbok: { id: string; dato: string; vaer: string; tekst: string; hindringer: string; ansatt_id: string }[];
  avvik: { tittel: string; beskrivelse: string; opprettet: string } | null;
  tillegg: RegTillegg[];
  /** Det som svekker saken hvis det ikke rettes */
  mangler: string[];
};

export function sakTimer<T extends { sak_id?: string | null; dato: string; ansatt_id: string; timer: number | string; beskrivelse: string }>(timer: T[], sakId: string): SakTimerad[] {
  return timer.filter((t) => t.sak_id === sakId).map((t) => ({ dato: t.dato, ansatt_id: t.ansatt_id, timer: Number(t.timer), beskrivelse: t.beskrivelse }))
    .sort((a, b) => a.dato.localeCompare(b.dato) || a.ansatt_id.localeCompare(b.ansatt_id));
}

export function sakdok(s: NsSak, x: {
  varsler: NsVarsel[];
  timer: { sak_id?: string | null; dato: string; ansatt_id: string; timer: number | string; beskrivelse: string }[];
  dagbok: { id: string; prosjekt_id: string; ansatt_id: string; dato: string; vaer: string; tekst: string; hindringer: string }[];
  avvik: { id: string; tittel: string; beskrivelse: string; opprettet: string }[];
  tillegg: RegTillegg[];
  antallBilder: number;
}): Sakdok {
  const timer = sakTimer(x.timer, s.id);
  const dager = new Set([...timer.map((t) => t.dato), s.oppdaget.slice(0, 10)]);
  const dagbok = x.dagbok.filter((d) => d.prosjekt_id === s.prosjekt_id && (d.id === s.dagbok_id || dager.has(d.dato))).sort((a, b) => a.dato.localeCompare(b.dato));
  const varsler = x.varsler.filter((v) => v.sak_id === s.id && v.sendt).sort((a, b) => a.sendt!.localeCompare(b.sendt!));
  const tillegg = x.tillegg.filter((t) => t.sak_id === s.id);
  const mangler = [
    s.type !== "endring" && !varsler.some((v) => v.retning === "ut") ? "Ingen skriftlig varsling er registrert som sendt." : "",
    s.belop == null && !s.regning && !(s.dager ?? 0) && !tillegg.some((t) => t.pris) ? "Kravet er ikke tallfestet, verken i kroner eller dager." : "",
    !timer.length ? "Ingen timer er ført på saken." : "",
    !x.antallBilder ? "Ingen bilder er knyttet til saken." : "",
    !dagbok.length ? "Ingen dagbok for dagene saken gjelder." : "",
  ].filter(Boolean);
  return { varsler, timer, sumTimer: timer.reduce((n, t) => n + t.timer, 0), dagbok, avvik: x.avvik.find((a) => a.id === s.avvik_id) ?? null, tillegg, mangler };
}
