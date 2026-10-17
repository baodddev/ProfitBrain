import { lazy, Suspense } from 'react';
import { Spinner } from '@/components/ui/Spinner';

// Trang kéo theo recharts/react-markdown: tách chunk để JS ban đầu nhỏ.
const Dashboard = lazy(() =>
  import('@/features/dashboard/DashboardPage').then((m) => ({ default: m.DashboardPage })),
);
const Analysis = lazy(() =>
  import('@/features/analysis/AnalysisPage').then((m) => ({ default: m.AnalysisPage })),
);
const Reports = lazy(() =>
  import('@/features/reports/ReportsPage').then((m) => ({ default: m.ReportsPage })),
);

export const DashboardPage = () => (
  <Suspense fallback={<Spinner />}>
    <Dashboard />
  </Suspense>
);

export const AnalysisPage = () => (
  <Suspense fallback={<Spinner />}>
    <Analysis />
  </Suspense>
);

export const ReportsPage = () => (
  <Suspense fallback={<Spinner />}>
    <Reports />
  </Suspense>
);
