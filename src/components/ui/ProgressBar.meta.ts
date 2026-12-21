import type { ComponentMeta } from "./meta";

export const progressBarMeta = {
  component: "ProgressBar",
  whenNotToUse: [
    {
      when: "Adjusting a setting by dragging or scrubbing",
      why: "ProgressBar is read-only; interactive ranges belong on NumberSlider.",
      instead: "<NumberSlider>",
    },
    {
      when: "Indeterminate in-flight loading without a known fraction",
      why: "A filled bar implies measurable completion.",
      instead: ".status-shimmer inside the triggering button",
    },
  ],
  aliases: ["meter", "goal bar", "level bar"],
  replaces: ["progress"],
  example: '<ProgressBar label="Shots since clean" value="18 / 50" fraction={18 / 50} />',
} satisfies ComponentMeta;
