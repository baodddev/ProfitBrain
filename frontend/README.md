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

Biến môi trường nằm trong `.env.development` (chỉ là URL, không có secret).
