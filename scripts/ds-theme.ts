import fs from "node:fs";
import path from "node:path";
import { fileURLToPath } from "node:url";
import { generateTokensCss, loadDesignSystem } from "./ds-design.ts";

export const TOKENS_REL_PATH = "src/styles/tokens.css";

export function writeTheme(rootDir: string): string {
  const design = loadDesignSystem(rootDir);
  const css = generateTokensCss(design);
  const outPath = path.join(rootDir, TOKENS_REL_PATH);
  fs.mkdirSync(path.dirname(outPath), { recursive: true });
  fs.writeFileSync(outPath, css, "utf8");
  return outPath;
}

const isMain = process.argv[1] && path.resolve(process.argv[1]) === fileURLToPath(import.meta.url);
if (isMain) {
  const rootDir = path.resolve(path.dirname(fileURLToPath(import.meta.url)), "..");
  const outPath = writeTheme(rootDir);
  console.log(`Generated ${path.relative(rootDir, outPath)} from DESIGN.md`);
}
