import assert from "node:assert/strict";
import test from "node:test";
import { mapBackupId, restoreRequestSchema } from "./backup";

test("restoreRequestSchema validates canonical snapshot v1 payload", () => {
  const parsed = restoreRequestSchema.safeParse({
    mode: "merge",
    snapshot: {
      schemaVersion: 1,
      data: {
        users: [
          {
            id: 2,
            username: "alice",
            displayName: "Alice",
            role: "employee",
            isActive: true,
          },
        ],
        backlinkTypes: [{ id: 1, name: "Guest Post", color: "emerald", isActive: true }],
        projects: [{ id: 5, name: "Acme", domain: "acme.com", isActive: true }],
        targetLinks: [
          {
            id: 9,
            projectId: 5,
            url: "https://acme.com/",
            normalizedUrl: "https://acme.com",
            urlHash: "abc123",
            isActive: true,
          },
        ],
        backlinks: [
          {
            id: 42,
            projectId: 5,
            employeeId: 2,
            backlinkTypeId: 1,
            targetLinkId: 9,
            publishedUrl: "https://blog.example.com/post",
            publishedUrlHash: "hash42",
            backlinkDomain: "blog.example.com",
            publishDate: "2026-12-06",
          },
        ],
      },
    },
  });

  assert.equal(parsed.success, true);
  if (parsed.success) {
    assert.equal(parsed.data.mode, "merge");
    assert.equal(parsed.data.snapshot.data.backlinks.length, 1);
  }
});

test("restoreRequestSchema rejects unsupported schemaVersion and invalid publishDate", () => {
  const bad = restoreRequestSchema.safeParse({
    mode: "replace",
    snapshot: {
      schemaVersion: 99,
      data: {
        backlinks: [
          {
            id: 1,
            projectId: 1,
            employeeId: 1,
            backlinkTypeId: 1,
            targetLinkId: 1,
            publishedUrl: "https://example.com",
            publishedUrlHash: "h1",
            backlinkDomain: "example.com",
            publishDate: "bad-date",
          },
        ],
      },
    },
  });

  assert.equal(bad.success, false);
});

test("mapBackupId resolves remapped IDs with fallback support", () => {
  const map = new Map<number, number>([
    [5, 101],
    [9, 202],
  ]);

  assert.equal(mapBackupId(map, 5, 999), 101);
  assert.equal(mapBackupId(map, 777, 999), 999);
  assert.equal(mapBackupId(map, null, undefined), null);
});
