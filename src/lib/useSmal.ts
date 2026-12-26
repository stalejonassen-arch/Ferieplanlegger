import { useEffect, useState } from "react";

const SPORRING = "(max-width: 640px)";
/** Sann på mobil (samme grense som i styles.css). Følger med når skjermen snus. */
export function useSmal(): boolean {
  const [smal, setSmal] = useState(() => window.matchMedia(SPORRING).matches);
  useEffect(() => {
    const m = window.matchMedia(SPORRING);
    const f = () => setSmal(m.matches);
    m.addEventListener("change", f);
    return () => m.removeEventListener("change", f);
  }, []);
  return smal;
}
