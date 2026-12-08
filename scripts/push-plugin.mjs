import { readFileSync } from "node:fs";
import { resolve } from "node:path";

const pluginDir = resolve(process.cwd(), "plugins/bag-lookup.reaplugin");
const manifest = JSON.parse(readFileSync(resolve(pluginDir, "manifest.json"), "utf8"));
const plugin = readFileSync(resolve(pluginDir, "plugin.js"), "utf8");
const baseUrl = (process.env.DECAID_URL || "http://localhost:8080").replace(/\/+$/, "");
const token = process.env.DECAID_EXTENSIONS_TOKEN;

const headers = { "Content-Type": "application/json" };
if (token) headers.Authorization = `Bearer ${token}`;

const res = await fetch(`${baseUrl}/api/v1/plugins/${encodeURIComponent(manifest.id)}/source`, {
  method: "PUT",
  headers,
  body: JSON.stringify({ manifest, plugin }),
});

const text = await res.text();
if (!res.ok) {
  console.error(`Failed (${res.status}): ${text}`);
  process.exit(1);
}
console.log(`Updated ${manifest.id} v${manifest.version} on ${baseUrl}`);
