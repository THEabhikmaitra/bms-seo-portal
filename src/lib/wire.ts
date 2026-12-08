import { Packr, Unpackr } from "msgpackr";

export type WireFormat =
  | "json"
  | "msgpack"
  | "sbe"
  | "protobuf"
  | "columnar"
  | "ndjson";

export const WIRE_MIME: Record<WireFormat, string> = {
  json: "application/json; charset=utf-8",
  msgpack: "application/x-msgpack",
  sbe: "application/x-bms-sbe",
  protobuf: "application/x-protobuf",
  columnar: "application/vnd.apache.arrow.stream",
  ndjson: "application/x-ndjson; charset=utf-8",
};

const packr = new Packr({ useRecords: true });
const unpackr = new Unpackr({ useRecords: true });
const textEncoder = new TextEncoder();
const textDecoder = new TextDecoder();

export function encodeMsgpack(value: unknown): Uint8Array {
  return new Uint8Array(packr.pack(value));
}

export function decodeMsgpack<T = unknown>(bytes: Uint8Array): T {
  return unpackr.unpack(bytes) as T;
}

export function resolveWireFormat(request: Request): WireFormat {
  const { searchParams } = new URL(request.url);
  const qp = (searchParams.get("format") || "").trim().toLowerCase();
  if (qp === "msgpack") return "msgpack";
  if (qp === "sbe") return "sbe";
  if (qp === "protobuf" || qp === "proto") return "protobuf";
  if (qp === "columnar" || qp === "arrow") return "columnar";
  if (qp === "ndjson" || qp === "stream" || searchParams.get("stream") === "1") {
    return "ndjson";
  }

  const accept = (request.headers.get("accept") || "").toLowerCase();
  if (accept.includes("application/x-bms-sbe")) return "sbe";
  if (accept.includes("application/x-msgpack")) return "msgpack";
  if (accept.includes("application/x-protobuf")) return "protobuf";
  if (
    accept.includes("application/vnd.apache.arrow.stream") ||
    accept.includes("application/x-bms-columnar")
  ) {
    return "columnar";
  }
  if (accept.includes("application/x-ndjson")) return "ndjson";

  return "json";
}

// ---------------------------------------------------------------------------
// 1. SBE (Simple Binary Encoding — Fixed Header + Aligned Root + VarData)
// ---------------------------------------------------------------------------

const QA_STATUS_LIST = [
  "pending",
  "verified",
  "link_missing",
  "noindex",
  "robots_blocked",
  "canonical_mismatch",
  "broken",
  "lost",
] as const;

const LINK_REL_LIST = ["unknown", "dofollow", "nofollow", "sponsored", "ugc"] as const;

function qaToCode(qa: string | null | undefined): number {
  const idx = QA_STATUS_LIST.indexOf((qa || "pending") as (typeof QA_STATUS_LIST)[number]);
  return idx >= 0 ? idx : 0;
}

function codeToQa(code: number): string {
  return QA_STATUS_LIST[code] ?? "pending";
}

function relToCode(rel: string | null | undefined): number {
  const idx = LINK_REL_LIST.indexOf((rel || "unknown") as (typeof LINK_REL_LIST)[number]);
  return idx >= 0 ? idx : 0;
}

function codeToRel(code: number): string {
  return LINK_REL_LIST[code] ?? "unknown";
}

function dateStrToEpochDays(dateStr: string): number {
  const ms = Date.parse(`${dateStr}T00:00:00Z`);
  if (!Number.isFinite(ms)) return 0;
  return Math.max(0, Math.min(65535, Math.floor(ms / 86_400_000)));
}

function epochDaysToDateStr(days: number): string {
  return new Date(days * 86_400_000).toISOString().slice(0, 10);
}

export interface SbeGridRow {
  id: number;
  projectId: number;
  employeeId: number;
  publishDate: string;
  httpStatus: number | null;
  qaStatus: string;
  isVisibleInReport: boolean;
  linkFound: boolean | null;
  isNoindex: boolean;
  isRobotsBlocked: boolean;
  publishedUrl: string;
  backlinkDomain: string;
  anchorText: string | null;
}

const GRID_BLOCK_LEN = 18;
const SBE_SCHEMA_ID = 1;
const SBE_VERSION = 1;

export function encodeBacklinkGridSbe(
  rows: SbeGridRow[],
  totalCount = rows.length
): Uint8Array {
  const encodedStrings = rows.map((r) => ({
    url: textEncoder.encode(r.publishedUrl || ""),
    dom: textEncoder.encode(r.backlinkDomain || ""),
    anc: textEncoder.encode(r.anchorText || ""),
  }));

  let totalBytes = 16; // 8-byte SBE header + 8-byte counts header
  for (let i = 0; i < rows.length; i++) {
    const s = encodedStrings[i];
    totalBytes += GRID_BLOCK_LEN + 6 + s.url.length + s.dom.length + s.anc.length;
  }

  const out = new Uint8Array(totalBytes);
  const view = new DataView(out.buffer, out.byteOffset, out.byteLength);

  // SBE 8-byte message header
  view.setUint16(0, GRID_BLOCK_LEN, true);
  view.setUint16(2, 1, true); // templateId = 1
  view.setUint16(4, SBE_SCHEMA_ID, true);
  view.setUint16(6, SBE_VERSION, true);

  // Counts
  view.setUint32(8, rows.length, true);
  view.setUint32(12, totalCount, true);

  let off = 16;
  for (let i = 0; i < rows.length; i++) {
    const r = rows[i];
    const s = encodedStrings[i];
    const flags =
      (r.isVisibleInReport ? 1 : 0) |
      (r.linkFound ? 2 : 0) |
      (r.isNoindex ? 4 : 0) |
      (r.isRobotsBlocked ? 8 : 0);

    view.setUint32(off, r.id >>> 0, true);
    view.setUint32(off + 4, r.projectId >>> 0, true);
    view.setUint32(off + 8, r.employeeId >>> 0, true);
    view.setUint16(off + 12, dateStrToEpochDays(r.publishDate), true);
    view.setUint16(off + 14, r.httpStatus ?? 0, true);
    view.setUint8(off + 16, qaToCode(r.qaStatus));
    view.setUint8(off + 17, flags);
    off += GRID_BLOCK_LEN;

    for (const seg of [s.url, s.dom, s.anc]) {
      view.setUint16(off, seg.length, true);
      off += 2;
      out.set(seg, off);
      off += seg.length;
    }
  }

  return out;
}

export function decodeBacklinkGridSbe(bytes: Uint8Array): {
  totalCount: number;
  rows: SbeGridRow[];
} {
  if (bytes.byteLength < 16) throw new Error("Invalid SBE grid frame");
  const view = new DataView(bytes.buffer, bytes.byteOffset, bytes.byteLength);
  const templateId = view.getUint16(2, true);
  if (templateId !== 1) throw new Error("Unexpected SBE templateId");

  const rowCount = view.getUint32(8, true);
  const totalCount = view.getUint32(12, true);
  const rows: SbeGridRow[] = [];

  let off = 16;
  for (let i = 0; i < rowCount; i++) {
    const id = view.getUint32(off, true);
    const projectId = view.getUint32(off + 4, true);
    const employeeId = view.getUint32(off + 8, true);
    const publishDate = epochDaysToDateStr(view.getUint16(off + 12, true));
    const rawStatus = view.getUint16(off + 14, true);
    const qaStatus = codeToQa(view.getUint8(off + 16));
    const flags = view.getUint8(off + 17);
    off += GRID_BLOCK_LEN;

    const urlLen = view.getUint16(off, true);
    off += 2;
    const publishedUrl = textDecoder.decode(bytes.subarray(off, off + urlLen));
    off += urlLen;

    const domLen = view.getUint16(off, true);
    off += 2;
    const backlinkDomain = textDecoder.decode(bytes.subarray(off, off + domLen));
    off += domLen;

    const ancLen = view.getUint16(off, true);
    off += 2;
    const anchorText = ancLen > 0 ? textDecoder.decode(bytes.subarray(off, off + ancLen)) : null;
    off += ancLen;

    rows.push({
      id,
      projectId,
      employeeId,
      publishDate,
      httpStatus: rawStatus > 0 ? rawStatus : null,
      qaStatus,
      isVisibleInReport: (flags & 1) !== 0,
      linkFound: (flags & 2) !== 0,
      isNoindex: (flags & 4) !== 0,
      isRobotsBlocked: (flags & 8) !== 0,
      publishedUrl,
      backlinkDomain,
      anchorText,
    });
  }

  return { totalCount, rows };
}

export interface AgentTelemetryEvent {
  id: number;
  httpStatus: number;
  qaStatus: string;
  linkRel?: string;
  domain: string;
  checkedAtMs: number;
}

const TELEMETRY_BLOCK_LEN = 24;

export function encodeAgentTelemetrySbe(events: AgentTelemetryEvent[]): Uint8Array {
  const totalBytes = 12 + events.length * TELEMETRY_BLOCK_LEN;
  const out = new Uint8Array(totalBytes);
  const view = new DataView(out.buffer, out.byteOffset, out.byteLength);

  view.setUint16(0, TELEMETRY_BLOCK_LEN, true);
  view.setUint16(2, 2, true); // templateId = 2
  view.setUint16(4, SBE_SCHEMA_ID, true);
  view.setUint16(6, SBE_VERSION, true);
  view.setUint32(8, events.length, true);

  let off = 12;
  for (const ev of events) {
    view.setUint32(off, ev.id >>> 0, true);
    view.setUint16(off + 4, ev.httpStatus & 0xffff, true);
    view.setUint8(off + 6, qaToCode(ev.qaStatus));
    view.setUint8(off + 7, relToCode(ev.linkRel));
    view.setUint32(off + 8, 0, true);
    view.setUint32(off + 12, 0, true);
    view.setFloat64(off + 16, ev.checkedAtMs, true);
    off += TELEMETRY_BLOCK_LEN;
  }

  return out;
}

export function decodeAgentTelemetrySbe(bytes: Uint8Array): AgentTelemetryEvent[] {
  if (bytes.byteLength < 12) throw new Error("Invalid SBE telemetry frame");
  const view = new DataView(bytes.buffer, bytes.byteOffset, bytes.byteLength);
  if (view.getUint16(2, true) !== 2) throw new Error("Unexpected SBE templateId");

  const count = view.getUint32(8, true);
  const events: AgentTelemetryEvent[] = [];
  let off = 12;

  for (let i = 0; i < count; i++) {
    const id = view.getUint32(off, true);
    const httpStatus = view.getUint16(off + 4, true);
    const qaStatus = codeToQa(view.getUint8(off + 6));
    const linkRel = codeToRel(view.getUint8(off + 7));
    const checkedAtMs = view.getFloat64(off + 16, true);
    off += TELEMETRY_BLOCK_LEN;
    events.push({ id, httpStatus, qaStatus, linkRel, domain: "", checkedAtMs });
  }

  return events;
}

// ---------------------------------------------------------------------------
// 2. Protobuf Wire Codec (proto3 compatible varint + length-delimited)
// ---------------------------------------------------------------------------

function writeVarint(buf: number[], value: number) {
  let v = value >>> 0;
  while (v >= 0x80) {
    buf.push((v & 0x7f) | 0x80);
    v >>>= 7;
  }
  buf.push(v);
}

function writeVarintBig(buf: number[], value: number) {
  let v = BigInt(Math.max(0, Math.trunc(value)));
  while (v >= BigInt(0x80)) {
    buf.push(Number(v & BigInt(0x7f)) | 0x80);
    v >>= BigInt(7);
  }
  buf.push(Number(v));
}

function readVarint(bytes: Uint8Array, state: { pos: number }): number {
  let result = BigInt(0);
  let shift = BigInt(0);
  while (state.pos < bytes.length) {
    const b = bytes[state.pos++];
    result |= BigInt(b & 0x7f) << shift;
    if ((b & 0x80) === 0) return Number(result);
    shift += BigInt(7);
  }
  throw new Error("Truncated protobuf varint");
}

function encodeTelemetryEventProto(ev: AgentTelemetryEvent): Uint8Array {
  const buf: number[] = [];
  if (ev.id) {
    buf.push((1 << 3) | 0);
    writeVarint(buf, ev.id);
  }
  if (ev.httpStatus) {
    buf.push((2 << 3) | 0);
    writeVarint(buf, ev.httpStatus);
  }
  if (ev.qaStatus) {
    const s = textEncoder.encode(ev.qaStatus);
    buf.push((3 << 3) | 2);
    writeVarint(buf, s.length);
    for (let i = 0; i < s.length; i++) buf.push(s[i]);
  }
  if (ev.domain) {
    const s = textEncoder.encode(ev.domain);
    buf.push((4 << 3) | 2);
    writeVarint(buf, s.length);
    for (let i = 0; i < s.length; i++) buf.push(s[i]);
  }
  if (ev.checkedAtMs) {
    buf.push((5 << 3) | 0);
    writeVarintBig(buf, ev.checkedAtMs);
  }
  return new Uint8Array(buf);
}

export function encodeTelemetryProtobuf(events: AgentTelemetryEvent[]): Uint8Array {
  const root: number[] = [];
  for (const ev of events) {
    const msg = encodeTelemetryEventProto(ev);
    root.push((1 << 3) | 2);
    writeVarint(root, msg.length);
    for (let i = 0; i < msg.length; i++) root.push(msg[i]);
  }
  return new Uint8Array(root);
}

export function decodeTelemetryProtobuf(bytes: Uint8Array): AgentTelemetryEvent[] {
  const events: AgentTelemetryEvent[] = [];
  const rootState = { pos: 0 };

  while (rootState.pos < bytes.length) {
    const key = readVarint(bytes, rootState);
    const field = key >>> 3;
    const wireType = key & 0x07;
    if (field === 1 && wireType === 2) {
      const len = readVarint(bytes, rootState);
      const slice = bytes.subarray(rootState.pos, rootState.pos + len);
      rootState.pos += len;

      const s = { pos: 0 };
      const ev: AgentTelemetryEvent = {
        id: 0,
        httpStatus: 0,
        qaStatus: "pending",
        domain: "",
        checkedAtMs: 0,
      };
      while (s.pos < slice.length) {
        const subKey = readVarint(slice, s);
        const subField = subKey >>> 3;
        const subWire = subKey & 0x07;
        if (subField === 1 && subWire === 0) ev.id = readVarint(slice, s);
        else if (subField === 2 && subWire === 0) ev.httpStatus = readVarint(slice, s);
        else if (subField === 3 && subWire === 2) {
          const l = readVarint(slice, s);
          ev.qaStatus = textDecoder.decode(slice.subarray(s.pos, s.pos + l));
          s.pos += l;
        } else if (subField === 4 && subWire === 2) {
          const l = readVarint(slice, s);
          ev.domain = textDecoder.decode(slice.subarray(s.pos, s.pos + l));
          s.pos += l;
        } else if (subField === 5 && subWire === 0) {
          ev.checkedAtMs = readVarint(slice, s);
        } else if (subWire === 0) {
          readVarint(slice, s);
        } else if (subWire === 2) {
          const l = readVarint(slice, s);
          s.pos += l;
        } else {
          break;
        }
      }
      events.push(ev);
    } else if (wireType === 0) {
      readVarint(bytes, rootState);
    } else if (wireType === 2) {
      const l = readVarint(bytes, rootState);
      rootState.pos += l;
    } else {
      break;
    }
  }

  return events;
}

// ---------------------------------------------------------------------------
// 3. Columnar Binary Format ("BMSCOL1" contiguous numeric arrays)
// ---------------------------------------------------------------------------

export interface RankingColumnarRow {
  userId: number;
  displayName: string;
  actualCount: number;
  targetCount: number;
  verifiedCount: number;
}

const COL_MAGIC = [0x42, 0x4d, 0x53, 0x43, 0x4f, 0x4c, 0x31, 0x00]; // "BMSCOL1\0"

export function encodeRankingColumnar(rows: RankingColumnarRow[]): Uint8Array {
  const n = rows.length;
  const userIds = new Int32Array(n);
  const actuals = new Int32Array(n);
  const targets = new Int32Array(n);
  const verified = new Int32Array(n);
  const nameBytesList = rows.map((r) => textEncoder.encode(r.displayName || ""));
  let strLen = 0;

  for (let i = 0; i < n; i++) {
    userIds[i] = rows[i].userId;
    actuals[i] = rows[i].actualCount;
    targets[i] = rows[i].targetCount;
    verified[i] = rows[i].verifiedCount;
    strLen += 2 + nameBytesList[i].length;
  }

  const numericBytes = n * 16; // 4 x Int32Array
  const total = 12 + numericBytes + strLen;
  const out = new Uint8Array(total);
  out.set(COL_MAGIC, 0);
  const view = new DataView(out.buffer, out.byteOffset, out.byteLength);
  view.setUint32(8, n, true);

  let off = 12;
  for (const arr of [userIds, actuals, targets, verified]) {
    const raw = new Uint8Array(arr.buffer, arr.byteOffset, arr.byteLength);
    out.set(raw, off);
    off += raw.length;
  }

  for (const nb of nameBytesList) {
    view.setUint16(off, nb.length, true);
    off += 2;
    out.set(nb, off);
    off += nb.length;
  }

  return out;
}

export function decodeRankingColumnar(bytes: Uint8Array): RankingColumnarRow[] {
  if (bytes.byteLength < 12) throw new Error("Invalid columnar frame");
  for (let i = 0; i < 8; i++) {
    if (bytes[i] !== COL_MAGIC[i]) throw new Error("Bad columnar magic header");
  }
  const view = new DataView(bytes.buffer, bytes.byteOffset, bytes.byteLength);
  const n = view.getUint32(8, true);

  let off = 12;
  const readI32Col = () => {
    const arr = new Int32Array(n);
    for (let i = 0; i < n; i++) {
      arr[i] = view.getInt32(off + i * 4, true);
    }
    off += n * 4;
    return arr;
  };

  const userIds = readI32Col();
  const actuals = readI32Col();
  const targets = readI32Col();
  const verified = readI32Col();

  const rows: RankingColumnarRow[] = [];
  for (let i = 0; i < n; i++) {
    const len = view.getUint16(off, true);
    off += 2;
    const displayName = textDecoder.decode(bytes.subarray(off, off + len));
    off += len;
    rows.push({
      userId: userIds[i],
      displayName,
      actualCount: actuals[i],
      targetCount: targets[i],
      verifiedCount: verified[i],
    });
  }

  return rows;
}

// ---------------------------------------------------------------------------
// 4. NDJSON Streaming Helper
// ---------------------------------------------------------------------------

export function createNdjsonStream(
  producer: (emit: (item: unknown) => void) => Promise<void>
): ReadableStream<Uint8Array> {
  return new ReadableStream<Uint8Array>({
    async start(controller) {
      const emit = (item: unknown) => {
        controller.enqueue(textEncoder.encode(`${JSON.stringify(item)}\n`));
      };
      try {
        await producer(emit);
        controller.close();
      } catch (err) {
        emit({ error: err instanceof Error ? err.message : "Stream error" });
        controller.close();
      }
    },
  });
}
