import type { ContentGeoTarget } from "./content-engine";
import { safeFetchPublicUrl } from "./url";

export interface OsmGeoEnrichmentSummary {
  fetchedAt: string;
  query: string;
  countryCode: ContentGeoTarget;
  countryName?: string;
  stateName?: string;
  stateCode?: string;
  county?: string;
  city?: string;
  locality?: string;
  zipCode?: string;
  lat?: number;
  lon?: number;
  displayName?: string;
  nearbyNeighborhoods: string[];
  nearbyLandmarks: string[];
  majorRoads: string[];
  transitStops: string[];
  errorNote?: string;
}

const OSM_CACHE = new Map<string, { expiresAt: number; data: OsmGeoEnrichmentSummary }>();
const MAX_OSM_CACHE = 200;
let lastNominatimCallMs = 0;

function mapIsoCountryToTarget(iso?: string | null): ContentGeoTarget {
  const c = String(iso || "").trim().toUpperCase();
  if (c === "US") return "US";
  if (c === "GB" || c === "UK") return "UK";
  if (c === "IN") return "IN";
  if (c === "AU") return "AU";
  if (["DE", "FR", "ES", "IT", "NL", "BE", "SE", "PL", "AT", "IE", "PT"].includes(c)) {
    return "EU";
  }
  return "GLOBAL";
}

export function parseNominatimFeature(raw: Record<string, unknown> | null | undefined): {
  countryCode: ContentGeoTarget;
  countryName?: string;
  stateName?: string;
  stateCode?: string;
  county?: string;
  city?: string;
  locality?: string;
  zipCode?: string;
  lat?: number;
  lon?: number;
  displayName?: string;
} {
  if (!raw || typeof raw !== "object") {
    return { countryCode: "GLOBAL" };
  }
  const addr =
    raw.address && typeof raw.address === "object"
      ? (raw.address as Record<string, unknown>)
      : {};

  const str = (k: string) => {
    const v = addr[k];
    return typeof v === "string" && v.trim() ? v.trim() : undefined;
  };

  const countryCode = mapIsoCountryToTarget(str("country_code"));
  const stateName = str("state") || str("province") || str("region");
  const isoLvl4 = str("ISO3166-2-lvl4");
  const stateCode =
    isoLvl4 && isoLvl4.includes("-")
      ? isoLvl4.split("-").pop()?.toUpperCase()
      : undefined;

  const city =
    str("city") ||
    str("town") ||
    str("village") ||
    str("municipality") ||
    str("state_district");
  const locality =
    str("neighbourhood") ||
    str("suburb") ||
    str("quarter") ||
    str("city_district") ||
    str("hamlet") ||
    str("road");

  const lat = Number(raw.lat);
  const lon = Number(raw.lon);

  return {
    countryCode,
    countryName: str("country"),
    stateName,
    stateCode,
    county: str("county"),
    city,
    locality,
    zipCode: str("postcode"),
    lat: Number.isFinite(lat) ? Math.round(lat * 10000) / 10000 : undefined,
    lon: Number.isFinite(lon) ? Math.round(lon * 10000) / 10000 : undefined,
    displayName:
      typeof raw.display_name === "string"
        ? raw.display_name.slice(0, 220)
        : undefined,
  };
}

export function parseOverpassElements(
  elements: Array<{ tags?: Record<string, string> }> | null | undefined,
  excludeNames: string[] = []
): {
  nearbyNeighborhoods: string[];
  nearbyLandmarks: string[];
  majorRoads: string[];
  transitStops: string[];
} {
  const skip = new Set(excludeNames.map((n) => n.trim().toLowerCase()).filter(Boolean));
  const neighborhoods = new Set<string>();
  const landmarks = new Set<string>();
  const roads = new Set<string>();
  const transit = new Set<string>();

  for (const el of elements ?? []) {
    const tags = el?.tags;
    if (!tags) continue;
    const name = (tags.name || tags["name:en"] || "").trim();
    if (!name || name.length > 65 || skip.has(name.toLowerCase())) continue;

    if (
      tags.place === "neighbourhood" ||
      tags.place === "suburb" ||
      tags.place === "quarter" ||
      tags.place === "town" ||
      tags.place === "village"
    ) {
      neighborhoods.add(name);
    } else if (
      tags.highway === "motorway" ||
      tags.highway === "trunk" ||
      tags.highway === "primary" ||
      tags.highway === "secondary"
    ) {
      roads.add(name);
    } else if (
      tags.railway === "station" ||
      tags.station === "subway" ||
      tags.public_transport === "station" ||
      tags.highway === "bus_stop"
    ) {
      transit.add(name);
    } else if (
      tags.amenity === "hospital" ||
      tags.amenity === "university" ||
      tags.amenity === "college" ||
      tags.amenity === "townhall" ||
      tags.amenity === "library" ||
      tags.leisure === "park" ||
      tags.tourism
    ) {
      landmarks.add(name);
    }
  }

  return {
    nearbyNeighborhoods: Array.from(neighborhoods).slice(0, 6),
    nearbyLandmarks: Array.from(landmarks).slice(0, 6),
    majorRoads: Array.from(roads).slice(0, 5),
    transitStops: Array.from(transit).slice(0, 5),
  };
}

export async function resolveOsmLocationContext(params: {
  keyword?: string;
  geoTarget?: ContentGeoTarget;
  geoState?: string;
  geoCity?: string;
  geoLocality?: string;
  forceRefresh?: boolean;
}): Promise<OsmGeoEnrichmentSummary> {
  const countryHint =
    params.geoTarget && params.geoTarget !== "GLOBAL"
      ? params.geoTarget === "UK"
        ? "United Kingdom"
        : params.geoTarget === "IN"
        ? "India"
        : params.geoTarget === "AU"
        ? "Australia"
        : params.geoTarget === "US"
        ? "United States"
        : ""
      : "";

  const structuredParts = [
    params.geoLocality?.trim(),
    params.geoCity?.trim(),
    params.geoState?.trim(),
    countryHint,
  ].filter(Boolean) as string[];

  let fallbackFromKw = "";
  if (structuredParts.length === 0 && params.keyword) {
    const m = /\b(?:in|near|around|at)\s+([a-z0-9\s,'-]{2,60})$/i.exec(
      params.keyword.trim()
    );
    fallbackFromKw = (m?.[1] || params.keyword).trim();
  }

  const query = (structuredParts.join(", ") || fallbackFromKw).trim();
  if (!query) {
    return {
      fetchedAt: new Date().toISOString(),
      query: "",
      countryCode: params.geoTarget || "GLOBAL",
      nearbyNeighborhoods: [],
      nearbyLandmarks: [],
      majorRoads: [],
      transitStops: [],
      errorNote: "Enter City, Locality, or local keyword to enrich via OpenStreetMap.",
    };
  }

  const cacheKey = `${query.toLowerCase()}|${params.geoTarget || "GLOBAL"}`;
  const cached = OSM_CACHE.get(cacheKey);
  if (!params.forceRefresh && cached && cached.expiresAt > Date.now()) {
    return cached.data;
  }

  const baseResult: OsmGeoEnrichmentSummary = {
    fetchedAt: new Date().toISOString(),
    query,
    countryCode: params.geoTarget || "GLOBAL",
    nearbyNeighborhoods: [],
    nearbyLandmarks: [],
    majorRoads: [],
    transitStops: [],
  };

  try {
    // Respect Nominatim >= 1 req/sec usage policy
    const waitMs = Math.max(0, 1100 - (Date.now() - lastNominatimCallMs));
    if (waitMs > 0) await new Promise((r) => setTimeout(r, waitMs));
    lastNominatimCallMs = Date.now();

    const nomUrl = `https://nominatim.openstreetmap.org/search?format=jsonv2&addressdetails=1&limit=1&q=${encodeURIComponent(
      query
    )}`;
    const nomRes = await safeFetchPublicUrl(nomUrl, {
      timeoutMs: 5500,
      headers: {
        "User-Agent": "BMS-SEO-Portal/1.3 (local-seo-enrichment)",
        Accept: "application/json",
      },
    });
    if (!nomRes.ok) {
      throw new Error(`Nominatim HTTP ${nomRes.status}`);
    }
    const rows = (await nomRes.json()) as Array<Record<string, unknown>>;
    const parsed = parseNominatimFeature(rows?.[0]);
    Object.assign(baseResult, {
      countryCode:
        parsed.countryCode !== "GLOBAL" ? parsed.countryCode : baseResult.countryCode,
      countryName: parsed.countryName,
      stateName: parsed.stateName || params.geoState,
      stateCode: parsed.stateCode,
      county: parsed.county,
      city: parsed.city || params.geoCity,
      locality: parsed.locality || params.geoLocality,
      zipCode: parsed.zipCode,
      lat: parsed.lat,
      lon: parsed.lon,
      displayName: parsed.displayName,
    });

    if (typeof parsed.lat === "number" && typeof parsed.lon === "number") {
      try {
        const overpassQuery = `[out:json][timeout:6];(node["place"~"neighbourhood|suburb|quarter"](around:2600,${parsed.lat},${parsed.lon});way["highway"~"trunk|primary|secondary"]["name"](around:1800,${parsed.lat},${parsed.lon});node["amenity"~"hospital|university|college|townhall|library"]["name"](around:2600,${parsed.lat},${parsed.lon});node["railway"="station"]["name"](around:2600,${parsed.lat},${parsed.lon}););out tags 45;`;
        const opUrl = `https://overpass-api.de/api/interpreter?data=${encodeURIComponent(
          overpassQuery
        )}`;
        const opRes = await safeFetchPublicUrl(opUrl, {
          timeoutMs: 6500,
          headers: {
            "User-Agent": "BMS-SEO-Portal/1.3 (local-seo-enrichment)",
            Accept: "application/json",
          },
        });
        if (opRes.ok) {
          const opData = (await opRes.json()) as {
            elements?: Array<{ tags?: Record<string, string> }>;
          };
          const signals = parseOverpassElements(opData.elements, [
            baseResult.city || "",
            baseResult.locality || "",
          ]);
          baseResult.nearbyNeighborhoods = signals.nearbyNeighborhoods;
          baseResult.nearbyLandmarks = signals.nearbyLandmarks;
          baseResult.majorRoads = signals.majorRoads;
          baseResult.transitStops = signals.transitStops;
        }
      } catch {
        // Non-fatal: keep geocoded City/State/Locality/ZIP even if Overpass times out
      }
    }
  } catch (err) {
    baseResult.errorNote =
      err instanceof Error ? err.message : "OpenStreetMap lookup unavailable";
  }

  if (OSM_CACHE.size >= MAX_OSM_CACHE) {
    const oldest = OSM_CACHE.keys().next().value;
    if (oldest) OSM_CACHE.delete(oldest);
  }
  OSM_CACHE.set(cacheKey, { expiresAt: Date.now() + 24 * 60 * 60_000, data: baseResult });
  return baseResult;
}
