"""Unit tests for Phase 1 config, DB helper, and health endpoints.

No live database password is required for these unit tests.
"""

from pathlib import Path

from fastapi.testclient import TestClient

from app import config as config_module
from app import database as db_module
from app import main as main_module

client = TestClient(main_module.app)


def test_root_returns_running() -> None:
    response = client.get("/")
    assert response.status_code == 200
    body = response.json()
    assert body["status"] == "running"
    assert "phase" in body


def test_health_returns_ok() -> None:
    response = client.get("/health")
    assert response.status_code == 200
    assert response.json() == {"status": "ok"}


def test_build_database_url_uses_url_create_and_psycopg() -> None:
    cfg = config_module.Settings(
        db_host="localhost",
        db_port=5432,
        db_name="twiggy_genie",
        db_user="postgres",
        db_password="p@ss:word/123",
    )
    url = config_module.build_database_url(cfg)
    assert url.drivername == "postgresql+psycopg"
    assert url.host == "localhost"
    assert url.port == 5432
    assert url.database == "twiggy_genie"
    assert url.username == "postgres"
    assert "p@ss:word/123" not in url.render_as_string(hide_password=True)


def test_check_db_connection_runs_select_1_and_current_database(monkeypatch) -> None:
    executed_sql: list[str] = []

    class FakeScalarResult:
        def __init__(self, value):
            self._value = value

        def scalar_one(self):
            return self._value

    class FakeConnection:
        def __enter__(self):
            return self

        def __exit__(self, *args):
            return False

        def execute(self, stmt):
            sql = str(stmt)
            executed_sql.append(sql)
            if sql == "SELECT 1":
                return FakeScalarResult(1)
            if sql == "SELECT current_database()":
                return FakeScalarResult("twiggy_genie")
            raise AssertionError(f"Unexpected SQL: {sql}")

    class FakeEngine:
        def connect(self):
            return FakeConnection()

    monkeypatch.setattr(db_module.settings, "db_password", "dummy_test_value")
    monkeypatch.setattr(db_module, "engine", FakeEngine())

    info = db_module.check_db_connection()
    assert executed_sql == ["SELECT 1", "SELECT current_database()"]
    assert info["select_1"] == 1
    assert info["database"] == "twiggy_genie"
    assert info["database_matches"] is True


def test_get_db_yields_and_closes_session(monkeypatch) -> None:
    state = {"closed": False}

    class FakeSession:
        def close(self):
            state["closed"] = True

    monkeypatch.setattr(db_module.settings, "db_password", "dummy_test_value")
    monkeypatch.setattr(db_module, "SessionLocal", lambda: FakeSession())

    gen = db_module.get_db()
    session = next(gen)
    assert isinstance(session, FakeSession)
    try:
        next(gen)
    except StopIteration:
        pass
    assert state["closed"] is True


def test_health_db_returns_ok_for_twiggy_genie(monkeypatch) -> None:
    monkeypatch.setattr(
        main_module,
        "check_db_connection",
        lambda: {"select_1": 1, "database": "twiggy_genie", "database_matches": True},
    )
    response = client.get("/health/db")
    assert response.status_code == 200
    assert response.json() == {"status": "ok", "select_1": 1, "database": "twiggy_genie"}


def test_health_db_returns_503_for_wrong_database_name(monkeypatch) -> None:
    monkeypatch.setattr(
        main_module,
        "check_db_connection",
        lambda: {"select_1": 1, "database": "other_db", "database_matches": False},
    )
    response = client.get("/health/db")
    assert response.status_code == 503
    assert "twiggy_genie" in response.json()["detail"]


def test_health_db_returns_503_when_not_configured(monkeypatch) -> None:
    def raise_missing():
        raise RuntimeError("DB_PASSWORD is not configured.")

    monkeypatch.setattr(main_module, "check_db_connection", raise_missing)
    response = client.get("/health/db")
    assert response.status_code == 503
    assert "DB_PASSWORD" in response.json()["detail"]


def test_env_example_contains_required_keys_without_real_secret() -> None:
    env_example = (Path(__file__).resolve().parent.parent / ".env.example").read_text(
        encoding="utf-8"
    )
    for expected in [
        "DB_HOST=localhost",
        "DB_PORT=5432",
        "DB_NAME=twiggy_genie",
        "DB_USER=postgres",
        "DB_PASSWORD=CHANGE_ME",
    ]:
        assert expected in env_example
