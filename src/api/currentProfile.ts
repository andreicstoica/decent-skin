import { profileIdentity } from "../components/shotGraph";
import type { ProfileRecord } from "./useProfiles";
import type { Workflow } from "./useWorkflow";

/** New hosts supply execution identity; older hosts retain content/title fallback. */
export function isCurrentProfile(record: ProfileRecord, workflow?: Workflow | null) {
  if (workflow?.profileHash) return record.id === workflow.profileHash;
  const current = profileIdentity(workflow?.profile);
  const candidate = profileIdentity(record.profile);
  return current && candidate ? current === candidate : !!workflow?.profile?.title && record.profile.title === workflow.profile.title;
}
