import type { Bean, BeanWithBatches } from "./useBeans";

/** The label a blank roaster gets, shared with the "By roaster" grouping. */
export const NO_ROASTER = "No roaster";

/** A bean's roaster, or "No roaster" when none is recorded. */
export function roasterName(bean: Bean): string {
  return (bean.roaster ?? "").trim() || NO_ROASTER;
}

/** The distinct roasters in the bean list, sorted case-insensitively. */
export function listRoasters(items: BeanWithBatches[]): string[] {
  const seen = new Set<string>();
  const out: string[] = [];
  for (const { bean } of items) {
    const name = roasterName(bean);
    if (!seen.has(name)) {
      seen.add(name);
      out.push(name);
    }
  }
  return out.sort((a, b) => a.localeCompare(b, undefined, { sensitivity: "base" }));
}

/** Whether a bean belongs to the selected roaster ("" selects every roaster). */
export function matchesRoaster(bean: Bean, selected: string): boolean {
  if (!selected) return true;
  return roasterName(bean) === selected;
}
