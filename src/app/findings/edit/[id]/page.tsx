import { getFindingById } from '@/app/actions/findings';
import { EditFindingForm } from '@/components/audit/EditFindingForm';
import { getUserFromCookiesServer } from '@/lib/serverAuth';
import { withAdminPermissions } from '@/lib/permissions';
import { notFound, redirect } from 'next/navigation';

/** Only same-site paths are accepted as a return target (no open redirects). */
function safeReturnTo(value: string | string[] | undefined): string | undefined {
  return typeof value === 'string' && value.startsWith('/') && !value.startsWith('//') && !value.includes('\\')
    ? value
    : undefined;
}

export default async function EditFindingPage({
  params,
  searchParams,
}: {
  params: Promise<{ id: string }>;
  searchParams: Promise<{ returnTo?: string | string[] }>;
}) {
  const { id } = await params;
  const returnTo = safeReturnTo((await searchParams).returnTo);

  const currentUser = await getUserFromCookiesServer();
  if (!currentUser) {
    redirect('/login?callbackUrl=' + encodeURIComponent(`/findings/edit/${id}`));
  }
  const effectivePermissions = withAdminPermissions(
    currentUser.role?.name,
    currentUser.role?.permissions ?? []
  );
  if (
    currentUser.role?.name !== 'Admin' &&
    !(
      effectivePermissions.includes('auditee_view_normal') &&
      effectivePermissions.includes('auditee_view_edit_finding')
    ) &&
    !effectivePermissions.includes('findings_new_access')
  ) {
    notFound();
  }

  const finding = await getFindingById(id);

  if (!finding) {
    notFound();
  }

  return (
    <div className="flex min-h-screen w-full flex-col bg-background">
      <EditFindingForm finding={finding as any} returnTo={returnTo} />
    </div>
  );
}
