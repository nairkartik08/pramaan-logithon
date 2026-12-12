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


def test_destination_category_historical_lineage_and_selected_scheme_conflicts(tmp_path):
    from app.services.policy_repo import create_policy_draft, publish_policy, seed_policies_if_empty, verify_policy_source

    db = tmp_path / "tg_test.db"
    init_db(db)
    seed_policies_if_empty(db)

    # Create, verify, and publish a destination- & category-scoped policy (AE only, DTA only)
    draft_v1 = create_policy_draft(
        policy_name="RoDTEP 84191110 Custom",
        scheme="RoDTEP",
        code="4R",
        hs_prefix="84191110",
        rate_pct=1.6,
        cap_inr_per_unit=100.0,
        valid_from="2025-01-01",
        valid_to="2026-12-31",
        notification_no="DGFT-99/2025",
        notification_date="2025-01-01",
        source_url="https://www.dgft.gov.in/CP/?opt=rodtep",
        destinations=["AE"],
        exporter_categories=["DTA"],
        db_path=db,
    )
    verify_policy_source(
        draft_v1["version_id"],
        actor="reviewer_1",
        source_document="DGFT_99_2025.pdf",
        reviewer_attestation="Verified against official DGFT notification 99/2025.",
        db_path=db,
    )
    publish_policy(draft_v1["version_id"], actor="reviewer_1", db_path=db)

    # Publish v2 to supersede v1 for historical lineage
    draft_v2 = create_policy_draft(
        policy_name="RoDTEP 84191110 Custom v2",
        scheme="RoDTEP",
        code="4R",
        hs_prefix="84191110",
        rate_pct=1.8,
        cap_inr_per_unit=110.0,
        valid_from="2026-01-01",
        valid_to="2026-12-31",
        notification_no="DGFT-12/2026",
        notification_date="2026-01-01",
        source_url="https://www.dgft.gov.in/CP/?opt=rodtep",
        destinations=["AE"],
        exporter_categories=["DTA"],
        db_path=db,
    )
    verify_policy_source(
        draft_v2["version_id"],
        actor="reviewer_1",
        source_document="DGFT_12_2026.pdf",
        reviewer_attestation="Verified against official DGFT notification 12/2026.",
        db_path=db,
    )
    publish_policy(draft_v2["version_id"], actor="reviewer_1", db_path=db)

    # Graph preserves both v2 and superseded v1 with SUPERSEDES edge
    g = build_trade_graph(db_path=db)
    assert f"RULE:{draft_v2['version_id']}" in g.nodes
    assert f"RULE:{draft_v1['version_id']}" in g.nodes

    # Destination filtering: US excludes AE-only policy
    us_res = filter_active_rules("84191110", "US", date(2026, 6, 1), exporter_category="DTA", db_path=db)
    assert any("outside allowed destinations" in r.get("exclusion_reason", "") for r in us_res["excluded_rules"])

    # Category filtering: EOU excludes DTA-only policy
    eou_res = filter_active_rules("84191110", "AE", date(2026, 6, 1), exporter_category="EOU", db_path=db)
    assert any("not eligible" in r.get("exclusion_reason", "") for r in eou_res["excluded_rules"])

    # No duplicate active RoDTEP rules for same HS8
    ae_dta = filter_active_rules("84191110", "AE", date(2026, 6, 1), exporter_category="DTA", db_path=db)
    active_rodtep = [r for r in ae_dta["active_rules"] if r["scheme"].startswith("RoDTEP")]
    assert len(active_rodtep) == 1

    # Selected schemes conflict detection (RoSCTL + Special AA on 61091000)
    conflict_res = filter_active_rules(
        "61091000",
        "DE",
        date(2026, 6, 1),
        exporter_category="DTA",
        selected_schemes=["RoSCTL", "Advance Authorisation"],
        db_path=db,
    )
    assert len(conflict_res["conflicting_pairs"]) >= 1
    assert all(not ev["applicable"] for ev in conflict_res["selected_scheme_evaluations"])

    # API forwards exporter_category
    api_resp = client.get(
        "/api/v1/marketroute/graph",
        params={"hs_code": "52094200", "dest_country": "US", "shipment_date": "2026-08-10", "exporter_category": "EOU"},
    )
    assert api_resp.status_code == 200
    assert any("Appendix 4RE" in r["scheme"] for r in api_resp.json()["meta"]["active_rules"])


def test_destination_policy_multi_country_hs_specific_origin_and_dates(tmp_path):
    from app.services.destination_rules import create_destination_rule, evaluate_destination_policy

    db = tmp_path / "dest_test.db"
    init_db(db)

    # Multi-country support (AU, GB) & HS-specific filtering (61 vs 84)
    au_61 = evaluate_destination_policy("61091000", "AU", date(2026, 6, 1), origin_country="IN", origin_country_verified=True, db_path=db)
    assert au_61["fta_status"] == "India-Australia ECTA"
    assert au_61["fta_eligible"] is True
    assert au_61["rules_of_origin"]["criteria"] == "CTSH + RVC 35%"
    assert au_61["status"] == "NEEDS_REVIEW"  # dev seed is unverified

    # Unverified origin blocks preferential FTA benefit
    au_unverified_orig = evaluate_destination_policy("61091000", "AU", date(2026, 6, 1), origin_country="IN", origin_country_verified=False, db_path=db)
    assert au_unverified_orig["fta_eligible"] is False
    assert au_unverified_orig["rules_of_origin"]["status"] == "ORIGIN_UNVERIFIED"

    # Missing HS-specific rule (e.g. 84191110 -> AU) returns NEEDS_REVIEW without generic fallback
    au_84 = evaluate_destination_policy("84191110", "AU", date(2026, 6, 1), origin_country="IN", origin_country_verified=True, db_path=db)
    assert au_84["status"] == "NEEDS_REVIEW"
    assert au_84["required_documents"] == []

    # Verified date-scoped destination rule returns VERIFIED within window and NEEDS_REVIEW after expiry
    create_destination_rule(
        hs_prefix="84191110",
        product_category="Water Heaters",
        destination_country="SG",
        effective_from="2025-01-01",
        effective_to="2026-06-30",
        required_certifications=["Singapore PUB Safety Mark"],
        trade_agreement="ASEAN-India AIFTA",
        rules_of_origin={"supported": True, "criteria": "RVC 35% + CTSH", "requires_origin_verified": True},
        source_url="https://www.enterprisesg.gov.sg/",
        document_reference="AIFTA PSR Ch. 84",
        verification_status="verified",
        db_path=db,
    )
    sg_ok = evaluate_destination_policy("84191110", "SG", date(2026, 5, 1), origin_country="IN", origin_country_verified=True, db_path=db)
    assert sg_ok["status"] == "VERIFIED"
    assert sg_ok["fta_eligible"] is True
    assert "Singapore PUB Safety Mark" in sg_ok["required_documents"]

    sg_exp = evaluate_destination_policy("84191110", "SG", date(2026, 8, 1), origin_country="IN", origin_country_verified=True, db_path=db)
    assert sg_exp["status"] == "NEEDS_REVIEW"
    assert len(sg_exp["expired_rules"]) == 1
