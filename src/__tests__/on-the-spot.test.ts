const prismaMock: any = {
  auditFinding: { findFirst: jest.fn(), findUnique: jest.fn(), update: jest.fn(), create: jest.fn() },
  auditHierarchyNode: { findMany: jest.fn(), count: jest.fn() },
  branch: { findMany: jest.fn() },
  department: { findMany: jest.fn() },
  district: { findMany: jest.fn() },
  riskLevel: { findMany: jest.fn() },
  findingStatus: { findMany: jest.fn() },
  user: { findMany: jest.fn() },
  notification: { createMany: jest.fn() },
  $transaction: jest.fn((ops: Promise<any>[]) => Promise.all(ops)),
};
const secureMock: any = { finding: { findMany: jest.fn() } };

jest.mock('@/lib/prisma', () => ({ prisma: prismaMock }));
jest.mock('@/lib/securePrisma', () => ({ securePrisma: secureMock }));
jest.mock('@/lib/serverAuth');
jest.mock('@/lib/securityLogger', () => ({ logSecurityEvent: jest.fn() }));
jest.mock('next/cache', () => ({ revalidatePath: jest.fn() }));
jest.mock('@/app/actions/settings', () => ({ ensureFollowUpStatuses: jest.fn().mockResolvedValue([]) }));

import { getAuditeeViewData } from '@/app/actions/auditee-view';
import { respondToFinding, submitFindings, updateFinding } from '@/app/actions/findings';
import { getUserFromCookiesServer } from '@/lib/serverAuth';
import { ON_THE_SPOT_LABEL } from '@/lib/onTheSpot';

const mockUser = getUserFromCookiesServer as jest.Mock;
const asRole = (permissions: string[]) =>
  mockUser.mockResolvedValue({ id: 'u1', email: 'u@test.com', fullName: 'Test User', role: { name: 'Custom', permissions } });

const ALL_ACTIONS = ['auditee_view_normal', 'auditee_view_edit_finding', 'auditee_view_change_status', 'auditee_view_add_progress', 'auditee_view_follow_up', 'auditee_view_auditee_response'];
const onTheSpotFinding = { id: 'F1', auditorId: 'u1', isOnTheSpot: true, status: ON_THE_SPOT_LABEL };

const baseFinding = {
  title: 'Cash count',
  details: 'Vault cash was not dual-controlled at opening.',
  riskLevel: 'High',
  branch: 'Main Street Branch',
  teamLeader: 'Lead',
  teamMembers: ['Member'],
};

beforeEach(() => {
  jest.clearAllMocks();
  prismaMock.auditHierarchyNode.findMany.mockResolvedValue([]);
  prismaMock.auditHierarchyNode.count.mockResolvedValue(0);
  for (const m of ['branch', 'department', 'district', 'riskLevel', 'findingStatus']) prismaMock[m].findMany.mockResolvedValue([]);
  prismaMock.auditFinding.create.mockImplementation(async ({ data }: any) => ({ id: `id-${Math.random()}`, ...data }));
  prismaMock.auditFinding.update.mockResolvedValue({});
  prismaMock.user.findMany.mockResolvedValue([{ id: 'auditee-1' }]);
  secureMock.finding.findMany.mockResolvedValue([]);
});

describe('logging an On the Spot finding', () => {
  beforeEach(() => asRole(['findings_new_access']));

  it('stores it closed with the On the Spot status and notifies no auditee', async () => {
    const result = await submitFindings({ hierarchyNodeId: 'N1', findings: [{ ...baseFinding, isOnTheSpot: true }] });

    expect(result.success).toBe(true);
    expect(prismaMock.auditFinding.create.mock.calls[0][0].data).toMatchObject({
      isOnTheSpot: true,
      status: ON_THE_SPOT_LABEL,
      followUpStatus: ON_THE_SPOT_LABEL,
      auditeeAgreement: 'Not Applicable',
      isClosed: true,
      mitigationDueDate: null,
    });
    expect(prismaMock.notification.createMany).not.toHaveBeenCalled();
  });

  it('keeps regular findings on the existing workflow, also when mixed in one submission', async () => {
    await submitFindings({ hierarchyNodeId: 'N1', findings: [{ ...baseFinding }, { ...baseFinding, isOnTheSpot: true }] });

    const [regular, spot] = prismaMock.auditFinding.create.mock.calls.map((c: any) => c[0].data);
    expect(regular).toMatchObject({ status: 'Open', auditeeAgreement: 'Pending' });
    expect(regular.isOnTheSpot).toBeUndefined();
    expect(spot.isOnTheSpot).toBe(true);
    expect(prismaMock.notification.createMany).toHaveBeenCalledTimes(1);
  });

  it('does not require the narrative, cause, effect or recommendation', async () => {
    const { details, ...withoutDetails } = baseFinding;

    const spot = await submitFindings({ hierarchyNodeId: 'N1', findings: [{ ...withoutDetails, isOnTheSpot: true }] });
    expect(spot.success).toBe(true);
    expect(prismaMock.auditFinding.create.mock.calls[0][0].data).toMatchObject({ details: '', recommendation: '' });

    const regular = await submitFindings({ hierarchyNodeId: 'N1', findings: [{ ...baseFinding, details: '' }] });
    expect(regular.success).toBe(false);
  });

  it('stores the recorded rectification date, falling back to the finding date', async () => {
    const findingDate = new Date('2026-10-01T00:00:00Z');
    const rectificationDate = new Date('2026-10-03T00:00:00Z');

    await submitFindings({ hierarchyNodeId: 'N1', findings: [{ ...baseFinding, isOnTheSpot: true, findingDate, rectificationDate }] });
    await submitFindings({ hierarchyNodeId: 'N1', findings: [{ ...baseFinding, isOnTheSpot: true, findingDate }] });

    const [recorded, fallback] = prismaMock.auditFinding.create.mock.calls.map((c: any) => c[0].data);
    expect(recorded.rectificationDate).toEqual(rectificationDate);
    expect(fallback.rectificationDate).toEqual(findingDate);
  });

  it('rejects a rectification date in the future or before the finding date', async () => {
    const findingDate = new Date('2026-10-05T00:00:00Z');
    const future = await submitFindings({ hierarchyNodeId: 'N1', findings: [{ ...baseFinding, isOnTheSpot: true, rectificationDate: new Date(Date.now() + 86_400_000) }] });
    const early = await submitFindings({ hierarchyNodeId: 'N1', findings: [{ ...baseFinding, isOnTheSpot: true, findingDate, rectificationDate: new Date('2026-10-01T00:00:00Z') }] });

    expect(future.success).toBe(false);
    expect(early.success).toBe(false);
    expect(prismaMock.auditFinding.create).not.toHaveBeenCalled();
  });
});

describe('Auditee View excludes On the Spot findings', () => {
  it('asks only for findings that need follow-up (server side, not just hidden in the UI)', async () => {
    asRole(['auditee_view_normal']);
    await getAuditeeViewData();
    expect(secureMock.finding.findMany.mock.calls[0][0].where).toEqual({ isOnTheSpot: false });
  });
});

describe('On the Spot findings take no workflow updates', () => {
  beforeEach(() => {
    asRole(ALL_ACTIONS);
    prismaMock.auditFinding.findFirst.mockResolvedValue(onTheSpotFinding);
    prismaMock.auditFinding.findUnique.mockResolvedValue(onTheSpotFinding);
  });

  it.each([
    ['status', { status: 'Open' }],
    ['progress', { progressUpdates: [{ note: 'x' }] }],
    ['follow_up', { followUpStatus: 'Rectified', isClosed: false }],
  ] as const)('rejects the %s intent', async (intent, data) => {
    const result = await updateFinding('F1', data, intent);
    expect(result.success).toBe(false);
    expect(prismaMock.auditFinding.update).not.toHaveBeenCalled();
  });

  it('accepts corrections to the recorded details but drops workflow fields', async () => {
    const result = await updateFinding('F1', { details: 'Corrected narrative', status: 'Open', followUpStatus: 'Pending', isOnTheSpot: false }, 'edit');
    expect(result.success).toBe(true);
    const data = prismaMock.auditFinding.update.mock.calls[0][0].data;
    expect(data.details).toBe('Corrected narrative');
    expect(data).not.toHaveProperty('status');
    expect(data).not.toHaveProperty('followUpStatus');
    expect(data).not.toHaveProperty('isOnTheSpot');
  });

  it('rejects an auditee response', async () => {
    const result = await respondToFinding('F1', { agreement: 'Agreed', response: 'ok' });
    expect(result.success).toBe(false);
    expect(prismaMock.auditFinding.update).not.toHaveBeenCalled();
  });
});

describe('regular findings', () => {
  it('cannot be turned into On the Spot after creation', async () => {
    asRole(ALL_ACTIONS);
    prismaMock.auditFinding.findFirst.mockResolvedValue({ id: 'F2', isOnTheSpot: false });
    await updateFinding('F2', { title: 'x', isOnTheSpot: true }, 'edit');
    expect(prismaMock.auditFinding.update.mock.calls[0][0].data).not.toHaveProperty('isOnTheSpot');
  });
});
