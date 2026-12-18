import { useMemo } from "react";
import { useQuery } from "@tanstack/react-query";
import { restUrl } from "../api/gateway";
import type { ShotDetail, ShotSummary } from "../api/useShots";
import { initialTimeSpan, profileIdentity, recentShotDurations } from "./shotGraph";

export function useShotHorizon(profile: unknown, title: string | undefined, idle: boolean) {
  const identity = useMemo(() => profileIdentity(profile), [profile]);
  const { data } = useQuery({
    queryKey: ["shots", "horizon", identity],
    enabled: idle && !!identity && !!title,
    staleTime: 5 * 60_000,
    retry: false,
    queryFn: async ({ signal }) => {
      const params = new URLSearchParams({ limit: "50", order: "desc", profileTitle: title! });
      const response = await fetch(restUrl(`/shots?${params}`), { signal });
      if (!response.ok) throw new Error(`History returned ${response.status}`);
      const page = await response.json() as { items: ShotSummary[] };
      return recentShotDurations(identity!, page.items, async (id) => {
        const shot = await fetch(restUrl(`/shots/${encodeURIComponent(id)}`), { signal });
        if (shot.status === 404) return null;
        if (!shot.ok) throw new Error(`Shot returned ${shot.status}`);
        return await shot.json() as ShotDetail;
      });
    },
  });
  return initialTimeSpan(data);
}
