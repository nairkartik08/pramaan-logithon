from app.database import get_connection, init_db
from app.services.repository_service import (
    apply_historical_baseline,
    get_historical_references,
    search_repository,
)
from app.services.truth_ledger import ingest_document_claims


def test_repository_search_and_empty_state(tmp_path):
    db = tmp_path / "repo.db"
    init_db(db)

    # Empty state
    empty = search_repository(query="NONEXISTENT", db_path=db)
    assert empty["count"] == 0
    assert empty["results"] == []

    # Add document
    ingest_document_claims(
        shipment_id="SHP-REPO-1",
        doc_type="invoice",
        claims_input=[{"field": "price", "value": "340", "unit": "INR"}],
        db_path=db,
    )
    found = search_repository(query="SHP-REPO-1", doc_type="invoice", db_path=db)
    assert found["count"] == 1
    assert found["results"][0]["shipment_id"] == "SHP-REPO-1"


def test_historical_baseline_and_apply(tmp_path):
    db = tmp_path / "hist.db"
    init_db(db)

    conn = get_connection(db)
    for sid, wt in (("SHP-H1", 180.0), ("SHP-H2", 180.0)):
        conn.execute(
            """
            INSERT INTO shipments (
                id, exporter_name, hs_code, hs_confirmed, origin_country, destination_country,
                fob_value_inr, net_weight_kg, shipment_date, status, twin_json, created_at, updated_at
            ) VALUES (?, 'Alpha', '61091000', 1, 'IN', 'DE', 100000, ?, '2026-12-01', 'approved', '{"quantity": 1000}', '2026-12-01', '2026-12-01')
            """,
            (sid, wt),
        )
    conn.commit()
    conn.close()

    hist = get_historical_references("61091000", current_unit_weight_g=195, db_path=db)
    assert hist["baseline_status"] == "READY"
    assert hist["avg_unit_weight_g"] == 180
    assert hist["weight_delta_g"] == 15

    ingest_document_claims("SHP-H1", "accepted_po", [{"field": "price", "value": "340", "unit": "INR"}], db_path=db)
    res = apply_historical_baseline("SHP-TARGET", "SHP-H1", ["price"], actor="qa", db_path=db)
    assert res["applied"] == ["price"]
