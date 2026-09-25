import { Permissions } from '@/auth/permissions';
import type { Me } from '@/features/me/types';

export const adminMe: Me = {
  id: 'u-admin',
  email: 'admin@profitbrain.local',
  fullName: 'Quản Trị',
  tenant: { id: 't1', name: 'Demo Company', plan: 'Pro' },
  roles: ['Admin'],
  permissions: Object.values(Permissions),
};

export const analystMe: Me = {
  ...adminMe,
  id: 'u-analyst',
  email: 'analyst@demo.vn',
  fullName: 'Phân Tích',
  roles: ['Analyst'],
  permissions: [
    'dataset.read',
    'dataset.write',
    'kpi.read',
    'kpi.manage',
    'analysis.use',
    'report.read',
    'report.export',
    'dashboard.manage',
  ],
};

export const viewerMe: Me = {
  ...adminMe,
  id: 'u-viewer',
  email: 'viewer@demo.vn',
  fullName: 'Người Xem',
  roles: ['Viewer'],
  permissions: ['dataset.read', 'kpi.read', 'analysis.use', 'report.read'],
};
