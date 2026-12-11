import assert from "node:assert/strict";
import test from "node:test";
import {
  ADMIN_FULL_PERMISSIONS,
  clampPageSize,
  computeHistoryMinDate,
  isIpAllowedByCidrs,
  maskUrlForDisplay,
  resolveEffectivePermissions,
} from "./rbac";

test("resolveEffectivePermissions grants full access to admin and merges group + overrides for employees", () => {
  const adminPerms = resolveEffectivePermissions("admin", { canExport: false }, { maskUrls: true });
  assert.deepEqual(adminPerms, ADMIN_FULL_PERMISSIONS);

  const empPerms = resolveEffectivePermissions(
    "employee",
    {
      canExport: false,
      canBulkCopy: false,
      maxPageSize: 50,
      historyDaysLimit: 30,
      maskUrls: true,
      canViewOutreach: false,
    },
    {
      canExport: true,
      historyDaysLimit: 7,
      canViewOutreach: true,
    }
  );
  assert.equal(empPerms.canExport, true);
  assert.equal(empPerms.canBulkCopy, false);
  assert.equal(empPerms.maskUrls, true);
  assert.equal(empPerms.maxPageSize, 50);
  assert.equal(empPerms.historyDaysLimit, 7);
  assert.equal(empPerms.canViewOutreach, true);
  assert.equal(empPerms.canViewManage, true);
  assert.equal(empPerms.canViewBacklinks, true);
  assert.equal(empPerms.canViewContent, true);
  assert.equal(empPerms.canViewProjectSecrets, false);
  assert.equal(empPerms.canViewAgent, false);
  assert.equal(empPerms.canViewAccount, true);
  assert.equal(adminPerms.canViewAgent, true);
  assert.equal(adminPerms.canViewProjectSecrets, true);
});

test("clampPageSize enforces group cap cleanly", () => {
  assert.equal(clampPageSize(1000, 50), 50);
  assert.equal(clampPageSize(25, 50), 25);
  assert.equal(clampPageSize(200, 25), 25);
});

test("maskUrlForDisplay hides full URL path while preserving domain and tail", () => {
  const masked = maskUrlForDisplay("https://medium.com/@author/my-secret-backlink-post-9a2f");
  assert.equal(masked, "https://medium.com/••••9a2f");
});

test("computeHistoryMinDate returns inclusive start date for day limit", () => {
  assert.equal(computeHistoryMinDate("2026-12-06", 0), null);
  assert.equal(computeHistoryMinDate("2026-12-06", 1), "2026-12-06");
  assert.equal(computeHistoryMinDate("2026-12-06", 7), "2026-11-30");
});

test("isIpAllowedByCidrs matches IPv4 CIDR ranges, exact IPs, and mapped loopback", () => {
  assert.equal(isIpAllowedByCidrs("192.168.1.45", null), true);
  assert.equal(isIpAllowedByCidrs("192.168.1.45", "192.168.1.0/24"), true);
  assert.equal(isIpAllowedByCidrs("192.168.2.45", "192.168.1.0/24"), false);
  assert.equal(isIpAllowedByCidrs("::ffff:10.0.5.12", "10.0.0.0/8, 172.16.0.10"), true);
  assert.equal(isIpAllowedByCidrs("::1", "127.0.0.1"), true);
});
