import type { ComponentMeta } from "./meta";

export const numberSliderMeta = {
  component: "NumberSlider",
  whenNotToUse: [
    {
      when: "High-frequency shot-to-shot nudges (dose, grind, yield, brew temp)",
      why: "Exact increments with wet hands are faster and less error-prone on a stepper.",
      instead: "<Stepper> or <NumberStepper>",
    },
    {
      when: "Unbounded or arbitrary numbers in a form",
      why: "Sliders require fixed min/max limits.",
      instead: ".field__in inside .field",
    },
  ],
  aliases: ["slider", "range"],
  replaces: ['input[type="range"]'],
  example:
    '<NumberSlider label="Temperature" unit="°C" variant="field" value={temp} range={TEMP_RANGE} onCommit={commit} />',
} satisfies ComponentMeta;
