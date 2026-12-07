// Builds the Copilot extension for the Chrome Web Store and Edge Add-ons:
//   COPILOT_ORIGINS=https://your-domain.example node copilot-store.mjs
// writes dist/copilot-store/one-platform-copilot-<version>.zip with manifest.json at the root, connecting only on the
// live site (the local preview address and the test pages are removed). Upload it with the material in extension/store/.
import { readFile, readdir, mkdir, writeFile } from "node:fs/promises";
import { relative, join, sep } from "node:path";
import { fileURLToPath } from "node:url";
import { zipSync } from "fflate";

const origins = String(process.env.COPILOT_ORIGINS || "").split(",").map(o => o.trim().replace(/\/+$/, "")).filter(o => /^https:\/\/[^/]+$/.test(o));
if (!origins.length) {
  console.error("Set COPILOT_ORIGINS to the live site, for example: COPILOT_ORIGINS=https://app.example.com node copilot-store.mjs");
  process.exit(1);
}
const dir = fileURLToPath(new URL("extension/", import.meta.url));
const files = {};
for (const entry of await readdir(dir, {recursive: true, withFileTypes: true})) {
  if (!entry.isFile()) continue;
  const name = relative(dir, join(entry.parentPath || entry.path, entry.name)).split(sep).join("/");
  if (!name.startsWith("store/")) files[name] = new Uint8Array(await readFile(join(dir, name)));
}
const manifest = JSON.parse(new TextDecoder().decode(files["manifest.json"]));
const local = pattern => /127\.0\.0\.1|localhost/.test(pattern);
manifest.host_permissions = manifest.host_permissions.filter(p => !local(p));
for (const script of manifest.content_scripts) {
  script.matches = script.js.includes("bridge.js") ? origins.map(o => o + "/*") : script.matches.filter(p => !local(p));
}
manifest.homepage_url = origins[0] + "/auto-apply";
files["manifest.json"] = new TextEncoder().encode(JSON.stringify(manifest, null, 2));
await mkdir(new URL("dist/copilot-store/", import.meta.url), {recursive: true});
const out = new URL(`dist/copilot-store/one-platform-copilot-${manifest.version}.zip`, import.meta.url);
await writeFile(out, zipSync(files, {level: 9}));
console.log("Store package:", fileURLToPath(out));
console.log("Connects on:", origins.join(", "), "| privacy policy:", origins[0] + "/copilot/privacy");
