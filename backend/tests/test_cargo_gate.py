from fastapi.testclient import TestClient

from app.main import app

client = TestClient(app)


def test_cargo_gate_csqu3054383_passes_and_bad_digit_fails():
    r_ok = client.post(
        "/api/v1/cargo-gate/check",
        json={
            "container_no": "CSQU3054383",
            "container_type": "20FT",
            "cargo_weight_kg": 2600.0,
            "packing_weight_kg": 50.0,
            "tare_weight_kg": 2200.0,
            "weighbridge_slip_kg": 4850.0,
            "cargo_volume_cbm": 30.0,
        },
    )
    assert r_ok.status_code == 200
    assert r_ok.json()["decision"] == "RELEASE"

    r_bad = client.post(
        "/api/v1/cargo-gate/check",
        json={
            "container_no": "CSQU3054384",
            "container_type": "20FT",
            "cargo_weight_kg": 2600.0,
            "packing_weight_kg": 50.0,
            "tare_weight_kg": 2200.0,
            "weighbridge_slip_kg": 4850.0,
            "cargo_volume_cbm": 30.0,
        },
    )
    assert r_bad.status_code == 200
    assert r_bad.json()["decision"] == "HOLD"


def test_cargo_gate_overweight_slip_holds():
    r = client.post(
        "/api/v1/cargo-gate/check",
        json={
            "container_no": "CSQU3054383",
            "container_type": "20FT",
            "cargo_weight_kg": 2600.0,
            "packing_weight_kg": 50.0,
            "tare_weight_kg": 2200.0,
            "weighbridge_slip_kg": 5200.0,
            "cargo_volume_cbm": 30.0,
        },
    )
    assert r.status_code == 200
    assert r.json()["decision"] == "HOLD"
