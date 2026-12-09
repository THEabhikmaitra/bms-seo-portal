import { promises as dns } from "node:dns";

export interface DomainMailHealth {
  domain: string;
  mxOk: boolean;
  spfOk: boolean;
  dmarcOk: boolean;
}

export interface RecipientMxResult {
  valid: boolean;
  reason: string | null;
}

function withTimeout<T>(promise: Promise<T>, ms = 4500): Promise<T> {
  return new Promise<T>((resolve, reject) => {
    const timer = setTimeout(() => reject(new Error("DNS timeout")), ms);
    promise
      .then((v) => {
        clearTimeout(timer);
        resolve(v);
      })
      .catch((e) => {
        clearTimeout(timer);
        reject(e);
      });
  });
}

export function extractDomainFromEmail(email: string): string {
  const parts = email.trim().toLowerCase().split("@");
  return parts.length === 2 ? parts[1] : "";
}

export function parseSpfPresent(txtRecords: string[][]): boolean {
  return txtRecords.some((chunks) =>
    chunks.join("").toLowerCase().includes("v=spf1")
  );
}

export function parseDmarcPresent(txtRecords: string[][]): boolean {
  return txtRecords.some((chunks) =>
    chunks.join("").toLowerCase().includes("v=dmarc1")
  );
}

export async function verifyRecipientEmailDomain(
  email: string
): Promise<RecipientMxResult> {
  const domain = extractDomainFromEmail(email);
  if (!domain || !domain.includes(".")) {
    return { valid: false, reason: "Invalid email domain." };
  }

  try {
    const mx = await withTimeout(dns.resolveMx(domain), 4000);
    if (Array.isArray(mx) && mx.some((r) => Boolean(r.exchange))) {
      return { valid: true, reason: null };
    }
    return { valid: false, reason: `${domain} has no mail server (MX).` };
  } catch (err) {
    const code = (err as { code?: string })?.code;
    if (code === "ENOTFOUND" || code === "ENODATA") {
      return { valid: false, reason: `${domain} cannot receive emails.` };
    }
    // Transient DNS timeout should not hard-block offline/restricted environments
    return { valid: true, reason: null };
  }
}

export async function checkSenderDomainHealth(
  email: string
): Promise<DomainMailHealth> {
  const domain = extractDomainFromEmail(email);
  if (!domain) {
    return { domain: "", mxOk: false, spfOk: false, dmarcOk: false };
  }

  const [mxRes, txtRes, dmarcRes] = await Promise.allSettled([
    withTimeout(dns.resolveMx(domain), 3500),
    withTimeout(dns.resolveTxt(domain), 3500),
    withTimeout(dns.resolveTxt(`_dmarc.${domain}`), 3500),
  ]);

  const mxOk =
    mxRes.status === "fulfilled" &&
    Array.isArray(mxRes.value) &&
    mxRes.value.length > 0;
  const spfOk =
    txtRes.status === "fulfilled" && parseSpfPresent(txtRes.value);
  const dmarcOk =
    dmarcRes.status === "fulfilled" && parseDmarcPresent(dmarcRes.value);

  return { domain, mxOk, spfOk, dmarcOk };
}
