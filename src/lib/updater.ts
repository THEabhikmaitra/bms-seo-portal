import fs from "node:fs";
import path from "node:path";
import { execFile, spawn } from "node:child_process";
import { promisify } from "node:util";
import { asc, desc } from "drizzle-orm";
import { db, pool } from "@/db";
import { bootstrapDatabaseSchema } from "@/db/bootstrap";
import {
  backlinkLinkTypes,
  backlinkTypes,
  backlinks,
  domainBacklinkTypes,
  domainMetadata,
  projectAssignments,
  projects,
  systemSettings,
  targetLinks,
  targets,
  users,
} from "@/db/schema";
import { ensureSeeded, resetSeededCache } from "@/db/seed";
import { getTodayDateString } from "./dates";

const execFileAsync = promisify(execFile);

const REPO_OWNER = "THEabhikmaitra";
const REPO_NAME = "bms-seo-portal";
const GITHUB_LATEST_RELEASE_URL = `https://api.github.com/repos/${REPO_OWNER}/${REPO_NAME}/releases/latest`;
const GITHUB_MAIN_COMMIT_URL = `https://api.github.com/repos/${REPO_OWNER}/${REPO_NAME}/commits/main`;

export type UpdatePhase =
  | "idle"
  | "running"
  | "ready_to_restart"
  | "completed"
  | "failed";

export interface UpdateJobState {
  phase: UpdatePhase;
  percent: number;
  stepLabel: string;
  logs: string[];
  backupFile: string | null;
  startedAt: string | null;
  finishedAt: string | null;
  error: string | null;
  requiresRestart: boolean;
}

export interface RemoteUpdateInfo {
  currentVersion: string;
  latestVersion: string | null;
  latestTag: string | null;
  releaseUrl: string | null;
  releaseNotes: string | null;
  remoteCommitSha: string | null;
  localCommitSha: string | null;
  updateAvailable: boolean;
  offlineMode: boolean;
  hasGit: boolean;
  checkedAt: string;
}

const globalUpdater = globalThis as unknown as {
  bmsUpdateJob?: UpdateJobState;
  bmsMaintenanceMessage?: string | null;
  bmsRemoteCheckCache?: { fetchedAt: number; info: RemoteUpdateInfo };
};

function defaultJobState(): UpdateJobState {
  return {
    phase: "idle",
    percent: 0,
    stepLabel: "Ready",
    logs: [],
    backupFile: null,
    startedAt: null,
    finishedAt: null,
    error: null,
    requiresRestart: false,
  };
}

export function getUpdateJobState(): UpdateJobState {
  if (!globalUpdater.bmsUpdateJob) {
    globalUpdater.bmsUpdateJob = defaultJobState();
  }
  return globalUpdater.bmsUpdateJob;
}

export function getMaintenanceMessage(): string | null {
  return globalUpdater.bmsMaintenanceMessage ?? null;
}

export function setMaintenanceMessage(msg: string | null): string | null {
  const cleaned = msg?.trim() ? msg.trim().slice(0, 200) : null;
  globalUpdater.bmsMaintenanceMessage = cleaned;
  return cleaned;
}

export function parseSemverTuple(raw: string): [number, number, number] {
  const cleaned = raw.trim().replace(/^v/i, "").split("-")[0];
  const parts = cleaned.split(".").map((n) => Number.parseInt(n, 10));
  return [
    Number.isFinite(parts[0]) ? parts[0] : 0,
    Number.isFinite(parts[1]) ? parts[1] : 0,
    Number.isFinite(parts[2]) ? parts[2] : 0,
  ];
}

export function compareSemver(a: string, b: string): -1 | 0 | 1 {
  const ta = parseSemverTuple(a);
  const tb = parseSemverTuple(b);
  for (let i = 0; i < 3; i++) {
    if (ta[i] < tb[i]) return -1;
    if (ta[i] > tb[i]) return 1;
  }
  return 0;
}

export function readCurrentPackageVersion(rootDir = process.cwd()): string {
  try {
    const pkg = JSON.parse(
      fs.readFileSync(path.join(rootDir, "package.json"), "utf8")
    ) as { version?: string };
    return pkg.version || "1.0.0";
  } catch {
    return "1.0.0";
  }
}

async function getLocalGitHead(rootDir: string): Promise<string | null> {
  if (!fs.existsSync(path.join(rootDir, ".git"))) return null;
  try {
    const { stdout } = await execFileAsync("git", ["rev-parse", "--short", "HEAD"], {
      cwd: rootDir,
      timeout: 5000,
    });
    return stdout.trim() || null;
  } catch {
    return null;
  }
}

export async function checkRemoteUpdate(
  forceRefresh = false
): Promise<RemoteUpdateInfo> {
  const rootDir = process.cwd();
  const now = Date.now();
  const cached = globalUpdater.bmsRemoteCheckCache;
  if (!forceRefresh && cached && now - cached.fetchedAt < 10 * 60_000) {
    return cached.info;
  }

  const currentVersion = readCurrentPackageVersion(rootDir);
  const localCommitSha = await getLocalGitHead(rootDir);
  const hasGit = Boolean(localCommitSha);
  const offlineMode = process.env.HTTP_WORKER_ENABLED === "false";

  const info: RemoteUpdateInfo = {
    currentVersion,
    latestVersion: null,
    latestTag: null,
    releaseUrl: `https://github.com/${REPO_OWNER}/${REPO_NAME}/releases`,
    releaseNotes: null,
    remoteCommitSha: null,
    localCommitSha,
    updateAvailable: false,
    offlineMode,
    hasGit,
    checkedAt: new Date().toISOString(),
  };

  if (offlineMode) {
    globalUpdater.bmsRemoteCheckCache = { fetchedAt: now, info };
    return info;
  }

  try {
    const controller = new AbortController();
    const timer = setTimeout(() => controller.abort(), 5000);
    const [relRes, commitRes] = await Promise.allSettled([
      fetch(GITHUB_LATEST_RELEASE_URL, {
        headers: {
          Accept: "application/vnd.github+json",
          "User-Agent": "BMS-SEO-Portal-Updater/1.0",
        },
        signal: controller.signal,
      }),
      fetch(GITHUB_MAIN_COMMIT_URL, {
        headers: {
          Accept: "application/vnd.github+json",
          "User-Agent": "BMS-SEO-Portal-Updater/1.0",
        },
        signal: controller.signal,
      }),
    ]);
    clearTimeout(timer);

    if (relRes.status === "fulfilled" && relRes.value.ok) {
      const rel = (await relRes.value.json()) as {
        tag_name?: string;
        html_url?: string;
        body?: string;
      };
      if (rel.tag_name) {
        info.latestTag = rel.tag_name;
        info.latestVersion = rel.tag_name.replace(/^v/i, "");
        if (rel.html_url) info.releaseUrl = rel.html_url;
        if (rel.body) info.releaseNotes = rel.body.slice(0, 1000);
      }
    }

    if (commitRes.status === "fulfilled" && commitRes.value.ok) {
      const commit = (await commitRes.value.json()) as { sha?: string };
      if (commit.sha) {
        info.remoteCommitSha = commit.sha.slice(0, 7);
      }
    }

    const newerVersion = Boolean(
      info.latestVersion && compareSemver(currentVersion, info.latestVersion) < 0
    );
    const newerCommit = Boolean(
      info.remoteCommitSha &&
        info.localCommitSha &&
        info.remoteCommitSha !== info.localCommitSha
    );
    info.updateAvailable = newerVersion || newerCommit;
  } catch {
    // Offline or network unreachable — preserve graceful check result
  }

  globalUpdater.bmsRemoteCheckCache = { fetchedAt: now, info };
  return info;
}

async function createPreUpdateSafetyBackup(
  rootDir: string,
  exportedBy: string
): Promise<string> {
  const backupsDir = path.join(rootDir, "backups");
  fs.mkdirSync(backupsDir, { recursive: true });
  const stamp = new Date().toISOString().replace(/[:.]/g, "-");
  const jsonFile = path.join(backupsDir, `pre-update-${stamp}.json`);

  const [
    settingsRows,
    userRows,
    projectRows,
    targetLinkRows,
    backlinkTypeRows,
    domainRows,
    domainTypeRows,
    assignmentRows,
    targetRows,
    backlinkRows,
    backlinkTypeMapRows,
  ] = await Promise.all([
    db
      .select({
        setupCompleted: systemSettings.setupCompleted,
        transportMode: systemSettings.transportMode,
        publicOrigin: systemSettings.publicOrigin,
        twoFactorPolicy: systemSettings.twoFactorPolicy,
        defaultTwoFactorMethod: systemSettings.defaultTwoFactorMethod,
        updatedAt: systemSettings.updatedAt,
      })
      .from(systemSettings),
    db
      .select({
        id: users.id,
        username: users.username,
        displayName: users.displayName,
        email: users.email,
        role: users.role,
        isPrimaryAdmin: users.isPrimaryAdmin,
        isActive: users.isActive,
        groupId: users.groupId,
        createdAt: users.createdAt,
      })
      .from(users)
      .orderBy(asc(users.id)),
    db.select().from(projects).orderBy(asc(projects.id)),
    db.select().from(targetLinks).orderBy(asc(targetLinks.id)),
    db.select().from(backlinkTypes).orderBy(asc(backlinkTypes.id)),
    db.select().from(domainMetadata).orderBy(asc(domainMetadata.domain)),
    db.select().from(domainBacklinkTypes),
    db.select().from(projectAssignments).orderBy(asc(projectAssignments.id)),
    db.select().from(targets).orderBy(asc(targets.id)),
    db.select().from(backlinks).orderBy(desc(backlinks.publishDate), desc(backlinks.id)),
    db.select().from(backlinkLinkTypes),
  ]);

  fs.writeFileSync(
    jsonFile,
    JSON.stringify(
      {
        schemaVersion: 1,
        exportedAt: new Date().toISOString(),
        exportedBy,
        reason: "pre-update-auto-backup",
        data: {
          settings: settingsRows[0] ?? null,
          users: userRows,
          projects: projectRows,
          targetLinks: targetLinkRows,
          backlinkTypes: backlinkTypeRows,
          domainMetadata: domainRows,
          domainBacklinkTypes: domainTypeRows,
          projectAssignments: assignmentRows,
          targets: targetRows,
          backlinks: backlinkRows,
          backlinkLinkTypes: backlinkTypeMapRows,
        },
      },
      null,
      2
    ),
    "utf8"
  );

  // Best-effort pg_dump alongside JSON snapshot if available in PATH
  if (process.env.DATABASE_URL) {
    try {
      const dumpFile = path.join(backupsDir, `pre-update-${getTodayDateString()}-${Date.now()}.dump`);
      await execFileAsync(
        "pg_dump",
        [`--dbname=${process.env.DATABASE_URL}`, "-F", "c", "-f", dumpFile],
        { cwd: rootDir, timeout: 60_000 }
      );
    } catch {
      // JSON backup already persisted cleanly
    }
  }

  return path.relative(rootDir, jsonFile);
}

function appendLog(job: UpdateJobState, percent: number, stepLabel: string, line?: string) {
  job.percent = percent;
  job.stepLabel = stepLabel;
  if (line) {
    job.logs.push(`[${percent}%] ${line}`);
  }
}

export function startOneClickUpdate(adminUsername: string): UpdateJobState {
  const job = getUpdateJobState();
  if (job.phase === "running") {
    return job;
  }

  const rootDir = process.cwd();
  job.phase = "running";
  job.percent = 5;
  job.stepLabel = "Initializing zero-data-loss update...";
  job.logs = [`[5%] Update triggered by @${adminUsername}`];
  job.backupFile = null;
  job.startedAt = new Date().toISOString();
  job.finishedAt = null;
  job.error = null;
  job.requiresRestart = false;

  void (async () => {
    try {
      // 1. Pre-update auto backup (15%)
      appendLog(job, 15, "Creating automatic database backup...", "Backing up PostgreSQL data before touching code...");
      const backupRel = await createPreUpdateSafetyBackup(rootDir, adminUsername);
      job.backupFile = backupRel;
      appendLog(job, 25, "Database safety backup saved", `Backup saved: ${backupRel}`);

      // 2. Git fetch & pull preserving .env + DB (45%)
      if (!fs.existsSync(path.join(rootDir, ".git"))) {
        throw new Error(
          "Git repository (.git) not found in install folder. Extract the new GitHub Release ZIP manually without overwriting .env or backups/."
        );
      }

      appendLog(job, 35, "Fetching latest code from GitHub...", "Checking origin/main updates...");
      await execFileAsync("git", ["fetch", "origin", "main"], {
        cwd: rootDir,
        timeout: 60_000,
      });

      appendLog(job, 48, "Pulling latest updates (preserving .env & DB)...", "Applying fast-forward pull...");
      const pullRes = await execFileAsync("git", ["pull", "--ff-only", "origin", "main"], {
        cwd: rootDir,
        timeout: 60_000,
      });
      appendLog(job, 55, "Source updated cleanly", pullRes.stdout.trim().split("\n").pop() || "Code up to date");

      // 3. Install dependencies including devDependencies (needed for tsc/tsx/tailwind/next build)
      appendLog(job, 62, "Installing dependencies...", "Running npm install (--include=dev)...");
      const devInstallEnv: NodeJS.ProcessEnv = {
        ...process.env,
        NODE_ENV: "development",
      };
      if (process.platform === "win32") {
        await execFileAsync(
          "cmd.exe",
          ["/d", "/c", "npm.cmd", "install", "--include=dev", "--no-audit", "--no-fund"],
          {
            cwd: rootDir,
            timeout: 180_000,
            env: devInstallEnv,
          }
        );
      } else {
        await execFileAsync("npm", ["install", "--include=dev", "--no-audit", "--no-fund"], {
          cwd: rootDir,
          timeout: 180_000,
          env: devInstallEnv,
        });
      }
      appendLog(job, 72, "Dependencies verified", "npm packages ready");

      // 4. Schema sync + unit tests (82%)
      appendLog(job, 76, "Syncing PostgreSQL schema (non-destructive)...", "Applying idempotent schema upgrades...");
      await bootstrapDatabaseSchema(pool);
      resetSeededCache();
      await ensureSeeded();

      appendLog(job, 80, "Running verification tests...", "Running unit tests...");
      const tsxBin = path.join(rootDir, "node_modules", "tsx", "dist", "cli.mjs");
      const testFiles = fs
        .readdirSync(path.join(rootDir, "src", "lib"))
        .filter((f) => f.endsWith(".test.ts"))
        .map((f) => path.join("src", "lib", f));
      await execFileAsync(process.execPath, [tsxBin, "--test", ...testFiles], {
        cwd: rootDir,
        timeout: 90_000,
        env: devInstallEnv,
      });
      appendLog(job, 85, "All unit tests passed", `Verified ${testFiles.length} test suites cleanly`);

      // 5. Stage build into .next-staging without locking running server (95%)
      appendLog(job, 90, "Building staged production bundle...", "Compiling Next.js into .next-staging (portal stays online)...");
      fs.rmSync(path.join(rootDir, ".next-staging"), { recursive: true, force: true });
      const tsconfigPath = path.join(rootDir, "tsconfig.json");
      const originalTsconfig = fs.existsSync(tsconfigPath)
        ? fs.readFileSync(tsconfigPath, "utf8")
        : null;
      const nextBin = path.join(rootDir, "node_modules", "next", "dist", "bin", "next");
      try {
        await execFileAsync(process.execPath, [nextBin, "build"], {
          cwd: rootDir,
          timeout: 300_000,
          env: {
            ...process.env,
            NODE_ENV: "production",
            NEXT_DIST_DIR: ".next-staging",
          },
        });
      } finally {
        if (originalTsconfig !== null) {
          fs.writeFileSync(tsconfigPath, originalTsconfig, "utf8");
        }
      }

      globalUpdater.bmsRemoteCheckCache = undefined;
      job.phase = "ready_to_restart";
      job.percent = 100;
      job.stepLabel = "Update built cleanly (100%) — Restart or Refresh required to activate";
      job.requiresRestart = true;
      job.finishedAt = new Date().toISOString();
      job.logs.push("[100%] Staged bundle ready! Zero data lost. Click Restart Server now.");
    } catch (err) {
      job.phase = "failed";
      job.finishedAt = new Date().toISOString();
      job.error = err instanceof Error ? err.message : "Update failed unexpectedly";
      job.logs.push(`[ERROR] ${job.error}`);
    }
  })();

  return job;
}

export function triggerServerRestartAndSwap(): void {
  const rootDir = process.cwd();
  const helperPath = path.join(rootDir, "scripts", "swap-restart.mjs");
  const child = spawn(process.execPath, [helperPath, String(process.pid), rootDir], {
    cwd: rootDir,
    detached: true,
    stdio: "ignore",
  });
  child.unref();
}
