import jwt
from starlette.responses import Response

from app.core.config import settings
from app.core.security import (
    clear_auth_cookie,
    create_access_token,
    decode_access_token,
    hash_password,
    set_auth_cookie,
    verify_password,
)


def test_hash_password_uses_argon2_and_verifies():
    hashed = hash_password("correct horse battery staple")

    assert hashed != "correct horse battery staple"
    assert hashed.startswith("$argon2")

    ok, new_hash = verify_password("correct horse battery staple", hashed)
    assert ok is True
    assert new_hash is None or isinstance(new_hash, str)

    assert verify_password("wrong password", hashed) == (False, None)


def test_access_token_roundtrip():
    token = create_access_token(42)

    assert decode_access_token(token) == 42
    assert decode_access_token("not-a-token") is None

    tampered = token[:-1] + ("A" if token[-1] != "A" else "B")
    assert decode_access_token(tampered) is None

    bogus_sub = jwt.encode(
        {"sub": "not-an-int"},
        settings.JWT_SECRET_KEY,
        algorithm=settings.JWT_ALGORITHM,
    )
    assert decode_access_token(bogus_sub) is None


def test_expired_token_is_rejected():
    expired = create_access_token(42, expires_minutes=-1)

    assert decode_access_token(expired) is None


def test_auth_cookie_attributes():
    response = Response()
    set_auth_cookie(response, "tok")
    cookie = response.headers["set-cookie"]

    assert "access_token=tok" in cookie
    assert "HttpOnly" in cookie
    assert "SameSite=lax" in cookie
    assert "Path=/" in cookie
    assert "Max-Age=604800" in cookie

    cleared = Response()
    clear_auth_cookie(cleared)
    clear_cookie = cleared.headers["set-cookie"]

    assert "access_token=" in clear_cookie
    assert "Max-Age=0" in clear_cookie
