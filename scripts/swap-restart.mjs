// SPDX-License-Identifier: MIT
// Detached helper executed after HTTP response flushes: stops old server PID, swaps .next-staging -> .next safely, starts fresh Next.js server.
import fs from "node:fs";
import path from "node:path";
import { spawn } from "node:child_process";

const [, , rawPid, rootDirArg] = process.argv;
const oldPid = Number(rawPid);
const rootDir = rootDirArg || process.cwd();

function sleep(ms) {
  return new Promise((resolve) => setTimeout(resolve, ms));
}

function isPidAlive(pid) {
  if (!Number.isInteger(pid) || pid <= 0) return false;
  try {
    process.kill(pid, 0);
    return true;
  } catch {
    return false;
  }
}

async function renameWithRetry(src, dest, maxAttempts = 15) {
  for (let i = 0; i < maxAttempts; i++) {
    try {
      fs.renameSync(src, dest);
      return;
    } catch (err) {
      if (i === maxAttempts - 1) throw err;
      await sleep(350);
    }
  }
}

const nextDir = path.join(rootDir, ".next");
const stagingDir = path.join(rootDir, ".next-staging");
const prevDir = path.join(rootDir, ".next-prev");
const updatingSentinel = path.join(rootDir, ".bms-updating");

async function main() {
  fs.writeFileSync(updatingSentinel, new Date().toISOString(), "utf8");
  try {
    // Give HTTP response time to flush to browser
    await sleep(700);

  if (Number.isInteger(oldPid) && oldPid > 0 && isPidAlive(oldPid)) {
    try {
      process.kill(oldPid, "SIGTERM");
    } catch {
      // Ignore if already exiting
    }
    const deadline = Date.now() + 7000;
    while (Date.now() < deadline && isPidAlive(oldPid)) {
      await sleep(250);
    }
    if (isPidAlive(oldPid)) {
      try {
        process.kill(oldPid, "SIGKILL");
      } catch {
        // Best-effort force kill
      }
      await sleep(500);
    }
  }

    if (fs.existsSync(stagingDir)) {
      if (fs.existsSync(prevDir)) {
        fs.rmSync(prevDir, { recursive: true, force: true });
      }
      if (fs.existsSync(nextDir)) {
        await renameWithRetry(nextDir, prevDir);
      }
      await renameWithRetry(stagingDir, nextDir);
    }

    const nextBin = path.join(rootDir, "node_modules", "next", "dist", "bin", "next");
    fs.mkdirSync(path.join(rootDir, "backups"), { recursive: true });
    const logFd = fs.openSync(path.join(rootDir, "backups", "server-restart.log"), "a");

    const child = spawn(process.execPath, [nextBin, "start"], {
      cwd: rootDir,
      detached: true,
      stdio: ["ignore", logFd, logFd],
      env: {
        ...process.env,
        NEXT_DIST_DIR: "",
      },
    });
    child.unref();
  } finally {
    fs.rmSync(updatingSentinel, { force: true });
  }
}

main().catch((err) => {
  try {
    fs.mkdirSync(path.join(rootDir, "backups"), { recursive: true });
    fs.appendFileSync(
      path.join(rootDir, "backups", "server-restart.log"),
      `[${new Date().toISOString()}] Swap/restart error: ${err?.stack || err}\n`
    );
  } catch {
    // ignore
  }
  process.exit(1);
});
