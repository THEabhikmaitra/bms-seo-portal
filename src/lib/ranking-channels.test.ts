import assert from "node:assert/strict";
import test from "node:test";
import {
  compareRankAgainstNext,
  computeChannelRollups,
  computeNextRankTransition,
  escapeCsvCell,
  isValidChannelEngine,
  isValidCheckDate,
  normalizeRankingChannels,
  sortCheckDatesDesc,
} from "./ranking-channels";

test("isValidChannelEngine validates engines per channel", () => {
  assert.equal(isValidChannelEngine("map", "apple_maps"), true);
  assert.equal(isValidChannelEngine("seo", "bing"), true);
  assert.equal(isValidChannelEngine("geo", "perplexity"), true);
  assert.equal(isValidChannelEngine("aao", "chatgpt_operator"), true);
  assert.equal(isValidChannelEngine("map", "bing"), false);
});

test("computeChannelRollups aggregates best rank, citations, and drops across 5 channels", () => {
  const rollups = computeChannelRollups([
    { channel: "map", engine: "google_maps", currentPos: 2, previousPos: 5, bestPos: 2, cited: false },
    { channel: "map", engine: "apple_maps", currentPos: 4, previousPos: 2, bestPos: 2, cited: false },
    { channel: "seo", engine: "google", currentPos: 3, previousPos: 3, bestPos: 1, cited: false },
    { channel: "geo", engine: "chatgpt", currentPos: null, previousPos: null, bestPos: null, cited: true },
    { channel: "geo", engine: "perplexity", currentPos: 2, previousPos: null, bestPos: 2, cited: true },
  ]);

  assert.equal(rollups.map.bestPos, 2);
  assert.equal(rollups.map.droppedCount, 1);
  assert.equal(rollups.seo.bestPos, 3);
  assert.equal(rollups.geo.citedCount, 2);
  assert.equal(rollups.geo.bestPos, 2);
  assert.equal(rollups.aao.trackedCount, 0);
});

test("computeNextRankTransition preserves previousPos and updates bestPos", () => {
  const first = computeNextRankTransition(null, { currentPos: 12 });
  assert.deepEqual(first, {
    currentPos: 12,
    previousPos: null,
    bestPos: 12,
    cited: false,
  });

  const improved = computeNextRankTransition(first, { currentPos: 4, cited: true });
  assert.deepEqual(improved, {
    currentPos: 4,
    previousPos: 12,
    bestPos: 4,
    cited: true,
  });
});

test("compareRankAgainstNext compares date rank against next older column", () => {
  assert.deepEqual(compareRankAgainstNext(3, 7), { status: "improved", delta: 4 });
  assert.deepEqual(compareRankAgainstNext(9, 4), { status: "declined", delta: 5 });
  assert.deepEqual(compareRankAgainstNext(5, 5), { status: "same", delta: 0 });
  assert.deepEqual(compareRankAgainstNext(5, null), { status: "na", delta: null });
  assert.deepEqual(compareRankAgainstNext(null, 5), { status: "na", delta: null });
});

test("normalizeRankingChannels, sortCheckDatesDesc, and escapeCsvCell work cleanly", () => {
  assert.deepEqual(normalizeRankingChannels(["geo", "map", "invalid", "map"]), ["map", "geo"]);
  assert.deepEqual(normalizeRankingChannels([]), ["seo"]);
  assert.equal(isValidCheckDate("2026-12-10"), true);
  assert.equal(isValidCheckDate("2026-02-30"), false);
  assert.deepEqual(sortCheckDatesDesc(["2026-12-01", "2026-12-10", "bad", "2026-12-01"]), [
    "2026-12-10",
    "2026-12-01",
  ]);
  assert.equal(escapeCsvCell("=CMD()"), "\"'=CMD()\"");
});
