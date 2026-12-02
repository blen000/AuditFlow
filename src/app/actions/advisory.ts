'use server';

import { prisma } from '@/lib/prisma';
import { revalidatePath } from 'next/cache';
import { authorizeAction } from '@/lib/authorization';
import { advisoryActivitySchema } from '@/lib/schemas';
import { logger } from '@/lib/logger';

const LOG_PERMISSION = 'advisory_activities_access';
const REPORT_PERMISSION = 'reports_advisory_access';

function formatActivity(activity: any) {
  return {
    ...activity,
    activityDate: activity.activityDate.toISOString(),
    createdAt: activity.createdAt.toISOString(),
    updatedAt: activity.updatedAt.toISOString(),
    createdByName: activity.createdBy?.fullName ?? null,
    createdBy: undefined,
  };
}

async function loadActivities() {
  const activities = await prisma.advisoryActivity.findMany({
    orderBy: [{ activityDate: 'desc' }, { createdAt: 'desc' }],
    include: { createdBy: { select: { fullName: true } } },
  });
  return activities.map(formatActivity);
}

/** Data for the Log Advisory Activity page: the entries recorded so far. */
export async function getAdvisoryActivityData() {
  await authorizeAction({ allowedPermissions: [LOG_PERMISSION] });
  try {
    return { activities: await loadActivities() };
  } catch (error) {
    logger.error({ err: error }, 'Failed to fetch advisory activities');
    throw new Error('Database connection failed');
  }
}

/** Data for the Advisory Activities Report. */
export async function getAdvisoryReportData() {
  await authorizeAction({ allowedPermissions: [REPORT_PERMISSION] });
  try {
    return { activities: await loadActivities() };
  } catch (error) {
    logger.error({ err: error }, 'Failed to fetch advisory report data');
    throw new Error('Database connection failed');
  }
}

/** Creates an advisory activity, or updates it when `id` is given. */
export async function saveAdvisoryActivity(data: unknown, id?: string) {
  const user = await authorizeAction({ allowedPermissions: [LOG_PERMISSION] });
  const validation = advisoryActivitySchema.safeParse(data);
  if (!validation.success) {
    return { success: false, error: validation.error.errors[0]?.message || 'Invalid advisory activity.' };
  }
  const values = validation.data;

  try {
    if (id) {
      const existing = await prisma.advisoryActivity.findUnique({ where: { id } });
      if (!existing) return { success: false, error: 'Advisory activity not found.' };
      await prisma.advisoryActivity.update({ where: { id }, data: values });
    } else {
      await prisma.advisoryActivity.create({ data: { ...values, createdById: user.id } });
    }
    revalidatePath('/advisory-activities');
    revalidatePath('/reports/advisory');
    return { success: true };
  } catch (error) {
    logger.error({ err: error }, 'Failed to save advisory activity');
    return { success: false, error: 'Failed to save the advisory activity.' };
  }
}

export async function deleteAdvisoryActivity(id: string) {
  await authorizeAction({ allowedPermissions: [LOG_PERMISSION] });
  try {
    await prisma.advisoryActivity.delete({ where: { id } });
    revalidatePath('/advisory-activities');
    revalidatePath('/reports/advisory');
    return { success: true };
  } catch (error) {
    logger.error({ err: error }, 'Failed to delete advisory activity');
    return { success: false, error: 'Failed to delete the advisory activity.' };
  }
}
