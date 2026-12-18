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
