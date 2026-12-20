import { useEffect, useLayoutEffect, useState } from "react";
import { BeanTriggerPrototypesSection } from "./BeanTriggerPrototypesSection";
import { ColorSection } from "./ColorSection";
import { ComponentsSection } from "./ComponentsSection";
import { IconsSection } from "./IconsSection";
import "./KitchenSink.css";
import { MotionSection } from "./MotionSection";
import { PresetCardPrototypesSection } from "./PresetCardPrototypesSection";
import { RateShotPrototypesSection } from "./RateShotPrototypesSection";
import { ShapeSection } from "./ShapeSection";
import { TabNavPrototypesSection } from "./TabNavPrototypesSection";
import { TogetherSection } from "./TogetherSection";
import { TypeSection } from "./TypeSection";

type Theme = "light" | "dark";

export function KitchenSinkPage() {
  const [theme, setTheme] = useState<Theme>("light");

  const applyTheme = (next: Theme) => {
    document.documentElement.setAttribute("data-theme", next);
    setTheme(next);
  };

  useLayoutEffect(() => {
    document.documentElement.setAttribute("data-theme", theme);
  }, [theme]);

  useEffect(() => {
    const id = window.location.hash.slice(1);
    if (id) document.getElementById(id)?.scrollIntoView();
    return () => {
      document.documentElement.removeAttribute("data-theme");
    };
  }, []);

  return (
    <div className="ks">
      <header className="ks__bar">
        <div className="ks__brand">
          <h1 className="ks__title">Cubby</h1>
          <span className="ks__tag">System specimen</span>
        </div>
        <nav className="ks__nav" aria-label="Specimen sections">
          <a href="#color">Color</a>
          <a href="#type">Typography</a>
          <a href="#shape">Shape</a>
          <a href="#motion">Motion</a>
          <a href="#icons">Icons</a>
          <a href="#components">Components</a>
          <a href="#bean-trigger-prototypes">Coffee selector</a>
          <a href="#preset-card-prototypes">Preset cards</a>
          <a href="#rate-shot-prototypes">Rate shot</a>
          <a href="#tab-nav-prototypes">Tab nav</a>
          <a href="#together">In Context</a>
        </nav>
        <div className="seg" role="group" aria-label="Theme">
          <button
            type="button"
            className={`seg__b ${theme === "light" ? "seg__b--on" : ""}`}
            aria-pressed={theme === "light"}
            onClick={() => applyTheme("light")}
          >
            Light
          </button>
          <button
            type="button"
            className={`seg__b ${theme === "dark" ? "seg__b--on" : ""}`}
            aria-pressed={theme === "dark"}
            onClick={() => applyTheme("dark")}
          >
            Dark
          </button>
        </div>
      </header>

      <main className="ks__main">
        <ColorSection themeKey={theme} />
        <TypeSection themeKey={theme} />
        <ShapeSection />
        <MotionSection />
        <IconsSection />
        <ComponentsSection />
        <BeanTriggerPrototypesSection />
        <PresetCardPrototypesSection />
        <RateShotPrototypesSection />
        <TabNavPrototypesSection />
        <TogetherSection />
      </main>
    </div>
  );
}
