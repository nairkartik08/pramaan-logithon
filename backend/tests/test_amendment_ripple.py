from fastapi.testclient import TestClient

from app.config import settings
from app.database import init_db
from app.main import app
from app.parsers.eml_parser import parse_eml_amendment


def test_eml_parser_ignores_quoted_replies():
    eml = (
        b"From: buyer@example.com\r\n"
        b"Subject: Qty Amendment\r\n\r\n"
        b"Please ship 10,800 instead of 12,000.\r\n"
        b"On Mon, Dec 10, 2026 wrote:\r\n"
        b"> Please ship 12,000.\r\n"
    )
    parsed = parse_eml_amendment(eml)
    assert len(parsed["proposed_changes"]) == 1
    assert parsed["proposed_changes"][0]["new_value"] == 10800


def test_amendment_preview_and_apply(tmp_path, monkeypatch):
    db_file = tmp_path / "ripple.db"
    monkeypatch.setattr(settings, "DATABASE_PATH", db_file)
    init_db(db_file)
    client = TestClient(app)

    prev = client.post(
        "/api/v1/amendments/shipments/SHP-100/changes/preview",
        json={"old_qty": 12000, "new_qty": 10800, "units_per_carton": 24, "sent_documents": ["invoice"]},
    )
    assert prev.status_code == 200
    body = prev.json()
    assert body["new_cartons"] == 450
    assert body["new_invoice_value_cents"] == 4374000
    assert body["whole_cartons"] is True

    app_resp = client.post(f"/api/v1/amendments/changes/{body['change_id']}/apply")
    assert app_resp.status_code == 200
    assert app_resp.json()["status"] == "applied"
