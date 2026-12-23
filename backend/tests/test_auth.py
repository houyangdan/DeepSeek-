import pytest
from sqlalchemy import select

from app.core.security import create_access_token
from app.db.session import SessionLocal
from app.models import User
from tests.conftest import register_user

VALID_PAYLOAD = {
    "username": "Alice",
    "email": "alice@example.com",
    "password": "password123",
}


def test_register_success_sets_httponly_cookie_and_returns_user(client):
    response = client.post(
        "/api/auth/register",
        json={
            "username": "Alice",
            "email": "Alice@Example.com",
            "password": "password123",
        },
    )

    assert response.status_code == 201
    user = response.json()["user"]
    assert set(user.keys()) == {"id", "email", "username", "created_at"}
    assert user["email"] == "alice@example.com"
    assert user["username"] == "Alice"
    assert user["created_at"].endswith("Z")

    cookie = response.headers["set-cookie"]
    assert "access_token=" in cookie
    assert "HttpOnly" in cookie
    assert "SameSite=lax" in cookie
    assert "Path=/" in cookie

    me = client.get("/api/auth/me")
    assert me.status_code == 200
    assert me.json()["user"]["email"] == "alice@example.com"


def test_register_normalizes_and_hashes_password(client):
    response = client.post(
        "/api/auth/register",
        json={
            "username": " Alice ",
            "email": " Alice@Example.com ",
            "password": "password123",
        },
    )

    assert response.status_code == 201
    with SessionLocal() as db:
        user = db.scalar(select(User).where(User.email == "alice@example.com"))
        assert user is not None
        assert user.username == "Alice"
        assert user.password_hash != "password123"
        assert user.password_hash.startswith("$argon2")


def test_register_duplicate_email_case_insensitive(client):
    assert register_user(client, email="alice@example.com").status_code == 201

    duplicate = register_user(client, username="Bob", email="ALICE@example.com")

    assert duplicate.status_code == 409
    assert duplicate.json()["detail"] == {
        "code": "EMAIL_TAKEN",
        "message": "该邮箱已被注册",
    }


def test_register_duplicate_username_case_insensitive(client):
    assert register_user(client, username="Alice", email="alice@example.com").status_code == 201

    duplicate = register_user(client, username="alice", email="alice2@example.com")

    assert duplicate.status_code == 409
    assert duplicate.json()["detail"] == {
        "code": "USERNAME_TAKEN",
        "message": "该用户名已被使用",
    }

    chinese = register_user(client, username="小明", email="xiaoming@example.com")
    assert chinese.status_code == 201
    assert chinese.json()["user"]["username"] == "小明"


@pytest.mark.parametrize(
    "payload",
    [
        {**VALID_PAYLOAD, "email": "not-an-email"},
        {**VALID_PAYLOAD, "password": "1234567"},
        {**VALID_PAYLOAD, "password": "x" * 65},
        {**VALID_PAYLOAD, "username": "a"},
        {**VALID_PAYLOAD, "username": "a b"},
        {"email": "alice@example.com", "password": "password123"},
    ],
)
def test_register_validation_errors(client, payload):
    response = client.post("/api/auth/register", json=payload)

    assert response.status_code == 422
    assert response.json()["detail"] == {
        "code": "VALIDATION_ERROR",
        "message": "请求参数不合法",
    }


def test_login_success_and_failure(client):
    assert register_user(client).status_code == 201
    client.cookies.clear()

    wrong_password = client.post(
        "/api/auth/login",
        json={"email": "alice@example.com", "password": "wrongpass1"},
    )
    assert wrong_password.status_code == 401
    assert wrong_password.json()["detail"] == {
        "code": "INVALID_CREDENTIALS",
        "message": "邮箱或密码错误",
    }

    missing_email = client.post(
        "/api/auth/login",
        json={"email": "nobody@example.com", "password": "password123"},
    )
    assert missing_email.status_code == 401
    assert missing_email.json()["detail"] == {
        "code": "INVALID_CREDENTIALS",
        "message": "邮箱或密码错误",
    }

    success = client.post(
        "/api/auth/login",
        json={"email": " ALICE@example.com ", "password": "password123"},
    )
    assert success.status_code == 200
    assert success.json()["user"]["email"] == "alice@example.com"
    assert "set-cookie" in success.headers


def test_me_requires_valid_cookie(client):
    assert register_user(client).status_code == 201
    user_id = client.get("/api/auth/me").json()["user"]["id"]
    client.cookies.clear()

    no_cookie = client.get("/api/auth/me")
    assert no_cookie.status_code == 401
    assert no_cookie.json()["detail"] == {
        "code": "NOT_AUTHENTICATED",
        "message": "请先登录或登录已过期",
    }

    client.cookies.set("access_token", "forged-token")
    forged = client.get("/api/auth/me")
    assert forged.status_code == 401
    assert forged.json()["detail"]["code"] == "NOT_AUTHENTICATED"

    client.cookies.clear()
    client.cookies.set("access_token", create_access_token(user_id, expires_minutes=-1))
    expired = client.get("/api/auth/me")
    assert expired.status_code == 401
    assert expired.json()["detail"]["code"] == "NOT_AUTHENTICATED"


def test_logout_clears_cookie(client):
    assert register_user(client).status_code == 201

    response = client.post("/api/auth/logout")

    assert response.status_code == 204
    assert "Max-Age=0" in response.headers["set-cookie"]

    after = client.get("/api/auth/me")
    assert after.status_code == 401


def test_authenticate_user_verifies_dummy_hash_for_unknown_email(client, monkeypatch):
    from app.services import auth_service

    calls: list[tuple[str, str]] = []

    def fake_verify(password: str, password_hash: str) -> tuple[bool, str | None]:
        calls.append((password, password_hash))
        return False, None

    monkeypatch.setattr(auth_service, "verify_password", fake_verify)

    with SessionLocal() as db:
        result = auth_service.authenticate_user(
            db,
            email="missing@example.com",
            password="password123",
        )

    assert result is None
    assert len(calls) == 1
    assert calls[0][0] == "password123"
    assert calls[0][1].startswith("$argon2")
