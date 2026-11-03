const prismaMock: any = {
  advisoryActivity: { findMany: jest.fn(), findUnique: jest.fn(), create: jest.fn(), update: jest.fn(), delete: jest.fn() },
};

jest.mock('@/lib/prisma', () => ({ prisma: prismaMock }));
jest.mock('@/lib/serverAuth');
jest.mock('@/lib/securityLogger', () => ({ logSecurityEvent: jest.fn() }));
jest.mock('next/cache', () => ({ revalidatePath: jest.fn() }));

import {
  deleteAdvisoryActivity,
  getAdvisoryActivityData,
  getAdvisoryReportData,
  saveAdvisoryActivity,
} from '@/app/actions/advisory';
import { getUserFromCookiesServer } from '@/lib/serverAuth';
import { normalizePermissions } from '@/lib/permissions';
import { parseTitleList } from '@/lib/hierarchy';

const mockUser = getUserFromCookiesServer as jest.Mock;
const asRole = (permissions: string[]) =>
  mockUser.mockResolvedValue({ id: 'u1', email: 'u@test.com', fullName: 'Test User', role: { name: 'Custom', permissions } });

const valid = {
  activityDate: '2026-09-30',
  findings: ['Absence of dual control of vault cash.', '  ', 'Fire extinguisher not refilled.'],
  recommendation: 'The branch should take immediate corrective action.',
  actionPlan: 'The branch acknowledged the recommendations.',
};

beforeEach(() => {
  jest.clearAllMocks();
  prismaMock.advisoryActivity.findMany.mockResolvedValue([]);
  prismaMock.advisoryActivity.create.mockResolvedValue({});
  prismaMock.advisoryActivity.update.mockResolvedValue({});
  prismaMock.advisoryActivity.delete.mockResolvedValue({});
});

describe('saveAdvisoryActivity', () => {
  beforeEach(() => asRole(['advisory_activities_access']));

  it('drops blank finding rows and records the author', async () => {
    expect(await saveAdvisoryActivity(valid)).toEqual({ success: true });
    const data = prismaMock.advisoryActivity.create.mock.calls[0][0].data;
    expect(data).toEqual({
      activityDate: new Date('2026-09-30'),
      recommendation: valid.recommendation,
      actionPlan: valid.actionPlan,
      findings: ['Absence of dual control of vault cash.', 'Fire extinguisher not refilled.'],
      createdById: 'u1',
    });
  });

  it('updates an existing activity when given an id', async () => {
    prismaMock.advisoryActivity.findUnique.mockResolvedValue({ id: 'A1' });
    expect(await saveAdvisoryActivity(valid, 'A1')).toEqual({ success: true });
    expect(prismaMock.advisoryActivity.update.mock.calls[0][0].where).toEqual({ id: 'A1' });
    expect(prismaMock.advisoryActivity.create).not.toHaveBeenCalled();
  });

  it.each([
    ['no findings', { findings: ['', ' '] }, 'Add at least one audit finding.'],
    ['no recommendation', { recommendation: '  ' }, 'Recommendation is required.'],
  ])('rejects an entry with %s', async (_label, override, error) => {
    expect(await saveAdvisoryActivity({ ...valid, ...override })).toEqual({ success: false, error });
    expect(prismaMock.advisoryActivity.create).not.toHaveBeenCalled();
  });
});

describe('permissions', () => {
  it('logging, deleting and the report each need their own permission', async () => {
    asRole(['reports_advisory_access']);
    await expect(saveAdvisoryActivity(valid)).rejects.toThrow();
    await expect(deleteAdvisoryActivity('A1')).rejects.toThrow();
    await expect(getAdvisoryActivityData()).rejects.toThrow();
    await expect(getAdvisoryReportData()).resolves.toBeDefined();

    asRole(['advisory_activities_access']);
    await expect(getAdvisoryReportData()).rejects.toThrow();
    await expect(getAdvisoryActivityData()).resolves.toBeDefined();
  });

  it('legacy write / report roles gain the new permissions', () => {
    expect(normalizePermissions(['audit_write'])).toContain('advisory_activities_access');
    expect(normalizePermissions(['reports_read'])).toContain('reports_advisory_access');
  });
});

describe('pasting findings from a report', () => {
  it('splits arrow-bulleted lines into separate findings', () => {
    expect(parseTitleList('➢ Absence of dual control of vault cash.\n➢ Fire extinguisher not refilled.'))
      .toEqual(['Absence of dual control of vault cash.', 'Fire extinguisher not refilled.']);
  });
});
