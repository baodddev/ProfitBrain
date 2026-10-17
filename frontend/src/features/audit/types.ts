/** Khớp `AuditLogDto` của backend; `metadata` tuỳ theo action. */
export interface AuditLog {
  id: string;
  userId: string | null;
  /** null khi user không còn trong tổ chức. */
  userEmail: string | null;
  action: string;
  entityType: string | null;
  entityId: string | null;
  metadata: Record<string, unknown>;
  createdAt: string;
}
