from app.core.config import settings


def test_health_and_meta(client, monkeypatch):
    health = client.get("/api/health")
    assert health.status_code == 200
    assert health.json() == {"status": "ok"}

    meta = client.get("/api/meta")
    assert meta.status_code == 200
    assert meta.json() == {"llm_mode": "mock", "model": "deepseek-flash"}

    monkeypatch.setattr(settings, "DEEPSEEK_API_KEY", "sk-x")
    meta = client.get("/api/meta")
    assert meta.status_code == 200
    assert meta.json()["llm_mode"] == "deepseek"
    assert "sk-x" not in meta.text


def test_origin_guard_blocks_untrusted_post(client):
    payload = {"email": "nobody@example.com", "password": "password123"}

    blocked = client.post(
        "/api/auth/login",
        json=payload,
        headers={"Origin": "http://evil.example"},
    )
    assert blocked.status_code == 403
    assert blocked.json()["detail"]["code"] == "FORBIDDEN_ORIGIN"

    trusted = client.post(
        "/api/auth/login",
        json=payload,
        headers={"Origin": "http://localhost:5173"},
    )
    assert trusted.status_code == 401

    no_origin = client.post("/api/auth/login", json=payload)
    assert no_origin.status_code == 401


def test_cors_preflight_and_headers(client):
    preflight = client.options(
        "/api/auth/login",
        headers={
            "Origin": "http://localhost:5173",
            "Access-Control-Request-Method": "POST",
            "Access-Control-Request-Headers": "content-type",
        },
    )
    assert preflight.status_code == 200
    assert preflight.headers["access-control-allow-origin"] == "http://localhost:5173"
    assert preflight.headers["access-control-allow-credentials"] == "true"

    untrusted = client.options(
        "/api/auth/login",
        headers={
            "Origin": "http://evil.example",
            "Access-Control-Request-Method": "POST",
            "Access-Control-Request-Headers": "content-type",
        },
    )
    assert "access-control-allow-origin" not in untrusted.headers


def test_unknown_api_route_uses_error_envelope(client):
    response = client.get("/api/nope")

    assert response.status_code == 404
    detail = response.json()["detail"]
    assert isinstance(detail, dict)
    assert detail["code"] == "HTTP_ERROR"
    assert set(detail) == {"code", "message"}
