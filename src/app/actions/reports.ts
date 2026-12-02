'use server';
 
import { prisma } from '@/lib/prisma';
import { authorizeAction } from '@/lib/authorization';
import { logger } from '@/lib/logger';

/**
 * Fetches data for the Consolidated Activity Report.
 */
export async function getConsolidatedReportData() {
  await authorizeAction({ allowedPermissions: ['reports_consolidated_access'] });
  try {
    const [findings, hierarchy, branches, departments, districts, statuses] = await Promise.all([
      // On the Spot findings have their own report (/reports/on-the-spot).
      prisma.auditFinding.findMany({
        where: { isOnTheSpot: false },
        orderBy: { createdAt: 'desc' },
      }),
      prisma.auditHierarchyNode.findMany({
        orderBy: [{ level: 'asc' }, { number: 'asc' }],
      }),
      prisma.branch.findMany({ orderBy: { name: 'asc' } }),
      prisma.department.findMany({ orderBy: { name: 'asc' } }),
      prisma.district.findMany({ orderBy: { name: 'asc' } }),
      // The Status List maintained in Settings.
      prisma.findingStatus.findMany({ orderBy: { name: 'asc' } }),
    ]);

    return {
      findings: findings.map(f => ({
        ...f,
        dynamicValues: f.dynamicValues as Record<string, any> || {},
      })),
      hierarchy: hierarchy.map(node => ({
        ...node,
        customFields: (node.customFields as any[]) || []
      })),
      branches,
      departments,
      districts,
      statuses,
    };
  } catch (error) {
    logger.error({ err: error }, 'Failed to fetch consolidated report data');
    throw new Error('Database connection failed');
  }
}

/**
 * Fetches data for the Findings Frequency Analysis.
 */
export async function getFrequencyReportData() {
  await authorizeAction({ allowedPermissions: ['reports_frequency_access'] });
  try {
    const [findings, branches, hierarchy] = await Promise.all([
      prisma.auditFinding.findMany(),
      prisma.branch.findMany(),
      prisma.auditHierarchyNode.findMany({ where: { level: 1 } }),
    ]);

    return {
      findings: findings.map(f => ({
        ...f,
        involvedAmounts: (f.involvedAmounts as any[]) || [],
      })),
      totalBranchesCount: branches.length,
      rootCategories: hierarchy.map(h => h.title)
    };
  } catch (error) {
    logger.error({ err: error }, 'Failed to fetch frequency report data');
    throw new Error('Database connection failed');
  }
}

/**
 * Fetches data for Audit Assignments & KPI Tracking.
 */
export async function getAssignmentReportData() {
  await authorizeAction({ allowedPermissions: ['reports_assignments_access'] });
  try {
    const [findings, auditors] = await Promise.all([
      prisma.auditFinding.findMany({
        orderBy: { createdAt: 'desc' },
      }),
      prisma.user.findMany({
        where: {
          role: {
            name: { in: ['Auditor', 'Admin', 'Chief Auditor'] }
          }
        },
        select: {
          id: true,
          fullName: true,
          email: true,
          role: {
            select: {
              name: true,
            }
          },
        },
        orderBy: { fullName: 'asc' }
      }),
    ]);

    return {
      findings: findings.map(f => ({
        ...f,
        teamMembers: f.teamMembers as string[] || [],
      })),
      auditors,
    };
  } catch (error) {
    logger.error({ err: error }, 'Failed to fetch assignment report data');
    throw new Error('Database connection failed');
  }
}

/**
 * Fetches data for the Communication Log.
 */
export async function getCommunicationReportData() {
  await authorizeAction({ allowedPermissions: ['reports_communications_access'] });
  try {
    const findings = await prisma.auditFinding.findMany({
      orderBy: { createdAt: 'desc' },
    });

    return findings.map(f => ({
      ...f,
      assignedDate: f.assignedDate || null,
      dateCommunicated: f.dateCommunicated || null,
      mitigationDueDate: f.mitigationDueDate || null,
    }));
  } catch (error) {
    logger.error({ err: error }, 'Failed to fetch communication report data');
    throw new Error('Database connection failed');
  }
}
