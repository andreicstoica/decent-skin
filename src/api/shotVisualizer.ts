/** Push a stored shot's grind to the Visualizer shot it already maps to.
 *
 * Decaid's visualizer.reaplugin (v1.5.11) does two different things:
 * - POST /api/v1/plugins/visualizer.reaplugin/forwardSyncNow
 *   PATCHes https://visualizer.coffee/api/shots/:visualizerId with the
 *   shot's mapped metadata, including grinder_setting. This updates the
 *   existing Visualizer shot. Local values win for every mapped field.
 * - POST /api/v1/plugins/visualizer.reaplugin/upload
 *   POSTs https://visualizer.coffee/api/shots/upload and creates a new
 *   Visualizer shot. Used only when this shot has never been linked,
 *   so a correction does not leave a second copy behind.
 *
 * PUT /api/v1/shots/:id also emits shotUpdated, and the plugin then
 * PATCHes grinder_setting on its own. forwardSyncNow is the call that
 * reports whether that update landed.
 */

export type GrindSync =
  | { kind: "updated"; visualizerId: string }
  | { kind: "not-linked" }
  | { kind: "unavailable"; reason: string }
  | { kind: "failed"; message: string };

interface SyncBody {
  ok?: boolean;
  result?: { ok?: boolean; visualizerId?: string; skipped?: string; error?: string };
  visualizer_id?: string;
  error?: string;
  detail?: string;
}

const SKIPPED: Record<string, string> = {
  "no credentials": "Visualizer is not signed in, so the shot there still has the old grind.",
  "missing shot": "Visualizer could not read this shot.",
  "empty update": "Visualizer had no grind to send.",
  suppressed: "Visualizer skipped this change.",
  "no shot id": "Visualizer was not given a shot to update.",
};

async function readBody(response: Response): Promise<SyncBody> {
  try {
    return (await response.json()) as SyncBody;
  } catch {
    return {};
  }
}

export async function syncShotGrind(pluginUrl: string, shotId: string): Promise<GrindSync> {
  let forward: Response;
  try {
    forward = await fetch(`${pluginUrl}/forwardSyncNow`, {
      method: "POST",
      headers: { "Content-Type": "application/json" },
      body: JSON.stringify({ shotId }),
    });
  } catch (error) {
    return { kind: "failed", message: error instanceof Error ? error.message : "Visualizer could not be reached." };
  }
  if (forward.status === 404 || forward.status === 403) {
    return { kind: "unavailable", reason: "The Visualizer plugin is not available, so only shot history was updated." };
  }
  const body = await readBody(forward);
  const result = body.result;
  if (result?.skipped === "no mapping") return uploadUnlinked(pluginUrl, shotId);
  if (result?.skipped) {
    return { kind: "unavailable", reason: SKIPPED[result.skipped] ?? `Visualizer skipped the update (${result.skipped}).` };
  }
  if (result?.error || !forward.ok) {
    return { kind: "failed", message: result?.error || body.detail || body.error || `Visualizer returned ${forward.status}.` };
  }
  if (result?.ok && result.visualizerId) return { kind: "updated", visualizerId: String(result.visualizerId) };
  return { kind: "failed", message: "Visualizer did not confirm the update." };
}

async function uploadUnlinked(pluginUrl: string, shotId: string): Promise<GrindSync> {
  let uploaded: Response;
  try {
    uploaded = await fetch(`${pluginUrl}/upload`, {
      method: "POST",
      headers: { "Content-Type": "application/json" },
      body: JSON.stringify({ shotId }),
    });
  } catch (error) {
    return { kind: "failed", message: error instanceof Error ? error.message : "Visualizer could not be reached." };
  }
  if (uploaded.status === 404 || uploaded.status === 403) return { kind: "not-linked" };
  const body = await readBody(uploaded);
  if (uploaded.ok && body.visualizer_id) return { kind: "updated", visualizerId: String(body.visualizer_id) };
  return { kind: "failed", message: body.detail || body.error || `Visualizer returned ${uploaded.status}.` };
}

export function grindStatusText(sync: GrindSync): string {
  switch (sync.kind) {
    case "updated":
      return "Grind saved. Visualizer has the corrected grind.";
    case "not-linked":
      return "Grind saved. This shot is not on Visualizer.";
    case "unavailable":
      return `Grind saved. ${sync.reason}`;
    case "failed":
      return `Grind saved in history. Visualizer did not update. ${sync.message}`;
  }
}
