// Serves dist/ with the exact header set from firebase.json, so the production
// CSP can be exercised locally (the dev server does not send hosting headers).
import fs from "node:fs";
import http from "node:http";
import path from "node:path";

const port = Number(process.env.PORT || 12001);
const rootDir = path.resolve(import.meta.dirname, "..");
const distDir = path.resolve(rootDir, process.env.DIST_DIR || path.join(rootDir, "dist"));
const config = JSON.parse(
  fs.readFileSync(path.join(rootDir, "firebase.json"), "utf-8")
);

const rules = config.hosting?.headers ?? [];

function matchesSource(source, urlPath) {
  if (source === "/**") return true;
  const extensionGroup = source.match(/@\(([^)]+)\)/);
  if (source.includes("*.@(") && extensionGroup) {
    return extensionGroup[1]
      .split("|")
      .some((extension) => urlPath.endsWith(`.${extension}`));
  }
  const pattern = source
    .replace(/[.+?^${}()|[\]\\]/g, "\\$&")
    .replace(/\*\*/g, ".*")
    .replace(/\*/g, "[^/]*");
  return new RegExp(`^${pattern}$`).test(urlPath);
}

function headersFor(urlPath) {
  const out = {};
  for (const rule of rules) {
    if (!matchesSource(rule.source, urlPath)) continue;
    for (const header of rule.headers ?? []) out[header.key] = header.value;
  }
  return out;
}

const MIME = {
  ".html": "text/html; charset=utf-8",
  ".js": "text/javascript; charset=utf-8",
  ".css": "text/css; charset=utf-8",
  ".json": "application/json; charset=utf-8",
  ".svg": "image/svg+xml",
  ".png": "image/png",
  ".webmanifest": "application/manifest+json",
  ".woff2": "font/woff2",
};

http
  .createServer((req, res) => {
    const urlPath = decodeURIComponent((req.url || "/").split("?")[0]);
    let filePath = path.join(distDir, urlPath);
    if (!filePath.startsWith(distDir)) {
      res.writeHead(403).end("forbidden");
      return;
    }
    if (!fs.existsSync(filePath) || fs.statSync(filePath).isDirectory()) {
      // A missing asset must 404; serving index.html hid broken chunks.
      if (path.extname(urlPath)) {
        res.writeHead(404, { "Content-Type": "text/plain; charset=utf-8" });
        res.end("not found");
        return;
      }
      filePath = path.join(distDir, "index.html");
    }
    const body = fs.readFileSync(filePath);
    res.writeHead(200, {
      "Content-Type": MIME[path.extname(filePath)] || "application/octet-stream",
      ...headersFor(urlPath),
    });
    res.end(body);
  })
  .listen(port, "0.0.0.0", () => {
    console.log(`dist served on http://localhost:${port}/ with hosting headers`);
  });
