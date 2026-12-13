"""Intelligent Document Repository: Search, Historical Reference & Baseline Comparison."""

import json
import uuid
from datetime import datetime, timezone
from pathlib import Path
from typing import Any, Dict, List, Optional

from app.database import get_connection


def _now_iso() -> str:
    return datetime.now(timezone.utc).isoformat()


def search_repository(
    query: Optional[str] = None,
    buyer: Optional[str] = None,
    hs_code: Optional[str] = None,
    destination: Optional[str] = None,
    doc_type: Optional[str] = None,
    state: Optional[str] = None,
    approval_status: Optional[str] = None,
    date_from: Optional[str] = None,
    date_to: Optional[str] = None,
    limit: int = 50,
    db_path: Optional[Path] = None,
) -> Dict[str, Any]:
    """Search stored documents and parent shipments with deterministic SQLite filters."""
    conn = get_connection(db_path)
    try:
        sql = """
            SELECT
                d.id AS document_id,
                d.shipment_id,
                d.type AS doc_type,
                d.version,
                d.file_hash,
                d.state,
                d.created_at,
                s.exporter_name AS buyer_or_exporter,
                s.hs_code,
                s.destination_country AS destination,
                s.fob_value_inr,
                s.shipment_date,
                s.status AS shipment_status
            FROM documents d
            LEFT JOIN shipments s ON d.shipment_id = s.id
            WHERE 1=1
        """
        params: List[Any] = []

        if query:
            like = f"%{query.strip()}%"
            sql += " AND (d.shipment_id LIKE ? OR d.type LIKE ? OR s.exporter_name LIKE ? OR s.hs_code LIKE ?)"
            params.extend([like, like, like, like])
        if buyer:
            sql += " AND s.exporter_name LIKE ?"
            params.append(f"%{buyer.strip()}%")
        if hs_code:
            sql += " AND s.hs_code LIKE ?"
            params.append(f"{hs_code.strip()}%")
        if destination:
            sql += " AND s.destination_country = ?"
            params.append(destination.strip().upper())
        if doc_type:
            sql += " AND d.type = ?"
            params.append(doc_type.strip())
        if state:
            sql += " AND d.state = ?"
            params.append(state.strip())
        if approval_status:
            sql += " AND s.status = ?"
            params.append(approval_status.strip())
        if date_from:
            sql += " AND d.created_at >= ?"
            params.append(date_from)
        if date_to:
            sql += " AND d.created_at <= ?"
            params.append(date_to)

        sql += " GROUP BY d.shipment_id, d.type HAVING d.version = MAX(d.version) ORDER BY d.created_at DESC LIMIT ?"
        params.append(limit)

        rows = [dict(r) for r in conn.execute(sql, params).fetchall()]

        # Also include shipments that don't have a `documents` row yet (e.g. prompt-only intake)
        if not doc_type and not state:
            shp_sql = """
                SELECT
                    s.id AS document_id,
                    s.id AS shipment_id,
                    'shipment_twin' AS doc_type,
                    1 AS version,
                    '' AS file_hash,
                    s.status AS state,
                    s.created_at,
                    s.exporter_name AS buyer_or_exporter,
                    s.hs_code,
                    s.destination_country AS destination,
                    s.fob_value_inr,
                    s.shipment_date,
                    s.status AS shipment_status
                FROM shipments s
                WHERE NOT EXISTS (SELECT 1 FROM documents d WHERE d.shipment_id = s.id)
            """
            shp_params: List[Any] = []
            if query:
                like = f"%{query.strip()}%"
                shp_sql += " AND (s.id LIKE ? OR s.exporter_name LIKE ? OR s.hs_code LIKE ?)"
                shp_params.extend([like, like, like])
            if hs_code:
                shp_sql += " AND s.hs_code LIKE ?"
                shp_params.append(f"{hs_code.strip()}%")
            shp_sql += " ORDER BY s.created_at DESC LIMIT ?"
            shp_params.append(limit)
            rows.extend([dict(r) for r in conn.execute(shp_sql, shp_params).fetchall()])

        return {"count": len(rows), "results": rows}
    finally:
        conn.close()


def get_document_detail(document_id: str, db_path: Optional[Path] = None) -> Dict[str, Any]:
    """Return document metadata plus linked claims and facts."""
    conn = get_connection(db_path)
    try:
        doc = conn.execute(
            """
            SELECT d.*, s.exporter_name, s.hs_code, s.destination_country, s.status AS shipment_status
            FROM documents d
            LEFT JOIN shipments s ON d.shipment_id = s.id
            WHERE d.id = ?
            """,
            (document_id,),
        ).fetchone()
        if not doc:
            # Fallback: document_id may be a shipment_id (shipment_twin row)
            shp = conn.execute("SELECT * FROM shipments WHERE id = ?", (document_id,)).fetchone()
            if not shp:
                return {"document": None, "shipment": None, "claims": [], "facts": [], "audit_logs": []}
            facts = [dict(r) for r in conn.execute("SELECT * FROM facts WHERE shipment_id = ?", (document_id,)).fetchall()]
            logs = [dict(r) for r in conn.execute("SELECT * FROM audit_logs WHERE shipment_id = ? ORDER BY created_at DESC LIMIT 20", (document_id,)).fetchall()]
            return {"document": None, "shipment": dict(shp), "claims": [], "facts": facts, "audit_logs": logs}

        shp = conn.execute("SELECT * FROM shipments WHERE id = ?", (doc["shipment_id"],)).fetchone()
        claims = [dict(r) for r in conn.execute("SELECT * FROM claims WHERE document_id = ?", (document_id,)).fetchall()]
        facts = [dict(r) for r in conn.execute("SELECT * FROM facts WHERE shipment_id = ?", (doc["shipment_id"],)).fetchall()]
        logs = [dict(r) for r in conn.execute("SELECT * FROM audit_logs WHERE shipment_id = ? ORDER BY created_at DESC LIMIT 20", (doc["shipment_id"],)).fetchall()]
        return {
            "document": dict(doc),
            "shipment": dict(shp) if shp else None,
            "claims": claims,
            "facts": facts,
            "audit_logs": logs,
        }
    finally:
        conn.close()


def get_historical_references(
    hs_code: str,
    buyer: Optional[str] = None,
    destination: Optional[str] = None,
    current_unit_weight_g: Optional[int] = None,
    current_unit_price_paise: Optional[int] = None,
    db_path: Optional[Path] = None,
) -> Dict[str, Any]:
    """Surface past matching shipments and compute integer baseline comparisons."""
    conn = get_connection(db_path)
    try:
        sql = """
            SELECT id, exporter_name, hs_code, destination_country, fob_value_inr,
                   net_weight_kg, shipment_date, status, twin_json
            FROM shipments
            WHERE hs_code LIKE ?
        """
        params: List[Any] = [f"{hs_code.strip()}%"]
        if buyer:
            sql += " AND exporter_name LIKE ?"
            params.append(f"%{buyer.strip()}%")
        if destination:
            sql += " AND destination_country = ?"
            params.append(destination.strip().upper())
        sql += " ORDER BY created_at DESC LIMIT 20"

        rows = conn.execute(sql, params).fetchall()
        past_shipments: List[Dict[str, Any]] = []
        unit_weights_g: List[int] = []

        for r in rows:
            twin = json.loads(r["twin_json"]) if r["twin_json"] else {}
            qty = float(twin.get("quantity") or 1.0)
            net_g = int(round(float(r["net_weight_kg"] or 0.0) * 1000))
            unit_w = int(round(net_g / qty)) if qty > 0 and net_g > 0 else 0
            if unit_w > 0:
                unit_weights_g.append(unit_w)
            past_shipments.append({
                "shipment_id": r["id"],
                "exporter_name": r["exporter_name"],
                "hs_code": r["hs_code"],
                "destination": r["destination_country"],
                "fob_value_inr": r["fob_value_inr"],
                "shipment_date": r["shipment_date"],
                "status": r["status"],
                "unit_weight_g": unit_w,
            })

        if len(unit_weights_g) < 2:
            baseline_status = "INSUFFICIENT_HISTORY"
            avg_unit_weight_g = None
            weight_delta_g = None
        else:
            baseline_status = "READY"
            avg_unit_weight_g = sum(unit_weights_g) // len(unit_weights_g)
            weight_delta_g = (
                (current_unit_weight_g - avg_unit_weight_g)
                if current_unit_weight_g is not None
                else None
            )

        return {
            "hs_code": hs_code,
            "sample_count": len(past_shipments),
            "baseline_status": baseline_status,
            "avg_unit_weight_g": avg_unit_weight_g,
            "weight_delta_g": weight_delta_g,
            "past_shipments": past_shipments,
        }
    finally:
        conn.close()


def apply_historical_baseline(
    target_shipment_id: str,
    source_shipment_id: str,
    fields: List[str],
    actor: str = "exporter",
    db_path: Optional[Path] = None,
) -> Dict[str, Any]:
    """Copy non-conflicting reference facts from a historical shipment and log to audit_logs."""
    now = _now_iso()
    conn = get_connection(db_path)
    try:
        applied: List[str] = []
        skipped_approved: List[str] = []

        for field in fields:
            src = conn.execute(
                "SELECT * FROM facts WHERE shipment_id = ? AND field = ? LIMIT 1",
                (source_shipment_id, field),
            ).fetchone()
            if not src:
                continue

            existing = conn.execute(
                "SELECT * FROM facts WHERE shipment_id = ? AND field = ? AND line_item = ?",
                (target_shipment_id, field, src["line_item"]),
            ).fetchone()

            if existing and existing["approved_by"]:
                skipped_approved.append(field)
                continue

            fact_id = existing["id"] if existing else f"FCT-{uuid.uuid4().hex[:8].upper()}"
            conn.execute(
                """
                INSERT INTO facts (
                    id, shipment_id, field, line_item, value, unit, source_claim_id,
                    approved_by, approved_at, version
                ) VALUES (?, ?, ?, ?, ?, ?, ?, NULL, NULL, 1)
                ON CONFLICT(shipment_id, field, line_item) DO UPDATE SET
                    value = excluded.value,
                    unit = excluded.unit,
                    source_claim_id = excluded.source_claim_id,
                    version = facts.version + 1
                """,
                (fact_id, target_shipment_id, field, src["line_item"], src["value"], src["unit"], src["source_claim_id"]),
            )
            applied.append(field)

        conn.execute(
            """
            INSERT INTO audit_logs (shipment_id, actor, action, details_json, created_at)
            VALUES (?, ?, 'HISTORICAL_BASELINE_APPLIED', ?, ?)
            """,
            (
                target_shipment_id,
                actor,
                json.dumps({"source_shipment_id": source_shipment_id, "applied": applied, "skipped_approved": skipped_approved}),
                now,
            ),
        )
        conn.commit()
        return {"target_shipment_id": target_shipment_id, "applied": applied, "skipped_approved": skipped_approved}
    finally:
        conn.close()
