import assert from "node:assert/strict";
import test from "node:test";
import { inferBacklinkTypeIds } from "./backlink-type-infer";
import type { BacklinkTypeItem, DomainMappingItem } from "./types";

const TYPES: BacklinkTypeItem[] = [
  { id: 1, name: "Guest Post", color: "emerald", isActive: true },
  { id: 2, name: "Profile", color: "blue", isActive: true },
  { id: 3, name: "Web 2.0", color: "violet", isActive: true },
  { id: 4, name: "Directory", color: "amber", isActive: true },
  { id: 5, name: "Forum", color: "cyan", isActive: true },
  { id: 6, name: "Social Bookmark", color: "pink", isActive: true },
  { id: 7, name: "Article", color: "indigo", isActive: true },
  { id: 8, name: "Comment", color: "slate", isActive: true },
  { id: 9, name: "Press Release", color: "rose", isActive: true },
  { id: 10, name: "PDF Share", color: "orange", isActive: true },
  { id: 11, name: "Q&A", color: "teal", isActive: true },
  { id: 12, name: "Classified", color: "lime", isActive: true },
];

const MAPPINGS: DomainMappingItem[] = [
  {
    domain: "partnerblog.example",
    backlinkTypeId: 1,
    typeIds: [1],
    siteName: "Partner Blog",
    faviconData: null,
  },
  {
    domain: "niche.directory.org",
    backlinkTypeId: 4,
    typeIds: [4, 2],
    siteName: "Niche Dir",
    faviconData: null,
  },
];

test("inferBacklinkTypeIds prioritizes BMS domainMappings for agency domains and subdomains", () => {
  assert.deepEqual(
    inferBacklinkTypeIds("https://www.partnerblog.example/seo-tips", TYPES, MAPPINGS),
    [1]
  );
  assert.deepEqual(
    inferBacklinkTypeIds("sub.niche.directory.org/company/zelmu", TYPES, MAPPINGS),
    [4, 2]
  );
});

test("inferBacklinkTypeIds lets unmistakable structural URL cues win over domain mappings", () => {
  assert.deepEqual(
    inferBacklinkTypeIds(
      "https://partnerblog.example/seo-tips#comment-412",
      TYPES,
      MAPPINGS
    ),
    [8]
  );
  assert.deepEqual(
    inferBacklinkTypeIds(
      "https://partnerblog.example/media/checklist.pdf",
      TYPES,
      MAPPINGS
    ),
    [10]
  );
  assert.deepEqual(
    inferBacklinkTypeIds(
      "https://www.quora.com/profile/Zelmu-Team",
      TYPES,
      MAPPINGS
    ),
    [2]
  );
});

test("inferBacklinkTypeIds distinguishes profile handles vs articles and detects common SEO platforms", () => {
  assert.deepEqual(
    inferBacklinkTypeIds("https://medium.com/@zelmu", TYPES, MAPPINGS),
    [2]
  );
  assert.deepEqual(
    inferBacklinkTypeIds("https://medium.com/@zelmu/how-seo-works-991a", TYPES, MAPPINGS),
    [7]
  );
  assert.deepEqual(
    inferBacklinkTypeIds("https://zelmu.blogspot.com/2026/12/post.html", TYPES, MAPPINGS),
    [3]
  );
  assert.deepEqual(
    inferBacklinkTypeIds("https://www.quora.com/What-is-SEO/answer/Zelmu", TYPES, MAPPINGS),
    [11]
  );
  assert.deepEqual(
    inferBacklinkTypeIds("https://www.reddit.com/r/SEO/comments/abc/guide/", TYPES, MAPPINGS),
    [5]
  );
  assert.deepEqual(
    inferBacklinkTypeIds("https://www.pinterest.com/pin/123456789/", TYPES, MAPPINGS),
    [6]
  );
  assert.deepEqual(
    inferBacklinkTypeIds("https://www.prnewswire.com/news-releases/launch-123.html", TYPES, MAPPINGS),
    [9]
  );
  assert.deepEqual(
    inferBacklinkTypeIds("https://kolkata.locanto.in/ID_12345/Services.html", TYPES, MAPPINGS),
    [12]
  );
  assert.deepEqual(
    inferBacklinkTypeIds("https://www.justdial.com/Kolkata/Zelmu-Services", TYPES, MAPPINGS),
    [4]
  );
  assert.deepEqual(
    inferBacklinkTypeIds("https://www.slideshare.net/zelmu/deck", TYPES, MAPPINGS),
    [10]
  );
});

test("inferBacklinkTypeIds returns null on incomplete or generic unrecognized URLs", () => {
  assert.equal(inferBacklinkTypeIds("", TYPES, MAPPINGS), null);
  assert.equal(inferBacklinkTypeIds("https://medium.c", TYPES, MAPPINGS), null);
  assert.equal(
    inferBacklinkTypeIds("https://brandnewcustomdomain.com/resources", TYPES, MAPPINGS),
    null
  );
});
