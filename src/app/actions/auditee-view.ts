'use server';

import { prisma } from '@/lib/prisma';
import { securePrisma } from '@/lib/securePrisma';
import { authorizeAction, describeFindingScope } from '@/lib/authorization';
import { ensureFollowUpStatuses } from '@/app/actions/settings';
import { NORMAL_AUDITEE_VIEW_PERMISSION } from '@/lib/permissions';
import { logger } from '@/lib/logger';

function formatDate(date: Date | null | undefined) {
  return date ? date.toISOString() : null;
}

function ensureArray(value: any) {
  return Array.isArray(value) ? value : [];
}

function formatFinding(finding: any) {
  return {
    ...finding,
    assignedDate: formatDate(finding.assignedDate),
    findingDate: formatDate(finding.findingDate),
    dateCommunicated: formatDate(finding.dateCommunicated),
    finalizationDate: formatDate(finding.finalizationDate),
    revalidationDate: formatDate(finding.revalidationDate),
    mitigationDueDate: formatDate(finding.mitigationDueDate),
    createdAt: finding.createdAt.toISOString(),
    updatedAt: finding.updatedAt.toISOString(),
    dynamicValues: (finding.dynamicValues as Record<string, any>) || {},
    teamMembers: ensureArray(finding.teamMembers),
    progressUpdates: ensureArray(finding.progressUpdates),
    involvedAmounts: ensureArray(finding.involvedAmounts),
    involvedCases: ensureArray(finding.involvedCases),
    findingAttachments: ensureArray(finding.findingAttachments),
    recommendationAttachments: ensureArray(finding.recommendationAttachments),
    auditCauseAttachments: ensureArray(finding.auditCauseAttachments),
    auditEffectAttachments: ensureArray(finding.auditEffectAttachments),
    verbalComm: ensureArray(finding.verbalComm),
    writtenComm: ensureArray(finding.writtenComm),
    esc1: ensureArray(finding.esc1),
    esc2: ensureArray(finding.esc2),
    forwardingHistory: ensureArray(finding.forwardingHistory),
    followUpRecommendations: finding.followUpRecommendations || '',
    collaboratingWith: finding.collaboratingWith || '',
  };
}

function formatHierarchyNode(node: any) {
  return {
    ...node,
    customFields: ensureArray(node.customFields),
  };
}

export async function getAuditeeViewData() {
  // Only the Normal Auditee View permission loads regular audit findings; the
  // Special Auditee View has its own action (getSpecialAuditeeViewData).
  // Which findings are returned is decided by securePrisma's visibility scope.
  const user = await authorizeAction({ allowedPermissions: [NORMAL_AUDITEE_VIEW_PERMISSION] });
  try {
    const [findings, hierarchy, branches, departments, districts, riskLevels, statuses, followUpStatuses] = await Promise.all([
      // On the Spot findings were rectified during the audit; they never enter auditee follow-up.
      securePrisma.finding.findMany({
        where: { isOnTheSpot: false },
        orderBy: { createdAt: 'desc' },
      }),
      prisma.auditHierarchyNode.findMany({
        orderBy: [{ level: 'asc' }, { number: 'asc' }],
      }),
      prisma.branch.findMany({ orderBy: { name: 'asc' } }),
      prisma.department.findMany({ orderBy: { name: 'asc' } }),
      prisma.district.findMany({ orderBy: { name: 'asc' } }),
      prisma.riskLevel.findMany({ orderBy: { name: 'asc' } }),
      prisma.findingStatus.findMany({ orderBy: { name: 'asc' } }),
      ensureFollowUpStatuses(),
    ]);

    const formattedFindings = findings.map(formatFinding);
    const formattedHierarchy = hierarchy.map(formatHierarchyNode);

    return {
      findings: formattedFindings,
      hierarchy: formattedHierarchy,
      branches,
      departments,
      districts,
      riskLevels,
      statuses,
      followUpStatuses,
      scope: describeFindingScope(user),
    };
  } catch (error) {
    logger.error({ err: error }, 'Failed to fetch auditee view data');
    throw new Error('Database connection failed');
  }
}