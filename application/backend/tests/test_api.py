import os
import tempfile

# Configure isolated SQLite test DB before importing app modules
_tmp_db = tempfile.NamedTemporaryFile(suffix=".db", delete=False)
_tmp_db.close()
os.environ["POSTGRES_DB"] = ""
os.environ["DATABASE_URL"] = f"sqlite:///{_tmp_db.name}"
os.environ["SECRET_KEY"] = "test-secret-key-for-unit-tests"
os.environ["GATEWAY_KEY"] = "test-gateway-key-for-unit-tests"
os.environ["ENABLE_DOCS"] = "true"
os.environ["AUTO_SEED"] = "true"

from fastapi.testclient import TestClient  # noqa: E402

from app.core.security import hash_password  # noqa: E402
from app.database.connection import Base, SessionLocal, engine  # noqa: E402
from app.main import app  # noqa: E402
from app.models import Course  # noqa: E402
from app.seed import seed  # noqa: E402
from app.services.risk_engine import reset_runtime_windows  # noqa: E402


def _setup():
    if engine.url.get_backend_name() != "sqlite" or engine.url.database != _tmp_db.name:
        raise RuntimeError("Refusing to modify a non-test database")
    reset_runtime_windows()
    Base.metadata.drop_all(bind=engine)
    Base.metadata.create_all(bind=engine)
    with SessionLocal.begin() as db:
        seed(db, hash_password)


def test_swagger_bearer_security():
    schema = app.openapi()
    scheme = schema["components"]["securitySchemes"]["HTTPBearer"]
    assert scheme["scheme"] == "bearer"
    assert scheme["bearerFormat"] == "JWT"
    assert not schema["paths"]["/api/auth/login"]["post"].get("security")
    for path in ("/api/auth/me", "/api/courses", "/api/me/sessions", "/api/admin/events"):
        operation = schema["paths"][path]["get"]
        assert {"HTTPBearer": []} in operation["security"]
        assert all(p["name"].lower() != "authorization" for p in operation.get("parameters", []))


def test_health_and_auth_session_revocation():
    _setup()
    with TestClient(app) as client:
        assert client.get("/api/health").json() == {"status": "ok"}

        res = client.post("/api/auth/login", json={"username": "sv001", "password": "Student@123"})
        assert res.status_code == 200
        token = res.json()["access_token"]
        headers = {"Authorization": f"Bearer {token}"}

        me_res = client.get("/api/auth/me", headers=headers)
        assert me_res.status_code == 200
        assert me_res.json()["username"] == "sv001"

        assert client.post("/api/auth/logout", headers=headers).status_code == 200
        assert client.get("/api/auth/me", headers=headers).status_code == 401


def test_student_courses_and_bot_challenge_flow():
    _setup()
    with TestClient(app) as client:
        token = client.post("/api/auth/login", json={"username": "sv001", "password": "Student@123"}).json()["access_token"]
        headers = {"Authorization": f"Bearer {token}"}

        courses = client.get("/api/courses", headers=headers).json()
        assert courses["total"] >= 6

        # Register normal course (e.g. IT302 -> find one not already registered)
        target_id = next(c["id"] for c in courses["items"] if c["code"] == "IT302")
        reg = client.post(
            "/api/registrations",
            json={"course_id": target_id},
            headers={**headers, "X-Interaction-Telemetry": "human"},
        )
        assert reg.status_code == 201
        reg_id = reg.json()["id"]

        # Duplicate registration returns 409 CONFLICT
        dup = client.post(
            "/api/registrations",
            json={"course_id": target_id},
            headers={**headers, "X-Interaction-Telemetry": "human"},
        )
        assert dup.status_code == 409
        assert dup.json()["error"] == "CONFLICT"

        assert client.delete(f"/api/registrations/{reg_id}", headers=headers).status_code == 200

        # Simulate rapid bot burst without human interaction telemetry -> should hit 429 CHALLENGE_REQUIRED
        hit_challenge = False
        for _ in range(10):
            r = client.post(
                "/api/registrations",
                json={"course_id": target_id},
                headers={**headers, "X-Interaction-Telemetry": "bot"},
            )
            if r.status_code == 429 and r.json().get("error") == "CHALLENGE_REQUIRED":
                hit_challenge = True
                break
        assert hit_challenge

        # Verify challenge and retry
        assert client.post("/api/challenge/verify", json={"selected_ids": [1, 4]}, headers=headers).status_code == 200
        ok = client.post(
            "/api/registrations",
            json={"course_id": target_id},
            headers={**headers, "X-Challenge-Verified": "passed"},
        )
        assert ok.status_code == 201


def test_course_waitlist_is_fifo_and_promotes_first_student():
    _setup()
    with SessionLocal.begin() as db:
        course = db.query(Course).filter(Course.code == "IT302").one()
        # One open seat, then subsequent students must enter the queue.
        course.capacity = course.registered + 1

    with TestClient(app) as client:
        def login(username):
            token = client.post(
                "/api/auth/login", json={"username": username, "password": "Student@123"}
            ).json()["access_token"]
            return {"Authorization": f"Bearer {token}", "X-Interaction-Telemetry": "human"}

        first_headers = login("sv001")
        second_headers = login("sv002")
        third_headers = login("sv003")
        course_id = next(
            item["id"]
            for item in client.get("/api/courses", headers=first_headers).json()["items"]
            if item["code"] == "IT302"
        )
        first = client.post("/api/registrations", json={"course_id": course_id}, headers=first_headers)
        assert first.status_code == 201

        second = client.post("/api/registrations", json={"course_id": course_id}, headers=second_headers)
        third = client.post("/api/registrations", json={"course_id": course_id}, headers=third_headers)
        assert second.status_code == 202 and second.json()["position"] == 1
        assert third.status_code == 202 and third.json()["position"] == 2

        assert client.delete(f"/api/registrations/{first.json()['id']}", headers=first_headers).status_code == 200
        queue = client.get("/api/registrations/waitlist/me", headers=second_headers).json()["items"]
        assert queue == []
        enrolled = client.get("/api/registrations/me", headers=second_headers).json()["items"]
        assert any(item["course"]["id"] == course_id for item in enrolled)
        remaining = client.get("/api/registrations/waitlist/me", headers=third_headers).json()["items"]
        assert len(remaining) == 1 and remaining[0]["position"] == 1


def test_internal_events_and_admin_soc():
    _setup()
    with TestClient(app) as client:
        # Unauthorized internal call rejected
        bad = client.post(
            "/internal/events",
            json={
                "timestamp": "2026-12-16T10:00:00Z",
                "client_ip": "192.168.1.99",
                "method": "GET",
                "path": "/api/courses?q=' OR 1=1--",
                "status": 403,
                "action": "blocked",
                "rule_id": "942100",
                "rule_msg": "SQL Injection Attack Detected",
            },
        )
        assert bad.status_code == 401

        # Authorized internal event ingestion returns 202
        ok = client.post(
            "/internal/events",
            headers={"X-Gateway-Key": os.environ["GATEWAY_KEY"]},
            json={
                "timestamp": "2026-12-16T10:00:00Z",
                "client_ip": "192.168.1.99",
                "method": "GET",
                "path": "/api/courses?q=' OR 1=1--",
                "status": 403,
                "action": "blocked",
                "rule_id": "942100",
                "rule_msg": "SQL Injection Attack Detected",
                "user_agent": "sqlmap/1.7",
                "request_id": "req-sqli-1",
                "protocol": "HTTP/2",
            },
        )
        assert ok.status_code == 202
        ev_id = ok.json()["id"]

        admin_token = client.post("/api/auth/login", json={"username": "admin", "password": "Admin@123"}).json()["access_token"]
        admin_hdr = {"Authorization": f"Bearer {admin_token}"}

        detail = client.get(f"/api/admin/events/{ev_id}", headers=admin_hdr)
        assert detail.status_code == 200
        assert detail.json()["type"] == "sqli"
        assert detail.json()["protocol"] == "HTTP/2"
        assert detail.json()["request_id"] == "req-sqli-1"
        assert detail.json()["source"] == "gateway"

        stats = client.get("/api/admin/stats?range=24h", headers=admin_hdr)
        assert stats.status_code == 200
        assert stats.json()["blocked"] >= 1

        # Persist settings update
        put_res = client.put(
            "/api/admin/settings",
            headers=admin_hdr,
            json={
                "rate_limit_per_minute": 45,
                "risk_threshold_delay": 45,
                "risk_threshold_challenge": 70,
                "risk_threshold_block": 90,
                "mode": "blocking",
            },
        )
        assert put_res.status_code == 200
        assert client.get("/api/admin/settings", headers=admin_hdr).json()["rate_limit_per_minute"] == 45


def test_student_recovery_and_permissions():
    _setup()
    with TestClient(app) as client:
        def login(name, password):
            r = client.post("/api/auth/login", json={"username": name, "password": password})
            assert r.status_code == 200
            return {"Authorization": "Bearer " + r.json()["access_token"]}, r.json()["user"]["id"]

        student, uid = login("sv001", "Student@123")
        admin, aid = login("admin", "Admin@123")
        path = f"/api/admin/students/{uid}"
        assert client.delete(path + "/sessions", headers=student).status_code == 403
        assert client.delete(f"/api/admin/students/{aid}/sessions", headers=admin).status_code == 404
        profile = {"full_name": "Sinh viên A", "email": "test@example.org"}
        assert client.patch("/api/me/profile", headers=student, json=profile).status_code == 200
        assert client.get("/api/me/profile", headers=student).json()["email"] == profile["email"]
        assert client.patch("/api/me/profile", headers=student, json={**profile, "role": "admin"}).status_code == 400
        data = {"current_password": "wrong", "new_password": "New-Password-123"}
        assert client.post("/api/me/password", headers=student, json=data).status_code == 400
        data["current_password"] = "Student@123"
        assert client.post("/api/me/password", headers=student, json=data).status_code == 200
        assert client.get("/api/auth/me", headers=student).status_code == 401
        student, _ = login("sv001", data["new_password"])
        assert client.put(path + "/username", headers=admin, json={"username":"sv002"}).status_code == 409
        assert client.put(path + "/username", headers=admin, json={"username":"svtest"}).status_code == 200
        assert client.get("/api/auth/me", headers=student).status_code == 401
        student, _ = login("svtest", data["new_password"])
        assert client.delete(path + "/sessions", headers=admin).status_code == 200
        assert client.get("/api/auth/me", headers=student).status_code == 401
        assert client.post(path + "/password", headers=admin, json={"new_password":"Test-Password-123"}).status_code == 200
        student, _ = login("svtest", "Test-Password-123")
        reg = client.get(path, headers=admin).json()["registrations"][0]
        assert client.delete(path + f"/registrations/{reg['id']}", headers=admin).status_code == 200
        assert client.delete(path + f"/registrations/{reg['id']}", headers=admin).status_code == 404
        for state in [False, True]:
            assert client.patch(path, headers=admin, json={"is_active":state}).status_code == 200
        assert client.get("/api/auth/me", headers=student).status_code == 401


def test_soc_permissions_and_session_revocation():
    _setup()
    with TestClient(app) as c:
        def login(name, password):
            result = c.post("/api/auth/login", json={"username":name,"password":password})
            assert result.status_code == 200
            return {"Authorization":"Bearer " + result.json()["access_token"]}

        admin = login("admin", "Admin@123")
        users = "/api/admin/users"
        me = c.get("/api/auth/me", headers=admin).json()["id"]
        created = {}
        for role in ("student", "mod", "admin"):
            payload = {"username": "test_"+role, "password":"Example-123", "full_name":"Test User", "role":role}
            result = c.post(users, headers=admin, json=payload)
            assert result.status_code == 201 and "password_hash" not in result.json()
            created[role] = result.json()["id"]
        assert c.post("/api/auth/register", json={**payload,"username":"other"}).status_code == 400
        mod = login("test_mod","Example-123")
        sv = login("test_student","Example-123")
        uid = created["student"]
        for hdr in (mod, sv):
            assert c.get(users, headers=hdr).status_code == 403
            assert c.post(users, headers=hdr, json=payload).status_code == 403
            assert c.patch(f"{users}/{uid}/role", headers=hdr, json={"role":"admin"}).status_code == 403
        assert c.get("/api/admin/stats", headers=sv).status_code == 403
        assert c.get("/api/admin/events", headers=mod).status_code == 200
        assert c.get("/api/admin/settings", headers=mod).status_code == 200
        assert c.get("/api/courses", headers=mod).status_code == 403
        assert c.get("/api/courses", headers=sv).status_code == 200
        change = {"current_password":"Example-123", "new_password":"Other-password"}
        assert c.post("/api/me/password", headers=mod, json=change).status_code == 403
        reset = {"new_password":"Password-new"}
        for target in (me, created["mod"], created["admin"]):
            assert c.post(f"{users}/{target}/password", headers=mod, json=reset).status_code == 403
            assert c.post(f"/api/admin/students/{target}/password", headers=mod, json=reset).status_code == 404
        assert c.post(f"/api/admin/students/{uid}/password", headers=mod, json=reset).status_code == 200
        sv = login("test_student",reset["new_password"])
        assert c.patch(f"{users}/{me}/role", headers=admin, json={"role":"student"}).status_code == 400
        assert c.patch(f"{users}/{uid}/role", headers=admin, json={"role":"mod"}).status_code == 400
        assert c.patch(f"{users}/{uid}/role", headers=admin, json={"role":"mod","new_password":"Promoted-123"}).status_code == 200
        assert c.get("/api/auth/me",headers=sv).status_code == 401
        promoted = login("test_student","Promoted-123")
        assert c.get("/api/admin/events", headers=promoted).status_code == 200
        assert c.patch(f"{users}/{uid}/role",headers=admin,json={"role":"student"}).status_code == 200
        assert c.get("/api/admin/events",headers=promoted).status_code == 401
        assert c.post(f"{users}/{created['mod']}/password", headers=admin, json=reset).status_code == 200
        assert c.get("/api/auth/me",headers=mod).status_code == 401
        assert c.post("/api/me/password", headers=admin, json=change).status_code == 400
        change["current_password"] = "Admin@123"
        assert c.post("/api/me/password", headers=admin, json=change).status_code == 200
        assert c.get(users, headers=admin).status_code == 401
        assert c.get(users, headers=login("admin","Other-password")).status_code == 200
