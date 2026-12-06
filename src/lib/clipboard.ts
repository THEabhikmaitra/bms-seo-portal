export interface CopyableBacklinkRow {
  publishDate: string;
  projectName: string;
  types?: Array<{ name: string }>;
  backlinkTypeName: string;
  targetUrl: string;
  publishedUrl: string;
  backlinkDomain: string;
  employeeDisplayName?: string | null;
  httpStatus?: number | null;
  qaStatus?: string | null;
}

/**
 * Prevents soft keyboards from auto-opening on touch phones/narrow viewports
 * while keeping fast keyboard-driven focus transitions on desktop.
 */
export function shouldAutoFocusInput(): boolean {
  if (typeof window === "undefined") return false;
  if (window.matchMedia?.("(pointer: coarse)")?.matches) return false;
  if (window.innerWidth < 768) return false;
  return true;
}

export async function readClipboardText(): Promise<string | null> {
  if (typeof navigator === "undefined" || !navigator.clipboard?.readText) {
    return null;
  }
  try {
    return await navigator.clipboard.readText();
  } catch {
    return null;
  }
}

export async function copyTextToClipboard(text: string): Promise<boolean> {
  if (typeof navigator !== "undefined" && navigator.clipboard?.writeText) {
    try {
      await navigator.clipboard.writeText(text);
      return true;
    } catch {
      // Fall through to execCommand copy for LAN HTTP contexts
    }
  }
  if (typeof document === "undefined") return false;
  try {
    const ta = document.createElement("textarea");
    ta.value = text;
    ta.setAttribute("readonly", "");
    ta.style.position = "fixed";
    ta.style.left = "-9999px";
    document.body.appendChild(ta);
    ta.select();
    const ok = document.execCommand("copy");
    document.body.removeChild(ta);
    return ok;
  } catch {
    return false;
  }
}

function sanitizeCell(val: string | number | null | undefined): string {
  if (val === null || val === undefined) return "";
  return String(val).replace(/[\t\r\n]+/g, " ").trim();
}

export function formatBacklinkRowsForCopy(
  rows: CopyableBacklinkRow[],
  options?: { includeHeader?: boolean; includeEmployee?: boolean }
): string {
  if (rows.length === 0) return "";
  const includeEmployee = options?.includeEmployee ?? false;
  const includeHeader = options?.includeHeader ?? rows.length > 1;

  const lines: string[] = [];
  if (includeHeader) {
    const header = [
      "Publish Date",
      "Project",
      ...(includeEmployee ? ["Employee"] : []),
      "Type",
      "Target URL",
      "Published URL",
      "Domain",
      "HTTP Status",
      "QA Status",
    ];
    lines.push(header.join("\t"));
  }

  for (const r of rows) {
    const typeLabel =
      r.types && r.types.length > 0
        ? r.types.map((t) => t.name).join(", ")
        : r.backlinkTypeName;
    const cells = [
      r.publishDate,
      r.projectName,
      ...(includeEmployee ? [r.employeeDisplayName || ""] : []),
      typeLabel,
      r.targetUrl,
      r.publishedUrl,
      r.backlinkDomain,
      r.httpStatus ?? "",
      r.qaStatus || "pending",
    ].map(sanitizeCell);
    lines.push(cells.join("\t"));
  }

  return lines.join("\n");
}
