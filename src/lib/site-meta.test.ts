import assert from "node:assert/strict";
import test from "node:test";
import { parseHeadMetadata } from "./site-meta";

test("parseHeadMetadata extracts og:site_name, title fallback, and resolved icon URLs", () => {
  const html = `
    <html>
      <head>
        <meta property="og:site_name" content="Acme &amp; Co" />
        <link rel="shortcut icon" href="/assets/logo.png" />
        <title>Ignored Title | Extra</title>
      </head>
    </html>
  `;
  const res = parseHeadMetadata(html, "https://acme.com/home");
  assert.equal(res.siteName, "Acme & Co");
  assert.equal(res.iconCandidates[0], "https://acme.com/assets/logo.png");
  assert.ok(res.iconCandidates.includes("https://acme.com/favicon.ico"));
});

test("parseHeadMetadata falls back to cleaned <title> when og:site_name missing", () => {
  const html = `<html><head><title>Globex Portal | Best SEO</title></head></html>`;
  const res = parseHeadMetadata(html, "https://globex.io");
  assert.equal(res.siteName, "Globex Portal");
  assert.equal(res.iconCandidates[0], "https://globex.io/favicon.ico");
});
