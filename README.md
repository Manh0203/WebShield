# WebShield AI · Bản tích hợp 0.3

WebShield là cổng đăng ký học phần mẫu có hàng đợi, lịch sử đăng nhập, quản lý phiên, cảnh báo và trang giám sát cho quản trị viên. Điểm rủi ro do các luật hành vi tính. Phần xác minh tương tác là mô phỏng dùng trong bài thi.

## Mở web trên Windows

1. Cài Docker Desktop, chuyển sang Linux containers và đợi Docker chạy. Giải nén toàn bộ ZIP.
2. Mở PowerShell tại thư mục có `start.ps1` rồi chạy lệnh dưới đây. Lần đầu cần Internet để tải image và thư viện.

```powershell
powershell -NoProfile -ExecutionPolicy RemoteSigned -File .\start.ps1
```

Nếu Windows chặn script vừa tải, kiểm tra nội dung trước khi dùng `Unblock-File -LiteralPath .\start.ps1`. Script tạo `.env` với khóa ngẫu nhiên nếu chưa có, giữ nguyên dữ liệu đã tạo và mở [trang chủ](http://localhost:8080/). Nếu cổng bận, thêm `-Port 8081` vào cuối lệnh.

| Vai trò demo | Tài khoản | Mật khẩu |
|---|---|---|
| Sinh viên | sv001 đến sv050 | Student@123 |
| Quản trị viên | admin | Admin@123 |

Chọn **Đăng nhập** và nhập thông tin tài khoản. Sau khi đăng nhập, mở **Overview** để xem sơ đồ hệ thống. Kiểm tra nhãn **Live API**. Khi hiện Preview, dữ liệu và tương tác chỉ là minh họa. Hình luồng xử lý trên trang giới thiệu cũng chỉ là minh họa.

[Hướng dẫn các tính năng tài khoản và Admin SOC](docs/cap-nhat-soc.md)

[Phân quyền Admin, Mod và Sinh viên](docs/phan-quyen.md)

## Kịch bản trình diễn

1. Dùng sv001 để xem học phần, đăng ký và kiểm tra danh sách. Đăng ký trùng trả 409. Lớp đầy trả 202 kèm vị trí chờ.
2. Mở Bảo mật tài khoản, kiểm tra lịch sử, phiên hiện tại và cảnh báo.
3. Đăng xuất. Đăng nhập admin, xem thống kê và Sự kiện. Các sự kiện demo có sẵn chỉ dùng minh họa.
4. Xem [Swagger](http://localhost:8080/api/docs) và [health](http://localhost:8080/api/health). Chạy kiểm tra tranh suất cuối trên dữ liệu tạm bằng lệnh bên dưới.

```powershell
docker compose ps
docker compose exec -T backend python -m app.verify_last_seat
docker compose logs --tail 30 backend log-adapter
docker compose stop
```

Để mở lại dùng start.ps1. Giữ file .env và volume PostgreSQL trên máy cũ. Đổi mật khẩu trong .env không tự đổi mật khẩu của volume đã khởi tạo. Không chạy hai bản demo cùng tên dự án trên cùng Docker host.

## Kiến trúc

Trình duyệt → Gateway → React hoặc FastAPI → PostgreSQL. Chỉ Gateway mở cổng. Frontend gọi đường dẫn tương đối /api/. Mạng database chỉ nối backend và db. Adapter đọc log Nginx và ModSecurity rồi chuyển sự kiện vào API nội bộ với X-Gateway-Key. Khóa này không đưa vào React.

| Thành phần | Đích trong Docker | Truy cập từ máy chủ |
|---|---|---|
| Gateway local | gateway:8080 | 127.0.0.1:8080 |
| Gateway cloud | gateway:8443 | HTTPS 443 |
| React | frontend:80 | Qua / |
| FastAPI | backend:8000 | Qua /api/ |
| PostgreSQL | db:5432 | Nội bộ |

## Tài liệu

- [Triển khai HTTPS trên VPS](cloud-deployment/docs/cloud-deployment.md)
- [Tích hợp và kiểm thử](docs/integration.md)
- [Hợp đồng API ban đầu](docs/api-contract.md). Đối chiếu thay đổi phiên bản 0.3 trong hướng dẫn tích hợp và OpenAPI trên web local.
