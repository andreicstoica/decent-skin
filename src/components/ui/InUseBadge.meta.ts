import type { ComponentMeta } from "./meta";

export const inUseBadgeMeta = {
  component: "InUseBadge",
  whenNotToUse: [
    {
      when: "Showing an applied favorite profile or steam/water/flush preset",
      why: "Applied favorites and presets are buttons and use the cobalt fill instead.",
      instead: ".fav--on or .preset--on",
    },
    {
      when: "Showing a Bluetooth device's connection state",
      why: "Device rows already display connection status inline.",
      instead: "Connection status label in DeviceSettings",
    },
    {
      when: "Showing a static flag (pinned, frozen, preferred, enabled schedule)",
      why: "Flags are not loaded machine state and should not wear a pill.",
      instead: ".marked accent text",
    },
  ],
  aliases: ["active badge", "loaded badge"],
  example: "<InUseBadge />",
} satisfies ComponentMeta;
