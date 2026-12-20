import type { ComponentMeta } from "./meta";

export const numberPadModalMeta = {
  component: "NumberPadModal",
  whenNotToUse: [
    {
      when: "Entering standard Settings form inputs",
      why: "Settings inputs use the native numeric keyboard via .field__in (16px).",
      instead: ".field__in inside .field",
    },
  ],
  aliases: ["keypad", "numeric pad", "numpad"],
  example:
    '<NumberPadModal title="Dose" unit="g" initial={18} min={5} max={30} onApply={apply} onClose={close} />',
} satisfies ComponentMeta;
