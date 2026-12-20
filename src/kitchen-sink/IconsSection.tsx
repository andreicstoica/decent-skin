import {
  CameraIcon,
  ChevronDownIcon,
  ChevronLeftIcon,
  ChevronRightIcon,
  ConnectScaleIcon,
  DotsIcon,
  GhostIcon,
  MoonIcon,
  PhotoLibraryIcon,
  SlidersIcon,
  StarIcon,
} from "../components/ui/icons";

const ICON_ITEMS = [
  { name: "ChevronLeft", node: <ChevronLeftIcon /> },
  { name: "ChevronDown", node: <ChevronDownIcon /> },
  { name: "ChevronRight", node: <ChevronRightIcon /> },
  { name: "Dots", node: <DotsIcon /> },
  { name: "Moon", node: <MoonIcon /> },
  { name: "Sliders", node: <SlidersIcon /> },
  { name: "ConnectScale", node: <ConnectScaleIcon /> },
  { name: "Star", node: <StarIcon /> },
  { name: "Star (filled)", node: <StarIcon filled /> },
  { name: "Ghost", node: <GhostIcon /> },
  { name: "Ghost (filled)", node: <GhostIcon filled /> },
  { name: "Camera", node: <CameraIcon /> },
  { name: "PhotoLibrary", node: <PhotoLibraryIcon /> },
] as const;

export function IconsSection() {
  return (
    <section id="icons" className="ks__sec">
      <div className="ks__sec-head">
        <h2>Icons</h2>
        <span className="ks__meta">20px · 1.75px stroke · src/components/ui/icons.tsx</span>
      </div>

      <div className="ks__icon-strip">
        {ICON_ITEMS.map((item) => (
          <div key={item.name} className="ks__icon-cell">
            {item.node}
            <span className="ks__meta">{item.name}</span>
          </div>
        ))}
      </div>
    </section>
  );
}
