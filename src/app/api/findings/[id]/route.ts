import { NextResponse } from 'next/server';
import { authorizeRoute } from '@/lib/authorization';
import { deleteFindingEverywhere } from '@/lib/findingDeletion';
import { logger } from '@/lib/logger';

export async function DELETE(req: Request, { params }: { params: Promise<{ id: string }> }) {
  const { id } = await params;

  // Enforce authorization (Auditee View "Delete" permission) + ownership.
  const auth = await authorizeRoute(req, {
    allowedPermissions: ['auditee_view_normal', 'auditee_view_delete_finding'],
    resourceId: id,
    resourceType: 'finding',
  });
  if (auth instanceof NextResponse) return auth;

  try {
    await deleteFindingEverywhere(id);
    return NextResponse.json({ success: true });
  } catch (error) {
    logger.error({ err: error }, 'Failed to delete finding');
    return NextResponse.json({ success: false, error: 'Internal Server Error' }, { status: 500 });
  }
}
