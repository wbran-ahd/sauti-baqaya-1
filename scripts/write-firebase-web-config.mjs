// Writes firebase-applet-config.json from the FIREBASE_WEB_CONFIG secret.
// Accepts raw JSON as well as a JS/TS module wrapper such as
// `const firebaseConfig = { apiKey: "...", ... }; export default firebaseConfig;`
// so the deploy job never bakes placeholder or unparseable config into the bundle.
import fs from 'node:fs';
import vm from 'node:vm';

const OUTPUT = 'firebase-applet-config.json';
const REQUIRED = ['apiKey', 'projectId', 'appId', 'authDomain'];

const raw = process.env.FIREBASE_WEB_CONFIG ?? '';
if (!raw.trim()) {
  console.error('::error::FIREBASE_WEB_CONFIG secret is empty or missing');
  process.exit(1);
}

function parseJson(text) {
  try {
    const value = JSON.parse(text);
    return value && typeof value === 'object' ? value : null;
  } catch {
    return null;
  }
}

function extractObjectLiteral(text) {
  const start = text.indexOf('{');
  const end = text.lastIndexOf('}');
  if (start === -1 || end <= start) return null;
  return text.slice(start, end + 1);
}

function readConfig(text) {
  const direct = parseJson(text.trim());
  if (direct) return { config: direct, format: 'json' };

  const literal = extractObjectLiteral(text);
  if (!literal) return { config: null, format: 'unknown' };

  const asJson = parseJson(literal);
  if (asJson) return { config: asJson, format: 'json-object' };

  try {
    const evaluated = vm.runInNewContext(`(${literal})`, Object.create(null), { timeout: 1000 });
    if (evaluated && typeof evaluated === 'object') return { config: evaluated, format: 'js-object' };
  } catch {
    // fall through to the error below
  }
  return { config: null, format: 'unknown' };
}

const { config, format } = readConfig(raw);
if (!config) {
  console.error('::error::FIREBASE_WEB_CONFIG could not be parsed as JSON or a JS object literal');
  process.exit(1);
}

const invalid = REQUIRED.filter((key) => {
  const value = config[key];
  if (typeof value !== 'string') return true;
  const trimmed = value.trim();
  return !trimmed || /YOUR_/i.test(trimmed);
});
if (invalid.length) {
  console.error(`::error::invalid Firebase web config — missing or placeholder: [${invalid.join(', ')}]`);
  process.exit(1);
}

fs.writeFileSync(OUTPUT, `${JSON.stringify(config, null, 2)}\n`);
console.log(`Firebase web config OK (${format}) for project: ${config.projectId}`);
