import assert from "node:assert/strict";
import test from "node:test";
import {
  extractDomainFromEmail,
  parseDmarcPresent,
  parseSpfPresent,
} from "./email-dns";

test("extractDomainFromEmail parses domain cleanly", () => {
  assert.equal(extractDomainFromEmail("Editor@Zelmu.COM "), "zelmu.com");
  assert.equal(extractDomainFromEmail("invalid"), "");
});

test("parseSpfPresent and parseDmarcPresent detect DNS TXT records", () => {
  assert.equal(
    parseSpfPresent([["v=spf1 include:_spf.google.com ~all"]]),
    true
  );
  assert.equal(parseSpfPresent([["google-site-verification=abc"]]), false);

  assert.equal(
    parseDmarcPresent([["v=DMARC1; p=quarantine; rua=mailto:dmarc@zelmu.com"]]),
    true
  );
  assert.equal(parseDmarcPresent([["v=DKIM1; k=rsa"]]), false);
});
