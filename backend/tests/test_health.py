from fastapi.testclient import TestClient

from app import __version__
from app.main import create_app


def test_health_returns_ok():
    client = TestClient(create_app())
    response = client.get("/health")
    assert response.status_code == 200
    assert response.json() == {"status": "ok", "version": __version__}


def test_cors_allows_configured_origin(monkeypatch):
    monkeypatch.setenv("CORS_ORIGINS", "https://example.test")
    client = TestClient(create_app())
    response = client.get("/health", headers={"Origin": "https://example.test"})
    assert response.headers["access-control-allow-origin"] == "https://example.test"


def test_cors_rejects_other_origin(monkeypatch):
    monkeypatch.setenv("CORS_ORIGINS", "https://example.test")
    client = TestClient(create_app())
    response = client.get("/health", headers={"Origin": "https://evil.test"})
    assert "access-control-allow-origin" not in response.headers
