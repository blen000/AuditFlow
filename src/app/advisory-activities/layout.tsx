import { authorizePage } from '@/lib/authorization';

export default async function AdvisoryActivitiesLayout({ children }: { children: React.ReactNode }) {
  await authorizePage(['advisory_activities_access']);
  return <>{children}</>;
}
