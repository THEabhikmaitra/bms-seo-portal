export function normalizeProjectGroup(raw: unknown): string | null {
  if (typeof raw !== "string") return null;
  const cleaned = raw.replace(/\s+/g, " ").trim().slice(0, 80);
  return cleaned || null;
}

export function parseProjectTags(raw: unknown): string[] {
  const items: string[] = [];
  if (Array.isArray(raw)) {
    for (const v of raw) {
      if (typeof v === "string") items.push(v);
    }
  } else if (typeof raw === "string") {
    for (const part of raw.split(/[,\n|;]/)) {
      items.push(part);
    }
  } else {
    return [];
  }

  const seen = new Set<string>();
  const out: string[] = [];
  for (const item of items) {
    const clean = item
      .trim()
      .replace(/^#+/, "")
      .replace(/\s+/g, " ")
      .trim()
      .slice(0, 32);
    if (!clean) continue;
    const key = clean.toLowerCase();
    if (seen.has(key)) continue;
    seen.add(key);
    out.push(clean);
    if (out.length >= 20) break;
  }
  return out;
}
