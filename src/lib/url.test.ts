import assert from "node:assert/strict";
import test from "node:test";
import {
  decodeHtmlEntities,
  extractDomain,
  isSitemapOrFeedUrl,
  normalizeAndHashUrl,
  normalizeProjectDomain,
  normalizeUrl,
  resolveTargetUrlForProject,
} from "./url";

test("normalizeUrl lowercases scheme/host, strips trailing slashes and fragment, preserves query", () => {
  const a = normalizeUrl("  HTTPS://WWW.ZBC.COM/post/123/?ref=seo#top  ");
  const b = normalizeUrl("https://www.zbc.com/post/123?ref=seo");
  assert.equal(a, "https://www.zbc.com/post/123?ref=seo");
  assert.equal(a, b);
});

test("normalizeAndHashUrl produces identical hash and strips www for backlinkDomain", () => {
  const r1 = normalizeAndHashUrl("https://www.zbc.com/article/");
  const r2 = normalizeAndHashUrl("HTTPS://WWW.ZBC.COM/article");
  assert.equal(r1.hash, r2.hash);
  assert.equal(r1.domain, "zbc.com");
  assert.equal(extractDomain("https://blog.zbc.com/p/1"), "blog.zbc.com");
});

test("normalizeProjectDomain strips scheme, www, and path", () => {
  assert.equal(normalizeProjectDomain("https://www.Example.COM/home"), "example.com");
  assert.equal(normalizeProjectDomain("sub.domain.io"), "sub.domain.io");
});

test("resolveTargetUrlForProject expands relative paths and enforces project domain", () => {
  const rel = resolveTargetUrlForProject("/pricing/", "acme.com");
  assert.equal(rel.normalizedUrl, "https://acme.com/pricing");

  const sub = resolveTargetUrlForProject("https://blog.acme.com/post", "acme.com");
  assert.equal(sub.domain, "blog.acme.com");

  assert.throws(
    () => resolveTargetUrlForProject("https://other.com/page", "acme.com"),
    /must match Project link/
  );
  const ext = resolveTargetUrlForProject("https://other.com/page", "acme.com", true);
  assert.equal(ext.domain, "other.com");
});

test("decodeHtmlEntities performs single-pass decode without double-unescaping", () => {
  assert.equal(decodeHtmlEntities("&amp;lt;script&amp;gt;"), "&lt;script&gt;");
  assert.equal(decodeHtmlEntities("A &amp; B &quot;C&quot;"), 'A & B "C"');
});

test("isSitemapOrFeedUrl blocks sitemap XML/GZ/feed files while allowing real web pages", () => {
  assert.equal(isSitemapOrFeedUrl("https://zelmu.com/sitemap.xml"), true);
  assert.equal(isSitemapOrFeedUrl("https://zelmu.com/sitemaps/products-1.xml.gz"), true);
  assert.equal(isSitemapOrFeedUrl("https://zelmu.com/wp-sitemap-posts-post-1.xml"), true);
  assert.equal(isSitemapOrFeedUrl("https://zelmu.com/feed/"), true);
  assert.equal(isSitemapOrFeedUrl("https://zelmu.com/"), false);
  assert.equal(isSitemapOrFeedUrl("https://zelmu.com/docs"), false);
  assert.equal(isSitemapOrFeedUrl("https://zelmu.com/blogs"), false);
});
