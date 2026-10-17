# Load test: 20 phiên chat song song

Theo spec agent-integration, Sprint 6 mục 4: 20 phiên chat song song với agent ở chế độ LLM giả, đo p95 và kiểm tra
pool kết nối Postgres của agent.

## Chuẩn bị

1. Hạ tầng và agent dùng LLM giả. Đổi `AGENT_PORT` nếu cổng 8000 đã bận:

   ```bash
   cd backend && AGENT_LLM_PROVIDER=fake AGENT_PORT=8001 docker compose --profile agent up -d
   ```

2. Chạy Identity và Worker như bình thường (`dotnet run --project src/ProfitBrain.Identity`, `…Worker`). Đặt
   `Agent__BaseUrl=http://localhost:8001` nếu đã đổi cổng agent.
3. Chạy Api với hạn mức nới rộng, vì cả 20 VU dùng chung một user và một tenant, cùng một cổng HTTP mà container k6
   gọi được (`https://localhost` chỉ nghe trên loopback):

   ```bash
   Agent__BaseUrl=http://localhost:8001 RateLimiting__ChatPerMinute=1000 Quota__DailyTokensPerTenant=100000000 \
   ASPNETCORE_ENVIRONMENT=Development ASPNETCORE_URLS="https://localhost:5002;http://0.0.0.0:5082" \
   dotnet run --no-launch-profile --project src/ProfitBrain.Api
   ```

4. Cần một dataset đã nhập xong, ví dụ "Ban le mau". Lấy id từ `GET /api/v1/datasets`.

## Chạy

```bash
bash loadtest/agent-connections.sh            # cửa sổ khác; Ctrl+C in số kết nối lớn nhất
export TOKEN=$(bash loadtest/get-dev-token.sh) DATASET_ID=<id>
docker run --rm -i -e TOKEN -e DATASET_ID grafana/k6:0.57.0 run - < loadtest/chat.js
```

`get-dev-token.sh` đăng nhập admin dev bằng Auth Code + PKCE (mật khẩu lấy từ `backend/.env`) và chỉ in token ra
stdout. Cookie và phản hồi tạm nằm trong thư mục tạm, bị xóa khi script kết thúc.

Mỗi VU tạo một phiên rồi gửi tuần tự 3 câu hỏi; k6 đọc hết luồng SSE. Tổng cộng 20 phiên, 60 câu hỏi.
Thresholds: lỗi < 1%, p95 của request gửi câu (`name:send`) < 15 giây.

## Kết quả

| Ngày | Môi trường | Câu hỏi | Lỗi | p95 gửi câu | Trung vị | Kết nối agent tối đa | Ghi chú |
| --- | --- | --- | --- | --- | --- | --- | --- |
| 2026-10-17 | Máy dev Windows, Docker Desktop, agent `LLM_PROVIDER=fake` | 60/60 có `done` | 0% | 3,61 s | 0,51 s | **15** | Đầy đúng pool mặc định của SQLAlchemy (5 + 10 overflow); log agent không có lỗi hay timeout pool. Các request vượt pool phải chờ, nên p95 cao gấp khoảng 7 lần trung vị |

**Kết luận:** pool của agent là điểm nghẽn đầu tiên khi có từ 15 câu hỏi đồng thời trở lên. Nếu cần chịu tải cao hơn,
tăng `pool_size`/`max_overflow` phía agent, trong giới hạn `max_connections` của Postgres, hoặc giới hạn số câu hỏi
đồng thời ở backend.
