import type { ComponentMeta } from "./meta";

export const stepperMeta = {
  component: "Stepper",
  whenNotToUse: [
    {
      when: "Adjusting wide-range utility settings (steam time, hot water volume, flush flow)",
      why: "Wide ranges take too many taps on a stepper.",
      instead: "<NumberSlider>",
    },
    {
      when: "Typing arbitrary form numbers (bag weight, roaster notes)",
      why: "Steppers are for bounded nudges with repeat-on-hold.",
      instead: ".field__in inside .field",
    },
  ],
  aliases: ["NumberStepper", "nudge", "dial stepper"],
  example:
    '<Stepper label="Dose" value={doseLabel} less="Lower dose" more="Raise dose" onLess={dec} onMore={inc} onTapValue={openPad} />',
} satisfies ComponentMeta;
