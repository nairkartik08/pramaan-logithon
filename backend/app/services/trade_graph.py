"""TradeGraph & MarketRoute deterministic NetworkX service."""

import json
from datetime import date
from typing import Any, Dict, List, Optional

import networkx as nx
import yaml

from app.config import settings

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


def build_trade_graph() -> nx.DiGraph:
    """Build deterministic NetworkX DiGraph from itc_hs_master.json and rules_seed.yaml."""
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

        g.add_node(scheme_node, node_type="Scheme", label=rule["scheme"])
        g.add_node(
            rule_node,
            node_type="RateRule",
            label=f"{rule['scheme']} ({rule['code']})",
            rule_data=rule,
        )
        g.add_edge(rule_node, scheme_node, edge_type="ELIGIBLE_FOR", label="ELIGIBLE_FOR")

        for hs_code in rule.get("hs_codes", []):
            hs_node = f"HS:{hs_code}"
            if hs_node in g:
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

    return g


def filter_active_rules(
    confirmed_hs8: str,
    dest_country: str,
    shipment_date: date,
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
) -> Dict[str, Any]:
    """Serialize relevant TradeGraph subgraph into React Flow-compatible nodes and edges."""
    filtered = filter_active_rules(confirmed_hs8, dest_country, shipment_date)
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
) -> Dict[str, Any]:
    """Compare factual destination requirements across DE, AE, and US without declaring a winner."""
    routes: List[Dict[str, Any]] = []
    for dest in ("DE", "AE", "US"):
        profile = DESTINATION_PROFILES[dest]
        filtered = filter_active_rules(confirmed_hs8, dest, shipment_date)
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
