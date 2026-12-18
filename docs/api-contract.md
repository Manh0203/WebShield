# WebShield AI – Hợp đồng API (v0.2)

Tài liệu này là thỏa thuận giữa SV1 (Frontend), SV2 (Backend) và SV3 (Gateway). Muốn đổi endpoint hoặc định dạng thì báo cả nhóm trước, sau đó sửa file này.

## 0. Quy ước chung

| Mục | Quy ước |
|---|---|
| Địa chỉ truy cập từ trình duyệt | `http://localhost:8080/` (Gateway) |
| Base URL của API | `http://localhost:8080/api` (frontend gọi đường dẫn tương đối `/api/...`) |
| Dịch vụ trong Docker (cổng nội bộ) | `gateway:8080`, `frontend:80`, `backend:8000`, `db:5432` |
| Cổng công khai ra máy host | Chỉ `gateway` (`8080:8080`). Backend và DB **không** công khai ra host |
| Định tuyến Gateway | `/` → `frontend:80`; `/api/` → `backend:8000` |
| Image Gateway | `owasp/modsecurity-crs:4.31.0-nginx-202612100312` |
| Định dạng | JSON, UTF-8, tên trường `snake_case` |
| Thời gian | ISO 8601 UTC, ví dụ `2026-12-14T09:30:01Z` |
| Xác thực | Header `Authorization: Bearer <access_token>` |
| Phân trang | `?page=1&page_size=20`, trả về `{items, page, page_size, total}` |
| Swagger | `http://localhost:8080/api/docs` (FastAPI đặt `docs_url="/api/docs"`, `openapi_url="/api/openapi.json"` để đi qua Gateway) |
| CORS | Không cần: frontend và API cùng origin `localhost:8080`. Chỉ cần khi dev frontend riêng (`npm run dev`) |
| Token | JWT, hết hạn sau 60 phút |

### Định dạng lỗi chung
```json
{ "error": "ERROR_CODE", "message": "Mô tả cho người dùng" }
```

| HTTP | error | Khi nào | Frontend xử lý |
|---|---|---|---|
| 400 | `BAD_REQUEST` | Dữ liệu sai | Hiện thông báo |
| 401 | `UNAUTHORIZED` | Chưa đăng nhập, token hết hạn | Chuyển về trang đăng nhập |
| 403 | `FORBIDDEN` | Sai quyền | Hiện "không có quyền" |
| 403 | `BLOCKED` | Tài khoản/IP bị chặn | Hiện trang bị chặn |
| 404 | `NOT_FOUND` | Không tồn tại | Hiện thông báo |
| 409 | `CONFLICT` | Đăng ký trùng, hết chỗ | Hiện thông báo |
| 429 | `TOO_MANY_REQUESTS` | Quá giới hạn tốc độ (có thể kèm `retry_after` giây) | Hiện đếm ngược |
| 429 | `CHALLENGE_REQUIRED` | Nghi bot, yêu cầu xác minh (CAPTCHA mô phỏng) | Hiện bước xác minh |

### Vai trò
`student`, `admin`.

### Tài khoản demo (seed data)
| Tài khoản | Mật khẩu | Vai trò |
|---|---|---|
| `admin` | `Admin@123` | admin |
| `sv001` … `sv050` | `Student@123` | student |

---

## 1. Xác thực

### POST `/api/auth/register` (công khai – chỉ tạo student)
Tạo tài khoản sinh viên và đăng nhập ngay sau khi tạo thành công. Client không được chọn vai trò; mọi tài khoản đăng ký công khai có role `student`.

Request:
```json
{ "username": "student02", "full_name": "Nguyễn Văn B", "password": "a-long-password" }
```
Yêu cầu: tên đăng nhập 3–50 ký tự (`A-Z`, `a-z`, `0-9`, `_`, `.`, `-`); mật khẩu 8–128 ký tự; họ tên 2–100 ký tự.
Response `201`: cùng cấu trúc với đăng nhập, gồm `access_token`, `expires_in`, `session_id` và `user` có role `student`.
Lỗi: `409 CONFLICT` nếu tên đăng nhập đã tồn tại; `422` nếu dữ liệu không hợp lệ.

### POST `/api/auth/login` (công khai)
Request:
```json
{ "username": "sv001", "password": "Student@123" }
```
Response 200:
```json
{
  "access_token": "eyJhbGciOi...",
  "token_type": "bearer",
  "expires_in": 3600,
  "session_id": 12,
  "user": { "id": 1, "username": "sv001", "full_name": "Nguyễn Văn A", "role": "student" }
}
```
Lỗi: 401 `UNAUTHORIZED` (sai thông tin), 429 `TOO_MANY_REQUESTS` (brute force), 403 `BLOCKED`.
Ghi chú: mỗi lần gọi (thành công hay thất bại) đều ghi `login_history`; thành công thì tạo `session`.

### POST `/api/auth/logout` (đã đăng nhập)
Response 200: `{ "message": "ok" }` (thu hồi phiên hiện tại).

### GET `/api/auth/me` (đã đăng nhập)
Response 200: đối tượng `user` như trên.

---

## 2. Cổng đăng ký học phần (student)

### GET `/api/courses`
Query: `?q=<từ khóa>&page=&page_size=`
Response 200:
```json
{
  "items": [
    { "id": 1, "code": "IT301", "name": "An toàn thông tin", "credits": 3,
      "capacity": 40, "registered": 38, "schedule": "Thứ 2, tiết 1-3" }
  ],
  "page": 1, "page_size": 20, "total": 30
}
```

### GET `/api/courses/{id}`
Response 200: một đối tượng course như trên.

### POST `/api/registrations`
Request: `{ "course_id": 1 }`
Response 201:
```json
{ "id": 55, "course_id": 1, "registered_at": "2026-12-14T09:30:01Z" }
```
Response 202 khi học phần đầy hoặc đã có người chờ:
```json
{ "status": "queued", "waitlist_id": 12, "course_id": 1, "position": 2 }
```
Hàng đợi được xếp FIFO theo thời điểm server nhận yêu cầu của từng sinh viên đã xác thực. Khi có chỗ trống, backend tự chuyển sinh viên đầu hàng đợi vào lớp. Nếu sinh viên được chuyển trong lúc gửi lại yêu cầu, response 200 báo `status: "registered"`.
Lỗi: 409 nếu đã đăng ký; 429 `TOO_MANY_REQUESTS` hoặc `CHALLENGE_REQUIRED` (nghi bot), 403 `BLOCKED`.
Ghi chú: đây là endpoint chính mà bot tấn công; backend chạy bot detection tại đây. Khóa hàng theo course bảo đảm các lần đăng ký đồng thời tuân theo thứ tự hàng đợi.

### POST `/api/challenge/verify`
Request: `{ "selected_ids": [1, 4] }` (xác minh CAPTCHA mô phỏng sau khi nhận `429 CHALLENGE_REQUIRED`).
Response 200: `{ "message": "ok", "verified": true }` (xóa bộ đếm burst tạm thời cho phiên hiện tại).

### GET `/api/registrations/me`
Response 200: `{ "items": [ { "id": 55, "course": { ... }, "registered_at": "..." } ] }`

### GET `/api/registrations/waitlist/me`
Trả về các hàng đợi của sinh viên hiện tại, theo thứ tự xếp hàng:
```json
{ "items": [ { "id": 12, "course": { ... }, "queued_at": "...", "position": 2 } ] }
```

### DELETE `/api/registrations/waitlist/{id}`
Hủy yêu cầu chờ của chính sinh viên đó. Response 200: `{ "message": "removed" }`. Không thể hủy hàng đợi của người khác.

### DELETE `/api/registrations/{id}`
Response 200: `{ "message": "ok" }`

---

## 3. Student Security Center (student, chỉ dữ liệu của chính mình)

### GET `/api/me/login-history`
Query: `?page=&page_size=`
Response 200:
```json
{
  "items": [
    { "id": 101, "time": "2026-12-14T09:30:01Z", "ip": "10.0.0.5",
      "browser": "Chrome 120", "os": "Windows 11", "success": true,
      "is_new_device": false }
  ],
  "page": 1, "page_size": 20, "total": 45
}
```

### GET `/api/me/sessions`
Response 200:
```json
{
  "items": [
    { "id": 12, "ip": "10.0.0.5", "browser": "Chrome 120", "os": "Windows 11",
      "created_at": "2026-12-14T09:30:01Z", "last_active": "2026-12-14T09:45:00Z",
      "is_current": true }
  ]
}
```

### DELETE `/api/me/sessions/{id}`
Thu hồi một phiên. Response 200: `{ "message": "ok" }`.

### GET `/api/me/alerts`
Query: `?unread=true` (tùy chọn)
Response 200:
```json
{
  "items": [
    { "id": 7, "time": "2026-12-14T09:00:00Z", "severity": "high",
      "title": "Nhiều lần đăng nhập thất bại",
      "detail": "5 lần sai mật khẩu từ IP 10.0.0.9",
      "recommendation": "Đổi mật khẩu và đăng xuất các phiên lạ",
      "is_read": false }
  ]
}
```
`severity`: `low`, `medium`, `high`.

### PATCH `/api/me/alerts/{id}/read`
Response 200: `{ "message": "ok" }`.

---

## 4. Admin Dashboard (admin)

### GET `/api/admin/stats`
Query: `?range=1h|24h|7d` (mặc định `24h`)
Response 200:
```json
{
  "range": "24h",
  "total_requests": 12000,
  "allowed": 11500,
  "suspicious": 300,
  "blocked": 200,
  "by_type": { "sqli": 40, "xss": 25, "brute_force": 60, "bot": 120, "other": 5 }
}
```
`range`:
- `allowed`: số request `/api/*` thành công (`< 400`) được Gateway chuyển tới Backend, ngoại trừ `/api/admin/*`, `/api/health` và Swagger. Middleware ghi mỗi request một lần; nếu có quyết định an ninh cùng `X-Request-ID`, sự kiện đó thay thế bản ghi allowed chung.
- `suspicious`: tổng sự kiện `action IN ("detected", "delayed", "challenged")`.
- `blocked`: số sự kiện `action == "blocked"`.
- `total_requests`: `allowed + suspicious + blocked`.
- `by_type`: đếm các sự kiện bất thường theo 5 nhóm (`rate_limit` gộp vào `other`).

Rate-limit, đăng nhập thất bại và hành vi đăng ký dùng cửa sổ thời gian lưu trong PostgreSQL, nên trạng thái được chia sẻ giữa các Backend worker và tồn tại qua lần khởi động lại. Thời gian lưu cửa sổ là 24 giờ; challenge grant hết hạn sau 120 giây.

### GET `/api/admin/stats/timeseries`
Query: `?range=1h|24h|7d&interval=1m|5m|1h`
Response 200:
```json
{
  "points": [
    { "time": "2026-12-14T09:00:00Z", "allowed": 120, "suspicious": 5, "blocked": 3 }
  ]
}
```

### GET `/api/admin/stats/top-ips`
Response 200: `{ "items": [ { "ip": "10.0.0.9", "events": 87, "max_risk": 95, "blocked": true } ] }`

### GET `/api/admin/events`
Query: `?type=&ip=&min_risk=&action=&from=&to=&page=&page_size=`
Response 200:
```json
{
  "items": [
    { "id": 900, "time": "2026-12-14T09:30:01Z", "ip": "10.0.0.9",
      "username": "sv001", "type": "bot", "path": "/api/registrations",
      "risk_score": 92, "severity": "high", "action": "blocked",
      "source": "backend", "rule_msg": "Tần suất 40 yêu cầu/10 giây" }
  ],
  "page": 1, "page_size": 20, "total": 300
}
```
`type`: `sqli`, `xss`, `brute_force`, `bot`, `rate_limit`, `other`.
`action`: `allowed`, `detected`, `delayed`, `challenged`, `blocked`.
`source`: `gateway` (từ WAF) hoặc `backend` (từ bot detection).

### GET `/api/admin/events/{id}`
Response 200: như một item ở trên, thêm:
```json
{
  "reasons": [
    { "rule": "high_request_rate", "points": 40, "detail": "40 yêu cầu/10 giây" },
    { "rule": "regular_interval", "points": 30, "detail": "Độ lệch chuẩn khoảng cách 5 ms" }
  ],
  "recommendation": "Chặn tài khoản trong 30 phút và yêu cầu xác minh"
}
```

### GET `/api/admin/blocked`
Response 200:
```json
{ "items": [ { "id": 3, "target_type": "ip", "target": "10.0.0.9",
  "reason": "Bot đăng ký học phần", "created_at": "...", "expires_at": "...",
  "created_by": "auto" } ] }
```
`target_type`: `ip` hoặc `user`. `created_by`: `auto` hoặc tên admin.

### POST `/api/admin/blocked`
Request: `{ "target_type": "ip", "target": "10.0.0.9", "reason": "...", "duration_minutes": 30 }`
Response 201: đối tượng blocked vừa tạo.

### DELETE `/api/admin/blocked/{id}`
Response 200: `{ "message": "ok" }`.

### GET `/api/admin/settings` và PUT `/api/admin/settings`
```json
{
  "rate_limit_per_minute": 30,
  "risk_threshold_delay": 50,
  "risk_threshold_challenge": 70,
  "risk_threshold_block": 85,
  "mode": "blocking"
}
```
`mode`: `detection_only` hoặc `blocking`.
Lưu ý: cấu hình được lưu bền vững trong bảng `security_settings` và có hiệu lực ngay tại Backend Risk Engine (`rate_limit_per_minute` động, ngưỡng delay/challenge/block, chế độ blocking/detection_only). Nginx Gateway giữ ngưỡng bảo vệ DDoS tĩnh (`120r/m`, `burst=45 nodelay`) để các đợt burst mô phỏng bot vẫn đi tới Backend chấm điểm.

---

## 5. Nội bộ – Gateway gửi sự kiện (SV3 → SV2)

Xác thực bằng header `X-Gateway-Key: <khóa trong .env>`, không dùng JWT. Gateway gọi thẳng `http://backend:8000/internal/events` trong mạng Docker; đường dẫn này không được Gateway định tuyến ra ngoài.

### POST `/internal/events`
Request:
```json
{
  "timestamp": "2026-12-14T09:30:01Z",
  "client_ip": "10.0.0.5",
  "method": "POST",
  "path": "/api/registrations",
  "status": 403,
  "action": "blocked",
  "rule_id": "942100",
  "rule_msg": "SQL Injection Attack Detected",
  "user_agent": "sqlmap/1.7",
  "request_id": "abc123"
}
```
| Trường | Bắt buộc | Ghi chú |
|---|---|---|
| `timestamp`, `client_ip`, `method`, `path`, `status`, `action` | Có | `action`: `allowed`, `detected`, `blocked` |
| `rule_id`, `rule_msg` | Không | Có khi WAF khớp luật |
| `user_agent`, `request_id` | Không | |

Response 202: `{ "id": 901 }`.
Backend tự suy ra `type` từ `rule_id` (nhóm 941xxx là xss, 942xxx là sqli) và tính `risk_score`.

### POST `/internal/events/batch` (tùy chọn)
Request: `{ "events": [ ...như trên... ] }` (tối đa 100). Response 202: `{ "accepted": 100 }`.

### Header Gateway phải chuyển tiếp sang backend
| Header | Nội dung |
|---|---|
| `X-Real-IP`, `X-Forwarded-For` | IP thật của client |
| `Authorization` | Giữ nguyên để backend nhận biết tài khoản |
| `X-Request-ID` | Mã yêu cầu, trùng với `request_id` trong log |

Backend chỉ tin các header IP khi request đến từ Gateway.

### Phân vai chặn
| Nội dung | Phụ trách |
|---|---|
| SQLi, XSS, các luật OWASP CRS | Gateway (ModSecurity) |
| Giới hạn tốc độ thô theo IP | Gateway (Nginx `limit_req`) |
| Bot theo tài khoản, brute force theo tài khoản, risk scoring | Backend |
| Khi bị chặn | Gateway trả 403 và ghi log; backend tự trả 403/429 cho trường hợp của mình |

---

## 6. Hệ thống

| Method | Endpoint | Ghi chú |
|---|---|---|
| GET | `/api/health` | `{ "status": "ok" }`, dùng cho Docker healthcheck |
| GET | `/api/docs` | Swagger tự sinh |
| GET | `/api/openapi.json` | Đặc tả OpenAPI |

Lưu ý: Gateway chỉ chuyển tiếp `/` và `/api/`, nên mọi endpoint công khai của backend đều phải nằm dưới tiền tố `/api`. Đường dẫn `/internal/*` **không** đi qua Gateway, chỉ gọi được trong mạng Docker (ví dụ `http://backend:8000/internal/events`).

---

## 7. Phân quyền tóm tắt

| Nhóm | Quyền |
|---|---|
| `/api/auth/login` | Công khai |
| `/api/auth/*` còn lại, `/api/courses`, `/api/registrations*` | Đã đăng nhập |
| `/api/me/*` | student (chỉ dữ liệu của chính mình) |
| `/api/admin/*` | admin |
| `/internal/*` | Khóa Gateway, chỉ trong mạng Docker |

## 8. Ưu tiên bàn giao

| Mức | Endpoint | Hạn dự kiến |
|---|---|---|
| P1 | `/api/health`, `auth/*`, `courses`, `registrations`, `/internal/events` | 14/12 |
| P2 | `/api/me/*`, `/api/admin/stats*`, `events`, `blocked` | 15–16/12 |
| P3 | `top-ips`, `events/{id}`, `settings`, `events/batch`, `alerts/read` | nếu còn thời gian |

## 9. Lịch sử thay đổi
| Ngày | Người sửa | Nội dung |
|---|---|---|
| 14/12/2026 | SV2 | Tạo bản v0.1 |
| 14/12/2026 | SV2 | v0.2: Gateway cổng 8080, backend không công khai, Swagger và health đặt dưới `/api` |
