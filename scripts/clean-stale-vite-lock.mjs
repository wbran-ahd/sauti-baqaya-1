#!/usr/bin/env node
/**
 * Vite 8.4+ writes node_modules/.vite/lock/<hash>.json before starting a dev
 * server and refuses to start if another lock for this project is live. A
 * server killed without SIGTERM (Playwright's webServer teardown, an IDE stop
 * button, a killed CI step) leaves the file behind, and a zombie PID still
 * answers kill(pid, 0) — so the next `npm run dev` dies with vite:command-lock.
 *
 * Runs as `predev`: drop locks whose owner is gone (dead, zombie, or a
 * recycled PID), keep locks of a genuinely running server so Vite can report
 * the real conflict.
 */
import { readdirSync, readFileSync, rmSync } from "node:fs";
import { join } from "node:path";

const LOCK_DIR = join(process.cwd(), "node_modules/.vite/lock");

const isRunning = (pid, expectedStartTime) => {
  try {
    process.kill(pid, 0);
  } catch {
    return false;
  }
  try {
    // /proc/<pid>/stat: field 3 is the state, field 22 the start time in clock
    // ticks. Linux only; without it trust the kernel liveness check.
    const stat = readFileSync(`/proc/${pid}/stat`, "utf8");
    const fields = stat.slice(stat.lastIndexOf(")") + 2).split(" ");
    const state = fields[0];
    const startTime = fields[19];
    if (state === "Z") return false;
    return expectedStartTime ? startTime === expectedStartTime : true;
  } catch {
    return true;
  }
};

let entries;
try {
  entries = readdirSync(LOCK_DIR).filter((name) => name.endsWith(".json"));
} catch {
  process.exit(0);
}

const removed = [];
for (const name of entries) {
  const file = join(LOCK_DIR, name);
  let lock;
  try {
    lock = JSON.parse(readFileSync(file, "utf8"));
  } catch {
    rmSync(file, { force: true });
    removed.push(`${name} (unreadable)`);
    continue;
  }
  const startTime = String(lock.startTime ?? "").split(":").at(-1);
  if (isRunning(lock.pid, startTime)) continue;
  rmSync(file, { force: true });
  removed.push(`${name} (pid ${lock.pid})`);
}

if (removed.length > 0) {
  console.log(`[vite-lock] removed stale lock: ${removed.join(", ")}`);
}
