import { useEffect, useRef, useState } from "react";
import { restUrl } from "./gateway";
import type { BrewMode } from "./types";

const STOP_TIMEOUT = 8_000;
const STOP_ERROR = "Could not confirm Stop. Use the machine’s controls if it is still running.";

type StopRequest = { controller: AbortController; timer?: number };

export function useBrewStop(mode: BrewMode | null, purging: boolean) {
  const pending = useRef<StopRequest | null>(null);
  const [status, setStatus] = useState<"idle" | "pending" | "failed">("idle");
  const [previousMode, setPreviousMode] = useState(mode);
  if (mode !== previousMode) {
    setPreviousMode(mode);
    setStatus("idle");
  }

  useEffect(() => () => {
    const request = pending.current;
    pending.current = null;
    request?.controller.abort();
    window.clearTimeout(request?.timer);
  }, [mode]);

  async function stop() {
    if (!mode || purging || pending.current) return;
    const controller = new AbortController();
    const request: StopRequest = { controller };
    pending.current = request;
    setStatus("pending");
    const failed = () => {
      if (pending.current !== request) return;
      pending.current = null;
      window.clearTimeout(request.timer);
      setStatus("failed");
    };
    request.timer = window.setTimeout(() => { controller.abort(); failed(); }, STOP_TIMEOUT);
    try {
      const response = await fetch(restUrl("/machine/state/idle"), { method: "PUT", signal: controller.signal });
      if (!response.ok) failed();
      // HTTP acknowledgement means the command was accepted, not that the
      // purge or the mode ended. Remain pending until telemetry or timeout.
    } catch {
      failed();
    }
  }

  return {
    stop,
    stopping: status === "pending",
    stopError: status === "failed" && !purging ? STOP_ERROR : null,
  };
}
