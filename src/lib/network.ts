import os from "node:os";

export interface LanShareEndpoint {
  name: string;
  ip: string;
  url: string;
}

const VIRTUAL_ADAPTER_RE =
  /vethernet|wsl|docker|virtualbox|vmware|hyper-v|loopback|tailscale|zerotier|hamachi|vbox/i;

function isPrivateRfc1918(ip: string): number {
  if (ip.startsWith("192.168.")) return 0;
  if (ip.startsWith("10.")) return 1;
  const parts = ip.split(".");
  if (parts.length === 4 && parts[0] === "172") {
    const second = Number(parts[1]);
    if (second >= 16 && second <= 31) return 2;
  }
  return 3;
}

function adapterRank(name: string, ip: string): number {
  const virtualPenalty = VIRTUAL_ADAPTER_RE.test(name) ? 10 : 0;
  return virtualPenalty + isPrivateRfc1918(ip);
}

export function getLanShareUrls(
  port: string | number = process.env.PORT || "3000",
  interfacesMap: NodeJS.Dict<os.NetworkInterfaceInfo[]> = os.networkInterfaces()
): LanShareEndpoint[] {
  const cleanPort = String(port).trim() || "3000";
  const seenIps = new Set<string>();
  const endpoints: LanShareEndpoint[] = [];

  for (const [name, addrs] of Object.entries(interfacesMap)) {
    if (!addrs) continue;
    for (const info of addrs) {
      const isV4 =
        info.family === "IPv4" || (info.family as unknown) === 4;
      if (!isV4 || info.internal) continue;
      if (!info.address || info.address.startsWith("169.254.")) continue;
      if (seenIps.has(info.address)) continue;

      seenIps.add(info.address);
      const portSuffix = cleanPort === "80" ? "" : `:${cleanPort}`;
      endpoints.push({
        name,
        ip: info.address,
        url: `http://${info.address}${portSuffix}`,
      });
    }
  }

  endpoints.sort(
    (a, b) =>
      adapterRank(a.name, a.ip) - adapterRank(b.name, b.ip) ||
      a.name.localeCompare(b.name)
  );
  return endpoints;
}

export function normalizeShareOrigin(
  raw: string | null | undefined
): string | null {
  const trimmed = (raw || "").trim();
  if (!trimmed) return null;

  const withScheme = /^https?:\/\//i.test(trimmed)
    ? trimmed
    : `https://${trimmed}`;

  try {
    const parsed = new URL(withScheme);
    if (parsed.protocol !== "http:" && parsed.protocol !== "https:") {
      return null;
    }
    return parsed.origin;
  } catch {
    return null;
  }
}

export function resolveShareBaseUrl(options: {
  publicOrigin?: string | null;
  lanUrls?: LanShareEndpoint[];
  fallbackOrigin?: string | null;
}): string {
  const normalizedPublic = normalizeShareOrigin(options.publicOrigin);
  if (normalizedPublic) return normalizedPublic;

  if (options.lanUrls && options.lanUrls.length > 0) {
    return options.lanUrls[0].url;
  }

  const normalizedFallback = normalizeShareOrigin(options.fallbackOrigin);
  return normalizedFallback || "";
}

export function getLanHttpsShareUrls(
  httpsPort: string | number = process.env.BMS_HTTPS_PORT || "3443",
  hostname: string = os.hostname(),
  interfacesMap: NodeJS.Dict<os.NetworkInterfaceInfo[]> = os.networkInterfaces()
): LanShareEndpoint[] {
  const cleanPort = String(httpsPort).trim() || "3443";
  const portSuffix = cleanPort === "443" ? "" : `:${cleanPort}`;
  const out: LanShareEndpoint[] = [
    {
      name: "mDNS (Recommended)",
      ip: "bms.local",
      url: `https://bms.local${portSuffix}`,
    },
  ];
  const cleanHost = hostname.trim().toLowerCase().replace(/\.local$/, "");
  if (cleanHost && /^[a-z0-9-]+$/.test(cleanHost) && cleanHost !== "bms") {
    out.push({
      name: "Host mDNS",
      ip: `${cleanHost}.local`,
      url: `https://${cleanHost}.local${portSuffix}`,
    });
  }
  const lanV4 = getLanShareUrls(cleanPort, interfacesMap);
  for (const ep of lanV4) {
    out.push({
      name: ep.name,
      ip: ep.ip,
      url: `https://${ep.ip}${portSuffix}`,
    });
  }
  return out;
}
