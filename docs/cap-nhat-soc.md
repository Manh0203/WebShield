# Kiểm tra bản cập nhật hồ sơ và Admin SOC

## Chạy trên Windows

Giải nén vào thư mục mới, mở Docker Desktop rồi mở PowerShell ở thư mục chứa start.ps1. Nếu đã có một bản WebShield dùng dự án Docker webshieldteam, hãy cập nhật trong thư mục cũ và giữ .env để tiếp tục dùng đúng database. Không tạo .env khác cho cùng volume.

```powershell
powershell -NoProfile -ExecutionPolicy RemoteSigned -File .\start.ps1
```

Mở [web local](http://localhost:8080) và nhấn Ctrl+F5. Swagger tại [/api/docs](http://localhost:8080/api/docs) có nút Authorize. Đăng nhập bằng POST /api/auth/login và dán riêng giá trị access_token vào Authorize.

## Kiểm tra bằng tài khoản thử

Tạo sinh viên mới qua Đăng nhập → Tạo tài khoản. Dùng hai cửa sổ trình duyệt độc lập, một cửa sổ thường và một cửa sổ ẩn danh.

| Mục | Thao tác | Kết quả |
|---|---|---|
| 1 | Mở trang chủ | Cổng đăng ký. Sơ đồ chỉ xuất hiện ở Overview sau đăng nhập |
| 2 | Đăng ký rồi hủy môn. Đăng nhập cùng tài khoản ở hai cửa sổ và thu hồi phiên kia trong Bảo mật tài khoản | Môn biến mất khỏi danh sách. Phiên bị thu hồi nhận 401 ở lần gọi API kế tiếp |
| 3 | Thông tin cá nhân → cập nhật họ tên, email. Đổi mật khẩu với mật khẩu cũ | Dữ liệu lưu sau tải lại. Đổi mật khẩu buộc mọi thiết bị đăng nhập lại |
| 4 | Mở Overview trong từng vai trò | Chỉ có đường về khu vực của tài khoản hiện tại. Muốn đổi vai trò phải đăng xuất |
| 5 | Admin SOC → Sinh viên → tìm tài khoản thử | Thu hồi tất cả phiên, khóa hoặc mở khóa, đổi tên đăng nhập, đặt lại mật khẩu. Tác vụ nhạy cảm thu hồi phiên và ghi sự kiện |
| 6 | Danh sách chặn → thêm IP thử 192.0.2.77 rồi gỡ | Mục vừa thêm biến mất khi tải lại |
| 7 | Sinh viên đăng ký môn. Admin chọn sinh viên, xem đúng mã học phần và xác nhận Loại khỏi lớp | Thu hồi đăng ký và xét người chờ theo thứ tự. Loại khỏi lớp không tự động khóa tài khoản |
| 8 | Sự kiện → chọn số trang hoặc nhập số rồi Đến trang | Tải trang tương ứng khi có trên 20 kết quả |
| 9 | Mở chi tiết sự kiện mới | Xem giao thức HTTP, mã trạng thái, IP, mã yêu cầu, thời điểm, tác nhân, mã luật, lý do và khuyến nghị nếu nguồn có ghi nhận |

Sự kiện cũ có thể thiếu giao thức. Giao diện hiển thị “Chưa ghi nhận” thay vì suy đoán. Thông tin hiển thị là các trường đã chọn từ log và backend. Không chuyển toàn bộ header, cookie, nội dung yêu cầu hay JWT vào giao diện.

## API bổ sung

- GET, PATCH /api/me/profile
- POST /api/me/password
- GET /api/admin/students?q=… và GET /api/admin/students/{uid}
- PATCH /api/admin/students/{uid} thay đổi is_active
- PUT /api/admin/students/{uid}/username
- POST /api/admin/students/{uid}/password
- DELETE /api/admin/students/{uid}/sessions
- DELETE /api/admin/students/{uid}/registrations/{rid} với rid là mã đăng ký

Bản cập nhật dùng Alembic 0003_profile_protocol, thêm hai cột cho phép để trống. Trước khi cập nhật hệ thống có dữ liệu, hãy sao lưu PostgreSQL. Không chạy docker compose down -v. Với cloud, dùng hướng dẫn riêng trong cloud-deployment/docs/cloud-deployment.md.
