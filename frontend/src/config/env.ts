type RawEnv = Record<string, string | undefined>;

export interface AppEnv {
  authority: string;
  clientId: string;
  apiBaseUrl: string;
  appUrl: string;
}

export function readEnv(raw: RawEnv): AppEnv {
  const get = (key: string) => {
    const value = raw[key]?.trim();
    if (!value) throw new Error(`Thiếu biến môi trường ${key} (xem frontend/.env.development)`);
    return value;
  };
  const noTrailingSlash = (v: string) => v.replace(/\/+$/, '');
  return {
    // Authority giữ nguyên: issuer của Identity có dấu "/" ở cuối.
    authority: get('VITE_OIDC_AUTHORITY'),
    clientId: get('VITE_OIDC_CLIENT_ID'),
    apiBaseUrl: noTrailingSlash(get('VITE_API_BASE_URL')),
    appUrl: noTrailingSlash(get('VITE_APP_URL')),
  };
}

export const env = readEnv(import.meta.env as RawEnv);
