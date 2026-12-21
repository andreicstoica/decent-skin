import {
  IconAdjustmentsHorizontal,
  IconCamera,
  IconChevronDown,
  IconChevronLeft,
  IconChevronRight,
  IconDots,
  IconDevices,
  IconGauge,
  IconTool,
  IconPuzzle,
  IconSettings,
  IconGhost2,
  IconGhost2Filled,
  IconMoon,
  IconPhoto,
  IconScale,
  IconStar,
  IconStarFilled,
} from "@tabler/icons-react";

/** One set, one stroke width. Wrapped here so call sites never import icon libraries directly. */
const base = {
  size: 20,
  stroke: 1.75,
  "aria-hidden": true as const,
};

export const ChevronLeftIcon = () => <IconChevronLeft {...base} />;

export const ChevronDownIcon = () => <IconChevronDown {...base} size={18} />;

export const ChevronRightIcon = () => <IconChevronRight {...base} size={16} />;

export const DotsIcon = () => <IconDots {...base} />;

export const MoonIcon = () => <IconMoon {...base} />;
export const DevicesIcon = () => <IconDevices {...base} />;
export const GaugeIcon = () => <IconGauge {...base} />;
export const MaintenanceIcon = () => <IconTool {...base} />;
export const PluginsIcon = () => <IconPuzzle {...base} />;
export const SettingsIcon = () => <IconSettings {...base} />;

export const SlidersIcon = () => <IconAdjustmentsHorizontal {...base} />;

export const ConnectScaleIcon = () => <IconScale {...base} />;

/** Pinned favorites. Filled when pinned so state reads without color alone. */
export const StarIcon = ({ filled = false }: { filled?: boolean }) =>
  filled ? <IconStarFilled {...base} size={18} /> : <IconStar {...base} size={18} />;

/** Ghost shot overlay toggle. Filled when comparison is active. */
export const GhostIcon = ({ filled = false }: { filled?: boolean }) =>
  filled ? <IconGhost2Filled {...base} size={18} /> : <IconGhost2 {...base} size={18} />;

export const CameraIcon = () => <IconCamera {...base} />;

export const PhotoLibraryIcon = () => <IconPhoto {...base} />;
