import pytest

from app.config import settings
from app.database import init_db


@pytest.fixture(autouse=True)
def isolate_test_database(tmp_path, monkeypatch):
    """Ensure pytest never pollutes the live backend/pramaan.db."""
    db_file = tmp_path / "pytest_pramaan.db"
    uploads = tmp_path / "uploads"
    generated = tmp_path / "generated"
    uploads.mkdir(exist_ok=True)
    generated.mkdir(exist_ok=True)
    monkeypatch.setattr(settings, "DATABASE_PATH", db_file)
    monkeypatch.setattr(settings, "UPLOADS_DIR", uploads)
    monkeypatch.setattr(settings, "GENERATED_DIR", generated)
    monkeypatch.setattr(settings, "DEMO_CACHE", True)
    init_db(db_file)
