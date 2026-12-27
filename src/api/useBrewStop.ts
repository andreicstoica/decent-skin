import { useEffect, useEffectEvent, useRef, useState } from "react";
import { restUrl } from "./gateway";
import type { BrewMode } from "./types";

const STOP_TIMEOUT = 8_000;
/** An answered stop can still take a moment to change what the machine reports. */
const SETTLE_MS = 1_000;
const STOP_ERROR = "Could not confirm Stop. Use the machine’s controls if it is still running.";

type StopRequest = { controller: AbortController; timer?: number; acknowledged?: boolean; awaitingPurge: boolean };

/**
 * One stop request at a time. When `awaitingPurge` changes, an acknowledged
 * stop is finished and the wand can be purged with a second one. A stop with no
 * answer yet still blocks: Decaid may be about to pass it to the machine.
 */
export function useBrewStop(mode: BrewMode | null, purging: boolean, awaitingPurge: boolean) {
  const pending = useRef<StopRequest | null>(null);
  const [status, setStatus] = useState<"idle" | "pending" | "failed">("idle");
  const [acknowledged, setAcknowledged] = useState(0);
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

  const settle = useEffectEvent((request: StopRequest) => {
    if (pending.current !== request || !request.acknowledged || request.awaitingPurge === awaitingPurge) return;
    pending.current = null;
    window.clearTimeout(request.timer);
    setStatus("idle");
  });

  useEffect(() => {
    const request = pending.current;
    if (!request) return;
    const timer = window.setTimeout(() => settle(request), SETTLE_MS);
    return () => window.clearTimeout(timer);
  }, [awaitingPurge, acknowledged]);

  // The purge proves the stop arrived, however long the purge then takes.
  useEffect(() => {
    if (!purging || !pending.current) return;
    window.clearTimeout(pending.current.timer);
    pending.current = null;
    setStatus("idle");
  }, [purging]);

  async function stop() {
    if (!mode || purging || pending.current) return;
    const controller = new AbortController();
    const request: StopRequest = { controller, awaitingPurge };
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
      if (!response.ok) return failed();
      request.acknowledged = true;
      setAcknowledged((n) => n + 1);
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
