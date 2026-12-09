// SPDX-License-Identifier: MIT
// Ensures any completed .next-staging build is promoted cleanly before Next.js starts.
import fs from "node:fs";
import path from "node:path";
import { spawnSync } from "node:child_process";

const rootDir = process.cwd();
const nextDir = path.join(rootDir, ".next");
const stagingDir = path.join(rootDir, ".next-staging");
const prevDir = path.join(rootDir, ".next-prev");

const stagingComplete =
  fs.existsSync(path.join(stagingDir, "BUILD_ID")) &&
  fs.existsSync(path.join(stagingDir, "routes-manifest.json"));

if (stagingComplete) {
  let promoted = false;
  try {
    if (fs.existsSync(prevDir)) {
      fs.rmSync(prevDir, { recursive: true, force: true });
    }
    if (fs.existsSync(nextDir)) {
      fs.renameSync(nextDir, prevDir);
    }
    fs.renameSync(stagingDir, nextDir);
    promoted = true;
  } catch {
    if (process.platform === "win32") {
      const res = spawnSync(
        "robocopy.exe",
        [stagingDir, nextDir, "/MIR", "/NFL", "/NDL", "/NJH", "/NJS"],
        { windowsHide: true }
      );
      if (res.status !== null && res.status <= 7) {
        promoted = true;
        try {
          fs.rmSync(stagingDir, { recursive: true, force: true });
        } catch {}
      }
    }
  }
  if (promoted) {
    console.log("[prestart] Promoted .next-staging -> .next");
  }
}

if (fs.existsSync(prevDir) && fs.existsSync(nextDir)) {
  try {
    fs.rmSync(prevDir, { recursive: true, force: true });
  } catch {
    // Non-fatal cleanup
  }
}
