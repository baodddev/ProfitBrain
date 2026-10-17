/** Khớp `RoleDto` / `PermissionDto` của backend. */
export interface Role {
  id: string;
  name: string;
  description: string | null;
  /** Admin/Analyst/Viewer: không sửa được. */
  isSystem: boolean;
  permissions: string[];
}

export interface PermissionItem {
  code: string;
  description: string;
}
