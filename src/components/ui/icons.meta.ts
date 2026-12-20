import type { ComponentMeta } from "./meta";

export const iconsMeta = {
  component: "icons",
  whenNotToUse: [
    {
      when: "Hand-writing a one-off inline <svg> icon in a view or panel",
      why: "Icons share one 1.75px stroke weight and geometric construction.",
      instead: "Add the glyph to src/components/ui/icons.tsx",
    },
    {
      when: "Importing directly from @tabler/icons-react in a view or feature component",
      why: "Direct imports bypass Cubby's shared size, stroke, and aria-hidden defaults.",
      instead: "Export a wrapper from src/components/ui/icons.tsx",
    },
  ],
  aliases: [
    "icon",
    "glyph",
    "ChevronLeftIcon",
    "ChevronDownIcon",
    "ChevronRightIcon",
    "DotsIcon",
    "GhostIcon",
    "MoonIcon",
    "SlidersIcon",
    "StarIcon",
  ],
  example: "<StarIcon filled={pinned} />",
} satisfies ComponentMeta;
