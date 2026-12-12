"""TradeGraph & MarketRoute deterministic NetworkX service."""

import json
from datetime import date
from pathlib import Path
from typing import Any, Dict, List, Optional

import networkx as nx
import yaml

from app.config import settings
from app.database import get_connection
from app.services.rodtep_data import load_rodtep_dataset, select_schedule
from app.services.rodtep_schedule import load_consolidated_schedule, lookup_consolidated_entry

DESTINATION_PROFILES: Dict[str, Dict[str, Any]] = {
    "DE": {
        "country_name": "Germany (EU)",
        "fta_status": "India-EU BTIA (under negotiation); GSP withdrawn for most textiles",
        "required_docs": ["Commercial Invoice", "Packing List", "Bill of Lading", "Certificate of Origin (Non-Preferential)"],
        "compliance_notes": "EU REACH & textile labeling (Regulation 1007/2011) apply.",
    },
    "AE": {
        "country_name": "United Arab Emirates",
        "fta_status": "India-UAE CEPA (Active — preferential tariff subject to Rules of Origin)",
        "required_docs": ["Commercial Invoice", "Packing List", "Bill of Lading", "CEPA Certificate of Origin"],
        "compliance_notes": "CEPA CoO issued by authorised Indian agencies (e.g., EIA/FIEO).",
    },
    "US": {
        "country_name": "United States",
        "fta_status": "MFN Tariff (No active India-US FTA)",
        "required_docs": ["Commercial Invoice", "Packing List", "Bill of Lading", "Importer Security Filing (ISF 10+2)"],
        "compliance_notes": "CBP country-of-origin marking & textile fiber content rules apply.",
    },
}


def _parse_date(val: Any) -> Optional[date]:
    if val is None:
        return None
    if isinstance(val, date):
        return val
    return date.fromisoformat(str(val))


def load_rules_seed() -> Dict[str, Any]:
    rules_path = settings.DATA_DIR / "rules_seed.yaml"
    return yaml.safe_load(rules_path.read_text(encoding="utf-8"))


def load_hs_master() -> List[Dict[str, Any]]:
    master_path = settings.DATA_DIR / "itc_hs_master.json"
    return json.loads(master_path.read_text(encoding="utf-8"))


def build_trade_graph(
    include_exporters: bool = False,
    db_path: Optional[Path] = None,
) -> nx.DiGraph:
    """Build ONE centralized shared NetworkX DiGraph of HS codes, rules, regulations, destinations, and optionally exporters/shipments."""
    g = nx.DiGraph()
    hs_master = load_hs_master()
    seed = load_rules_seed()

    for item in hs_master:
        hs_code = item["hs_code"]
        g.add_node(
            f"HS:{hs_code}",
            node_type="HSCode",
            label=f"HS {hs_code}",
            description=item["description"],
        )

    # Also register shared HS nodes from the RoDTEP starter dataset
    for rec in load_rodtep_dataset().get("records", []):
        hs_code = rec["hs_code"]
        if f"HS:{hs_code}" not in g:
            g.add_node(
                f"HS:{hs_code}",
                node_type="HSCode",
                label=f"HS {hs_code}",
                description=rec["product"],
            )

    for dest, profile in DESTINATION_PROFILES.items():
        g.add_node(
            f"DEST:{dest}",
            node_type="DestinationRule",
            label=profile["country_name"],
            fta_status=profile["fta_status"],
        )
        for doc_name in profile["required_docs"]:
            doc_id = f"DOC:{dest}:{doc_name}"
            g.add_node(doc_id, node_type="DocumentSpec", label=doc_name)
            g.add_edge(f"DEST:{dest}", doc_id, edge_type="REQUIRES_DOC", label="REQUIRES_DOC")

    for rule in seed.get("rules", []):
        rule_id = rule["rule_id"]
        scheme_node = f"SCHEME:{rule['scheme']}"
        rule_node = f"RULE:{rule_id}"
        notif_no = rule.get("notification_no", "")

        g.add_node(scheme_node, node_type="Scheme", label=rule["scheme"])
        g.add_node(
            rule_node,
            node_type="RateRule",
            label=f"{rule['scheme']} ({rule['code']})",
            rule_data=rule,
        )
        g.add_edge(rule_node, scheme_node, edge_type="ELIGIBLE_FOR", label="ELIGIBLE_FOR")

        if notif_no:
            reg_node = f"REG:{notif_no}"
            g.add_node(
                reg_node,
                node_type="Regulation",
                label=notif_no,
                source_url=rule.get("source_url", ""),
                verification_status=rule.get("verification_status", "verified"),
            )
            g.add_edge(rule_node, reg_node, edge_type="NOTIFIED_BY", label="NOTIFIED_BY")

        for hs_code in rule.get("hs_codes", []):
            hs_node = f"HS:{hs_code}"
            if hs_node not in g:
                g.add_node(hs_node, node_type="HSCode", label=f"HS {hs_code}", description="")
            g.add_edge(hs_node, rule_node, edge_type="ELIGIBLE_FOR", label="ELIGIBLE_FOR")

        for dest in rule.get("destinations", []):
            dest_node = f"DEST:{dest}"
            if dest_node in g:
                g.add_edge(rule_node, dest_node, edge_type="APPLIES_IN", label="APPLIES_IN")

        if rule.get("supersedes"):
            g.add_edge(
                rule_node,
                f"RULE:{rule['supersedes']}",
                edge_type="SUPERSEDES",
                label="SUPERSEDES",
            )

        for excl_code in rule.get("mutually_exclusive_with", []):
            g.add_edge(
                rule_node,
                f"CODE:{excl_code}",
                edge_type="EXCLUDES",
                label="EXCLUDES",
            )

    if include_exporters:
        conn = get_connection(db_path)
        try:
            exp_rows = conn.execute(
                "SELECT id, exporter_name, exporter_category, registered_hs_codes_json FROM exporters"
            ).fetchall()
            for row in exp_rows:
                exp_node = f"EXPORTER:{row['id']}"
                hs_codes = json.loads(row["registered_hs_codes_json"] or "[]")
                g.add_node(
                    exp_node,
                    node_type="Exporter",
                    label=row["exporter_name"],
                    exporter_id=row["id"],
                    exporter_category=row["exporter_category"],
                    registered_hs_codes=hs_codes,
                )
                for hs in hs_codes:
                    hs_node = f"HS:{hs}"
                    if hs_node not in g:
                        g.add_node(hs_node, node_type="HSCode", label=f"HS {hs}", description="")
                    g.add_edge(exp_node, hs_node, edge_type="REGISTERS_PRODUCT", label="REGISTERS_PRODUCT")

            shp_rows = conn.execute(
                "SELECT id, exporter_id, hs_code, destination_country, shipment_date, status FROM shipments"
            ).fetchall()
            for srow in shp_rows:
                shp_node = f"SHIPMENT:{srow['id']}"
                g.add_node(
                    shp_node,
                    node_type="Shipment",
                    label=srow["id"],
                    exporter_id=srow["exporter_id"],
                    hs_code=srow["hs_code"],
                    destination_country=srow["destination_country"],
                    shipment_date=srow["shipment_date"],
                    status=srow["status"],
                )
                if srow["exporter_id"]:
                    exp_node = f"EXPORTER:{srow['exporter_id']}"
                    if exp_node in g:
                        g.add_edge(exp_node, shp_node, edge_type="OWNS_SHIPMENT", label="OWNS_SHIPMENT")
                if srow["hs_code"]:
                    hs_node = f"HS:{srow['hs_code']}"
                    if hs_node not in g:
                        g.add_node(hs_node, node_type="HSCode", label=f"HS {srow['hs_code']}", description="")
                    g.add_edge(shp_node, hs_node, edge_type="HAS_HS_CODE", label="HAS_HS_CODE")
                if srow["destination_country"]:
                    dest_node = f"DEST:{srow['destination_country'].upper()}"
                    if dest_node in g:
                        g.add_edge(shp_node, dest_node, edge_type="SHIPS_TO", label="SHIPS_TO")
        finally:
            conn.close()

    return g


def filter_active_rules(
    confirmed_hs8: str,
    dest_country: str,
    shipment_date: date,
    exporter_category: Optional[str] = None,
) -> Dict[str, Any]:
    """Filter active vs. expired rules from the DB-backed active-rule repository using strict date & specificity matching."""
    from app.services.policy_repo import list_policies

    published_policies = list_policies(status="published")
    dest = dest_country.upper()
    active_rules: List[Dict[str, Any]] = []
    expired_rules: List[Dict[str, Any]] = []

    # Match exact or prefix HS codes, keeping the most specific match per scheme
    matched_by_scheme: Dict[str, List[Dict[str, Any]]] = {}
    for pol in published_policies:
        hs_prefix = str(pol.get("hs_prefix", ""))
        if not confirmed_hs8.startswith(hs_prefix):
            continue

        valid_from = _parse_date(pol.get("valid_from"))
        valid_to = _parse_date(pol.get("valid_to"))

        is_active = True
        if valid_from and shipment_date < valid_from:
            is_active = False
        if valid_to and shipment_date > valid_to:
            is_active = False

        citation = {
            "rule_id": pol["version_id"],
            "policy_id": pol["policy_id"],
            "rule_version": f"v{pol['version_number']}",
            "scheme": pol["scheme"],
            "code": pol["code"],
            "hs_prefix": hs_prefix,
            "specificity": len(hs_prefix),
            "rate_pct": float(pol.get("rate_pct", 0.0)),
            "cap_inr_per_unit": pol.get("cap_inr_per_unit"),
            "notification_no": pol.get("notification_no", ""),
            "source_url": pol.get("source_url", ""),
            "valid_from": valid_from.isoformat() if valid_from else None,
            "valid_to": valid_to.isoformat() if valid_to else None,
            "verification_status": pol.get("verification_status", "verified"),
        }

        if is_active:
            matched_by_scheme.setdefault(pol["scheme"], []).append(citation)
        else:
            expired_rules.append(citation)

    ambiguous_schemes: List[str] = []
    for scheme_name, candidates in matched_by_scheme.items():
        max_spec = max(c["specificity"] for c in candidates)
        most_specific = [c for c in candidates if c["specificity"] == max_spec]
        if len(most_specific) > 1:
            ambiguous_schemes.append(scheme_name)
        active_rules.extend(most_specific)

    # Include verified consolidated RoDTEP rule when exporter_category is supplied and not already in seed
    if exporter_category and not any(r["scheme"] == "RoDTEP" for r in active_rules + expired_rules):
        schedule_name = select_schedule(exporter_category)
        sched_data = load_consolidated_schedule()
        entry = lookup_consolidated_entry(confirmed_hs8, schedule_name, shipment_date, sched_data)
        if entry and not entry.get("deleted") and entry.get("rate_pct") is not None:
            valid_from = _parse_date(entry.get("effective_from"))
            valid_to = _parse_date(sched_data.get("extended_to", "2026-12-31"))
            is_active = True
            if valid_from and shipment_date < valid_from:
                is_active = False
            if valid_to and shipment_date > valid_to:
                is_active = False
            rodtep_citation = {
                "rule_id": f"RODTEP-{schedule_name.replace(' ', '')}-{confirmed_hs8}",
                "rule_version": "consolidated-2026",
                "scheme": f"RoDTEP ({schedule_name})",
                "code": "4RE" if schedule_name == "Appendix 4RE" else "4R",
                "rate_pct": entry["rate_pct"],
                "cap_inr_per_unit": entry.get("cap_inr_per_unit"),
                "notification_no": f"{entry.get('notification_no', '')} / Notification 41/2026-27",
                "source_url": "https://www.dgft.gov.in/",
                "valid_from": valid_from.isoformat() if valid_from else None,
                "valid_to": valid_to.isoformat() if valid_to else None,
                "verification_status": "verified",
            }
            if is_active:
                active_rules.append(rodtep_citation)
            else:
                expired_rules.append(rodtep_citation)

    return {
        "hs_code": confirmed_hs8,
        "dest_country": dest,
        "shipment_date": shipment_date.isoformat(),
        "rule_snapshot_id": "db-active-v1",
        "active_rules": active_rules,
        "expired_rules": expired_rules,
        "ambiguous_schemes": ambiguous_schemes,
    }


def serialize_react_flow(
    confirmed_hs8: str,
    dest_country: str,
    shipment_date: date,
    exporter_category: Optional[str] = None,
) -> Dict[str, Any]:
    """Serialize relevant TradeGraph subgraph into React Flow-compatible nodes and edges."""
    filtered = filter_active_rules(
        confirmed_hs8,
        dest_country,
        shipment_date,
        exporter_category=exporter_category or "DTA",
    )
    nodes: List[Dict[str, Any]] = [
        {
            "id": f"HS:{confirmed_hs8}",
            "type": "HSCode",
            "position": {"x": 50, "y": 150},
            "data": {"label": f"HS {confirmed_hs8}"},
        },
        {
            "id": f"DEST:{dest_country.upper()}",
            "type": "DestinationRule",
            "position": {"x": 550, "y": 150},
            "data": {"label": DESTINATION_PROFILES.get(dest_country.upper(), {}).get("country_name", dest_country)},
        },
    ]
    edges: List[Dict[str, Any]] = []

    for idx, rule in enumerate(filtered["active_rules"]):
        r_id = f"RULE:{rule['rule_id']}"
        nodes.append(
            {
                "id": r_id,
                "type": "RateRule",
                "position": {"x": 300, "y": 60 + idx * 110},
                "data": {
                    "label": f"{rule['scheme']} ({rule['code']})",
                    "rate_pct": rule["rate_pct"],
                    "notification_no": rule["notification_no"],
                },
            }
        )
        edges.append(
            {
                "id": f"e-{confirmed_hs8}-{rule['rule_id']}",
                "source": f"HS:{confirmed_hs8}",
                "target": r_id,
                "label": "ELIGIBLE_FOR",
            }
        )
        edges.append(
            {
                "id": f"e-{rule['rule_id']}-{dest_country.upper()}",
                "source": r_id,
                "target": f"DEST:{dest_country.upper()}",
                "label": "APPLIES_IN",
            }
        )

    return {"nodes": nodes, "edges": edges, "meta": filtered}


def compare_market_routes(
    confirmed_hs8: str,
    shipment_date: date,
    exporter_category: Optional[str] = None,
) -> Dict[str, Any]:
    """Compare factual destination requirements across DE, AE, and US without declaring a winner."""
    routes: List[Dict[str, Any]] = []
    for dest in ("DE", "AE", "US"):
        profile = DESTINATION_PROFILES[dest]
        filtered = filter_active_rules(
            confirmed_hs8,
            dest,
            shipment_date,
            exporter_category=exporter_category or "DTA",
        )
        routes.append(
            {
                "destination_country": dest,
                "country_name": profile["country_name"],
                "fta_status": profile["fta_status"],
                "required_documents": profile["required_docs"],
                "compliance_notes": profile["compliance_notes"],
                "active_schemes": filtered["active_rules"],
                "expired_schemes": filtered["expired_rules"],
            }
        )
    return {
        "hs_code": confirmed_hs8,
        "shipment_date": shipment_date.isoformat(),
        "routes": routes,
    }


def list_exporters(db_path: Optional[Path] = None) -> List[Dict[str, Any]]:
    conn = get_connection(db_path)
    try:
        rows = conn.execute(
            "SELECT id, exporter_name, exporter_category, registered_hs_codes_json FROM exporters ORDER BY id"
        ).fetchall()
        return [
            {
                "exporter_id": r["id"],
                "exporter_name": r["exporter_name"],
                "exporter_category": r["exporter_category"],
                "registered_hs_codes": json.loads(r["registered_hs_codes_json"] or "[]"),
            }
            for r in rows
        ]
    finally:
        conn.close()


def list_exporter_shipments(exporter_id: str, db_path: Optional[Path] = None) -> List[Dict[str, Any]]:
    """Return ONLY shipments belonging to the specified exporter_id."""
    conn = get_connection(db_path)
    try:
        exp = conn.execute("SELECT id FROM exporters WHERE id = ?", (exporter_id,)).fetchone()
        if not exp:
            raise KeyError(f"Exporter {exporter_id} not found")
        rows = conn.execute(
            """
            SELECT id, exporter_id, exporter_name, hs_code, destination_country, shipment_date, status, twin_json
            FROM shipments
            WHERE exporter_id = ?
            ORDER BY created_at DESC
            """,
            (exporter_id,),
        ).fetchall()
        return [
            {
                "shipment_id": r["id"],
                "exporter_id": r["exporter_id"],
                "exporter_name": r["exporter_name"],
                "hs_code": r["hs_code"],
                "destination_country": r["destination_country"],
                "shipment_date": r["shipment_date"],
                "status": r["status"],
            }
            for r in rows
        ]
    finally:
        conn.close()


def serialize_exporter_subgraph(
    exporter_id: str,
    shipment_id: Optional[str] = None,
    hs_code: Optional[str] = None,
    dest_country: Optional[str] = None,
    shipment_date: Optional[date] = None,
    db_path: Optional[Path] = None,
) -> Dict[str, Any]:
    """Extract a dynamic exporter- and shipment-scoped React Flow view from the single shared graph."""
    conn = get_connection(db_path)
    try:
        exp_row = conn.execute(
            "SELECT id, exporter_name, exporter_category, registered_hs_codes_json FROM exporters WHERE id = ?",
            (exporter_id,),
        ).fetchone()
        if not exp_row:
            raise KeyError(f"Exporter {exporter_id} not found")

        exporter_info = {
            "exporter_id": exp_row["id"],
            "exporter_name": exp_row["exporter_name"],
            "exporter_category": exp_row["exporter_category"],
            "registered_hs_codes": json.loads(exp_row["registered_hs_codes_json"] or "[]"),
        }

        shipment_info: Optional[Dict[str, Any]] = None
        if shipment_id:
            srow = conn.execute(
                "SELECT id, exporter_id, hs_code, destination_country, shipment_date, status FROM shipments WHERE id = ?",
                (shipment_id,),
            ).fetchone()
            if not srow:
                raise KeyError(f"Shipment {shipment_id} not found")
            if srow["exporter_id"] != exporter_id:
                raise PermissionError(
                    f"Access denied: shipment {shipment_id} does not belong to exporter {exporter_id}"
                )
            shipment_info = {
                "shipment_id": srow["id"],
                "exporter_id": srow["exporter_id"],
                "hs_code": srow["hs_code"],
                "destination_country": srow["destination_country"],
                "shipment_date": srow["shipment_date"],
                "status": srow["status"],
            }
    finally:
        conn.close()

    resolved_hs = (
        (hs_code or "").strip()
        or (shipment_info["hs_code"] if shipment_info and shipment_info.get("hs_code") else None)
        or (exporter_info["registered_hs_codes"][0] if exporter_info["registered_hs_codes"] else "61091000")
    )
    resolved_dest = (
        (dest_country or "").strip().upper()
        or (shipment_info["destination_country"].upper() if shipment_info and shipment_info.get("destination_country") else "DE")
    )
    resolved_date = (
        shipment_date
        or (_parse_date(shipment_info["shipment_date"]) if shipment_info and shipment_info.get("shipment_date") else None)
        or date.today()
    )

    shared_graph = build_trade_graph(include_exporters=True, db_path=db_path)
    filtered = filter_active_rules(
        confirmed_hs8=resolved_hs,
        dest_country=resolved_dest,
        shipment_date=resolved_date,
        exporter_category=exporter_info["exporter_category"],
    )

    dest_profile = DESTINATION_PROFILES.get(resolved_dest, {})
    nodes: List[Dict[str, Any]] = [
        {
            "id": f"EXPORTER:{exporter_id}",
            "type": "Exporter",
            "position": {"x": 20, "y": 70},
            "data": {
                "label": exporter_info["exporter_name"],
                "sublabel": f"{exporter_id} · {exporter_info['exporter_category']}",
                "exporter_id": exporter_id,
                "exporter_category": exporter_info["exporter_category"],
            },
        },
        {
            "id": f"HS:{resolved_hs}",
            "type": "HSCode",
            "position": {"x": 240, "y": 170},
            "data": {
                "label": f"HS {resolved_hs}",
                "sublabel": shared_graph.nodes.get(f"HS:{resolved_hs}", {}).get("description", ""),
            },
        },
        {
            "id": f"DEST:{resolved_dest}",
            "type": "DestinationRule",
            "position": {"x": 650, "y": 170},
            "data": {
                "label": dest_profile.get("country_name", resolved_dest),
                "sublabel": dest_profile.get("fta_status", ""),
            },
        },
    ]

    edges: List[Dict[str, Any]] = [
        {
            "id": f"e-{exporter_id}-hs-{resolved_hs}",
            "source": f"EXPORTER:{exporter_id}",
            "target": f"HS:{resolved_hs}",
            "label": "EXPORTS_PRODUCT",
        }
    ]

    if shipment_info:
        shp_id = shipment_info["shipment_id"]
        nodes.append(
            {
                "id": f"SHIPMENT:{shp_id}",
                "type": "Shipment",
                "position": {"x": 55, "y": 255},
                "data": {
                    "label": shp_id,
                    "sublabel": f"{resolved_hs} → {resolved_dest} ({resolved_date.isoformat()})",
                    "shipment_id": shp_id,
                },
            }
        )
        edges.append(
            {
                "id": f"e-{exporter_id}-shp-{shp_id}",
                "source": f"EXPORTER:{exporter_id}",
                "target": f"SHIPMENT:{shp_id}",
                "label": "OWNS_SHIPMENT",
            }
        )
        edges.append(
            {
                "id": f"e-shp-{shp_id}-hs-{resolved_hs}",
                "source": f"SHIPMENT:{shp_id}",
                "target": f"HS:{resolved_hs}",
                "label": "HAS_HS_CODE",
            }
        )

    for idx, rule in enumerate(filtered["active_rules"] + filtered["expired_rules"]):
        is_active = rule in filtered["active_rules"]
        r_id = f"RULE:{rule['rule_id']}"
        nodes.append(
            {
                "id": r_id,
                "type": "RateRule",
                "position": {"x": 430 + (idx % 2) * 55, "y": 30 + idx * 130},
                "data": {
                    "label": f"{rule['scheme']} ({rule['code']})",
                    "sublabel": f"{rule['rate_pct']}% · {rule['notification_no']}",
                    "rate_pct": rule["rate_pct"],
                    "notification_no": rule["notification_no"],
                    "verification_status": rule["verification_status"],
                    "status": "active" if is_active else "expired",
                    "rule_id": rule["rule_id"],
                },
            }
        )
        edges.append(
            {
                "id": f"e-{resolved_hs}-{rule['rule_id']}",
                "source": f"HS:{resolved_hs}",
                "target": r_id,
                "label": "ELIGIBLE_FOR" if is_active else "EXPIRED_FOR",
            }
        )
        edges.append(
            {
                "id": f"e-{rule['rule_id']}-{resolved_dest}",
                "source": r_id,
                "target": f"DEST:{resolved_dest}",
                "label": "APPLIES_IN",
            }
        )

    for idx, doc_name in enumerate(dest_profile.get("required_docs", [])):
        doc_id = f"DOC:{resolved_dest}:{doc_name}"
        nodes.append(
            {
                "id": doc_id,
                "type": "DocumentSpec",
                "position": {"x": 845 + (idx % 2) * 95, "y": 10 + idx * 115},
                "data": {"label": doc_name},
            }
        )
        edges.append(
            {
                "id": f"e-{resolved_dest}-{doc_name}",
                "source": f"DEST:{resolved_dest}",
                "target": doc_id,
                "label": "REQUIRES_DOC",
            }
        )

    shared_rule_nodes = sum(
        1 for _, d in shared_graph.nodes(data=True) if d.get("node_type") in ("RateRule", "Regulation", "HSCode", "DestinationRule", "DocumentSpec")
    )

    return {
        "nodes": nodes,
        "edges": edges,
        "meta": {
            **filtered,
            "exporter": exporter_info,
            "shipment": shipment_info,
            "shared_graph_stats": {
                "total_central_nodes": shared_graph.number_of_nodes(),
                "total_central_edges": shared_graph.number_of_edges(),
                "shared_policy_nodes": shared_rule_nodes,
            },
        },
    }
