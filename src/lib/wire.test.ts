import assert from "node:assert/strict";
import test from "node:test";
import {
  decodeAgentTelemetrySbe,
  decodeBacklinkGridSbe,
  decodeMsgpack,
  decodeRankingColumnar,
  decodeTelemetryProtobuf,
  encodeAgentTelemetrySbe,
  encodeBacklinkGridSbe,
  encodeMsgpack,
  encodeRankingColumnar,
  encodeTelemetryProtobuf,
  resolveWireFormat,
} from "./wire";

test("MessagePack round-trips complex nested records compactly", () => {
  const sample = { rows: [{ id: 10, url: "https://example.com/a", ok: true }], page: 1 };
  const packed = encodeMsgpack(sample);
  assert.ok(packed.byteLength < Buffer.byteLength(JSON.stringify(sample)));
  assert.deepEqual(decodeMsgpack(packed), sample);
});

test("SBE encodes and decodes backlink grid batches and fixed 24-byte telemetry", () => {
  const grid = [
    {
      id: 42,
      projectId: 3,
      employeeId: 7,
      publishDate: "2026-12-09",
      httpStatus: 200,
      qaStatus: "verified",
      isVisibleInReport: true,
      linkFound: true,
      isNoindex: false,
      isRobotsBlocked: false,
      publishedUrl: "https://blog.example.com/seo-post",
      backlinkDomain: "blog.example.com",
      anchorText: "SEO workflow",
    },
  ];
  const sbeGrid = encodeBacklinkGridSbe(grid, 250);
  const decodedGrid = decodeBacklinkGridSbe(sbeGrid);
  assert.equal(decodedGrid.totalCount, 250);
  assert.deepEqual(decodedGrid.rows, grid);

  const telemetry = [
    {
      id: 99,
      httpStatus: 200,
      qaStatus: "verified",
      linkRel: "dofollow",
      domain: "example.com",
      checkedAtMs: 1796750000123,
    },
  ];
  const sbeTel = encodeAgentTelemetrySbe(telemetry);
  assert.equal(sbeTel.byteLength, 12 + 24);
  const decodedTel = decodeAgentTelemetrySbe(sbeTel);
  assert.equal(decodedTel[0].id, 99);
  assert.equal(decodedTel[0].httpStatus, 200);
  assert.equal(decodedTel[0].qaStatus, "verified");
  assert.equal(decodedTel[0].linkRel, "dofollow");
});

test("Protobuf wire codec round-trips telemetry events across varints and strings", () => {
  const events = [
    {
      id: 12345,
      httpStatus: 301,
      qaStatus: "canonical_mismatch",
      domain: "news.example.org",
      checkedAtMs: 1796750001234,
    },
  ];
  const pb = encodeTelemetryProtobuf(events);
  assert.deepEqual(decodeTelemetryProtobuf(pb), events);
});

test("Columnar BMSCOL1 encodes ranking vectors cleanly", () => {
  const rows = [
    { userId: 1, displayName: "Abhik", actualCount: 24, targetCount: 30, verifiedCount: 22 },
    { userId: 2, displayName: "Priya", actualCount: 18, targetCount: 20, verifiedCount: 18 },
  ];
  const bin = encodeRankingColumnar(rows);
  assert.deepEqual(decodeRankingColumnar(bin), rows);
});

test("resolveWireFormat defaults strictly to json unless explicitly requested", () => {
  assert.equal(resolveWireFormat(new Request("http://localhost/api/backlinks")), "json");
  assert.equal(
    resolveWireFormat(new Request("http://localhost/api/backlinks?format=msgpack")),
    "msgpack"
  );
  assert.equal(
    resolveWireFormat(
      new Request("http://localhost/api/backlinks", {
        headers: { accept: "application/x-bms-sbe" },
      })
    ),
    "sbe"
  );
  assert.equal(
    resolveWireFormat(new Request("http://localhost/api/modules/agent?stream=1")),
    "ndjson"
  );
});
