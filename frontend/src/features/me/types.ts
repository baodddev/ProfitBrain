export interface TenantSummary {
  id: string;
  name: string;
  plan: string;
}

export interface Me {
  id: string;
  email: string;
  fullName: string;
  tenant: TenantSummary;
  roles: string[];
  permissions: string[];
}

/** Một phiên = một authorization của OpenIddict (quyết định #9 backend). */
export interface Session {
  id: string;
  client: string | null;
  createdAt: string | null;
}
