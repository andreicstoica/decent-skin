import { useMutation, useQuery, useQueryClient } from "@tanstack/react-query";
import { restUrl } from "./gateway";

export type PluginSettingType = "string" | "number" | "boolean" | "enum";

export interface PluginSettingSchema {
  type: PluginSettingType;
  label?: string;
  description?: string;
  default?: unknown;
  secure?: boolean;
  values?: string[];
}

export interface PluginSource {
  kind: "github_release" | "github_branch" | "local_zip" | "local_folder";
  repo?: string | null;
  branch?: string | null;
  commit?: string | null;
  releaseTag?: string | null;
  assetName?: string | null;
  lastError?: string | null;
}

export interface PluginPendingUpdate {
  version?: string;
  releaseTag?: string | null;
  commit?: string | null;
  addedPermissions?: string[];
  detectedAt?: string;
}

export interface PluginRecord {
  id: string;
  name?: string;
  author?: string;
  description?: string;
  version?: string;
  apiVersion?: number;
  permissions?: string[];
  settings?: Record<string, PluginSettingSchema>;
  loaded?: boolean;
  autoLoad?: boolean;
  source?: PluginSource | null;
  pendingUpdate?: PluginPendingUpdate | null;
}

export type PluginSettingsValues = Record<string, unknown>;

export interface PluginUpdateResult {
  item: string;
  status: "updated" | "alreadyCurrent" | "failed" | "pendingApproval";
  error?: string;
}

export const pluginsKey = ["plugins"] as const;
export const pluginSettingsKey = (id: string) => ["plugin-settings", id] as const;

export function isSecureMarker(value: unknown): value is { isSet: boolean } {
  return (
    typeof value === "object" &&
    value !== null &&
    !Array.isArray(value) &&
    typeof (value as { isSet?: unknown }).isSet === "boolean"
  );
}

export function settingLabel(key: string, schema: PluginSettingSchema): string {
  const label = typeof schema.label === "string" ? schema.label.trim() : "";
  return label || key;
}

export function pluginSourceLabel(source?: PluginSource | null): string | null {
  if (!source) return null;
  if (source.kind === "github_branch") {
    if (source.repo && source.branch) return `${source.repo}@${source.branch}`;
    return source.repo || "GitHub branch";
  }
  if (source.kind === "github_release") {
    if (source.repo && source.releaseTag) return `${source.repo} (${source.releaseTag})`;
    return source.repo || "GitHub release";
  }
  if (source.kind === "local_zip") return "Local ZIP";
  if (source.kind === "local_folder") return "Local folder";
  return null;
}

async function readErrorMessage(response: Response, authFallback: string, fallback: string): Promise<string> {
  if (response.status === 401 || response.status === 403) return authFallback;
  try {
    const body = (await response.json()) as { error?: string; message?: string };
    const text = body.error || body.message;
    if (typeof text === "string" && text.trim()) return text.trim();
  } catch {
    // Non-JSON error body falls through to default message.
  }
  return fallback;
}

export function usePlugins() {
  return useQuery({
    queryKey: pluginsKey,
    queryFn: async ({ signal }): Promise<PluginRecord[]> => {
      const response = await fetch(restUrl("/plugins"), { signal });
      if (!response.ok) throw new Error(`Gateway returned ${response.status}`);
      const data = (await response.json()) as unknown;
      return Array.isArray(data) ? (data as PluginRecord[]) : [];
    },
    staleTime: 30_000,
  });
}

export function usePluginSettings(pluginId: string | null) {
  return useQuery({
    queryKey: pluginId ? pluginSettingsKey(pluginId) : ["plugin-settings", null],
    enabled: Boolean(pluginId),
    queryFn: async ({ signal }): Promise<PluginSettingsValues> => {
      const response = await fetch(restUrl(`/plugins/${encodeURIComponent(pluginId!)}/settings`), { signal });
      if (!response.ok) throw new Error(`Gateway returned ${response.status}`);
      const data = (await response.json()) as unknown;
      return data && typeof data === "object" && !Array.isArray(data) ? (data as PluginSettingsValues) : {};
    },
  });
}

export function useTogglePlugin() {
  const client = useQueryClient();
  return useMutation({
    mutationFn: async ({ id, enable }: { id: string; enable: boolean }) => {
      const action = enable ? "enable" : "disable";
      const response = await fetch(restUrl(`/plugins/${encodeURIComponent(id)}/${action}`), {
        method: "POST",
      });
      if (!response.ok) {
        throw new Error(
          await readErrorMessage(
            response,
            "Decaid blocked this change. Manage plugins in the Decaid launcher instead.",
            `Could not ${action} plugin (${response.status}).`,
          ),
        );
      }
    },
    onSettled: (_data, _error, { id }) => {
      void client.invalidateQueries({ queryKey: pluginsKey });
      void client.invalidateQueries({ queryKey: pluginSettingsKey(id) });
      void client.invalidateQueries({ queryKey: ["bag-lookup-status"] });
    },
  });
}

export function useSavePluginSettings() {
  const client = useQueryClient();
  return useMutation({
    mutationFn: async ({ id, patch }: { id: string; patch: PluginSettingsValues }): Promise<PluginSettingsValues> => {
      const response = await fetch(restUrl(`/plugins/${encodeURIComponent(id)}/settings`), {
        method: "POST",
        headers: { "Content-Type": "application/json" },
        body: JSON.stringify(patch),
      });
      if (!response.ok) {
        throw new Error(
          await readErrorMessage(
            response,
            "Decaid blocked saving plugin settings. Edit them in the Decaid launcher instead.",
            `Could not save plugin settings (${response.status}).`,
          ),
        );
      }
      const data = (await response.json()) as unknown;
      return data && typeof data === "object" && !Array.isArray(data) ? (data as PluginSettingsValues) : {};
    },
    onSuccess: (updated, { id }) => {
      client.setQueryData(pluginSettingsKey(id), updated);
      void client.invalidateQueries({ queryKey: pluginsKey });
      void client.invalidateQueries({ queryKey: ["bag-lookup-status"] });
    },
  });
}

export function useCheckPluginUpdates() {
  const client = useQueryClient();
  return useMutation({
    mutationFn: async (): Promise<PluginUpdateResult[] | null> => {
      const response = await fetch(restUrl("/plugins/update"), {
        method: "POST",
        redirect: "error",
        headers: { Accept: "application/json" },
      });
      if (response.status === 401 || response.status === 403) {
        throw new Error("Decaid blocked this check. Use Plugins → Check for updates in the Decaid launcher.");
      }
      if (!response.ok) {
        throw new Error("Could not check for plugin updates. Try again from the Decaid launcher.");
      }
      if (!response.headers.get("content-type")?.includes("application/json")) {
        throw new Error("Decaid did not return an update status. Check from the Decaid launcher.");
      }
      const body = (await response.json()) as { results?: PluginUpdateResult[] };
      return Array.isArray(body.results) ? body.results : null;
    },
    onSuccess: () => {
      void client.invalidateQueries({ queryKey: pluginsKey });
      void client.invalidateQueries({ queryKey: ["bag-lookup-status"] });
    },
  });
}
