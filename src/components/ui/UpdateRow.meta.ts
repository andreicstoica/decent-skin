import type { ComponentMeta } from "./meta";

export const updateRowMeta = {
  component: "UpdateRow",
  whenNotToUse: [
    {
      when: "Building a plain settings row without async actions and live status feedback",
      why: "UpdateRow reserves a full-width role=\"status\" feedback region below its controls.",
      instead: ".field row",
    },
  ],
  aliases: ["action row", "update settings row"],
  example:
    '<UpdateRow title="Skin updates" description="Checks for and installs available skin updates." actions={actions}>{status}</UpdateRow>',
} satisfies ComponentMeta;
