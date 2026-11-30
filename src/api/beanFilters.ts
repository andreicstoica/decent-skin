import type { Bean, BeanWithBatches } from "./useBeans";

/** The label a blank roaster gets, shared with the "By roaster" grouping. */
export const NO_ROASTER = "No roaster";

export function roasterName(bean: Bean): string {
  return (bean.roaster ?? "").trim() || NO_ROASTER;
}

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

export function matchesRoaster(bean: Bean, selected: string): boolean {
  if (!selected) return true;
  return roasterName(bean) === selected;
}
