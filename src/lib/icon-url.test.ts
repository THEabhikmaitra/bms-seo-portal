import test from "node:test";
import assert from "node:assert/strict";
import { toDomainIconSrc, toProjectIconSrc } from "./icon-url";

test("toProjectIconSrc routes data URIs and remote HTTP(S) URLs through cacheable /api/icon proxy", () => {
  assert.equal(toProjectIconSrc(1, null), null);
  const ts = "2026-12-05T10:00:00Z";
  assert.equal(
    toProjectIconSrc(7, "data:image/png;base64,iVBORw0KGgo=", ts),
    `/api/icon?type=project&id=7&v=${Date.parse(ts)}`
  );
  assert.equal(
    toProjectIconSrc(7, "https://zelmu.com/favicon.png", ts),
    `/api/icon?type=project&id=7&v=${Date.parse(ts)}`
  );
});

test("toDomainIconSrc encodes domain safely for cached binary icon retrieval", () => {
  assert.equal(toDomainIconSrc("medium.com", undefined), null);
  assert.equal(
    toDomainIconSrc("blog.example.com", "data:image/x-icon;base64,AAABAA=="),
    "/api/icon?type=domain&domain=blog.example.com"
  );
  assert.equal(
    toDomainIconSrc("zelmu.com", "https://zelmu.com/favicon.png"),
    "/api/icon?type=domain&domain=zelmu.com"
  );
});
