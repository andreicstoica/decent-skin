import { useEffect, useState } from "react";

/** True once `key` has stayed the same for `ms`. A null key never passes. */
export function usePassed(key: string | null, ms: number): boolean {
  const [passedKey, setPassedKey] = useState<string | null>(null);
  useEffect(() => {
    if (key === null) return;
    const timer = window.setTimeout(() => setPassedKey(key), ms);
    return () => {
      window.clearTimeout(timer);
      setPassedKey(null);
    };
  }, [key, ms]);
  return key !== null && passedKey === key;
}
