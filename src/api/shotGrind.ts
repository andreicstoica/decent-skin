/** Patches only the recorded grind. The rest of the shot — profile, dose,
 * bean, ratings, measurements — stays as Decaid stored it.
 * Verified against decentespresso/decaid (shots_handler.dart::_updateShot,
 * ref 825ab198): PUT /api/v1/shots/:id deep-merges the body. A 2xx is not
 * enough; older gateways ignore workflow patches and still return 200.
 */
export async function saveShotGrind(url: string, id: string, grinderSetting: string) {
  const setting = grinderSetting.trim();
  if (!setting) throw new Error("Enter a grind setting.");
  if (setting.length > 32) throw new Error("Grind settings stay within 32 characters.");
  const response = await fetch(url, {
    method: "PUT",
    headers: { "Content-Type": "application/json" },
    body: JSON.stringify({ workflow: { context: { grinderSetting: setting } } }),
  });
  if (!response.ok) throw new Error(`Could not save grind (gateway ${response.status}). Try again when Decaid is reachable.`);
  const saved = await response.json();
  if (saved?.id !== id || saved?.workflow?.context?.grinderSetting !== setting) {
    throw new Error("Decaid did not confirm the grind change. Reload the shot to check it; this gateway may need an update.");
  }
  return saved;
}

/** Same grind is a no-op, unless Visualizer rejected the last push and this is a retry. */
export function shouldSaveGrind(next: string, current: string, syncFailed: boolean) {
  if (!next) return false;
  return next !== current || syncFailed;
}

export function withGrinderSetting<T extends { workflow?: { context?: object } | null }>(
  shot: T,
  grinderSetting: string,
): T {
  const workflow = shot.workflow ?? {};
  return {
    ...shot,
    workflow: {
      ...workflow,
      context: { ...workflow.context, grinderSetting },
    },
  };
}
