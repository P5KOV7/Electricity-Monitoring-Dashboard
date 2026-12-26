import fs from "node:fs";
import assert from "node:assert/strict";

const html = fs.readFileSync("index.html", "utf8");
const js = fs.readFileSync("app.js", "utf8");
const css = fs.readFileSync("app.css", "utf8");
const sw = fs.readFileSync("sw.js", "utf8");
const manifest = JSON.parse(fs.readFileSync("manifest.json", "utf8"));
const schema = fs.readFileSync("supabase/schema.sql", "utf8");

const ids = [...html.matchAll(/id="([^"]+)"/g)].map((m) => m[1]);
assert.equal(new Set(ids).size, ids.length, "HTML contains duplicate IDs");
const idSet = new Set(ids);
const jsIds = [...js.matchAll(/\$\(["']([^"']+)["']\)/g)].map((m) => m[1]);
const missing = [...new Set(jsIds)].filter((id) => !idSet.has(id));
assert.deepEqual(missing, [], "JavaScript references missing HTML IDs");

let depth = 0;
for (const ch of css) {
  if (ch === "{") depth++;
  if (ch === "}") depth--;
  assert.ok(depth >= 0, "CSS has an unexpected closing brace");
}
assert.equal(depth, 0, "CSS braces are unbalanced");

const cssVersion = html.match(/app\.css\?v=(\d+)/)?.[1];
const jsVersion = html.match(/app\.js\?v=(\d+)/)?.[1];
const cacheVersion = sw.match(/electricity-monitoring-v(\d+)/)?.[1];
assert.ok(cssVersion && jsVersion && cacheVersion, "Asset/cache version is missing");
assert.equal(cssVersion, jsVersion, "CSS and JS versions differ");
assert.equal(cssVersion, cacheVersion, "Service Worker cache version differs");
assert.ok(sw.includes(`app.css?v=${cssVersion}`) && sw.includes(`app.js?v=${jsVersion}`),
  "Service Worker asset URLs do not match HTML versions");

assert.equal(manifest.name, "ЕлектроПанел", "Unexpected PWA name");
assert.ok(manifest.icons?.some((icon) => icon.src === "./icon.png"), "PWA icon is missing");
for (const table of ["electricity_readings", "electricity_tariffs"]) {
  assert.ok(schema.includes(`public.${table}`), `Baseline schema is missing ${table}`);
}
assert.ok(schema.includes("enable row level security"), "Baseline schema must enable RLS");
assert.ok(schema.includes("supabase_realtime"), "Baseline schema must configure Realtime");
assert.ok(!schema.includes("electricity_reading_changes"), "Legacy history table must not be in the clean baseline");

const retired = [
  "controlPanel", "correctionPanel", "correctionHistory", "enableNotifications",
  "notificationStatus", "reminderStatus", "usageAlerts", "electricity_reading_changes",
  "checkReadingReminder", "loadCorrectionHistory", "renderUsageAlerts",
  "enableReadingNotifications", "userStorageKey", "usageNote"
];
for (const token of retired) {
  assert.ok(!html.includes(token) && !js.includes(token) && !css.includes(token),
    `Retired feature reference remains: ${token}`);
}

console.log(`Static validation passed: ${ids.length} unique HTML IDs, ${new Set(jsIds).size} JS DOM targets, CSS balance, PWA manifest, aligned v${cssVersion} assets, and no retired feature references.`);
