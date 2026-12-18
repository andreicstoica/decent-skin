import { useEffect, useRef, useState } from "react";
import { EXTRACTING, type MachineSnapshot } from "./types";

// Derived from state transitions, not the shot record: no record exists until
// the shot ends.
export function useShotTimer(snapshot: MachineSnapshot | null) {
  const [elapsed, setElapsed] = useState(0);
  const startedAt = useRef<number | null>(null);
  const extracting = !!snapshot && EXTRACTING.has(snapshot.state.substate);
  const [wasExtracting, setWasExtracting] = useState(extracting);

  if (extracting !== wasExtracting) {
    setWasExtracting(extracting);
    if (extracting) setElapsed(0);
  }

  useEffect(() => {
    if (!extracting) {
      startedAt.current = null;
      return;
    }
    startedAt.current ??= Date.now();
    const tick = window.setInterval(() => {
      if (startedAt.current) setElapsed((Date.now() - startedAt.current) / 1000);
    }, 100);
    return () => window.clearInterval(tick);
  }, [extracting]);

  return { elapsed, extracting };
}
