import type { AuditFinding } from '@/types';

/** No restriction from this filter (the default). */
export const SCOPE_ANY = 'any';
/** Every finding of this kind (e.g. all departments), and nothing else. */
export const SCOPE_ALL = 'all';

export type ReportScope = {
  department: string;
  district: string;
  branch: string;
};

export const DEFAULT_REPORT_SCOPE: ReportScope = {
  department: SCOPE_ANY,
  district: SCOPE_ANY,
  branch: SCOPE_ANY,
};

export type ScopeLookups = {
  departmentNames: Set<string>;
  districtNames: Set<string>;
  branchNames: Set<string>;
  districtByBranch: Map<string, string>;
};

type ScopedFinding = Pick<AuditFinding, 'branch' | 'department' | 'district' | 'branchOrDepartment'>;

// Older findings only carry the combined label, so fall back to it.
const departmentOf = (f: ScopedFinding, l: ScopeLookups) =>
  f.department || (l.departmentNames.has(f.branchOrDepartment) ? f.branchOrDepartment : null);

const branchOf = (f: ScopedFinding, l: ScopeLookups) =>
  f.branch || (l.branchNames.has(f.branchOrDepartment) ? f.branchOrDepartment : null);

// A branch finding belongs to its branch's district even when the column was left empty.
const districtOf = (f: ScopedFinding, l: ScopeLookups) => {
  if (f.district) return f.district;
  if (l.districtNames.has(f.branchOrDepartment)) return f.branchOrDepartment;
  const branch = branchOf(f, l);
  return (branch && l.districtByBranch.get(branch)) || null;
};

const matches = (value: string | null, selected: string) =>
  selected === SCOPE_ANY || (selected === SCOPE_ALL ? !!value : value === selected);

/**
 * Filters are combined with AND: "All Departments" with the other two left at
 * "No filter" keeps department findings only and drops branch / district ones.
 */
export function matchesReportScope(f: ScopedFinding, scope: ReportScope, lookups: ScopeLookups): boolean {
  return matches(departmentOf(f, lookups), scope.department)
    && matches(districtOf(f, lookups), scope.district)
    && matches(branchOf(f, lookups), scope.branch);
}

export type UnitKind = 'Branch' | 'District' | 'Department';

/** Which kind of unit a finding was raised against; the most specific one wins. */
export function unitKindOf(f: ScopedFinding, lookups: ScopeLookups): UnitKind | null {
  if (branchOf(f, lookups)) return 'Branch';
  if (departmentOf(f, lookups)) return 'Department';
  if (districtOf(f, lookups)) return 'District';
  return null;
}

/** Column wording for a table: the unit kind when every row shares one, otherwise a generic label. */
export function unitColumnLabels(findings: ScopedFinding[], lookups: ScopeLookups) {
  const kinds = new Set(findings.map(f => unitKindOf(f, lookups)));
  const kind = kinds.size === 1 ? [...kinds][0] : null;
  if (!kind) return { name: 'Name of Auditee', response: 'Auditee Response' };
  return { name: `Name of ${kind}`, response: `${kind} Response` };
}

export function describeReportScope(scope: ReportScope): string[] {
  const part = (label: string, plural: string, value: string) =>
    value === SCOPE_ANY ? null : `${label}: ${value === SCOPE_ALL ? `All ${plural}` : value}`;
  return [
    part('Department', 'Departments', scope.department),
    part('District', 'Districts', scope.district),
    part('Branch', 'Branches', scope.branch),
  ].filter((p): p is string => !!p);
}
