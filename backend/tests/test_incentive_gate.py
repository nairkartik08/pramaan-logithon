from fastapi.testclient import TestClient

from app.config import settings
from app.database import init_db
from app.main import app


def test_incentive_gate_leo_dates_2026_vs_2027(tmp_path, monkeypatch):
    db_file = tmp_path / "gate.db"
    monkeypatch.setattr(settings, "DATABASE_PATH", db_file)
    init_db(db_file)
    client = TestClient(app)
    for leo in ("2026-12-30", "2026-12-31"):
        r = client.post(
            "/api/v1/amendments/incentive-gate",
            json={
                "confirmed_hs8": "61091000",
                "dest_country": "DE",
                "leo_date": leo,
                "shipping_bill_claim_declared": True,
            },
        )
        assert r.status_code == 200
        body = r.json()
        assert body["decision"] == "PASS"
        assert any(s["scheme"] == "RoSCTL" for s in body["active_schemes"])

    # 2027-01-02: RoSCTL expired (valid_to = 2026-12-31)
    r_exp = client.post(
        "/api/v1/amendments/incentive-gate",
        json={
            "confirmed_hs8": "61091000",
            "dest_country": "DE",
            "leo_date": "2027-01-02",
            "shipping_bill_claim_declared": True,
        },
    )
    assert r_exp.status_code == 200
    assert not any(s["scheme"] == "RoSCTL" for s in r_exp.json()["active_schemes"])


def test_incentive_gate_undeclared_claim_blocks(tmp_path, monkeypatch):
    db_file = tmp_path / "gate2.db"
    monkeypatch.setattr(settings, "DATABASE_PATH", db_file)
    init_db(db_file)
    client = TestClient(app)
    r = client.post(
        "/api/v1/amendments/incentive-gate",
        json={
            "confirmed_hs8": "61091000",
            "dest_country": "DE",
            "leo_date": "2026-12-30",
            "shipping_bill_claim_declared": False,
        },
    )
    assert r.status_code == 200
    assert r.json()["decision"] == "HOLD"
