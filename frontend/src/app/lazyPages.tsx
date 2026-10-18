import { type ComponentType, lazy, Suspense } from 'react';
import { Spinner } from '@/components/ui/Spinner';

// Mỗi trang một chunk: recharts/react-markdown/zod/react-hook-form chỉ tải khi mở trang cần chúng.
function page(load: () => Promise<ComponentType>) {
  const Page = lazy(() => load().then((c) => ({ default: c })));
  return function LazyPage() {
    return (
      <Suspense fallback={<Spinner />}>
        <Page />
      </Suspense>
    );
  };
}

export const DashboardPage = page(() => import('@/features/dashboard/DashboardPage').then((m) => m.DashboardPage));
export const AnalysisPage = page(() => import('@/features/analysis/AnalysisPage').then((m) => m.AnalysisPage));
export const ReportsPage = page(() => import('@/features/reports/ReportsPage').then((m) => m.ReportsPage));
export const DatasetsPage = page(() => import('@/features/datasets/DatasetsPage').then((m) => m.DatasetsPage));
export const DatasetDetailPage = page(() =>
  import('@/features/datasets/DatasetDetailPage').then((m) => m.DatasetDetailPage),
);
export const ImportVersionPage = page(() =>
  import('@/features/datasets/ImportVersionPage').then((m) => m.ImportVersionPage),
);
export const KpiTargetsPage = page(() => import('@/features/targets/KpiTargetsPage').then((m) => m.KpiTargetsPage));
export const UsersPage = page(() => import('@/features/users/UsersPage').then((m) => m.UsersPage));
export const RolesPage = page(() => import('@/features/roles/RolesPage').then((m) => m.RolesPage));
export const RoleFormPage = page(() => import('@/features/roles/RoleFormPage').then((m) => m.RoleFormPage));
export const AuditLogsPage = page(() => import('@/features/audit/AuditLogsPage').then((m) => m.AuditLogsPage));
export const ProfilePage = page(() => import('@/features/me/ProfilePage').then((m) => m.ProfilePage));
export const SessionsPage = page(() => import('@/features/me/SessionsPage').then((m) => m.SessionsPage));
