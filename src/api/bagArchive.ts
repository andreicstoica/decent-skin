import { useMutation, useQuery } from "@tanstack/react-query";
import { parseAltitudeInput } from "./bagDossier";
import type { BagFormValues } from "./bagForm";
import { postToPlugin } from "./bagLookup";
import { restUrl } from "./gateway";

/** A separate, optional plugin. Without it Cubby never mentions an archive. */
const archiveEndpoint = (action: string) => restUrl(`/plugins/packaging-archive.reaplugin/${action}`);

export function useArchiveReady(enabled: boolean) {
  return useQuery({
    queryKey: ["packaging-archive-status"],
    enabled,
    queryFn: async ({ signal }): Promise<boolean> => {
      try {
        const res = await fetch(archiveEndpoint("status"), { signal });
        if (!res.ok) return false;
        const status: { configured?: unknown } | null = await res.json();
        return status?.configured === true;
      } catch {
        return false;
      }
    },
    staleTime: 30_000,
    retry: false,
  });
}

export interface ArchiveBag {
  id: string;
  /** The local calendar day, as YYYY-MM-DD. */
  added: string;
  roaster: string;
  name: string;
  roasterCountry?: string;
  country?: string;
  region?: string;
  producer?: string;
  processing?: string;
  variety?: string[];
  altitude?: [number, number];
  roastLevel?: string;
  species?: string;
  decaf?: boolean;
  tastingNotes?: string;
}

function localDay(date: Date): string {
  const month = String(date.getMonth() + 1).padStart(2, "0");
  const day = String(date.getDate()).padStart(2, "0");
  return `${date.getFullYear()}-${month}-${day}`;
}

export function buildArchiveBag(
  beanId: string,
  values: BagFormValues,
  roasterCountry?: string,
): ArchiveBag {
  const optional = (value: string) => value.trim() || undefined;
  const variety = values.variety.split(",").map((s) => s.trim()).filter(Boolean);
  const altitude = parseAltitudeInput(values.altitude);
  return {
    id: beanId,
    added: localDay(new Date()),
    roaster: values.roaster.trim(),
    name: values.name.trim(),
    roasterCountry,
    country: optional(values.country),
    region: optional(values.region),
    producer: optional(values.producer),
    processing: optional(values.processing),
    variety: variety.length ? variety : undefined,
    altitude: altitude ?? undefined,
    roastLevel: optional(values.roastLevel),
    species: optional(values.species),
    decaf: values.decaf || undefined,
    tastingNotes: optional(values.notes),
  };
}

/** `rebuilding` is false when the bag was stored but the site did not start updating. */
interface ArchiveResult {
  rebuilding: boolean;
}

export function useArchiveActions() {
  const add = useMutation({
    mutationFn: (bag: ArchiveBag & { photo: string }) =>
      postToPlugin<ArchiveResult>(archiveEndpoint("add"), bag, "Could not add the bag"),
  });
  const undo = useMutation({
    mutationFn: (id: string) =>
      postToPlugin<ArchiveResult>(archiveEndpoint("remove"), { id }, "Could not remove the bag"),
  });
  return { add, undo, pending: add.isPending || undo.isPending };
}
