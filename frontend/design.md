# Thiết kế giao diện ProfitBrain

ProfitBrain dùng nền xanh xám nhạt, bề mặt sáng và xanh biển cho thao tác chính. Thanh bên xanh navy ở chế độ sáng và than đậm ở chế độ tối tạo ranh giới với nội dung. Giao diện tối dùng các bậc than trung tính cho nền, panel và vùng hover. Xanh biển nhận diện thao tác chính và dữ liệu.

## Khung ứng dụng

- Thanh bên chứa thông tin tổ chức, điều hướng theo quyền và mục tài khoản. Mục đang chọn có vạch xanh, nền xanh sáng hơn và chữ đậm. Trên điện thoại, nút menu mở thanh bên và Escape đưa focus về nút mở.
- Thanh trên hiển thị vị trí hiện tại, nút đổi giao diện và thông báo. Trên điện thoại, thanh trên giữ logo và các thao tác ngắn gọn.
- Vùng nội dung dùng chiều rộng linh hoạt với giới hạn `90rem`. Trang đọc và form có thể thu hẹp chiều rộng theo nhiệm vụ. Tiêu đề trang đặt cùng nút hành động chính, với dải thống kê liền khối khi có số liệu.

## Trình bày dữ liệu

- Tổng quan đặt doanh thu và xu hướng cạnh nhau trên desktop và liền nhau theo chiều dọc trên màn hình hẹp. Các chỉ số bổ sung có tiêu đề riêng. Bảng chi tiết của biểu đồ cuộn trong vùng giới hạn với hàng tiêu đề cố định, giữ nguyên chiều cao của thẻ doanh thu.
- Dữ liệu ưu tiên tên và trạng thái. Trên mobile, thông tin kỳ, số dòng và lần nhập hiển thị dưới tên để bảng vẫn đọc được theo từng hàng. Ở trang chi tiết, phần xem trước đứng trên lịch sử và cấu hình ghép cột.
- Phân tích và Báo cáo có khu vực tìm phiên hoặc chọn báo cáo riêng với vùng đọc. Form và bảng dài chỉ cuộn trong vùng phù hợp. Ưu tiên dòng đọc ngắn cho câu trả lời, cảnh báo và hướng dẫn.
- Màn hình chưa có dữ liệu dẫn tới hành động phù hợp với quyền. Tổng quan giải thích quy trình từ chọn file đến xem kết quả. Trạng thái lỗi giữ thông báo và thao tác thử lại khi có.

## Thành phần và khả năng truy cập

- [Token giao diện](src/styles/tokens.css) là nguồn cho màu, kiểu chữ, bo góc và chuyển động. Inter dùng cho tiêu đề trang, nội dung, nhãn và chú thích với các cấp riêng. Space Grotesk dùng cho số nổi bật. Hai font được đóng gói cùng ứng dụng. Dùng màu trạng thái kèm nhãn hoặc biểu tượng.
- Bề mặt dùng viền nhẹ và khoảng cách để nhóm nội dung. Vùng doanh thu chính, tiêu đề báo cáo và trang hệ thống dùng bề mặt xanh navy. Lớp nổi như dialog và thông báo có bóng rõ hơn.
- Dùng focus nhìn thấy được, nhãn thật cho input và nút có icon. Bảng dài giữ vùng cuộn có thể focus. Dialog trả focus về nút mở và tôn trọng lựa chọn giảm chuyển động.
- Các trường ngày và tháng cho phép nhập trực tiếp và mở lịch tiếng Việt để chọn. Lịch ngày hỗ trợ điều hướng bàn phím, đổi tháng và năm. Tổng quan áp dụng giới hạn ngày theo bộ dữ liệu ngay trên lịch.

## Đăng nhập

Ứng dụng React hiển thị quá trình chuyển hướng và lỗi xác thực. Màn nhập Email/Mật khẩu và đăng ký thật được dựng riêng bởi ASP.NET Core Identity. Bản mẫu trình bày dành cho duyệt thiết kế nằm trong [Identity preview](docs/identity-redesign-preview.html).

## Kiểm tra trong trình duyệt

Dùng bộ Visual QA để kiểm tra desktop, tablet và mobile ở hai giao diện. `VISUAL_QA_OUTPUT` cho phép lưu ảnh hai phiên bản vào hai thư mục khác nhau. Bộ test giả lập dữ liệu để tái hiện tình huống có dữ liệu và chưa có dữ liệu. Luồng đăng nhập thật được kiểm riêng với stack dev.
