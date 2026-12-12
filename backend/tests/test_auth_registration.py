import sqlite3

import pytest
from fastapi.testclient import TestClient

from app.auth import verify_password
from app.config import settings
from app.database import get_connection
from app.main import app


@pytest.fixture
def auth_client(tmp_path, monkeypatch):
    monkeypatch.setattr(settings, "DATABASE_PATH", tmp_path / "registration.db")
    with TestClient(app) as client:
        yield client


def _registration_payload(**overrides):
    payload = {
        "full_name": "Asha Patel",
        "company_name": "Patel Exports",
        "email": "asha@example.com",
        "username": "asha-patel",
        "password": "secure-password-123",
        "confirm_password": "secure-password-123",
    }
    payload.update(overrides)
    return payload


def test_registration_persists_exporter_with_hashed_password_and_can_sign_in(
    auth_client,
):
    response = auth_client.post(
        "/api/v1/auth/register",
        json=_registration_payload(),
    )

    assert response.status_code == 201
    registered = response.json()
    assert registered["username"] == "asha-patel"
    assert registered["role"] == "Exporter"

    conn = get_connection()
    row = conn.execute(
        """
        SELECT full_name, company_name, email, password_hash, role
        FROM users WHERE username = ?
        """,
        ("asha-patel",),
    ).fetchone()
    conn.close()
    assert row["full_name"] == "Asha Patel"
    assert row["company_name"] == "Patel Exports"
    assert row["email"] == "asha@example.com"
    assert row["role"] == "Exporter"
    assert row["password_hash"] != "secure-password-123"
    assert verify_password("secure-password-123", row["password_hash"])

    login = auth_client.post(
        "/api/v1/auth/login",
        json={"username": "asha-patel", "password": "secure-password-123"},
    )
    assert login.status_code == 200
    identity = auth_client.get(
        "/api/v1/auth/me",
        headers={"Authorization": f"Bearer {login.json()['access_token']}"},
    )
    assert identity.status_code == 200
    assert identity.json()["role"] == "Exporter"


def test_registration_rejects_duplicate_username_and_email(auth_client):
    assert auth_client.post(
        "/api/v1/auth/register",
        json=_registration_payload(),
    ).status_code == 201

    duplicate_username = auth_client.post(
        "/api/v1/auth/register",
        json=_registration_payload(email="another@example.com"),
    )
    assert duplicate_username.status_code == 409
    assert duplicate_username.json()["detail"] == "Username is already registered."

    duplicate_email = auth_client.post(
        "/api/v1/auth/register",
        json=_registration_payload(username="another-user", email="ASHA@example.com"),
    )
    assert duplicate_email.status_code == 409
    assert duplicate_email.json()["detail"] == "Email address is already registered."


@pytest.mark.parametrize(
    "overrides",
    [
        {"full_name": "   "},
        {"company_name": ""},
        {"email": "not-an-email"},
        {"username": "ab"},
        {"password": "short", "confirm_password": "short"},
        {"confirm_password": "different-password"},
    ],
)
def test_registration_rejects_invalid_data(auth_client, overrides):
    response = auth_client.post(
        "/api/v1/auth/register",
        json=_registration_payload(**overrides),
    )
    assert response.status_code == 422


def test_registration_does_not_allow_self_assigned_reviewer_role(auth_client):
    response = auth_client.post(
        "/api/v1/auth/register",
        json=_registration_payload(role="Compliance Reviewer"),
    )
    assert response.status_code == 422

    conn = get_connection()
    row = conn.execute(
        "SELECT id FROM users WHERE username = ?",
        ("asha-patel",),
    ).fetchone()
    conn.close()
    assert row is None


def test_registration_migrates_existing_users_table_without_losing_accounts(tmp_path):
    legacy_db = tmp_path / "legacy-users.db"
    conn = sqlite3.connect(legacy_db)
    conn.execute(
        """
        CREATE TABLE users (
            id TEXT PRIMARY KEY,
            username TEXT NOT NULL UNIQUE,
            password_hash TEXT NOT NULL,
            role TEXT NOT NULL CHECK (role IN ('Exporter', 'Compliance Reviewer')),
            active INTEGER NOT NULL DEFAULT 1,
            created_at TEXT NOT NULL,
            updated_at TEXT NOT NULL
        )
        """
    )
    conn.execute(
        """
        INSERT INTO users (
            id, username, password_hash, role, active, created_at, updated_at
        ) VALUES ('legacy-id', 'legacy-user', 'existing-hash', 'Exporter', 1, 'now', 'now')
        """
    )
    conn.commit()
    conn.close()

    from app.database import init_db

    init_db(legacy_db)
    conn = sqlite3.connect(legacy_db)
    row = conn.execute(
        "SELECT id, username FROM users WHERE id = 'legacy-id'"
    ).fetchone()
    columns = {
        column[1] for column in conn.execute("PRAGMA table_info(users)").fetchall()
    }
    conn.close()
    assert row == ("legacy-id", "legacy-user")
    assert {"full_name", "company_name", "email"}.issubset(columns)
