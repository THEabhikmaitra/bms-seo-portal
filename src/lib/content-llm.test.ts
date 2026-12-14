import test from "node:test";
import assert from "node:assert/strict";
import {
  AsyncConcurrencySemaphore,
  FREE_PROVIDER_CATALOG,
  runFullFreeContentPipeline,
} from "./content-llm";
import { DEFAULT_CONTENT_REQUIREMENTS } from "./content-engine";

test("AsyncConcurrencySemaphore handles 50 concurrent callers within strict cap", async () => {
  const sem = new AsyncConcurrencySemaphore(6);
  let activeNow = 0;
  let maxObserved = 0;

  const jobs = Array.from({ length: 50 }, (_, idx) =>
    sem.run(async () => {
      activeNow += 1;
      if (activeNow > maxObserved) maxObserved = activeNow;
      await new Promise((r) => setTimeout(r, 8));
      activeNow -= 1;
      return idx * 2;
    })
  );

  const results = await Promise.all(jobs);
  assert.equal(results.length, 50);
  assert.equal(results[49], 98);
  assert.ok(maxObserved <= 6, `maxObserved=${maxObserved} exceeded semaphore cap 6`);
  assert.equal(sem.inFlight, 0);
  assert.equal(sem.waiting, 0);
});

test("AsyncConcurrencySemaphore rejects cleanly when queue overflows or wait expires", async () => {
  const sem = new AsyncConcurrencySemaphore(1, 2, 40);
  const releaseLock: { fn?: () => void } = {};
  const blocker = sem.run(
    () =>
      new Promise<void>((res) => {
        releaseLock.fn = res;
      })
  );

  try {
    const q1 = sem.run(async () => "ok1").catch((e) => e.message);
    const q2 = sem.run(async () => "ok2").catch((e) => e.message);
    const overflow = sem.run(async () => "overflow").catch((e) => e.message);

    assert.equal(await overflow, "Queue full under high concurrency");
    const [r1, r2] = await Promise.all([q1, q2]);
    assert.equal(r1, "Queue wait timeout");
    assert.equal(r2, "Queue wait timeout");
  } finally {
    releaseLock.fn?.();
    await blocker;
  }

  assert.equal(sem.inFlight, 0);
  assert.equal(sem.waiting, 0);
});

test("FREE_PROVIDER_CATALOG excludes paid OpenAI/Anthropic and exposes free OpenRouter suffixes", () => {
  const ids = FREE_PROVIDER_CATALOG.map((p) => p.id);
  assert.ok(!ids.includes("openai" as never));
  assert.ok(!ids.includes("anthropic" as never));
  const openrouter = FREE_PROVIDER_CATALOG.find((p) => p.id === "openrouter");
  assert.ok(openrouter);
  for (const m of openrouter.models) {
    assert.ok(m === "openrouter/free" || m.endsWith(":free"), `OpenRouter model ${m} must be free`);
  }
});

test("runFullFreeContentPipeline supports 50 concurrent deterministic runs cleanly with zero prefab leakage", async () => {
  const runs = await Promise.all(
    Array.from({ length: 50 }, (_, idx) =>
      runFullFreeContentPipeline({
        projectName: `Client-${idx}`,
        projectDomain: `client${idx}.example.com`,
        projectNiche: "B2B Logistics SaaS",
        title: `Fleet Tracking Guide #${idx}`,
        targetKeyword: "fleet tracking software",
        requirements: {
          ...DEFAULT_CONTENT_REQUIREMENTS,
          wordFloor: 400,
        },
        internalLinks: [{ url: `https://client${idx}.example.com/demo`, label: "Demo" }],
        authorName: `Writer-${idx}`,
        aiConfig: { provider: "deterministic" },
      })
    )
  );

  assert.equal(runs.length, 50);
  for (const res of runs) {
    assert.equal(res.engineUsed, "bms-blueprint-v1");
    assert.ok(res.wordCount >= 250);
    assert.ok(res.seoBundle.auditReport);
    assert.ok(!/portadesign|prefabroom|portacabin|lakh|inr/i.test(res.bodyText));
  }
});
