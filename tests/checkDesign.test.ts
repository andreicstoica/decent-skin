import path from "node:path";
import { describe, expect, test } from "vitest";
import { checkCssSource, checkDesignRepo, checkTsSource } from "../scripts/check-design.mjs";

describe("check-design", () => {
  test("passes on the repository src tree", () => {
    const rootDir = path.resolve(import.meta.dirname, "..");
    expect(checkDesignRepo(rootDir)).toEqual([]);
  });

  test("rejects banned Chrome 90/Safari 14 CSS features and raw colors", () => {
    const issues = checkCssSource(
      `
      /* color-mix() in comment is ignored */
      .card {
        color: color-mix(in srgb, red 50%, blue);
        background: #ff0000;
        &:hover { opacity: 0.9; }
      }
      `,
      "src/components/Sample.css",
    );
    expect(issues.some((msg) => msg.includes("color-mix()"))).toBe(true);
    expect(issues.some((msg) => msg.includes("raw color"))).toBe(true);
    expect(issues.some((msg) => msg.includes("nesting"))).toBe(true);
  });

  test("rejects raw colors and dead btn--stop class in TSX", () => {
    const issues = checkTsSource(
      `
      export function Bad() {
        return <button className="btn btn--stop" style={{ color: "#123456" }}>Stop</button>;
      }
      `,
      "src/components/Bad.tsx",
    );
    expect(issues.some((msg) => msg.includes("btn--stop"))).toBe(true);
    expect(issues.some((msg) => msg.includes("raw color"))).toBe(true);
  });
});

describe("tablet design rules", () => {
  const css = (source: string) => checkCssSource(source, "src/views/Test.css");

  test("reserves Allo for names and headings and keeps digits tabular", () => {
    expect(css(".num { font-family: var(--font-title); }")).not.toEqual([]);
    expect(css(".lbl { font: 500 14px Allo; }")).not.toEqual([]);
    expect(css(".value { font-variant-numeric: proportional-nums; }")).not.toEqual([]);
    expect(css(".btn { font-family: var(--font-mono); }")).not.toEqual([]);
    expect(css(".dial { font: 500 18px var(--font-sans); }")).toEqual([]);
    expect(checkTsSource('const style = { fontFamily: "Allo" };', "src/views/Test.tsx")).not.toEqual([]);
  });

  test("rejects local palette overrides and raw HSL even without a trailing semicolon", () => {
    expect(css(".panel { --control: 0 0% 10% }")).not.toEqual([]);
    expect(css(".panel { background: hsl(225 8% 14%) }")).not.toEqual([]);
    expect(css(".panel { background: hsl(var(--control, var(--surface))) }")).toEqual([]);
    expect(css('@media (prefers-color-scheme: dark) { .card { color: hsl(var(--fg)) } }')).not.toEqual([]);
  });

  test("puts on-accent text only on the solid danger fill", () => {
    expect(css(".x { background: hsl(var(--danger)); color: hsl(var(--accent-fg)); }")).not.toEqual([]);
    expect(css(".x { background: hsl(var(--status-danger)); color: hsl(var(--content-on-accent)); }")).not.toEqual([]);
    expect(css(".x { background: hsl(var(--status-danger-fill)); color: hsl(var(--content-on-accent)); }")).toEqual([]);
    expect(css(".dot { background: hsl(var(--danger)); }")).toEqual([]);
  });
});
