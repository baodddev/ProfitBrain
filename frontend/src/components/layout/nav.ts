import {
  Database,
  FileText,
  LayoutDashboard,
  MessageSquareText,
  ScrollText,
  ShieldCheck,
  Target,
  Users,
  type LucideIcon,
} from 'lucide-react';
import { Permissions, type Permission } from '@/auth/permissions';

export interface NavItem {
  to: string;
  label: string;
  icon: LucideIcon;
  permission: Permission;
  group?: 'workspace' | 'admin';
  breadcrumbOnDetail?: boolean;
}

/** Thứ tự = thứ tự hiển thị; mục đầu tiên được phép là trang chủ của người dùng. Mục quản trị ở cuối. */
export const NAV_ITEMS: NavItem[] = [
  {
    to: '/dashboard',
    label: 'Tổng quan',
    icon: LayoutDashboard,
    permission: Permissions.KpiRead,
    group: 'workspace',
  },
  {
    to: '/datasets',
    label: 'Dữ liệu',
    icon: Database,
    permission: Permissions.DatasetRead,
    group: 'workspace',
    breadcrumbOnDetail: true,
  },
  {
    to: '/analysis',
    label: 'Phân tích AI',
    icon: MessageSquareText,
    permission: Permissions.AnalysisUse,
    group: 'workspace',
  },
  {
    to: '/reports',
    label: 'Báo cáo',
    icon: FileText,
    permission: Permissions.ReportRead,
    group: 'workspace',
  },
  {
    to: '/kpi-targets',
    label: 'Mục tiêu KPI',
    icon: Target,
    permission: Permissions.KpiManage,
    group: 'workspace',
  },
  {
    to: '/admin/users',
    label: 'Thành viên',
    icon: Users,
    permission: Permissions.UserManage,
    group: 'admin',
  },
  {
    to: '/admin/roles',
    label: 'Vai trò',
    icon: ShieldCheck,
    permission: Permissions.UserManage,
    group: 'admin',
    breadcrumbOnDetail: true,
  },
  {
    to: '/admin/audit',
    label: 'Nhật ký',
    icon: ScrollText,
    permission: Permissions.AuditRead,
    group: 'admin',
  },
];

export const visibleNav = (permissions: readonly string[]) =>
  NAV_ITEMS.filter((i) => permissions.includes(i.permission));

export const firstAllowedPath = (permissions: readonly string[]) =>
  visibleNav(permissions)[0]?.to ?? '/me/profile';
