import { useEffect, useState } from "react";
import { useApp } from "../App";
import { prosjektRest } from "../lib/pipen";
import { t2, timeStatus } from "../lib/timer";

/**
 * Kompakt: planlagte timer på prosjektet mot det som er ført så langt (alle ansatte), og hvor mange timer som er igjen.
 * Økter som pågår nå (den innloggede og kolleger på samme prosjekt) regnes med og oppdateres hvert minutt.
 */
export function ProsjektForbruk({ prosjektId, lys }: { prosjektId: string; lys?: boolean }) {
  const { d } = useApp();
  const [naa, setNaa] = useState(() => new Date());
  useEffect(() => { const i = setInterval(() => setNaa(new Date()), 60_000); return () => clearInterval(i); }, []);
  const p = d.prosjekter.find((x) => x.id === prosjektId);
  if (!p) return null;
  const r = prosjektRest(d, p, naa);
  const s = timeStatus(r.fort, r.ramme);
  return (
    <div className={`forbruk ${s.status}${lys ? " lys" : ""}`} aria-label="Timer på prosjektet">
      {r.ramme ? (
        <div className="forbruk-rad">
          <span className="forbruk-igjen">{r.over > 0 ? <><b>{t2(Math.round(r.over))} t</b> over kalkyle</> : <><b>{t2(Math.round(r.igjen ?? 0))} t</b> igjen</>}</span>
          <span>{t2(Math.round(r.fort * 4) / 4)} av {t2(r.ramme)} t ført{r.pagaende > 0 ? " (med det som pågår nå)" : ""}</span>
        </div>
      ) : (
        <div className="forbruk-rad">
          <span><b>{t2(Math.round(r.fort * 4) / 4)}</b> timer ført så langt</span>
          <span className="forbruk-tekst">Ingen plan lagt inn</span>
        </div>
      )}
      {r.ramme ? <div className="tbar"><i style={{ width: `${Math.min(100, s.pct ?? 0)}%` }} /></div> : null}
    </div>
  );
}
