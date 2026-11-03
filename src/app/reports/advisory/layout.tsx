import { authorizePage } from '@/lib/authorization';

export default async function AdvisoryReportLayout({ children }: { children: React.ReactNode }) {
  await authorizePage(['reports_advisory_access']);
  return <>{children}</>;
}
