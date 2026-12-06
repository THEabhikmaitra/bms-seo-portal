import assert from "node:assert/strict";
import test from "node:test";
import { compareSemver, parseSemverTuple } from "./updater";

test("parseSemverTuple handles leading v and prerelease suffixes", () => {
  assert.deepEqual(parseSemverTuple("v1.2.3"), [1, 2, 3]);
  assert.deepEqual(parseSemverTuple("2.10.4-beta.1"), [2, 10, 4]);
});

test("compareSemver detects newer, equal, and older versions", () => {
  assert.equal(compareSemver("1.0.0", "1.0.1"), -1);
  assert.equal(compareSemver("1.0.0", "v1.1.0"), -1);
  assert.equal(compareSemver("1.2.0", "1.2.0"), 0);
  assert.equal(compareSemver("2.0.0", "1.9.9"), 1);
});
