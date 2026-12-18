import argparse
import getpass
import json
from urllib.error import HTTPError, URLError
from urllib.request import Request, urlopen


def main():
    parser = argparse.ArgumentParser(description="Kiểm tra luồng sinh viên WebShield AI")
    parser.add_argument("base_url", help="Địa chỉ Gateway của hệ thống demo")
    parser.add_argument("--username", default="sv001")
    args = parser.parse_args()
    base_url = args.base_url.rstrip("/")

    def check(label, route, expected=200, method="GET", data=None, token=None):
        headers = {}
        if token:
            headers["Authorization"] = f"Bearer {token}"
        if data is not None:
            headers["Content-Type"] = "application/json"
        request = Request(
            base_url + route, headers=headers, method=method,
            data=json.dumps(data).encode() if data is not None else None,
        )
        try:
            with urlopen(request, timeout=8) as response:
                status = response.status
                payload = response.read()
        except HTTPError as error:
            status = error.code
            error.close()
            payload = b""
        if status != expected:
            raise ValueError(f"{label}: kỳ vọng HTTP {expected}, nhận HTTP {status}")
        return payload

    def read_json(payload):
        return json.loads(payload)

    try:
        check("Trang chủ", "/")
        print("PASS  Trang chủ HTTP 200")
        health = read_json(check("Health", "/api/health"))
        if health.get("status") != "ok":
            raise ValueError("Health không trả status ok")
        print("PASS  API health")
        password = getpass.getpass(f"Mật khẩu demo của {args.username}: ")
        session = read_json(check("Đăng nhập", "/api/auth/login", method="POST",
                                  data={"username": args.username, "password": password}))
        del password
        token = session["access_token"]
        try:
            user = read_json(check("Danh tính", "/api/auth/me", token=token))
            if user.get("role") != "student" or user.get("username") != args.username:
                raise ValueError("Danh tính hoặc vai trò sinh viên không khớp")
            print("PASS  Đăng nhập và xác nhận vai trò sinh viên")
            for label, route in (
                ("Học phần", "/api/courses?page_size=5"),
                ("Phiên cá nhân", "/api/me/sessions"),
            ):
                result = read_json(check(label, route, token=token))
                if not isinstance(result.get("items"), list):
                    raise ValueError(f"{label}: thiếu danh sách items")
                print(f"PASS  {label}")
            check("Phân quyền", "/api/admin/users", expected=403, token=token)
            print("PASS  Sinh viên bị từ chối quyền quản trị")
        finally:
            check("Đăng xuất", "/api/auth/logout", method="POST", token=token)
        check("Phiên đã thu hồi", "/api/auth/me", expected=401, token=token)
        print("PASS  Phiên sau đăng xuất trả HTTP 401")
    except (URLError, TimeoutError, ValueError, KeyError) as error:
        raise SystemExit(f"FAIL  {error}") from None


if __name__ == "__main__":
    main()
