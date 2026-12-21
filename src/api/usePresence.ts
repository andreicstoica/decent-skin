import { useEffect, useRef } from "react";
import { useMutation, useQuery, useQueryClient } from "@tanstack/react-query";
import { restUrl } from "./gateway";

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
      client.setQueryData<PresenceSettings | null>(["presence-settings"], (prev) =>
        prev ? { ...prev, ...patch } : prev,
      );
    },
    onSuccess: () => client.invalidateQueries({ queryKey: ["presence-settings"] }),
  });
}

const HEARTBEAT_INTERVAL_MS = 60_000;

/**
 * Only taps and key presses count. The tablet keeps Cubby open all day, so a
 * timer or visibility-driven heartbeat would keep the boiler hot overnight.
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
