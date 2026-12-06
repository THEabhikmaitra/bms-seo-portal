// SPDX-License-Identifier: MIT
// Ensures any completed .next-staging build is promoted cleanly before Next.js starts.
import fs from "node:fs";
import path from "node:path";

const rootDir = process.cwd();
const nextDir = path.join(rootDir, ".next");
const stagingDir = path.join(rootDir, ".next-staging");
const prevDir = path.join(rootDir, ".next-prev");

if (!fs.existsSync(nextDir) && fs.existsSync(stagingDir)) {
  fs.renameSync(stagingDir, nextDir);
  console.log("[prestart] Promoted .next-staging -> .next");
}

if (fs.existsSync(prevDir) && fs.existsSync(nextDir)) {
  try {
    fs.rmSync(prevDir, { recursive: true, force: true });
  } catch {
    // Non-fatal cleanup
  }
}
