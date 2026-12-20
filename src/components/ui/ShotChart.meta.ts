import type { ComponentMeta } from "./meta";

export const shotChartMeta = {
  component: "ShotChart",
  whenNotToUse: [
    {
      when: "Rendering a compact profile curve preview in a list row or profile modal",
      why: "ShotChart carries live-trace ResizeObserver and legend chrome.",
      instead: "<ProfileSpark> or <ProfileGraph>",
    },
  ],
  aliases: ["telemetry chart", "pull graph"],
  example:
    '<ShotChart trace={trace} profile={graphProfile(shot.workflow?.profile)} label="Shot trace" showLegend />',
} satisfies ComponentMeta;
