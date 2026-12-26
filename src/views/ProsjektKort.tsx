// Prosjektlista på mobil: korte kort med det man trenger ute på jobb (timer, ring, kart). Resten ligger under «Mer».
import { useState } from "react";
import { telLenke } from "../lib/kart";
import { t2, timeStatus } from "../lib/timer";
import { Stjerne } from "./Favoritt";

export interface KortInfo {
  id: string; nr: number | null; navn: string; aktiv: boolean; kunde: string; adresse: string; avstand: string;
  telefon: string; brukt: number; kalkyle: number | null; avvik: number; liteFakturert: boolean;
  /** Det som vises under «Mer» */
  mer: React.ReactNode;
}

export function ProsjektKort({ k, apne }: { k: KortInfo; apne: (id: string) => void }) {
  const [mer, setMer] = useState(false);
  const st = timeStatus(k.brukt, k.kalkyle);
  return (
    <li className={`pkort${k.aktiv ? "" : " avsluttet"}`}>
      <div className="pkort-topp">
        <button type="button" className="pkort-navn" onClick={() => apne(k.id)}>
          <b data-ikke-oversett>{k.navn}</b>
          <span className="small muted" data-ikke-oversett>{[k.nr, k.kunde].filter(Boolean).join(" · ")}</span>
        </button>
        <Stjerne prosjektId={k.id} navn={k.navn} />
      </div>
      {(k.brukt > 0 || !!k.kalkyle) && (
        <div className={`pkort-timer timecelle ${st.status}`}>
          <span>{t2(k.brukt)}{k.kalkyle ? ` / ${t2(k.kalkyle)}` : ""} t</span>
          {k.kalkyle ? <div className="tbar liten"><i style={{ width: `${Math.min(100, st.pct ?? 0)}%` }} /></div> : null}
          {st.status === "snart" || st.status === "over" ? <span className="small">{st.tekst}</span> : null}
        </div>
      )}
      {(k.avvik > 0 || k.liteFakturert) && (
        <div className="row pkort-merker">
          {k.avvik > 0 && <span className="chip avslatt">{k.avvik === 1 ? "1 åpent avvik" : `${k.avvik} åpne avvik`}</span>}
          {k.liteFakturert && <span className="chip venter">Lite fakturert</span>}
        </div>
      )}
      <div className="pkort-valg">
        {k.telefon && <a className="btn sm" href={telLenke(k.telefon)}>Ring</a>}
        {k.adresse && <a className="btn sm" href={`https://www.google.com/maps/search/?api=1&query=${encodeURIComponent(k.adresse)}`} target="_blank" rel="noreferrer"><span>Kart</span>{k.avstand && <span className="muted" data-ikke-oversett> {k.avstand}</span>}</a>}
        <button type="button" className="btn sm" aria-expanded={mer} onClick={() => setMer(!mer)}>{mer ? "Mindre" : "Mer"}</button>
      </div>
      {mer && <div className="pkort-mer">{k.mer}</div>}
    </li>
  );
}
