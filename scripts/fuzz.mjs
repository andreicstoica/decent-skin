// `npm run fuzz`: Bombadil explores the skin at random against the simulated
// Decaid and DE1, and checks the rules in fuzz/spec.ts. No machine is involved.
import { spawn } from "node:child_process";
import { mkdtempSync } from "node:fs";
import { tmpdir } from "node:os";
import { join } from "node:path";
import { createServer } from "vite";

const args = process.argv.slice(2);
const limit = args.some((arg) => /^--(time-limit|reproduce)/.test(arg)) ? [] : ["--time-limit", "60s"];
const output = process.env.FUZZ_OUTPUT ?? join(mkdtempSync(join(tmpdir(), "cubby-fuzz-")), "trace");

// Hot reload would restart the page under Bombadil when a file is saved.
const server = await createServer({ mode: "mock", logLevel: "error", server: { host: "127.0.0.1", port: 5194, hmr: false } });
await server.listen();
let status = 1;
try {
  status = await new Promise((resolve, reject) => {
    const child = spawn("node_modules/.bin/bombadil", [
      "browser", "test", "--headless", "--width", "1280", "--height", "800",
      "--output-path", output, ...limit, ...args, server.resolvedUrls.local[0], "fuzz/spec.ts",
    ], { stdio: "inherit" });
    child.once("error", reject);
    child.once("exit", (code) => resolve(code ?? 1));
  });
} finally {
  await server.close();
}
process.exit(status);
