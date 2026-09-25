/** Khớp backend `ProfitBrain.Domain.Authorization.Permissions` (thiết kế 10.6). */
export const Permissions = {
  TenantManage: 'tenant.manage',
  UserManage: 'user.manage',
  DatasetRead: 'dataset.read',
  DatasetWrite: 'dataset.write',
  KpiRead: 'kpi.read',
  KpiManage: 'kpi.manage',
  AnalysisUse: 'analysis.use',
  ReportRead: 'report.read',
  ReportExport: 'report.export',
  DashboardManage: 'dashboard.manage',
  AuditRead: 'audit.read',
} as const;

export type Permission = (typeof Permissions)[keyof typeof Permissions];
