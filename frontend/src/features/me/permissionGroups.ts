import { Permissions, type Permission } from '@/auth/permissions';

export interface PermissionGroup {
  title: string;
  items: { code: Permission; label: string }[];
}

/** Nhóm 11 quyền theo module để hiển thị trên trang Hồ sơ. Đủ và chỉ đủ các mã trong `Permissions`. */
export const PERMISSION_GROUPS: PermissionGroup[] = [
  {
    title: 'Tổ chức',
    items: [
      { code: Permissions.TenantManage, label: 'Quản lý tổ chức' },
      { code: Permissions.UserManage, label: 'Quản lý thành viên và vai trò' },
      { code: Permissions.AuditRead, label: 'Xem nhật ký thao tác' },
    ],
  },
  {
    title: 'Dữ liệu',
    items: [
      { code: Permissions.DatasetRead, label: 'Xem dataset' },
      { code: Permissions.DatasetWrite, label: 'Tạo, tải lên, xóa dataset' },
    ],
  },
  {
    title: 'KPI và phân tích',
    items: [
      { code: Permissions.KpiRead, label: 'Xem KPI' },
      { code: Permissions.KpiManage, label: 'Định nghĩa KPI' },
      { code: Permissions.AnalysisUse, label: 'Dùng phân tích AI' },
    ],
  },
  {
    title: 'Báo cáo',
    items: [
      { code: Permissions.ReportRead, label: 'Xem báo cáo' },
      { code: Permissions.ReportExport, label: 'Xuất báo cáo' },
      { code: Permissions.DashboardManage, label: 'Quản lý dashboard' },
    ],
  },
];

/** Chữ viết tắt cho ô định danh: chữ đầu của từ đầu và từ cuối ("Nguyễn Văn An" → "NA"). */
export function initialsOf(fullName: string): string {
  const words = fullName.trim().split(/\s+/).filter(Boolean);
  if (words.length === 0) return '?';
  const first = words[0][0];
  const last = words.length > 1 ? words[words.length - 1][0] : '';
  return (first + last).toLocaleUpperCase('vi-VN');
}
