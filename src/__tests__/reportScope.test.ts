import { DEFAULT_REPORT_SCOPE, describeReportScope, matchesReportScope, unitColumnLabels, type ReportScope } from '@/lib/reportScope';

const lookups = {
  departmentNames: new Set(['Finance', 'IT']),
  districtNames: new Set(['Central District', 'East District']),
  branchNames: new Set(['Main Street Branch', 'Harbor Branch']),
  districtByBranch: new Map([['Main Street Branch', 'Central District'], ['Harbor Branch', 'East District']]),
};

const finding = (f: { branch?: string; department?: string; district?: string; branchOrDepartment?: string }) => ({
  branch: f.branch ?? null,
  department: f.department ?? null,
  district: f.district ?? null,
  branchOrDepartment: f.branchOrDepartment ?? [f.branch, f.department, f.district].filter(Boolean).join(' - '),
});

const finance = finding({ department: 'Finance' });
const itDept = finding({ department: 'IT' });
const mainStreet = finding({ branch: 'Main Street Branch', district: 'Central District' });
const harbor = finding({ branch: 'Harbor Branch' }); // district column left empty
const eastOffice = finding({ district: 'East District' });
const legacyDept = finding({ branchOrDepartment: 'IT' });
const all = [finance, itDept, mainStreet, harbor, eastOffice, legacyDept];

const run = (scope: Partial<ReportScope>) =>
  all.filter(f => matchesReportScope(f, { ...DEFAULT_REPORT_SCOPE, ...scope }, lookups));

describe('matchesReportScope', () => {
  it('shows everything by default', () => {
    expect(run({})).toEqual(all);
  });

  it('"All Departments" keeps only department findings', () => {
    expect(run({ department: 'all' })).toEqual([finance, itDept, legacyDept]);
  });

  it('a specific department hides every other unit', () => {
    expect(run({ department: 'IT' })).toEqual([itDept, legacyDept]);
  });

  it('"All Branches" keeps only branch findings', () => {
    expect(run({ branch: 'all' })).toEqual([mainStreet, harbor]);
  });

  it('a district includes its branches, resolving missing districts from the branch', () => {
    expect(run({ district: 'East District' })).toEqual([harbor, eastOffice]);
  });

  it('"All Districts" with "All Branches" keeps only branch findings that sit in a district', () => {
    expect(run({ district: 'all', branch: 'all' })).toEqual([mainStreet, harbor]);
  });

  it('combines filters with AND', () => {
    expect(run({ department: 'all', branch: 'all' })).toEqual([]);
  });
});

describe('describeReportScope', () => {
  it('lists only the applied filters', () => {
    expect(describeReportScope(DEFAULT_REPORT_SCOPE)).toEqual([]);
    expect(describeReportScope({ department: 'all', district: 'any', branch: 'Harbor Branch' }))
      .toEqual(['Department: All Departments', 'Branch: Harbor Branch']);
  });
});

describe('unitColumnLabels', () => {
  it('names the column after the unit kind shared by every row', () => {
    expect(unitColumnLabels([finance, legacyDept], lookups)).toEqual({ name: 'Name of Department', response: 'Department Response' });
    expect(unitColumnLabels([mainStreet, harbor], lookups)).toEqual({ name: 'Name of Branch', response: 'Branch Response' });
    expect(unitColumnLabels([eastOffice], lookups)).toEqual({ name: 'Name of District', response: 'District Response' });
  });

  it('falls back to a generic label when a table mixes units', () => {
    expect(unitColumnLabels([finance, mainStreet], lookups)).toEqual({ name: 'Name of Auditee', response: 'Auditee Response' });
  });
});
