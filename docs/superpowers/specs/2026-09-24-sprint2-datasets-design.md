# Sprint 2: Dataset upload, Worker import, schema mapping

> Spec đã chốt với người dùng ngày 2026-09-24. Thiết kế gốc: [`backend/backend-web-design.md`](../../../backend/backend-web-design.md) (mục 5, 6.1, 7.2, 9, 11). Spec này bổ sung và ghi rõ chỗ lệch.

## 1. Mục tiêu và phạm vi

Người dùng có quyền `dataset.write` upload file CSV/Excel doanh số, nối cột trong file với trường chuẩn, rồi hệ thống import vào `fact_sales` để Sprint 3 (KPI) và Sprint 4 (AI) dùng.

**Đã chốt:**

| # | Quyết định |
|---|---|
| D1 | Nguồn dữ liệu: **chỉ upload file** (`.csv`, `.xlsx`). `source_type` vẫn giữ (`Upload`) cho nguồn khác sau này |
| D2 | Mapping: upload → Worker phân tích header, gợi ý mapping → người dùng xác nhận → import. Mapping lưu ở dataset; lần upload sau nếu header chứa đủ cột nguồn của mapping thì tự import |
| D3 | Version: **thay thế toàn bộ**. Version `Ready` mới nhất là version hiện hành; KPI/AI chỉ đọc version hiện hành. Giữ 3 version Ready gần nhất, dữ liệu version cũ hơn bị xóa |
| D4 | Có dòng lỗi thì **cả version Failed**, kèm error report. Version hiện hành giữ nguyên |
| D5 | Hàng đợi: **MassTransit 8.5.10** (bản Apache 2.0 cuối cùng; v9 là thương mại) + RabbitMQ + EF Outbox/Inbox |
| D6 | **Chưa partition `fact_sales`** (lệch thiết kế 6.1). Dùng index composite; xem lại khi load test ở Sprint 6 |
| D7 | Đọc Excel bằng **ExcelDataReader** (stream) thay vì ClosedXML (nạp cả workbook vào RAM). ClosedXML dùng để xuất Excel ở Sprint 5 |
| D8 | Ngày tháng đọc linh hoạt (mục 3.3) |
| D9 | **Tách 2 role Postgres** (bổ sung 2026-09-25): ứng dụng kết nối bằng role thường `profitbrain_app` (`ConnectionStrings:Postgres`), migration chạy bằng role owner (`ConnectionStrings:PostgresAdmin`). Superuser luôn bỏ qua RLS, kể cả khi `FORCE` |
| D10 | Upload mới khi dataset đang có version `AwaitingMapping` → version đó chuyển `Failed` ("Bị thay thế bởi lần upload mới") và upload tiếp tục. Chỉ `Pending/Analyzing/Importing` mới trả `409` |

**Tiêu chí hoàn thành:** đủ endpoint ở mục 5; import file 50MB không nạp cả file vào RAM; tách tenant bằng cả EF filter lẫn RLS; integration test luồng upload → analyze → mapping → import → preview chạy trên Docker.

**Ngoài phạm vi:** kết nối DB/ERP ngoài, partition, thông báo realtime (Sprint 4/5), tải lại file gốc, `CleanupJob` dọn blob mồ côi (Sprint 6), `dataset_access` theo nhóm.

## 2. Mô hình dữ liệu

### `datasets`

| Cột | Kiểu | Ghi chú |
|---|---|---|
| id | uuid PK | |
| tenant_id | uuid FK | |
| name | varchar(200) | Duy nhất trong tenant, không tính bản đã xóa (unique index partial `WHERE deleted_at IS NULL`) |
| description | varchar(1000) null | |
| source_type | varchar(30) | `Upload` |
| schema_json | jsonb null | Mapping đang dùng (mục 3) |
| current_version_id | uuid null | |
| created_by, created_at, updated_at | | |
| deleted_at | timestamptz null | Xóa mềm; Global Query Filter lọc thêm |

### `dataset_versions`

| Cột | Kiểu | Ghi chú |
|---|---|---|
| id | uuid PK | |
| tenant_id | uuid | Để RLS/filter không cần join |
| dataset_id | uuid FK | |
| file_path | text | Key blob do server sinh |
| original_file_name | varchar(255) | Chỉ để hiển thị |
| file_size | bigint | |
| format | varchar(10) | `Csv` / `Xlsx` |
| status | smallint | `Pending, Analyzing, AwaitingMapping, Importing, Ready, Failed` |
| detected_columns | jsonb null | `{ headers, suggestedMapping, sampleRows (20 dòng thô) }` |
| mapping_json | jsonb null | Bản chụp mapping dùng để import |
| row_count | int null | |
| error_report | jsonb null | `{ totalErrors, errors: [{ row, column, value, message }] }`, tối đa 1000 lỗi; hoặc `{ message }` với lỗi cấp file |
| created_by, created_at | | |
| started_at, completed_at, purged_at | timestamptz null | `purged_at`: dữ liệu `fact_sales` của version đã bị xóa |

Vòng đời:

```
Pending ─► Analyzing ─► AwaitingMapping ─(xác nhận)─► Importing ─► Ready
                │                                          ▲
                └────(header khớp mapping đã lưu)──────────┘
mọi bước lỗi ─► Failed
```

### `fact_sales`

Cột như thiết kế 6.1: `id bigint identity PK, tenant_id, dataset_version_id, txn_date date, product_code, product_name, category, region, channel, customer_segment (varchar 500), quantity numeric(18,4), revenue/cost/discount numeric(18,2), extra jsonb`. Chỉ `txn_date` và `revenue` là NOT NULL.

Index: `(tenant_id, dataset_version_id, txn_date)`, `(tenant_id, dataset_version_id, product_code)`, `(tenant_id, dataset_version_id, region)`.

### Bảng MassTransit

`inbox_state`, `outbox_message`, `outbox_state` (EF Outbox) trong `AppDbContext`, snake_case như các bảng khác.

## 3. Mapping

### 3.1 Trường chuẩn

| Trường | Kiểu | Bắt buộc |
|---|---|---|
| txn_date | date | ✅ |
| revenue | decimal(18,2) | ✅ |
| product_code, product_name, category, region, channel, customer_segment | text ≤ 500 | |
| quantity | decimal(18,4) | |
| cost, discount | decimal(18,2) | |

`GET /datasets/fields` trả danh sách này kèm nhãn tiếng Việt.

### 3.2 `schema_json`

```json
{
  "culture": "vi-VN",
  "dateFormat": null,
  "columns": { "txn_date": "Ngày", "revenue": "Doanh thu", "product_code": "Mã SP" },
  "extraColumns": ["Ghi chú"]
}
```

- `columns`: trường chuẩn → tên cột trong file (so sánh không phân biệt hoa thường, bỏ khoảng trắng hai đầu). Mỗi cột nguồn chỉ map được vào một trường.
- `extraColumns`: cột nguồn lưu vào `fact_sales.extra` (key là tên cột). Cột không map thì bỏ qua.
- `culture`: dùng để parse số và ngày; mặc định `vi-VN`. Số chấp nhận cả `1.234.567,89` (vi-VN) lẫn `1234567.89` khi không nhập nhằng; ô số gốc của Excel đọc trực tiếp.

### 3.3 Ngày tháng

- `dateFormat` tùy chọn. Nếu có thì chỉ dùng định dạng đó.
- Nếu không, thử lần lượt: `yyyy-MM-dd`, `yyyy/MM/dd`, `yyyy.MM.dd`, rồi dạng ngày-trước theo culture (`dd/MM/yyyy`, `dd-MM-yyyy`, `dd.MM.yyyy`; `d/M/yyyy`), mỗi dạng có hoặc không kèm giờ `HH:mm[:ss]`. Culture `en-US` thì dạng tháng-trước thay cho ngày-trước.
- Ô ngày gốc của Excel (và số serial OADate) đọc trực tiếp.
- Bước Analyze thử các định dạng trên dòng mẫu và điền `dateFormat` phát hiện được vào mapping gợi ý (người dùng sửa được).

### 3.4 Gợi ý mapping

Chuẩn hóa tên cột (bỏ dấu tiếng Việt, chữ thường, bỏ ký tự không phải chữ/số) rồi so với bộ từ đồng nghĩa Việt/Anh cho mỗi trường, ví dụ `revenue ← doanhthu, doanhso, thanhtien, revenue, sales, salesamount, amount`. Khớp chính xác trước, sau đó khớp chứa (`contains`). Không đoán được thì để trống.

## 4. Luồng xử lý

### 4.1 Upload (Api)

1. Quyền `dataset.write`; dataset tồn tại và chưa xóa.
2. Không có version nào của dataset ở `Pending/Analyzing/Importing` (có thì `409`). Version `AwaitingMapping` (nếu có) chuyển `Failed` với thông báo "Bị thay thế bởi lần upload mới" (D10).
3. Kiểm tra ≤ 50MB (`413`), đuôi `.csv`/`.xlsx`, magic bytes: xlsx bắt đầu bằng `PK\x03\x04`; csv không chứa byte `0x00` trong 8KB đầu và decode được UTF-8 (có hoặc không BOM). Sai → `400`.
4. Stream lên blob key `tenants/{tenantId}/datasets/{datasetId}/{versionId}.{ext}`.
5. Một transaction: tạo version `Pending` + publish `DatasetUploaded` qua outbox → `202 { versionId }` + `Location`.
6. Bước 5 lỗi → xóa blob.

### 4.2 Analyze (Worker, `DatasetAnalyzeConsumer` ← `DatasetUploaded`)

- Bỏ qua nếu version không ở `Pending`. Đặt `Analyzing`.
- Kiểm tra an toàn file (mục 6.3), đọc header + 20 dòng đầu, dựng gợi ý (3.4) và định dạng ngày (3.3), lưu `detected_columns`.
- Header rỗng, trùng tên cột, > 200 cột, file không đọc được → `Failed` với `{ message }`.
- Dataset đã có `schema_json` và mọi cột nguồn của nó có trong header → chụp vào `mapping_json`, đặt `Importing`, publish `DatasetImportRequested`. Ngược lại → `AwaitingMapping`.

### 4.3 Xác nhận mapping (Api)

`POST /datasets/{id}/versions/{versionId}/mapping`: version phải ở `AwaitingMapping` (`409`); mapping hợp lệ (đủ trường bắt buộc, cột nguồn có trong `detected_columns.headers`, không map trùng, culture hợp lệ) → lưu vào `datasets.schema_json`, chụp vào `mapping_json`, đặt `Importing`, publish `DatasetImportRequested` (một transaction, outbox).

### 4.4 Import (Worker, `DatasetImportConsumer` ← `DatasetImportRequested`)

1. Bỏ qua nếu version đã `Ready`/`Failed`. Chấp nhận `Importing` (lần chạy trước chết giữa chừng thì transaction đã rollback). Ghi `started_at`.
2. Consumer chạy trong transaction của EF Outbox; tạo savepoint `import`. Tải blob về file tạm, đọc dạng stream (CsvHelper / ExcelDataReader), parse + validate từng dòng theo `mapping_json`. Dòng hợp lệ được **binary COPY** vào bảng tạm `fact_sales_import` (Postgres không cho `COPY FROM` vào bảng có RLS), rồi `INSERT INTO fact_sales SELECT … FROM fact_sales_import` (INSERT vẫn qua `WITH CHECK` của RLS). Dòng trống hoàn toàn bị bỏ qua. Lỗi gom vào error report (đếm tổng, lưu tối đa 1000).
3. Quá 1.000.000 dòng dữ liệu → dừng, `Failed`.
4. Có lỗi → `ROLLBACK TO SAVEPOINT import`, đặt `Failed` + `error_report`.
5. Không lỗi → trong cùng transaction: `Ready`, `row_count`, `completed_at`, `datasets.current_version_id`; với các version `Ready` ngoài 3 bản mới nhất (tính cả version này) và chưa purge → xóa `fact_sales` của chúng, đặt `purged_at`; publish `DatasetVersionReady { TenantId, DatasetId, VersionId }` qua outbox; commit.

### 4.5 Xóa dataset

`DELETE /datasets/{id}` → `deleted_at` + publish `DatasetDeleted` (outbox) → `204`. `DatasetDeletedConsumer` xóa `fact_sales` của mọi version và `DeletePrefixAsync` thư mục blob của dataset.

### 4.6 Retry và lỗi

- Lỗi dữ liệu không retry (đã thành `Failed`).
- Lỗi hạ tầng: retry 1s, 5s, 15s, rồi vào `_error` queue. `Fault<DatasetUploaded>` / `Fault<DatasetImportRequested>` consumer đặt version `Failed` với `{ message: "Lỗi hệ thống khi xử lý file, vui lòng thử lại." }`.
- Inbox của MassTransit chống xử lý trùng message; consumer vẫn kiểm tra trạng thái (idempotent).

## 5. API (`/api/v1`)

Đọc: `dataset.read`; ghi: `dataset.write`. Lỗi là ProblemDetails. Dataset của tenant khác → `404`.

| Method | Endpoint | Quyền | Mô tả |
|---|---|---|---|
| GET | `/datasets?page=&pageSize=&search=` | read | Phân trang; kèm tóm tắt version hiện hành (`rowCount`, `minDate`, `maxDate`, `completedAt`) |
| POST | `/datasets` | write | `{ name, description? }` → `201`; trùng tên → `409` |
| GET | `/datasets/{id}` | read | Chi tiết + `schema` |
| DELETE | `/datasets/{id}` | write | Xóa mềm → `204` |
| POST | `/datasets/{id}/uploads` | write | multipart `file` → `202 { versionId }`; `413`/`400`/`409` như 4.1 |
| GET | `/datasets/{id}/versions?page=` | read | Lịch sử version |
| GET | `/datasets/{id}/versions/{versionId}` | read | Trạng thái, `rowCount`, `errorReport`; ở `AwaitingMapping` có `detectedColumns`, `suggestedMapping`, `sampleRows` |
| POST | `/datasets/{id}/versions/{versionId}/mapping` | write | Xác nhận mapping → `202` |
| PUT | `/datasets/{id}/schema` | write | Sửa mapping cho lần upload sau → `204` |
| GET | `/datasets/{id}/preview?limit=` | read | ≤ 100 dòng chuẩn hóa của version hiện hành, sắp theo `txn_date` |
| GET | `/datasets/fields` | read | Danh sách trường chuẩn |

Endpoint upload nâng giới hạn body (Kestrel + form) lên 50MB riêng cho route đó.

## 6. Bảo mật, tenant, hạ tầng

### 6.1 Tách tenant

- **EF Global Query Filter** cho `Dataset`, `DatasetVersion`, `FactSale` (như Sprint 1).
- **RLS** trên `datasets`, `dataset_versions`, `fact_sales`: `ENABLE` + `FORCE ROW LEVEL SECURITY`, policy `USING/WITH CHECK (tenant_id = NULLIF(current_setting('app.tenant_id', true), '')::uuid)` (`NULLIF` vì sau `DISCARD ALL` giá trị là chuỗi rỗng, không phải NULL).
- **Role (D9):** role app `NOSUPERUSER NOBYPASSRLS`, chỉ có quyền `SELECT/INSERT/UPDATE/DELETE` trên bảng, `USAGE/SELECT` trên sequence, `CONNECT, TEMPORARY` trên database (+ default privileges cho bảng tạo sau). Ở Development, seeder của Identity migrate bằng `PostgresAdmin` rồi tạo/cập nhật role app theo username/password trong `ConnectionStrings:Postgres`. Production: DBA tạo role, EF bundle chạy bằng role owner. `TenantConnectionInterceptor` (`DbConnectionInterceptor`) gọi `set_config('app.tenant_id', @id, false)` khi mở connection nếu có tenant. Không có tenant thì không thấy dòng nào. Chưa có cơ chế bypass.
- Worker: mỗi message trong `ProfitBrain.Contracts` có `TenantId`; một consume filter của MassTransit đặt tenant vào `ITenantContext` của scope trước khi consumer chạy.

### 6.2 Blob storage

`IBlobStorage` (Application): `UploadAsync(key, stream, contentType)`, `OpenReadAsync(key)`, `DeleteAsync(key)`, `DeletePrefixAsync(prefix)`. Implementation `S3BlobStorage` dùng AWSSDK.S3 (`ForcePathStyle` cho MinIO). Cấu hình `Storage:ServiceUrl`, `Storage:Bucket` (`profitbrain-datasets`) trong appsettings; `Storage__AccessKey`, `Storage__SecretKey` trong `.env`. Dev tự tạo bucket khi khởi động.

### 6.3 Chống file độc hại

Magic bytes (4.1); xlsx: tổng dung lượng giải nén các entry ≤ 500MB trước khi đọc; ≤ 200 cột; ≤ 1.000.000 dòng; ô text ≤ 500 ký tự (dài hơn là lỗi dòng). Key blob do server sinh.

### 6.4 MassTransit

`AddMassTransit` trong Infrastructure với RabbitMQ (`RabbitMq:Host`, user/pass từ `.env`), EF Outbox (`UseBusOutbox` ở Api để publish qua outbox), Inbox ở Worker, endpoint name kebab-case, retry như 4.6. Api chỉ publish; Worker consume + publish.

### 6.5 Health

`/health/ready` của Api thêm RabbitMQ và S3/MinIO.

## 7. Test

- **Unit:** gợi ý mapping (bỏ dấu, đồng nghĩa, không đoán bừa); parse ngày (mọi định dạng ở 3.3, nhập nhằng theo culture, OADate); parse số vi-VN/invariant; validate dòng (thiếu bắt buộc, sai kiểu, quá 500 ký tự); validate mapping; kiểm tra magic bytes; reader CSV/XLSX trên file mẫu nhỏ; handler Application (tạo dataset trùng tên, upload khi đang có version xử lý → 409, xác nhận mapping sai trạng thái → 409) với EF InMemory.
- **Architecture:** Contracts không phụ thuộc gì ngoài BCL; Domain/Application không tham chiếu MassTransit hay AWSSDK.
- **Integration (Testcontainers: Postgres + RabbitMQ + MinIO):**
  - Luồng đầy đủ: tạo dataset → upload CSV → `AwaitingMapping` với gợi ý đúng → xác nhận → `Ready` → preview đúng số liệu.
  - Upload lần 2 cùng header → tự import, `current_version_id` đổi; sau 4 lần chỉ còn dữ liệu của 3 version.
  - File có dòng lỗi → `Failed`, error report đúng dòng/cột, version hiện hành không đổi.
  - XLSX nhỏ import được.
  - Cách ly tenant: tenant B nhận 404; truy vấn SQL trực tiếp với `app.tenant_id` của B không thấy `fact_sales` của A (kiểm tra RLS).
  - Viewer upload → 403; file sai định dạng → 400; > 50MB → 413.
  - Xóa dataset → `fact_sales` và blob bị xóa.

## 8. Các bước triển khai (mỗi bước build + test xanh, người dùng tự commit)

Consumer nằm trong `ProfitBrain.Infrastructure/Datasets/Consumers`; Worker chỉ là host gọi `AddDatasetWorker()`. Nhờ vậy integration test dựng được một Worker host thật bên cạnh API.


1. **Domain + migration:** entity `Dataset`, `DatasetVersion`, `FactSale`, cấu hình EF, query filter, migration `AddDatasets` kèm SQL RLS + interceptor.
2. **Hạ tầng:** `IBlobStorage` + S3/MinIO, MassTransit + RabbitMQ + outbox/inbox (migration), Contracts, consume filter tenant, health check, `.env.example`, Testcontainers RabbitMQ/MinIO trong test support.
3. **Parsing lõi (thuần, unit test):** bộ đọc CSV/XLSX dạng stream, parse ngày/số, gợi ý mapping, validate dòng, kiểm tra file.
4. **API dataset CRUD + fields:** create/list/get/delete/schema/fields.
5. **Upload + Analyze:** endpoint upload, `DatasetAnalyzeConsumer`, GET version.
6. **Mapping + Import:** endpoint xác nhận mapping, `DatasetImportConsumer` (COPY), purge version cũ, preview, fault consumer.
7. **Xóa dataset + integration test đầy đủ + cập nhật PROGRESS/README.**
