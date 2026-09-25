# ProfitBrain Frontend (React + Tailwind): Kế hoạch triển khai

> **Dành cho agent thực thi:** BẮT BUỘC dùng sub-skill `superpowers:subagent-driven-development` (khuyến nghị) hoặc `superpowers:executing-plans` để làm plan này theo từng task. Các bước dùng checkbox (`- [ ]`) để theo dõi.

**Mục tiêu:** Xây SPA React cho ProfitBrain, bám theo backend đã có. Người dùng đăng nhập qua OAuth 2.0 PKCE, quản lý thành viên và vai trò, tạo dataset, upload CSV/XLSX, ghép cột, theo dõi import và xem dữ liệu đã chuẩn hóa. Các màn hình KPI, AI, báo cáo sẽ làm tiếp theo lộ trình backend.

**Kiến trúc:** SPA tĩnh build bằng Vite (sau này đặt trên CDN). Đăng nhập bằng `oidc-client-ts` tới Authorization Server `ProfitBrain.Identity`, token chỉ giữ trong bộ nhớ. Mọi dữ liệu server đi qua TanStack Query và một API client dùng chung: client này gắn Bearer token, renew một lần khi gặp 401 và đổi ProblemDetails thành thông báo tiếng Việt. Code chia theo feature (`src/features/<module>`), UI kit nhỏ tự viết bằng Tailwind v4 cộng Radix Dialog. Quyền trên UI lấy từ `GET /api/v1/me`.

**Tech stack:** React 19 · TypeScript · Vite · Tailwind CSS v4 (`@tailwindcss/vite`) · React Router v7 · TanStack Query v5 · oidc-client-ts · react-hook-form + zod · Radix Dialog · sonner (toast) · lucide-react (icon) · Vitest + Testing Library + MSW v2.

**Spec:** [`backend/backend-web-design.md`](../backend/backend-web-design.md) (thiết kế gốc, mục 7 API, 10 xác thực/phân quyền, 15 lộ trình) và [`backend/PROGRESS.md`](../backend/PROGRESS.md) (các quyết định #1–28 đã chốt, hợp đồng API thực tế của Sprint 1–2).

---

## Global Constraints

- Node **24.x**, npm **11.x**. Cài package bằng `npm install` và lấy bản ổn định mới nhất lúc cài; `package-lock.json` được commit.
- Dev server chạy **`http://localhost:5173`** với `strictPort: true`, vì redirect URI đăng ký ở Identity phải khớp chính xác `http://localhost:5173/callback`.
- OIDC: authority `https://localhost:5001/`, client `profitbrain-spa` (public, không có secret), `response_type=code`, PKCE **S256**, scope `openid profile email offline_access api analysis`, post-logout `http://localhost:5173/`.
- API: base `https://localhost:5002/api/v1`, JSON camelCase. **Enum là chuỗi** (`"AwaitingMapping"`, `"Locked"`…), `DateOnly` là `"yyyy-MM-dd"`, thời điểm là ISO-8601 UTC. Key của dictionary giữ nguyên (`columns.txn_date`).
- Lỗi theo RFC 9457 ProblemDetails. Với 404/403/409, **message nằm ở `title`**. Với 400, `errors` là object `{ "<camelCaseProperty>": string[] }`. Có thể có `traceId`.
- Access token và refresh token **chỉ nằm trong bộ nhớ** (thiết kế 10.3), không dùng `localStorage`/`sessionStorage` cho token. `sessionStorage` chỉ giữ state PKCE (mặc định của oidc-client-ts).
- **Không bao giờ** gửi hai request refresh bằng cùng một refresh token: backend không có reuse leeway (quyết định #14), nên dùng lại token cũ sẽ bị thu hồi cả chuỗi.
- Upload: chỉ nhận `.csv` (UTF-8) và `.xlsx`, tối đa **50 MB** (`50 * 1024 * 1024` byte), field multipart tên `file`.
- 11 mã permission: `tenant.manage`, `user.manage`, `dataset.read`, `dataset.write`, `kpi.read`, `kpi.manage`, `analysis.use`, `report.read`, `report.export`, `dashboard.manage`, `audit.read`.
- Toàn bộ chữ trên UI và comment trong code viết bằng **tiếng Việt**; tên biến/hàm/file bằng tiếng Anh.
- Định dạng số và ngày theo `vi-VN`, múi giờ hiển thị `Asia/Ho_Chi_Minh`.
- **Không `git commit`**: người dùng tự commit. Cuối mỗi sprint có sẵn một commit message gợi ý.
- Mọi code nằm trong `frontend/`, trừ Task 1 là sửa nhỏ ở backend (bật CORS cho Identity).
- **Giao diện theo [`design.md`](design.md)** (Hallmark · Cobalt). Code mẫu trong plan còn dùng `slate-*`/`red-*`/`rounded-xl`: khi chép phải đổi theo bảng "Quy đổi" trong `design.md` và dùng `Panel` thay cho card tự viết.

## Review Focus

1. **Refresh token bị gửi hai lần cùng lúc** (nhiều request cùng nhận 401, hoặc timer renew chạy trùng lúc request renew): cả chuỗi bị thu hồi và người dùng bị đá ra. Kỳ vọng: mọi lần renew đi qua một promise dùng chung (single-flight), `automaticSilentRenew` tắt. Test nằm ở Task 4 và Task 6.
2. **Reload trang hoặc mở tab mới** làm mất token trong bộ nhớ. Kỳ vọng: tự chuyển sang Identity và quay về đúng URL cũ; `returnTo` không mở ra open redirect (`//evil.com`) và không lặp về `/callback`; callback lỗi hiện thông báo kèm nút thử lại thay vì loop. React StrictMode chạy effect hai lần cũng không được xử lý callback hai lần. Test ở Task 6.
3. **File upload xấu**: đuôi `.xls`/`.txt`, file 0 byte, file > 50 MB, tên có dấu tiếng Việt. Kỳ vọng: chặn ở client bằng thông báo tiếng Việt trước khi gửi. Với file quá lớn, Kestrel có thể cắt kết nối (trình duyệt thấy lỗi mạng) hoặc trả 413 với body tiếng Anh; cả hai trường hợp phải ra thông báo tiếng Việt. Test ở Task 4 và Task 13.
4. **Poll trạng thái version**: version chuyển `Failed`, dataset bị xóa ở tab khác (404), người dùng rời trang. Kỳ vọng: dừng poll ngay, không spam request, hiện đúng lỗi. Test ở Task 14.
5. **Ngày `DateOnly` bị lệch một ngày** nếu parse bằng `new Date("2026-03-05")` (UTC) rồi hiển thị theo giờ địa phương. Số tiền phải hiển thị kiểu `1.500.000`. Kỳ vọng: format `DateOnly` bằng cách tách chuỗi, thời điểm thì format theo `Asia/Ho_Chi_Minh`. Test ở Task 3.

---

## Phần A. Thiết kế tổng thể

### A.1 Quyết định frontend

| #   | Quyết định | Lý do |
| --- | --- | --- |
| F1  | **Vite SPA**, không dùng Next.js/SSR | Backend là API riêng; thiết kế mục 13 đặt "React build trên CDN". Không cần SEO |
| F2  | Tự viết `AuthProvider` mỏng bọc `oidc-client-ts`, không dùng `react-oidc-context` | Cần kiểm soát renew single-flight, xử lý callback chống StrictMode và dễ test bằng fake |
| F3  | Token trong bộ nhớ; reload thì redirect lại Identity (cookie của Identity còn hạn nên quay về ngay, không phải nhập lại mật khẩu) | Đúng thiết kế 10.3. Cái giá: mỗi lần reload tạo thêm một "phiên" trong `/me/sessions` (quyết định #9 backend). Khi làm BFF ở Sprint 6 thì bỏ được |
| F4  | `automaticSilentRenew: false`. Tự renew khi sự kiện `accessTokenExpiring` bắn và khi API trả 401, cả hai qua `createTokenSession().renew()` | Quyết định #14: refresh token dùng lại bị thu hồi cả chuỗi |
| F5  | Server state dùng **TanStack Query**; không có Redux/Zustand | Hầu hết state là dữ liệu server; state UI để trong component hoặc URL (`?q=&page=`) |
| F6  | Tailwind v4 kiểu CSS-first (`@theme` trong `index.css`); UI kit tự viết trong `src/components/ui`; chỉ lấy Radix cho Dialog | Ít phụ thuộc, dialog vẫn đạt a11y (focus trap, Esc) |
| F7  | Không dùng thư viện i18n; chuỗi tiếng Việt viết thẳng trong code | Sản phẩm chỉ có tiếng Việt. Nếu cần đa ngôn ngữ thì làm sau |
| F8  | Trang Login, Register (qua lời mời), MFA, quên mật khẩu **nằm ở Identity (Razor)**; SPA không làm các trang này | Theo luồng Authorization Code; link mời trỏ về `Identity/Account/Register` |
| F9  | Trạng thái import theo dõi bằng **poll 2 giây**; khi có `NotificationHub` (backend Sprint 4/5) thì chuyển sang SignalR | Backend Sprint 2 chưa có realtime |
| F10 | Upload dùng `XMLHttpRequest` (qua `apiUpload`) | `fetch` không báo tiến độ upload; file có thể tới 50 MB |

### A.2 Cấu trúc thư mục

```
frontend/
├── index.html                    # lang="vi", font Inter (subset vietnamese)
├── .env.development              # URL dev (không phải secret) → được commit
├── vite.config.ts                # React + Tailwind + alias @ + cấu hình Vitest
├── frontend-plan.md              # file này
├── PROGRESS.md                   # bàn giao giữa các phiên (tạo ở Checkpoint FE-1)
├── README.md
└── src/
    ├── main.tsx                  # nối UserManager ↔ API client ↔ providers ↔ router
    ├── index.css                 # @import "tailwindcss" + @theme token
    ├── app/                      # router.tsx, queryClient.ts
    ├── config/env.ts             # đọc + kiểm tra biến VITE_*
    ├── auth/                     # oidc.ts, tokenSession.ts, authContext.ts, AuthProvider.tsx,
    │                             # RequireAuth.tsx, CallbackPage.tsx, returnTo.ts, permissions.ts
    ├── api/                      # client.ts (apiFetch, apiUpload), errors.ts, types.ts
    ├── lib/                      # format.ts, cn.ts, formErrors.ts, useDebouncedValue.ts, useListParams.ts
    ├── components/
    │   ├── ui/                   # Button, Input, Select, Checkbox, Field, Badge, Dialog, ConfirmDialog,
    │   │                         # Pagination, EmptyState, PageHeader, Spinner, FullPage, Table, SearchInput
    │   └── layout/               # AppShell, nav.ts, HomeRedirect, NotFoundPage
    ├── features/
    │   ├── me/                   # types, api (useMe), Can, RequirePermission, ProfilePage, SessionsPage
    │   ├── users/                # types, api, UsersPage, InviteUserDialog, AssignRolesDialog
    │   ├── roles/                # types, api, permissionGroups, RolesPage, RoleFormPage
    │   └── datasets/             # types, api, status, upload, mapping, polling, DatasetsPage,
    │                             # CreateDatasetDialog, UploadDropzone, ImportVersionPage,
    │                             # MappingForm, ErrorReport, DatasetDetailPage, PreviewTable
    └── test/                     # setup.ts, msw/{server,handlers}.ts, fixtures.ts, render.tsx, fakeUserManager.ts
```

Test đặt cạnh file được test (`*.test.ts(x)`).

### A.3 Bản đồ màn hình và quyền

| Route | Màn hình | Permission | API |
| --- | --- | --- | --- |
| `/callback` | Hoàn tất đăng nhập | (công khai) | Identity `/connect/token` |
| `/` | Chuyển tới trang đầu tiên được phép | đăng nhập | `GET /me` |
| `/me/profile` | Hồ sơ | đăng nhập | `GET /me`, `PUT /me/profile` |
| `/me/sessions` | Phiên đăng nhập | đăng nhập | `GET /me/sessions`, `DELETE /me/sessions/{id}` |
| `/admin/users` | Thành viên | `user.manage` | `GET /users`, `POST /users/invitations`, `PUT /users/{id}/roles`, `PUT /users/{id}/status` |
| `/admin/roles`, `/admin/roles/new`, `/admin/roles/:id` | Vai trò | `user.manage` | `GET/POST /roles`, `GET/PUT /roles/{id}`, `GET /permissions` |
| `/datasets` | Danh sách dataset | `dataset.read` (tạo mới cần `dataset.write`) | `GET/POST /datasets` |
| `/datasets/:id` | Chi tiết: upload, lịch sử version, xem trước, xóa | `dataset.read` / `dataset.write` | `GET /datasets/{id}`, `/versions`, `/preview`, `POST /uploads`, `DELETE` |
| `/datasets/:id/versions/:versionId` | Theo dõi import, ghép cột, báo lỗi | `dataset.read` (ghép cột cần `dataset.write`) | `GET /versions/{vid}`, `GET /datasets/fields`, `POST /versions/{vid}/mapping` |

### A.4 Lộ trình (khớp với lộ trình backend, mục 15)

| Sprint FE | Backend cần có | Nội dung | Chi tiết |
| --- | --- | --- | --- |
| **FE-1** | Sprint 1 ✅ | Nền tảng, đăng nhập PKCE, `/me`, khung ứng dụng, hồ sơ, phiên đăng nhập | Phần B (Task 1–8) |
| **FE-2** | Sprint 1 ✅ | Quản trị thành viên và vai trò | Phần B (Task 9–11) |
| **FE-3** | Sprint 2 ✅ | Dataset: tạo, upload, ghép cột, theo dõi import, xem trước, xóa | Phần B (Task 12–16) |
| FE-4 | Sprint 3 | KPI, metrics, dashboard | Phần C.1 |
| FE-5 | Sprint 4 | Phân tích AI: phiên chat, stream SignalR, insight | Phần C.2 |
| FE-6 | Sprint 5 | Báo cáo PDF/Excel, cảnh báo, thông báo realtime | Phần C.3 |
| FE-7 | Sprint 6 | Hardening: e2e Playwright, a11y, hiệu năng, CSP, (tùy chọn) BFF | Phần C.4 |

Làm lần lượt từng sprint; xong mỗi sprint thì dừng lại để người dùng review. Plan chi tiết của FE-4 trở đi viết khi sprint backend tương ứng xong, vì lúc đó mới có DTO thật.

---

## Phần B. Các task chi tiết (FE-1 → FE-3)

## Sprint FE-1: Nền tảng và đăng nhập

### Task 1: Bật CORS cho Authorization Server (sửa backend)

> SPA chạy ở `http://localhost:5173` gọi `POST https://localhost:5001/connect/token` (đổi code, refresh), `/connect/revoke` và `GET /.well-known/*`. Hiện tại `ProfitBrain.Identity` **chưa có CORS**, nên trình duyệt chặn và đăng nhập không hoàn tất được. API (`ProfitBrain.Api`) đã có CORS rồi.

**Files:**
- Modify: `backend/src/ProfitBrain.Identity/Program.cs` (đăng ký CORS cạnh `AddRazorPages`; `app.UseCors()` giữa `UseRouting` và `UseAuthentication`)
- Modify: `backend/src/ProfitBrain.Identity/appsettings.json`, `backend/src/ProfitBrain.Identity/appsettings.Development.json`
- Test: `backend/tests/ProfitBrain.IntegrationTests/IdentityCorsTests.cs`
- Modify: `backend/PROGRESS.md` (thêm quyết định #29)

**Interfaces:**
- Consumes: `IdentityFactory` (đã có, chạy môi trường Development nên đọc `appsettings.Development.json`)
- Produces: cấu hình `Cors:AllowedOrigins` của Identity; frontend dựa vào nó ở Task 6

- [ ] **Bước 1: Viết test lỗi**

```csharp
using System.Net;
using ProfitBrain.IntegrationTests.Support;

namespace ProfitBrain.IntegrationTests;

/// <summary>SPA gọi /connect/token, /connect/revoke từ origin khác nên Authorization Server phải trả header CORS.</summary>
public class IdentityCorsTests(IdentityFactory factory) : IClassFixture<IdentityFactory>
{
    private static HttpRequestMessage Preflight(string origin)
    {
        var request = new HttpRequestMessage(HttpMethod.Options, "connect/token");
        request.Headers.Add("Origin", origin);
        request.Headers.Add("Access-Control-Request-Method", "POST");
        request.Headers.Add("Access-Control-Request-Headers", "content-type");
        return request;
    }

    [DockerFact]
    public async Task Token_endpoint_preflight_allows_spa_origin()
    {
        var response = await factory.CreateBrowser().SendAsync(Preflight("http://localhost:5173"));

        response.StatusCode.Should().Be(HttpStatusCode.NoContent);
        response.Headers.GetValues("Access-Control-Allow-Origin").Should().Equal("http://localhost:5173");
    }

    [DockerFact]
    public async Task Unknown_origin_gets_no_cors_header()
    {
        var response = await factory.CreateBrowser().SendAsync(Preflight("https://evil.test"));

        response.Headers.Contains("Access-Control-Allow-Origin").Should().BeFalse();
    }

    [DockerFact]
    public async Task Discovery_document_is_readable_cross_origin()
    {
        var request = new HttpRequestMessage(HttpMethod.Get, ".well-known/openid-configuration");
        request.Headers.Add("Origin", "http://localhost:5173");

        var response = await factory.CreateBrowser().SendAsync(request);

        response.StatusCode.Should().Be(HttpStatusCode.OK);
        response.Headers.GetValues("Access-Control-Allow-Origin").Should().Equal("http://localhost:5173");
    }
}
```

- [ ] **Bước 2: Chạy test, xác nhận fail**

Chạy (trong `backend/`, Docker đang bật): `dotnet test tests/ProfitBrain.IntegrationTests --filter FullyQualifiedName~IdentityCorsTests`
Kỳ vọng: FAIL, `Access-Control-Allow-Origin` không có trong response.

- [ ] **Bước 3: Cài đặt**

`appsettings.json` (Identity), thêm vào object gốc:

```json
  "Cors": {
    "AllowedOrigins": []
  },
```

`appsettings.Development.json` (Identity), thêm:

```json
  "Cors": {
    "AllowedOrigins": [
      "http://localhost:5173"
    ]
  },
```

`Program.cs` (Identity), ngay sau `builder.Services.AddRazorPages();`:

```csharp
// SPA gọi /connect/token, /connect/revoke, discovery từ origin khác (PKCE thuần, quyết định #13).
builder.Services.AddCors(o => o.AddDefaultPolicy(policy => policy
    .WithOrigins(builder.Configuration.GetSection("Cors:AllowedOrigins").Get<string[]>() ?? [])
    .AllowAnyHeader()
    .WithMethods("GET", "POST")));
```

Và trong pipeline:

```csharp
app.UseRouting();
app.UseCors();          // phải trước UseAuthentication: OpenIddict xử lý /connect/token ở bước authentication
app.UseAuthentication();
```

- [ ] **Bước 4: Chạy lại test, xác nhận pass**

Chạy: `dotnet test tests/ProfitBrain.IntegrationTests --filter FullyQualifiedName~IdentityCorsTests`
Kỳ vọng: PASS 3/3. Sau đó chạy `dotnet test` toàn bộ để chắc không hỏng test cũ.

- [ ] **Bước 5: Ghi quyết định vào `backend/PROGRESS.md`**

Thêm dòng vào bảng quyết định:

```markdown
| 29  | Identity bật **CORS** theo `Cors:AllowedOrigins` (dev: `http://localhost:5173`), chỉ GET/POST | SPA PKCE gọi `/connect/token`, `/connect/revoke`, discovery từ trình duyệt; trước đó chỉ API có CORS |
```

---

### Task 2: Khởi tạo dự án Vite + React + TypeScript + Tailwind + Vitest

**Files:**
- Create: toàn bộ khung trong `frontend/` (do `create-vite` sinh ra) cùng `vite.config.ts`, `.env.development`, `.prettierrc`, `src/index.css`, `src/config/env.ts`, `src/test/setup.ts`, `src/test/msw/server.ts`, `src/test/msw/handlers.ts`, `README.md`
- Delete: `src/App.css`, `src/assets/react.svg`, `public/vite.svg` (file mẫu)
- Test: `src/config/env.test.ts`

**Interfaces:**
- Produces: alias `@/` → `src/`; `env: AppEnv` với `{ authority, clientId, apiBaseUrl, appUrl }`; `readEnv(raw)`; `server` (MSW); hằng `API = 'https://api.test/api/v1'` cho test; script `npm run test | typecheck | lint | build`

- [ ] **Bước 1: Sinh khung và cài package**

```bash
cd frontend
npm create vite@latest . -- --template react-ts --no-interactive
# Nếu create-vite vẫn hỏi "Install and start now?" thì chọn No.
npm install
npm install react-router @tanstack/react-query oidc-client-ts react-hook-form zod @hookform/resolvers \
  clsx tailwind-merge sonner lucide-react @radix-ui/react-dialog
npm install -D tailwindcss @tailwindcss/vite vitest jsdom @testing-library/react @testing-library/user-event \
  @testing-library/jest-dom msw prettier prettier-plugin-tailwindcss @types/node
rm -f src/App.css src/assets/react.svg public/vite.svg
```

- [ ] **Bước 2: Cấu hình**

`vite.config.ts`:

```ts
/// <reference types="vitest/config" />
import { fileURLToPath, URL } from 'node:url';
import tailwindcss from '@tailwindcss/vite';
import react from '@vitejs/plugin-react';
import { defineConfig } from 'vite';

export default defineConfig({
  plugins: [react(), tailwindcss()],
  resolve: { alias: { '@': fileURLToPath(new URL('./src', import.meta.url)) } },
  // Redirect URI đăng ký ở Identity là http://localhost:5173/callback, phải khớp chính xác.
  server: { port: 5173, strictPort: true },
  test: {
    environment: 'jsdom',
    setupFiles: ['./src/test/setup.ts'],
    css: false,
    env: {
      VITE_OIDC_AUTHORITY: 'https://auth.test/',
      VITE_OIDC_CLIENT_ID: 'profitbrain-spa',
      VITE_API_BASE_URL: 'https://api.test/api/v1',
      VITE_APP_URL: 'http://localhost:5173',
    },
  },
});
```

`tsconfig.app.json`: thêm vào `compilerOptions`:

```json
    "paths": { "@/*": ["./src/*"] },
    "types": ["vite/client", "@testing-library/jest-dom"]
```

`package.json`, phần `scripts`:

```json
  "scripts": {
    "dev": "vite",
    "build": "tsc -b && vite build",
    "preview": "vite preview",
    "lint": "eslint .",
    "typecheck": "tsc -b",
    "test": "vitest run",
    "test:watch": "vitest",
    "format": "prettier --write ."
  }
```

`.env.development` (URL dev, không phải secret, được commit):

```dotenv
VITE_OIDC_AUTHORITY=https://localhost:5001/
VITE_OIDC_CLIENT_ID=profitbrain-spa
VITE_API_BASE_URL=https://localhost:5002/api/v1
VITE_APP_URL=http://localhost:5173
```

`.prettierrc`:

```json
{ "singleQuote": true, "printWidth": 110, "plugins": ["prettier-plugin-tailwindcss"] }
```

`index.html`: đổi `<html lang="en">` thành `<html lang="vi">`, `<title>` thành `ProfitBrain`, xóa dòng favicon `vite.svg`, thêm vào `<head>`:

```html
<link rel="preconnect" href="https://fonts.googleapis.com" />
<link rel="preconnect" href="https://fonts.gstatic.com" crossorigin />
<link href="https://fonts.googleapis.com/css2?family=Inter:wght@400;500;600;700&subset=vietnamese&display=swap" rel="stylesheet" />
```

`src/index.css` (thay toàn bộ):

```css
@import 'tailwindcss';

@theme {
  --font-sans: 'Inter', ui-sans-serif, system-ui, sans-serif;
  --color-brand-50: oklch(0.97 0.02 250);
  --color-brand-100: oklch(0.93 0.04 250);
  --color-brand-500: oklch(0.6 0.16 250);
  --color-brand-600: oklch(0.52 0.17 250);
  --color-brand-700: oklch(0.45 0.16 250);
}

@layer base {
  body {
    @apply bg-slate-50 text-slate-900 antialiased;
  }
}
```

`src/App.tsx` (tạm thời, Task 7 sẽ xóa):

```tsx
export default function App() {
  return <h1 className="p-6 text-2xl font-semibold text-brand-700">ProfitBrain</h1>;
}
```

`src/test/msw/handlers.ts`:

```ts
import type { RequestHandler } from 'msw';

/** Base URL của API trong test (khớp VITE_API_BASE_URL ở vite.config.ts). */
export const API = 'https://api.test/api/v1';

export const handlers: RequestHandler[] = [];
```

`src/test/msw/server.ts`:

```ts
import { setupServer } from 'msw/node';
import { handlers } from './handlers';

export const server = setupServer(...handlers);
```

`src/test/setup.ts`:

```ts
import '@testing-library/jest-dom/vitest';
import { cleanup } from '@testing-library/react';
import { afterAll, afterEach, beforeAll } from 'vitest';
import { server } from './msw/server';

beforeAll(() => server.listen({ onUnhandledRequest: 'error' }));
afterEach(() => {
  cleanup();
  server.resetHandlers();
});
afterAll(() => server.close());
```

- [ ] **Bước 3: Viết test lỗi cho `readEnv`**

`src/config/env.test.ts`:

```ts
import { describe, expect, it } from 'vitest';
import { readEnv } from './env';

describe('readEnv', () => {
  it('bỏ dấu / ở cuối URL API và app, giữ nguyên authority', () => {
    expect(
      readEnv({
        VITE_OIDC_AUTHORITY: 'https://auth.test/',
        VITE_OIDC_CLIENT_ID: 'profitbrain-spa',
        VITE_API_BASE_URL: 'https://api.test/api/v1/',
        VITE_APP_URL: 'http://localhost:5173/',
      }),
    ).toEqual({
      authority: 'https://auth.test/',
      clientId: 'profitbrain-spa',
      apiBaseUrl: 'https://api.test/api/v1',
      appUrl: 'http://localhost:5173',
    });
  });

  it('báo lỗi nêu tên biến bị thiếu', () => {
    expect(() => readEnv({})).toThrow('VITE_OIDC_AUTHORITY');
  });
});
```

- [ ] **Bước 4: Chạy test, xác nhận fail**

Chạy: `npm run test -- src/config/env.test.ts`
Kỳ vọng: FAIL, `Failed to resolve import "./env"`.

- [ ] **Bước 5: Cài đặt `src/config/env.ts`**

```ts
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
```

- [ ] **Bước 6: Kiểm tra toàn bộ**

Chạy: `npm run test && npm run typecheck && npm run lint && npm run build`
Kỳ vọng: test PASS 2/2, typecheck và lint không lỗi, build ra `dist/`. `npm run dev` mở http://localhost:5173 thấy chữ "ProfitBrain" màu xanh (Tailwind hoạt động).

- [ ] **Bước 7: Viết `frontend/README.md`**

```markdown
# ProfitBrain Frontend

SPA React + Tailwind cho ProfitBrain. Kế hoạch và quyết định: [`frontend-plan.md`](frontend-plan.md); tiến độ: [`PROGRESS.md`](PROGRESS.md).

## Chạy trên máy dev

1. Chạy backend theo `backend/README.md`: `docker compose up -d`, Identity (https://localhost:5001), Api (https://localhost:5002), Worker nếu cần import.
2. Tin cậy chứng chỉ dev: `dotnet dev-certs https --trust` (trình duyệt phải tin https://localhost:5001 và :5002).
3. `npm install` rồi `npm run dev` → http://localhost:5173 (cổng cố định vì redirect URI phải khớp).
4. Đăng nhập: `admin@profitbrain.local`, mật khẩu = `Seed__AdminPassword` trong `backend/.env`.

## Lệnh

| Lệnh | Việc |
|---|---|
| `npm run dev` | Dev server |
| `npm run test` / `npm run test:watch` | Vitest (MSW giả lập API) |
| `npm run typecheck` · `npm run lint` · `npm run build` | Kiểm tra kiểu, lint, build production |

Biến môi trường nằm trong `.env.development` (chỉ là URL, không có secret).
```

- [ ] **Bước 8: Checkpoint.** Không commit; ghi lại để tổng hợp ở cuối sprint.

---

### Task 3: Tiện ích định dạng số, ngày, dung lượng

**Files:**
- Create: `src/lib/format.ts`, `src/lib/cn.ts`
- Test: `src/lib/format.test.ts`

**Interfaces:**
- Produces: `formatNumber(v: number | null | undefined): string`, `formatDateOnly(v: string | null | undefined): string`, `formatDateTime(v: string | null | undefined): string`, `formatBytes(bytes: number): string`, `cn(...classes: ClassValue[]): string`

- [ ] **Bước 1: Viết test lỗi**

```ts
import { describe, expect, it } from 'vitest';
import { formatBytes, formatDateOnly, formatDateTime, formatNumber } from './format';

describe('formatNumber', () => {
  it('dùng dấu chấm ngăn nghìn, dấu phẩy thập phân', () => {
    expect(formatNumber(1500000)).toBe('1.500.000');
    expect(formatNumber(1234567.5)).toBe('1.234.567,5');
  });
  it('null/undefined hiện gạch ngang', () => {
    expect(formatNumber(null)).toBe('—');
    expect(formatNumber(undefined)).toBe('—');
  });
});

describe('formatDateOnly', () => {
  it('không lệch ngày theo múi giờ', () => {
    expect(formatDateOnly('2026-03-05')).toBe('05/03/2026');
    expect(formatDateOnly('2026-01-01')).toBe('01/01/2026');
  });
  it('giá trị lạ trả nguyên văn, rỗng trả gạch ngang', () => {
    expect(formatDateOnly('abc')).toBe('abc');
    expect(formatDateOnly(null)).toBe('—');
  });
});

describe('formatDateTime', () => {
  it('đổi UTC sang giờ Việt Nam', () => {
    expect(formatDateTime('2026-03-04T17:30:00Z')).toBe('05/03/2026 00:30');
    expect(formatDateTime('2026-09-25T02:05:00+00:00')).toBe('25/09/2026 09:05');
  });
  it('chuỗi không phải ngày trả nguyên văn', () => {
    expect(formatDateTime('không-phải-ngày')).toBe('không-phải-ngày');
  });
});

describe('formatBytes', () => {
  it('đổi sang đơn vị phù hợp', () => {
    expect(formatBytes(512)).toBe('512 B');
    expect(formatBytes(1536)).toBe('1,5 KB');
    expect(formatBytes(50 * 1024 * 1024)).toBe('50 MB');
  });
});
```

- [ ] **Bước 2: Chạy test, xác nhận fail**

Chạy: `npm run test -- src/lib/format.test.ts`
Kỳ vọng: FAIL, không resolve được `./format`.

- [ ] **Bước 3: Cài đặt**

`src/lib/format.ts`:

```ts
const LOCALE = 'vi-VN';
const numberFormat = new Intl.NumberFormat(LOCALE, { maximumFractionDigits: 2 });
const dateTimeFormat = new Intl.DateTimeFormat(LOCALE, {
  timeZone: 'Asia/Ho_Chi_Minh',
  day: '2-digit',
  month: '2-digit',
  year: 'numeric',
  hour: '2-digit',
  minute: '2-digit',
  hourCycle: 'h23',
});

export const formatNumber = (v: number | null | undefined) => (v == null ? '—' : numberFormat.format(v));

/** DateOnly của API ("2026-03-05") → "05/03/2026". Không đi qua Date để khỏi lệch ngày theo múi giờ. */
export function formatDateOnly(v: string | null | undefined): string {
  if (!v) return '—';
  const m = /^(\d{4})-(\d{2})-(\d{2})$/.exec(v);
  return m ? `${m[3]}/${m[2]}/${m[1]}` : v;
}

/** Thời điểm ISO-8601 → "dd/MM/yyyy HH:mm" theo giờ Việt Nam. */
export function formatDateTime(v: string | null | undefined): string {
  if (!v) return '—';
  const date = new Date(v);
  if (Number.isNaN(date.getTime())) return v;
  const p = Object.fromEntries(dateTimeFormat.formatToParts(date).map((x) => [x.type, x.value]));
  return `${p.day}/${p.month}/${p.year} ${p.hour}:${p.minute}`;
}

export function formatBytes(bytes: number): string {
  if (bytes < 1024) return `${bytes} B`;
  const units = ['KB', 'MB', 'GB'];
  let value = bytes / 1024;
  let i = 0;
  while (value >= 1024 && i < units.length - 1) {
    value /= 1024;
    i++;
  }
  return `${numberFormat.format(Math.round(value * 10) / 10)} ${units[i]}`;
}
```

`src/lib/cn.ts`:

```ts
import { clsx, type ClassValue } from 'clsx';
import { twMerge } from 'tailwind-merge';

/** Ghép class Tailwind; class sau ghi đè class trước cùng nhóm (vd. "px-2" với "px-4"). */
export const cn = (...classes: ClassValue[]) => twMerge(clsx(classes));
```

- [ ] **Bước 4: Chạy test, xác nhận pass**

Chạy: `npm run test -- src/lib/format.test.ts`
Kỳ vọng: PASS 7/7.

- [ ] **Bước 5: Checkpoint.**

---

### Task 4: API client (`apiFetch`, `apiUpload`, ProblemDetails, thông báo lỗi)

**Files:**
- Create: `src/api/errors.ts`, `src/api/client.ts`, `src/api/types.ts`
- Modify: `src/test/setup.ts` (cấu hình client mặc định cho test)
- Test: `src/api/client.test.ts`, `src/api/errors.test.ts`

**Interfaces:**
- Consumes: `env.apiBaseUrl` (Task 2)
- Produces:
  - `interface ProblemDetails { type?: string; title?: string; status?: number; detail?: string; traceId?: string; errors?: Record<string, string[]> }`
  - `class ApiError extends Error { status: number; problem: ProblemDetails; retryAfterSeconds?: number; get fieldErrors(): Record<string, string[]> }`
  - `errorMessage(err: unknown): string`
  - `interface AuthHooks { getAccessToken(): Promise<string | null>; renewAccessToken(): Promise<string | null>; onUnauthenticated(): void }`
  - `configureApiClient(hooks: AuthHooks): void`
  - `apiFetch<T>(path: string, req?: ApiRequest): Promise<T>`, với `ApiRequest = Omit<RequestInit, 'body'> & { json?: unknown; body?: BodyInit }`
  - `apiUpload<T>(path: string, form: FormData, opts?: { onProgress?: (fraction: number) => void; signal?: AbortSignal }): Promise<T>`
  - `interface PagedResult<T> { items: T[]; page: number; pageSize: number; totalCount: number }` (trong `types.ts`)

- [ ] **Bước 1: Viết test lỗi cho `errorMessage`**

`src/api/errors.test.ts`:

```ts
import { describe, expect, it } from 'vitest';
import { ApiError, errorMessage } from './errors';

describe('errorMessage', () => {
  it('lỗi mạng', () => {
    expect(errorMessage(new ApiError(0))).toBe('Không kết nối được máy chủ. Kiểm tra mạng và thử lại.');
  });
  it('403 không có body dùng câu mặc định; 403 có title từ handler thì dùng title', () => {
    expect(errorMessage(new ApiError(403))).toBe('Bạn không có quyền thực hiện thao tác này.');
    expect(
      errorMessage(new ApiError(403, { type: 'https://profitbrain/errors/forbidden', title: 'Không thể sửa vai trò hệ thống.' })),
    ).toBe('Không thể sửa vai trò hệ thống.');
  });
  it('413 từ Kestrel (body tiếng Anh) vẫn ra tiếng Việt', () => {
    expect(errorMessage(new ApiError(413, { title: 'Payload Too Large' }))).toBe('File vượt quá giới hạn 50 MB.');
  });
  it('503 dùng Retry-After', () => {
    expect(errorMessage(new ApiError(503, {}, 30))).toBe('Dịch vụ tạm thời gián đoạn. Vui lòng thử lại sau 30 giây.');
  });
  it('500 kèm traceId để tra log', () => {
    expect(errorMessage(new ApiError(500, { title: 'Lỗi hệ thống', traceId: '00-ab' }))).toBe(
      'Lỗi hệ thống (mã tra cứu: 00-ab).',
    );
  });
  it('409/404/400 dùng title của server', () => {
    expect(errorMessage(new ApiError(409, { title: 'Đã có dataset tên này.' }))).toBe('Đã có dataset tên này.');
  });
  it('lỗi không phải ApiError', () => {
    expect(errorMessage(new Error('x'))).toBe('Đã có lỗi không mong muốn. Vui lòng thử lại.');
  });
});
```

- [ ] **Bước 2: Viết test lỗi cho client**

`src/api/client.test.ts`:

```ts
import { http, HttpResponse } from 'msw';
import { describe, expect, it, vi } from 'vitest';
import { API } from '@/test/msw/handlers';
import { server } from '@/test/msw/server';
import { apiFetch, apiUpload, configureApiClient, type AuthHooks } from './client';
import { ApiError } from './errors';

function setup(overrides: Partial<AuthHooks> = {}) {
  const hooks = {
    getAccessToken: vi.fn(async () => 'old'),
    renewAccessToken: vi.fn(async (): Promise<string | null> => 'new'),
    onUnauthenticated: vi.fn(),
    ...overrides,
  };
  configureApiClient(hooks);
  return hooks;
}

describe('apiFetch', () => {
  it('gửi Bearer token và JSON body, trả JSON', async () => {
    setup();
    let seen: { auth: string | null; body: unknown } | undefined;
    server.use(
      http.post(`${API}/things`, async ({ request }) => {
        seen = { auth: request.headers.get('Authorization'), body: await request.json() };
        return HttpResponse.json({ id: 1 }, { status: 201 });
      }),
    );

    await expect(apiFetch('/things', { method: 'POST', json: { name: 'A' } })).resolves.toEqual({ id: 1 });
    expect(seen).toEqual({ auth: 'Bearer old', body: { name: 'A' } });
  });

  it('204 trả undefined', async () => {
    setup();
    server.use(http.delete(`${API}/things/1`, () => new HttpResponse(null, { status: 204 })));
    await expect(apiFetch('/things/1', { method: 'DELETE' })).resolves.toBeUndefined();
  });

  it('400 ProblemDetails → ApiError có fieldErrors', async () => {
    setup();
    server.use(
      http.post(`${API}/things`, () =>
        HttpResponse.json(
          { title: 'Dữ liệu không hợp lệ', status: 400, errors: { name: ['Tên không được để trống'] } },
          { status: 400 },
        ),
      ),
    );
    const err = await apiFetch('/things', { method: 'POST', json: {} }).catch((e: unknown) => e);
    expect(err).toBeInstanceOf(ApiError);
    expect((err as ApiError).fieldErrors).toEqual({ name: ['Tên không được để trống'] });
  });

  it('403 body rỗng vẫn tạo ApiError', async () => {
    setup();
    server.use(http.get(`${API}/secret`, () => new HttpResponse(null, { status: 403 })));
    await expect(apiFetch('/secret')).rejects.toMatchObject({ status: 403, problem: {} });
  });

  it('401 → renew một lần rồi thử lại bằng token mới', async () => {
    const hooks = setup();
    server.use(
      http.get(`${API}/me`, ({ request }) =>
        request.headers.get('Authorization') === 'Bearer new'
          ? HttpResponse.json({ ok: true })
          : new HttpResponse(null, { status: 401 }),
      ),
    );
    await expect(apiFetch('/me')).resolves.toEqual({ ok: true });
    expect(hooks.renewAccessToken).toHaveBeenCalledTimes(1);
    expect(hooks.onUnauthenticated).not.toHaveBeenCalled();
  });

  it('renew thất bại → onUnauthenticated chỉ gọi 1 lần dù nhiều request song song', async () => {
    const hooks = setup({ renewAccessToken: vi.fn(async () => null) });
    server.use(http.get(`${API}/me`, () => new HttpResponse(null, { status: 401 })));
    await Promise.allSettled([apiFetch('/me'), apiFetch('/me'), apiFetch('/me')]);
    expect(hooks.onUnauthenticated).toHaveBeenCalledTimes(1);
  });

  it('lỗi mạng → ApiError status 0', async () => {
    setup();
    server.use(http.get(`${API}/me`, () => HttpResponse.error()));
    await expect(apiFetch('/me')).rejects.toMatchObject({ status: 0 });
  });

  it('503 đọc header Retry-After', async () => {
    setup();
    server.use(http.get(`${API}/me`, () => new HttpResponse(null, { status: 503, headers: { 'Retry-After': '30' } })));
    await expect(apiFetch('/me')).rejects.toMatchObject({ status: 503, retryAfterSeconds: 30 });
  });
});

describe('apiUpload', () => {
  it('gửi multipart kèm Bearer, trả JSON 202', async () => {
    setup();
    let auth: string | null = null;
    server.use(
      http.post(`${API}/datasets/d1/uploads`, ({ request }) => {
        auth = request.headers.get('Authorization');
        return HttpResponse.json({ versionId: 'v1' }, { status: 202 });
      }),
    );
    const form = new FormData();
    form.append('file', new File(['a;b'], 'doanh-thu.csv'));
    await expect(apiUpload('/datasets/d1/uploads', form)).resolves.toEqual({ versionId: 'v1' });
    expect(auth).toBe('Bearer old');
  });

  it('413 → ApiError 413', async () => {
    setup();
    server.use(
      http.post(`${API}/datasets/d1/uploads`, () => HttpResponse.json({ title: 'Payload Too Large' }, { status: 413 })),
    );
    await expect(apiUpload('/datasets/d1/uploads', new FormData())).rejects.toMatchObject({ status: 413 });
  });

  it('kết nối bị cắt (Kestrel chặn file quá lớn) → ApiError status 0', async () => {
    setup();
    server.use(http.post(`${API}/datasets/d1/uploads`, () => HttpResponse.error()));
    await expect(apiUpload('/datasets/d1/uploads', new FormData())).rejects.toMatchObject({ status: 0 });
  });
});
```

- [ ] **Bước 3: Chạy test, xác nhận fail**

Chạy: `npm run test -- src/api`
Kỳ vọng: FAIL, không resolve được `./client`, `./errors`.

- [ ] **Bước 4: Cài đặt**

`src/api/errors.ts`:

```ts
/** RFC 9457. Với 404/403/409 backend đặt message ở `title`; 400 có `errors` theo tên field camelCase. */
export interface ProblemDetails {
  type?: string;
  title?: string;
  status?: number;
  detail?: string;
  traceId?: string;
  errors?: Record<string, string[]>;
}

export class ApiError extends Error {
  constructor(
    readonly status: number,
    readonly problem: ProblemDetails = {},
    readonly retryAfterSeconds?: number,
  ) {
    super(problem.title ?? `HTTP ${status}`);
    this.name = 'ApiError';
  }

  get fieldErrors(): Record<string, string[]> {
    return this.problem.errors ?? {};
  }
}

export async function toApiError(res: Response): Promise<ApiError> {
  let problem: ProblemDetails = {};
  const text = await res.text().catch(() => '');
  if (text) {
    try {
      problem = JSON.parse(text) as ProblemDetails;
    } catch {
      // Body không phải JSON (vd. trang lỗi của proxy): bỏ qua, dùng thông báo theo status.
    }
  }
  const retryAfter = Number(res.headers.get('Retry-After'));
  return new ApiError(res.status, problem, Number.isFinite(retryAfter) && retryAfter > 0 ? retryAfter : undefined);
}

export function errorMessage(err: unknown): string {
  if (!(err instanceof ApiError)) return 'Đã có lỗi không mong muốn. Vui lòng thử lại.';
  const { status, problem } = err;
  if (status === 0) return 'Không kết nối được máy chủ. Kiểm tra mạng và thử lại.';
  if (status === 401) return 'Phiên đăng nhập đã hết hạn. Vui lòng đăng nhập lại.';
  if (status === 403)
    return problem.title && problem.type?.endsWith('/forbidden')
      ? problem.title
      : 'Bạn không có quyền thực hiện thao tác này.';
  if (status === 413) return 'File vượt quá giới hạn 50 MB.';
  if (status === 503) return `Dịch vụ tạm thời gián đoạn. Vui lòng thử lại sau ${err.retryAfterSeconds ?? 30} giây.`;
  if (status >= 500)
    return problem.traceId ? `Lỗi hệ thống (mã tra cứu: ${problem.traceId}).` : 'Lỗi hệ thống. Vui lòng thử lại sau.';
  return problem.title ?? `Yêu cầu thất bại (HTTP ${status}).`;
}
```

`src/api/types.ts`:

```ts
export interface PagedResult<T> {
  items: T[];
  page: number;
  pageSize: number;
  totalCount: number;
}
```

`src/api/client.ts`:

```ts
import { env } from '@/config/env';
import { ApiError, toApiError } from './errors';

export interface AuthHooks {
  getAccessToken: () => Promise<string | null>;
  /** Phải là single-flight: nhiều lời gọi đồng thời dùng chung một lần refresh (quyết định #14 backend). */
  renewAccessToken: () => Promise<string | null>;
  onUnauthenticated: () => void;
}

let hooks: AuthHooks = {
  getAccessToken: async () => null,
  renewAccessToken: async () => null,
  onUnauthenticated: () => {},
};
let redirecting = false;

export function configureApiClient(next: AuthHooks) {
  hooks = next;
  redirecting = false;
}

export const apiUrl = (path: string) => `${env.apiBaseUrl}${path}`;

export type ApiRequest = Omit<RequestInit, 'body'> & { json?: unknown; body?: BodyInit };

function signalUnauthenticated() {
  // Nhiều request cùng 401 chỉ được kích hoạt một lần chuyển trang đăng nhập.
  if (redirecting) return;
  redirecting = true;
  hooks.onUnauthenticated();
}

/** Thử với token hiện tại; 401 → renew một lần rồi thử lại; vẫn 401 → đăng nhập lại. */
async function withAuthRetry<R extends { status: number }>(attempt: (token: string | null) => Promise<R>): Promise<R> {
  let res = await attempt(await hooks.getAccessToken());
  if (res.status === 401) {
    const fresh = await hooks.renewAccessToken();
    if (fresh) res = await attempt(fresh);
    if (res.status === 401) signalUnauthenticated();
  }
  return res;
}

async function send(path: string, req: ApiRequest, token: string | null): Promise<Response> {
  const { json, body: rawBody, headers: rawHeaders, ...init } = req;
  const headers = new Headers(rawHeaders);
  headers.set('Accept', 'application/json');
  if (token) headers.set('Authorization', `Bearer ${token}`);
  let body = rawBody;
  if (json !== undefined) {
    headers.set('Content-Type', 'application/json');
    body = JSON.stringify(json);
  }
  try {
    return await fetch(apiUrl(path), { ...init, headers, body });
  } catch (e) {
    if (e instanceof DOMException && e.name === 'AbortError') throw e;
    throw new ApiError(0, { title: 'Không kết nối được máy chủ' });
  }
}

export async function apiFetch<T>(path: string, req: ApiRequest = {}): Promise<T> {
  const res = await withAuthRetry((token) => send(path, req, token));
  if (!res.ok) throw await toApiError(res);
  const text = await res.text();
  return (text ? JSON.parse(text) : undefined) as T;
}

interface XhrResult {
  status: number;
  text: string;
  retryAfter: string | null;
}

/** Upload multipart có báo tiến độ (fetch không hỗ trợ upload progress). */
export async function apiUpload<T>(
  path: string,
  form: FormData,
  opts: { onProgress?: (fraction: number) => void; signal?: AbortSignal } = {},
): Promise<T> {
  const attempt = (token: string | null) =>
    new Promise<XhrResult>((resolve, reject) => {
      if (opts.signal?.aborted) return reject(new DOMException('Đã hủy upload', 'AbortError'));
      const xhr = new XMLHttpRequest();
      xhr.open('POST', apiUrl(path));
      xhr.setRequestHeader('Accept', 'application/json');
      if (token) xhr.setRequestHeader('Authorization', `Bearer ${token}`);
      xhr.upload.onprogress = (e) => {
        if (e.lengthComputable) opts.onProgress?.(e.loaded / e.total);
      };
      xhr.onload = () =>
        resolve({ status: xhr.status, text: xhr.responseText, retryAfter: xhr.getResponseHeader('Retry-After') });
      // Kestrel có thể cắt kết nối khi body quá lớn → trình duyệt chỉ thấy lỗi mạng.
      xhr.onerror = () => reject(new ApiError(0, { title: 'Không kết nối được máy chủ' }));
      xhr.onabort = () => reject(new DOMException('Đã hủy upload', 'AbortError'));
      opts.signal?.addEventListener('abort', () => xhr.abort(), { once: true });
      xhr.send(form);
    });

  const res = await withAuthRetry(attempt);
  if (res.status < 200 || res.status >= 300) {
    const headers = res.retryAfter ? { 'Retry-After': res.retryAfter } : undefined;
    throw await toApiError(new Response(res.text || null, { status: res.status, headers }));
  }
  return (res.text ? JSON.parse(res.text) : undefined) as T;
}
```

`src/test/setup.ts`: thêm cấu hình mặc định để mọi test component gọi API đều có token giả:

```ts
import '@testing-library/jest-dom/vitest';
import { cleanup } from '@testing-library/react';
import { afterAll, afterEach, beforeAll, beforeEach } from 'vitest';
import { configureApiClient } from '@/api/client';
import { server } from './msw/server';

beforeAll(() => server.listen({ onUnhandledRequest: 'error' }));
beforeEach(() =>
  configureApiClient({
    getAccessToken: async () => 'test-token',
    renewAccessToken: async () => null,
    onUnauthenticated: () => {},
  }),
);
afterEach(() => {
  cleanup();
  server.resetHandlers();
});
afterAll(() => server.close());
```

- [ ] **Bước 5: Chạy test, xác nhận pass**

Chạy: `npm run test -- src/api`
Kỳ vọng: PASS 18/18 (7 ở `errors.test.ts` và 11 ở `client.test.ts`).

- [ ] **Bước 6: Checkpoint.**

---

### Task 5: Bộ UI cơ bản

**Files:**
- Create trong `src/components/ui/`: `Button.tsx`, `Spinner.tsx`, `Input.tsx`, `Select.tsx`, `Checkbox.tsx`, `Field.tsx`, `Badge.tsx`, `Dialog.tsx`, `ConfirmDialog.tsx`, `Pagination.tsx`, `EmptyState.tsx`, `PageHeader.tsx`, `FullPage.tsx`, `Table.tsx`
- Test: `src/components/ui/Button.test.tsx`, `src/components/ui/Pagination.test.tsx`, `src/components/ui/ConfirmDialog.test.tsx`

**Interfaces:**
- Consumes: `cn`, `formatNumber` (Task 3)
- Produces (props chính xác):
  - `Button(props: ComponentProps<'button'> & { variant?: 'primary' | 'secondary' | 'danger' | 'ghost'; size?: 'sm' | 'md'; loading?: boolean })`
  - `Spinner({ className?: string })`
  - `Input(props: ComponentProps<'input'>)`, `Select(props: ComponentProps<'select'>)`, `Checkbox(props: Omit<ComponentProps<'input'>, 'type'> & { label: ReactNode })`
  - `Field({ label: string; htmlFor: string; error?: string; hint?: ReactNode; required?: boolean; children: ReactNode })`
  - `Badge({ tone?: 'neutral' | 'success' | 'warning' | 'danger' | 'info'; children: ReactNode })`
  - `Dialog({ open: boolean; onOpenChange(open: boolean): void; title: string; description?: string; size?: 'md' | 'lg'; children: ReactNode; footer?: ReactNode })`
  - `ConfirmDialog({ open; onOpenChange; title: string; description: ReactNode; confirmLabel: string; tone?: 'primary' | 'danger'; loading?: boolean; onConfirm(): void })`
  - `Pagination({ page: number; pageSize: number; totalCount: number; onPageChange(page: number): void })`
  - `EmptyState({ icon?: LucideIcon; title: string; description?: ReactNode; action?: ReactNode })`
  - `PageHeader({ title: string; description?: ReactNode; actions?: ReactNode })`
  - `FullPageSpinner({ label: string })`, `FullPageMessage({ title: string; description?: ReactNode; action?: ReactNode })`
  - `Table`, `THead`, `TBody`, `Tr`, `Th`, `Td` (bọc thẻ bảng HTML, nhận `ComponentProps` tương ứng)

- [ ] **Bước 1: Viết test lỗi**

`src/components/ui/Button.test.tsx`:

```tsx
import { render, screen } from '@testing-library/react';
import { describe, expect, it } from 'vitest';
import { Button } from './Button';

describe('Button', () => {
  it('loading thì disabled và báo aria-busy', () => {
    render(<Button loading>Lưu</Button>);
    const button = screen.getByRole('button', { name: 'Lưu' });
    expect(button).toBeDisabled();
    expect(button).toHaveAttribute('aria-busy', 'true');
  });
  it('mặc định type="button" để không submit form ngoài ý muốn', () => {
    render(<Button>Hủy</Button>);
    expect(screen.getByRole('button', { name: 'Hủy' })).toHaveAttribute('type', 'button');
  });
});
```

`src/components/ui/Pagination.test.tsx`:

```tsx
import { render, screen } from '@testing-library/react';
import userEvent from '@testing-library/user-event';
import { describe, expect, it, vi } from 'vitest';
import { Pagination } from './Pagination';

describe('Pagination', () => {
  it('hiện số trang, tổng số mục và khóa nút ở biên', async () => {
    const onPageChange = vi.fn();
    render(<Pagination page={1} pageSize={20} totalCount={45} onPageChange={onPageChange} />);
    expect(screen.getByText('Trang 1/3 · 45 mục')).toBeInTheDocument();
    expect(screen.getByRole('button', { name: 'Trước' })).toBeDisabled();
    await userEvent.click(screen.getByRole('button', { name: 'Sau' }));
    expect(onPageChange).toHaveBeenCalledWith(2);
  });
  it('danh sách rỗng vẫn là 1 trang', () => {
    render(<Pagination page={1} pageSize={20} totalCount={0} onPageChange={() => {}} />);
    expect(screen.getByText('Trang 1/1 · 0 mục')).toBeInTheDocument();
    expect(screen.getByRole('button', { name: 'Sau' })).toBeDisabled();
  });
});
```

`src/components/ui/ConfirmDialog.test.tsx`:

```tsx
import { render, screen } from '@testing-library/react';
import userEvent from '@testing-library/user-event';
import { describe, expect, it, vi } from 'vitest';
import { ConfirmDialog } from './ConfirmDialog';

describe('ConfirmDialog', () => {
  it('bấm xác nhận gọi onConfirm, bấm Hủy đóng dialog', async () => {
    const onConfirm = vi.fn();
    const onOpenChange = vi.fn();
    render(
      <ConfirmDialog
        open
        onOpenChange={onOpenChange}
        title="Xóa dataset?"
        description="Không hoàn tác được."
        confirmLabel="Xóa"
        tone="danger"
        onConfirm={onConfirm}
      />,
    );
    expect(screen.getByRole('dialog', { name: 'Xóa dataset?' })).toBeInTheDocument();
    await userEvent.click(screen.getByRole('button', { name: 'Xóa' }));
    expect(onConfirm).toHaveBeenCalledOnce();
    await userEvent.click(screen.getByRole('button', { name: 'Hủy' }));
    expect(onOpenChange).toHaveBeenCalledWith(false);
  });
});
```

- [ ] **Bước 2: Chạy test, xác nhận fail**

Chạy: `npm run test -- src/components/ui`
Kỳ vọng: FAIL, không resolve được component.

- [ ] **Bước 3: Cài đặt**

`Spinner.tsx`:

```tsx
import { LoaderCircle } from 'lucide-react';
import { cn } from '@/lib/cn';

export function Spinner({ className }: { className?: string }) {
  return <LoaderCircle aria-hidden className={cn('size-4 animate-spin', className)} />;
}
```

`Button.tsx`:

```tsx
import type { ComponentProps } from 'react';
import { cn } from '@/lib/cn';
import { Spinner } from './Spinner';

const variants = {
  primary: 'bg-brand-600 text-white hover:bg-brand-700 disabled:bg-brand-600/50',
  secondary: 'border border-slate-300 bg-white text-slate-700 hover:bg-slate-50 disabled:text-slate-400',
  danger: 'bg-red-600 text-white hover:bg-red-700 disabled:bg-red-600/50',
  ghost: 'text-slate-600 hover:bg-slate-100 disabled:text-slate-400',
} as const;
const sizes = { sm: 'h-8 px-3 text-sm', md: 'h-10 px-4 text-sm' } as const;

type ButtonProps = ComponentProps<'button'> & {
  variant?: keyof typeof variants;
  size?: keyof typeof sizes;
  loading?: boolean;
};

export function Button({
  variant = 'primary',
  size = 'md',
  loading = false,
  disabled,
  type = 'button',
  className,
  children,
  ...props
}: ButtonProps) {
  return (
    <button
      type={type}
      disabled={disabled || loading}
      aria-busy={loading || undefined}
      className={cn(
        'inline-flex items-center justify-center gap-2 rounded-lg font-medium transition-colors focus-visible:outline-2 focus-visible:outline-offset-2 focus-visible:outline-brand-500 disabled:cursor-not-allowed',
        variants[variant],
        sizes[size],
        className,
      )}
      {...props}
    >
      {loading && <Spinner />}
      {children}
    </button>
  );
}
```

`Input.tsx`:

```tsx
import type { ComponentProps } from 'react';
import { cn } from '@/lib/cn';

export const inputClass =
  'block w-full rounded-lg border border-slate-300 bg-white px-3 py-2 text-sm shadow-xs placeholder:text-slate-400 focus:border-brand-500 focus:outline-none focus:ring-2 focus:ring-brand-100 aria-invalid:border-red-500 disabled:bg-slate-100';

export function Input({ className, ...props }: ComponentProps<'input'>) {
  return <input className={cn(inputClass, className)} {...props} />;
}
```

`Select.tsx`:

```tsx
import type { ComponentProps } from 'react';
import { cn } from '@/lib/cn';
import { inputClass } from './Input';

export function Select({ className, ...props }: ComponentProps<'select'>) {
  return <select className={cn(inputClass, 'pr-8', className)} {...props} />;
}
```

`Checkbox.tsx`:

```tsx
import { useId, type ComponentProps, type ReactNode } from 'react';

export function Checkbox({ label, id, ...props }: Omit<ComponentProps<'input'>, 'type'> & { label: ReactNode }) {
  const fallbackId = useId();
  const inputId = id ?? fallbackId;
  return (
    <label htmlFor={inputId} className="flex cursor-pointer items-start gap-2 text-sm text-slate-700">
      <input id={inputId} type="checkbox" className="mt-0.5 size-4 rounded border-slate-300 accent-brand-600" {...props} />
      <span>{label}</span>
    </label>
  );
}
```

`Field.tsx`:

```tsx
import type { ReactNode } from 'react';

interface FieldProps {
  label: string;
  htmlFor: string;
  error?: string;
  hint?: ReactNode;
  required?: boolean;
  children: ReactNode;
}

export function Field({ label, htmlFor, error, hint, required, children }: FieldProps) {
  return (
    <div className="space-y-1.5">
      <label htmlFor={htmlFor} className="block text-sm font-medium text-slate-700">
        {label}
        {required && (
          <span aria-hidden className="ml-0.5 text-red-600">
            *
          </span>
        )}
      </label>
      {children}
      {error ? (
        <p role="alert" className="text-sm text-red-600">
          {error}
        </p>
      ) : (
        hint && <p className="text-xs text-slate-500">{hint}</p>
      )}
    </div>
  );
}
```

`Badge.tsx`:

```tsx
import type { ReactNode } from 'react';
import { cn } from '@/lib/cn';

const tones = {
  neutral: 'bg-slate-100 text-slate-700',
  success: 'bg-emerald-50 text-emerald-700',
  warning: 'bg-amber-50 text-amber-800',
  danger: 'bg-red-50 text-red-700',
  info: 'bg-brand-50 text-brand-700',
} as const;

export type BadgeTone = keyof typeof tones;

export function Badge({ tone = 'neutral', children }: { tone?: BadgeTone; children: ReactNode }) {
  return (
    <span className={cn('inline-flex items-center rounded-full px-2 py-0.5 text-xs font-medium', tones[tone])}>
      {children}
    </span>
  );
}
```

`Dialog.tsx`:

```tsx
import * as RadixDialog from '@radix-ui/react-dialog';
import { X } from 'lucide-react';
import type { ReactNode } from 'react';
import { cn } from '@/lib/cn';

interface DialogProps {
  open: boolean;
  onOpenChange: (open: boolean) => void;
  title: string;
  description?: string;
  size?: 'md' | 'lg';
  children: ReactNode;
  footer?: ReactNode;
}

export function Dialog({ open, onOpenChange, title, description, size = 'md', children, footer }: DialogProps) {
  return (
    <RadixDialog.Root open={open} onOpenChange={onOpenChange}>
      <RadixDialog.Portal>
        <RadixDialog.Overlay className="fixed inset-0 z-40 bg-slate-900/40" />
        <RadixDialog.Content
          {...(description ? {} : { 'aria-describedby': undefined })}
          className={cn(
            'fixed top-1/2 left-1/2 z-50 max-h-[90vh] w-[calc(100vw-2rem)] -translate-x-1/2 -translate-y-1/2 overflow-y-auto rounded-xl bg-white p-6 shadow-xl focus:outline-none',
            size === 'lg' ? 'max-w-3xl' : 'max-w-md',
          )}
        >
          <div className="mb-4 flex items-start justify-between gap-4">
            <div>
              <RadixDialog.Title className="text-lg font-semibold">{title}</RadixDialog.Title>
              {description && (
                <RadixDialog.Description className="mt-1 text-sm text-slate-500">{description}</RadixDialog.Description>
              )}
            </div>
            <RadixDialog.Close className="rounded-md p-1 text-slate-400 hover:bg-slate-100" aria-label="Đóng">
              <X className="size-4" />
            </RadixDialog.Close>
          </div>
          {children}
          {footer && <div className="mt-6 flex justify-end gap-2">{footer}</div>}
        </RadixDialog.Content>
      </RadixDialog.Portal>
    </RadixDialog.Root>
  );
}
```

`ConfirmDialog.tsx`:

```tsx
import type { ReactNode } from 'react';
import { Button } from './Button';
import { Dialog } from './Dialog';

interface ConfirmDialogProps {
  open: boolean;
  onOpenChange: (open: boolean) => void;
  title: string;
  description: ReactNode;
  confirmLabel: string;
  tone?: 'primary' | 'danger';
  loading?: boolean;
  onConfirm: () => void;
}

export function ConfirmDialog({
  open,
  onOpenChange,
  title,
  description,
  confirmLabel,
  tone = 'primary',
  loading,
  onConfirm,
}: ConfirmDialogProps) {
  return (
    <Dialog
      open={open}
      onOpenChange={onOpenChange}
      title={title}
      footer={
        <>
          <Button variant="secondary" onClick={() => onOpenChange(false)} disabled={loading}>
            Hủy
          </Button>
          <Button variant={tone} onClick={onConfirm} loading={loading}>
            {confirmLabel}
          </Button>
        </>
      }
    >
      <div className="text-sm text-slate-600">{description}</div>
    </Dialog>
  );
}
```

`Pagination.tsx`:

```tsx
import { formatNumber } from '@/lib/format';
import { Button } from './Button';

interface PaginationProps {
  page: number;
  pageSize: number;
  totalCount: number;
  onPageChange: (page: number) => void;
}

export function Pagination({ page, pageSize, totalCount, onPageChange }: PaginationProps) {
  const totalPages = Math.max(1, Math.ceil(totalCount / pageSize));
  return (
    <nav aria-label="Phân trang" className="flex items-center justify-between gap-4 text-sm text-slate-600">
      <span>
        Trang {page}/{totalPages} · {formatNumber(totalCount)} mục
      </span>
      <div className="flex gap-2">
        <Button variant="secondary" size="sm" disabled={page <= 1} onClick={() => onPageChange(page - 1)}>
          Trước
        </Button>
        <Button variant="secondary" size="sm" disabled={page >= totalPages} onClick={() => onPageChange(page + 1)}>
          Sau
        </Button>
      </div>
    </nav>
  );
}
```

`EmptyState.tsx`:

```tsx
import type { LucideIcon } from 'lucide-react';
import type { ReactNode } from 'react';

interface EmptyStateProps {
  icon?: LucideIcon;
  title: string;
  description?: ReactNode;
  action?: ReactNode;
}

export function EmptyState({ icon: Icon, title, description, action }: EmptyStateProps) {
  return (
    <div className="flex flex-col items-center rounded-xl border border-dashed border-slate-300 bg-white px-6 py-12 text-center">
      {Icon && <Icon aria-hidden className="mb-3 size-8 text-slate-400" />}
      <p className="font-medium text-slate-800">{title}</p>
      {description && <div className="mt-1 max-w-md text-sm text-slate-500">{description}</div>}
      {action && <div className="mt-4">{action}</div>}
    </div>
  );
}
```

`PageHeader.tsx`:

```tsx
import type { ReactNode } from 'react';

export function PageHeader({ title, description, actions }: { title: string; description?: ReactNode; actions?: ReactNode }) {
  return (
    <div className="mb-6 flex flex-col gap-3 sm:flex-row sm:items-end sm:justify-between">
      <div>
        <h1 className="text-2xl font-semibold text-slate-900">{title}</h1>
        {description && <div className="mt-1 text-sm text-slate-500">{description}</div>}
      </div>
      {actions && <div className="flex flex-wrap gap-2">{actions}</div>}
    </div>
  );
}
```

`FullPage.tsx`:

```tsx
import type { ReactNode } from 'react';
import { Spinner } from './Spinner';

export function FullPageSpinner({ label }: { label: string }) {
  return (
    <div role="status" className="flex min-h-screen items-center justify-center gap-3 text-slate-600">
      <Spinner className="size-5" />
      <span>{label}</span>
    </div>
  );
}

export function FullPageMessage({ title, description, action }: { title: string; description?: ReactNode; action?: ReactNode }) {
  return (
    <div className="flex min-h-screen items-center justify-center p-6">
      <div className="max-w-md rounded-xl bg-white p-8 text-center shadow-sm">
        <h1 className="text-lg font-semibold">{title}</h1>
        {description && <div className="mt-2 text-sm text-slate-600">{description}</div>}
        {action && <div className="mt-6">{action}</div>}
      </div>
    </div>
  );
}
```

`Table.tsx`:

```tsx
import type { ComponentProps } from 'react';
import { cn } from '@/lib/cn';

export const Table = ({ className, ...p }: ComponentProps<'table'>) => (
  <div className="overflow-x-auto rounded-xl border border-slate-200 bg-white">
    <table className={cn('min-w-full divide-y divide-slate-200 text-sm', className)} {...p} />
  </div>
);
export const THead = (p: ComponentProps<'thead'>) => <thead className="bg-slate-50" {...p} />;
export const TBody = (p: ComponentProps<'tbody'>) => <tbody className="divide-y divide-slate-100" {...p} />;
export const Tr = ({ className, ...p }: ComponentProps<'tr'>) => <tr className={cn('hover:bg-slate-50/60', className)} {...p} />;
export const Th = ({ className, ...p }: ComponentProps<'th'>) => (
  <th scope="col" className={cn('px-4 py-3 text-left font-medium whitespace-nowrap text-slate-600', className)} {...p} />
);
export const Td = ({ className, ...p }: ComponentProps<'td'>) => (
  <td className={cn('px-4 py-3 align-top text-slate-700', className)} {...p} />
);
```

- [ ] **Bước 4: Chạy test, xác nhận pass**

Chạy: `npm run test -- src/components/ui && npm run lint`
Kỳ vọng: PASS 5/5, lint không lỗi.

- [ ] **Bước 5: Checkpoint.**

---

### Task 6: Đăng nhập OIDC (Authorization Code + PKCE)

**Files:**
- Create: `src/auth/oidc.ts`, `src/auth/tokenSession.ts`, `src/auth/returnTo.ts`, `src/auth/authContext.ts`, `src/auth/AuthProvider.tsx`, `src/auth/RequireAuth.tsx`, `src/auth/CallbackPage.tsx`, `src/test/fakeUserManager.ts`, `src/test/render.tsx`
- Test: `src/auth/oidc.test.ts`, `src/auth/tokenSession.test.ts`, `src/auth/returnTo.test.ts`, `src/auth/AuthProvider.test.tsx`, `src/auth/RequireAuth.test.tsx`, `src/auth/CallbackPage.test.tsx`

**Interfaces:**
- Consumes: `env` (Task 2), `Button`, `FullPageSpinner`, `FullPageMessage` (Task 5)
- Produces:
  - `SCOPES`, `createUserManager(): UserManager`, `userManager: UserManager`
  - `createTokenSession(um: Pick<UserManager, 'getUser' | 'signinSilent'>): { getAccessToken(): Promise<string | null>; renew(): Promise<string | null> }`
  - `safeReturnTo(value: unknown): string`, `currentPath(): string`
  - `type AuthStatus = 'loading' | 'authenticated' | 'anonymous'`
  - `interface AuthContextValue { status: AuthStatus; user: User | null; signIn(returnTo?: string): Promise<void>; signOut(): Promise<void>; completeSignin(url: string): Promise<string> }`
  - `AuthContext`, `useAuth(): AuthContextValue`
  - `AuthProvider({ userManager, onAccessTokenExpiring?, children })`, `RequireAuth({ children })`, `CallbackPage()`
  - Test helper: `fakeAuth(overrides?)`, `renderApp(ui, { route?, path?, auth?, routes? })` trả về `{ router, queryClient, auth, ...RenderResult }`, `createFakeUserManager(overrides?)`

- [ ] **Bước 1: Viết test lỗi cho phần thuần (`returnTo`, `tokenSession`, `oidc`)**

`src/auth/returnTo.test.ts`:

```ts
import { describe, expect, it } from 'vitest';
import { safeReturnTo } from './returnTo';

describe('safeReturnTo', () => {
  it('giữ đường dẫn nội bộ kèm query và hash', () => {
    expect(safeReturnTo('/datasets/1?tab=preview#x')).toBe('/datasets/1?tab=preview#x');
  });
  it.each(['//evil.com', '/\\evil.com', 'https://evil.com', '', 42, undefined, '/callback', '/callback?code=1'])(
    'chặn %s',
    (value) => {
      expect(safeReturnTo(value)).toBe('/');
    },
  );
});
```

`src/auth/tokenSession.test.ts`:

```ts
import { describe, expect, it, vi } from 'vitest';
import { createTokenSession } from './tokenSession';

type FakeUser = { access_token: string; expired: boolean; expires_in: number };

function manager(user: FakeUser | null, silent: () => Promise<unknown> = async () => ({ access_token: 'new' })) {
  return { getUser: vi.fn(async () => user), signinSilent: vi.fn(silent) };
}

describe('createTokenSession', () => {
  it('nhiều lời gọi đồng thời chỉ refresh một lần', async () => {
    let resolve!: (u: unknown) => void;
    const um = manager({ access_token: 'old', expired: true, expires_in: 0 }, () => new Promise((r) => (resolve = r)));
    const session = createTokenSession(um as never);

    const calls = [session.renew(), session.renew(), session.getAccessToken()];
    resolve({ access_token: 'new' });

    await expect(Promise.all(calls)).resolves.toEqual(['new', 'new', 'new']);
    expect(um.signinSilent).toHaveBeenCalledTimes(1);
  });

  it('refresh xong thì lần renew sau gọi lại signinSilent', async () => {
    const um = manager(null);
    const session = createTokenSession(um as never);
    await session.renew();
    await session.renew();
    expect(um.signinSilent).toHaveBeenCalledTimes(2);
  });

  it('token còn hạn trả luôn, không refresh', async () => {
    const um = manager({ access_token: 'old', expired: false, expires_in: 600 });
    await expect(createTokenSession(um as never).getAccessToken()).resolves.toBe('old');
    expect(um.signinSilent).not.toHaveBeenCalled();
  });

  it('token còn dưới 30 giây thì refresh trước', async () => {
    const um = manager({ access_token: 'old', expired: false, expires_in: 10 });
    await expect(createTokenSession(um as never).getAccessToken()).resolves.toBe('new');
  });

  it('chưa đăng nhập trả null', async () => {
    const um = manager(null);
    await expect(createTokenSession(um as never).getAccessToken()).resolves.toBeNull();
    expect(um.signinSilent).not.toHaveBeenCalled();
  });

  it('refresh lỗi (refresh token bị thu hồi) trả null', async () => {
    const um = manager(null, async () => {
      throw new Error('invalid_grant');
    });
    await expect(createTokenSession(um as never).renew()).resolves.toBeNull();
  });
});
```

`src/auth/oidc.test.ts`:

```ts
import { User } from 'oidc-client-ts';
import { describe, expect, it } from 'vitest';
import { createUserManager, SCOPES } from './oidc';

describe('createUserManager', () => {
  it('PKCE code flow, không tự renew', () => {
    const { settings } = createUserManager();
    expect(settings.client_id).toBe('profitbrain-spa');
    expect(settings.response_type).toBe('code');
    expect(settings.scope).toBe(SCOPES);
    expect(settings.redirect_uri).toBe('http://localhost:5173/callback');
    expect(settings.post_logout_redirect_uri).toBe('http://localhost:5173/');
    expect(settings.automaticSilentRenew).toBe(false);
  });

  it('token chỉ nằm trong bộ nhớ, không ghi vào localStorage/sessionStorage', async () => {
    const um = createUserManager();
    await um.storeUser(new User({ access_token: 'secret', token_type: 'Bearer', profile: { sub: 'u' } as never }));

    expect((await um.getUser())?.access_token).toBe('secret');
    const keys = [...Object.keys(localStorage), ...Object.keys(sessionStorage)];
    expect(keys.some((k) => k.startsWith('oidc.user'))).toBe(false);
  });
});
```

- [ ] **Bước 2: Chạy test, xác nhận fail**

Chạy: `npm run test -- src/auth`
Kỳ vọng: FAIL, không resolve được module.

- [ ] **Bước 3: Cài đặt phần thuần**

`src/auth/returnTo.ts`:

```ts
const FALLBACK = '/';

/** Chỉ nhận đường dẫn nội bộ; chặn open redirect ("//evil", "/\evil", URL tuyệt đối) và vòng lặp về /callback. */
export function safeReturnTo(value: unknown): string {
  if (typeof value !== 'string' || !value.startsWith('/')) return FALLBACK;
  if (value.startsWith('//') || value.startsWith('/\\')) return FALLBACK;
  if (value === '/callback' || value.startsWith('/callback?') || value.startsWith('/callback#')) return FALLBACK;
  return value;
}

export const currentPath = () => window.location.pathname + window.location.search + window.location.hash;
```

`src/auth/oidc.ts`:

```ts
import { InMemoryWebStorage, UserManager, WebStorageStateStore } from 'oidc-client-ts';
import { env } from '@/config/env';

export const SCOPES = 'openid profile email offline_access api analysis';

export function createUserManager() {
  return new UserManager({
    authority: env.authority,
    client_id: env.clientId,
    redirect_uri: `${env.appUrl}/callback`,
    post_logout_redirect_uri: `${env.appUrl}/`,
    response_type: 'code',
    scope: SCOPES,
    // Token chỉ trong bộ nhớ (thiết kế 10.3). State PKCE vẫn ở sessionStorage (mặc định) để sống qua redirect.
    userStore: new WebStorageStateStore({ store: new InMemoryWebStorage() }),
    // Không tự renew: refresh token dùng lại bị thu hồi cả chuỗi (quyết định #14 backend) → renew qua tokenSession.
    automaticSilentRenew: false,
    loadUserInfo: false,
  });
}

export const userManager = createUserManager();
```

`src/auth/tokenSession.ts`:

```ts
import type { UserManager } from 'oidc-client-ts';

const RENEW_BEFORE_SECONDS = 30;

/** Lấy access token và renew bằng refresh token, **single-flight**: mọi lời gọi đồng thời dùng chung một request. */
export function createTokenSession(um: Pick<UserManager, 'getUser' | 'signinSilent'>) {
  let renewing: Promise<string | null> | null = null;

  const renew = () => {
    renewing ??= um
      .signinSilent()
      .then((user) => user?.access_token ?? null)
      .catch(() => null)
      .finally(() => {
        renewing = null;
      });
    return renewing;
  };

  const getAccessToken = async () => {
    if (renewing) return renewing;
    const user = await um.getUser();
    if (!user) return null;
    if (user.expired || (user.expires_in ?? 0) < RENEW_BEFORE_SECONDS) return renew();
    return user.access_token;
  };

  return { getAccessToken, renew };
}
```

- [ ] **Bước 4: Chạy test phần thuần, xác nhận pass**

Chạy: `npm run test -- src/auth/returnTo.test.ts src/auth/tokenSession.test.ts src/auth/oidc.test.ts`
Kỳ vọng: PASS.

- [ ] **Bước 5: Viết helper test và test lỗi cho phần React**

`src/test/fakeUserManager.ts`:

```ts
import { vi } from 'vitest';

/** UserManager giả: chỉ những gì AuthProvider dùng. */
export function createFakeUserManager(overrides: Record<string, unknown> = {}) {
  return {
    getUser: vi.fn(async () => null),
    signinRedirect: vi.fn(async () => {}),
    signinRedirectCallback: vi.fn(async () => ({ state: { returnTo: '/' } })),
    signoutRedirect: vi.fn(async () => {}),
    revokeTokens: vi.fn(async () => {}),
    events: {
      addUserLoaded: vi.fn(),
      removeUserLoaded: vi.fn(),
      addUserUnloaded: vi.fn(),
      removeUserUnloaded: vi.fn(),
      addAccessTokenExpiring: vi.fn(),
      removeAccessTokenExpiring: vi.fn(),
    },
    ...overrides,
  };
}
```

`src/test/render.tsx`:

```tsx
import { QueryClient, QueryClientProvider } from '@tanstack/react-query';
import { render } from '@testing-library/react';
import type { ReactElement } from 'react';
import { createMemoryRouter, RouterProvider, useLocation, type RouteObject } from 'react-router';
import { Toaster } from 'sonner';
import { vi } from 'vitest';
import { AuthContext, type AuthContextValue } from '@/auth/authContext';

export function fakeAuth(overrides: Partial<AuthContextValue> = {}): AuthContextValue {
  return {
    status: 'authenticated',
    user: null,
    signIn: vi.fn(async () => {}),
    signOut: vi.fn(async () => {}),
    completeSignin: vi.fn(async () => '/'),
    ...overrides,
  };
}

/** Route hứng mọi đường dẫn khác, để test kiểm tra đã chuyển trang tới đâu. */
function LocationProbe() {
  const location = useLocation();
  return <p>Đang ở: {location.pathname + location.search}</p>;
}

interface RenderOptions {
  route?: string;
  path?: string;
  auth?: AuthContextValue;
  routes?: RouteObject[];
}

export function renderApp(ui: ReactElement | null, { route = '/', path = '/', auth = fakeAuth(), routes }: RenderOptions = {}) {
  const queryClient = new QueryClient({ defaultOptions: { queries: { retry: false }, mutations: { retry: false } } });
  const router = createMemoryRouter(routes ?? [{ path, element: ui }, { path: '*', element: <LocationProbe /> }], {
    initialEntries: [route],
  });
  const result = render(
    <AuthContext.Provider value={auth}>
      <QueryClientProvider client={queryClient}>
        <RouterProvider router={router} />
        <Toaster />
      </QueryClientProvider>
    </AuthContext.Provider>,
  );
  return { ...result, router, queryClient, auth };
}

export { LocationProbe };
```

`src/auth/AuthProvider.test.tsx`:

```tsx
import { render, screen, waitFor } from '@testing-library/react';
import userEvent from '@testing-library/user-event';
import { describe, expect, it } from 'vitest';
import { createFakeUserManager } from '@/test/fakeUserManager';
import { useAuth } from './authContext';
import { AuthProvider } from './AuthProvider';

function Probe() {
  const auth = useAuth();
  return (
    <>
      <p>status: {auth.status}</p>
      <button onClick={() => void auth.signOut()}>out</button>
    </>
  );
}

describe('AuthProvider', () => {
  it('không có user trong bộ nhớ → anonymous', async () => {
    const um = createFakeUserManager();
    render(
      <AuthProvider userManager={um as never}>
        <Probe />
      </AuthProvider>,
    );
    expect(await screen.findByText('status: anonymous')).toBeInTheDocument();
  });

  it('đăng xuất: thu hồi refresh token rồi mới endsession, kể cả khi thu hồi lỗi', async () => {
    const order: string[] = [];
    const um = createFakeUserManager({
      getUser: async () => ({ id_token: 'idt', expired: false }),
      revokeTokens: async () => {
        order.push('revoke');
        throw new Error('network');
      },
      signoutRedirect: async (args: unknown) => {
        order.push(`signout:${JSON.stringify(args)}`);
      },
    });
    render(
      <AuthProvider userManager={um as never}>
        <Probe />
      </AuthProvider>,
    );
    await screen.findByText('status: authenticated');
    await userEvent.click(screen.getByRole('button', { name: 'out' }));
    await waitFor(() => expect(order).toEqual(['revoke', 'signout:{"id_token_hint":"idt"}']));
  });
});
```

`src/auth/RequireAuth.test.tsx`:

```tsx
import { screen } from '@testing-library/react';
import userEvent from '@testing-library/user-event';
import { describe, expect, it, vi } from 'vitest';
import { fakeAuth, renderApp } from '@/test/render';
import { RequireAuth } from './RequireAuth';

describe('RequireAuth', () => {
  it('đã đăng nhập thì hiện nội dung', () => {
    renderApp(<RequireAuth>Nội dung bảo vệ</RequireAuth>, { route: '/x', path: '/x' });
    expect(screen.getByText('Nội dung bảo vệ')).toBeInTheDocument();
  });

  it('chưa đăng nhập → chuyển tới Identity kèm URL hiện tại, chỉ một lần', async () => {
    const auth = fakeAuth({ status: 'anonymous' });
    renderApp(<RequireAuth>Nội dung bảo vệ</RequireAuth>, { route: '/datasets/1?tab=a', path: '/datasets/:id', auth });
    expect(await screen.findByText('Đang chuyển tới trang đăng nhập…')).toBeInTheDocument();
    expect(auth.signIn).toHaveBeenCalledTimes(1);
    expect(auth.signIn).toHaveBeenCalledWith('/datasets/1?tab=a');
  });

  it('không mở được trang đăng nhập (Identity tắt) → báo lỗi và cho thử lại', async () => {
    const signIn = vi.fn().mockRejectedValueOnce(new Error('Failed to fetch')).mockResolvedValue(undefined);
    renderApp(<RequireAuth>x</RequireAuth>, { route: '/x', path: '/x', auth: fakeAuth({ status: 'anonymous', signIn }) });
    expect(await screen.findByText('Không thể đăng nhập')).toBeInTheDocument();
    await userEvent.click(screen.getByRole('button', { name: 'Thử lại' }));
    expect(signIn).toHaveBeenCalledTimes(2);
  });
});
```

`src/auth/CallbackPage.test.tsx`:

```tsx
import { screen } from '@testing-library/react';
import userEvent from '@testing-library/user-event';
import { describe, expect, it, vi } from 'vitest';
import { fakeAuth, renderApp } from '@/test/render';
import { CallbackPage } from './CallbackPage';

describe('CallbackPage', () => {
  it('đổi code xong thì quay về returnTo', async () => {
    const auth = fakeAuth({ completeSignin: vi.fn(async () => '/datasets') });
    renderApp(<CallbackPage />, { route: '/callback?code=c&state=s', path: '/callback', auth });
    expect(await screen.findByText('Đang ở: /datasets')).toBeInTheDocument();
  });

  it('Identity trả access_denied → báo lỗi, nút đăng nhập lại', async () => {
    const auth = fakeAuth({
      completeSignin: vi.fn(async () => {
        throw Object.assign(new Error('access_denied'), { error: 'access_denied' });
      }),
    });
    renderApp(<CallbackPage />, { route: '/callback?error=access_denied', path: '/callback', auth });
    expect(await screen.findByText(/Tài khoản không được phép đăng nhập/)).toBeInTheDocument();
    await userEvent.click(screen.getByRole('button', { name: 'Đăng nhập lại' }));
    expect(auth.signIn).toHaveBeenCalledWith('/');
  });

  it('state không khớp (mở callback cũ / tab khác) → thông báo dễ hiểu', async () => {
    const auth = fakeAuth({
      completeSignin: vi.fn(async () => {
        throw new Error('No matching state found in storage');
      }),
    });
    renderApp(<CallbackPage />, { route: '/callback?code=c&state=old', path: '/callback', auth });
    expect(await screen.findByText(/Phiên đăng nhập đã hết hạn hoặc được mở ở tab khác/)).toBeInTheDocument();
  });
});
```

- [ ] **Bước 6: Chạy test, xác nhận fail**

Chạy: `npm run test -- src/auth`
Kỳ vọng: FAIL ở `AuthProvider`, `RequireAuth`, `CallbackPage` (chưa có module).

- [ ] **Bước 7: Cài đặt phần React**

`src/auth/authContext.ts`:

```ts
import type { User } from 'oidc-client-ts';
import { createContext, useContext } from 'react';

export type AuthStatus = 'loading' | 'authenticated' | 'anonymous';

export interface AuthContextValue {
  status: AuthStatus;
  user: User | null;
  signIn: (returnTo?: string) => Promise<void>;
  signOut: () => Promise<void>;
  /** Xử lý redirect từ Identity, trả về đường dẫn nội bộ an toàn để quay lại. */
  completeSignin: (url: string) => Promise<string>;
}

export const AuthContext = createContext<AuthContextValue | null>(null);

export function useAuth(): AuthContextValue {
  const ctx = useContext(AuthContext);
  if (!ctx) throw new Error('useAuth phải nằm trong <AuthProvider>');
  return ctx;
}
```

`src/auth/AuthProvider.tsx`:

```tsx
import type { User, UserManager } from 'oidc-client-ts';
import { useEffect, useMemo, useState, type ReactNode } from 'react';
import { AuthContext, type AuthContextValue, type AuthStatus } from './authContext';
import { currentPath, safeReturnTo } from './returnTo';

type AuthUserManager = Pick<
  UserManager,
  'getUser' | 'signinRedirect' | 'signinRedirectCallback' | 'signoutRedirect' | 'revokeTokens' | 'events'
>;

// StrictMode chạy effect 2 lần: code chỉ đổi được một lần nên cùng URL phải dùng chung một promise.
const pendingCallbacks = new Map<string, Promise<User>>();

interface AuthProviderProps {
  userManager: AuthUserManager;
  onAccessTokenExpiring?: () => void;
  children: ReactNode;
}

export function AuthProvider({ userManager, onAccessTokenExpiring, children }: AuthProviderProps) {
  const [user, setUser] = useState<User | null>(null);
  const [status, setStatus] = useState<AuthStatus>('loading');

  useEffect(() => {
    let alive = true;
    void userManager.getUser().then((u) => {
      if (!alive) return;
      const valid = u && !u.expired ? u : null;
      setUser(valid);
      setStatus(valid ? 'authenticated' : 'anonymous');
    });
    const onLoaded = (u: User) => {
      setUser(u);
      setStatus('authenticated');
    };
    const onUnloaded = () => {
      setUser(null);
      setStatus('anonymous');
    };
    const onExpiring = () => onAccessTokenExpiring?.();
    userManager.events.addUserLoaded(onLoaded);
    userManager.events.addUserUnloaded(onUnloaded);
    userManager.events.addAccessTokenExpiring(onExpiring);
    return () => {
      alive = false;
      userManager.events.removeUserLoaded(onLoaded);
      userManager.events.removeUserUnloaded(onUnloaded);
      userManager.events.removeAccessTokenExpiring(onExpiring);
    };
  }, [userManager, onAccessTokenExpiring]);

  const value = useMemo<AuthContextValue>(
    () => ({
      status,
      user,
      signIn: (returnTo = currentPath()) => userManager.signinRedirect({ state: { returnTo } }),
      signOut: async () => {
        const idToken = (await userManager.getUser())?.id_token;
        // Thu hồi refresh token trước để phiên biến mất khỏi /me/sessions kể cả khi endsession lỗi.
        await userManager.revokeTokens(['refresh_token']).catch(() => undefined);
        await userManager.signoutRedirect({ id_token_hint: idToken });
      },
      completeSignin: async (url) => {
        let pending = pendingCallbacks.get(url);
        if (!pending) {
          pending = userManager.signinRedirectCallback(url);
          pendingCallbacks.set(url, pending);
        }
        const signedIn = await pending;
        return safeReturnTo((signedIn.state as { returnTo?: unknown } | undefined)?.returnTo);
      },
    }),
    [status, user, userManager],
  );

  return <AuthContext.Provider value={value}>{children}</AuthContext.Provider>;
}
```

`src/auth/RequireAuth.tsx`:

```tsx
import { useEffect, useRef, useState, type ReactNode } from 'react';
import { useLocation } from 'react-router';
import { Button } from '@/components/ui/Button';
import { FullPageMessage, FullPageSpinner } from '@/components/ui/FullPage';
import { useAuth } from './authContext';

export function RequireAuth({ children }: { children: ReactNode }) {
  const { status, signIn } = useAuth();
  const location = useLocation();
  const started = useRef(false);
  const [attempt, setAttempt] = useState(0);
  const [failed, setFailed] = useState(false);

  useEffect(() => {
    if (status !== 'anonymous' || started.current) return;
    started.current = true;
    signIn(location.pathname + location.search + location.hash).catch(() => {
      started.current = false;
      setFailed(true);
    });
  }, [status, signIn, location, attempt]);

  if (failed)
    return (
      <FullPageMessage
        title="Không thể đăng nhập"
        description="Không mở được trang đăng nhập. Kiểm tra kết nối tới máy chủ xác thực rồi thử lại."
        action={
          <Button
            onClick={() => {
              setFailed(false);
              setAttempt((n) => n + 1);
            }}
          >
            Thử lại
          </Button>
        }
      />
    );
  if (status !== 'authenticated') return <FullPageSpinner label="Đang chuyển tới trang đăng nhập…" />;
  return children;
}
```

`src/auth/CallbackPage.tsx`:

```tsx
import { useEffect, useState } from 'react';
import { useNavigate } from 'react-router';
import { Button } from '@/components/ui/Button';
import { FullPageMessage, FullPageSpinner } from '@/components/ui/FullPage';
import { useAuth } from './authContext';

function describeSigninError(e: unknown): string {
  const code = (e as { error?: string } | null)?.error;
  const message = e instanceof Error ? e.message : String(e);
  if (code === 'access_denied') return 'Tài khoản không được phép đăng nhập hoặc bạn đã hủy đăng nhập.';
  if (message.includes('No matching state'))
    return 'Phiên đăng nhập đã hết hạn hoặc được mở ở tab khác. Vui lòng đăng nhập lại.';
  return `Đăng nhập không thành công: ${message}`;
}

export function CallbackPage() {
  const { completeSignin, signIn } = useAuth();
  const navigate = useNavigate();
  const [error, setError] = useState<string | null>(null);

  useEffect(() => {
    let alive = true;
    completeSignin(window.location.href)
      .then((to) => {
        if (alive) navigate(to, { replace: true });
      })
      .catch((e: unknown) => {
        if (alive) setError(describeSigninError(e));
      });
    return () => {
      alive = false;
    };
  }, [completeSignin, navigate]);

  if (error)
    return (
      <FullPageMessage
        title="Đăng nhập không thành công"
        description={error}
        action={<Button onClick={() => void signIn('/')}>Đăng nhập lại</Button>}
      />
    );
  return <FullPageSpinner label="Đang hoàn tất đăng nhập…" />;
}
```

> `completeSignin(window.location.href)`: trong test `window.location.href` là URL của jsdom, không phải route của memory router. Điều này không sao vì `completeSignin` là hàm giả.

- [ ] **Bước 8: Chạy test, xác nhận pass**

Chạy: `npm run test -- src/auth && npm run typecheck`
Kỳ vọng: PASS toàn bộ test trong `src/auth`, typecheck sạch.

- [ ] **Bước 9: Checkpoint.**

---

### Task 7: `/me`, phân quyền trên UI, khung ứng dụng, router, `main.tsx`

**Files:**
- Create: `src/auth/permissions.ts`, `src/features/me/types.ts`, `src/features/me/api.ts`, `src/features/me/Can.tsx`, `src/features/me/RequirePermission.tsx`, `src/components/layout/nav.ts`, `src/components/layout/AppShell.tsx`, `src/components/layout/HomeRedirect.tsx`, `src/components/layout/NotFoundPage.tsx`, `src/app/queryClient.ts`, `src/app/router.tsx`, `src/test/fixtures.ts`
- Modify: `src/main.tsx` (thay toàn bộ), `src/test/msw/handlers.ts` (handler `/me` mặc định)
- Delete: `src/App.tsx`
- Test: `src/components/layout/nav.test.ts`, `src/components/layout/AppShell.test.tsx`, `src/features/me/RequirePermission.test.tsx`

**Interfaces:**
- Consumes: `apiFetch`, `ApiError`, `errorMessage` (Task 4); `useAuth`, `RequireAuth`, `CallbackPage`, `AuthProvider`, `userManager`, `createTokenSession`, `currentPath` (Task 6); UI kit (Task 5)
- Produces:
  - `Permissions` (object hằng 11 mã), `type Permission`
  - `interface TenantSummary { id: string; name: string; plan: string }`, `interface Me { id: string; email: string; fullName: string; tenant: TenantSummary; roles: string[]; permissions: string[] }`
  - `meKeys = { me: ['me'], sessions: ['me', 'sessions'] }`, `getMe(signal?)`, `useMe()`, `useHasPermission(p: Permission): boolean`
  - `Can({ permission, children, fallback? })`, `RequirePermission({ permission, children })`
  - `interface NavItem { to: string; label: string; icon: LucideIcon; permission: Permission }`, `NAV_ITEMS: NavItem[]`, `visibleNav(permissions)`, `firstAllowedPath(permissions)`
  - `appRoutes: RouteObject[]`, `createQueryClient()`
  - Fixture test: `adminMe`, `viewerMe`, `analystMe`

- [ ] **Bước 1: Viết test lỗi**

`src/test/fixtures.ts`:

```ts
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
  permissions: ['dataset.read', 'dataset.write', 'kpi.read', 'kpi.manage', 'analysis.use', 'report.read', 'report.export', 'dashboard.manage'],
};

export const viewerMe: Me = {
  ...adminMe,
  id: 'u-viewer',
  email: 'viewer@demo.vn',
  fullName: 'Người Xem',
  roles: ['Viewer'],
  permissions: ['dataset.read', 'kpi.read', 'analysis.use', 'report.read'],
};
```

`src/test/msw/handlers.ts` (thay toàn bộ):

```ts
import { http, HttpResponse, type RequestHandler } from 'msw';
import { adminMe } from '../fixtures';

/** Base URL của API trong test (khớp VITE_API_BASE_URL ở vite.config.ts). */
export const API = 'https://api.test/api/v1';

/** Mặc định người dùng là Admin; test nào cần vai trò khác thì server.use(...) ghi đè. */
export const handlers: RequestHandler[] = [http.get(`${API}/me`, () => HttpResponse.json(adminMe))];
```

`src/components/layout/nav.test.ts`:

```ts
import { describe, expect, it } from 'vitest';
import { firstAllowedPath } from './nav';

describe('firstAllowedPath', () => {
  it('không có mục điều hướng nào được phép → trang hồ sơ', () => {
    expect(firstAllowedPath([])).toBe('/me/profile');
  });
});
```

`src/components/layout/AppShell.test.tsx`:

```tsx
import { screen } from '@testing-library/react';
import userEvent from '@testing-library/user-event';
import { http, HttpResponse } from 'msw';
import { describe, expect, it } from 'vitest';
import { viewerMe } from '@/test/fixtures';
import { API } from '@/test/msw/handlers';
import { server } from '@/test/msw/server';
import { renderApp } from '@/test/render';
import { AppShell } from './AppShell';

const routes = [{ path: '/', element: <AppShell />, children: [{ index: true, element: <p>Trang con</p> }] }];

describe('AppShell', () => {
  it('hiện tên tổ chức, tên người dùng và nội dung trang con', async () => {
    renderApp(null, { routes });
    expect(await screen.findByText('Demo Company')).toBeInTheDocument();
    expect(screen.getByRole('link', { name: 'Quản Trị' })).toHaveAttribute('href', '/me/profile');
    expect(screen.getByText('Trang con')).toBeInTheDocument();
  });

  it('bấm Đăng xuất gọi signOut', async () => {
    const { auth } = renderApp(null, { routes });
    await userEvent.click(await screen.findByRole('button', { name: 'Đăng xuất' }));
    expect(auth.signOut).toHaveBeenCalledOnce();
  });

  it('/me lỗi → màn hình lỗi, bấm Thử lại thì tải lại', async () => {
    let calls = 0;
    server.use(
      http.get(`${API}/me`, () => {
        calls++;
        return calls === 1
          ? HttpResponse.json({ title: 'Lỗi hệ thống', traceId: '00-x' }, { status: 500 })
          : HttpResponse.json({ ...viewerMe, permissions: [] });
      }),
    );
    renderApp(null, { routes });
    expect(await screen.findByText('Lỗi hệ thống (mã tra cứu: 00-x).')).toBeInTheDocument();
    await userEvent.click(screen.getByRole('button', { name: 'Thử lại' }));
    expect(await screen.findByText('Demo Company')).toBeInTheDocument();
  });
});
```

`src/features/me/RequirePermission.test.tsx`:

```tsx
import { screen } from '@testing-library/react';
import { http, HttpResponse } from 'msw';
import { describe, expect, it } from 'vitest';
import { viewerMe } from '@/test/fixtures';
import { API } from '@/test/msw/handlers';
import { server } from '@/test/msw/server';
import { renderApp } from '@/test/render';
import { Can } from './Can';
import { RequirePermission } from './RequirePermission';

describe('RequirePermission / Can', () => {
  it('Viewer vào trang cần user.manage → thông báo không có quyền', async () => {
    server.use(http.get(`${API}/me`, () => HttpResponse.json(viewerMe)));
    renderApp(<RequirePermission permission="user.manage">Trang quản trị</RequirePermission>);
    expect(await screen.findByText('Bạn không có quyền truy cập trang này')).toBeInTheDocument();
    expect(screen.queryByText('Trang quản trị')).not.toBeInTheDocument();
  });

  it('Admin thấy nội dung', async () => {
    renderApp(<RequirePermission permission="user.manage">Trang quản trị</RequirePermission>);
    expect(await screen.findByText('Trang quản trị')).toBeInTheDocument();
  });

  it('Can ẩn nút khi thiếu quyền', async () => {
    server.use(http.get(`${API}/me`, () => HttpResponse.json(viewerMe)));
    renderApp(
      <>
        <Can permission="dataset.write">
          <button>Tải file lên</button>
        </Can>
        <Can permission="dataset.read">
          <p>Xem được</p>
        </Can>
      </>,
    );
    expect(await screen.findByText('Xem được')).toBeInTheDocument();
    expect(screen.queryByRole('button', { name: 'Tải file lên' })).not.toBeInTheDocument();
  });
});
```

- [ ] **Bước 2: Chạy test, xác nhận fail**

Chạy: `npm run test -- src/components/layout src/features/me`
Kỳ vọng: FAIL, thiếu module.

- [ ] **Bước 3: Cài đặt**

`src/auth/permissions.ts`:

```ts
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
```

`src/features/me/types.ts`:

```ts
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
```

`src/features/me/api.ts`:

```ts
import { useQuery } from '@tanstack/react-query';
import { apiFetch } from '@/api/client';
import type { Permission } from '@/auth/permissions';
import type { Me } from './types';

export const meKeys = { me: ['me'] as const, sessions: ['me', 'sessions'] as const };

export const getMe = (signal?: AbortSignal) => apiFetch<Me>('/me', { signal });

export function useMe() {
  // Permission ở backend cache 5 phút nên frontend cũng coi /me là mới trong 5 phút.
  return useQuery({ queryKey: meKeys.me, queryFn: ({ signal }) => getMe(signal), staleTime: 5 * 60_000 });
}

export function useHasPermission(permission: Permission): boolean {
  const { data } = useMe();
  return data?.permissions.includes(permission) ?? false;
}
```

`src/features/me/Can.tsx`:

```tsx
import type { ReactNode } from 'react';
import type { Permission } from '@/auth/permissions';
import { useHasPermission } from './api';

/** Chỉ ẩn/hiện UI; backend vẫn là nơi kiểm tra quyền thật. */
export function Can({ permission, children, fallback = null }: { permission: Permission; children: ReactNode; fallback?: ReactNode }) {
  return useHasPermission(permission) ? children : fallback;
}
```

`src/features/me/RequirePermission.tsx`:

```tsx
import { ShieldAlert } from 'lucide-react';
import type { ReactNode } from 'react';
import type { Permission } from '@/auth/permissions';
import { EmptyState } from '@/components/ui/EmptyState';
import { Spinner } from '@/components/ui/Spinner';
import { useMe } from './api';

export function RequirePermission({ permission, children }: { permission: Permission; children: ReactNode }) {
  const { data, isPending } = useMe();
  if (isPending) return <Spinner />;
  if (!data?.permissions.includes(permission))
    return (
      <EmptyState
        icon={ShieldAlert}
        title="Bạn không có quyền truy cập trang này"
        description="Liên hệ Admin của tổ chức nếu bạn cần quyền này."
      />
    );
  return children;
}
```

`src/components/layout/nav.ts`:

```ts
import type { LucideIcon } from 'lucide-react';
import type { Permission } from '@/auth/permissions';

export interface NavItem {
  to: string;
  label: string;
  icon: LucideIcon;
  permission: Permission;
}

/** Thứ tự = thứ tự hiển thị; mục đầu tiên được phép là trang chủ của người dùng. Task 9, 11, 12 thêm mục. */
export const NAV_ITEMS: NavItem[] = [];

export const visibleNav = (permissions: readonly string[]) => NAV_ITEMS.filter((i) => permissions.includes(i.permission));

export const firstAllowedPath = (permissions: readonly string[]) => visibleNav(permissions)[0]?.to ?? '/me/profile';
```

`src/components/layout/AppShell.tsx`:

```tsx
import { LogOut, Menu } from 'lucide-react';
import { useState } from 'react';
import { NavLink, Outlet } from 'react-router';
import { toast } from 'sonner';
import { errorMessage } from '@/api/errors';
import { useAuth } from '@/auth/authContext';
import { Button } from '@/components/ui/Button';
import { FullPageMessage, FullPageSpinner } from '@/components/ui/FullPage';
import { useMe } from '@/features/me/api';
import { cn } from '@/lib/cn';
import { visibleNav } from './nav';

export function AppShell() {
  const me = useMe();
  const { signOut } = useAuth();
  const [menuOpen, setMenuOpen] = useState(false);

  if (me.isPending) return <FullPageSpinner label="Đang tải thông tin tài khoản…" />;
  if (me.isError)
    return (
      <FullPageMessage
        title="Không tải được thông tin tài khoản"
        description={errorMessage(me.error)}
        action={<Button onClick={() => void me.refetch()}>Thử lại</Button>}
      />
    );

  const nav = visibleNav(me.data.permissions);
  const handleSignOut = () => signOut().catch(() => toast.error('Không đăng xuất được. Vui lòng thử lại.'));

  return (
    <div className="min-h-screen md:flex">
      <aside
        className={cn(
          'border-slate-200 bg-white md:block md:w-60 md:shrink-0 md:border-r',
          menuOpen ? 'block border-b' : 'hidden',
        )}
      >
        <div className="hidden h-14 items-center px-5 font-semibold text-brand-700 md:flex">ProfitBrain</div>
        <nav aria-label="Điều hướng chính" className="flex flex-col gap-1 p-3">
          {nav.map((item) => (
            <NavLink
              key={item.to}
              to={item.to}
              onClick={() => setMenuOpen(false)}
              className={({ isActive }) =>
                cn(
                  'flex items-center gap-3 rounded-lg px-3 py-2 text-sm font-medium',
                  isActive ? 'bg-brand-50 text-brand-700' : 'text-slate-600 hover:bg-slate-100',
                )
              }
            >
              <item.icon aria-hidden className="size-4" />
              {item.label}
            </NavLink>
          ))}
        </nav>
      </aside>
      <div className="flex min-w-0 flex-1 flex-col">
        <header className="flex h-14 items-center justify-between gap-4 border-b border-slate-200 bg-white px-4 md:px-6">
          <div className="flex items-center gap-3">
            <button
              type="button"
              className="rounded-md p-2 text-slate-600 hover:bg-slate-100 md:hidden"
              aria-label="Mở menu"
              aria-expanded={menuOpen}
              onClick={() => setMenuOpen((o) => !o)}
            >
              <Menu className="size-5" />
            </button>
            <span className="text-sm text-slate-500">{me.data.tenant.name}</span>
          </div>
          <div className="flex items-center gap-2">
            <NavLink to="/me/profile" className="text-sm font-medium text-slate-700 hover:text-brand-700">
              {me.data.fullName}
            </NavLink>
            <Button variant="ghost" size="sm" onClick={() => void handleSignOut()}>
              <LogOut aria-hidden className="size-4" />
              Đăng xuất
            </Button>
          </div>
        </header>
        <main className="flex-1 p-4 md:p-6">
          <Outlet />
        </main>
      </div>
    </div>
  );
}
```

`src/components/layout/HomeRedirect.tsx`:

```tsx
import { Navigate } from 'react-router';
import { useMe } from '@/features/me/api';
import { firstAllowedPath } from './nav';

export function HomeRedirect() {
  const { data } = useMe();
  return <Navigate to={firstAllowedPath(data?.permissions ?? [])} replace />;
}
```

`src/components/layout/NotFoundPage.tsx`:

```tsx
import { SearchX } from 'lucide-react';
import { Link } from 'react-router';
import { EmptyState } from '@/components/ui/EmptyState';

export function NotFoundPage() {
  return (
    <EmptyState
      icon={SearchX}
      title="Không tìm thấy trang"
      action={
        <Link to="/" className="text-sm font-medium text-brand-700 hover:underline">
          Về trang chủ
        </Link>
      }
    />
  );
}
```

`src/app/queryClient.ts`:

```ts
import { QueryClient } from '@tanstack/react-query';
import { ApiError } from '@/api/errors';

export function createQueryClient() {
  return new QueryClient({
    defaultOptions: {
      queries: {
        // Lỗi 4xx (quyền, không tìm thấy, dữ liệu sai) thử lại cũng vô ích.
        retry: (count, err) => !(err instanceof ApiError && err.status >= 400 && err.status < 500) && count < 2,
        refetchOnWindowFocus: false,
      },
    },
  });
}
```

`src/app/router.tsx`:

```tsx
import type { RouteObject } from 'react-router';
import { CallbackPage } from '@/auth/CallbackPage';
import { RequireAuth } from '@/auth/RequireAuth';
import { AppShell } from '@/components/layout/AppShell';
import { HomeRedirect } from '@/components/layout/HomeRedirect';
import { NotFoundPage } from '@/components/layout/NotFoundPage';

/** Task 8, 9, 11, 12, 14, 16 thêm route con vào `children`. */
export const appRoutes: RouteObject[] = [
  { path: '/callback', element: <CallbackPage /> },
  {
    path: '/',
    element: (
      <RequireAuth>
        <AppShell />
      </RequireAuth>
    ),
    children: [
      { index: true, element: <HomeRedirect /> },
      { path: '*', element: <NotFoundPage /> },
    ],
  },
];
```

`src/main.tsx` (thay toàn bộ):

```tsx
import { QueryClientProvider } from '@tanstack/react-query';
import { StrictMode } from 'react';
import { createRoot } from 'react-dom/client';
import { createBrowserRouter, RouterProvider } from 'react-router';
import { Toaster } from 'sonner';
import { configureApiClient } from '@/api/client';
import { createQueryClient } from '@/app/queryClient';
import { appRoutes } from '@/app/router';
import { AuthProvider } from '@/auth/AuthProvider';
import { userManager } from '@/auth/oidc';
import { currentPath } from '@/auth/returnTo';
import { createTokenSession } from '@/auth/tokenSession';
import './index.css';

const session = createTokenSession(userManager);
configureApiClient({
  getAccessToken: session.getAccessToken,
  renewAccessToken: session.renew,
  onUnauthenticated: () => void userManager.signinRedirect({ state: { returnTo: currentPath() } }),
});

const queryClient = createQueryClient();
const router = createBrowserRouter(appRoutes);

createRoot(document.getElementById('root')!).render(
  <StrictMode>
    <AuthProvider userManager={userManager} onAccessTokenExpiring={session.renew}>
      <QueryClientProvider client={queryClient}>
        <RouterProvider router={router} />
        <Toaster richColors position="top-right" />
      </QueryClientProvider>
    </AuthProvider>
  </StrictMode>,
);
```

Xóa `src/App.tsx`.

- [ ] **Bước 4: Chạy test, xác nhận pass**

Chạy: `npm run test && npm run typecheck && npm run lint`
Kỳ vọng: toàn bộ PASS.

- [ ] **Bước 5: Checkpoint.**

---

### Task 8: Hồ sơ và phiên đăng nhập

**Files:**
- Create: `src/lib/formErrors.ts`, `src/features/me/ProfilePage.tsx`, `src/features/me/SessionsPage.tsx`
- Modify: `src/features/me/types.ts` (thêm `Session`), `src/features/me/api.ts` (thêm `updateProfile`, `listSessions`, `revokeSession`), `src/app/router.tsx` (route `me/profile`, `me/sessions`)
- Test: `src/lib/formErrors.test.ts`, `src/features/me/ProfilePage.test.tsx`, `src/features/me/SessionsPage.test.tsx`

**Interfaces:**
- Consumes: `useMe`, `meKeys`, UI kit, `apiFetch`, `ApiError`, `errorMessage`, `formatDateTime`
- Produces:
  - `applyServerErrors<T extends FieldValues>(err: unknown, setError: UseFormSetError<T>, fields: readonly Path<T>[]): boolean`
  - `interface Session { id: string; client: string | null; createdAt: string | null }`
  - `updateProfile(fullName: string): Promise<void>`, `listSessions(signal?): Promise<Session[]>`, `revokeSession(id: string): Promise<void>`

- [ ] **Bước 1: Viết test lỗi**

`src/lib/formErrors.test.ts`:

```ts
import { describe, expect, it, vi } from 'vitest';
import { ApiError } from '@/api/errors';
import { applyServerErrors } from './formErrors';

describe('applyServerErrors', () => {
  it('gán lỗi 400 vào đúng field của form', () => {
    const setError = vi.fn();
    const err = new ApiError(400, { errors: { fullName: ['Họ tên không được để trống'], other: ['x'] } });
    expect(applyServerErrors(err, setError, ['fullName'])).toBe(true);
    expect(setError).toHaveBeenCalledExactlyOnceWith('fullName', { message: 'Họ tên không được để trống' });
  });
  it('không phải 400 hoặc không khớp field nào → false', () => {
    const setError = vi.fn();
    expect(applyServerErrors(new ApiError(409, { title: 'x' }), setError, ['fullName'])).toBe(false);
    expect(applyServerErrors(new ApiError(400, { errors: { other: ['x'] } }), setError, ['fullName'])).toBe(false);
    expect(setError).not.toHaveBeenCalled();
  });
});
```

`src/features/me/ProfilePage.test.tsx`:

```tsx
import { screen } from '@testing-library/react';
import userEvent from '@testing-library/user-event';
import { http, HttpResponse } from 'msw';
import { describe, expect, it } from 'vitest';
import { API } from '@/test/msw/handlers';
import { server } from '@/test/msw/server';
import { renderApp } from '@/test/render';
import { ProfilePage } from './ProfilePage';

describe('ProfilePage', () => {
  it('lưu họ tên đã trim và báo thành công', async () => {
    let body: unknown;
    server.use(
      http.put(`${API}/me/profile`, async ({ request }) => {
        body = await request.json();
        return new HttpResponse(null, { status: 204 });
      }),
    );
    renderApp(<ProfilePage />);
    const input = await screen.findByLabelText('Họ tên');
    expect(screen.getByText('admin@profitbrain.local')).toBeInTheDocument();
    await userEvent.clear(input);
    await userEvent.type(input, '  Nguyễn Văn A  ');
    await userEvent.click(screen.getByRole('button', { name: 'Lưu thay đổi' }));
    expect(await screen.findByText('Đã lưu hồ sơ')).toBeInTheDocument();
    expect(body).toEqual({ fullName: 'Nguyễn Văn A' });
  });

  it('họ tên rỗng bị chặn ở client', async () => {
    renderApp(<ProfilePage />);
    await userEvent.clear(await screen.findByLabelText('Họ tên'));
    await userEvent.click(screen.getByRole('button', { name: 'Lưu thay đổi' }));
    expect(await screen.findByText('Họ tên không được để trống')).toBeInTheDocument();
  });
});
```

`src/features/me/SessionsPage.test.tsx`:

```tsx
import { screen, within } from '@testing-library/react';
import userEvent from '@testing-library/user-event';
import { http, HttpResponse } from 'msw';
import { describe, expect, it } from 'vitest';
import { API } from '@/test/msw/handlers';
import { server } from '@/test/msw/server';
import { renderApp } from '@/test/render';
import { SessionsPage } from './SessionsPage';

describe('SessionsPage', () => {
  it('liệt kê phiên và thu hồi sau khi xác nhận (id được encode)', async () => {
    let sessions = [
      { id: 'a/1', client: 'profitbrain-spa', createdAt: '2026-09-25T02:05:00Z' },
      { id: 'b', client: 'profitbrain-spa', createdAt: '2026-09-24T02:05:00Z' },
    ];
    let deleted: string | undefined;
    server.use(
      http.get(`${API}/me/sessions`, () => HttpResponse.json(sessions)),
      http.delete(`${API}/me/sessions/:id`, ({ params }) => {
        deleted = params.id as string;
        sessions = sessions.filter((s) => s.id !== deleted);
        return new HttpResponse(null, { status: 204 });
      }),
    );
    renderApp(<SessionsPage />);
    const row = (await screen.findByText('25/09/2026 09:05')).closest('tr')!;
    await userEvent.click(within(row).getByRole('button', { name: 'Thu hồi' }));
    await userEvent.click(within(screen.getByRole('dialog')).getByRole('button', { name: 'Thu hồi' }));
    expect(await screen.findByText('Đã thu hồi phiên đăng nhập')).toBeInTheDocument();
    expect(deleted).toBe('a/1');
    expect(screen.queryByText('25/09/2026 09:05')).not.toBeInTheDocument();
  });
});
```

- [ ] **Bước 2: Chạy test, xác nhận fail**

Chạy: `npm run test -- src/lib/formErrors.test.ts src/features/me`
Kỳ vọng: FAIL, thiếu module.

- [ ] **Bước 3: Cài đặt**

`src/lib/formErrors.ts`:

```ts
import type { FieldValues, Path, UseFormSetError } from 'react-hook-form';
import { ApiError } from '@/api/errors';

/** Gán lỗi validate 400 của server vào field tương ứng. Trả false nếu không gán được gì (để hiện toast). */
export function applyServerErrors<T extends FieldValues>(
  err: unknown,
  setError: UseFormSetError<T>,
  fields: readonly Path<T>[],
): boolean {
  if (!(err instanceof ApiError) || err.status !== 400) return false;
  let applied = false;
  for (const [key, messages] of Object.entries(err.fieldErrors)) {
    if ((fields as readonly string[]).includes(key) && messages[0]) {
      setError(key as Path<T>, { message: messages[0] });
      applied = true;
    }
  }
  return applied;
}
```

`src/features/me/types.ts`, thêm:

```ts
/** Một phiên = một authorization của OpenIddict (quyết định #9 backend). */
export interface Session {
  id: string;
  client: string | null;
  createdAt: string | null;
}
```

`src/features/me/api.ts`, thêm (và thêm `Session` vào import type):

```ts
export const updateProfile = (fullName: string) =>
  apiFetch<void>('/me/profile', { method: 'PUT', json: { fullName } });

export const listSessions = (signal?: AbortSignal) => apiFetch<Session[]>('/me/sessions', { signal });

export const revokeSession = (id: string) =>
  apiFetch<void>(`/me/sessions/${encodeURIComponent(id)}`, { method: 'DELETE' });
```

`src/features/me/ProfilePage.tsx`:

```tsx
import { zodResolver } from '@hookform/resolvers/zod';
import { useMutation, useQueryClient } from '@tanstack/react-query';
import { useForm } from 'react-hook-form';
import { toast } from 'sonner';
import { z } from 'zod';
import { errorMessage } from '@/api/errors';
import { Badge } from '@/components/ui/Badge';
import { Button } from '@/components/ui/Button';
import { Field } from '@/components/ui/Field';
import { Input } from '@/components/ui/Input';
import { PageHeader } from '@/components/ui/PageHeader';
import { Spinner } from '@/components/ui/Spinner';
import { applyServerErrors } from '@/lib/formErrors';
import { meKeys, updateProfile, useMe } from './api';
import type { Me } from './types';

const schema = z.object({
  fullName: z.string().trim().min(1, 'Họ tên không được để trống').max(200, 'Họ tên tối đa 200 ký tự'),
});
type FormValues = z.infer<typeof schema>;

export function ProfilePage() {
  const { data: me } = useMe();
  return (
    <div className="max-w-2xl">
      <PageHeader title="Hồ sơ" />
      {me ? <ProfileForm me={me} /> : <Spinner />}
    </div>
  );
}

function ProfileForm({ me }: { me: Me }) {
  const queryClient = useQueryClient();
  const form = useForm<FormValues>({ resolver: zodResolver(schema), defaultValues: { fullName: me.fullName } });
  const save = useMutation({
    mutationFn: (values: FormValues) => updateProfile(values.fullName),
    onSuccess: async () => {
      toast.success('Đã lưu hồ sơ');
      await queryClient.invalidateQueries({ queryKey: meKeys.me });
    },
    onError: (e) => {
      if (!applyServerErrors(e, form.setError, ['fullName'])) toast.error(errorMessage(e));
    },
  });

  return (
    <div className="space-y-6 rounded-xl border border-slate-200 bg-white p-6">
      <dl className="grid gap-4 text-sm sm:grid-cols-2">
        <div>
          <dt className="text-slate-500">Email</dt>
          <dd className="font-medium">{me.email}</dd>
        </div>
        <div>
          <dt className="text-slate-500">Tổ chức</dt>
          <dd className="font-medium">
            {me.tenant.name} <Badge tone="info">{me.tenant.plan}</Badge>
          </dd>
        </div>
        <div className="sm:col-span-2">
          <dt className="text-slate-500">Vai trò</dt>
          <dd className="mt-1 flex flex-wrap gap-1">
            {me.roles.map((r) => (
              <Badge key={r}>{r}</Badge>
            ))}
          </dd>
        </div>
      </dl>
      <form onSubmit={form.handleSubmit((v) => save.mutate(v))} className="space-y-4" noValidate>
        <Field label="Họ tên" htmlFor="fullName" error={form.formState.errors.fullName?.message} required>
          <Input id="fullName" aria-invalid={!!form.formState.errors.fullName} {...form.register('fullName')} />
        </Field>
        <Button type="submit" loading={save.isPending}>
          Lưu thay đổi
        </Button>
      </form>
    </div>
  );
}
```

`src/features/me/SessionsPage.tsx`:

```tsx
import { useMutation, useQuery, useQueryClient } from '@tanstack/react-query';
import { useState } from 'react';
import { toast } from 'sonner';
import { errorMessage } from '@/api/errors';
import { Button } from '@/components/ui/Button';
import { ConfirmDialog } from '@/components/ui/ConfirmDialog';
import { EmptyState } from '@/components/ui/EmptyState';
import { PageHeader } from '@/components/ui/PageHeader';
import { Spinner } from '@/components/ui/Spinner';
import { Table, TBody, Td, Th, THead, Tr } from '@/components/ui/Table';
import { formatDateTime } from '@/lib/format';
import { listSessions, meKeys, revokeSession } from './api';
import type { Session } from './types';

export function SessionsPage() {
  const queryClient = useQueryClient();
  const sessions = useQuery({ queryKey: meKeys.sessions, queryFn: ({ signal }) => listSessions(signal) });
  const [target, setTarget] = useState<Session | null>(null);
  const revoke = useMutation({
    mutationFn: (id: string) => revokeSession(id),
    onSuccess: async () => {
      toast.success('Đã thu hồi phiên đăng nhập');
      setTarget(null);
      await queryClient.invalidateQueries({ queryKey: meKeys.sessions });
    },
    onError: (e) => toast.error(errorMessage(e)),
  });

  return (
    <div className="max-w-3xl">
      <PageHeader
        title="Phiên đăng nhập"
        description="Mỗi lần đăng nhập (kể cả tải lại trang) tạo một phiên. Thu hồi phiên sẽ chặn làm mới token của phiên đó; token đang dùng còn hiệu lực tối đa 15 phút."
      />
      {sessions.isPending ? (
        <Spinner />
      ) : sessions.isError ? (
        <p className="text-sm text-red-600">{errorMessage(sessions.error)}</p>
      ) : sessions.data.length === 0 ? (
        <EmptyState title="Không có phiên nào đang hoạt động" />
      ) : (
        <Table>
          <THead>
            <Tr>
              <Th>Bắt đầu</Th>
              <Th>Ứng dụng</Th>
              <Th className="text-right">Thao tác</Th>
            </Tr>
          </THead>
          <TBody>
            {sessions.data.map((s) => (
              <Tr key={s.id}>
                <Td>{formatDateTime(s.createdAt)}</Td>
                <Td>{s.client ?? '—'}</Td>
                <Td className="text-right">
                  <Button variant="secondary" size="sm" onClick={() => setTarget(s)}>
                    Thu hồi
                  </Button>
                </Td>
              </Tr>
            ))}
          </TBody>
        </Table>
      )}
      <ConfirmDialog
        open={target !== null}
        onOpenChange={(open) => !open && setTarget(null)}
        title="Thu hồi phiên đăng nhập?"
        description="Nếu đây là phiên của chính trình duyệt này, bạn sẽ phải đăng nhập lại khi token hết hạn."
        confirmLabel="Thu hồi"
        tone="danger"
        loading={revoke.isPending}
        onConfirm={() => target && revoke.mutate(target.id)}
      />
    </div>
  );
}
```

`src/app/router.tsx`: thêm vào `children`, trước route `*`:

```tsx
      { path: 'me/profile', element: <ProfilePage /> },
      { path: 'me/sessions', element: <SessionsPage /> },
```

cùng import `ProfilePage`, `SessionsPage`. Trong `AppShell.tsx`, thêm link "Phiên đăng nhập" cạnh tên người dùng:

```tsx
            <NavLink to="/me/sessions" className="hidden text-sm text-slate-500 hover:text-brand-700 sm:inline">
              Phiên đăng nhập
            </NavLink>
```

- [ ] **Bước 4: Chạy test, xác nhận pass**

Chạy: `npm run test && npm run typecheck && npm run lint`
Kỳ vọng: toàn bộ PASS.

- [ ] **Bước 5: Checkpoint.**

---

### Checkpoint FE-1: kiểm chứng và dừng để review

- [ ] `npm run test && npm run typecheck && npm run lint && npm run build`: tất cả xanh.
- [ ] Chạy thật với backend (theo `frontend/README.md`):
  1. Mở http://localhost:5173 → tự chuyển tới https://localhost:5001 (trang login Razor).
  2. Đăng nhập `admin@profitbrain.local` → quay về `/me/profile`, thấy "Demo Company".
  3. Mở DevTools → Application: **không** có token trong localStorage/sessionStorage (chỉ có key `oidc.` chứa state PKCE, bị xóa sau callback).
  4. Vào `/me/sessions` rồi tải lại trang (F5) → tự đăng nhập lại (không phải nhập mật khẩu) và quay về đúng `/me/sessions`.
  5. Kiểm tra renew: để tab mở khoảng 15 phút (access token hết hạn sau 15 phút, renew bắn trước 60 giây) rồi chuyển trang. Tab Network phải chỉ có **một** request `grant_type=refresh_token` cho mỗi lần renew, và không có lỗi 400 `invalid_grant`.
  6. Đăng xuất → gọi `/connect/revoke` rồi `/connect/endsession` → quay về `/`, rồi lại bị đưa tới trang login.
  7. Tắt Identity rồi tải lại trang → màn hình "Không thể đăng nhập" có nút Thử lại (không bị trắng trang hay loop).
- [ ] Tạo `frontend/PROGRESS.md` (cùng khuôn với `backend/PROGRESS.md`): bảng sprint FE-1…FE-7, bảng quyết định F1–F10 cùng các quyết định phát sinh, mục "Đã kiểm chứng" ghi kết quả các bước trên, mục "Vấn đề đã biết".
- [ ] Dừng lại để người dùng review. Commit message gợi ý:

```
feat(frontend): Vite + React + Tailwind shell, OIDC PKCE login, profile and sessions

- Identity: enable CORS for the SPA origin (token/revoke/discovery)
- API client with single-flight token renew, ProblemDetails → Vietnamese messages
- In-memory tokens, safe returnTo, StrictMode-safe callback
- /me permissions drive navigation; profile edit; session list/revoke
```

---

## Sprint FE-2: Quản trị thành viên và vai trò

### Task 9: Danh sách thành viên (tìm kiếm, phân trang theo URL)

**Files:**
- Create: `src/lib/useDebouncedValue.ts`, `src/lib/useListParams.ts`, `src/components/ui/SearchInput.tsx`, `src/features/users/types.ts`, `src/features/users/api.ts`, `src/features/users/UserStatusBadge.tsx`, `src/features/users/UsersPage.tsx`
- Modify: `src/components/layout/nav.ts` (thêm mục Thành viên), `src/app/router.tsx` (route `admin/users`)
- Test: `src/lib/useListParams.test.tsx`, `src/features/users/UsersPage.test.tsx`, `src/components/layout/nav.test.ts` (bổ sung)

**Interfaces:**
- Consumes: `apiFetch`, `PagedResult`, UI kit, `RequirePermission`, `formatDateTime`
- Produces:
  - `useDebouncedValue<T>(value: T, delayMs?: number): T`
  - `useListParams(): { page: number; search: string; setPage(n: number): void; setSearch(s: string): void }` (đọc/ghi `?page=` và `?q=`)
  - `SearchInput({ value: string; onSearch(value: string): void; placeholder: string; label: string })`
  - `type UserStatus = 'Active' | 'Locked' | 'Invited'`, `interface UserItem { id: string; email: string; fullName: string; status: UserStatus; roles: string[]; createdAt: string }`, `interface Invitation { id: string; email: string; roleId: string; expiresAt: string }`
  - `userKeys = { all: ['users'], list: (p: { page: number; search: string }) => ['users', 'list', p] }`, `listUsers(p, signal?)`, `inviteUser(body)`, `assignRoles(id, roleIds)`, `setUserStatus(id, status)`
  - `UserStatusBadge({ status })`

- [ ] **Bước 1: Viết test lỗi**

`src/lib/useListParams.test.tsx`:

```tsx
import { screen } from '@testing-library/react';
import userEvent from '@testing-library/user-event';
import { describe, expect, it } from 'vitest';
import { renderApp } from '@/test/render';
import { useListParams } from './useListParams';

function Probe() {
  const { page, search, setPage, setSearch } = useListParams();
  return (
    <>
      <p>
        page={page} search={search}
      </p>
      <button onClick={() => setPage(3)}>p3</button>
      <button onClick={() => setSearch('an')}>s</button>
    </>
  );
}

describe('useListParams', () => {
  it('page mặc định 1, giá trị rác cũng về 1', () => {
    renderApp(<Probe />, { route: '/?page=abc' });
    expect(screen.getByText('page=1 search=')).toBeInTheDocument();
  });
  it('đổi từ khóa tìm kiếm thì quay về trang 1', async () => {
    const { router } = renderApp(<Probe />, { route: '/?page=2' });
    await userEvent.click(screen.getByRole('button', { name: 'p3' }));
    expect(router.state.location.search).toBe('?page=3');
    await userEvent.click(screen.getByRole('button', { name: 's' }));
    expect(router.state.location.search).toBe('?q=an');
  });
});
```

`src/features/users/UsersPage.test.tsx`:

```tsx
import { screen } from '@testing-library/react';
import userEvent from '@testing-library/user-event';
import { http, HttpResponse } from 'msw';
import { describe, expect, it } from 'vitest';
import { API } from '@/test/msw/handlers';
import { server } from '@/test/msw/server';
import { renderApp } from '@/test/render';
import { UsersPage } from './UsersPage';

const users = [
  { id: 'u-admin', email: 'admin@profitbrain.local', fullName: 'Quản Trị', status: 'Active', roles: ['Admin'], createdAt: '2026-09-24T01:00:00Z' },
  { id: 'u2', email: 'lan@demo.vn', fullName: 'Trần Lan', status: 'Locked', roles: ['Analyst'], createdAt: '2026-09-24T02:00:00Z' },
  { id: 'u3', email: 'minh@demo.vn', fullName: '', status: 'Invited', roles: ['Viewer'], createdAt: '2026-09-24T03:00:00Z' },
];

describe('UsersPage', () => {
  it('hiện danh sách với trạng thái tiếng Việt', async () => {
    server.use(http.get(`${API}/users`, () => HttpResponse.json({ items: users, page: 1, pageSize: 20, totalCount: 3 })));
    renderApp(<UsersPage />);
    expect(await screen.findByText('Trần Lan')).toBeInTheDocument();
    expect(screen.getByText('Đã khóa')).toBeInTheDocument();
    expect(screen.getByText('Chờ nhận lời mời')).toBeInTheDocument();
    expect(screen.getByText('Trang 1/1 · 3 mục')).toBeInTheDocument();
  });

  it('gõ tìm kiếm → gọi API với search, về trang 1', async () => {
    const seen: string[] = [];
    server.use(
      http.get(`${API}/users`, ({ request }) => {
        seen.push(new URL(request.url).search);
        return HttpResponse.json({ items: [], page: 1, pageSize: 20, totalCount: 0 });
      }),
    );
    const { router } = renderApp(<UsersPage />, { route: '/?page=2' });
    await userEvent.type(await screen.findByLabelText('Tìm thành viên'), 'lan');
    expect(await screen.findByText('Không tìm thấy thành viên nào')).toBeInTheDocument();
    expect(router.state.location.search).toBe('?q=lan');
    expect(seen.at(-1)).toBe('?page=1&pageSize=20&search=lan');
  });
});
```

`src/components/layout/nav.test.ts`, thêm:

```ts
  it('Admin (chưa có module dataset) → trang Thành viên', () => {
    expect(firstAllowedPath(['user.manage'])).toBe('/admin/users');
  });
```

- [ ] **Bước 2: Chạy test, xác nhận fail**

Chạy: `npm run test -- src/lib/useListParams.test.tsx src/features/users src/components/layout/nav.test.ts`
Kỳ vọng: FAIL.

- [ ] **Bước 3: Cài đặt**

`src/lib/useDebouncedValue.ts`:

```ts
import { useEffect, useState } from 'react';

export function useDebouncedValue<T>(value: T, delayMs = 300): T {
  const [debounced, setDebounced] = useState(value);
  useEffect(() => {
    const t = setTimeout(() => setDebounced(value), delayMs);
    return () => clearTimeout(t);
  }, [value, delayMs]);
  return debounced;
}
```

`src/lib/useListParams.ts`:

```ts
import { useSearchParams } from 'react-router';

/** Trang và từ khóa lưu trên URL (?page=&q=) để nút Back và chia sẻ link giữ nguyên trạng thái danh sách. */
export function useListParams() {
  const [params, setParams] = useSearchParams();
  const page = Math.max(1, Math.floor(Number(params.get('page'))) || 1);
  const search = params.get('q') ?? '';

  const update = (next: { page?: number; search?: string }) =>
    setParams(
      (prev) => {
        const p = new URLSearchParams(prev);
        if (next.search !== undefined) {
          if (next.search) p.set('q', next.search);
          else p.delete('q');
          p.delete('page');
        }
        if (next.page !== undefined) {
          if (next.page > 1) p.set('page', String(next.page));
          else p.delete('page');
        }
        return p;
      },
      { replace: true },
    );

  return {
    page,
    search,
    setPage: (n: number) => update({ page: n }),
    setSearch: (s: string) => update({ search: s }),
  };
}
```

`src/components/ui/SearchInput.tsx`:

```tsx
import { Search } from 'lucide-react';
import { useEffect, useState } from 'react';
import { useDebouncedValue } from '@/lib/useDebouncedValue';
import { Input } from './Input';

interface SearchInputProps {
  value: string;
  onSearch: (value: string) => void;
  placeholder: string;
  label: string;
}

export function SearchInput({ value, onSearch, placeholder, label }: SearchInputProps) {
  const [text, setText] = useState(value);
  const debounced = useDebouncedValue(text.trim(), 300);

  useEffect(() => {
    if (debounced !== value) onSearch(debounced);
  }, [debounced, value, onSearch]);

  return (
    <div className="relative w-full max-w-xs">
      <Search aria-hidden className="pointer-events-none absolute top-1/2 left-3 size-4 -translate-y-1/2 text-slate-400" />
      <Input
        type="search"
        aria-label={label}
        placeholder={placeholder}
        value={text}
        maxLength={200}
        onChange={(e) => setText(e.target.value)}
        className="pl-9"
      />
    </div>
  );
}
```

`src/features/users/types.ts`:

```ts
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
```

`src/features/users/api.ts`:

```ts
import { apiFetch } from '@/api/client';
import type { PagedResult } from '@/api/types';
import type { Invitation, UserItem } from './types';

export const USERS_PAGE_SIZE = 20;

export const userKeys = {
  all: ['users'] as const,
  list: (p: { page: number; search: string }) => ['users', 'list', p] as const,
};

export function listUsers(p: { page: number; search: string }, signal?: AbortSignal) {
  const qs = new URLSearchParams({ page: String(p.page), pageSize: String(USERS_PAGE_SIZE) });
  if (p.search) qs.set('search', p.search);
  return apiFetch<PagedResult<UserItem>>(`/users?${qs}`, { signal });
}

export const inviteUser = (body: { email: string; roleId: string }) =>
  apiFetch<Invitation>('/users/invitations', { method: 'POST', json: body });

export const assignRoles = (userId: string, roleIds: string[]) =>
  apiFetch<void>(`/users/${userId}/roles`, { method: 'PUT', json: { roleIds } });

export const setUserStatus = (userId: string, status: 'Active' | 'Locked') =>
  apiFetch<void>(`/users/${userId}/status`, { method: 'PUT', json: { status } });
```

`src/features/users/UserStatusBadge.tsx`:

```tsx
import { Badge, type BadgeTone } from '@/components/ui/Badge';
import type { UserStatus } from './types';

const LABELS: Record<UserStatus, { label: string; tone: BadgeTone }> = {
  Active: { label: 'Hoạt động', tone: 'success' },
  Locked: { label: 'Đã khóa', tone: 'danger' },
  Invited: { label: 'Chờ nhận lời mời', tone: 'warning' },
};

export function UserStatusBadge({ status }: { status: UserStatus }) {
  const { label, tone } = LABELS[status];
  return <Badge tone={tone}>{label}</Badge>;
}
```

`src/features/users/UsersPage.tsx`:

```tsx
import { keepPreviousData, useQuery } from '@tanstack/react-query';
import { Users } from 'lucide-react';
import { errorMessage } from '@/api/errors';
import { Badge } from '@/components/ui/Badge';
import { EmptyState } from '@/components/ui/EmptyState';
import { PageHeader } from '@/components/ui/PageHeader';
import { Pagination } from '@/components/ui/Pagination';
import { SearchInput } from '@/components/ui/SearchInput';
import { Spinner } from '@/components/ui/Spinner';
import { Table, TBody, Td, Th, THead, Tr } from '@/components/ui/Table';
import { formatDateTime } from '@/lib/format';
import { useListParams } from '@/lib/useListParams';
import { listUsers, userKeys, USERS_PAGE_SIZE } from './api';
import { UserStatusBadge } from './UserStatusBadge';

export function UsersPage() {
  const { page, search, setPage, setSearch } = useListParams();
  const users = useQuery({
    queryKey: userKeys.list({ page, search }),
    queryFn: ({ signal }) => listUsers({ page, search }, signal),
    placeholderData: keepPreviousData,
  });

  return (
    <div>
      <PageHeader title="Thành viên" description="Mời thành viên, gán vai trò và khóa tài khoản trong tổ chức." />
      <div className="mb-4">
        <SearchInput value={search} onSearch={setSearch} label="Tìm thành viên" placeholder="Tìm theo tên hoặc email" />
      </div>
      {users.isPending ? (
        <Spinner />
      ) : users.isError ? (
        <p className="text-sm text-red-600">{errorMessage(users.error)}</p>
      ) : users.data.items.length === 0 ? (
        <EmptyState icon={Users} title="Không tìm thấy thành viên nào" />
      ) : (
        <div className="space-y-4">
          <Table>
            <THead>
              <Tr>
                <Th>Thành viên</Th>
                <Th>Vai trò</Th>
                <Th>Trạng thái</Th>
                <Th>Ngày tạo</Th>
                <Th className="text-right">Thao tác</Th>
              </Tr>
            </THead>
            <TBody>
              {users.data.items.map((u) => (
                <Tr key={u.id}>
                  <Td>
                    <div className="font-medium text-slate-900">{u.fullName || '—'}</div>
                    <div className="text-slate-500">{u.email}</div>
                  </Td>
                  <Td>
                    <div className="flex flex-wrap gap-1">
                      {u.roles.map((r) => (
                        <Badge key={r}>{r}</Badge>
                      ))}
                    </div>
                  </Td>
                  <Td>
                    <UserStatusBadge status={u.status} />
                  </Td>
                  <Td>{formatDateTime(u.createdAt)}</Td>
                  <Td className="text-right">{/* Task 10: nút Gán vai trò, Khóa/Mở khóa */}</Td>
                </Tr>
              ))}
            </TBody>
          </Table>
          <Pagination page={page} pageSize={USERS_PAGE_SIZE} totalCount={users.data.totalCount} onPageChange={setPage} />
        </div>
      )}
    </div>
  );
}
```

`src/components/layout/nav.ts`: đổi `NAV_ITEMS` thành

```ts
import { Users } from 'lucide-react';
// ...
export const NAV_ITEMS: NavItem[] = [{ to: '/admin/users', label: 'Thành viên', icon: Users, permission: 'user.manage' }];
```

`src/app/router.tsx`: thêm route con

```tsx
      {
        path: 'admin/users',
        element: (
          <RequirePermission permission="user.manage">
            <UsersPage />
          </RequirePermission>
        ),
      },
```

- [ ] **Bước 4: Chạy test, xác nhận pass**

Chạy: `npm run test && npm run typecheck && npm run lint`
Kỳ vọng: PASS.

- [ ] **Bước 5: Checkpoint.**

---

### Task 10: Mời thành viên, gán vai trò, khóa/mở khóa

**Files:**
- Create: `src/features/roles/types.ts`, `src/features/roles/api.ts` (phần đọc: `listRoles`, `roleKeys`), `src/features/users/InviteUserDialog.tsx`, `src/features/users/AssignRolesDialog.tsx`, `src/features/users/UserActions.tsx`
- Modify: `src/features/users/UsersPage.tsx` (nút "Mời thành viên", cột thao tác dùng `UserActions`)
- Test: `src/features/users/InviteUserDialog.test.tsx`, `src/features/users/UserActions.test.tsx`

**Interfaces:**
- Consumes: `inviteUser`, `assignRoles`, `setUserStatus`, `userKeys` (Task 9); `useMe` (lấy id của mình); `applyServerErrors`; UI kit
- Produces:
  - `interface Role { id: string; name: string; description: string | null; isSystem: boolean; permissions: string[] }`, `interface PermissionItem { code: string; description: string }`
  - `roleKeys = { all: ['roles'], detail: (id: string) => ['roles', id], permissions: ['permissions'] }`, `listRoles(signal?)`, `useRoles(enabled?: boolean)`
  - `InviteUserDialog({ open, onOpenChange })`, `AssignRolesDialog({ user: UserItem | null; onOpenChange })`, `UserActions({ user: UserItem; currentUserId: string })`

- [ ] **Bước 1: Viết test lỗi**

`src/features/users/InviteUserDialog.test.tsx`:

```tsx
import { screen } from '@testing-library/react';
import userEvent from '@testing-library/user-event';
import { http, HttpResponse } from 'msw';
import { describe, expect, it, vi } from 'vitest';
import { API } from '@/test/msw/handlers';
import { server } from '@/test/msw/server';
import { renderApp } from '@/test/render';
import { InviteUserDialog } from './InviteUserDialog';

const roles = [
  { id: 'r-admin', name: 'Admin', description: null, isSystem: true, permissions: [] },
  { id: 'r-viewer', name: 'Viewer', description: null, isSystem: true, permissions: [] },
];

describe('InviteUserDialog', () => {
  it('gửi lời mời với vai trò mặc định Viewer và báo hạn lời mời', async () => {
    let body: unknown;
    server.use(
      http.get(`${API}/roles`, () => HttpResponse.json(roles)),
      http.post(`${API}/users/invitations`, async ({ request }) => {
        body = await request.json();
        return HttpResponse.json(
          { id: 'i1', email: 'moi@demo.vn', roleId: 'r-viewer', expiresAt: '2026-09-28T02:00:00Z' },
          { status: 201 },
        );
      }),
    );
    const onOpenChange = vi.fn();
    renderApp(<InviteUserDialog open onOpenChange={onOpenChange} />);
    await userEvent.type(screen.getByLabelText('Email'), 'moi@demo.vn');
    await screen.findByRole('option', { name: 'Viewer' });
    await userEvent.click(screen.getByRole('button', { name: 'Gửi lời mời' }));
    expect(await screen.findByText(/Đã gửi lời mời tới moi@demo.vn/)).toBeInTheDocument();
    expect(screen.getByText(/28\/09\/2026 09:00/)).toBeInTheDocument();
    expect(body).toEqual({ email: 'moi@demo.vn', roleId: 'r-viewer' });
    expect(onOpenChange).toHaveBeenCalledWith(false);
  });

  it('email đã có tài khoản (409) → lỗi hiện dưới ô email', async () => {
    server.use(
      http.get(`${API}/roles`, () => HttpResponse.json(roles)),
      http.post(`${API}/users/invitations`, () =>
        HttpResponse.json({ title: 'Email này đã có tài khoản.', status: 409 }, { status: 409 }),
      ),
    );
    renderApp(<InviteUserDialog open onOpenChange={() => {}} />);
    await userEvent.type(screen.getByLabelText('Email'), 'admin@profitbrain.local');
    await screen.findByRole('option', { name: 'Viewer' });
    await userEvent.click(screen.getByRole('button', { name: 'Gửi lời mời' }));
    expect(await screen.findByText('Email này đã có tài khoản.')).toBeInTheDocument();
  });

  it('email sai định dạng bị chặn ở client', async () => {
    server.use(http.get(`${API}/roles`, () => HttpResponse.json(roles)));
    renderApp(<InviteUserDialog open onOpenChange={() => {}} />);
    await userEvent.type(screen.getByLabelText('Email'), 'khong-phai-email');
    await userEvent.click(screen.getByRole('button', { name: 'Gửi lời mời' }));
    expect(await screen.findByText('Email không hợp lệ')).toBeInTheDocument();
  });
});
```

`src/features/users/UserActions.test.tsx`:

```tsx
import { screen, within } from '@testing-library/react';
import userEvent from '@testing-library/user-event';
import { http, HttpResponse } from 'msw';
import { describe, expect, it } from 'vitest';
import { API } from '@/test/msw/handlers';
import { server } from '@/test/msw/server';
import { renderApp } from '@/test/render';
import type { UserItem } from './types';
import { UserActions } from './UserActions';

const lan: UserItem = { id: 'u2', email: 'lan@demo.vn', fullName: 'Trần Lan', status: 'Active', roles: ['Analyst'], createdAt: '2026-09-24T02:00:00Z' };
const roles = [
  { id: 'r-analyst', name: 'Analyst', description: null, isSystem: true, permissions: [] },
  { id: 'r-viewer', name: 'Viewer', description: null, isSystem: true, permissions: [] },
];

describe('UserActions', () => {
  it('không tự khóa được chính mình', () => {
    renderApp(<UserActions user={lan} currentUserId="u2" />);
    expect(screen.getByRole('button', { name: 'Khóa' })).toBeDisabled();
  });

  it('khóa sau khi xác nhận → PUT status Locked', async () => {
    let body: unknown;
    server.use(
      http.put(`${API}/users/u2/status`, async ({ request }) => {
        body = await request.json();
        return new HttpResponse(null, { status: 204 });
      }),
    );
    renderApp(<UserActions user={lan} currentUserId="u-admin" />);
    await userEvent.click(screen.getByRole('button', { name: 'Khóa' }));
    await userEvent.click(within(screen.getByRole('dialog')).getByRole('button', { name: 'Khóa tài khoản' }));
    expect(await screen.findByText('Đã khóa tài khoản Trần Lan')).toBeInTheDocument();
    expect(body).toEqual({ status: 'Locked' });
  });

  it('gỡ Admin cuối cùng (409) → hiện đúng thông báo của server', async () => {
    server.use(
      http.put(`${API}/users/u2/status`, () =>
        HttpResponse.json({ title: 'Tổ chức phải còn ít nhất một Admin đang hoạt động.' }, { status: 409 }),
      ),
    );
    renderApp(<UserActions user={lan} currentUserId="u-admin" />);
    await userEvent.click(screen.getByRole('button', { name: 'Khóa' }));
    await userEvent.click(within(screen.getByRole('dialog')).getByRole('button', { name: 'Khóa tài khoản' }));
    expect(await screen.findByText('Tổ chức phải còn ít nhất một Admin đang hoạt động.')).toBeInTheDocument();
  });

  it('gán vai trò: chọn sẵn theo tên, bỏ hết thì báo lỗi, lưu gửi roleIds', async () => {
    let body: unknown;
    server.use(
      http.get(`${API}/roles`, () => HttpResponse.json(roles)),
      http.put(`${API}/users/u2/roles`, async ({ request }) => {
        body = await request.json();
        return new HttpResponse(null, { status: 204 });
      }),
    );
    renderApp(<UserActions user={lan} currentUserId="u-admin" />);
    await userEvent.click(screen.getByRole('button', { name: 'Gán vai trò' }));
    const analyst = await screen.findByRole('checkbox', { name: 'Analyst' });
    expect(analyst).toBeChecked();
    await userEvent.click(analyst);
    await userEvent.click(screen.getByRole('button', { name: 'Lưu vai trò' }));
    expect(await screen.findByText('Phải chọn ít nhất một vai trò')).toBeInTheDocument();
    await userEvent.click(screen.getByRole('checkbox', { name: 'Viewer' }));
    await userEvent.click(screen.getByRole('button', { name: 'Lưu vai trò' }));
    expect(await screen.findByText('Đã cập nhật vai trò của Trần Lan')).toBeInTheDocument();
    expect(body).toEqual({ roleIds: ['r-viewer'] });
  });
});
```

- [ ] **Bước 2: Chạy test, xác nhận fail**

Chạy: `npm run test -- src/features/users`
Kỳ vọng: FAIL.

- [ ] **Bước 3: Cài đặt**

`src/features/roles/types.ts`:

```ts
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
```

`src/features/roles/api.ts`:

```ts
import { useQuery } from '@tanstack/react-query';
import { apiFetch } from '@/api/client';
import type { Role } from './types';

export const roleKeys = {
  all: ['roles'] as const,
  detail: (id: string) => ['roles', id] as const,
  permissions: ['permissions'] as const,
};

export const listRoles = (signal?: AbortSignal) => apiFetch<Role[]>('/roles', { signal });

/** `enabled = false` khi dialog chưa mở, để mỗi dòng trong bảng thành viên không gọi /roles. */
export function useRoles(enabled = true) {
  return useQuery({ queryKey: roleKeys.all, queryFn: ({ signal }) => listRoles(signal), staleTime: 60_000, enabled });
}
```

`src/features/users/InviteUserDialog.tsx`:

```tsx
import { zodResolver } from '@hookform/resolvers/zod';
import { useMutation, useQueryClient } from '@tanstack/react-query';
import { useEffect } from 'react';
import { useForm } from 'react-hook-form';
import { toast } from 'sonner';
import { z } from 'zod';
import { ApiError, errorMessage } from '@/api/errors';
import { Button } from '@/components/ui/Button';
import { Dialog } from '@/components/ui/Dialog';
import { Field } from '@/components/ui/Field';
import { Input } from '@/components/ui/Input';
import { Select } from '@/components/ui/Select';
import { useRoles } from '@/features/roles/api';
import { applyServerErrors } from '@/lib/formErrors';
import { formatDateTime } from '@/lib/format';
import { inviteUser, userKeys } from './api';

const schema = z.object({
  email: z.string().trim().min(1, 'Email không hợp lệ').max(256).email('Email không hợp lệ'),
  roleId: z.string().min(1, 'Chọn vai trò'),
});
type FormValues = z.infer<typeof schema>;

export function InviteUserDialog({ open, onOpenChange }: { open: boolean; onOpenChange: (open: boolean) => void }) {
  const queryClient = useQueryClient();
  const roles = useRoles();
  const form = useForm<FormValues>({ resolver: zodResolver(schema), defaultValues: { email: '', roleId: '' } });

  // Vai trò mặc định: Viewer (ít quyền nhất) khi danh sách vai trò đã tải.
  useEffect(() => {
    const viewer = roles.data?.find((r) => r.name === 'Viewer') ?? roles.data?.[0];
    if (viewer && !form.getValues('roleId')) form.setValue('roleId', viewer.id);
  }, [roles.data, form]);

  const invite = useMutation({
    mutationFn: inviteUser,
    onSuccess: async (inv) => {
      toast.success(`Đã gửi lời mời tới ${inv.email}. Lời mời hết hạn lúc ${formatDateTime(inv.expiresAt)}.`);
      form.reset();
      onOpenChange(false);
      await queryClient.invalidateQueries({ queryKey: userKeys.all });
    },
    onError: (e) => {
      if (e instanceof ApiError && e.status === 409) return form.setError('email', { message: errorMessage(e) });
      if (!applyServerErrors(e, form.setError, ['email', 'roleId'])) toast.error(errorMessage(e));
    },
  });

  const { errors } = form.formState;
  return (
    <Dialog
      open={open}
      onOpenChange={onOpenChange}
      title="Mời thành viên"
      description="Người được mời nhận email có link đăng ký, hiệu lực 72 giờ."
    >
      <form onSubmit={form.handleSubmit((v) => invite.mutate(v))} className="space-y-4" noValidate>
        <Field label="Email" htmlFor="invite-email" error={errors.email?.message} required>
          <Input id="invite-email" type="email" autoComplete="off" aria-invalid={!!errors.email} {...form.register('email')} />
        </Field>
        <Field label="Vai trò" htmlFor="invite-role" error={errors.roleId?.message} required>
          <Select id="invite-role" disabled={roles.isPending} {...form.register('roleId')}>
            {roles.data?.map((r) => (
              <option key={r.id} value={r.id}>
                {r.name}
              </option>
            ))}
          </Select>
        </Field>
        <div className="flex justify-end gap-2 pt-2">
          <Button variant="secondary" onClick={() => onOpenChange(false)}>
            Hủy
          </Button>
          <Button type="submit" loading={invite.isPending}>
            Gửi lời mời
          </Button>
        </div>
      </form>
    </Dialog>
  );
}
```

`src/features/users/AssignRolesDialog.tsx`:

```tsx
import { useMutation, useQueryClient } from '@tanstack/react-query';
import { useState } from 'react';
import { toast } from 'sonner';
import { ApiError, errorMessage } from '@/api/errors';
import { Button } from '@/components/ui/Button';
import { Checkbox } from '@/components/ui/Checkbox';
import { Dialog } from '@/components/ui/Dialog';
import { Spinner } from '@/components/ui/Spinner';
import { useRoles } from '@/features/roles/api';
import type { Role } from '@/features/roles/types';
import { assignRoles, userKeys } from './api';
import type { UserItem } from './types';

export function AssignRolesDialog({ user, onOpenChange }: { user: UserItem | null; onOpenChange: (open: boolean) => void }) {
  const roles = useRoles(user !== null);
  return (
    <Dialog open={user !== null} onOpenChange={onOpenChange} title="Gán vai trò" description={user?.email}>
      {user && roles.data ? (
        <AssignRolesForm key={user.id} user={user} roles={roles.data} onDone={() => onOpenChange(false)} />
      ) : (
        <Spinner />
      )}
    </Dialog>
  );
}

function AssignRolesForm({ user, roles, onDone }: { user: UserItem; roles: Role[]; onDone: () => void }) {
  const queryClient = useQueryClient();
  // UserDto trả tên vai trò; API gán vai trò cần id. Tên là duy nhất trong tenant (quyết định #6 backend).
  const [selected, setSelected] = useState(() => new Set(roles.filter((r) => user.roles.includes(r.name)).map((r) => r.id)));
  const [error, setError] = useState<string | null>(null);

  const save = useMutation({
    mutationFn: () => assignRoles(user.id, [...selected]),
    onSuccess: async () => {
      toast.success(`Đã cập nhật vai trò của ${user.fullName || user.email}`);
      onDone();
      await queryClient.invalidateQueries({ queryKey: userKeys.all });
    },
    onError: (e) => setError(e instanceof ApiError && e.status === 400 ? (Object.values(e.fieldErrors)[0]?.[0] ?? errorMessage(e)) : errorMessage(e)),
  });

  const toggle = (id: string) =>
    setSelected((prev) => {
      const next = new Set(prev);
      if (next.has(id)) next.delete(id);
      else next.add(id);
      return next;
    });

  return (
    <form
      onSubmit={(e) => {
        e.preventDefault();
        if (selected.size === 0) return setError('Phải chọn ít nhất một vai trò');
        setError(null);
        save.mutate();
      }}
      className="space-y-4"
    >
      <fieldset className="space-y-2">
        <legend className="sr-only">Vai trò</legend>
        {roles.map((r) => (
          <Checkbox
            key={r.id}
            label={r.name}
            checked={selected.has(r.id)}
            onChange={() => toggle(r.id)}
          />
        ))}
      </fieldset>
      {error && (
        <p role="alert" className="text-sm text-red-600">
          {error}
        </p>
      )}
      <p className="text-xs text-slate-500">Đổi vai trò sẽ đăng xuất người này khỏi mọi thiết bị.</p>
      <div className="flex justify-end gap-2">
        <Button variant="secondary" onClick={onDone}>
          Hủy
        </Button>
        <Button type="submit" loading={save.isPending}>
          Lưu vai trò
        </Button>
      </div>
    </form>
  );
}
```

> Checkbox có `label={r.name}` nên accessible name là tên vai trò. Test tìm `getByRole('checkbox', { name: 'Analyst' })` dựa vào điều này.

`src/features/users/UserActions.tsx`:

```tsx
import { useMutation, useQueryClient } from '@tanstack/react-query';
import { useState } from 'react';
import { toast } from 'sonner';
import { errorMessage } from '@/api/errors';
import { Button } from '@/components/ui/Button';
import { ConfirmDialog } from '@/components/ui/ConfirmDialog';
import { setUserStatus, userKeys } from './api';
import { AssignRolesDialog } from './AssignRolesDialog';
import type { UserItem } from './types';

export function UserActions({ user, currentUserId }: { user: UserItem; currentUserId: string }) {
  const queryClient = useQueryClient();
  const [assigning, setAssigning] = useState(false);
  const [confirming, setConfirming] = useState(false);
  const isSelf = user.id === currentUserId;
  const locking = user.status !== 'Locked';
  const name = user.fullName || user.email;

  const changeStatus = useMutation({
    mutationFn: () => setUserStatus(user.id, locking ? 'Locked' : 'Active'),
    onSuccess: async () => {
      toast.success(locking ? `Đã khóa tài khoản ${name}` : `Đã mở khóa tài khoản ${name}`);
      setConfirming(false);
      await queryClient.invalidateQueries({ queryKey: userKeys.all });
    },
    onError: (e) => {
      setConfirming(false);
      toast.error(errorMessage(e));
    },
  });

  return (
    <div className="flex justify-end gap-2">
      <Button variant="secondary" size="sm" onClick={() => setAssigning(true)}>
        Gán vai trò
      </Button>
      {user.status !== 'Invited' && (
        <Button
          variant={locking ? 'ghost' : 'secondary'}
          size="sm"
          disabled={isSelf}
          title={isSelf ? 'Không thể tự khóa chính mình' : undefined}
          onClick={() => setConfirming(true)}
        >
          {locking ? 'Khóa' : 'Mở khóa'}
        </Button>
      )}
      <AssignRolesDialog user={assigning ? user : null} onOpenChange={(open) => setAssigning(open)} />
      <ConfirmDialog
        open={confirming}
        onOpenChange={setConfirming}
        title={locking ? `Khóa tài khoản ${name}?` : `Mở khóa tài khoản ${name}?`}
        description={
          locking
            ? 'Người này bị đăng xuất khỏi mọi thiết bị. Token đang dùng còn hiệu lực tối đa 15 phút.'
            : 'Người này đăng nhập lại được ngay.'
        }
        confirmLabel={locking ? 'Khóa tài khoản' : 'Mở khóa'}
        tone={locking ? 'danger' : 'primary'}
        loading={changeStatus.isPending}
        onConfirm={() => changeStatus.mutate()}
      />
    </div>
  );
}
```

`src/features/users/UsersPage.tsx`: thêm state `inviting`, nút ở `PageHeader`, cột thao tác:

```tsx
// import thêm
import { useState } from 'react';
import { Button } from '@/components/ui/Button';
import { useMe } from '@/features/me/api';
import { InviteUserDialog } from './InviteUserDialog';
import { UserActions } from './UserActions';

// trong UsersPage():
  const { data: me } = useMe();
  const [inviting, setInviting] = useState(false);

// PageHeader:
      <PageHeader
        title="Thành viên"
        description="Mời thành viên, gán vai trò và khóa tài khoản trong tổ chức."
        actions={<Button onClick={() => setInviting(true)}>Mời thành viên</Button>}
      />

// ô thao tác:
                  <Td className="text-right">
                    <UserActions user={u} currentUserId={me?.id ?? ''} />
                  </Td>

// cuối component, trước thẻ đóng </div> ngoài cùng:
      <InviteUserDialog open={inviting} onOpenChange={setInviting} />
```

- [ ] **Bước 4: Chạy test, xác nhận pass**

Chạy: `npm run test && npm run typecheck && npm run lint`
Kỳ vọng: PASS.

- [ ] **Bước 5: Checkpoint.**

---

### Task 11: Vai trò (danh sách, tạo, sửa, vai trò hệ thống chỉ xem)

**Files:**
- Create: `src/features/roles/permissionGroups.ts`, `src/features/roles/RolesPage.tsx`, `src/features/roles/RoleFormPage.tsx`
- Modify: `src/features/roles/api.ts` (thêm `getRole`, `createRole`, `updateRole`, `listPermissions`), `src/components/layout/nav.ts` (mục Vai trò), `src/app/router.tsx`
- Test: `src/features/roles/permissionGroups.test.ts`, `src/features/roles/RoleFormPage.test.tsx`, `src/features/roles/RolesPage.test.tsx`

**Interfaces:**
- Consumes: `Role`, `PermissionItem`, `roleKeys`, `useRoles` (Task 10); UI kit; `applyServerErrors`
- Produces:
  - `interface RoleInput { name: string; description: string | null; permissions: string[] }`
  - `getRole(id, signal?)`, `createRole(body: RoleInput): Promise<Role>`, `updateRole(id, body: RoleInput): Promise<Role>`, `listPermissions(signal?): Promise<PermissionItem[]>`
  - `groupPermissions(items: PermissionItem[]): { key: string; label: string; items: PermissionItem[] }[]`

- [ ] **Bước 1: Viết test lỗi**

`src/features/roles/permissionGroups.test.ts`:

```ts
import { describe, expect, it } from 'vitest';
import { groupPermissions } from './permissionGroups';

describe('groupPermissions', () => {
  it('nhóm theo tiền tố, giữ thứ tự nhóm cố định, nhóm lạ xếp cuối', () => {
    const groups = groupPermissions([
      { code: 'kpi.read', description: 'Xem KPI' },
      { code: 'dataset.write', description: 'Ghi dữ liệu' },
      { code: 'dataset.read', description: 'Xem dữ liệu' },
      { code: 'future.x', description: 'Mới' },
    ]);
    expect(groups.map((g) => [g.label, g.items.map((i) => i.code)])).toEqual([
      ['Dữ liệu', ['dataset.read', 'dataset.write']],
      ['KPI', ['kpi.read']],
      ['future', ['future.x']],
    ]);
  });
});
```

`src/features/roles/RoleFormPage.test.tsx`:

```tsx
import { screen } from '@testing-library/react';
import userEvent from '@testing-library/user-event';
import { http, HttpResponse } from 'msw';
import { describe, expect, it } from 'vitest';
import { API } from '@/test/msw/handlers';
import { server } from '@/test/msw/server';
import { renderApp } from '@/test/render';
import { RoleFormPage } from './RoleFormPage';

const permissions = [
  { code: 'dataset.read', description: 'Xem dữ liệu' },
  { code: 'dataset.write', description: 'Upload, sửa, xóa dữ liệu' },
  { code: 'kpi.read', description: 'Xem KPI' },
];

describe('RoleFormPage', () => {
  it('tạo vai trò mới rồi quay về danh sách', async () => {
    let body: unknown;
    server.use(
      http.get(`${API}/permissions`, () => HttpResponse.json(permissions)),
      http.post(`${API}/roles`, async ({ request }) => {
        body = await request.json();
        return HttpResponse.json({ id: 'r9', name: 'Kế toán', description: null, isSystem: false, permissions: ['dataset.read'] }, { status: 201 });
      }),
    );
    renderApp(<RoleFormPage />, { route: '/admin/roles/new', path: '/admin/roles/new' });
    await userEvent.type(await screen.findByLabelText('Tên vai trò'), 'Kế toán');
    await userEvent.click(screen.getByRole('checkbox', { name: /Xem dữ liệu/ }));
    await userEvent.click(screen.getByRole('button', { name: 'Tạo vai trò' }));
    expect(await screen.findByText('Đang ở: /admin/roles')).toBeInTheDocument();
    expect(body).toEqual({ name: 'Kế toán', description: null, permissions: ['dataset.read'] });
  });

  it('trùng tên (409) → lỗi dưới ô tên', async () => {
    server.use(
      http.get(`${API}/permissions`, () => HttpResponse.json(permissions)),
      http.post(`${API}/roles`, () => HttpResponse.json({ title: "Vai trò 'Kế toán' đã tồn tại." }, { status: 409 })),
    );
    renderApp(<RoleFormPage />, { route: '/admin/roles/new', path: '/admin/roles/new' });
    await userEvent.type(await screen.findByLabelText('Tên vai trò'), 'Kế toán');
    await userEvent.click(screen.getByRole('button', { name: 'Tạo vai trò' }));
    expect(await screen.findByText("Vai trò 'Kế toán' đã tồn tại.")).toBeInTheDocument();
  });

  it('vai trò hệ thống chỉ xem, không có nút lưu', async () => {
    server.use(
      http.get(`${API}/permissions`, () => HttpResponse.json(permissions)),
      http.get(`${API}/roles/r-viewer`, () =>
        HttpResponse.json({ id: 'r-viewer', name: 'Viewer', description: 'Chỉ xem', isSystem: true, permissions: ['dataset.read', 'kpi.read'] }),
      ),
    );
    renderApp(<RoleFormPage />, { route: '/admin/roles/r-viewer', path: '/admin/roles/:id' });
    expect(await screen.findByText('Vai trò hệ thống không sửa được.')).toBeInTheDocument();
    expect(screen.getByRole('checkbox', { name: /Xem dữ liệu/ })).toBeDisabled();
    expect(screen.getByRole('checkbox', { name: /Xem dữ liệu/ })).toBeChecked();
    expect(screen.queryByRole('button', { name: 'Lưu thay đổi' })).not.toBeInTheDocument();
  });

  it('tên 1 ký tự bị chặn ở client (backend yêu cầu 2–100)', async () => {
    server.use(http.get(`${API}/permissions`, () => HttpResponse.json(permissions)));
    renderApp(<RoleFormPage />, { route: '/admin/roles/new', path: '/admin/roles/new' });
    await userEvent.type(await screen.findByLabelText('Tên vai trò'), 'A');
    await userEvent.click(screen.getByRole('button', { name: 'Tạo vai trò' }));
    expect(await screen.findByText('Tên vai trò dài 2–100 ký tự')).toBeInTheDocument();
  });
});
```

`src/features/roles/RolesPage.test.tsx`:

```tsx
import { screen } from '@testing-library/react';
import { http, HttpResponse } from 'msw';
import { describe, expect, it } from 'vitest';
import { API } from '@/test/msw/handlers';
import { server } from '@/test/msw/server';
import { renderApp } from '@/test/render';
import { RolesPage } from './RolesPage';

describe('RolesPage', () => {
  it('liệt kê vai trò, đánh dấu vai trò hệ thống, đếm permission', async () => {
    server.use(
      http.get(`${API}/roles`, () =>
        HttpResponse.json([
          { id: 'r-admin', name: 'Admin', description: null, isSystem: true, permissions: ['a', 'b', 'c'] },
          { id: 'r9', name: 'Kế toán', description: 'Xem số liệu', isSystem: false, permissions: ['dataset.read'] },
        ]),
      ),
    );
    renderApp(<RolesPage />);
    expect(await screen.findByRole('link', { name: 'Kế toán' })).toHaveAttribute('href', '/admin/roles/r9');
    expect(screen.getByText('Hệ thống')).toBeInTheDocument();
    expect(screen.getByText('3 quyền')).toBeInTheDocument();
  });
});
```

- [ ] **Bước 2: Chạy test, xác nhận fail**

Chạy: `npm run test -- src/features/roles`
Kỳ vọng: FAIL.

- [ ] **Bước 3: Cài đặt**

`src/features/roles/permissionGroups.ts`:

```ts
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
```

`src/features/roles/api.ts`: thêm

```ts
import type { PermissionItem, Role } from './types';

export interface RoleInput {
  name: string;
  description: string | null;
  permissions: string[];
}

export const getRole = (id: string, signal?: AbortSignal) => apiFetch<Role>(`/roles/${id}`, { signal });
export const createRole = (body: RoleInput) => apiFetch<Role>('/roles', { method: 'POST', json: body });
export const updateRole = (id: string, body: RoleInput) => apiFetch<Role>(`/roles/${id}`, { method: 'PUT', json: body });
export const listPermissions = (signal?: AbortSignal) => apiFetch<PermissionItem[]>('/permissions', { signal });
```

`src/features/roles/RolesPage.tsx`:

```tsx
import { Link } from 'react-router';
import { errorMessage } from '@/api/errors';
import { Badge } from '@/components/ui/Badge';
import { PageHeader } from '@/components/ui/PageHeader';
import { Spinner } from '@/components/ui/Spinner';
import { Table, TBody, Td, Th, THead, Tr } from '@/components/ui/Table';
import { useRoles } from './api';

export function RolesPage() {
  const roles = useRoles();
  return (
    <div>
      <PageHeader
        title="Vai trò"
        description="Vai trò gom một tập quyền. Vai trò hệ thống cố định; tổ chức có thể tạo vai trò riêng."
        actions={
          <Link
            to="/admin/roles/new"
            className="inline-flex h-10 items-center rounded-lg bg-brand-600 px-4 text-sm font-medium text-white hover:bg-brand-700"
          >
            Tạo vai trò
          </Link>
        }
      />
      {roles.isPending ? (
        <Spinner />
      ) : roles.isError ? (
        <p className="text-sm text-red-600">{errorMessage(roles.error)}</p>
      ) : (
        <Table>
          <THead>
            <Tr>
              <Th>Tên</Th>
              <Th>Mô tả</Th>
              <Th>Quyền</Th>
            </Tr>
          </THead>
          <TBody>
            {roles.data.map((r) => (
              <Tr key={r.id}>
                <Td>
                  <Link to={`/admin/roles/${r.id}`} className="font-medium text-brand-700 hover:underline">
                    {r.name}
                  </Link>{' '}
                  {r.isSystem && <Badge>Hệ thống</Badge>}
                </Td>
                <Td>{r.description ?? '—'}</Td>
                <Td>{r.permissions.length} quyền</Td>
              </Tr>
            ))}
          </TBody>
        </Table>
      )}
    </div>
  );
}
```

`src/features/roles/RoleFormPage.tsx`:

```tsx
import { zodResolver } from '@hookform/resolvers/zod';
import { useMutation, useQuery, useQueryClient } from '@tanstack/react-query';
import { Controller, useForm } from 'react-hook-form';
import { Link, useNavigate, useParams } from 'react-router';
import { toast } from 'sonner';
import { z } from 'zod';
import { ApiError, errorMessage } from '@/api/errors';
import { Button } from '@/components/ui/Button';
import { Checkbox } from '@/components/ui/Checkbox';
import { Field } from '@/components/ui/Field';
import { Input } from '@/components/ui/Input';
import { PageHeader } from '@/components/ui/PageHeader';
import { Spinner } from '@/components/ui/Spinner';
import { applyServerErrors } from '@/lib/formErrors';
import { createRole, getRole, listPermissions, roleKeys, updateRole } from './api';
import { groupPermissions } from './permissionGroups';
import type { PermissionItem, Role } from './types';

const schema = z.object({
  name: z.string().trim().min(2, 'Tên vai trò dài 2–100 ký tự').max(100, 'Tên vai trò dài 2–100 ký tự'),
  description: z.string().trim().max(300, 'Mô tả tối đa 300 ký tự'),
  permissions: z.array(z.string()),
});
type FormValues = z.infer<typeof schema>;

export function RoleFormPage() {
  const { id } = useParams();
  const permissions = useQuery({ queryKey: roleKeys.permissions, queryFn: ({ signal }) => listPermissions(signal), staleTime: Infinity });
  const role = useQuery({
    queryKey: roleKeys.detail(id ?? 'new'),
    queryFn: ({ signal }) => getRole(id!, signal),
    enabled: !!id,
  });

  if (permissions.isPending || (id && role.isPending)) return <Spinner />;
  if (permissions.isError || role.isError)
    return <p className="text-sm text-red-600">{errorMessage(permissions.error ?? role.error)}</p>;
  return <RoleForm role={id ? role.data : undefined} permissions={permissions.data} />;
}

function RoleForm({ role, permissions }: { role?: Role; permissions: PermissionItem[] }) {
  const navigate = useNavigate();
  const queryClient = useQueryClient();
  const readOnly = role?.isSystem ?? false;
  const form = useForm<FormValues>({
    resolver: zodResolver(schema),
    defaultValues: { name: role?.name ?? '', description: role?.description ?? '', permissions: role?.permissions ?? [] },
  });

  const save = useMutation({
    mutationFn: (v: FormValues) => {
      const body = { name: v.name, description: v.description || null, permissions: v.permissions };
      return role ? updateRole(role.id, body) : createRole(body);
    },
    onSuccess: async (saved) => {
      toast.success(role ? `Đã lưu vai trò ${saved.name}` : `Đã tạo vai trò ${saved.name}`);
      await queryClient.invalidateQueries({ queryKey: roleKeys.all });
      navigate('/admin/roles');
    },
    onError: (e) => {
      if (e instanceof ApiError && e.status === 409) return form.setError('name', { message: errorMessage(e) });
      if (!applyServerErrors(e, form.setError, ['name', 'description', 'permissions'])) toast.error(errorMessage(e));
    },
  });

  const { errors } = form.formState;
  return (
    <div className="max-w-3xl">
      <PageHeader
        title={role ? role.name : 'Tạo vai trò'}
        actions={
          <Link to="/admin/roles" className="text-sm text-slate-600 hover:underline">
            ← Danh sách vai trò
          </Link>
        }
      />
      {readOnly && <p className="mb-4 rounded-lg bg-amber-50 p-3 text-sm text-amber-800">Vai trò hệ thống không sửa được.</p>}
      <form onSubmit={form.handleSubmit((v) => save.mutate(v))} className="space-y-6 rounded-xl border border-slate-200 bg-white p-6" noValidate>
        <fieldset disabled={readOnly} className="space-y-4">
          <Field label="Tên vai trò" htmlFor="role-name" error={errors.name?.message} required>
            <Input id="role-name" aria-invalid={!!errors.name} {...form.register('name')} />
          </Field>
          <Field label="Mô tả" htmlFor="role-description" error={errors.description?.message}>
            <Input id="role-description" {...form.register('description')} />
          </Field>
          <Controller
            control={form.control}
            name="permissions"
            render={({ field }) => (
              <div className="space-y-4">
                {groupPermissions(permissions).map((group) => (
                  <fieldset key={group.key} className="space-y-2">
                    <legend className="text-sm font-semibold text-slate-800">{group.label}</legend>
                    {group.items.map((p) => (
                      <Checkbox
                        key={p.code}
                        label={
                          <>
                            {p.description} <span className="text-xs text-slate-400">({p.code})</span>
                          </>
                        }
                        checked={field.value.includes(p.code)}
                        onChange={(e) =>
                          field.onChange(e.target.checked ? [...field.value, p.code] : field.value.filter((c) => c !== p.code))
                        }
                      />
                    ))}
                  </fieldset>
                ))}
              </div>
            )}
          />
        </fieldset>
        {!readOnly && (
          <Button type="submit" loading={save.isPending}>
            {role ? 'Lưu thay đổi' : 'Tạo vai trò'}
          </Button>
        )}
      </form>
    </div>
  );
}
```

`src/components/layout/nav.ts`: thêm mục thứ hai

```ts
import { ShieldCheck, Users } from 'lucide-react';
// ...
  { to: '/admin/roles', label: 'Vai trò', icon: ShieldCheck, permission: 'user.manage' },
```

`src/app/router.tsx`: thêm ba route, mỗi route bọc `<RequirePermission permission="user.manage">`:

```tsx
      { path: 'admin/roles', element: <RequirePermission permission="user.manage"><RolesPage /></RequirePermission> },
      { path: 'admin/roles/new', element: <RequirePermission permission="user.manage"><RoleFormPage /></RequirePermission> },
      { path: 'admin/roles/:id', element: <RequirePermission permission="user.manage"><RoleFormPage /></RequirePermission> },
```

- [ ] **Bước 4: Chạy test, xác nhận pass**

Chạy: `npm run test && npm run typecheck && npm run lint`
Kỳ vọng: PASS.

- [ ] **Bước 5: Checkpoint.**

---

### Checkpoint FE-2: kiểm chứng và dừng để review

- [ ] `npm run test && npm run typecheck && npm run lint && npm run build`: xanh.
- [ ] Chạy thật: đăng nhập Admin → `/admin/users`.
  1. Mời `analyst@demo.vn` với vai trò Analyst → toast có hạn 72 giờ. Log của Identity/API (Seq) có email chứa link `Account/Register?token=…`.
  2. Mở link đó trong cửa sổ ẩn danh → đăng ký → đăng nhập SPA bằng tài khoản mới → **không** thấy menu Thành viên/Vai trò; vào thẳng `/admin/users` thì thấy "Bạn không có quyền…".
  3. Admin khóa tài khoản analyst → phía analyst: trong tối đa 15 phút, lần renew kế tiếp thất bại và bị đưa về trang login.
  4. Tạo vai trò "Kế toán" (`dataset.read`, `kpi.read`), gán cho analyst; mở vai trò Viewer thấy chế độ chỉ xem.
  5. Tự khóa chính mình: nút bị disable.
- [ ] Cập nhật `frontend/PROGRESS.md`. Dừng lại để review. Commit message gợi ý:

```
feat(frontend): member and role administration

- Members list with URL-synced search/paging, invite, assign roles, lock/unlock
- Custom roles with grouped permission picker; system roles read-only
```

---

## Sprint FE-3: Dataset (upload, ghép cột, import, xem trước)

### Task 12: Danh sách dataset và tạo dataset

**Files:**
- Create: `src/features/datasets/types.ts`, `src/features/datasets/api.ts`, `src/features/datasets/DatasetsPage.tsx`, `src/features/datasets/CreateDatasetDialog.tsx`
- Modify: `src/components/layout/nav.ts` (mục **Dữ liệu** đứng đầu), `src/components/layout/nav.test.ts`, `src/app/router.tsx`
- Test: `src/features/datasets/DatasetsPage.test.tsx`, `src/features/datasets/CreateDatasetDialog.test.tsx`

**Interfaces:**
- Consumes: `apiFetch`, `PagedResult`, `useListParams`, `SearchInput`, `Can`, UI kit, `formatNumber`, `formatDateOnly`, `formatDateTime`
- Produces (types khớp DTO backend):

```ts
export type DatasetVersionStatus = 'Pending' | 'Analyzing' | 'AwaitingMapping' | 'Importing' | 'Ready' | 'Failed';
export type DatasetFileFormat = 'Csv' | 'Xlsx';
export type DatasetFieldType = 'Date' | 'Decimal' | 'Text';
export interface DatasetSchema { culture: string; dateFormat: string | null; columns: Record<string, string>; extraColumns: string[] }
export interface DatasetSummary { id: string; name: string; description: string | null; currentVersionId: string | null; rowCount: number | null; minDate: string | null; maxDate: string | null; lastImportedAt: string | null; createdAt: string }
export interface Dataset { id: string; name: string; description: string | null; sourceType: string; schema: DatasetSchema | null; currentVersionId: string | null; createdAt: string; updatedAt: string }
export interface DatasetField { key: string; type: DatasetFieldType; required: boolean; label: string }
export interface DetectedColumns { headers: string[]; suggestedMapping: DatasetSchema; sampleRows: (string | null)[][] }
export interface RowError { row: number; column: string | null; value: string | null; message: string }
export interface ImportErrorReport { totalErrors: number; message: string | null; errors: RowError[] }
export interface DatasetVersionSummary { id: string; status: DatasetVersionStatus; originalFileName: string; fileSize: number; format: DatasetFileFormat; rowCount: number | null; isCurrent: boolean; createdAt: string; completedAt: string | null }
export interface DatasetVersion extends DatasetVersionSummary { datasetId: string; errorReport: ImportErrorReport | null; detectedColumns: DetectedColumns | null; mapping: DatasetSchema | null; startedAt: string | null }
export interface FactRow { txnDate: string; revenue: number; productCode: string | null; productName: string | null; category: string | null; region: string | null; channel: string | null; customerSegment: string | null; quantity: number | null; cost: number | null; discount: number | null; extra: Record<string, string | null> | null }
export interface DatasetPreview { versionId: string | null; rows: FactRow[] }
```

  - `datasetKeys = { all: ['datasets'], list: (p) => ['datasets', 'list', p], detail: (id) => ['datasets', 'detail', id], versions: (id, page) => ['datasets', 'detail', id, 'versions', page], version: (id, vid) => ['datasets', 'detail', id, 'version', vid], preview: (id) => ['datasets', 'detail', id, 'preview'], fields: ['datasets', 'fields'] }`
  - `listDatasets(p, signal?)`, `createDataset(body: { name: string; description: string | null }): Promise<Dataset>`, `getDataset(id, signal?)`, `deleteDataset(id)`, `listVersions(id, page, signal?)`, `getVersion(id, vid, signal?)`, `confirmMapping(id, vid, schema)`, `getPreview(id, signal?)`, `listFields(signal?)`, `useDatasetFields()`
  - `DATASETS_PAGE_SIZE = 20`, `VERSIONS_PAGE_SIZE = 10`

- [ ] **Bước 1: Viết test lỗi**

`src/features/datasets/DatasetsPage.test.tsx`:

```tsx
import { screen } from '@testing-library/react';
import { http, HttpResponse } from 'msw';
import { describe, expect, it } from 'vitest';
import { viewerMe } from '@/test/fixtures';
import { API } from '@/test/msw/handlers';
import { server } from '@/test/msw/server';
import { renderApp } from '@/test/render';
import { DatasetsPage } from './DatasetsPage';

const items = [
  { id: 'd1', name: 'Doanh thu 2026', description: null, currentVersionId: 'v1', rowCount: 125000, minDate: '2026-01-01', maxDate: '2026-06-30', lastImportedAt: '2026-09-25T02:05:00Z', createdAt: '2026-09-24T01:00:00Z' },
  { id: 'd2', name: 'Chưa có dữ liệu', description: 'Mới tạo', currentVersionId: null, rowCount: null, minDate: null, maxDate: null, lastImportedAt: null, createdAt: '2026-09-24T01:00:00Z' },
];

describe('DatasetsPage', () => {
  it('hiện số dòng, khoảng ngày và link chi tiết', async () => {
    server.use(http.get(`${API}/datasets`, () => HttpResponse.json({ items, page: 1, pageSize: 20, totalCount: 2 })));
    renderApp(<DatasetsPage />);
    expect(await screen.findByRole('link', { name: 'Doanh thu 2026' })).toHaveAttribute('href', '/datasets/d1');
    expect(screen.getByText('125.000')).toBeInTheDocument();
    expect(screen.getByText('01/01/2026 – 30/06/2026')).toBeInTheDocument();
    expect(screen.getByText('Chưa nhập')).toBeInTheDocument();
  });

  it('danh sách rỗng: Admin thấy nút tạo, Viewer thì không', async () => {
    server.use(http.get(`${API}/datasets`, () => HttpResponse.json({ items: [], page: 1, pageSize: 20, totalCount: 0 })));
    const { unmount } = renderApp(<DatasetsPage />);
    expect(await screen.findByText('Chưa có dataset nào')).toBeInTheDocument();
    expect(screen.getAllByRole('button', { name: 'Tạo dataset' }).length).toBeGreaterThan(0);
    unmount();

    server.use(http.get(`${API}/me`, () => HttpResponse.json(viewerMe)));
    renderApp(<DatasetsPage />);
    expect(await screen.findByText('Chưa có dataset nào')).toBeInTheDocument();
    expect(screen.queryByRole('button', { name: 'Tạo dataset' })).not.toBeInTheDocument();
  });
});
```

`src/features/datasets/CreateDatasetDialog.test.tsx`:

```tsx
import { screen } from '@testing-library/react';
import userEvent from '@testing-library/user-event';
import { http, HttpResponse } from 'msw';
import { describe, expect, it } from 'vitest';
import { API } from '@/test/msw/handlers';
import { server } from '@/test/msw/server';
import { renderApp } from '@/test/render';
import { CreateDatasetDialog } from './CreateDatasetDialog';

describe('CreateDatasetDialog', () => {
  it('tạo xong chuyển tới trang chi tiết', async () => {
    let body: unknown;
    server.use(
      http.post(`${API}/datasets`, async ({ request }) => {
        body = await request.json();
        return HttpResponse.json(
          { id: 'd9', name: 'Bán lẻ', description: null, sourceType: 'Upload', schema: null, currentVersionId: null, createdAt: '2026-09-25T00:00:00Z', updatedAt: '2026-09-25T00:00:00Z' },
          { status: 201 },
        );
      }),
    );
    renderApp(<CreateDatasetDialog open onOpenChange={() => {}} />);
    await userEvent.type(screen.getByLabelText('Tên dataset'), ' Bán lẻ ');
    await userEvent.click(screen.getByRole('button', { name: 'Tạo' }));
    expect(await screen.findByText('Đang ở: /datasets/d9')).toBeInTheDocument();
    expect(body).toEqual({ name: 'Bán lẻ', description: null });
  });

  it('trùng tên (409) → lỗi dưới ô tên', async () => {
    server.use(http.post(`${API}/datasets`, () => HttpResponse.json({ title: 'Đã có dataset tên này.' }, { status: 409 })));
    renderApp(<CreateDatasetDialog open onOpenChange={() => {}} />);
    await userEvent.type(screen.getByLabelText('Tên dataset'), 'Bán lẻ');
    await userEvent.click(screen.getByRole('button', { name: 'Tạo' }));
    expect(await screen.findByText('Đã có dataset tên này.')).toBeInTheDocument();
  });
});
```

`src/components/layout/nav.test.ts`: sửa test Admin (vì Dữ liệu giờ đứng đầu) và thêm Viewer:

```ts
  it('Admin → trang Dữ liệu', () => {
    expect(firstAllowedPath(['user.manage', 'dataset.read'])).toBe('/datasets');
  });
  it('chỉ có user.manage → Thành viên', () => {
    expect(firstAllowedPath(['user.manage'])).toBe('/admin/users');
  });
```

(xóa test "Admin (chưa có module dataset)" của Task 9).

- [ ] **Bước 2: Chạy test, xác nhận fail**

Chạy: `npm run test -- src/features/datasets src/components/layout`
Kỳ vọng: FAIL.

- [ ] **Bước 3: Cài đặt**

`src/features/datasets/types.ts`: đúng như khối types ở phần Interfaces bên trên, thêm hàm:

```ts
/** Worker đang làm việc với version: cần poll. */
export const isBusy = (status: DatasetVersionStatus | undefined) =>
  status === 'Pending' || status === 'Analyzing' || status === 'Importing';
```

`src/features/datasets/api.ts`:

```ts
import { useQuery } from '@tanstack/react-query';
import { apiFetch } from '@/api/client';
import type { PagedResult } from '@/api/types';
import type {
  Dataset,
  DatasetField,
  DatasetPreview,
  DatasetSchema,
  DatasetSummary,
  DatasetVersion,
  DatasetVersionSummary,
} from './types';

export const DATASETS_PAGE_SIZE = 20;
export const VERSIONS_PAGE_SIZE = 10;

export const datasetKeys = {
  all: ['datasets'] as const,
  list: (p: { page: number; search: string }) => ['datasets', 'list', p] as const,
  detail: (id: string) => ['datasets', 'detail', id] as const,
  versions: (id: string, page: number) => ['datasets', 'detail', id, 'versions', page] as const,
  version: (id: string, vid: string) => ['datasets', 'detail', id, 'version', vid] as const,
  preview: (id: string) => ['datasets', 'detail', id, 'preview'] as const,
  fields: ['datasets', 'fields'] as const,
};

export function listDatasets(p: { page: number; search: string }, signal?: AbortSignal) {
  const qs = new URLSearchParams({ page: String(p.page), pageSize: String(DATASETS_PAGE_SIZE) });
  if (p.search) qs.set('search', p.search);
  return apiFetch<PagedResult<DatasetSummary>>(`/datasets?${qs}`, { signal });
}

export const createDataset = (body: { name: string; description: string | null }) =>
  apiFetch<Dataset>('/datasets', { method: 'POST', json: body });

export const getDataset = (id: string, signal?: AbortSignal) => apiFetch<Dataset>(`/datasets/${id}`, { signal });

export const deleteDataset = (id: string) => apiFetch<void>(`/datasets/${id}`, { method: 'DELETE' });

export const listVersions = (id: string, page: number, signal?: AbortSignal) =>
  apiFetch<PagedResult<DatasetVersionSummary>>(`/datasets/${id}/versions?page=${page}&pageSize=${VERSIONS_PAGE_SIZE}`, { signal });

export const getVersion = (id: string, vid: string, signal?: AbortSignal) =>
  apiFetch<DatasetVersion>(`/datasets/${id}/versions/${vid}`, { signal });

export const confirmMapping = (id: string, vid: string, schema: DatasetSchema) =>
  apiFetch<void>(`/datasets/${id}/versions/${vid}/mapping`, { method: 'POST', json: schema });

export const getPreview = (id: string, signal?: AbortSignal) =>
  apiFetch<DatasetPreview>(`/datasets/${id}/preview?limit=100`, { signal });

export const listFields = (signal?: AbortSignal) => apiFetch<DatasetField[]>('/datasets/fields', { signal });

export function useDatasetFields() {
  return useQuery({ queryKey: datasetKeys.fields, queryFn: ({ signal }) => listFields(signal), staleTime: Infinity });
}
```

`src/features/datasets/CreateDatasetDialog.tsx`:

```tsx
import { zodResolver } from '@hookform/resolvers/zod';
import { useMutation, useQueryClient } from '@tanstack/react-query';
import { useForm } from 'react-hook-form';
import { useNavigate } from 'react-router';
import { toast } from 'sonner';
import { z } from 'zod';
import { ApiError, errorMessage } from '@/api/errors';
import { Button } from '@/components/ui/Button';
import { Dialog } from '@/components/ui/Dialog';
import { Field } from '@/components/ui/Field';
import { Input } from '@/components/ui/Input';
import { applyServerErrors } from '@/lib/formErrors';
import { createDataset, datasetKeys } from './api';

const schema = z.object({
  name: z.string().trim().min(1, 'Tên dataset không được để trống').max(200, 'Tên tối đa 200 ký tự'),
  description: z.string().trim().max(1000, 'Mô tả tối đa 1000 ký tự'),
});
type FormValues = z.infer<typeof schema>;

export function CreateDatasetDialog({ open, onOpenChange }: { open: boolean; onOpenChange: (open: boolean) => void }) {
  const navigate = useNavigate();
  const queryClient = useQueryClient();
  const form = useForm<FormValues>({ resolver: zodResolver(schema), defaultValues: { name: '', description: '' } });
  const create = useMutation({
    mutationFn: (v: FormValues) => createDataset({ name: v.name, description: v.description || null }),
    onSuccess: async (dataset) => {
      toast.success(`Đã tạo dataset ${dataset.name}`);
      onOpenChange(false);
      await queryClient.invalidateQueries({ queryKey: datasetKeys.all });
      navigate(`/datasets/${dataset.id}`);
    },
    onError: (e) => {
      if (e instanceof ApiError && e.status === 409) return form.setError('name', { message: errorMessage(e) });
      if (!applyServerErrors(e, form.setError, ['name', 'description'])) toast.error(errorMessage(e));
    },
  });

  const { errors } = form.formState;
  return (
    <Dialog open={open} onOpenChange={onOpenChange} title="Tạo dataset" description="Mỗi dataset là một bảng dữ liệu bán hàng; mỗi lần upload thay thế toàn bộ dữ liệu cũ.">
      <form onSubmit={form.handleSubmit((v) => create.mutate(v))} className="space-y-4" noValidate>
        <Field label="Tên dataset" htmlFor="dataset-name" error={errors.name?.message} required>
          <Input id="dataset-name" aria-invalid={!!errors.name} {...form.register('name')} />
        </Field>
        <Field label="Mô tả" htmlFor="dataset-description" error={errors.description?.message}>
          <Input id="dataset-description" {...form.register('description')} />
        </Field>
        <div className="flex justify-end gap-2 pt-2">
          <Button variant="secondary" onClick={() => onOpenChange(false)}>
            Hủy
          </Button>
          <Button type="submit" loading={create.isPending}>
            Tạo
          </Button>
        </div>
      </form>
    </Dialog>
  );
}
```

`src/features/datasets/DatasetsPage.tsx`:

```tsx
import { keepPreviousData, useQuery } from '@tanstack/react-query';
import { Database } from 'lucide-react';
import { useState } from 'react';
import { Link } from 'react-router';
import { errorMessage } from '@/api/errors';
import { Button } from '@/components/ui/Button';
import { EmptyState } from '@/components/ui/EmptyState';
import { PageHeader } from '@/components/ui/PageHeader';
import { Pagination } from '@/components/ui/Pagination';
import { SearchInput } from '@/components/ui/SearchInput';
import { Spinner } from '@/components/ui/Spinner';
import { Table, TBody, Td, Th, THead, Tr } from '@/components/ui/Table';
import { Can } from '@/features/me/Can';
import { formatDateOnly, formatDateTime, formatNumber } from '@/lib/format';
import { useListParams } from '@/lib/useListParams';
import { DATASETS_PAGE_SIZE, datasetKeys, listDatasets } from './api';
import { CreateDatasetDialog } from './CreateDatasetDialog';

export function DatasetsPage() {
  const { page, search, setPage, setSearch } = useListParams();
  const [creating, setCreating] = useState(false);
  const datasets = useQuery({
    queryKey: datasetKeys.list({ page, search }),
    queryFn: ({ signal }) => listDatasets({ page, search }, signal),
    placeholderData: keepPreviousData,
  });
  const createButton = (
    <Can permission="dataset.write">
      <Button onClick={() => setCreating(true)}>Tạo dataset</Button>
    </Can>
  );

  return (
    <div>
      <PageHeader title="Dữ liệu" description="Dataset bán hàng dùng cho KPI, báo cáo và phân tích AI." actions={createButton} />
      <div className="mb-4">
        <SearchInput value={search} onSearch={setSearch} label="Tìm dataset" placeholder="Tìm theo tên" />
      </div>
      {datasets.isPending ? (
        <Spinner />
      ) : datasets.isError ? (
        <p className="text-sm text-red-600">{errorMessage(datasets.error)}</p>
      ) : datasets.data.items.length === 0 ? (
        <EmptyState
          icon={Database}
          title={search ? 'Không tìm thấy dataset nào' : 'Chưa có dataset nào'}
          description={search ? undefined : 'Tạo dataset rồi tải file CSV/XLSX lên để bắt đầu.'}
          action={search ? undefined : createButton}
        />
      ) : (
        <div className="space-y-4">
          <Table>
            <THead>
              <Tr>
                <Th>Tên</Th>
                <Th className="text-right">Số dòng</Th>
                <Th>Khoảng thời gian</Th>
                <Th>Nhập gần nhất</Th>
              </Tr>
            </THead>
            <TBody>
              {datasets.data.items.map((d) => (
                <Tr key={d.id}>
                  <Td>
                    <Link to={`/datasets/${d.id}`} className="font-medium text-brand-700 hover:underline">
                      {d.name}
                    </Link>
                    {d.description && <div className="text-slate-500">{d.description}</div>}
                  </Td>
                  <Td className="text-right tabular-nums">{formatNumber(d.rowCount)}</Td>
                  <Td>{d.minDate ? `${formatDateOnly(d.minDate)} – ${formatDateOnly(d.maxDate)}` : '—'}</Td>
                  <Td>{d.lastImportedAt ? formatDateTime(d.lastImportedAt) : <span className="text-slate-400">Chưa nhập</span>}</Td>
                </Tr>
              ))}
            </TBody>
          </Table>
          <Pagination page={page} pageSize={DATASETS_PAGE_SIZE} totalCount={datasets.data.totalCount} onPageChange={setPage} />
        </div>
      )}
      <CreateDatasetDialog open={creating} onOpenChange={setCreating} />
    </div>
  );
}
```

`src/components/layout/nav.ts`: chèn lên **đầu** `NAV_ITEMS`:

```ts
import { Database, ShieldCheck, Users } from 'lucide-react';
// ...
  { to: '/datasets', label: 'Dữ liệu', icon: Database, permission: 'dataset.read' },
```

`src/app/router.tsx`: thêm

```tsx
      { path: 'datasets', element: <RequirePermission permission="dataset.read"><DatasetsPage /></RequirePermission> },
```

- [ ] **Bước 4: Chạy test, xác nhận pass**

Chạy: `npm run test && npm run typecheck && npm run lint`
Kỳ vọng: PASS.

- [ ] **Bước 5: Checkpoint.**

---

### Task 13: Upload file (kiểm tra ở client, tiến độ, hủy)

**Files:**
- Create: `src/features/datasets/upload.ts`, `src/features/datasets/UploadDropzone.tsx`
- Test: `src/features/datasets/upload.test.ts`, `src/features/datasets/UploadDropzone.test.tsx`

**Interfaces:**
- Consumes: `apiUpload` (Task 4), `errorMessage`, `formatBytes`, `Button`
- Produces:
  - `MAX_UPLOAD_BYTES = 50 * 1024 * 1024`, `validateUploadFile(file: File): string | null`
  - `uploadDatasetFile(datasetId: string, file: File, opts?: { onProgress?; signal? }): Promise<{ versionId: string }>`
  - `UploadDropzone({ datasetId: string; onUploaded(versionId: string): void })`

- [ ] **Bước 1: Viết test lỗi**

`src/features/datasets/upload.test.ts`:

```ts
import { describe, expect, it } from 'vitest';
import { MAX_UPLOAD_BYTES, validateUploadFile } from './upload';

const file = (name: string, size: number) => {
  const f = new File(['x'], name);
  Object.defineProperty(f, 'size', { value: size });
  return f;
};

describe('validateUploadFile', () => {
  it('nhận .csv và .xlsx, không phân biệt hoa thường, tên có dấu', () => {
    expect(validateUploadFile(file('Doanh thu tháng 3.CSV', 100))).toBeNull();
    expect(validateUploadFile(file('bán-hàng.xlsx', 100))).toBeNull();
  });
  it.each(['a.xls', 'a.txt', 'a.csv.exe', 'xlsx'])('từ chối %s', (name) => {
    expect(validateUploadFile(file(name, 100))).toBe('Chỉ nhận file .csv (UTF-8) hoặc .xlsx.');
  });
  it('từ chối file rỗng', () => {
    expect(validateUploadFile(file('a.csv', 0))).toBe('File rỗng.');
  });
  it('đúng 50 MB được, lớn hơn thì từ chối kèm dung lượng', () => {
    expect(validateUploadFile(file('a.csv', MAX_UPLOAD_BYTES))).toBeNull();
    expect(validateUploadFile(file('a.csv', 60 * 1024 * 1024))).toBe('File 60 MB vượt quá giới hạn 50 MB.');
  });
});
```

`src/features/datasets/UploadDropzone.test.tsx`:

```tsx
import { screen } from '@testing-library/react';
import userEvent from '@testing-library/user-event';
import { http, HttpResponse } from 'msw';
import { describe, expect, it, vi } from 'vitest';
import { API } from '@/test/msw/handlers';
import { server } from '@/test/msw/server';
import { renderApp } from '@/test/render';
import { UploadDropzone } from './UploadDropzone';

// applyAccept: false để thử được file sai đuôi (mặc định user-event lọc theo thuộc tính accept).
const user = () => userEvent.setup({ applyAccept: false });

describe('UploadDropzone', () => {
  it('file sai đuôi bị chặn, không gọi API', async () => {
    const onUploaded = vi.fn();
    renderApp(<UploadDropzone datasetId="d1" onUploaded={onUploaded} />);
    await user().upload(screen.getByLabelText('Chọn file'), new File(['x'], 'bao-cao.xls'));
    expect(screen.getByRole('alert')).toHaveTextContent('Chỉ nhận file .csv (UTF-8) hoặc .xlsx.');
    expect(onUploaded).not.toHaveBeenCalled();
  });

  it('upload thành công gọi onUploaded(versionId)', async () => {
    server.use(http.post(`${API}/datasets/d1/uploads`, () => HttpResponse.json({ versionId: 'v7' }, { status: 202 })));
    const onUploaded = vi.fn();
    renderApp(<UploadDropzone datasetId="d1" onUploaded={onUploaded} />);
    await user().upload(screen.getByLabelText('Chọn file'), new File(['ngay;doanh thu'], 'doanh-thu.csv'));
    await vi.waitFor(() => expect(onUploaded).toHaveBeenCalledWith('v7'));
  });

  it('409 (đang có file xử lý) → hiện thông báo của server', async () => {
    server.use(
      http.post(`${API}/datasets/d1/uploads`, () =>
        HttpResponse.json({ title: 'Dataset đang xử lý file, vui lòng thử lại sau.' }, { status: 409 }),
      ),
    );
    renderApp(<UploadDropzone datasetId="d1" onUploaded={() => {}} />);
    await user().upload(screen.getByLabelText('Chọn file'), new File(['x'], 'a.csv'));
    expect(await screen.findByRole('alert')).toHaveTextContent('Dataset đang xử lý file, vui lòng thử lại sau.');
  });
});
```

- [ ] **Bước 2: Chạy test, xác nhận fail**

Chạy: `npm run test -- src/features/datasets/upload.test.ts src/features/datasets/UploadDropzone.test.tsx`
Kỳ vọng: FAIL.

- [ ] **Bước 3: Cài đặt**

`src/features/datasets/upload.ts`:

```ts
import { apiUpload } from '@/api/client';
import { formatBytes } from '@/lib/format';

/** Khớp DatasetLimits.MaxFileBytes của backend. */
export const MAX_UPLOAD_BYTES = 50 * 1024 * 1024;
const EXTENSIONS = ['.csv', '.xlsx'];

/** Chặn trước khi gửi: file quá lớn có thể bị Kestrel cắt kết nối (trình duyệt chỉ thấy lỗi mạng). */
export function validateUploadFile(file: File): string | null {
  const name = file.name.toLowerCase();
  if (!EXTENSIONS.some((ext) => name.endsWith(ext) && name.length > ext.length)) return 'Chỉ nhận file .csv (UTF-8) hoặc .xlsx.';
  if (file.size === 0) return 'File rỗng.';
  if (file.size > MAX_UPLOAD_BYTES) return `File ${formatBytes(file.size)} vượt quá giới hạn 50 MB.`;
  return null;
}

export function uploadDatasetFile(
  datasetId: string,
  file: File,
  opts: { onProgress?: (fraction: number) => void; signal?: AbortSignal } = {},
) {
  const form = new FormData();
  form.append('file', file, file.name);
  return apiUpload<{ versionId: string }>(`/datasets/${datasetId}/uploads`, form, opts);
}
```

`src/features/datasets/UploadDropzone.tsx`:

```tsx
import { UploadCloud } from 'lucide-react';
import { useEffect, useRef, useState, type DragEvent } from 'react';
import { errorMessage } from '@/api/errors';
import { Button } from '@/components/ui/Button';
import { cn } from '@/lib/cn';
import { formatBytes } from '@/lib/format';
import { uploadDatasetFile, validateUploadFile } from './upload';

type UploadState = { kind: 'idle' } | { kind: 'uploading'; file: File; progress: number } | { kind: 'error'; message: string };

export function UploadDropzone({ datasetId, onUploaded }: { datasetId: string; onUploaded: (versionId: string) => void }) {
  const [state, setState] = useState<UploadState>({ kind: 'idle' });
  const [dragging, setDragging] = useState(false);
  const abortRef = useRef<AbortController | null>(null);

  useEffect(() => () => abortRef.current?.abort(), []); // rời trang thì hủy upload

  const start = async (file: File) => {
    const invalid = validateUploadFile(file);
    if (invalid) return setState({ kind: 'error', message: invalid });
    const controller = new AbortController();
    abortRef.current = controller;
    setState({ kind: 'uploading', file, progress: 0 });
    try {
      const { versionId } = await uploadDatasetFile(datasetId, file, {
        signal: controller.signal,
        onProgress: (progress) => setState({ kind: 'uploading', file, progress }),
      });
      setState({ kind: 'idle' });
      onUploaded(versionId);
    } catch (e) {
      if (e instanceof DOMException && e.name === 'AbortError') return setState({ kind: 'idle' });
      setState({ kind: 'error', message: errorMessage(e) });
    }
  };

  const onDrop = (e: DragEvent) => {
    e.preventDefault();
    setDragging(false);
    const file = e.dataTransfer.files[0];
    if (file) void start(file);
  };

  if (state.kind === 'uploading')
    return (
      <div className="rounded-xl border border-slate-200 bg-white p-6">
        <div className="mb-2 flex justify-between text-sm">
          <span className="font-medium">{state.file.name}</span>
          <span className="text-slate-500">
            {Math.round(state.progress * 100)}% · {formatBytes(state.file.size)}
          </span>
        </div>
        <div className="h-2 overflow-hidden rounded-full bg-slate-100" role="progressbar" aria-label="Tiến độ upload" aria-valuenow={Math.round(state.progress * 100)} aria-valuemin={0} aria-valuemax={100}>
          <div className="h-full bg-brand-600 transition-[width]" style={{ width: `${state.progress * 100}%` }} />
        </div>
        <Button variant="ghost" size="sm" className="mt-3" onClick={() => abortRef.current?.abort()}>
          Hủy upload
        </Button>
      </div>
    );

  return (
    <div>
      <label
        onDragOver={(e) => {
          e.preventDefault();
          setDragging(true);
        }}
        onDragLeave={() => setDragging(false)}
        onDrop={onDrop}
        className={cn(
          'flex cursor-pointer flex-col items-center rounded-xl border-2 border-dashed bg-white px-6 py-10 text-center transition-colors',
          dragging ? 'border-brand-500 bg-brand-50' : 'border-slate-300 hover:border-brand-500',
        )}
      >
        <UploadCloud aria-hidden className="mb-2 size-8 text-slate-400" />
        <span className="font-medium text-slate-800">Kéo thả file vào đây hoặc bấm để chọn</span>
        <span className="mt-1 text-sm text-slate-500">.csv (UTF-8) hoặc .xlsx, tối đa 50 MB. Dữ liệu mới thay thế toàn bộ dữ liệu cũ.</span>
        <input
          type="file"
          aria-label="Chọn file"
          accept=".csv,.xlsx,text/csv,application/vnd.openxmlformats-officedocument.spreadsheetml.sheet"
          className="sr-only"
          onChange={(e) => {
            const file = e.target.files?.[0];
            e.target.value = ''; // cho phép chọn lại cùng một file
            if (file) void start(file);
          }}
        />
      </label>
      {state.kind === 'error' && (
        <p role="alert" className="mt-2 text-sm text-red-600">
          {state.message}
        </p>
      )}
    </div>
  );
}
```

- [ ] **Bước 4: Chạy test, xác nhận pass**

Chạy: `npm run test -- src/features/datasets && npm run typecheck`
Kỳ vọng: PASS.

- [ ] **Bước 5: Checkpoint.**

---

### Task 14: Trang theo dõi version (poll, trạng thái, báo lỗi)

**Files:**
- Create: `src/features/datasets/polling.ts`, `src/features/datasets/status.ts`, `src/features/datasets/VersionStatusBadge.tsx`, `src/features/datasets/ErrorReport.tsx`, `src/features/datasets/useDatasetVersion.ts`, `src/features/datasets/ImportVersionPage.tsx`
- Modify: `src/app/router.tsx` (route `datasets/:id/versions/:versionId`)
- Test: `src/features/datasets/ImportVersionPage.test.tsx`

**Interfaces:**
- Consumes: `getVersion`, `datasetKeys`, `isBusy`, các type (Task 12); UI kit
- Produces:
  - `VERSION_POLL_MS = 2000`
  - `STATUS_LABELS: Record<DatasetVersionStatus, { label: string; tone: BadgeTone }>`
  - `VersionStatusBadge({ status })`, `ErrorReport({ report: ImportErrorReport })`
  - `useDatasetVersion(datasetId: string, versionId: string)` (TanStack `UseQueryResult<DatasetVersion, Error>` có poll)
  - `ImportVersionPage()`; Task 15 chèn `MappingForm` vào nhánh `AwaitingMapping`

- [ ] **Bước 1: Viết test lỗi**

`src/features/datasets/ImportVersionPage.test.tsx`:

```tsx
import { screen } from '@testing-library/react';
import { http, HttpResponse } from 'msw';
import { describe, expect, it, vi } from 'vitest';
import { API } from '@/test/msw/handlers';
import { server } from '@/test/msw/server';
import { renderApp } from '@/test/render';
import { ImportVersionPage } from './ImportVersionPage';
import type { DatasetVersion } from './types';

vi.mock('./polling', () => ({ VERSION_POLL_MS: 30 }));

const base: DatasetVersion = {
  id: 'v1', datasetId: 'd1', status: 'Pending', originalFileName: 'doanh-thu.csv', fileSize: 2048, format: 'Csv',
  rowCount: null, isCurrent: false, errorReport: null, detectedColumns: null, mapping: null,
  createdAt: '2026-09-25T02:00:00Z', startedAt: null, completedAt: null,
};
const route = { route: '/datasets/d1/versions/v1', path: '/datasets/:id/versions/:versionId' };

function serveSequence(...versions: Partial<DatasetVersion>[]) {
  let i = 0;
  const counter = { calls: 0 };
  server.use(
    http.get(`${API}/datasets/d1/versions/v1`, () => {
      counter.calls++;
      const v = { ...base, ...versions[Math.min(i++, versions.length - 1)] };
      return HttpResponse.json(v);
    }),
  );
  return counter;
}

describe('ImportVersionPage', () => {
  it('poll tới Ready rồi dừng', async () => {
    const counter = serveSequence({ status: 'Analyzing' }, { status: 'Importing' }, { status: 'Ready', rowCount: 1500, isCurrent: true });
    renderApp(<ImportVersionPage />, route);
    expect(await screen.findByText('Đang phân tích file…')).toBeInTheDocument();
    expect(await screen.findByText('Đã nhập 1.500 dòng')).toBeInTheDocument();
    const calls = counter.calls;
    await new Promise((r) => setTimeout(r, 150));
    expect(counter.calls).toBe(calls);
  });

  it('Failed có lỗi từng dòng: hiện bảng lỗi và tổng số lỗi', async () => {
    serveSequence({
      status: 'Failed',
      errorReport: {
        totalErrors: 1200,
        message: null,
        errors: [{ row: 5, column: 'Doanh thu', value: 'abc', message: 'Không phải số' }],
      },
    });
    renderApp(<ImportVersionPage />, route);
    expect(await screen.findByText('Không phải số')).toBeInTheDocument();
    expect(screen.getByText('Hiển thị 1/1.200 lỗi đầu tiên. Sửa file rồi tải lên lại.')).toBeInTheDocument();
  });

  it('Failed lỗi cấp file: hiện message', async () => {
    serveSequence({ status: 'Failed', errorReport: { totalErrors: 0, message: 'File không có dòng tiêu đề', errors: [] } });
    renderApp(<ImportVersionPage />, route);
    expect(await screen.findByText('File không có dòng tiêu đề')).toBeInTheDocument();
  });

  it('404 (dataset bị xóa ở tab khác) → báo không tìm thấy, không poll tiếp', async () => {
    const counter = { calls: 0 };
    server.use(
      http.get(`${API}/datasets/d1/versions/v1`, () => {
        counter.calls++;
        return HttpResponse.json({ title: "Không tìm thấy dataset 'd1'." }, { status: 404 });
      }),
    );
    renderApp(<ImportVersionPage />, route);
    expect(await screen.findByText("Không tìm thấy dataset 'd1'.")).toBeInTheDocument();
    await new Promise((r) => setTimeout(r, 150));
    expect(counter.calls).toBe(1);
  });
});
```

- [ ] **Bước 2: Chạy test, xác nhận fail**

Chạy: `npm run test -- src/features/datasets/ImportVersionPage.test.tsx`
Kỳ vọng: FAIL.

- [ ] **Bước 3: Cài đặt**

`src/features/datasets/polling.ts`:

```ts
/** Chu kỳ poll trạng thái version. Tách file riêng để test mock được. Thay bằng SignalR khi có NotificationHub. */
export const VERSION_POLL_MS = 2000;
```

`src/features/datasets/status.ts`:

```ts
import type { BadgeTone } from '@/components/ui/Badge';
import type { DatasetVersionStatus } from './types';

export const STATUS_LABELS: Record<DatasetVersionStatus, { label: string; tone: BadgeTone }> = {
  Pending: { label: 'Đang chờ', tone: 'neutral' },
  Analyzing: { label: 'Đang phân tích', tone: 'info' },
  AwaitingMapping: { label: 'Chờ ghép cột', tone: 'warning' },
  Importing: { label: 'Đang nhập', tone: 'info' },
  Ready: { label: 'Hoàn tất', tone: 'success' },
  Failed: { label: 'Lỗi', tone: 'danger' },
};
```

`src/features/datasets/VersionStatusBadge.tsx`:

```tsx
import { Badge } from '@/components/ui/Badge';
import { STATUS_LABELS } from './status';
import type { DatasetVersionStatus } from './types';

export function VersionStatusBadge({ status }: { status: DatasetVersionStatus }) {
  const { label, tone } = STATUS_LABELS[status];
  return <Badge tone={tone}>{label}</Badge>;
}
```

`src/features/datasets/useDatasetVersion.ts`:

```ts
import { useQuery } from '@tanstack/react-query';
import { getVersion, datasetKeys } from './api';
import { VERSION_POLL_MS } from './polling';
import { isBusy } from './types';

/** Poll khi Worker còn xử lý; dừng khi AwaitingMapping/Ready/Failed hoặc lỗi (vd. 404). Tab ẩn thì tạm dừng (mặc định của TanStack). */
export function useDatasetVersion(datasetId: string, versionId: string) {
  return useQuery({
    queryKey: datasetKeys.version(datasetId, versionId),
    queryFn: ({ signal }) => getVersion(datasetId, versionId, signal),
    refetchInterval: (q) => (q.state.status !== 'error' && isBusy(q.state.data?.status) ? VERSION_POLL_MS : false),
  });
}
```

`src/features/datasets/ErrorReport.tsx`:

```tsx
import { Table, TBody, Td, Th, THead, Tr } from '@/components/ui/Table';
import { formatNumber } from '@/lib/format';
import type { ImportErrorReport } from './types';

export function ErrorReport({ report }: { report: ImportErrorReport }) {
  if (report.message) return <p className="rounded-lg bg-red-50 p-4 text-sm text-red-700">{report.message}</p>;
  return (
    <div className="space-y-3">
      <p className="text-sm text-slate-600">
        {report.totalErrors > report.errors.length
          ? `Hiển thị ${formatNumber(report.errors.length)}/${formatNumber(report.totalErrors)} lỗi đầu tiên. Sửa file rồi tải lên lại.`
          : `${formatNumber(report.totalErrors)} lỗi. Sửa file rồi tải lên lại.`}
      </p>
      <Table>
        <THead>
          <Tr>
            <Th>Dòng</Th>
            <Th>Cột</Th>
            <Th>Giá trị</Th>
            <Th>Lỗi</Th>
          </Tr>
        </THead>
        <TBody>
          {report.errors.map((e, i) => (
            <Tr key={`${e.row}-${e.column}-${i}`}>
              <Td className="tabular-nums">{e.row}</Td>
              <Td>{e.column ?? '—'}</Td>
              <Td className="max-w-48 truncate font-mono text-xs" title={e.value ?? undefined}>
                {e.value ?? '—'}
              </Td>
              <Td>{e.message}</Td>
            </Tr>
          ))}
        </TBody>
      </Table>
    </div>
  );
}
```

`src/features/datasets/ImportVersionPage.tsx`:

```tsx
import { useQueryClient } from '@tanstack/react-query';
import { CheckCircle2 } from 'lucide-react';
import { useEffect } from 'react';
import { Link, useParams } from 'react-router';
import { errorMessage } from '@/api/errors';
import { PageHeader } from '@/components/ui/PageHeader';
import { Spinner } from '@/components/ui/Spinner';
import { formatBytes, formatDateTime, formatNumber } from '@/lib/format';
import { datasetKeys } from './api';
import { ErrorReport } from './ErrorReport';
import { useDatasetVersion } from './useDatasetVersion';
import { VersionStatusBadge } from './VersionStatusBadge';

const BUSY_TEXT = { Pending: 'Đang chờ xử lý…', Analyzing: 'Đang phân tích file…', Importing: 'Đang nhập dữ liệu…' } as const;

export function ImportVersionPage() {
  const { id = '', versionId = '' } = useParams();
  const queryClient = useQueryClient();
  const version = useDatasetVersion(id, versionId);
  const status = version.data?.status;

  // Version xong (Ready/Failed) thì làm mới trang chi tiết và danh sách dataset.
  useEffect(() => {
    if (status === 'Ready' || status === 'Failed') {
      void queryClient.invalidateQueries({ queryKey: ['datasets', 'list'] });
      void queryClient.invalidateQueries({ queryKey: datasetKeys.detail(id), predicate: (q) => q.queryKey[3] !== 'version' });
    }
  }, [status, id, queryClient]);

  const back = (
    <Link to={`/datasets/${id}`} className="text-sm text-slate-600 hover:underline">
      ← Về dataset
    </Link>
  );

  if (version.isPending) return <Spinner />;
  if (version.isError)
    return (
      <div>
        <PageHeader title="Lần nhập dữ liệu" actions={back} />
        <p className="text-sm text-red-600">{errorMessage(version.error)}</p>
      </div>
    );

  const v = version.data;
  return (
    <div className="max-w-5xl">
      <PageHeader
        title={v.originalFileName}
        description={
          <span className="flex flex-wrap items-center gap-2">
            <VersionStatusBadge status={v.status} /> {formatBytes(v.fileSize)} · tải lên {formatDateTime(v.createdAt)}
          </span>
        }
        actions={back}
      />
      {(v.status === 'Pending' || v.status === 'Analyzing' || v.status === 'Importing') && (
        <div role="status" className="flex items-center gap-3 rounded-xl border border-slate-200 bg-white p-6 text-slate-700">
          <Spinner className="size-5" />
          {BUSY_TEXT[v.status]}
        </div>
      )}
      {v.status === 'AwaitingMapping' && <p className="text-sm text-slate-600">{/* Task 15: MappingForm */}Chờ ghép cột.</p>}
      {v.status === 'Ready' && (
        <div className="flex items-center gap-3 rounded-xl border border-emerald-200 bg-emerald-50 p-6 text-emerald-800">
          <CheckCircle2 aria-hidden className="size-6" />
          <div>
            <p className="font-medium">Đã nhập {formatNumber(v.rowCount)} dòng</p>
            <Link to={`/datasets/${id}`} className="text-sm underline">
              Xem dữ liệu
            </Link>
          </div>
        </div>
      )}
      {v.status === 'Failed' && v.errorReport && <ErrorReport report={v.errorReport} />}
    </div>
  );
}
```

> Cách invalidate: `datasetKeys.detail(id)` là tiền tố của cả query version (`[..., 'version', vid]`). `predicate` loại query version ra để không tải lại đúng version vừa xong.

`src/app/router.tsx`: thêm

```tsx
      { path: 'datasets/:id/versions/:versionId', element: <RequirePermission permission="dataset.read"><ImportVersionPage /></RequirePermission> },
```

- [ ] **Bước 4: Chạy test, xác nhận pass**

Chạy: `npm run test -- src/features/datasets && npm run typecheck`
Kỳ vọng: PASS.

- [ ] **Bước 5: Checkpoint.**

---

### Task 15: Ghép cột (mapping)

**Files:**
- Create: `src/features/datasets/mapping.ts`, `src/features/datasets/MappingForm.tsx`
- Modify: `src/features/datasets/ImportVersionPage.tsx` (nhánh `AwaitingMapping`)
- Test: `src/features/datasets/mapping.test.ts`, `src/features/datasets/MappingForm.test.tsx`

**Interfaces:**
- Consumes: `DetectedColumns`, `DatasetField`, `DatasetSchema`, `confirmMapping`, `datasetKeys`, `useDatasetFields` (Task 12); `useHasPermission` (Task 7)
- Produces:
  - `interface MappingValues { culture: string; dateFormat: string; columns: Record<string, string>; extraColumns: string[] }`
  - `CULTURES: { value: string; label: string }[]`
  - `initialMappingValues(detected: DetectedColumns, fields: DatasetField[]): MappingValues`
  - `validateMapping(values: MappingValues, fields: DatasetField[]): Record<string, string>` (key: `columns.<field>`, `dateFormat`)
  - `toDatasetSchema(values: MappingValues): DatasetSchema`
  - `unmappedHeaders(headers: string[], values: MappingValues): string[]`
  - `sampleValues(detected: DetectedColumns, header: string, n?: number): string[]`
  - `MappingForm({ datasetId: string; version: DatasetVersion })`

Quy tắc phải khớp `SchemaRules.Validate` ở backend: trường bắt buộc (`txn_date`, `revenue`) phải có cột; không chọn trùng cột (so sánh không phân biệt hoa thường, sau khi trim) kể cả giữa cột chuẩn và cột bổ sung; `dateFormat` nếu có thì ≤ 50 ký tự và chứa `y`, `M`, `d`.

- [ ] **Bước 1: Viết test lỗi cho logic thuần**

`src/features/datasets/mapping.test.ts`:

```ts
import { describe, expect, it } from 'vitest';
import { initialMappingValues, sampleValues, toDatasetSchema, unmappedHeaders, validateMapping, type MappingValues } from './mapping';
import type { DatasetField, DetectedColumns } from './types';

const fields: DatasetField[] = [
  { key: 'txn_date', type: 'Date', required: true, label: 'Ngày giao dịch' },
  { key: 'revenue', type: 'Decimal', required: true, label: 'Doanh thu' },
  { key: 'region', type: 'Text', required: false, label: 'Khu vực' },
];
const detected: DetectedColumns = {
  headers: ['Ngày', 'Doanh thu', 'Vùng', 'Ghi chú'],
  suggestedMapping: { culture: 'vi-VN', dateFormat: null, columns: { txn_date: 'Ngày', revenue: 'Doanh thu', region: 'Cột không có' }, extraColumns: ['Ghi chú'] },
  sampleRows: [
    ['05/03/2026', '1.500.000', 'Bắc', null],
    ['06/03/2026', '2.000.000', 'Nam', 'x'],
  ],
};
const values = (over: Partial<MappingValues> = {}): MappingValues => ({
  culture: 'vi-VN',
  dateFormat: '',
  columns: { txn_date: 'Ngày', revenue: 'Doanh thu', region: '' },
  extraColumns: [],
  ...over,
});

describe('initialMappingValues', () => {
  it('lấy gợi ý của server, bỏ cột không có trong file', () => {
    expect(initialMappingValues(detected, fields)).toEqual({
      culture: 'vi-VN',
      dateFormat: '',
      columns: { txn_date: 'Ngày', revenue: 'Doanh thu', region: '' },
      extraColumns: ['Ghi chú'],
    });
  });
});

describe('validateMapping', () => {
  it('hợp lệ', () => {
    expect(validateMapping(values(), fields)).toEqual({});
  });
  it('thiếu trường bắt buộc', () => {
    expect(validateMapping(values({ columns: { txn_date: 'Ngày', revenue: '', region: '' } }), fields)).toEqual({
      'columns.revenue': "Bắt buộc chọn cột cho 'Doanh thu'",
    });
  });
  it('một cột chọn cho hai trường (không phân biệt hoa thường)', () => {
    expect(validateMapping(values({ columns: { txn_date: 'Ngày', revenue: 'Doanh thu', region: 'doanh thu' } }), fields)).toEqual({
      'columns.revenue': "Cột 'Doanh thu' được chọn nhiều lần",
      'columns.region': "Cột 'doanh thu' được chọn nhiều lần",
    });
  });
  it('dateFormat thiếu y/M/d', () => {
    expect(validateMapping(values({ dateFormat: 'dd/mm' }), fields)).toEqual({
      dateFormat: 'Định dạng ngày phải có năm (y), tháng (M) và ngày (d)',
    });
  });
});

describe('toDatasetSchema', () => {
  it('bỏ trường không chọn, dateFormat rỗng → null, cột bổ sung không trùng cột đã map', () => {
    expect(toDatasetSchema(values({ extraColumns: ['Ghi chú', 'Ngày'], dateFormat: ' ' }))).toEqual({
      culture: 'vi-VN',
      dateFormat: null,
      columns: { txn_date: 'Ngày', revenue: 'Doanh thu' },
      extraColumns: ['Ghi chú'],
    });
  });
});

describe('unmappedHeaders / sampleValues', () => {
  it('cột chưa map là ứng viên cột bổ sung', () => {
    expect(unmappedHeaders(detected.headers, values())).toEqual(['Vùng', 'Ghi chú']);
  });
  it('lấy giá trị mẫu khác rỗng theo tên cột', () => {
    expect(sampleValues(detected, 'Vùng')).toEqual(['Bắc', 'Nam']);
    expect(sampleValues(detected, 'Ghi chú')).toEqual(['x']);
  });
});
```

- [ ] **Bước 2: Chạy test, xác nhận fail**

Chạy: `npm run test -- src/features/datasets/mapping.test.ts`
Kỳ vọng: FAIL.

- [ ] **Bước 3: Cài đặt `mapping.ts`**

```ts
import type { DatasetField, DatasetSchema, DetectedColumns } from './types';

export interface MappingValues {
  culture: string;
  /** Rỗng = để backend tự nhận định dạng. */
  dateFormat: string;
  /** key trường chuẩn → tên cột trong file; '' = không dùng. */
  columns: Record<string, string>;
  extraColumns: string[];
}

export const CULTURES = [
  { value: 'vi-VN', label: 'Việt Nam (1.234.567,5 · ngày/tháng/năm)' },
  { value: 'en-US', label: 'Mỹ (1,234,567.5 · tháng/ngày/năm)' },
];

const norm = (s: string) => s.trim().toLowerCase();

export function initialMappingValues(detected: DetectedColumns, fields: DatasetField[]): MappingValues {
  const headers = new Set(detected.headers);
  const suggested = detected.suggestedMapping;
  const columns = Object.fromEntries(
    fields.map((f) => {
      const column = suggested.columns[f.key];
      return [f.key, column && headers.has(column) ? column : ''];
    }),
  );
  return {
    culture: suggested.culture || 'vi-VN',
    dateFormat: suggested.dateFormat ?? '',
    columns,
    extraColumns: suggested.extraColumns.filter((c) => headers.has(c)),
  };
}

/** Cùng quy tắc với SchemaRules.Validate của backend để báo lỗi ngay, không chờ round-trip. */
export function validateMapping(values: MappingValues, fields: DatasetField[]): Record<string, string> {
  const errors: Record<string, string> = {};
  for (const f of fields) {
    if (f.required && !values.columns[f.key]) errors[`columns.${f.key}`] = `Bắt buộc chọn cột cho '${f.label}'`;
  }
  const counts = new Map<string, number>();
  for (const c of [...Object.values(values.columns).filter(Boolean), ...values.extraColumns]) {
    counts.set(norm(c), (counts.get(norm(c)) ?? 0) + 1);
  }
  for (const [key, column] of Object.entries(values.columns)) {
    if (column && (counts.get(norm(column)) ?? 0) > 1) errors[`columns.${key}`] = `Cột '${column}' được chọn nhiều lần`;
  }
  const df = values.dateFormat.trim();
  if (df && (df.length > 50 || !df.includes('y') || !df.includes('M') || !df.includes('d')))
    errors.dateFormat = 'Định dạng ngày phải có năm (y), tháng (M) và ngày (d)';
  return errors;
}

export function toDatasetSchema(values: MappingValues): DatasetSchema {
  const columns = Object.fromEntries(Object.entries(values.columns).filter(([, c]) => c));
  const mapped = new Set(Object.values(columns).map(norm));
  return {
    culture: values.culture,
    dateFormat: values.dateFormat.trim() || null,
    columns,
    extraColumns: values.extraColumns.filter((c) => !mapped.has(norm(c))),
  };
}

export function unmappedHeaders(headers: string[], values: MappingValues): string[] {
  const mapped = new Set(Object.values(values.columns).filter(Boolean).map(norm));
  return headers.filter((h) => !mapped.has(norm(h)));
}

export function sampleValues(detected: DetectedColumns, header: string, n = 3): string[] {
  const index = detected.headers.indexOf(header);
  if (index < 0) return [];
  return detected.sampleRows
    .map((row) => row[index])
    .filter((v): v is string => !!v && v.trim() !== '')
    .slice(0, n);
}
```

- [ ] **Bước 4: Chạy test, xác nhận pass**

Chạy: `npm run test -- src/features/datasets/mapping.test.ts`
Kỳ vọng: PASS.

- [ ] **Bước 5: Viết test lỗi cho `MappingForm`**

`src/features/datasets/MappingForm.test.tsx`:

```tsx
import { screen, within } from '@testing-library/react';
import userEvent from '@testing-library/user-event';
import { http, HttpResponse } from 'msw';
import { describe, expect, it } from 'vitest';
import { viewerMe } from '@/test/fixtures';
import { API } from '@/test/msw/handlers';
import { server } from '@/test/msw/server';
import { renderApp } from '@/test/render';
import { MappingForm } from './MappingForm';
import type { DatasetVersion } from './types';

const fields = [
  { key: 'txn_date', type: 'Date', required: true, label: 'Ngày giao dịch' },
  { key: 'revenue', type: 'Decimal', required: true, label: 'Doanh thu' },
  { key: 'region', type: 'Text', required: false, label: 'Khu vực' },
];
const version: DatasetVersion = {
  id: 'v1', datasetId: 'd1', status: 'AwaitingMapping', originalFileName: 'a.csv', fileSize: 10, format: 'Csv',
  rowCount: null, isCurrent: false, errorReport: null, mapping: null,
  createdAt: '2026-09-25T02:00:00Z', startedAt: null, completedAt: null,
  detectedColumns: {
    headers: ['Ngày', 'Tiền', 'Vùng'],
    suggestedMapping: { culture: 'vi-VN', dateFormat: null, columns: { txn_date: 'Ngày' }, extraColumns: [] },
    sampleRows: [['05/03/2026', '1.500.000', 'Bắc']],
  },
};

describe('MappingForm', () => {
  it('thiếu Doanh thu thì chặn; chọn đủ thì gửi schema đúng', async () => {
    let body: unknown;
    server.use(
      http.get(`${API}/datasets/fields`, () => HttpResponse.json(fields)),
      http.post(`${API}/datasets/d1/versions/v1/mapping`, async ({ request }) => {
        body = await request.json();
        return new HttpResponse(null, { status: 202 });
      }),
    );
    renderApp(<MappingForm datasetId="d1" version={version} />);
    const submit = await screen.findByRole('button', { name: 'Xác nhận và nhập dữ liệu' });
    expect(screen.getByLabelText('Ngày giao dịch')).toHaveValue('Ngày');
    await userEvent.click(submit);
    expect(await screen.findByText("Bắt buộc chọn cột cho 'Doanh thu'")).toBeInTheDocument();
    expect(body).toBeUndefined();

    await userEvent.selectOptions(screen.getByLabelText('Doanh thu'), 'Tiền');
    // Giá trị mẫu của cột vừa chọn hiện cạnh trường (bảng dữ liệu mẫu bên dưới cũng có giá trị này).
    expect(within(screen.getByTestId('field-revenue')).getByText('1.500.000')).toBeInTheDocument();
    await userEvent.click(screen.getByRole('checkbox', { name: 'Vùng' }));
    await userEvent.click(submit);
    expect(await screen.findByText('Đã xác nhận ghép cột, đang nhập dữ liệu…')).toBeInTheDocument();
    expect(body).toEqual({ culture: 'vi-VN', dateFormat: null, columns: { txn_date: 'Ngày', revenue: 'Tiền' }, extraColumns: ['Vùng'] });
  });

  it('lỗi 400 của server hiện dưới đúng trường', async () => {
    server.use(
      http.get(`${API}/datasets/fields`, () => HttpResponse.json(fields)),
      http.post(`${API}/datasets/d1/versions/v1/mapping`, () =>
        HttpResponse.json({ title: 'Dữ liệu không hợp lệ', errors: { 'columns.revenue': ["File không có cột 'Tiền'"] } }, { status: 400 }),
      ),
    );
    renderApp(<MappingForm datasetId="d1" version={version} />);
    await userEvent.selectOptions(await screen.findByLabelText('Doanh thu'), 'Tiền');
    await userEvent.click(screen.getByRole('button', { name: 'Xác nhận và nhập dữ liệu' }));
    expect(await screen.findByText("File không có cột 'Tiền'")).toBeInTheDocument();
  });

  it('Viewer không có dataset.write → chỉ thấy thông báo chờ', async () => {
    server.use(
      http.get(`${API}/me`, () => HttpResponse.json(viewerMe)),
      http.get(`${API}/datasets/fields`, () => HttpResponse.json(fields)),
    );
    renderApp(<MappingForm datasetId="d1" version={version} />);
    expect(await screen.findByText('File đang chờ người có quyền ghi dữ liệu xác nhận ghép cột.')).toBeInTheDocument();
    expect(screen.queryByRole('button', { name: 'Xác nhận và nhập dữ liệu' })).not.toBeInTheDocument();
  });
});
```

- [ ] **Bước 6: Chạy test, xác nhận fail**

Chạy: `npm run test -- src/features/datasets/MappingForm.test.tsx`
Kỳ vọng: FAIL.

- [ ] **Bước 7: Cài đặt `MappingForm.tsx` và nối vào `ImportVersionPage`**

```tsx
import { useMutation, useQueryClient } from '@tanstack/react-query';
import { useState } from 'react';
import { toast } from 'sonner';
import { ApiError, errorMessage } from '@/api/errors';
import { Button } from '@/components/ui/Button';
import { Checkbox } from '@/components/ui/Checkbox';
import { Field } from '@/components/ui/Field';
import { Input } from '@/components/ui/Input';
import { Select } from '@/components/ui/Select';
import { Spinner } from '@/components/ui/Spinner';
import { Table, TBody, Td, Th, THead, Tr } from '@/components/ui/Table';
import { useHasPermission, useMe } from '@/features/me/api';
import { confirmMapping, datasetKeys, useDatasetFields } from './api';
import {
  CULTURES,
  initialMappingValues,
  sampleValues,
  toDatasetSchema,
  unmappedHeaders,
  validateMapping,
  type MappingValues,
} from './mapping';
import type { DatasetField, DatasetVersion, DetectedColumns } from './types';

export function MappingForm({ datasetId, version }: { datasetId: string; version: DatasetVersion }) {
  const fields = useDatasetFields();
  const me = useMe();
  const canWrite = useHasPermission('dataset.write');

  if (fields.isPending || me.isPending) return <Spinner />;
  if (fields.isError) return <p className="text-sm text-red-600">{errorMessage(fields.error)}</p>;
  if (!canWrite)
    return <p className="rounded-lg bg-amber-50 p-4 text-sm text-amber-800">File đang chờ người có quyền ghi dữ liệu xác nhận ghép cột.</p>;
  if (!version.detectedColumns) return <p className="text-sm text-red-600">Thiếu thông tin cột của file.</p>;
  return <MappingEditor datasetId={datasetId} versionId={version.id} detected={version.detectedColumns} fields={fields.data} />;
}

interface EditorProps {
  datasetId: string;
  versionId: string;
  detected: DetectedColumns;
  fields: DatasetField[];
}

function MappingEditor({ datasetId, versionId, detected, fields }: EditorProps) {
  const queryClient = useQueryClient();
  const [values, setValues] = useState<MappingValues>(() => initialMappingValues(detected, fields));
  const [errors, setErrors] = useState<Record<string, string>>({});
  const [formError, setFormError] = useState<string | null>(null);

  const confirm = useMutation({
    mutationFn: () => confirmMapping(datasetId, versionId, toDatasetSchema(values)),
    onSuccess: async () => {
      toast.success('Đã xác nhận ghép cột, đang nhập dữ liệu…');
      // Version chuyển sang Importing → useDatasetVersion tự poll lại.
      await queryClient.invalidateQueries({ queryKey: datasetKeys.version(datasetId, versionId) });
    },
    onError: async (e) => {
      if (e instanceof ApiError && e.status === 400) {
        const next: Record<string, string> = {};
        const general: string[] = [];
        for (const [key, messages] of Object.entries(e.fieldErrors)) {
          if (key.startsWith('columns.') || key === 'dateFormat') next[key] = messages[0];
          else general.push(...messages);
        }
        setErrors(next);
        setFormError(general.join(' ') || null);
        return;
      }
      toast.error(errorMessage(e));
      // 409: version đã được xác nhận ở tab khác → tải lại trạng thái thật.
      if (e instanceof ApiError && e.status === 409)
        await queryClient.invalidateQueries({ queryKey: datasetKeys.version(datasetId, versionId) });
    },
  });

  const setColumn = (key: string, column: string) =>
    setValues((v) => ({ ...v, columns: { ...v.columns, [key]: column }, extraColumns: v.extraColumns.filter((c) => c !== column) }));
  const toggleExtra = (header: string) =>
    setValues((v) => ({
      ...v,
      extraColumns: v.extraColumns.includes(header) ? v.extraColumns.filter((c) => c !== header) : [...v.extraColumns, header],
    }));

  const submit = () => {
    const found = validateMapping(values, fields);
    setErrors(found);
    setFormError(null);
    if (Object.keys(found).length === 0) confirm.mutate();
  };

  return (
    <form
      onSubmit={(e) => {
        e.preventDefault();
        submit();
      }}
      className="space-y-6"
      noValidate
    >
      <section className="rounded-xl border border-slate-200 bg-white p-6">
        <h2 className="mb-1 font-semibold">Ghép cột trong file với trường chuẩn</h2>
        <p className="mb-4 text-sm text-slate-500">Mapping được lưu lại; lần sau tải file cùng tiêu đề sẽ nhập tự động.</p>
        <div className="space-y-4">
          {fields.map((f) => {
            const column = values.columns[f.key] ?? '';
            const samples = column ? sampleValues(detected, column) : [];
            return (
              <div key={f.key} data-testid={`field-${f.key}`} className="grid gap-2 sm:grid-cols-[1fr_1fr] sm:items-start">
                <Field label={f.label} htmlFor={`map-${f.key}`} required={f.required} error={errors[`columns.${f.key}`]}>
                  <Select id={`map-${f.key}`} value={column} onChange={(e) => setColumn(f.key, e.target.value)} aria-invalid={!!errors[`columns.${f.key}`]}>
                    <option value="">— Không dùng —</option>
                    {detected.headers.map((h) => (
                      <option key={h} value={h}>
                        {h}
                      </option>
                    ))}
                  </Select>
                </Field>
                <div className="text-xs text-slate-500 sm:pt-8">
                  {samples.length > 0 && (
                    <>
                      Ví dụ:{' '}
                      {samples.map((s, i) => (
                        <span key={i} className="mr-1 rounded bg-slate-100 px-1.5 py-0.5 font-mono text-slate-700">
                          {s}
                        </span>
                      ))}
                    </>
                  )}
                </div>
              </div>
            );
          })}
        </div>
      </section>

      <section className="rounded-xl border border-slate-200 bg-white p-6">
        <h2 className="mb-4 font-semibold">Định dạng</h2>
        <div className="grid gap-4 sm:grid-cols-2">
          <Field label="Kiểu số và ngày" htmlFor="map-culture">
            <Select id="map-culture" value={values.culture} onChange={(e) => setValues((v) => ({ ...v, culture: e.target.value }))}>
              {[...CULTURES, ...(CULTURES.some((c) => c.value === values.culture) ? [] : [{ value: values.culture, label: values.culture }])].map((c) => (
                <option key={c.value} value={c.value}>
                  {c.label}
                </option>
              ))}
            </Select>
          </Field>
          <Field label="Định dạng ngày" htmlFor="map-date-format" error={errors.dateFormat} hint="Để trống để tự nhận. Ví dụ: dd/MM/yyyy">
            <Input id="map-date-format" value={values.dateFormat} placeholder="Tự nhận" maxLength={50} onChange={(e) => setValues((v) => ({ ...v, dateFormat: e.target.value }))} />
          </Field>
        </div>
      </section>

      {unmappedHeaders(detected.headers, values).length > 0 && (
        <section className="rounded-xl border border-slate-200 bg-white p-6">
          <h2 className="mb-1 font-semibold">Cột bổ sung</h2>
          <p className="mb-3 text-sm text-slate-500">Cột được chọn sẽ lưu nguyên văn để AI và báo cáo dùng thêm.</p>
          <div className="grid gap-2 sm:grid-cols-3">
            {unmappedHeaders(detected.headers, values).map((h) => (
              <Checkbox key={h} label={h} checked={values.extraColumns.includes(h)} onChange={() => toggleExtra(h)} />
            ))}
          </div>
        </section>
      )}

      <section>
        <h2 className="mb-2 font-semibold">Dữ liệu mẫu trong file</h2>
        <Table>
          <THead>
            <Tr>
              {detected.headers.map((h) => (
                <Th key={h}>{h}</Th>
              ))}
            </Tr>
          </THead>
          <TBody>
            {detected.sampleRows.slice(0, 5).map((row, i) => (
              <Tr key={i}>
                {detected.headers.map((h, j) => (
                  <Td key={h} className="font-mono text-xs whitespace-nowrap">
                    {row[j] ?? ''}
                  </Td>
                ))}
              </Tr>
            ))}
          </TBody>
        </Table>
      </section>

      {formError && (
        <p role="alert" className="text-sm text-red-600">
          {formError}
        </p>
      )}
      <Button type="submit" loading={confirm.isPending}>
        Xác nhận và nhập dữ liệu
      </Button>
    </form>
  );
}
```

`src/features/datasets/ImportVersionPage.tsx`: thay nhánh `AwaitingMapping` bằng

```tsx
      {v.status === 'AwaitingMapping' && <MappingForm datasetId={id} version={v} />}
```

(và thêm `import { MappingForm } from './MappingForm';`). Thêm test vào `ImportVersionPage.test.tsx`:

```tsx
  it('AwaitingMapping → hiện form ghép cột', async () => {
    server.use(http.get(`${API}/datasets/fields`, () => HttpResponse.json([{ key: 'txn_date', type: 'Date', required: true, label: 'Ngày giao dịch' }])));
    serveSequence({
      status: 'AwaitingMapping',
      detectedColumns: { headers: ['Ngày'], suggestedMapping: { culture: 'vi-VN', dateFormat: null, columns: {}, extraColumns: [] }, sampleRows: [] },
    });
    renderApp(<ImportVersionPage />, route);
    expect(await screen.findByRole('button', { name: 'Xác nhận và nhập dữ liệu' })).toBeInTheDocument();
  });
```

- [ ] **Bước 8: Chạy test, xác nhận pass**

Chạy: `npm run test -- src/features/datasets && npm run typecheck && npm run lint`
Kỳ vọng: PASS.

- [ ] **Bước 9: Checkpoint.**

---

### Task 16: Trang chi tiết dataset (upload, lịch sử version, xem trước, xóa)

**Files:**
- Create: `src/features/datasets/PreviewTable.tsx`, `src/features/datasets/VersionHistory.tsx`, `src/features/datasets/DatasetDetailPage.tsx`
- Modify: `src/app/router.tsx` (route `datasets/:id`)
- Test: `src/features/datasets/PreviewTable.test.tsx`, `src/features/datasets/DatasetDetailPage.test.tsx`

**Interfaces:**
- Consumes: `getDataset`, `listVersions`, `getPreview`, `deleteDataset`, `datasetKeys`, `VERSIONS_PAGE_SIZE` (Task 12); `UploadDropzone` (Task 13); `VersionStatusBadge`, `isBusy` (Task 14); `Can`; UI kit
- Produces: `PreviewTable({ rows: FactRow[] })`, `VersionHistory({ datasetId: string })`, `DatasetDetailPage()`

- [ ] **Bước 1: Viết test lỗi**

`src/features/datasets/PreviewTable.test.tsx`:

```tsx
import { render, screen } from '@testing-library/react';
import { describe, expect, it } from 'vitest';
import { PreviewTable } from './PreviewTable';

describe('PreviewTable', () => {
  it('định dạng ngày, số vi-VN và thêm cột của extra', () => {
    render(
      <PreviewTable
        rows={[
          { txnDate: '2026-03-05', revenue: 1500000, productCode: 'SP01', productName: 'Áo', category: null, region: 'Bắc', channel: null, customerSegment: null, quantity: 2.5, cost: null, discount: null, extra: { 'Ghi chú': 'VIP' } },
        ]}
      />,
    );
    expect(screen.getByText('05/03/2026')).toBeInTheDocument();
    expect(screen.getByText('1.500.000')).toBeInTheDocument();
    expect(screen.getByText('2,5')).toBeInTheDocument();
    expect(screen.getByRole('columnheader', { name: 'Ghi chú' })).toBeInTheDocument();
    expect(screen.getByText('VIP')).toBeInTheDocument();
  });
});
```

`src/features/datasets/DatasetDetailPage.test.tsx`:

```tsx
import { screen, within } from '@testing-library/react';
import userEvent from '@testing-library/user-event';
import { http, HttpResponse } from 'msw';
import { describe, expect, it } from 'vitest';
import { viewerMe } from '@/test/fixtures';
import { API } from '@/test/msw/handlers';
import { server } from '@/test/msw/server';
import { renderApp } from '@/test/render';
import { DatasetDetailPage } from './DatasetDetailPage';

const dataset = { id: 'd1', name: 'Doanh thu 2026', description: null, sourceType: 'Upload', schema: null, currentVersionId: 'v1', createdAt: '2026-09-24T00:00:00Z', updatedAt: '2026-09-25T00:00:00Z' };
const versions = {
  items: [
    { id: 'v2', status: 'AwaitingMapping', originalFileName: 'moi.csv', fileSize: 1024, format: 'Csv', rowCount: null, isCurrent: false, createdAt: '2026-09-25T03:00:00Z', completedAt: null },
    { id: 'v1', status: 'Ready', originalFileName: 'cu.csv', fileSize: 2048, format: 'Csv', rowCount: 2, isCurrent: true, createdAt: '2026-09-24T03:00:00Z', completedAt: '2026-09-24T03:01:00Z' },
  ],
  page: 1, pageSize: 10, totalCount: 2,
};
const preview = { versionId: 'v1', rows: [{ txnDate: '2026-03-05', revenue: 1500000, productCode: null, productName: null, category: null, region: null, channel: null, customerSegment: null, quantity: null, cost: null, discount: null, extra: null }] };
const route = { route: '/datasets/d1', path: '/datasets/:id' };

function serveAll() {
  server.use(
    http.get(`${API}/datasets/d1`, () => HttpResponse.json(dataset)),
    http.get(`${API}/datasets/d1/versions`, () => HttpResponse.json(versions)),
    http.get(`${API}/datasets/d1/preview`, () => HttpResponse.json(preview)),
  );
}

describe('DatasetDetailPage', () => {
  it('hiện tên, nhắc version đang chờ ghép cột, lịch sử và xem trước', async () => {
    serveAll();
    renderApp(<DatasetDetailPage />, route);
    expect(await screen.findByRole('heading', { name: 'Doanh thu 2026' })).toBeInTheDocument();
    expect(await screen.findByRole('link', { name: 'Tiếp tục ghép cột cho moi.csv' })).toHaveAttribute('href', '/datasets/d1/versions/v2');
    expect(screen.getByText('Đang dùng')).toBeInTheDocument();
    expect(await screen.findByText('1.500.000')).toBeInTheDocument();
  });

  it('xóa sau khi xác nhận → về danh sách', async () => {
    serveAll();
    server.use(http.delete(`${API}/datasets/d1`, () => new HttpResponse(null, { status: 204 })));
    renderApp(<DatasetDetailPage />, route);
    await userEvent.click(await screen.findByRole('button', { name: 'Xóa dataset' }));
    await userEvent.click(within(screen.getByRole('dialog')).getByRole('button', { name: 'Xóa' }));
    expect(await screen.findByText('Đang ở: /datasets')).toBeInTheDocument();
  });

  it('Viewer không thấy upload và nút xóa', async () => {
    serveAll();
    server.use(http.get(`${API}/me`, () => HttpResponse.json(viewerMe)));
    renderApp(<DatasetDetailPage />, route);
    await screen.findByRole('heading', { name: 'Doanh thu 2026' });
    await screen.findByText('1.500.000');
    expect(screen.queryByLabelText('Chọn file')).not.toBeInTheDocument();
    expect(screen.queryByRole('button', { name: 'Xóa dataset' })).not.toBeInTheDocument();
  });

  it('dataset không tồn tại (404)', async () => {
    server.use(
      http.get(`${API}/datasets/d1`, () => HttpResponse.json({ title: "Không tìm thấy dataset 'd1'." }, { status: 404 })),
      http.get(`${API}/datasets/d1/versions`, () => HttpResponse.json({ title: 'x' }, { status: 404 })),
      http.get(`${API}/datasets/d1/preview`, () => HttpResponse.json({ title: 'x' }, { status: 404 })),
    );
    renderApp(<DatasetDetailPage />, route);
    expect(await screen.findByText("Không tìm thấy dataset 'd1'.")).toBeInTheDocument();
  });
});
```

- [ ] **Bước 2: Chạy test, xác nhận fail**

Chạy: `npm run test -- src/features/datasets/PreviewTable.test.tsx src/features/datasets/DatasetDetailPage.test.tsx`
Kỳ vọng: FAIL.

- [ ] **Bước 3: Cài đặt**

`src/features/datasets/PreviewTable.tsx`:

```tsx
import { Table, TBody, Td, Th, THead, Tr } from '@/components/ui/Table';
import { formatDateOnly, formatNumber } from '@/lib/format';
import type { FactRow } from './types';

const COLUMNS: { key: keyof FactRow; label: string; numeric?: boolean }[] = [
  { key: 'txnDate', label: 'Ngày' },
  { key: 'revenue', label: 'Doanh thu', numeric: true },
  { key: 'productCode', label: 'Mã SP' },
  { key: 'productName', label: 'Tên SP' },
  { key: 'category', label: 'Danh mục' },
  { key: 'region', label: 'Khu vực' },
  { key: 'channel', label: 'Kênh' },
  { key: 'customerSegment', label: 'Phân khúc' },
  { key: 'quantity', label: 'Số lượng', numeric: true },
  { key: 'cost', label: 'Giá vốn', numeric: true },
  { key: 'discount', label: 'Chiết khấu', numeric: true },
];

export function PreviewTable({ rows }: { rows: FactRow[] }) {
  // Ẩn cột chuẩn không có giá trị nào để bảng gọn; thêm cột của extra.
  const columns = COLUMNS.filter((c) => c.key === 'txnDate' || c.key === 'revenue' || rows.some((r) => r[c.key] != null));
  const extraKeys = [...new Set(rows.flatMap((r) => Object.keys(r.extra ?? {})))];

  return (
    <Table>
      <THead>
        <Tr>
          {columns.map((c) => (
            <Th key={c.key} className={c.numeric ? 'text-right' : undefined}>
              {c.label}
            </Th>
          ))}
          {extraKeys.map((k) => (
            <Th key={`extra-${k}`}>{k}</Th>
          ))}
        </Tr>
      </THead>
      <TBody>
        {rows.map((r, i) => (
          <Tr key={i}>
            {columns.map((c) => (
              <Td key={c.key} className={c.numeric ? 'text-right tabular-nums' : 'whitespace-nowrap'}>
                {c.key === 'txnDate' ? formatDateOnly(r.txnDate) : c.numeric ? formatNumber(r[c.key] as number | null) : ((r[c.key] as string | null) ?? '—')}
              </Td>
            ))}
            {extraKeys.map((k) => (
              <Td key={`extra-${k}`}>{r.extra?.[k] ?? '—'}</Td>
            ))}
          </Tr>
        ))}
      </TBody>
    </Table>
  );
}
```

`src/features/datasets/VersionHistory.tsx`:

```tsx
import { keepPreviousData, useQuery } from '@tanstack/react-query';
import { useState } from 'react';
import { Link } from 'react-router';
import { errorMessage } from '@/api/errors';
import { Badge } from '@/components/ui/Badge';
import { Pagination } from '@/components/ui/Pagination';
import { Spinner } from '@/components/ui/Spinner';
import { Table, TBody, Td, Th, THead, Tr } from '@/components/ui/Table';
import { formatBytes, formatDateTime, formatNumber } from '@/lib/format';
import { datasetKeys, listVersions, VERSIONS_PAGE_SIZE } from './api';
import { VersionStatusBadge } from './VersionStatusBadge';

export function VersionHistory({ datasetId }: { datasetId: string }) {
  const [page, setPage] = useState(1);
  const versions = useQuery({
    queryKey: datasetKeys.versions(datasetId, page),
    queryFn: ({ signal }) => listVersions(datasetId, page, signal),
    placeholderData: keepPreviousData,
  });
  if (versions.isPending) return <Spinner />;
  if (versions.isError) return <p className="text-sm text-red-600">{errorMessage(versions.error)}</p>;
  if (versions.data.items.length === 0) return <p className="text-sm text-slate-500">Chưa có lần tải lên nào.</p>;
  return (
    <div className="space-y-3">
      <Table>
        <THead>
          <Tr>
            <Th>File</Th>
            <Th>Trạng thái</Th>
            <Th className="text-right">Số dòng</Th>
            <Th>Tải lên</Th>
          </Tr>
        </THead>
        <TBody>
          {versions.data.items.map((v) => (
            <Tr key={v.id}>
              <Td>
                <Link to={`/datasets/${datasetId}/versions/${v.id}`} className="font-medium text-brand-700 hover:underline">
                  {v.originalFileName}
                </Link>
                <div className="text-xs text-slate-500">
                  {v.format.toUpperCase()} · {formatBytes(v.fileSize)}
                </div>
              </Td>
              <Td>
                <span className="flex flex-wrap gap-1">
                  <VersionStatusBadge status={v.status} />
                  {v.isCurrent && <Badge tone="success">Đang dùng</Badge>}
                </span>
              </Td>
              <Td className="text-right tabular-nums">{formatNumber(v.rowCount)}</Td>
              <Td>{formatDateTime(v.createdAt)}</Td>
            </Tr>
          ))}
        </TBody>
      </Table>
      <Pagination page={page} pageSize={VERSIONS_PAGE_SIZE} totalCount={versions.data.totalCount} onPageChange={setPage} />
    </div>
  );
}
```

`src/features/datasets/DatasetDetailPage.tsx`:

```tsx
import { useMutation, useQuery, useQueryClient } from '@tanstack/react-query';
import { useState } from 'react';
import { Link, useNavigate, useParams } from 'react-router';
import { toast } from 'sonner';
import { errorMessage } from '@/api/errors';
import { Button } from '@/components/ui/Button';
import { ConfirmDialog } from '@/components/ui/ConfirmDialog';
import { EmptyState } from '@/components/ui/EmptyState';
import { PageHeader } from '@/components/ui/PageHeader';
import { Spinner } from '@/components/ui/Spinner';
import { Can } from '@/features/me/Can';
import { datasetKeys, deleteDataset, getDataset, getPreview, listVersions } from './api';
import { PreviewTable } from './PreviewTable';
import { isBusy } from './types';
import { UploadDropzone } from './UploadDropzone';
import { VersionHistory } from './VersionHistory';

export function DatasetDetailPage() {
  const { id = '' } = useParams();
  const navigate = useNavigate();
  const queryClient = useQueryClient();
  const [confirmDelete, setConfirmDelete] = useState(false);

  const dataset = useQuery({ queryKey: datasetKeys.detail(id), queryFn: ({ signal }) => getDataset(id, signal) });
  // Trang 1 của lịch sử cũng cho biết có version nào đang dở (chờ ghép cột / đang xử lý) để nhắc người dùng.
  const latest = useQuery({ queryKey: datasetKeys.versions(id, 1), queryFn: ({ signal }) => listVersions(id, 1, signal) });
  const preview = useQuery({ queryKey: datasetKeys.preview(id), queryFn: ({ signal }) => getPreview(id, signal) });

  const remove = useMutation({
    mutationFn: () => deleteDataset(id),
    onSuccess: async () => {
      toast.success('Đã xóa dataset. Dữ liệu được dọn trong nền.');
      await queryClient.invalidateQueries({ queryKey: datasetKeys.all });
      navigate('/datasets', { replace: true });
    },
    onError: (e) => {
      setConfirmDelete(false);
      toast.error(errorMessage(e));
    },
  });

  if (dataset.isPending) return <Spinner />;
  if (dataset.isError)
    return (
      <EmptyState
        title={errorMessage(dataset.error)}
        action={
          <Link to="/datasets" className="text-sm font-medium text-brand-700 hover:underline">
            Về danh sách dataset
          </Link>
        }
      />
    );

  const pending = latest.data?.items.find((v) => v.status === 'AwaitingMapping' || isBusy(v.status));

  return (
    <div className="space-y-8">
      <PageHeader
        title={dataset.data.name}
        description={dataset.data.description}
        actions={
          <>
            <Link to="/datasets" className="self-center text-sm text-slate-600 hover:underline">
              ← Danh sách
            </Link>
            <Can permission="dataset.write">
              <Button variant="secondary" onClick={() => setConfirmDelete(true)}>
                Xóa dataset
              </Button>
            </Can>
          </>
        }
      />

      {pending && (
        <div className="rounded-xl border border-amber-200 bg-amber-50 p-4 text-sm text-amber-800">
          {pending.status === 'AwaitingMapping' ? (
            <Link to={`/datasets/${id}/versions/${pending.id}`} className="font-medium underline">
              Tiếp tục ghép cột cho {pending.originalFileName}
            </Link>
          ) : (
            <Link to={`/datasets/${id}/versions/${pending.id}`} className="font-medium underline">
              Đang xử lý {pending.originalFileName}, xem tiến độ
            </Link>
          )}
        </div>
      )}

      <Can permission="dataset.write">
        <section>
          <h2 className="mb-3 text-lg font-semibold">Tải dữ liệu lên</h2>
          <UploadDropzone datasetId={id} onUploaded={(versionId) => navigate(`/datasets/${id}/versions/${versionId}`)} />
        </section>
      </Can>

      <section>
        <h2 className="mb-3 text-lg font-semibold">Xem trước (100 dòng đầu)</h2>
        {preview.isPending ? (
          <Spinner />
        ) : preview.isError ? (
          <p className="text-sm text-red-600">{errorMessage(preview.error)}</p>
        ) : preview.data.rows.length === 0 ? (
          <EmptyState title="Chưa có dữ liệu" description="Tải file lên để bắt đầu." />
        ) : (
          <PreviewTable rows={preview.data.rows} />
        )}
      </section>

      <section>
        <h2 className="mb-3 text-lg font-semibold">Lịch sử tải lên</h2>
        <VersionHistory datasetId={id} />
      </section>

      <ConfirmDialog
        open={confirmDelete}
        onOpenChange={setConfirmDelete}
        title={`Xóa dataset ${dataset.data.name}?`}
        description="Toàn bộ dữ liệu và file đã tải lên sẽ bị xóa. Không hoàn tác được."
        confirmLabel="Xóa"
        tone="danger"
        loading={remove.isPending}
        onConfirm={() => remove.mutate()}
      />
    </div>
  );
}
```

`src/app/router.tsx`: thêm (đặt **trước** route `datasets/:id/versions/:versionId` cho dễ đọc; React Router xếp hạng route theo độ cụ thể nên thứ tự không ảnh hưởng)

```tsx
      { path: 'datasets/:id', element: <RequirePermission permission="dataset.read"><DatasetDetailPage /></RequirePermission> },
```

- [ ] **Bước 4: Chạy toàn bộ kiểm tra**

Chạy: `npm run test && npm run typecheck && npm run lint && npm run build`
Kỳ vọng: tất cả xanh.

- [ ] **Bước 5: Checkpoint.**

---

### Checkpoint FE-3: kiểm chứng và dừng để review

- [ ] `npm run test && npm run typecheck && npm run lint && npm run build`: xanh.
- [ ] Chạy thật (Identity + Api + **Worker** + docker-compose), dùng lại bộ file đã kiểm chứng ở Sprint 2 backend:
  1. Tạo dataset "Bán lẻ 2026" → trang chi tiết trống, có ô upload.
  2. Upload CSV dấu `;`, có BOM, số `1.500.000 đ` → thanh tiến độ → trang version: "Đang phân tích…" → form ghép cột có gợi ý đúng → xác nhận → "Đang nhập…" → "Đã nhập N dòng".
  3. Về trang chi tiết: xem trước hiện ngày `dd/MM/yyyy`, số `1.500.000`; lịch sử có badge "Đang dùng".
  4. Upload lại file cùng tiêu đề → tự import, không hỏi ghép cột.
  5. File có dòng lỗi → trạng thái Lỗi, bảng lỗi đúng dòng/cột; dữ liệu cũ vẫn là "Đang dùng".
  6. Chọn file `.xls` → bị chặn ngay. File 51 MB (`fsutil file createnew big.csv 53477376` trên Windows) → bị chặn ở client, không gửi request.
  7. Đang upload bấm "Hủy upload" → request bị hủy, trở về ô chọn file.
  8. Mở trang version ở tab A, xóa dataset ở tab B → tab A hiện "Không tìm thấy…" và ngừng poll (xem tab Network).
  9. Đăng nhập Viewer → xem được danh sách, chi tiết, xem trước; không có upload/xóa/ghép cột.
- [ ] Cập nhật `frontend/PROGRESS.md` (kết quả kiểm chứng, vấn đề đã biết). Dừng lại để review. Commit message gợi ý:

```
feat(frontend): datasets — upload with progress, column mapping, import tracking, preview

- Client-side file checks (.csv/.xlsx, ≤ 50 MB) before upload; XHR progress and cancel
- Version page polls while the worker is busy and stops on mapping/ready/failed/404
- Mapping form mirrors backend SchemaRules; server field errors mapped back
- Dataset detail with pending-version reminder, history, preview, soft delete
```

---

## Phần C. Lộ trình các sprint sau (viết plan chi tiết khi backend sprint tương ứng xong)

> Mỗi sprint dưới đây sẽ có spec và plan riêng theo đúng khuôn của Phần B, viết khi đã có DTO thật từ backend. Dưới đây là phạm vi, màn hình, hợp đồng API (theo `backend-web-design.md` mục 7) và những điểm dễ sai cần lưu ý.

### C.1 FE-4: KPI, metrics, dashboard (sau backend Sprint 3)

- **Thư viện thêm:** `recharts` (biểu đồ), `react-grid-layout` (kéo thả widget dashboard). Trước khi code biểu đồ phải nạp skill `dataviz`.
- **Màn hình:**
  - `/dashboard` (`kpi.read`): hàng thẻ KPI (giá trị, so với kỳ trước ▲▼ %, tô màu theo ngưỡng warning/critical), bộ lọc kỳ (`period=month|quarter`, `from`, `to`) lưu trên URL, chọn dataset.
  - Biểu đồ: chuỗi thời gian (`/metrics/timeseries?metric=&groupBy=`), phân rã theo chiều (`/metrics/breakdown?dimension=region|channel|category`), top N (`/metrics/top`).
  - `/kpis` (`kpi.manage` để sửa): danh sách/tạo KPI (`GET/POST /kpis`), công thức, đơn vị, mục tiêu, ngưỡng.
  - Dashboard tùy chỉnh (`dashboard.manage`): `GET/POST/PUT/DELETE /dashboards`, lưu `layout` jsonb và `config` của từng widget.
- **Điểm dễ sai:** số tiền rất lớn (backend `numeric(18,2)` vượt `Number.MAX_SAFE_INTEGER` khi ≥ 9e15, cần thống nhất API trả chuỗi nếu có thể gặp); dữ liệu rỗng hoặc chỉ một kỳ; so sánh kỳ trước khi kỳ trước = 0 (không chia cho 0); cache 10 phút ở backend nên cần nút "Làm mới" và hiện thời điểm tính.

### C.2 FE-5: Phân tích AI (sau backend Sprint 4)

- **Thư viện thêm:** `@microsoft/signalr`, `react-markdown` + `remark-gfm` (render câu trả lời), `rehype-sanitize`.
- **Màn hình:** `/analysis` (`analysis.use`): danh sách phiên (`GET /analysis/sessions`) và tạo phiên (chọn dataset và kỳ phân tích, `POST /analysis/sessions`); `/analysis/:sessionId`: khung chat.
  - Gửi câu hỏi `POST /analysis/sessions/{id}/messages` → `messageId`; nghe hub `/hubs/analysis`: `AnalysisStarted`, `AnalysisStep` (hiện "Đang truy vấn doanh thu theo vùng…"), `AnalysisToken` (nối delta), `AnalysisArtifact` (bảng/biểu đồ), `AnalysisCompleted` (usage), `AnalysisFailed`.
  - Hủy lượt chạy `POST /analysis/messages/{id}/cancel`; đánh giá 👍/👎 `POST /analysis/messages/{id}/feedback`; insight đã ghim `GET /insights`.
- **Kết nối SignalR:** `accessTokenFactory: session.getAccessToken` (dùng chung single-flight của Task 6); `withAutomaticReconnect`; khi reconnect phải join lại group `session:{id}` và tải lại `GET /messages` để bù token bị lỡ; SSE (`/stream?messageId=`) là phương án dự phòng.
- **Điểm dễ sai:** câu trả lời markdown từ AI phải sanitize (prompt injection → XSS); token về không theo thứ tự hoặc trùng sau khi reconnect (khử trùng theo `messageId`); vượt quota → `429` (hiện "Đã dùng hết lượt phân tích của gói"); người dùng rời trang lúc đang stream (hủy hay chạy tiếp, phải chốt); cuộn tự động chỉ khi người dùng đang ở cuối khung chat.

### C.3 FE-6: Báo cáo, cảnh báo, thông báo (sau backend Sprint 5)

- **Màn hình:**
  - `/reports` (`report.read`, xuất cần `report.export`): tạo báo cáo PDF/Excel `POST /reports` (gửi header `Idempotency-Key` sinh bằng `crypto.randomUUID()` để double-click không tạo 2 job) → `202`; trạng thái `GET /reports/{id}`; tải qua URL có thời hạn `GET /reports/{id}/download`.
  - `/alerts` (`kpi.manage`): quy tắc cảnh báo KPI `GET/POST /alerts`.
  - Chuông thông báo trên topbar: `GET /notifications`, `PUT /notifications/{id}/read`; realtime qua `/hubs/notifications` (`JobCompleted`, `KpiAlert`, `ReportReady`).
- **Thay poll bằng realtime:** trang version dataset (Task 14) nghe `JobCompleted` để invalidate query thay vì poll 2 giây; vẫn giữ poll làm dự phòng khi hub mất kết nối.
- **Điểm dễ sai:** URL tải đã hết hạn khi người dùng bấm muộn (xin URL mới ngay lúc bấm); thông báo trùng khi vừa nhận realtime vừa refetch.

### C.4 FE-7: Hardening (song song backend Sprint 6)

- **E2E Playwright** chạy với backend thật trong docker-compose: login PKCE → tạo dataset → upload → mapping → ready → dashboard; kiểm tra token không nằm trong storage.
- **A11y:** `@axe-core/playwright` cho các trang chính; kiểm tra điều hướng bằng bàn phím và focus sau khi đóng dialog.
- **Hiệu năng:** lazy-load route (`React.lazy`) cho `analysis`, `reports`, `dashboard`; theo dõi kích thước bundle (`vite build --report` / `rollup-plugin-visualizer`), mục tiêu JS ban đầu < 250 KB gzip.
- **Bảo mật:** CSP ở reverse proxy (`script-src 'self'`, `connect-src` chỉ Identity/API/hub, `frame-ancestors 'none'`); SRI cho font hoặc tự host font Inter.
- **MFA, đăng nhập Google/Microsoft, quên mật khẩu** nằm ở Identity (Razor). SPA chỉ cần nút "Đăng nhập bằng Google" nếu muốn bỏ qua trang chọn phương thức (`signinRedirect({ extraQueryParams: { provider: 'Google' } })`, chốt khi backend làm).
- **Chuyển sang BFF** (nếu backend làm): bỏ `oidc-client-ts`, gọi API qua cookie `HttpOnly` cùng origin; `api/client.ts` chỉ cần bỏ phần token, các feature không đổi. Đây là lý do mọi request đều đi qua `apiFetch`/`apiUpload`.
- **Quan sát:** gắn header `X-Correlation-ID` (backend đã expose) vào thông báo lỗi 5xx cạnh `traceId`; có thể thêm OpenTelemetry web cho trace FE → API.

---

## Tự rà soát (đã chạy)

- **Độ phủ spec:** mọi endpoint Sprint 1–2 có trong `backend/PROGRESS.md` đều có task: `/me` (T7), `/me/profile` và `/me/sessions` (T8), `/users` và `/users/invitations`, `/users/{id}/roles`, `/users/{id}/status` (T9–T10), `/roles` và `/permissions` (T11), `/datasets` với fields, versions, mapping, preview, uploads, delete (T12–T16). `PUT /datasets/{id}/schema` (sửa mapping khi chưa có file) **chưa có UI** là có chủ đích: luồng upload đã lưu mapping ở bước xác nhận, còn sửa mapping không có tiêu đề file thì dễ sai. Sẽ bổ sung nếu người dùng cần.
- **Placeholder:** không có TBD/TODO. Hai chỗ `{/* Task 10 … */}` và `{/* Task 15 … */}` là điểm nối có chủ đích, được thay ở đúng task sau với code đầy đủ.
- **Nhất quán kiểu:** `AuthContextValue.completeSignin` (T6) được dùng ở `CallbackPage` và `fakeAuth`; `datasetKeys.*` (T12) dùng giống nhau ở T14–T16; `MappingValues`/`toDatasetSchema` (T15) khớp `DatasetSchema` (T12); `VERSION_POLL_MS` (T14) được mock đúng đường dẫn `./polling`.
- **Review Focus:** 5 mục đều có test ở task sở hữu: (1) T4 `client.test.ts` + T6 `tokenSession.test.ts`; (2) T6 `returnTo.test.ts`, `RequireAuth.test.tsx`, `CallbackPage.test.tsx`; (3) T4 `apiUpload` 413 + lỗi mạng, T13 `upload.test.ts`, `UploadDropzone.test.tsx`; (4) T14 `ImportVersionPage.test.tsx`; (5) T3 `format.test.ts`.
