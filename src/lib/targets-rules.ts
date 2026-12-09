export interface TargetRuleRecord {
  employeeId: number | null;
  projectId: number | null;
  backlinkTypeId: number | null;
  backlinkDomain: string | null;
  targetLinkId: number | null;
  dailyTarget: number;
}

export interface TargetScopeCriteria {
  employeeId?: number | null;
  projectId?: number | null;
  backlinkTypeId?: number | null;
  domain?: string | null;
  targetLinkId?: number | null;
}

function refineByDim<T extends number | string>(
  list: TargetRuleRecord[],
  filterVal: T | null | undefined,
  getter: (r: TargetRuleRecord) => T | null
): TargetRuleRecord[] {
  if (!filterVal) return list;
  const exact = list.filter((r) => getter(r) === filterVal);
  return exact.length > 0 ? exact : list;
}

/**
 * Resolves applicable target rules and daily target sum for an optional
 * employee + scope filter, preferring explicit dimension rules over wildcards.
 */
export function resolveScopedTargetRules(
  rules: TargetRuleRecord[],
  scope: TargetScopeCriteria
): { selectedRules: TargetRuleRecord[]; dailyTarget: number } {
  const cleanDomain = scope.domain?.toLowerCase() ?? null;

  const filtered = rules.filter((r) => {
    if (
      scope.employeeId &&
      r.employeeId !== null &&
      r.employeeId !== scope.employeeId
    ) {
      return false;
    }
    if (
      scope.projectId &&
      r.projectId !== null &&
      r.projectId !== scope.projectId
    ) {
      return false;
    }
    if (
      scope.backlinkTypeId &&
      r.backlinkTypeId !== null &&
      r.backlinkTypeId !== scope.backlinkTypeId
    ) {
      return false;
    }
    if (
      cleanDomain &&
      r.backlinkDomain !== null &&
      r.backlinkDomain.toLowerCase() !== cleanDomain
    ) {
      return false;
    }
    if (
      scope.targetLinkId &&
      r.targetLinkId !== null &&
      r.targetLinkId !== scope.targetLinkId
    ) {
      return false;
    }
    return true;
  });

  let selected = refineByDim(filtered, scope.employeeId, (r) => r.employeeId);
  selected = refineByDim(selected, scope.projectId, (r) => r.projectId);
  selected = refineByDim(selected, scope.backlinkTypeId, (r) => r.backlinkTypeId);
  selected = refineByDim(
    selected,
    cleanDomain,
    (r) => r.backlinkDomain?.toLowerCase() ?? null
  );
  selected = refineByDim(selected, scope.targetLinkId, (r) => r.targetLinkId);

  const dailyTarget = selected.reduce((acc, r) => acc + r.dailyTarget, 0);
  return { selectedRules: selected, dailyTarget };
}
