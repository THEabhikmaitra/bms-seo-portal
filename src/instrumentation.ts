export async function register() {
  if (process.env.NEXT_RUNTIME === "nodejs") {
    const [{ ensureHttpWorkerStarted }, { ensureOutreachWorkerStarted }] = await Promise.all([
      import("@/lib/http-checker"),
      import("@/lib/outreach-worker"),
    ]);
    ensureHttpWorkerStarted();
    ensureOutreachWorkerStarted();
  }
}
