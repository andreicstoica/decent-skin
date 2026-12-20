import {
  IconAdjustmentsHorizontal,
  IconCamera,
  IconChevronLeft,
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

export const ChevronLeftIcon = () => <IconChevronLeft {...base} size={16} stroke={1.75} />;

export const MoonIcon = () => <IconMoon {...base} />;

export const SlidersIcon = () => <IconAdjustmentsHorizontal {...base} />;

export const ConnectScaleIcon = () => <IconScale {...base} />;

/** Pinned favorites. Filled when pinned so state reads without color alone. */
export const StarIcon = ({ filled = false }: { filled?: boolean }) =>
  filled ? <IconStarFilled {...base} size={18} /> : <IconStar {...base} size={18} />;

export const CameraIcon = () => <IconCamera {...base} />;

export const PhotoLibraryIcon = () => <IconPhoto {...base} />;
