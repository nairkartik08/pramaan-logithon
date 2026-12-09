from datetime import date

from fastapi.testclient import TestClient

from app.main import app
from app.services.trade_graph import (
    build_trade_graph,
    compare_market_routes,
    filter_active_rules,
    serialize_react_flow,
)

client = TestClient(app)


def test_build_trade_graph_nodes_and_edges():
    g = build_trade_graph()
    assert "HS:61091000" in g.nodes
    assert "DEST:DE" in g.nodes
    assert "RULE:ROSCTL-61091000-2026" in g.nodes


def test_active_vs_expired_date_filtering():
    active_2026 = filter_active_rules("61091000", "DE", date(2026, 12, 15))
    active_ids_2026 = {r["rule_id"] for r in active_2026["active_rules"]}
    assert "ROSCTL-61091000-2026" in active_ids_2026

    expired_2027 = filter_active_rules("61091000", "DE", date(2027, 1, 5))
    active_ids_2027 = {r["rule_id"] for r in expired_2027["active_rules"]}
    expired_ids_2027 = {r["rule_id"] for r in expired_2027["expired_rules"]}
    assert "ROSCTL-61091000-2026" not in active_ids_2027
    assert "ROSCTL-61091000-2026" in expired_ids_2027


def test_react_flow_serialization():
    payload = serialize_react_flow("61091000", "DE", date(2026, 12, 15))
    assert "nodes" in payload and "edges" in payload
    assert any(n["id"] == "HS:61091000" for n in payload["nodes"])
    assert any(e["label"] == "ELIGIBLE_FOR" for e in payload["edges"])


def test_marketroute_compare_de_ae_us():
    resp = client.get(
        "/api/v1/marketroute/compare",
        params={"hs_code": "61091000", "shipment_date": "2026-12-15"},
    )
    assert resp.status_code == 200
    body = resp.json()
    dests = [r["destination_country"] for r in body["routes"]]
    assert dests == ["DE", "AE", "US"]
    assert "winner" not in body
