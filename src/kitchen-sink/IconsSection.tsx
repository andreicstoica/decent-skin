import {
  CameraIcon,
  ChevronLeftIcon,
  ConnectScaleIcon,
  MoonIcon,
  PhotoLibraryIcon,
  SlidersIcon,
  StarIcon,
} from "../components/ui/icons";

const ICON_ITEMS = [
  { name: "ChevronLeftIcon", node: <ChevronLeftIcon /> },
  { name: "MoonIcon", node: <MoonIcon /> },
  { name: "SlidersIcon", node: <SlidersIcon /> },
  { name: "ConnectScaleIcon", node: <ConnectScaleIcon /> },
  { name: "StarIcon", node: <StarIcon /> },
  { name: "StarIcon (filled)", node: <StarIcon filled /> },
  { name: "CameraIcon", node: <CameraIcon /> },
  { name: "PhotoLibraryIcon", node: <PhotoLibraryIcon /> },
] as const;

export function IconsSection() {
  return (
    <section id="icons" className="ks__sec">
      <div className="ks__sec-head">
        <h2>5. Icons</h2>
        <p className="ks__sub">All icons from src/components/ui/icons.tsx at product size (1.75px stroke).</p>
      </div>

      <div className="ks__grid ks__grid--icons">
        {ICON_ITEMS.map((item) => (
          <div key={item.name} className="ks__cell ks__icon-cell">
            {item.node}
            <span className="lbl">{item.name}</span>
          </div>
        ))}
      </div>
    </section>
  );
}
