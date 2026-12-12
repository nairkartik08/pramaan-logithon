"""TradeGraph & MarketRoute deterministic NetworkX service."""

import json
from datetime import date
from pathlib import Path
from typing import Any, Dict, List, Optional

import networkx as nx
import yaml

from app.config import settings
from app.database import get_connection
from app.services.destination_rules import (
    COUNTRY_NAMES,
    evaluate_destination_policy,
    list_destination_rules,
)
from app.services.policy_repo import list_policies
from app.services.rodtep_data import load_rodtep_dataset, normalize_exporter_category, select_schedule
from app.services.rodtep_schedule import load_consolidated_schedule, lookup_consolidated_entry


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

    dest_rules = list_destination_rules(db_path=db_path)
    for d_rule in dest_rules:
        dest = d_rule["destination_country"].upper()
        dest_node = f"DEST:{dest}"
        if dest_node not in g:
            g.add_node(
                dest_node,
                node_type="DestinationRule",
                label=COUNTRY_NAMES.get(dest, dest),
                fta_status=d_rule.get("trade_agreement", "MFN"),
            )
        for doc_name in d_rule.get("required_certifications", []):
            doc_id = f"DOC:{dest}:{doc_name}"
            g.add_node(doc_id, node_type="DocumentSpec", label=doc_name)
            g.add_edge(dest_node, doc_id, edge_type="REQUIRES_DOC", label="REQUIRES_DOC")

    for pol in list_policies(db_path=db_path):
        if pol.get("status") not in ("published", "superseded"):
            continue
        version_id = pol["version_id"]
        scheme_node = f"SCHEME:{pol['scheme']}"
        rule_node = f"RULE:{version_id}"
        notif_no = pol.get("notification_no", "")

        g.add_node(scheme_node, node_type="Scheme", label=pol["scheme"])
        g.add_node(
            rule_node,
            node_type="RateRule",
            label=f"{pol['scheme']} ({pol['code']})",
            status=pol.get("status"),
            version_number=pol.get("version_number", 1),
            rule_data=pol,
        )
        g.add_edge(rule_node, scheme_node, edge_type="ELIGIBLE_FOR", label="ELIGIBLE_FOR")

        if notif_no:
            reg_node = f"REG:{notif_no}"
            g.add_node(
                reg_node,
                node_type="Regulation",
                label=notif_no,
                source_url=pol.get("source_url", ""),
                verification_status=pol.get("verification_status", "unverified"),
            )
            g.add_edge(rule_node, reg_node, edge_type="NOTIFIED_BY", label="NOTIFIED_BY")

        hs_prefix = str(pol.get("hs_prefix", ""))
        if hs_prefix:
            hs_node = f"HS:{hs_prefix}"
            if hs_node not in g:
                g.add_node(hs_node, node_type="HSCode", label=f"HS {hs_prefix}", description="")
            g.add_edge(hs_node, rule_node, edge_type="ELIGIBLE_FOR", label="ELIGIBLE_FOR")

        pol_destinations = pol.get("destinations") or list(COUNTRY_NAMES.keys())
        for dest in pol_destinations:
            dest_node = f"DEST:{str(dest).upper()}"
            if dest_node in g:
                g.add_edge(rule_node, dest_node, edge_type="APPLIES_IN", label="APPLIES_IN")

        if pol.get("supersedes_version_id"):
            g.add_edge(
                rule_node,
                f"RULE:{pol['supersedes_version_id']}",
                edge_type="SUPERSEDES",
                label="SUPERSEDES",
            )

        for excl_code in pol.get("mutually_exclusive_codes", []):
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


def _category_matches(
    policy_categories: List[str],
    exporter_category: Optional[str],
) -> bool:
    if not policy_categories or not exporter_category:
        return True
    norm_exp = normalize_exporter_category(exporter_category).lower()
    raw_exp = exporter_category.strip().lower()
    for cat in policy_categories:
        c_low = str(cat).strip().lower()
        c_norm = normalize_exporter_category(str(cat)).lower()
        if c_low == raw_exp or c_norm == norm_exp:
            return True
    return False


def _scheme_matches_query(rule: Dict[str, Any], selected_name: str) -> bool:
    q = selected_name.strip().lower()
    if not q:
        return False
    scheme = str(rule.get("scheme", "")).lower()
    code = str(rule.get("code", "")).lower()
    if q == code or q == scheme:
        return True
    if q in ("rodtep", "4r", "4re") and "rodtep" in scheme:
        return True
    if q in ("rosctl",) and "rosctl" in scheme:
        return True
    if q in ("duty drawback", "air drawback", "dbk", "air duty drawback") and "drawback" in scheme:
        return True
    if q in ("advance authorisation", "advance authorization", "aa", "special aa") and "advance authorisation" in scheme:
        return True
    return q in scheme


def filter_active_rules(
    confirmed_hs8: str,
    dest_country: str,
    shipment_date: date,
    exporter_category: Optional[str] = None,
    origin_country: Optional[str] = None,
    selected_schemes: Optional[List[str]] = None,
    db_path: Optional[Path] = None,
) -> Dict[str, Any]:
    """Filter active vs. expired/superseded/excluded rules using destination, category, date, and specificity."""
    all_policies = list_policies(db_path=db_path)
    dest = (dest_country or "").strip().upper()
    origin = (origin_country or "IN").strip().upper()
    norm_cat = normalize_exporter_category(exporter_category) if exporter_category else None

    active_rules: List[Dict[str, Any]] = []
    expired_rules: List[Dict[str, Any]] = []
    superseded_rules: List[Dict[str, Any]] = []
    excluded_rules: List[Dict[str, Any]] = []

    matched_by_scheme: Dict[str, List[Dict[str, Any]]] = {}
    for pol in all_policies:
        if pol.get("status") not in ("published", "superseded"):
            continue
        hs_prefix = str(pol.get("hs_prefix", ""))
        if not confirmed_hs8.startswith(hs_prefix):
            continue

        valid_from = _parse_date(pol.get("valid_from"))
        valid_to = _parse_date(pol.get("valid_to"))
        pol_destinations = [str(d).upper() for d in (pol.get("destinations") or [])]
        pol_categories = [str(c) for c in (pol.get("exporter_categories") or [])]
        excl_codes = [str(c) for c in (pol.get("mutually_exclusive_codes") or [])]

        citation: Dict[str, Any] = {
            "rule_id": pol["version_id"],
            "policy_id": pol["policy_id"],
            "rule_version": f"v{pol['version_number']}",
            "version_number": int(pol.get("version_number", 1)),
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
            "verification_status": pol.get("verification_status", "unverified"),
            "destinations": pol_destinations,
            "exporter_categories": pol_categories,
            "mutually_exclusive_with": excl_codes,
            "supersedes_version_id": pol.get("supersedes_version_id"),
            "status": pol.get("status"),
        }

        if pol.get("status") == "superseded":
            citation["exclusion_reason"] = f"Superseded policy version (v{pol.get('version_number', 1)})."
            superseded_rules.append(citation)
            continue

        if pol_destinations and dest and dest not in pol_destinations:
            citation["exclusion_reason"] = f"Destination {dest} is outside allowed destinations {pol_destinations}."
            excluded_rules.append(citation)
            continue

        if not _category_matches(pol_categories, exporter_category):
            citation["exclusion_reason"] = (
                f"Exporter category '{norm_cat}' is not eligible (allowed: {pol_categories})."
            )
            excluded_rules.append(citation)
            continue

        is_active = True
        if valid_from and shipment_date < valid_from:
            is_active = False
            citation["exclusion_reason"] = f"Not effective until {valid_from.isoformat()}."
        elif valid_to and shipment_date > valid_to:
            is_active = False
            citation["exclusion_reason"] = f"Expired after {valid_to.isoformat()}."

        if is_active:
            matched_by_scheme.setdefault(pol["scheme"], []).append(citation)
        else:
            expired_rules.append(citation)

    ambiguous_schemes: List[str] = []
    for scheme_name, candidates in matched_by_scheme.items():
        max_spec = max(c["specificity"] for c in candidates)
        most_specific = [c for c in candidates if c["specificity"] == max_spec]
        # Prevent duplicate active RoDTEP rules for the same HS8 and schedule
        if scheme_name.startswith("RoDTEP") and len(most_specific) > 1:
            most_specific.sort(
                key=lambda c: (c.get("version_number", 1), c.get("valid_from") or ""),
                reverse=True,
            )
            ambiguous_schemes.append(scheme_name)
            active_rules.append(most_specific[0])
            for dup in most_specific[1:]:
                dup["exclusion_reason"] = f"Deduplicated duplicate {scheme_name} rule for HS {confirmed_hs8}."
                excluded_rules.append(dup)
        else:
            if len(most_specific) > 1:
                ambiguous_schemes.append(scheme_name)
            active_rules.extend(most_specific)

    # Include consolidated RoDTEP rule when exporter_category is supplied (or RoDTEP is requested)
    # and no active/expired RoDTEP rule already covers this (HS8, schedule)
    wants_rodtep = bool(selected_schemes and any("rodtep" in s.lower() for s in selected_schemes))
    if exporter_category or wants_rodtep:
        schedule_name = select_schedule(exporter_category)
        sched_scheme = f"RoDTEP ({schedule_name})"
        already_has_rodtep_for_sched = any(
            r["scheme"] == "RoDTEP" or r["scheme"] == sched_scheme
            for r in active_rules + expired_rules
        )
        if not already_has_rodtep_for_sched:
            sched_data = load_consolidated_schedule()
            entry = lookup_consolidated_entry(confirmed_hs8, schedule_name, shipment_date, sched_data)
            if entry and not entry.get("deleted") and entry.get("rate_pct") is not None:
                valid_from = _parse_date(entry.get("effective_from"))
                valid_to = _parse_date(entry.get("effective_to") or sched_data.get("extended_to", "2026-12-31"))
                is_active = not entry.get("expired", False)
                if valid_from and shipment_date < valid_from:
                    is_active = False
                if valid_to and shipment_date > valid_to:
                    is_active = False
                rodtep_citation = {
                    "rule_id": f"RODTEP-{schedule_name.replace(' ', '')}-{confirmed_hs8}",
                    "rule_version": "consolidated-2026",
                    "scheme": sched_scheme,
                    "code": "4RE" if schedule_name == "Appendix 4RE" else "4R",
                    "rate_pct": entry["rate_pct"],
                    "cap_inr_per_unit": entry.get("cap_inr_per_unit"),
                    "notification_no": f"{entry.get('notification_no', '')} / Notification 41/2026-27",
                    "source_url": "https://www.dgft.gov.in/",
                    "valid_from": valid_from.isoformat() if valid_from else None,
                    "valid_to": valid_to.isoformat() if valid_to else None,
                    "verification_status": entry.get("verification_status", "extracted_unverified"),
                    "mutually_exclusive_with": [],
                }
                if is_active:
                    active_rules.append(rodtep_citation)
                else:
                    rodtep_citation["exclusion_reason"] = f"Outside RoDTEP validity window ({rodtep_citation['valid_from']} to {rodtep_citation['valid_to']})."
                    expired_rules.append(rodtep_citation)

    # Detect mutual exclusions among active rules
    active_by_code = {r["code"]: r for r in active_rules}
    conflicting_pairs: List[Dict[str, Any]] = []
    seen_pairs = set()
    for rule in active_rules:
        code_a = rule["code"]
        for code_b in rule.get("mutually_exclusive_with", []):
            if code_b in active_by_code:
                pair = tuple(sorted((code_a, code_b)))
                if pair not in seen_pairs:
                    seen_pairs.add(pair)
                    other = active_by_code[code_b]
                    conflicting_pairs.append(
                        {
                            "rule_a": rule["rule_id"],
                            "code_a": code_a,
                            "scheme_a": rule["scheme"],
                            "rule_b": other["rule_id"],
                            "code_b": code_b,
                            "scheme_b": other["scheme"],
                            "reason": f"{rule['scheme']} ({code_a}) and {other['scheme']} ({code_b}) are mutually exclusive.",
                        }
                    )

    # Evaluate user-selected schemes if supplied
    selected_evaluations: List[Dict[str, Any]] = []
    if selected_schemes:
        selected_active_codes = set()
        for sel in selected_schemes:
            matched_act = next((r for r in active_rules if _scheme_matches_query(r, sel)), None)
            if matched_act:
                selected_active_codes.add(matched_act["code"])

        for sel in selected_schemes:
            matched_act = next((r for r in active_rules if _scheme_matches_query(r, sel)), None)
            if matched_act:
                conflict = next(
                    (
                        c for c in conflicting_pairs
                        if (c["code_a"] == matched_act["code"] and c["code_b"] in selected_active_codes)
                        or (c["code_b"] == matched_act["code"] and c["code_a"] in selected_active_codes)
                    ),
                    None,
                )
                if conflict:
                    selected_evaluations.append(
                        {
                            "selected_scheme": sel,
                            "applicable": False,
                            "matched_rule_id": matched_act["rule_id"],
                            "matched_code": matched_act["code"],
                            "reason": conflict["reason"],
                        }
                    )
                else:
                    selected_evaluations.append(
                        {
                            "selected_scheme": sel,
                            "applicable": True,
                            "matched_rule_id": matched_act["rule_id"],
                            "matched_code": matched_act["code"],
                            "reason": f"Applicable under {matched_act['scheme']} ({matched_act['code']}) for HS {confirmed_hs8} -> {dest}.",
                        }
                    )
                continue

            matched_exp = next((r for r in expired_rules if _scheme_matches_query(r, sel)), None)
            if matched_exp:
                selected_evaluations.append(
                    {
                        "selected_scheme": sel,
                        "applicable": False,
                        "matched_rule_id": matched_exp["rule_id"],
                        "matched_code": matched_exp["code"],
                        "reason": matched_exp.get("exclusion_reason", "Policy expired for shipment date."),
                    }
                )
                continue

            matched_excl = next((r for r in excluded_rules if _scheme_matches_query(r, sel)), None)
            if matched_excl:
                selected_evaluations.append(
                    {
                        "selected_scheme": sel,
                        "applicable": False,
                        "matched_rule_id": matched_excl["rule_id"],
                        "matched_code": matched_excl["code"],
                        "reason": matched_excl.get("exclusion_reason", "Excluded by destination or exporter category."),
                    }
                )
                continue

            selected_evaluations.append(
                {
                    "selected_scheme": sel,
                    "applicable": False,
                    "matched_rule_id": None,
                    "matched_code": None,
                    "reason": f"No active or historical {sel} rule found for HS {confirmed_hs8}.",
                }
            )

    return {
        "hs_code": confirmed_hs8,
        "dest_country": dest,
        "origin_country": origin,
        "exporter_category": norm_cat,
        "shipment_date": shipment_date.isoformat(),
        "rule_snapshot_id": "db-active-v1",
        "active_rules": active_rules,
        "expired_rules": expired_rules,
        "superseded_rules": superseded_rules,
        "excluded_rules": excluded_rules,
        "ambiguous_schemes": ambiguous_schemes,
        "conflicting_pairs": conflicting_pairs,
        "selected_scheme_evaluations": selected_evaluations,
    }


def _build_country_scheme_applicability(
    filtered: Dict[str, Any],
    dest_eval: Dict[str, Any],
) -> List[Dict[str, Any]]:
    """Evaluate applicability of core export schemes + FTA under destination-country regulations."""
    core_schemes = ["RoDTEP", "RoSCTL", "AIR Drawback", "Advance Authorisation"]
    active = filtered.get("active_rules", [])
    expired = filtered.get("expired_rules", [])
    excluded = filtered.get("excluded_rules", [])
    conflicts = filtered.get("conflicting_pairs", [])
    dest = dest_eval.get("destination_country", "")
    dest_status = dest_eval.get("status", "NEEDS_REVIEW")
    restrictions = dest_eval.get("import_restrictions") or []

    rows: List[Dict[str, Any]] = []
    for scheme_label in core_schemes:
        act = next((r for r in active if _scheme_matches_query(r, scheme_label)), None)
        if act:
            conflict = next(
                (c for c in conflicts if c["code_a"] == act["code"] or c["code_b"] == act["code"]),
                None,
            )
            reason = (
                f"Applicable in {dest} ({act['scheme']} · {act['rate_pct']}%)."
                if not conflict
                else f"Applicable in {dest}, but conflicts with {conflict['scheme_b'] if conflict['code_a'] == act['code'] else conflict['scheme_a']}."
            )
            if restrictions:
                reason += f" Subject to {dest} regulation: {restrictions[0]}"
            rows.append(
                {
                    "scheme": scheme_label,
                    "matched_scheme": act["scheme"],
                    "code": act["code"],
                    "applicable": True,
                    "rate_pct": act["rate_pct"],
                    "verification_status": act.get("verification_status", "unverified"),
                    "country_regulation_status": dest_status,
                    "reason": reason,
                }
            )
            continue

        exp = next((r for r in expired if _scheme_matches_query(r, scheme_label)), None)
        if exp:
            rows.append(
                {
                    "scheme": scheme_label,
                    "matched_scheme": exp["scheme"],
                    "code": exp["code"],
                    "applicable": False,
                    "rate_pct": exp.get("rate_pct"),
                    "verification_status": exp.get("verification_status", "unverified"),
                    "country_regulation_status": dest_status,
                    "reason": exp.get("exclusion_reason", f"Expired for {dest} on {filtered.get('shipment_date')}."),
                }
            )
            continue

        excl = next((r for r in excluded if _scheme_matches_query(r, scheme_label)), None)
        if excl:
            rows.append(
                {
                    "scheme": scheme_label,
                    "matched_scheme": excl["scheme"],
                    "code": excl["code"],
                    "applicable": False,
                    "rate_pct": excl.get("rate_pct"),
                    "verification_status": excl.get("verification_status", "unverified"),
                    "country_regulation_status": dest_status,
                    "reason": excl.get("exclusion_reason", f"Not applicable in {dest}."),
                }
            )
            continue

        rows.append(
            {
                "scheme": scheme_label,
                "matched_scheme": None,
                "code": None,
                "applicable": False,
                "rate_pct": None,
                "verification_status": "unverified",
                "country_regulation_status": dest_status,
                "reason": f"Not applicable for HS {filtered.get('hs_code')} in {dest}.",
            }
        )

    # Include Preferential FTA / Rules of Origin applicability under destination country regulations
    roo = dest_eval.get("rules_of_origin") or {}
    rows.append(
        {
            "scheme": f"FTA / Preferential Tariff ({dest_eval.get('fta_status', 'MFN')})",
            "matched_scheme": dest_eval.get("fta_status"),
            "code": roo.get("criteria") or "MFN",
            "applicable": bool(dest_eval.get("fta_eligible")),
            "rate_pct": None,
            "verification_status": (
                dest_eval["citations"][0]["verification_status"]
                if dest_eval.get("citations")
                else "unverified"
            ),
            "country_regulation_status": dest_status,
            "reason": (
                f"Eligible in {dest} under {dest_eval.get('fta_status')} ({roo.get('criteria', 'RoO')})."
                if dest_eval.get("fta_eligible")
                else (roo.get("note") or f"No preferential FTA applies for {dest} ({dest_eval.get('fta_status')}).")
            ),
        }
    )
    return rows


def serialize_react_flow(
    confirmed_hs8: str,
    dest_country: str,
    shipment_date: date,
    exporter_category: Optional[str] = None,
    origin_country: Optional[str] = None,
    origin_country_verified: bool = True,
    selected_schemes: Optional[List[str]] = None,
    shipment_id: Optional[str] = None,
    db_path: Optional[Path] = None,
) -> Dict[str, Any]:
    """Serialize relevant TradeGraph subgraph into React Flow-compatible nodes and edges."""
    shipment_twin: Dict[str, Any] = {}
    if shipment_id:
        conn = get_connection(db_path)
        try:
            row = conn.execute("SELECT twin_json FROM shipments WHERE id = ?", (shipment_id,)).fetchone()
            if row and row["twin_json"]:
                shipment_twin = json.loads(row["twin_json"])
        finally:
            conn.close()

    resolved_hs = confirmed_hs8 or str(shipment_twin.get("confirmed_hs8") or "")
    resolved_dest = (dest_country or str(shipment_twin.get("destination_country") or "DE")).upper()
    resolved_origin = (origin_country or str(shipment_twin.get("origin_country") or "IN")).upper()
    resolved_desc = str(shipment_twin.get("product_description") or "")
    exporter_name = str(shipment_twin.get("exporter_legal_name") or shipment_twin.get("exporter_id") or "Active Exporter")
    fob_val = shipment_twin.get("fob_value")

    filtered = filter_active_rules(
        confirmed_hs8=resolved_hs,
        dest_country=resolved_dest,
        shipment_date=shipment_date,
        exporter_category=exporter_category,
        origin_country=resolved_origin,
        selected_schemes=selected_schemes,
        db_path=db_path,
    )
    dest_eval = evaluate_destination_policy(
        confirmed_hs8=resolved_hs,
        dest_country=resolved_dest,
        shipment_date=shipment_date,
        origin_country=resolved_origin,
        origin_country_verified=origin_country_verified,
        db_path=db_path,
    )

    nodes: List[Dict[str, Any]] = []
    edges: List[Dict[str, Any]] = []

    if shipment_id:
        exp_node_id = f"EXP:{exporter_name}"
        shp_node_id = f"SHP:{shipment_id}"
        nodes.extend([
            {
                "id": exp_node_id,
                "type": "Exporter",
                "position": {"x": 20, "y": 40},
                "data": {"label": exporter_name, "category": exporter_category or "DTA"},
            },
            {
                "id": shp_node_id,
                "type": "Shipment",
                "position": {"x": 20, "y": 210},
                "data": {
                    "label": shipment_id,
                    "sublabel": f"{resolved_origin} → {resolved_dest}" + (f" · ₹{fob_val:,.0f}" if isinstance(fob_val, (int, float)) else ""),
                },
            },
        ])
        edges.append({"id": f"e-{exp_node_id}-{shp_node_id}", "source": exp_node_id, "target": shp_node_id, "label": "OWNS_SHIPMENT"})
        edges.append({"id": f"e-{shp_node_id}-HS:{resolved_hs}", "source": shp_node_id, "target": f"HS:{resolved_hs}", "label": "HAS_ITC_HS"})

    hs_x = 240 if shipment_id else 50
    nodes.append({
        "id": f"HS:{resolved_hs}",
        "type": "HSCode",
        "position": {"x": hs_x, "y": 150},
        "data": {"label": f"Indian ITC-HS {resolved_hs}"},
    })

    if resolved_dest == "US":
        from app.services.import_eligibility import check_destination_import_eligibility

        us_eval = check_destination_import_eligibility(
            dest_country="US",
            indian_hs8=resolved_hs,
            product_description=resolved_desc,
            origin_country=resolved_origin,
            shipment_date=shipment_date,
            probe_live=False,
            db_path=db_path,
        )
        us_hts = us_eval.get("dest_tariff_code") or "Unmapped"
        us_hts_node = f"US_HTS:{us_hts}"
        us_dest_node = "DEST:US"
        us_tariff_node = "US_TARIFF:GENERAL"
        us_addl_node = "US_ADDL:CH99"
        us_dec_node = "DECISION:US"

        tariff_info = us_eval.get("tariff_details") or {}
        duty_rate = tariff_info.get("standard_duty_rate") or "See HTS"
        duty_src = tariff_info.get("duty_source") or "2026HTSRev24.pdf"
        decision = us_eval.get("eligibility_decision") or "UNABLE_TO_DETERMINE"

        nodes.extend([
            {
                "id": us_hts_node,
                "type": "HSCode",
                "position": {"x": hs_x + 210, "y": 150},
                "data": {"label": f"US HTS {us_hts}", "sublabel": us_eval.get("dest_tariff_description") or "USITC HTS Rev. 24"},
            },
            {
                "id": us_dest_node,
                "type": "DestinationRule",
                "position": {"x": hs_x + 430, "y": 150},
                "data": {"label": "United States", "sublabel": tariff_info.get("trade_agreement") or "MFN (No active FTA)", "status": us_eval.get("eligibility_status")},
            },
            {
                "id": us_tariff_node,
                "type": "RateRule",
                "position": {"x": hs_x + 650, "y": 40},
                "data": {"label": f"US Duty: {duty_rate}", "notification_no": duty_src},
            },
            {
                "id": us_addl_node,
                "type": "DestinationRule",
                "position": {"x": hs_x + 650, "y": 180},
                "data": {"label": "Ch. 99 / 19 CFR 134", "sublabel": tariff_info.get("additional_measures") or "Origin & Sec. 232 checks"},
            },
            {
                "id": us_dec_node,
                "type": "DestinationRule",
                "position": {"x": hs_x + 880, "y": 110},
                "data": {"label": f"USA: {decision}", "sublabel": us_eval.get("verification_status", "extracted_unverified"), "status": decision},
            },
        ])
        edges.extend([
            {"id": f"e-{resolved_hs}-{us_hts_node}", "source": f"HS:{resolved_hs}", "target": us_hts_node, "label": "MAPS_TO_US_HTS"},
            {"id": f"e-{us_hts_node}-{us_dest_node}", "source": us_hts_node, "target": us_dest_node, "label": "ENTRY_MARKET"},
            {"id": f"e-{us_dest_node}-{us_tariff_node}", "source": us_dest_node, "target": us_tariff_node, "label": "US_TARIFF_RULE"},
            {"id": f"e-{us_dest_node}-{us_addl_node}", "source": us_dest_node, "target": us_addl_node, "label": "ADDITIONAL_DUTIES"},
            {"id": f"e-{us_tariff_node}-{us_dec_node}", "source": us_tariff_node, "target": us_dec_node, "label": "EVALUATES_TO"},
            {"id": f"e-{us_addl_node}-{us_dec_node}", "source": us_addl_node, "target": us_dec_node, "label": "EVALUATES_TO"},
        ])

        for idx, doc_name in enumerate(dest_eval.get("required_documents", [])):
            doc_id = f"DOC:US:{doc_name}"
            nodes.append({"id": doc_id, "type": "DocumentSpec", "position": {"x": hs_x + 650, "y": 310 + idx * 90}, "data": {"label": doc_name}})
            edges.append({"id": f"e-US-{doc_name}", "source": us_dest_node, "target": doc_id, "label": "REQUIRES_DOC"})

        # Separate Indian export incentive branch (never linked as a USA import rule)
        for idx, rule in enumerate(filtered["active_rules"]):
            r_id = f"RULE:{rule['rule_id']}"
            nodes.append({
                "id": r_id,
                "type": "RateRule",
                "position": {"x": hs_x, "y": 310 + idx * 95},
                "data": {"label": f"IN Export: {rule['scheme']} ({rule['code']})", "rate_pct": rule["rate_pct"], "notification_no": rule["notification_no"]},
            })
            edges.append({"id": f"e-{resolved_hs}-{rule['rule_id']}", "source": f"HS:{resolved_hs}", "target": r_id, "label": "IN_EXPORT_INCENTIVE"})
    else:
        nodes.append(
            {
                "id": f"DEST:{resolved_dest}",
                "type": "DestinationRule",
                "position": {"x": hs_x + 480, "y": 150},
                "data": {
                    "label": dest_eval["country_name"],
                    "sublabel": dest_eval["fta_status"],
                    "status": dest_eval["status"],
                },
            }
        )
        for idx, rule in enumerate(filtered["active_rules"]):
            r_id = f"RULE:{rule['rule_id']}"
            nodes.append(
                {
                    "id": r_id,
                    "type": "RateRule",
                    "position": {"x": hs_x + 240, "y": 60 + idx * 110},
                    "data": {
                        "label": f"{rule['scheme']} ({rule['code']})",
                        "rate_pct": rule["rate_pct"],
                        "notification_no": rule["notification_no"],
                    },
                }
            )
            edges.append(
                {
                    "id": f"e-{resolved_hs}-{rule['rule_id']}",
                    "source": f"HS:{resolved_hs}",
                    "target": r_id,
                    "label": "ELIGIBLE_FOR",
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

        for idx, doc_name in enumerate(dest_eval.get("required_documents", [])):
            doc_id = f"DOC:{resolved_dest}:{doc_name}"
            nodes.append(
                {
                    "id": doc_id,
                    "type": "DocumentSpec",
                    "position": {"x": hs_x + 730 + (idx % 2) * 95, "y": 20 + idx * 110},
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

    country_applicability = _build_country_scheme_applicability(filtered, dest_eval)
    return {
        "nodes": nodes,
        "edges": edges,
        "meta": {
            **filtered,
            "shipment_id": shipment_id,
            "destination_policy": dest_eval,
            "country_scheme_applicability": country_applicability,
        },
    }


def compare_market_routes(
    confirmed_hs8: str,
    shipment_date: date,
    exporter_category: Optional[str] = None,
    origin_country: Optional[str] = None,
    origin_country_verified: bool = True,
    selected_schemes: Optional[List[str]] = None,
    destinations: Optional[List[str]] = None,
    db_path: Optional[Path] = None,
) -> Dict[str, Any]:
    """Compare factual HS-specific destination requirements across ISO-2 markets without declaring a winner."""
    target_dests = [d.strip().upper() for d in (destinations or ["DE", "AE", "US"]) if d.strip()]
    routes: List[Dict[str, Any]] = []
    for dest in target_dests:
        dest_eval = evaluate_destination_policy(
            confirmed_hs8=confirmed_hs8,
            dest_country=dest,
            shipment_date=shipment_date,
            origin_country=origin_country or "IN",
            origin_country_verified=origin_country_verified,
            db_path=db_path,
        )
        filtered = filter_active_rules(
            confirmed_hs8=confirmed_hs8,
            dest_country=dest,
            shipment_date=shipment_date,
            exporter_category=exporter_category,
            origin_country=origin_country,
            selected_schemes=selected_schemes,
            db_path=db_path,
        )
        country_applicability = _build_country_scheme_applicability(filtered, dest_eval)
        routes.append(
            {
                "destination_country": dest,
                "country_name": dest_eval["country_name"],
                "fta_status": dest_eval["fta_status"],
                "fta_eligible": dest_eval["fta_eligible"],
                "destination_status": dest_eval["status"],
                "rules_of_origin": dest_eval["rules_of_origin"],
                "import_restrictions": dest_eval["import_restrictions"],
                "required_documents": dest_eval["required_documents"],
                "labelling_packaging_requirements": dest_eval["labelling_packaging_requirements"],
                "compliance_notes": dest_eval["compliance_notes"],
                "destination_citations": dest_eval["citations"],
                "country_scheme_applicability": country_applicability,
                "active_schemes": filtered["active_rules"],
                "expired_schemes": filtered["expired_rules"],
                "excluded_schemes": filtered["excluded_rules"],
            }
        )
    return {
        "hs_code": confirmed_hs8,
        "shipment_date": shipment_date.isoformat(),
        "exporter_category": exporter_category,
        "origin_country": (origin_country or "IN").upper(),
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
    origin_country: Optional[str] = None,
    origin_country_verified: Optional[bool] = None,
    selected_schemes: Optional[List[str]] = None,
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
                "SELECT id, exporter_id, hs_code, origin_country, origin_country_verified, destination_country, shipment_date, status FROM shipments WHERE id = ?",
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
                "origin_country": srow["origin_country"],
                "origin_country_verified": bool(srow["origin_country_verified"]),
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

    resolved_origin = (
        (origin_country or "").strip().upper()
        or (shipment_info["origin_country"].upper() if shipment_info and shipment_info.get("origin_country") else "IN")
    )
    shared_graph = build_trade_graph(include_exporters=True, db_path=db_path)
    filtered = filter_active_rules(
        confirmed_hs8=resolved_hs,
        dest_country=resolved_dest,
        shipment_date=resolved_date,
        exporter_category=exporter_info["exporter_category"],
        origin_country=resolved_origin,
        selected_schemes=selected_schemes,
        db_path=db_path,
    )

    resolved_origin_verified = (
        origin_country_verified
        if origin_country_verified is not None
        else (shipment_info["origin_country_verified"] if shipment_info else True)
    )
    dest_eval = evaluate_destination_policy(
        confirmed_hs8=resolved_hs,
        dest_country=resolved_dest,
        shipment_date=resolved_date,
        origin_country=resolved_origin,
        origin_country_verified=resolved_origin_verified,
        db_path=db_path,
    )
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
                "label": dest_eval["country_name"],
                "sublabel": dest_eval["fta_status"],
                "status": dest_eval["status"],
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

    for idx, doc_name in enumerate(dest_eval.get("required_documents", [])):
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

    country_applicability = _build_country_scheme_applicability(filtered, dest_eval)
    return {
        "nodes": nodes,
        "edges": edges,
        "meta": {
            **filtered,
            "destination_policy": dest_eval,
            "country_scheme_applicability": country_applicability,
            "exporter": exporter_info,
            "shipment": shipment_info,
            "shared_graph_stats": {
                "total_central_nodes": shared_graph.number_of_nodes(),
                "total_central_edges": shared_graph.number_of_edges(),
                "shared_policy_nodes": shared_rule_nodes,
            },
        },
    }
