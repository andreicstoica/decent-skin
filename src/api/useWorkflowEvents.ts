import { useRef } from "react";
import { useQueryClient } from "@tanstack/react-query";
import { useJsonChannel } from "./useJsonSocket";
import type { Workflow } from "./useWorkflow";

export const workflowStreamKey = ["workflow-stream"] as const;

/** One subscription in App; every useWorkflow observer shares the same cache. */
export function useWorkflowEvents() {
  const client = useQueryClient();
  const revision = useRef<number | null>(null);
  useJsonChannel<unknown>("/app/events", (frame) => {
    if (!frame || typeof frame !== "object") return;
    const event = frame as { version?: number; event?: string; data?: { revision?: number; workflow?: Workflow } };
    if (event.version !== 1 || !["workflow.snapshot", "workflow.updated"].includes(event.event ?? "")) return;
    const next = event.data?.revision;
    const workflow = event.data?.workflow;
    if (typeof next !== "number" || !Number.isSafeInteger(next) || next < 0 || !workflow || typeof workflow !== "object" || Array.isArray(workflow)) return;
    if (event.event === "workflow.snapshot" && revision.current !== null) return;
    if (event.event === "workflow.updated" && (revision.current === null || next <= revision.current)) return;
    revision.current = next;
    // Cancel a REST read started before this event so it cannot replace newer state.
    void client.cancelQueries({ queryKey: ["workflow"] });
    client.setQueryData(["workflow"], workflow);
    client.setQueryData(workflowStreamKey, true);
  }, (open) => {
    revision.current = null;
    client.setQueryData(workflowStreamKey, false);
    if (!open) void client.invalidateQueries({ queryKey: ["workflow"] });
  });
}
