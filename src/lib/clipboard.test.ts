import assert from "node:assert/strict";
import test from "node:test";
import { formatBacklinkRowsForCopy } from "./clipboard";

const SAMPLE = [
  {
    publishDate: "2026-12-06",
    projectName: "Zelmu",
    types: [{ name: "Profile" }, { name: "Web 2.0" }],
    backlinkTypeName: "Profile",
    targetUrl: "https://zelmu.com/",
    publishedUrl: "https://example.org/u/zelmu",
    backlinkDomain: "example.org",
    employeeDisplayName: "Abhik",
    httpStatus: 200,
    qaStatus: "verified",
  },
  {
    publishDate: "2026-12-05",
    projectName: "Alpha\nCorp",
    backlinkTypeName: "Article",
    targetUrl: "https://alpha.test/blog",
    publishedUrl: "https://site.test/post\t1",
    backlinkDomain: "site.test",
    employeeDisplayName: "Sam",
    httpStatus: null,
    qaStatus: "pending",
  },
];

test("formatBacklinkRowsForCopy formats single row without header by default", () => {
  const out = formatBacklinkRowsForCopy([SAMPLE[0]]);
  const lines = out.split("\n");
  assert.equal(lines.length, 1);
  assert.equal(
    lines[0],
    "2026-12-06\tZelmu\tProfile, Web 2.0\thttps://zelmu.com/\thttps://example.org/u/zelmu\texample.org\t200\tverified"
  );
});

test("formatBacklinkRowsForCopy formats multiple rows with header, employee column, and sanitized whitespace", () => {
  const out = formatBacklinkRowsForCopy(SAMPLE, { includeEmployee: true });
  const lines = out.split("\n");
  assert.equal(lines.length, 3);
  assert.equal(
    lines[0],
    "Publish Date\tProject\tEmployee\tType\tTarget URL\tPublished URL\tDomain\tHTTP Status\tQA Status"
  );
  assert.ok(lines[2].includes("Alpha Corp\tSam\tArticle"));
  assert.ok(lines[2].includes("https://site.test/post 1"));
});
