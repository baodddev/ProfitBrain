# ProfitBrain Frontend

SPA React + Tailwind cho ProfitBrain. Kế hoạch và quyết định: [`frontend-plan.md`](frontend-plan.md); tiến độ: [`PROGRESS.md`](PROGRESS.md).

## Chạy trên máy dev

1. Chạy backend theo `backend/README.md`: `docker compose up -d`, Identity (https://localhost:5001), Api (https://localhost:5002), Worker nếu cần import.
2. Tin cậy chứng chỉ dev: `dotnet dev-certs https --trust` (trình duyệt phải tin https://localhost:5001 và :5002).
3. `npm install` rồi `npm run dev` → http://localhost:5173 (cổng cố định vì redirect URI phải khớp).
4. Đăng nhập: `admin@profitbrain.local`, mật khẩu = `Seed__AdminPassword` trong `backend/.env`.

## Lệnh

| Lệnh                                                   | Việc                                  |
| ------------------------------------------------------ | ------------------------------------- |
| `npm run dev`                                          | Dev server                            |
| `npm run test` / `npm run test:watch`                  | Vitest (MSW giả lập API)              |
| `npm run typecheck` · `npm run lint` · `npm run build` | Kiểm tra kiểu, lint, build production |
| `npm run e2e`                                          | Playwright + axe với backend thật     |

Biến môi trường nằm trong `.env.development` (chỉ là URL, không có secret).

## E2E (Playwright)

`npm run e2e` chạy `e2e/` trên bản build + `vite preview` (cổng 5173, có CSP như nginx) với backend thật:

1. Backend đang chạy: `docker compose up -d`, Identity, Api, **Worker** (import cần Worker).
2. Cổng 5173 phải trống (tắt `npm run dev`): Identity chỉ chấp nhận redirect về `http://localhost:5173/callback`.
3. Mật khẩu admin lấy từ `Seed__AdminPassword` trong `backend/.env` (hoặc `ADMIN_PASSWORD`). Dùng Chrome đã cài; đặt
   `PW_CHANNEL=chromium` sau khi `npx playwright install chromium` nếu máy không có Chrome.

Mỗi lần chạy tạo một dataset `E2E <thời gian>` trong tổ chức demo.

## Triển khai (image nginx)

```bash
docker build -t profitbrain-frontend \
  --build-arg VITE_OIDC_AUTHORITY=https://auth.example.com/ \
  --build-arg VITE_API_BASE_URL=https://api.example.com/api/v1 \
  --build-arg VITE_APP_URL=https://app.example.com .
docker run -p 8080:80 -e API_ORIGIN=https://api.example.com -e IDENTITY_ORIGIN=https://auth.example.com profitbrain-frontend
```

- `VITE_*` được nhúng vào bundle lúc build; `API_ORIGIN`, `IDENTITY_ORIGIN` đi vào `connect-src` của CSP lúc chạy.
- CSP (`script-src 'self'`, `connect-src` chỉ API/Identity, `frame-ancestors 'none'`) nằm ở `nginx/default.conf.template`
  và `csp.ts` (dùng cho `vite preview`); sửa thì sửa cả hai. Font tự host qua `@fontsource`, không gọi Google Fonts.
- `index.html` không cache, `/assets/*` (tên có hash) cache lâu; route lạ trả `index.html`.
