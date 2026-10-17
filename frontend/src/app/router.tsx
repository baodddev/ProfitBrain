import type { RouteObject } from 'react-router';
import { CallbackPage } from '@/auth/CallbackPage';
import { RequireAuth } from '@/auth/RequireAuth';
import { AppShell } from '@/components/layout/AppShell';
import { HomeRedirect } from '@/components/layout/HomeRedirect';
import { NotFoundPage } from '@/components/layout/NotFoundPage';
import { Permissions } from '@/auth/permissions';
import { AnalysisPage } from '@/features/analysis/AnalysisPage';
import { DashboardPage } from '@/features/dashboard/DashboardPage';
import { DatasetDetailPage } from '@/features/datasets/DatasetDetailPage';
import { DatasetsPage } from '@/features/datasets/DatasetsPage';
import { ImportVersionPage } from '@/features/datasets/ImportVersionPage';
import { ProfilePage } from '@/features/me/ProfilePage';
import { RequirePermission } from '@/features/me/RequirePermission';
import { SessionsPage } from '@/features/me/SessionsPage';
import { ReportsPage } from '@/features/reports/ReportsPage';
import { KpiTargetsPage } from '@/features/targets/KpiTargetsPage';
import { UsersPage } from '@/features/users/UsersPage';
import { RoleFormPage } from '@/features/roles/RoleFormPage';
import { RolesPage } from '@/features/roles/RolesPage';

/** Route của SPA; trang cần quyền bọc `RequirePermission`. */
export const appRoutes: RouteObject[] = [
  { path: '/callback', element: <CallbackPage /> },
  {
    path: '/',
    element: (
      <RequireAuth>
        <AppShell />
      </RequireAuth>
    ),
    children: [
      { index: true, element: <HomeRedirect /> },
      {
        path: 'dashboard',
        element: (
          <RequirePermission permission={Permissions.KpiRead}>
            <DashboardPage />
          </RequirePermission>
        ),
      },
      {
        path: 'datasets',
        element: (
          <RequirePermission permission={Permissions.DatasetRead}>
            <DatasetsPage />
          </RequirePermission>
        ),
      },
      {
        path: 'datasets/:id',
        element: (
          <RequirePermission permission={Permissions.DatasetRead}>
            <DatasetDetailPage />
          </RequirePermission>
        ),
      },
      {
        path: 'datasets/:id/versions/:versionId',
        element: (
          <RequirePermission permission={Permissions.DatasetRead}>
            <ImportVersionPage />
          </RequirePermission>
        ),
      },
      {
        path: 'analysis/:sessionId?',
        element: (
          <RequirePermission permission={Permissions.AnalysisUse}>
            <AnalysisPage />
          </RequirePermission>
        ),
      },
      {
        path: 'reports/:reportId?',
        element: (
          <RequirePermission permission={Permissions.ReportRead}>
            <ReportsPage />
          </RequirePermission>
        ),
      },
      {
        path: 'kpi-targets',
        element: (
          <RequirePermission permission={Permissions.KpiManage}>
            <KpiTargetsPage />
          </RequirePermission>
        ),
      },
      {
        path: 'admin/users',
        element: (
          <RequirePermission permission={Permissions.UserManage}>
            <UsersPage />
          </RequirePermission>
        ),
      },
      {
        path: 'admin/roles',
        element: (
          <RequirePermission permission={Permissions.UserManage}>
            <RolesPage />
          </RequirePermission>
        ),
      },
      {
        path: 'admin/roles/new',
        element: (
          <RequirePermission permission={Permissions.UserManage}>
            <RoleFormPage />
          </RequirePermission>
        ),
      },
      {
        path: 'admin/roles/:id',
        element: (
          <RequirePermission permission={Permissions.UserManage}>
            <RoleFormPage />
          </RequirePermission>
        ),
      },
      { path: 'me/profile', element: <ProfilePage /> },
      { path: 'me/sessions', element: <SessionsPage /> },
      { path: '*', element: <NotFoundPage /> },
    ],
  },
];
