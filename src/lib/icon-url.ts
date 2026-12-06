export function toProjectIconSrc(
  projectId: number,
  rawFaviconData: string | null | undefined,
  version?: Date | string | null
): string | null {
  if (!rawFaviconData) return null;
  if (rawFaviconData.startsWith("data:") || /^https?:\/\//i.test(rawFaviconData)) {
    const v =
      version && !Number.isNaN(new Date(version).getTime())
        ? `&v=${new Date(version).getTime()}`
        : "";
    return `/api/icon?type=project&id=${projectId}${v}`;
  }
  return rawFaviconData;
}

export function toDomainIconSrc(
  domain: string,
  rawFaviconData: string | null | undefined
): string | null {
  if (!rawFaviconData) return null;
  if (rawFaviconData.startsWith("data:") || /^https?:\/\//i.test(rawFaviconData)) {
    return `/api/icon?type=domain&domain=${encodeURIComponent(domain)}`;
  }
  return rawFaviconData;
}
