import type { PermissionItem } from './types';

const GROUPS: Record<string, string> = {
  tenant: 'Tổ chức',
  user: 'Người dùng',
  dataset: 'Dữ liệu',
  kpi: 'KPI',
  dashboard: 'Dashboard',
  analysis: 'Phân tích AI',
  report: 'Báo cáo',
  audit: 'Nhật ký',
};
const ORDER = Object.keys(GROUPS);

/** Nhóm permission theo tiền tố mã (`dataset.read` → Dữ liệu); nhóm chưa biết xếp cuối, giữ nguyên tên. */
export function groupPermissions(items: PermissionItem[]) {
  const byKey = new Map<string, PermissionItem[]>();
  for (const item of items) {
    const key = item.code.split('.')[0];
    byKey.set(key, [...(byKey.get(key) ?? []), item]);
  }
  const rank = (k: string) => (ORDER.includes(k) ? ORDER.indexOf(k) : ORDER.length);
  return [...byKey.entries()]
    .sort(([a], [b]) => rank(a) - rank(b) || a.localeCompare(b))
    .map(([key, list]) => ({
      key,
      label: GROUPS[key] ?? key,
      items: [...list].sort((a, b) => a.code.localeCompare(b.code)),
    }));
}
