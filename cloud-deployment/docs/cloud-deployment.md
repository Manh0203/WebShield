# Triển khai HTTPS trên một VPS Linux

Cấu hình dành cho máy Linux x86-64 chạy Docker Engine và Compose v2.24.4 trở lên có hỗ trợ !override. Cần Bash, OpenSSL, curl, tên miền đã trỏ tới VPS và chứng chỉ tin cậy khớp tên miền. Chỉ mở 443 cho web. Hạn chế SSH theo IP quản trị. Chưa có VPS thì dùng bản local.

1. Chép mã nguồn đã giải nén vào một thư mục riêng. Giữ .env demo và dữ liệu thật ngoài gói. Chạy từ thư mục chứa docker-compose.yml.
2. Tạo thư mục cloud-deployment/certs. Đưa bản sao fullchain.pem và privkey.pem vào đây. Cho phép UID của Nginx trong container đọc khóa, hạn chế các tài khoản khác. Với Docker Linux thông thường, kiểm tra UID bằng lệnh dưới. Có thể dùng ACL cho UID đó. Không đưa chứng chỉ hoặc khóa vào Git.
3. Thay tên miền minh họa trong lệnh và chạy. Lần đầu nhập mật khẩu admin riêng dài tối thiểu 16 ký tự khi được hỏi.

```bash
docker run --rm --entrypoint id owasp/modsecurity-crs:4.31.0-nginx-202612100312 -u
bash cloud-deployment/scripts/deploy.sh portal.example.edu
```

Script tạo .env.cloud riêng lần đầu, dùng dự án webshieldcloud và volume riêng, tắt dữ liệu mẫu, đăng nhập nhanh và Swagger. Lưu bản sao .env.cloud an toàn. Nếu phiên khởi tạo admin bị gián đoạn, chạy lại cùng lệnh. Tài khoản sinh viên có thể tự đăng ký. Danh mục học phần ban đầu trống và cần được nhập theo dữ liệu trường. Không chạy seed demo trên cloud.

## Vận hành

```bash
dc=(docker compose --env-file .env.cloud -p webshieldcloud -f docker-compose.yml -f cloud-deployment/docker-compose.prod.yml)
"${dc[@]}" ps
"${dc[@]}" logs --tail 40 gateway backend log-adapter
umask 077
"${dc[@]}" exec -T db pg_dump -U webshield -d webshield_db -Fc > "backup-$(date +%Y%m%d-%H%M%S).dump"
```

Trước khi nâng cấp, sao lưu và thử khôi phục ở môi trường riêng. Sau khi thay chứng chỉ chạy `"${dc[@]}" restart gateway`. Khi cần dừng dùng `"${dc[@]}" stop`. Không xóa volume. Theo dõi dung lượng log và thiết lập luân chuyển log trên máy chủ. Chỉ cho nhóm thử nghiệm truy cập khi chưa thay thử thách mô phỏng, kiểm tra quyền đăng ký sinh viên, chính sách dữ liệu cá nhân và sao lưu. Chưa kiểm thử với DNS, chứng chỉ tin cậy hay tải thực tế của trường.

## Nhập học phần sau khi tạo admin

Tạo courses.csv theo mẫu cloud-deployment/courses.example.csv, lưu UTF-8, giữ nguyên dòng tiêu đề. Dùng biến dc ở trên tại thư mục gốc của dự án.

```bash
"${dc[@]}" exec -T backend python -m app.import_courses < courses.csv
```

Lệnh chỉ thêm học phần với số sinh viên đã đăng ký bằng 0. Mã đã có sẽ làm hủy toàn bộ lần nhập. Mở tài khoản sinh viên để kiểm tra danh sách.
