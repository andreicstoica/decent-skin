import type { ComponentMeta } from "./meta";

export const profileSparkMeta = {
  component: "ProfileSpark",
  whenNotToUse: [
    {
      when: "Plotting live pulls or saved shot telemetry with measured traces",
      why: "ProfileSpark only plots planned step targets on a fixed 0–12 scale.",
      instead: "<ShotChart>",
    },
  ],
  aliases: ["ProfileGraph", "sparkline", "profile preview"],
  example: "<ProfileSpark steps={record.profile.steps ?? []} />",
} satisfies ComponentMeta;
