# Phân quyền trên WebShield AI

Đăng nhập bằng Admin, mở **Admin SOC → Phân quyền**. Khi cập nhật từ bản trước, chạy `docker compose up -d --build --wait` để áp dụng migration 0004_soc_roles và cập nhật giao diện.

| Vai trò | Phạm vi |
|---|---|
| Sinh viên | Student Portal, đăng ký học phần và bảo mật tài khoản cá nhân |
| Mod | Admin SOC, sự kiện, danh sách chặn, chính sách và quản lý sinh viên. Chỉ đặt lại được mật khẩu sinh viên |
| Admin | Toàn bộ SOC, tạo tài khoản, đổi vai trò, quản lý mật khẩu cả ba nhóm |

## Thao tác dành cho Admin

- Chọn **Tạo tài khoản**, nhập họ tên, tên đăng nhập, vai trò và mật khẩu rồi xác nhận. Hệ thống không tạo sẵn Mod. Đăng ký công khai chỉ tạo sinh viên.
- Tìm và chọn người dùng, chọn **Đổi quyền**, chọn vai trò rồi **Lưu quyền**. Khi nâng quyền cần đặt mật khẩu mới khác mật khẩu hiện tại. Admin không tự đổi vai trò của mình.
- Chọn **Mật khẩu của tôi** và nhập mật khẩu hiện tại để đổi mật khẩu cá nhân. Để hỗ trợ người khác, chọn tài khoản rồi chọn **Đặt lại mật khẩu**.
- Thay đổi quyền hoặc mật khẩu sẽ thu hồi các phiên của người bị thay đổi trên mọi thiết bị. Người đó cần đăng nhập lại. Mod cần nhờ Admin khi muốn đổi mật khẩu của chính mình.

## Kiểm tra

Dùng cửa sổ ẩn danh đăng nhập bằng tài khoản Mod do Admin tạo. Kiểm tra có mục Sinh viên và không có mục Phân quyền. Đổi vai trò tài khoản này thành Sinh viên bằng cửa sổ Admin. Yêu cầu tiếp theo dùng phiên cũ phải bị từ chối. Đăng nhập lại và kiểm tra chỉ còn cổng sinh viên cùng trang Overview chung.
