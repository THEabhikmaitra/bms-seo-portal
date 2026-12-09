import assert from "node:assert/strict";
import test from "node:test";
import { resolveScopedTargetRules, type TargetRuleRecord } from "./targets-rules";

const RULES: TargetRuleRecord[] = [
  {
    employeeId: null,
    projectId: null,
    backlinkTypeId: null,
    backlinkDomain: null,
    targetLinkId: null,
    dailyTarget: 15,
  },
  {
    employeeId: 2,
    projectId: null,
    backlinkTypeId: null,
    backlinkDomain: null,
    targetLinkId: null,
    dailyTarget: 25,
  },
  {
    employeeId: 2,
    projectId: 10,
    backlinkTypeId: null,
    backlinkDomain: null,
    targetLinkId: null,
    dailyTarget: 10,
  },
];

test("resolveScopedTargetRules falls back to global wildcard rule when user has no specific rule", () => {
  const res = resolveScopedTargetRules(RULES, { employeeId: 99 });
  assert.equal(res.dailyTarget, 15);
});

test("resolveScopedTargetRules prefers employee-specific rules over global wildcard", () => {
  const res = resolveScopedTargetRules(RULES, { employeeId: 2 });
  assert.equal(res.dailyTarget, 35);
});

test("resolveScopedTargetRules narrows to project-specific rule when projectId is set", () => {
  const res = resolveScopedTargetRules(RULES, { employeeId: 2, projectId: 10 });
  assert.equal(res.dailyTarget, 10);
});
