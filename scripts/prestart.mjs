// SPDX-License-Identifier: MIT
// Ensures any completed .next-staging build is promoted cleanly before Next.js starts.
import fs from "node:fs";
import path from "node:path";

const rootDir = process.cwd();
const nextDir = path.join(rootDir, ".next");
const stagingDir = path.join(rootDir, ".next-staging");
const prevDir = path.join(rootDir, ".next-prev");

const stagingComplete =
  fs.existsSync(path.join(stagingDir, "BUILD_ID")) &&
  fs.existsSync(path.join(stagingDir, "routes-manifest.json"));

if (stagingComplete) {
  try {
    if (fs.existsSync(prevDir)) {
      fs.rmSync(prevDir, { recursive: true, force: true });
    }
    if (fs.existsSync(nextDir)) {
      fs.renameSync(nextDir, prevDir);
    }
    fs.renameSync(stagingDir, nextDir);
    console.log("[prestart] Promoted .next-staging -> .next");
  } catch (err) {
    console.warn("[prestart] Staging rename skipped:", err instanceof Error ? err.message : err);
  }
}

if (fs.existsSync(prevDir) && fs.existsSync(nextDir)) {
  try {
    fs.rmSync(prevDir, { recursive: true, force: true });
  } catch {
    // Non-fatal cleanup
  }
}
