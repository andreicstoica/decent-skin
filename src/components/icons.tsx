/** One set, one stroke width. Geometric to match the rest of the chrome. */
const base = {
  width: 20,
  height: 20,
  viewBox: "0 0 24 24",
  fill: "none",
  stroke: "currentColor",
  strokeWidth: 1.75,
  strokeLinecap: "round" as const,
  strokeLinejoin: "round" as const,
  "aria-hidden": true,
};

/** Back-link mark. A text angle quote sits above the letters, so this is a stroke. */
export const ChevronLeftIcon = () => (
  <svg {...base} width={10} height={12} viewBox="0 0 10 12" strokeWidth={1.5}>
    <path d="M7.25 1.25 2.5 6l4.75 4.75" />
  </svg>
);

export const MoonIcon = () => (
  <svg {...base}>
    <path d="M20.5 13.2A8.5 8.5 0 1 1 10.8 3.5a6.7 6.7 0 0 0 9.7 9.7z" />
  </svg>
);

export const SlidersIcon = () => (
  <svg {...base}>
    <path d="M4 7h16M4 12h16M4 17h16" />
    <circle cx="9" cy="7" r="2.1" />
    <circle cx="15" cy="12" r="2.1" />
    <circle cx="8" cy="17" r="2.1" />
  </svg>
);

export const ConnectScaleIcon = () => (
  <svg {...base}>
    <rect x="3" y="10" width="18" height="10" rx="2" />
    <path d="M9 14h6M12 2v5M9.5 4.5h5" />
  </svg>
);

/** Pinned favorites. Filled when pinned so state reads without color alone. */
export const StarIcon = ({ filled = false }: { filled?: boolean }) => (
  <svg {...base} width={18} height={18} fill={filled ? "currentColor" : "none"}>
    <path d="M12 3.6l2.6 5.3 5.8.8-4.2 4.1 1 5.8-5.2-2.7-5.2 2.7 1-5.8-4.2-4.1 5.8-.8z" />
  </svg>
);

export const CameraIcon = () => (
  <svg {...base}>
    <path d="M4 8.5A2.5 2.5 0 0 1 6.5 6h1.6l1.3-2h5.2l1.3 2h1.6A2.5 2.5 0 0 1 20 8.5v9a2.5 2.5 0 0 1-2.5 2.5h-11A2.5 2.5 0 0 1 4 17.5z" />
    <circle cx="12" cy="13" r="3.5" />
  </svg>
);

export const PhotoLibraryIcon = () => (
  <svg {...base}>
    <rect x="3.5" y="4.5" width="17" height="15" rx="2.5" />
    <circle cx="9" cy="9.5" r="1.5" />
    <path d="M4.5 17.5 10 12l3.5 3.5 2.5-2.5 3.5 3.5" />
  </svg>
);
