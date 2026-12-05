import assert from "node:assert/strict";
import test from "node:test";
import {
  countWorkingDaysMonFri,
  getTargetPeriodWindows,
  resolveDatePresetRange,
} from "./dates";

test("countWorkingDaysMonFri counts only Monday through Friday", () => {
  // 2026-12-01 (Tue) .. 2026-12-07 (Mon) -> Tue,Wed,Thu,Fri,Mon = 5 working days
  assert.equal(countWorkingDaysMonFri("2026-12-01", "2026-12-07"), 5);
  // 2026-12-05 (Sat) .. 2026-12-06 (Sun) -> 0 working days
  assert.equal(countWorkingDaysMonFri("2026-12-05", "2026-12-06"), 0);
  // Full Dec 2026: 31 days -> 23 Mon-Fri working days
  assert.equal(countWorkingDaysMonFri("2026-12-01", "2026-12-31"), 23);
});

test("getTargetPeriodWindows sets weekly=5 and counts actual Mon-Fri days for 1/3/6 months", () => {
  const win = getTargetPeriodWindows("2026-12-05");
  assert.equal(win.weekly.workingDays, 5);
  assert.equal(win.monthly.workingDays, 23);
  assert.equal(win.threeMonth.start, "2026-10-01");
  assert.equal(win.threeMonth.end, "2026-12-31");
  assert.equal(
    win.threeMonth.workingDays,
    countWorkingDaysMonFri("2026-10-01", "2026-12-31")
  );
  assert.equal(win.sixMonth.start, "2026-07-01");
  assert.equal(
    win.sixMonth.workingDays,
    countWorkingDaysMonFri("2026-07-01", "2026-12-31")
  );
});

test("resolveDatePresetRange computes equal-length previous period for comparison", () => {
  const res = resolveDatePresetRange({
    preset: "custom",
    startDate: "2026-12-01",
    endDate: "2026-12-05",
  });
  assert.equal(res.startDate, "2026-12-01");
  assert.equal(res.endDate, "2026-12-05");
  assert.equal(res.prevStartDate, "2026-11-26");
  assert.equal(res.prevEndDate, "2026-11-30");
});
