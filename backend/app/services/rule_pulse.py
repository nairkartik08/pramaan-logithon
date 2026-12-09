"""RulePulse regulatory monitoring and deterministic impact simulation."""

import json
import uuid
from datetime import date, datetime, timezone
from pathlib import Path
from typing import Any, Dict, List, Optional

from app.database import get_connection
from app.services.trade_graph import load_rules_seed


def _now_iso() -> str:
    return datetime.now(timezone.utc).isoformat()


def simulate_rule_update(
    notification_no: str,
    effective_date: date,
    target_hs_prefix: str,
    new_rate_pct: float,
    new_cap_inr_per_unit: Optional[float] = None,
    db_path: Optional[Path] = None,
) -> Dict[str, Any]:
    """Simulate a regulatory notification update, persist rule_version, alert, and open-shipment deltas."""
    seed = load_rules_seed()
    matched_rules = [
        r for r in seed.get("rules", [])
        if any(hs.startswith(target_hs_prefix) for hs in r.get("hs_codes", []))
    ]
    base_rule = matched_rules[0] if matched_rules else None
    old_rule_id = base_rule["rule_id"] if base_rule else f"RULE-{target_hs_prefix}-BASE"
    old_rate_pct = float(base_rule.get("rate_pct", 0.0)) if base_rule else 0.0

    new_rule_id = f"{old_rule_id}-REV-{uuid.uuid4().hex[:6].upper()}"
    new_version = f"{effective_date.isoformat()}-pulse"
    now = _now_iso()

    conn = get_connection(db_path)
    try:
        conn.execute(
            """
            INSERT INTO rule_versions (
                id, rule_id, version, valid_from, valid_to, supersedes,
                notification_no, source_url, verification_status, rule_yaml_json, created_at
            ) VALUES (?, ?, ?, ?, ?, ?, ?, ?, ?, ?, ?)
            """,
            (
                str(uuid.uuid4()),
                new_rule_id,
                new_version,
                effective_date.isoformat(),
                None,
                old_rule_id,
                notification_no,
                base_rule.get("source_url") if base_rule else "",
                "verified",
                json.dumps({
                    "rule_id": new_rule_id,
                    "supersedes": old_rule_id,
                    "target_hs_prefix": target_hs_prefix,
                    "old_rate_pct": old_rate_pct,
                    "new_rate_pct": new_rate_pct,
                    "new_cap_inr_per_unit": new_cap_inr_per_unit,
                }),
                now,
            ),
        )

        # Identify open shipments (closed/approved assessments remain untouched)
        open_rows = conn.execute(
            """
            SELECT s.id, s.hs_code, s.fob_value_inr, s.status, s.twin_json
            FROM shipments s
            WHERE s.hs_code LIKE ? AND s.status != 'approved'
            """,
            (f"{target_hs_prefix}%",),
        ).fetchall()

        affected_shipments: List[Dict[str, Any]] = []
        for row in open_rows:
            twin_data = json.loads(row["twin_json"]) if row["twin_json"] else {}
            hs_code = twin_data.get("confirmed_hs8") or row["hs_code"]
            fob = float(twin_data.get("fob_value_inr") or row["fob_value_inr"] or 0.0)
            quantity = float(twin_data.get("quantity") or 1.0)
            delta_inr = round(fob * ((new_rate_pct - old_rate_pct) / 100.0), 2)
            affected_shipments.append({
                "shipment_id": row["id"],
                "hs_code": hs_code,
                "quantity": quantity,
                "old_rate_pct": old_rate_pct,
                "new_rate_pct": new_rate_pct,
                "delta_inr": delta_inr,
            })

        alert_id = f"ALERT-{uuid.uuid4().hex[:8].upper()}"
        conn.execute(
            """
            INSERT INTO rulepulse_alerts (
                id, rule_id, severity, title, summary, effective_date,
                affected_hs_codes, status, created_at
            ) VALUES (?, ?, ?, ?, ?, ?, ?, ?, ?)
            """,
            (
                alert_id,
                new_rule_id,
                "warning" if new_rate_pct < old_rate_pct else "info",
                f"Rule Update {notification_no} for HS {target_hs_prefix}*",
                f"Rate changed from {old_rate_pct}% to {new_rate_pct}% effective {effective_date.isoformat()}.",
                effective_date.isoformat(),
                json.dumps([target_hs_prefix]),
                "active",
                now,
            ),
        )

        conn.execute(
            """
            INSERT INTO audit_logs (shipment_id, actor, action, details_json, created_at)
            VALUES (?, ?, ?, ?, ?)
            """,
            (
                None,
                "rulepulse",
                "RULE_SIMULATED",
                json.dumps({
                    "alert_id": alert_id,
                    "new_rule_id": new_rule_id,
                    "supersedes": old_rule_id,
                    "affected_open_shipments": len(affected_shipments),
                }),
                now,
            ),
        )
        conn.commit()
    finally:
        conn.close()

    return {
        "alert_id": alert_id,
        "notification_no": notification_no,
        "new_rule_id": new_rule_id,
        "supersedes": old_rule_id,
        "old_rate_pct": old_rate_pct,
        "new_rate_pct": new_rate_pct,
        "affected_open_shipments": affected_shipments,
        "closed_assessments_untouched": True,
    }
