/** Khớp `UserDto` / `InvitationDto` của backend. */
export type UserStatus = 'Active' | 'Locked' | 'Invited';

export interface UserItem {
  id: string;
  email: string;
  fullName: string;
  status: UserStatus;
  /** Tên vai trò (không phải id). */
  roles: string[];
  createdAt: string;
}

export interface Invitation {
  id: string;
  email: string;
  roleId: string;
  expiresAt: string;
}
