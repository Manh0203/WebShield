# Kiểm thử WebShield AI từ Ubuntu trên VMware

Áp dụng cho bản `WebShield-AI-PhanQuyen-20261217(3).zip`. Ubuntu đóng vai máy người dùng. Windows chạy VMware và Docker Desktop. Gateway là máy chủ web của đồ án. Từ Ubuntu, mọi yêu cầu đi qua Gateway.

## 1. Chuẩn bị và kết nối

### 1.1 Khởi động WebShield trên Windows

Giải nén ZIP. Mở PowerShell trong thư mục có `start.ps1` và chạy.

```powershell
powershell.exe -NoProfile -ExecutionPolicy Bypass -File .\start.ps1
docker compose ps
Invoke-RestMethod http://127.0.0.1:8080/api/health
```

Kết quả mong đợi là `status = ok`. Trong ZIP, Docker công bố Gateway tại `127.0.0.1:8080` trên Windows. Địa chỉ này chỉ dùng từ Windows.

### 1.2 Tạo đường kết nối riêng từ VMware

Trong **VM Settings → Network Adapter**, giữ adapter **NAT** để Ubuntu tải gói. Thêm adapter thứ hai ở chế độ **Host-only** để kết nối Ubuntu với Windows qua **VMnet1**. Trong VMware Virtual Network Editor, xác nhận VMnet1 bật adapter trên Windows và DHCP nếu muốn cấp IP tự động.

Trên Windows, lấy IPv4 của VMnet1.

```powershell
Get-NetIPAddress -InterfaceAlias '*VMnet1*' -AddressFamily IPv4
```

Trên Ubuntu, lấy IPv4 của card host-only. Hai địa chỉ phải ở cùng mạng VMnet1. Card NAT thường xuất hiện cùng một địa chỉ khác.

```bash
ip -br -4 addr
ip route
sudo apt update
sudo apt install -y curl jq python3
```

Trong **PowerShell mở bằng Run as administrator**, nhập IP thật khi được hỏi. Lệnh tạo cổng 8081 trên đúng IP VMnet1 của Windows và chỉ cho phép IP của Ubuntu kết nối. Windows chuyển yêu cầu về Gateway ở cổng 8080. Không cần thay đổi các cổng Docker nội bộ.

```powershell
$vmnetIp = Read-Host "IPv4 Windows tren VMnet1"
$ubuntuIp = Read-Host "IPv4 Ubuntu tren mang host-only"
Start-Service iphlpsvc
netsh interface portproxy add v4tov4 listenaddress=$vmnetIp listenport=8081 connectaddress=127.0.0.1 connectport=8080
New-NetFirewallRule -Name WebShield-VMnet1-Demo -DisplayName "WebShield demo VMware" -Direction Inbound -Action Allow -Protocol TCP -LocalAddress $vmnetIp -LocalPort 8081 -RemoteAddress $ubuntuIp
netsh interface portproxy show v4tov4
```

Trên **Ubuntu**, dùng IP Windows VMnet1 thay cho ví dụ `192.168.56.1`.

```bash
export BASE='http://192.168.56.1:8081'
curl --connect-timeout 5 -fsS "$BASE/api/health" | jq
```

Nếu không kết nối được, kiểm tra lần lượt health trên Windows, IP và card host-only của Ubuntu, cấu hình portproxy và rule firewall. Nếu Ubuntu đổi IP sau khi khởi động lại, cập nhật rule cho IP mới. Ping có thể bị Windows chặn, nên ưu tiên kết quả HTTP. Với máy chủ HTTPS độc lập đã triển khai, dùng `export BASE='https://ten-mien-cua-ban'`. Link tới máy chủ chỉ dùng đối với hệ thống demo mà bạn quản lý. Kịch bản dưới đây dùng tài khoản seed cục bộ.

## 2. Ca kiểm thử từ Ubuntu

Chạy các lệnh trong cùng terminal Ubuntu. Dùng dữ liệu demo. Khi chụp ảnh, chỉ hiển thị các trường đã lọc, tránh lộ token và mật khẩu.

### Case 1 – Kết nối frontend và API

```bash
curl -sS -o /dev/null -w 'Frontend HTTP %{http_code}\n' "$BASE/"
curl -fsS "$BASE/api/health" | jq
```

**Kỳ vọng:** trang chủ HTTP 200, API trả `{"status":"ok"}`.

**Ảnh minh chứng:** _Chèn ảnh tại đây._

### Case 2 – Đăng nhập sinh viên và xem học phần

```bash
read -rsp 'Mật khẩu demo của sv001: ' STUDENT_PASSWORD; echo
login() {
  jq -cn --arg username "$1" --arg password "$2" '{username:$username,password:$password}' |
    curl -fsS -H 'Content-Type: application/json' --data-binary @- "$BASE/api/auth/login" |
    jq -er .access_token
}
TOKEN=$(login sv001 "$STUDENT_PASSWORD")
unset STUDENT_PASSWORD
curl -fsS -H "Authorization: Bearer $TOKEN" "$BASE/api/auth/me" | jq '{username,role}'
curl -fsS -H "Authorization: Bearer $TOKEN" "$BASE/api/courses?page_size=5" |
  jq '.items[] | {id,code,name,capacity,registered}'
```

**Kỳ vọng:** `role=student`, có danh sách lớp mẫu. Mật khẩu mặc định của sinh viên mới seed là `Student@123`.

**Ảnh minh chứng:** _Chèn ảnh tại đây._

### Case 3 – Kiểm tra dữ liệu đầu vào

```bash
curl -sS -w '\nHTTP %{http_code}\n' -H "Authorization: Bearer $TOKEN" \
  -H 'Content-Type: application/json' -d '{"course_id":"IT301"}' "$BASE/api/registrations"
```

**Kỳ vọng:** HTTP 400. API yêu cầu `course_id` là số nguyên dương.

**Ảnh minh chứng:** _Chèn ảnh tại đây._

### Case 4 – Đăng ký thành công và đọc kết quả

Chọn id của một lớp còn chỗ mà tài khoản chưa đăng ký. Nếu làm lại trên dữ liệu cũ, chọn lớp khác.

```bash
read -rp 'Nhập id lớp còn chỗ: ' COURSE_ID
jq -cn --argjson id "$COURSE_ID" '{course_id:$id}' |
  curl -sS -w '\nHTTP %{http_code}\n' -H "Authorization: Bearer $TOKEN" \
    -H 'Content-Type: application/json' --data-binary @- "$BASE/api/registrations"
curl -fsS -H "Authorization: Bearer $TOKEN" "$BASE/api/registrations/me" | jq
```

**Kỳ vọng:** HTTP 201 và lớp xuất hiện trong danh sách. Nếu trạng thái lớp thay đổi trước lúc gửi, API có thể trả 202. Nếu đã đăng ký lớp đó, API trả 409.

**Ảnh minh chứng:** _Chèn ảnh tại đây._

### Case 5 – Lớp đầy và hàng chờ

Với database mới, tìm `SE304`. Kiểm tra sĩ số hiện tại trước khi dùng. Chọn lớp đầy khác nếu dữ liệu đã thay đổi.

```bash
curl -fsS -H "Authorization: Bearer $TOKEN" "$BASE/api/courses?q=SE304" |
  jq '.items[] | {id,code,capacity,registered}'
read -rp 'Nhập id lớp đầy: ' FULL_ID
jq -cn --argjson id "$FULL_ID" '{course_id:$id}' |
  curl -sS -w '\nHTTP %{http_code}\n' -H "Authorization: Bearer $TOKEN" \
    -H 'Content-Type: application/json' --data-binary @- "$BASE/api/registrations"
curl -fsS -H "Authorization: Bearer $TOKEN" "$BASE/api/registrations/waitlist/me" | jq
```

**Kỳ vọng:** HTTP 202, có vị trí chờ. Lượt này chưa được xác nhận có chỗ học.

**Ảnh minh chứng:** _Chèn ảnh tại đây._

### Case 6 – Phân quyền và theo dõi phiên

```bash
curl -sS -w '\nHTTP %{http_code}\n' -H "Authorization: Bearer $TOKEN" "$BASE/api/admin/users"
curl -fsS -H "Authorization: Bearer $TOKEN" "$BASE/api/me/sessions" |
  jq '.items[] | {id,browser,os,is_current}'
```

**Kỳ vọng:** sinh viên nhận 403 ở tuyến phân quyền và được đọc phiên của chính mình. Mở web trên Ubuntu bằng `BASE`. Với Admin, thử **Admin SOC → Phân quyền → Tạo tài khoản → Mod**. Dùng cửa sổ riêng đăng nhập Mod để đối chiếu. Mod có trang SOC và không thấy mục Phân quyền.

**Ảnh minh chứng:** _Chèn ảnh 403, phiên sinh viên hoặc đối chiếu Admin và Mod tại đây._

### Case 7 – Đăng xuất và thu hồi phiên

Chạy sau các ca dùng token.

```bash
curl -sS -w '\nHTTP %{http_code}\n' -X POST -H "Authorization: Bearer $TOKEN" "$BASE/api/auth/logout"
curl -sS -w '\nHTTP %{http_code}\n' -H "Authorization: Bearer $TOKEN" "$BASE/api/auth/me"
unset TOKEN
```

**Kỳ vọng:** yêu cầu thứ hai trả 401 vì token thuộc phiên đã đăng xuất.

**Ảnh minh chứng:** _Chèn ảnh tại đây._

### Case 8 – Nhật ký bảo mật và giải thích quyết định

Mở web trên Ubuntu bằng `BASE`. Đăng nhập Admin thử, chọn **Admin SOC → Sự kiện**, chọn khung thời gian phù hợp rồi mở chi tiết một sự kiện. Kiểm tra thời gian, nguồn, mã luật, mã yêu cầu và hành động. Cấu hình seed có các sự kiện SQLi, XSS, brute force và bot để trình bày. Khi dùng bản ghi seed, ghi rõ “dữ liệu minh họa” dưới ảnh.

**Kỳ vọng:** màn hình hiển thị quyết định và lý do khi sự kiện có các trường đó. Bản ghi seed minh họa cách đọc SOC. Các bài kiểm thử Gateway và backend ở phần 3 cung cấp bằng chứng tự động riêng.

**Ảnh minh chứng:** _Chèn ảnh bảng sự kiện và một bản ghi chi tiết tại đây._

### Case 9 – Hai người tranh suất cuối

Trên Windows, trong thư mục dự án đang chạy, thực hiện.

```powershell
docker compose exec -T backend python -m app.verify_last_seat
```

**Kỳ vọng:** `[201, 202] registered = 1 registrations = 1` rồi `OK`. Script có sẵn xác nhận một lượt chờ trong schema PostgreSQL tạm và tự dọn schema.

**Ảnh minh chứng:** _Chèn ảnh PowerShell tại đây._

## 3. Demo khi không có VMware

Mở [http://localhost:8080/](http://localhost:8080/) trên Windows. Dùng giao diện cho các ca đăng ký, hàng chờ và phân quyền. Dùng [Swagger UI](http://localhost:8080/api/docs), đăng nhập qua POST /api/auth/login rồi dán giá trị access_token vào **Authorize** để thử các ca API. Case 9 chạy trực tiếp bằng Docker như trên.

Dự án có sẵn ba nhóm kiểm thử. Chạy từ PowerShell ở thư mục dự án. Hai nhóm Gateway cần Python 3.12 trên Windows. Container kiểm thử backend tải pytest và httpx khi chạy.

```powershell
$env:PYTHONPATH="$PWD/security-gateway/log-adapter;$PWD/security-gateway/bot-detection"
python -B -m unittest discover -s security-gateway/log-adapter/tests
python -B -m unittest discover -s security-gateway/bot-detection/tests
$backendImage = docker compose images -q backend | Select-Object -First 1
docker run --rm -v "${PWD}/application/backend/tests:/app/tests:ro" $backendImage sh -c "pip install -q pytest httpx && python -m pytest -q -p no:cacheprovider tests"
```

Các test bao phủ kiểm tra cấu hình, phân loại bản ghi WAF và giới hạn, hàng đợi adapter, đăng nhập, thu hồi phiên, luồng thử thách bot, nhận sự kiện, FIFO và phân quyền. Tài liệu tích hợp ghi nhận 18 bài Gateway và 7 bài backend đạt trong đợt kiểm thử trước.

## 4. Script kiểm tra nhanh từ Ubuntu

Đặt `verify_webshield_user.py` trên Ubuntu. Script kiểm tra trang chủ, health, đăng nhập, danh sách môn, phiên, giới hạn vai trò và đăng xuất. Nó chỉ gửi lần lượt các thao tác thông thường của một tài khoản thử.

```bash
python3 verify_webshield_user.py "$BASE" --username sv001
```

**Ảnh minh chứng:** _Chèn ảnh các dòng PASS tại đây._

Khi xong, nếu muốn bỏ kết nối VMware, chạy trong PowerShell quản trị với biến `$vmnetIp` đã dùng ở trên.

```powershell
netsh interface portproxy delete v4tov4 listenaddress=$vmnetIp listenport=8081
Remove-NetFirewallRule -Name WebShield-VMnet1-Demo
```
