import { profileIdentity } from "../components/shotGraph";
import { restUrl } from "./gateway";
import type { ProfileRecord } from "./useProfiles";
import type { ShotContext, ShotSummary } from "./useShots";
import type { Workflow, WorkflowContext, WorkflowPatch } from "./useWorkflow";

type Profile = ProfileRecord["profile"];
type Recipe = NonNullable<WorkflowPatch["context"]>;
const COMPLETE = new Set(["targetWeight", "targetVolume", "profileAdvance", "machineEnded", "apiStop", "appStop"]);
const LOOKBACK_LIMIT = 50;
const LOOKBACK_PAGES = 3;
const LOOKUP_TIMEOUT_MS = 1500;

const inRange = (value: unknown, min: number, max: number): value is number =>
  typeof value === "number" && Number.isFinite(value) && value >= min && value <= max;

function grinderMatches(current: WorkflowContext, previous: ShotContext) {
  // A setting is calibrated to a physical grinder, not a model name.
  return Boolean(current.grinderId) && current.grinderId === previous.grinderId &&
    (current.grinderBurrs || null) === (previous.grinderBurrs || null);
}

export function favoriteRecipeContext(profile: Profile, current?: WorkflowContext, shot?: ShotSummary): Recipe | undefined {
  // Decaid profiles may specify absolute yield; they don't have default dose,
  // ratio or grind fields. Leave settings alone when there is no known default.
  const recipe: Recipe = {};
  if (inRange(profile.target_weight, Number.MIN_VALUE, Number.MAX_VALUE)) recipe.targetYield = profile.target_weight;
  const previous = shot?.workflow?.context;
  const identity = profileIdentity(profile);
  if (shot && current?.beanBatchId && previous?.beanBatchId === current.beanBatchId &&
      identity && profileIdentity(shot.workflow?.profile) === identity && COMPLETE.has(shot.stopReason ?? "")) {
    // Recall the configured recipe, not the accidental overshoot in the cup.
    if (inRange(previous.targetDoseWeight, 5, 30)) recipe.targetDoseWeight = previous.targetDoseWeight;
    if (inRange(previous.targetYield, 1, 200)) recipe.targetYield = previous.targetYield;
    if (grinderMatches(current, previous) && typeof previous.grinderSetting === "string" &&
        previous.grinderSetting.trim() && previous.grinderSetting.length <= 32) {
      recipe.grinderSetting = previous.grinderSetting;
    }
  }
  return Object.keys(recipe).length ? recipe : undefined;
}

export async function resolveFavoriteRecipe(profile: Profile, initial: WorkflowContext, now = Date.now()): Promise<Recipe | undefined> {
  const fallback = favoriteRecipeContext(profile);
  const identity = profileIdentity(profile);
  if (!initial.beanBatchId || !identity) return fallback;

  const controller = new AbortController();
  const timeout = window.setTimeout(() => controller.abort(), LOOKUP_TIMEOUT_MS);
  const request = async (path: string) => {
    const response = await fetch(restUrl(path), { signal: controller.signal, cache: "no-cache" });
    if (!response.ok) throw new Error(`Gateway returned ${response.status}`);
    return response.json();
  };
  try {
    let offset = 0;
    for (let page = 0; page < LOOKBACK_PAGES; page++) {
      const params = new URLSearchParams({
        limit: String(LOOKBACK_LIMIT), offset: String(offset), order: "desc",
        beanBatchId: initial.beanBatchId, profileTitle: profile.title,
      });
      const body = await request(`/shots?${params}`) as { items?: ShotSummary[]; total?: number };
      if (!Array.isArray(body?.items) || !body.items.length) return fallback;
      const newest = body.items.filter((shot) =>
        shot && Date.parse(shot.timestamp) < now && COMPLETE.has(shot.stopReason ?? "") &&
        shot.workflow?.context?.beanBatchId === initial.beanBatchId &&
        profileIdentity(shot.workflow?.profile) === identity,
      ).sort((a, b) => Date.parse(b.timestamp) - Date.parse(a.timestamp))[0];
      if (newest) {
        // A bean/grinder selection or a manual edit can happen while history
        // loads. Don't put the old setup's values on that newer workflow.
        const current = (await request("/workflow") as Workflow | null)?.context;
        if (current?.beanBatchId !== initial.beanBatchId) return fallback;
        const recipe = favoriteRecipeContext(profile, current, newest);
        if (recipe && current && recipe.targetDoseWeight !== undefined && current.targetDoseWeight !== initial.targetDoseWeight) {
          delete recipe.targetDoseWeight;
        }
        if (recipe && current && current.targetYield !== initial.targetYield) delete recipe.targetYield;
        if (recipe && current && current.grinderSetting !== initial.grinderSetting) delete recipe.grinderSetting;
        return recipe && Object.keys(recipe).length ? recipe : undefined;
      }
      offset += body.items.length;
      if (typeof body.total === "number" && offset >= body.total) return fallback;
    }
  } catch {
    // History is helpful but not required to load a profile.
  } finally {
    window.clearTimeout(timeout);
  }
  return fallback;
}
