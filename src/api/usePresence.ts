import { useEffect, useRef } from "react";
import { useMutation, useQuery, useQueryClient } from "@tanstack/react-query";
import { restUrl } from "./gateway";

/** The fields Decaid documents for presence/sleep (see Skins.md "Presence & Sleep"). */
export interface PresenceSettings {
  userPresenceEnabled: boolean;
  sleepTimeoutMinutes: number;
}

export interface PresenceSettingsPatch {
  userPresenceEnabled?: boolean;
  sleepTimeoutMinutes?: number;
}

const presenceQuery = {
  queryKey: ["presence-settings"] as const,
  queryFn: async (): Promise<PresenceSettings | null> => {
    const res = await fetch(restUrl("/presence/settings"));
    return res.ok ? ((await res.json()) as PresenceSettings) : null;
  },
};

export function usePresenceSettings() {
  return useQuery(presenceQuery);
}

/**
 * Saves only the changed fields. Decaid applies partial updates, so echoing
 * the rest back (including wake schedules) would race other editors.
 */
export function useSavePresenceSettings() {
  const client = useQueryClient();
  return useMutation({
    scope: { id: "presence-settings" },
    mutationFn: async (patch: PresenceSettingsPatch) => {
      const res = await fetch(restUrl("/presence/settings"), {
        method: "POST",
        headers: { "Content-Type": "application/json" },
        body: JSON.stringify(patch),
      });
      if (!res.ok) throw new Error(`Gateway returned ${res.status}`);
    },
    onSuccess: () => client.invalidateQueries({ queryKey: ["presence-settings"] }),
  });
}

/** How often user interaction may signal presence to the machine. */
const HEARTBEAT_INTERVAL_MS = 60_000;

/**
 * Signals user presence so the machine does not auto-sleep while someone uses
 * Cubby. Only a real tap or key press counts: the tablet stays open all day,
 * so a timer or visibility-driven heartbeat would keep the boiler hot overnight. Posts once on mount and then on pointer/key activity, throttled to at
 * most one POST per minute, and never while the document is hidden or the
 * machine is asleep.
 */
export function useHeartbeat(asleep: boolean) {
  const last = useRef(0);

  useEffect(() => {
    const send = () => {
      if (asleep || document.hidden) return;
      const now = Date.now();
      if (now - last.current < HEARTBEAT_INTERVAL_MS) return;
      last.current = now;
      void fetch(restUrl("/machine/heartbeat"), { method: "POST" }).catch(() => {});
    };

    send();
    document.addEventListener("pointerdown", send);
    document.addEventListener("keydown", send);
    return () => {
      document.removeEventListener("pointerdown", send);
      document.removeEventListener("keydown", send);
    };
  }, [asleep]);
}
