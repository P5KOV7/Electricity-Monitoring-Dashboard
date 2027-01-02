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
for (const rule of [
  ".stats-grid{grid-template-columns:repeat(2,minmax(0,1fr))}",
  ".history-table tbody td:nth-child(7){font-weight:750}",
  "header>div:first-child{flex:1 1 100%}"
]) assert.equal(css.split(rule).length - 1, 1, `Repeated CSS rule remains: ${rule}`);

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
assert.ok(js.includes("function isValidISODate("), "Shared ISO date validator is missing");
assert.ok((js.match(/isValidISODate\(/g) || []).length >= 5, "Date validation is not consistently reused");
const dateValidatorSource = js.match(/function isValidISODate\(value\)\{[\s\S]*?\n\}/)?.[0];
assert.ok(dateValidatorSource, "Shared ISO date validator cannot be extracted");
const dateValidator = (new Function(dateValidatorSource + "; return isValidISODate;"))();
assert.equal(dateValidator("2028-02-29"), true, "Valid leap date must pass");
assert.equal(dateValidator("2027-02-29"), false, "Invalid leap date must fail");
assert.equal(dateValidator("2027-13-01"), false, "Invalid month must fail");
assert.equal(dateValidator("2027-04-31"), false, "Invalid day must fail");
assert.equal(dateValidator("2027-04-30x"), false, "Malformed date must fail");
assert.ok(js.includes("function loadSheetJS()") && js.includes("await loadSheetJS()"), "SheetJS must load on demand");
assert.ok(!html.includes("xlsx.full.min.js"), "SheetJS must not load during initial HTML parsing");
assert.ok(html.includes("loadSheetJS") === false, "Excel loader must remain in the application module");
for (const table of ["electricity_readings", "electricity_tariffs"]) {
  assert.ok(schema.includes(`public.${table}`), `Baseline schema is missing ${table}`);
}
assert.ok(schema.includes("enable row level security"), "Baseline schema must enable RLS");
assert.ok(schema.includes("supabase_realtime"), "Baseline schema must configure Realtime");
assert.ok(schema.includes("raise exception 'Required publication supabase_realtime does not exist'"), "Missing Realtime publication must fail explicitly");
assert.ok(schema.includes("t1 < 'Infinity'::numeric") && schema.includes("t2 < 'Infinity'::numeric"), "Reading values must reject infinity and NaN");
assert.ok(schema.includes("t1_price < 'Infinity'::numeric") && schema.includes("t2_price < 'Infinity'::numeric"), "Tariffs must reject infinity and NaN");
assert.ok(schema.includes("id between 202800 and 210012"), "Reading IDs must be limited to 2027–2100");
assert.ok(!schema.split("create table public.electricity_tariffs")[0].includes("updated_at"), "Readings table must not contain unused updated_at");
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
