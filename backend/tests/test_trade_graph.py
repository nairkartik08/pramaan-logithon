from datetime import date

from fastapi.testclient import TestClient

from app.database import init_db
from app.main import app
from app.services.trade_graph import (
    build_trade_graph,
    compare_market_routes,
    filter_active_rules,
    serialize_react_flow,
)

init_db()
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


def test_centralized_shared_graph_reuses_common_nodes():
    g = build_trade_graph(include_exporters=True)
    # One shared HS:52094200 node connected to both EXP-TIRUPUR-01 and EXP-SURAT-02
    assert "EXPORTER:EXP-TIRUPUR-01" in g.nodes
    assert "EXPORTER:EXP-SURAT-02" in g.nodes
    assert "EXPORTER:EXP-KOCHI-03" in g.nodes
    assert g.has_edge("EXPORTER:EXP-TIRUPUR-01", "HS:52094200")
    assert g.has_edge("EXPORTER:EXP-SURAT-02", "HS:52094200")
    # Shared regulation & destination nodes are not duplicated per exporter
    hs_nodes = [n for n in g.nodes if n == "HS:52094200"]
    assert len(hs_nodes) == 1
    assert "DEST:DE" in g.nodes and "DEST:AE" in g.nodes and "DEST:US" in g.nodes


def test_three_exporters_see_correct_relationships_and_isolation():
    # 1. EXP-TIRUPUR-01 (DTA, 61091000 -> DE)
    r1 = client.get(
        "/api/v1/marketroute/exporter-graph",
        params={"exporter_id": "EXP-TIRUPUR-01", "shipment_id": "SHP-TIRUPUR-101"},
    )
    assert r1.status_code == 200
    d1 = r1.json()
    node_ids_1 = {n["id"] for n in d1["nodes"]}
    assert "EXPORTER:EXP-TIRUPUR-01" in node_ids_1
    assert "SHIPMENT:SHP-TIRUPUR-101" in node_ids_1
    assert "EXPORTER:EXP-SURAT-02" not in node_ids_1
    assert "SHIPMENT:SHP-SURAT-201" not in node_ids_1
    assert any(r["scheme"] == "RoSCTL" for r in d1["meta"]["active_rules"])

    # 2. EXP-SURAT-02 (AA/EOU/SEZ, 52094200 -> US) -> gets Appendix 4RE (2.2%)
    r2 = client.get(
        "/api/v1/marketroute/exporter-graph",
        params={"exporter_id": "EXP-SURAT-02", "shipment_id": "SHP-SURAT-201"},
    )
    assert r2.status_code == 200
    d2 = r2.json()
    assert any("Appendix 4RE" in r["scheme"] and r["rate_pct"] == 2.2 for r in d2["meta"]["active_rules"])

    # 3. EXP-KOCHI-03 (DTA, 10063012 -> AE) -> gets Appendix 4R (0.9%)
    r3 = client.get(
        "/api/v1/marketroute/exporter-graph",
        params={"exporter_id": "EXP-KOCHI-03", "shipment_id": "SHP-KOCHI-301"},
    )
    assert r3.status_code == 200
    d3 = r3.json()
    assert any("Appendix 4R" in r["scheme"] and r["rate_pct"] == 0.9 for r in d3["meta"]["active_rules"])


def test_cross_exporter_shipment_access_forbidden_and_dynamic_update():
    # EXP-TIRUPUR-01 cannot access EXP-SURAT-02's private shipment
    forbidden = client.get(
        "/api/v1/marketroute/exporter-graph",
        params={"exporter_id": "EXP-TIRUPUR-01", "shipment_id": "SHP-SURAT-201"},
    )
    assert forbidden.status_code == 403

    # Exporter shipments list is strictly scoped
    shp_list = client.get("/api/v1/marketroute/exporters/EXP-KOCHI-03/shipments")
    assert shp_list.status_code == 200
    ids = {s["shipment_id"] for s in shp_list.json()["shipments"]}
    assert "SHP-KOCHI-301" in ids
    assert "SHP-TIRUPUR-101" not in ids

    # Dynamic HS/destination update on the same exporter dynamically updates graph view
    dyn = client.get(
        "/api/v1/marketroute/exporter-graph",
        params={
            "exporter_id": "EXP-TIRUPUR-01",
            "shipment_id": "SHP-TIRUPUR-101",
            "hs_code": "52094200",
            "dest_country": "AE",
            "shipment_date": "2026-10-15",
        },
    )
    assert dyn.status_code == 200
    dyn_data = dyn.json()
    dyn_nodes = {n["id"] for n in dyn_data["nodes"]}
    assert "HS:52094200" in dyn_nodes
    assert "DEST:AE" in dyn_nodes
    assert any("Appendix 4R" in r["scheme"] and r["rate_pct"] == 3.6 for r in dyn_data["meta"]["active_rules"])
