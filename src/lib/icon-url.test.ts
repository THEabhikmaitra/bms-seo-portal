import test from "node:test";
import assert from "node:assert/strict";
import { toDomainIconSrc, toProjectIconSrc } from "./icon-url";

test("toProjectIconSrc replaces large data URIs with cacheable /api/icon URLs and preserves remote URLs", () => {
  assert.equal(toProjectIconSrc(1, null), null);
  const ts = "2026-12-05T10:00:00Z";
  assert.equal(
    toProjectIconSrc(7, "data:image/png;base64,iVBORw0KGgo=", ts),
    `/api/icon?type=project&id=7&v=${Date.parse(ts)}`
  );
  assert.equal(
    toProjectIconSrc(7, "https://zelmu.com/favicon.png"),
    "https://zelmu.com/favicon.png"
  );
});

test("toDomainIconSrc encodes domain safely for cached binary icon retrieval", () => {
  assert.equal(toDomainIconSrc("medium.com", undefined), null);
  assert.equal(
    toDomainIconSrc("blog.example.com", "data:image/x-icon;base64,AAABAA=="),
    "/api/icon?type=domain&domain=blog.example.com"
  );
});
