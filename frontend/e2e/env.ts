import { readFileSync } from 'node:fs';

/** Mật khẩu admin dev lấy từ backend/.env (Seed__AdminPassword), giống loadtest/get-dev-token.sh. */
function readBackendEnv(): Record<string, string> {
  try {
    const text = readFileSync(new URL('../../backend/.env', import.meta.url), 'utf8');
    return Object.fromEntries(
      text
        .split(/\r?\n/)
        .filter((l) => /^[A-Za-z_][\w]*=/.test(l))
        .map((l) => [l.slice(0, l.indexOf('=')), l.slice(l.indexOf('=') + 1).trim()]),
    );
  } catch {
    return {};
  }
}

const backend = readBackendEnv();

export const adminEmail = process.env.ADMIN_EMAIL ?? 'admin@profitbrain.local';

export function adminPassword(): string {
  const password = process.env.ADMIN_PASSWORD ?? backend.Seed__AdminPassword;
  if (!password)
    throw new Error('Thiếu mật khẩu admin: đặt ADMIN_PASSWORD hoặc Seed__AdminPassword trong backend/.env');
  return password;
}
