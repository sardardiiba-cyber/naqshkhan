import fs from "node:fs";
import vm from "node:vm";

const app = fs.readFileSync("app.js", "utf8");
const html = fs.readFileSync("index.html", "utf8");
const sw = fs.readFileSync("sw.js", "utf8");
const manifest = JSON.parse(fs.readFileSync("manifest.webmanifest", "utf8"));

new vm.Script(app, { filename: "app.js" });

const ids = [...html.matchAll(/\bid=["']([^"']+)["']/g)].map((m) => m[1]);
const duplicateIds = [...new Set(ids.filter((id, i) => ids.indexOf(id) !== i))];
if (duplicateIds.length) throw new Error("Duplicate HTML IDs: " + duplicateIds.join(", "));

const idSet = new Set(ids);
const references = [...app.matchAll(/\$\(["']([^"']+)["']\)/g)].map((m) => m[1]);
const missingIds = [...new Set(references.filter((id) => !idSet.has(id)))];
if (missingIds.length) throw new Error("Missing HTML IDs: " + missingIds.join(", "));

if (!manifest.name || !manifest.start_url || !Array.isArray(manifest.icons) || !manifest.icons.length) {
  throw new Error("Web app manifest is incomplete.");
}

const assetMatch = sw.match(/const ASSETS=\[([^\]]*)\]/);
if (!assetMatch) throw new Error("Service worker asset list was not found.");
const assets = [...assetMatch[1].matchAll(/["']([^"']+)["']/g)].map((m) => m[1]);
for (const asset of assets) {
  const localPath = asset === "./" ? "." : asset.startsWith("./") ? asset.slice(2) : asset;
  if (!fs.existsSync(localPath)) throw new Error("Missing offline asset: " + asset);
}

console.log("Smoke checks passed: JavaScript syntax, HTML IDs, manifest, and offline assets.");

if (!app.includes("commandEpoch!==voiceCommandEpoch")) throw new Error("Queued voice commands are not invalidated after a command starts.");
if (!app.includes("voiceCommandEpoch++")) throw new Error("Voice command epoch is not advanced to invalidate stale commands.");

if (!html.includes('id="accessGate"') || !html.includes('id="licenseKey"')) throw new Error("License gate UI is missing.");
if (!app.includes("ACCESS_TRIAL_MS=72*60*60*1000")) throw new Error("72-hour trial is not configured.");
if (!app.includes("crypto.subtle.verify")) throw new Error("Signed license verification is missing.");
if (!app.includes("backupBeforeLock")) throw new Error("Backup access after trial expiry is missing.");
if (!sw.includes("naqshkhan-v86.001")) throw new Error("Service worker cache version is not 86.001.");

if (!app.includes('main.inert=false;$("export").click();main.inert=accessLocked')) throw new Error("Backup export must remain available after trial expiry.");
if (!sw.includes("naqshkhan-v86.002")) throw new Error("Service worker cache version is not 86.002.");
