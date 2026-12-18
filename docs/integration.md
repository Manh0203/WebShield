# Bàn giao WebShield AI 0.3

Bản tích hợp giữ kiến trúc chung của main tại 7e16f66. Các phần tương thích từ nhánh backend 0ebaae9 và security-gateway e1e9ae6 được chọn và điều chỉnh cho mô hình dữ liệu mới. Hai nhánh cũ vẫn giữ nguyên lịch sử. Không chạy song song hai bộ chuyển log.

| Phần | Cách kiểm tra |
|---|---|
| SV1 · React và Docker | Chạy start.ps1. Dùng Chrome mở trang chủ, đăng nhập cả hai vai trò. Kiểm tra nhãn Live API và phản hồi trong Network. |
| SV2 · API và PostgreSQL | Student Security Center gọi /api/me/sessions, /api/me/alerts và /api/me/login-history. Admin SOC dùng /api/admin/stats và /api/admin/events. |
| SV3 · Gateway | Nginx chuyển tiếp /api/, chặn truy cập ngoài vào /internal/. log-adapter dùng khóa riêng để gửi sự kiện đến backend. |

## Thay đổi so với hợp đồng 0.2

- POST /api/registrations nhận course_id nguyên dương. Sinh viên đăng ký thành công nhận 201, vào hàng đợi nhận 202, trùng nhận 409. Xem hàng đợi tại GET /api/registrations/waitlist/me. Nếu mất kết nối, kiểm tra trạng thái trước khi gửi lại.
- Điểm bot theo tài khoản. Quyền xác minh một lần gắn với phiên trong 120 giây. Nginx vẫn giới hạn lưu lượng tổng theo IP. Nhiều người chung mạng có thể cùng chịu giới hạn này.
- Gateway cấp X-Request-ID. Backend dùng ID để tránh ghi trùng. POST /internal/events và /internal/events/batch yêu cầu X-Gateway-Key, thời gian có múi giờ. Trình duyệt không được cấp khóa này.
- Adapter chạy thật là security-gateway/log-adapter/adapter.py. Các module phân tích log độc lập từ SV3 dùng để đối chiếu ngoại tuyến. Phân tích log theo IP chỉ là tín hiệu phụ.
- Cloud chỉ xuất HTTPS trên cổng 443. Bản local dùng 127.0.0.1:8080. Khóa và dữ liệu của hai môi trường tách riêng.

## Kiểm tra lại trên Windows

Chạy từ thư mục gốc sau khi khởi động. Bài tranh suất cuối dùng schema tạm riêng rồi dọn sau kiểm thử. Kết quả mong đợi là [201, 202], một bản ghi đăng ký và một người chờ.

```powershell
docker compose exec -T gateway nginx -t
docker compose exec -T backend python -m app.verify_last_seat
$env:PYTHONPATH="$PWD/security-gateway/log-adapter;$PWD/security-gateway/bot-detection"
python -B -m unittest discover -s security-gateway/log-adapter/tests
python -B -m unittest discover -s security-gateway/bot-detection/tests
docker run --rm -v "${PWD}/application/backend/tests:/app/tests:ro" webshieldteam-backend sh -c "pip install -q pytest httpx && python -m pytest -q -p no:cacheprovider tests"
```

Các bài Python của Gateway dùng Python 3.12. Bộ kiểm thử backend chạy riêng trên SQLite. Kiểm thử trình duyệt, tranh suất cuối và đưa sự kiện mẫu vào adapter dùng PostgreSQL thật trong Docker. Không dùng tài khoản hoặc dữ liệu cá nhân thật khi trình diễn.
