import {
  Database,
  FileText,
  LayoutDashboard,
  MessageSquareText,
  Target,
  type LucideIcon,
} from 'lucide-react';
import { Permissions, type Permission } from '@/auth/permissions';

export interface NavItem {
  to: string;
  label: string;
  icon: LucideIcon;
  permission: Permission;
}

/** Thứ tự = thứ tự hiển thị; mục đầu tiên được phép là trang chủ của người dùng. Task 9, 11, 12 thêm mục. */
export const NAV_ITEMS: NavItem[] = [
  { to: '/dashboard', label: 'Tổng quan', icon: LayoutDashboard, permission: Permissions.KpiRead },
  { to: '/datasets', label: 'Dữ liệu', icon: Database, permission: Permissions.DatasetRead },
  { to: '/analysis', label: 'Phân tích AI', icon: MessageSquareText, permission: Permissions.AnalysisUse },
  { to: '/reports', label: 'Báo cáo', icon: FileText, permission: Permissions.ReportRead },
  { to: '/kpi-targets', label: 'Mục tiêu KPI', icon: Target, permission: Permissions.KpiManage },
];

export const visibleNav = (permissions: readonly string[]) =>
  NAV_ITEMS.filter((i) => permissions.includes(i.permission));

export const firstAllowedPath = (permissions: readonly string[]) =>
  visibleNav(permissions)[0]?.to ?? '/me/profile';
