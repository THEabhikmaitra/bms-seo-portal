import assert from "node:assert/strict";
import type os from "node:os";
import test from "node:test";
import {
  getLanHttpsShareUrls,
  getLanShareUrls,
  normalizeShareOrigin,
  resolveShareBaseUrl,
} from "./network";

test("getLanShareUrls prioritizes physical LAN subnets and skips internal/APIPA", () => {
  const mockIfaces: NodeJS.Dict<os.NetworkInterfaceInfo[]> = {
    Loopback: [
      {
        address: "127.0.0.1",
        netmask: "255.0.0.0",
        family: "IPv4",
        mac: "00:00:00:00:00:00",
        internal: true,
        cidr: "127.0.0.1/8",
      },
    ],
    "vEthernet (WSL)": [
      {
        address: "172.25.80.1",
        netmask: "255.255.240.0",
        family: "IPv4",
        mac: "00:15:5d:00:00:01",
        internal: false,
        cidr: "172.25.80.1/20",
      },
    ],
    APIPA: [
      {
        address: "169.254.10.20",
        netmask: "255.255.0.0",
        family: "IPv4",
        mac: "00:15:5d:00:00:02",
        internal: false,
        cidr: "169.254.10.20/16",
      },
    ],
    "Wi-Fi": [
      {
        address: "192.168.1.2",
        netmask: "255.255.255.0",
        family: "IPv4",
        mac: "aa:bb:cc:dd:ee:ff",
        internal: false,
        cidr: "192.168.1.2/24",
      },
      {
        address: "fe80::1",
        netmask: "ffff:ffff:ffff:ffff::",
        family: "IPv6",
        mac: "aa:bb:cc:dd:ee:ff",
        internal: false,
        cidr: "fe80::1/64",
        scopeid: 1,
      },
    ],
  };

  const urls = getLanShareUrls("3000", mockIfaces);
  assert.equal(urls.length, 2);
  assert.equal(urls[0].name, "Wi-Fi");
  assert.equal(urls[0].url, "http://192.168.1.2:3000");
  assert.equal(urls[1].name, "vEthernet (WSL)");
});

test("normalizeShareOrigin validates safe HTTP/HTTPS origins", () => {
  assert.equal(normalizeShareOrigin("https://seo.example.com/"), "https://seo.example.com");
  assert.equal(normalizeShareOrigin("http://203.0.113.10:3000/login"), "http://203.0.113.10:3000");
  assert.equal(normalizeShareOrigin("seo.internal"), "https://seo.internal");
  assert.equal(normalizeShareOrigin("javascript:alert(1)"), null);
  assert.equal(normalizeShareOrigin(""), null);
});

test("resolveShareBaseUrl prefers publicOrigin, then primary LAN URL, then fallback", () => {
  const lan = [{ name: "Wi-Fi", ip: "192.168.1.2", url: "http://192.168.1.2:3000" }];
  assert.equal(
    resolveShareBaseUrl({
      publicOrigin: "https://seo.agency.com/",
      lanUrls: lan,
      fallbackOrigin: "http://localhost:3000",
    }),
    "https://seo.agency.com"
  );
  assert.equal(
    resolveShareBaseUrl({
      publicOrigin: null,
      lanUrls: lan,
      fallbackOrigin: "http://localhost:3000",
    }),
    "http://192.168.1.2:3000"
  );
  assert.equal(
    resolveShareBaseUrl({
      publicOrigin: null,
      lanUrls: [],
      fallbackOrigin: "http://localhost:3000",
    }),
    "http://localhost:3000"
  );

  const httpsEndpoints = getLanHttpsShareUrls("3443", "Dell03", {
    "Wi-Fi": [
      {
        address: "192.168.1.2",
        netmask: "255.255.255.0",
        family: "IPv4",
        mac: "00:11:22:33:44:55",
        internal: false,
        cidr: "192.168.1.2/24",
      },
    ],
  });
  assert.equal(httpsEndpoints[0].url, "https://bms.local:3443");
  assert.equal(httpsEndpoints[1].url, "https://dell03.local:3443");
  assert.equal(httpsEndpoints[2].url, "https://192.168.1.2:3443");
});
