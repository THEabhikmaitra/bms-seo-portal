import assert from "node:assert/strict";
import test from "node:test";
import { normalizeProjectGroup, parseProjectTags } from "./project-tags";

test("normalizeProjectGroup trims, collapses whitespace, and treats empty as null", () => {
  assert.equal(normalizeProjectGroup("  US   SaaS "), "US SaaS");
  assert.equal(normalizeProjectGroup("   "), null);
  assert.equal(normalizeProjectGroup(null), null);
});

test("parseProjectTags splits comma strings/arrays, strips hashes, and dedupes case-insensitively", () => {
  assert.deepEqual(
    parseProjectTags("#local, Priority, #LOCAL ,  b2b |"),
    ["local", "Priority", "b2b"]
  );
  assert.deepEqual(
    parseProjectTags(["  SaaS  ", "saas", "Q4"]),
    ["SaaS", "Q4"]
  );
});
