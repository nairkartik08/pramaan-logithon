"""4.1 Shipment Truth Ledger: claims, facts, authority.yaml precedence & audit trail."""

import hashlib
import json
import uuid
from datetime import datetime, timezone
from pathlib import Path
from typing import Any, Dict, List, Optional

import yaml

from app.database import get_connection

AUTHORITY_PATH = Path(__file__).resolve().parent.parent / "rules" / "authority.yaml"


def _now_iso() -> str:
    return datetime.now(timezone.utc).isoformat()


def _load_authority_config() -> Dict[str, Any]:
    return yaml.safe_load(AUTHORITY_PATH.read_text(encoding="utf-8"))


def _authority_rank(field: str, doc_type: str, cfg: Dict[str, Any]) -> int:
    order: List[str] = cfg.get("authority_order", {}).get(field, [])
    if doc_type in order:
        return len(order) - order.index(doc_type)
    return 0


def ingest_document_claims(
    shipment_id: str,
    doc_type: str,
    claims_input: List[Dict[str, Any]],
    file_bytes: Optional[bytes] = None,
    state: str = "draft",
    db_path: Optional[Path] = None,
) -> Dict[str, Any]:
    """Store document + extracted claims, resolve winning facts via authority.yaml."""
    cfg = _load_authority_config()
    min_conf = float(cfg.get("auto_approve_min_confidence", 0.85))
    now = _now_iso()
    doc_id = f"DOC-{uuid.uuid4().hex[:8].upper()}"
    file_hash = hashlib.sha256(file_bytes or json.dumps(claims_input).encode("utf-8")).hexdigest()

    conn = get_connection(db_path)
    try:
        max_ver = conn.execute(
            "SELECT MAX(version) FROM documents WHERE shipment_id = ? AND type = ?",
            (shipment_id, doc_type),
        ).fetchone()[0] or 0

        conn.execute(
            """
            INSERT INTO documents (id, shipment_id, type, version, file_hash, state, created_at)
            VALUES (?, ?, ?, ?, ?, ?, ?)
            """,
            (doc_id, shipment_id, doc_type, max_ver + 1, file_hash, state, now),
        )

        stored_claims: List[Dict[str, Any]] = []
        for item in claims_input:
            claim_id = f"CLM-{uuid.uuid4().hex[:8].upper()}"
            field = str(item["field"])
            line_item = str(item.get("line_item", "1"))
            value = str(item["value"])
            unit = str(item.get("unit", ""))
            page = int(item.get("page", 1))
            bbox = json.dumps(item.get("bbox", []))
            confidence = float(item.get("confidence", 1.0))

            conn.execute(
                """
                INSERT INTO claims (
                    id, document_id, shipment_id, field, line_item, value, unit, page, bbox, confidence, created_at
                ) VALUES (?, ?, ?, ?, ?, ?, ?, ?, ?, ?, ?)
                """,
                (claim_id, doc_id, shipment_id, field, line_item, value, unit, page, bbox, confidence, now),
            )
            stored_claims.append({
                "id": claim_id,
                "field": field,
                "line_item": line_item,
                "value": value,
                "unit": unit,
                "confidence": confidence,
            })

            # Resolve against existing fact using authority.yaml
            existing_fact = conn.execute(
                """
                SELECT f.*, d.type AS source_doc_type
                FROM facts f
                JOIN claims c ON f.source_claim_id = c.id
                JOIN documents d ON c.document_id = d.id
                WHERE f.shipment_id = ? AND f.field = ? AND f.line_item = ?
                """,
                (shipment_id, field, line_item),
            ).fetchone()

            should_replace = False
            if not existing_fact:
                should_replace = True
            else:
                old_rank = _authority_rank(field, existing_fact["source_doc_type"], cfg)
                new_rank = _authority_rank(field, doc_type, cfg)
                if new_rank > old_rank or (new_rank == old_rank and doc_type == existing_fact["source_doc_type"]):
                    should_replace = True

            if should_replace:
                auto_approved_by = "auto_authority" if confidence >= min_conf else None
                auto_approved_at = now if confidence >= min_conf else None
                fact_id = existing_fact["id"] if existing_fact else f"FCT-{uuid.uuid4().hex[:8].upper()}"
                new_fact_ver = (existing_fact["version"] + 1) if existing_fact else 1
                conn.execute(
                    """
                    INSERT INTO facts (
                        id, shipment_id, field, line_item, value, unit, source_claim_id,
                        approved_by, approved_at, version
                    ) VALUES (?, ?, ?, ?, ?, ?, ?, ?, ?, ?)
                    ON CONFLICT(shipment_id, field, line_item) DO UPDATE SET
                        value = excluded.value,
                        unit = excluded.unit,
                        source_claim_id = excluded.source_claim_id,
                        approved_by = excluded.approved_by,
                        approved_at = excluded.approved_at,
                        version = excluded.version
                    """,
                    (
                        fact_id,
                        shipment_id,
                        field,
                        line_item,
                        value,
                        unit,
                        claim_id,
                        auto_approved_by,
                        auto_approved_at,
                        new_fact_ver,
                    ),
                )

        conn.commit()
        return {"document_id": doc_id, "version": max_ver + 1, "file_hash": file_hash, "claims": stored_claims}
    finally:
        conn.close()


def approve_fact(
    shipment_id: str,
    field: str,
    approved_by: str,
    reason: str,
    line_item: str = "1",
    override_value: Optional[str] = None,
    override_unit: Optional[str] = None,
    db_path: Optional[Path] = None,
) -> Dict[str, Any]:
    """Approve or override a fact with mandatory reason and immutable audit_log entry."""
    if not reason.strip():
        raise ValueError("Approval/override reason is required.")
    now = _now_iso()
    conn = get_connection(db_path)
    try:
        row = conn.execute(
            "SELECT * FROM facts WHERE shipment_id = ? AND field = ? AND line_item = ?",
            (shipment_id, field, line_item),
        ).fetchone()
        if not row:
            raise KeyError(f"Fact {field} (line {line_item}) not found for shipment {shipment_id}.")

        before = dict(row)
        new_val = override_value if override_value is not None else row["value"]
        new_unit = override_unit if override_unit is not None else row["unit"]
        new_ver = row["version"] + 1

        conn.execute(
            """
            UPDATE facts
            SET value = ?, unit = ?, approved_by = ?, approved_at = ?, version = ?
            WHERE id = ?
            """,
            (new_val, new_unit, approved_by, now, new_ver, row["id"]),
        )
        conn.execute(
            """
            INSERT INTO audit_logs (shipment_id, actor, action, details_json, created_at)
            VALUES (?, ?, 'FACT_APPROVED', ?, ?)
            """,
            (
                shipment_id,
                approved_by,
                json.dumps({"before": before, "after": {"value": new_val, "unit": new_unit, "version": new_ver}, "reason": reason}),
                now,
            ),
        )
        conn.commit()
        return dict(conn.execute("SELECT * FROM facts WHERE id = ?", (row["id"],)).fetchone())
    finally:
        conn.close()


def get_ledger(shipment_id: str, db_path: Optional[Path] = None) -> Dict[str, Any]:
    conn = get_connection(db_path)
    try:
        docs = [dict(r) for r in conn.execute("SELECT * FROM documents WHERE shipment_id = ? ORDER BY created_at DESC", (shipment_id,)).fetchall()]
        claims = [dict(r) for r in conn.execute("SELECT * FROM claims WHERE shipment_id = ? ORDER BY created_at DESC", (shipment_id,)).fetchall()]
        facts = [
            dict(r)
            for r in conn.execute(
                """
                SELECT f.*, c.page AS source_page, c.bbox AS source_bbox, c.confidence AS source_confidence, d.type AS source_doc_type
                FROM facts f
                JOIN claims c ON f.source_claim_id = c.id
                JOIN documents d ON c.document_id = d.id
                WHERE f.shipment_id = ?
                ORDER BY f.field ASC
                """,
                (shipment_id,),
            ).fetchall()
        ]
        return {"shipment_id": shipment_id, "documents": docs, "claims": claims, "facts": facts}
    finally:
        conn.close()
