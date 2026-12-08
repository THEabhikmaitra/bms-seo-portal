// SPDX-License-Identifier: MIT
// Built-in Zero-Dependency HTTPS TLS Reverse Proxy (:3443 -> 127.0.0.1:3000) + mDNS (bms.local) Responder
import dgram from "node:dgram";
import fs from "node:fs";
import http from "node:http";
import https from "node:https";
import net from "node:net";
import os from "node:os";
import path from "node:path";
import zlib from "node:zlib";

const rootDir = process.cwd();
const certDir = path.join(rootDir, ".bms-certs");
const pfxPath = path.join(certDir, "bms-server.pfx");
const passPath = path.join(certDir, ".pfx-pass");

const TARGET_HOST = "127.0.0.1";
const TARGET_PORT = Number(process.env.PORT || 3000);
const HTTPS_PORT = Number(process.env.BMS_HTTPS_PORT || 3443);

function getPrimaryLanIpv4() {
  const virtualRe = /vethernet|wsl|docker|virtualbox|vmware|hyper-v|loopback|tailscale/i;
  const ifaces = os.networkInterfaces();
  const candidates = [];
  for (const [name, list] of Object.entries(ifaces)) {
    if (!list) continue;
    for (const info of list) {
      if (info.family !== "IPv4" || info.internal) continue;
      if (!info.address || info.address.startsWith("169.254.")) continue;
      const prio =
        (virtualRe.test(name) ? 10 : 0) +
        (info.address.startsWith("192.168.") ? 0 : info.address.startsWith("10.") ? 1 : 2);
      candidates.push({ ip: info.address, prio });
    }
  }
  candidates.sort((a, b) => a.prio - b.prio);
  return candidates[0]?.ip || "127.0.0.1";
}

function encodeDnsName(name) {
  const parts = [];
  for (const label of name.split(".")) {
    const buf = Buffer.from(label, "utf8");
    parts.push(Buffer.from([buf.length]), buf);
  }
  parts.push(Buffer.from([0]));
  return Buffer.concat(parts);
}

function readDnsName(buf, offset) {
  const labels = [];
  let pos = offset;
  let jumped = false;
  let endOffset = offset;
  let steps = 0;

  while (pos < buf.length && steps++ < 64) {
    const len = buf[pos];
    if (len === 0) {
      if (!jumped) endOffset = pos + 1;
      break;
    }
    if ((len & 0xc0) === 0xc0) {
      if (pos + 1 >= buf.length) return null;
      if (!jumped) endOffset = pos + 2;
      pos = ((len & 0x3f) << 8) | buf[pos + 1];
      jumped = true;
      continue;
    }
    pos += 1;
    if (pos + len > buf.length) return null;
    labels.push(buf.subarray(pos, pos + len).toString("utf8"));
    pos += len;
  }
  return { name: labels.join(".").toLowerCase(), nextOffset: endOffset };
}

function startMdnsResponder() {
  const hostLocal = `${os.hostname().toLowerCase()}.local`;
  const targetNames = new Set(["bms.local", hostLocal]);
  const sock = dgram.createSocket({ type: "udp4", reuseAddr: true });

  sock.on("message", (msg) => {
    if (msg.length < 12) return;
    const flags = msg.readUInt16BE(2);
    if ((flags & 0x8000) !== 0) return; // ignore responses
    const qdCount = msg.readUInt16BE(4);
    let offset = 12;
    const answers = [];

    for (let i = 0; i < qdCount; i++) {
      const parsed = readDnsName(msg, offset);
      if (!parsed || parsed.nextOffset + 4 > msg.length) break;
      const qtype = msg.readUInt16BE(parsed.nextOffset);
      const qclass = msg.readUInt16BE(parsed.nextOffset + 2) & 0x7fff;
      offset = parsed.nextOffset + 4;

      if (qclass === 1 && (qtype === 1 || qtype === 255) && targetNames.has(parsed.name)) {
        const ip = getPrimaryLanIpv4();
        const octets = ip.split(".").map((n) => Number(n));
        if (octets.length === 4 && octets.every((n) => n >= 0 && n <= 255)) {
          const rdata = Buffer.from(octets);
          const nameBuf = encodeDnsName(parsed.name);
          const meta = Buffer.alloc(10);
          meta.writeUInt16BE(1, 0); // TYPE A
          meta.writeUInt16BE(0x8001, 2); // CACHE-FLUSH + IN
          meta.writeUInt32BE(120, 4); // TTL 120s
          meta.writeUInt16BE(4, 8); // RDLENGTH
          answers.push(Buffer.concat([nameBuf, meta, rdata]));
        }
      }
    }

    if (answers.length === 0) return;
    const hdr = Buffer.alloc(12);
    hdr.writeUInt16BE(msg.readUInt16BE(0), 0);
    hdr.writeUInt16BE(0x8400, 2); // QR=1, AA=1
    hdr.writeUInt16BE(0, 4);
    hdr.writeUInt16BE(answers.length, 6);
    const resp = Buffer.concat([hdr, ...answers]);
    sock.send(resp, 5353, "224.0.0.251", () => {});
  });

  sock.on("error", (err) => {
    console.warn(`[mDNS] Non-fatal warning: ${err.message}`);
  });

  sock.bind(5353, () => {
    try {
      sock.addMembership("224.0.0.251");
      console.log(`[mDNS] Advertising ${Array.from(targetNames).join(", ")} -> ${getPrimaryLanIpv4()}`);
    } catch (err) {
      console.warn(`[mDNS] Multicast join warning: ${err.message}`);
    }
  });
}

function startHttpsProxy() {
  if (!fs.existsSync(pfxPath) || !fs.existsSync(passPath)) {
    console.error(`[HTTPS] Missing certificate files in ${certDir}. Run scripts/setup-lan-https.ps1 first.`);
    process.exit(1);
  }

  const pfx = fs.readFileSync(pfxPath);
  const passphrase = fs.readFileSync(passPath, "utf8").trim();

  const server = https.createServer({ pfx, passphrase }, (req, res) => {
    const headers = {
      ...req.headers,
      "x-forwarded-proto": "https",
      "x-forwarded-host": req.headers.host || `bms.local:${HTTPS_PORT}`,
      "x-forwarded-for": req.socket.remoteAddress || "127.0.0.1",
    };

    const proxyReq = http.request(
      {
        hostname: TARGET_HOST,
        port: TARGET_PORT,
        path: req.url,
        method: req.method,
        headers,
      },
      (proxyRes) => {
        const resHeaders = { ...proxyRes.headers };
        const ct = String(resHeaders["content-type"] || "").toLowerCase();
        const alreadyEncoded = Boolean(resHeaders["content-encoding"]);
        const isStream =
          ct.includes("text/event-stream") || ct.includes("application/x-ndjson");
        const isCompressible =
          !alreadyEncoded &&
          !isStream &&
          req.method !== "HEAD" &&
          (proxyRes.statusCode || 502) === 200 &&
          (ct.includes("application/json") ||
            ct.includes("text/") ||
            ct.includes("javascript") ||
            ct.includes("svg+xml") ||
            ct.includes("msgpack") ||
            ct.includes("x-bms-sbe") ||
            ct.includes("x-protobuf") ||
            ct.includes("arrow"));

        if (isCompressible) {
          const ae = String(req.headers["accept-encoding"] || "").toLowerCase();
          let encoder = null;
          let encodingName = null;
          if (ae.includes("zstd") && typeof zlib.createZstdCompress === "function") {
            encodingName = "zstd";
            encoder = zlib.createZstdCompress();
          } else if (ae.includes("br")) {
            encodingName = "br";
            encoder = zlib.createBrotliCompress({
              params: { [zlib.constants.BROTLI_PARAM_QUALITY]: 4 },
            });
          } else if (ae.includes("gzip")) {
            encodingName = "gzip";
            encoder = zlib.createGzip();
          }
          if (encoder && encodingName) {
            delete resHeaders["content-length"];
            resHeaders["content-encoding"] = encodingName;
            resHeaders["vary"] = resHeaders["vary"]
              ? `${resHeaders["vary"]}, Accept-Encoding`
              : "Accept-Encoding";
            res.writeHead(200, resHeaders);
            proxyRes.pipe(encoder).pipe(res, { end: true });
            return;
          }
        }

        res.writeHead(proxyRes.statusCode || 502, resHeaders);
        proxyRes.pipe(res, { end: true });
      }
    );

    proxyReq.on("error", () => {
      if (!res.headersSent) {
        res.writeHead(502, { "Content-Type": "text/plain; charset=utf-8" });
      }
      res.end("BMS application server is starting up...");
    });

    req.pipe(proxyReq, { end: true });
  });

  server.on("upgrade", (req, socket, head) => {
    const upstream = net.connect(TARGET_PORT, TARGET_HOST, () => {
      const headerLines = [`${req.method} ${req.url} HTTP/${req.httpVersion}`];
      for (let i = 0; i < req.rawHeaders.length; i += 2) {
        headerLines.push(`${req.rawHeaders[i]}: ${req.rawHeaders[i + 1]}`);
      }
      headerLines.push("X-Forwarded-Proto: https", "", "");
      upstream.write(headerLines.join("\r\n"));
      if (head?.length) upstream.write(head);
      socket.pipe(upstream);
      upstream.pipe(socket);
    });
    upstream.on("error", () => socket.destroy());
    socket.on("error", () => upstream.destroy());
  });

  server.listen(HTTPS_PORT, "0.0.0.0", () => {
    console.log(`[HTTPS] Listening on https://0.0.0.0:${HTTPS_PORT} -> http://${TARGET_HOST}:${TARGET_PORT}`);
  });
}

startMdnsResponder();
startHttpsProxy();
