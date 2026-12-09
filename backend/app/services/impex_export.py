"""Export Readiness Passport assembly, approval gate, and Live IMPEX / PDF export."""

import json
import uuid
from datetime import datetime, timezone
from pathlib import Path
from typing import Any, Dict, Optional

from reportlab.lib.pagesizes import A4
from reportlab.pdfgen import canvas

from app.config import settings
from app.database import get_connection
from app.schemas import ShipmentTwin
from app.services.benefit_iq import evaluate_benefits
from app.services.doc_dna import run_8_checks
from app.services.hold_risk import predict_hold_risk


def _now_iso() -> str:
    return datetime.now(timezone.utc).isoformat()


def assemble_passport(shipment_id: str, db_path: Optional[Path] = None) -> Dict[str, Any]:
    """Assemble ExportReadinessPassport snapshot and persist assessment in SQLite."""
    conn = get_connection(db_path)
    try:
        row = conn.execute(
            "SELECT twin_json FROM shipments WHERE id = ?",
            (shipment_id,),
        ).fetchone()
        if not row:
            raise KeyError(f"Shipment {shipment_id} not found.")
        twin = ShipmentTwin.model_validate_json(row["twin_json"])
    finally:
        conn.close()

    if not twin.hs_confirmed or not twin.confirmed_hs8:
        raise ValueError("HS code must be confirmed before assembling Export Readiness Passport.")

    benefit_iq = evaluate_benefits(
        shipment_id=twin.shipment_id,
        confirmed_hs8=twin.confirmed_hs8,
        dest_country=twin.destination_country,
        fob_value_inr=twin.fob_value_inr,
        quantity=twin.quantity,
        shipment_date=twin.shipment_date,
    )

    doc_payload = {
        "exporter_name": twin.exporter_name,
        "hs_code": twin.confirmed_hs8,
        "quantity": twin.quantity,
        "uqc": twin.unit,
        "net_weight_kg": twin.net_weight_kg or 100.0,
        "incoterm": twin.incoterm,
        "currency": "INR",
        "fob_value_inr": twin.fob_value_inr,
        "origin_country": twin.origin_country,
        "origin_declaration": "Indian Origin",
    }
    doc_dna = run_8_checks(doc_payload, doc_payload)
    hold_risk = predict_hold_risk()

    assessment_id = f"ASM-{uuid.uuid4().hex[:8].upper()}"
    now = _now_iso()
    passport = {
        "assessment_id": assessment_id,
        "shipment": twin.model_dump(mode="json"),
        "benefit_iq": benefit_iq.model_dump(mode="json"),
        "document_dna": doc_dna,
        "hold_risk": hold_risk,
        "rule_snapshot_id": benefit_iq.rule_snapshot_id,
        "approval_status": "pending",
        "created_at": now,
    }

    conn = get_connection(db_path)
    try:
        conn.execute(
            """
            INSERT INTO assessments (
                id, shipment_id, rule_snapshot_id, passport_json,
                readiness_score, approval_status, created_at
            ) VALUES (?, ?, ?, ?, ?, ?, ?)
            """,
            (
                assessment_id,
                shipment_id,
                benefit_iq.rule_snapshot_id,
                json.dumps(passport),
                doc_dna["readiness_score"],
                "pending",
                now,
            ),
        )
        conn.commit()
    finally:
        conn.close()

    return passport


def approve_passport(
    shipment_id: str,
    actor: str,
    decision: str,
    notes: Optional[str] = None,
    db_path: Optional[Path] = None,
) -> Dict[str, Any]:
    """Record human reviewer APPROVE or ESCALATE decision in assessments and audit_logs."""
    normalized = "approved" if decision.upper() in ("APPROVE", "APPROVED") else "escalated"
    now = _now_iso()

    conn = get_connection(db_path)
    try:
        row = conn.execute(
            "SELECT id, passport_json FROM assessments WHERE shipment_id = ? ORDER BY created_at DESC LIMIT 1",
            (shipment_id,),
        ).fetchone()
        if not row:
            raise KeyError(f"No assessment found for shipment {shipment_id}.")

        passport = json.loads(row["passport_json"])
        passport["approval_status"] = normalized
        passport["approved_by"] = actor
        passport["approved_at"] = now

        conn.execute(
            """
            UPDATE assessments
            SET approval_status = ?, approved_by = ?, approved_at = ?, passport_json = ?
            WHERE id = ?
            """,
            (normalized, actor, now, json.dumps(passport), row["id"]),
        )
        if normalized == "approved":
            conn.execute(
                "UPDATE shipments SET status = 'approved', updated_at = ? WHERE id = ?",
                (now, shipment_id),
            )
        conn.execute(
            """
            INSERT INTO audit_logs (shipment_id, actor, action, details_json, created_at)
            VALUES (?, ?, ?, ?, ?)
            """,
            (
                shipment_id,
                actor,
                f"PASSPORT_{normalized.upper()}",
                json.dumps({"assessment_id": row["id"], "notes": notes}),
                now,
            ),
        )
        conn.commit()
        return passport
    finally:
        conn.close()


def _get_approved_passport(shipment_id: str, db_path: Optional[Path] = None) -> Dict[str, Any]:
    conn = get_connection(db_path)
    try:
        row = conn.execute(
            "SELECT passport_json, approval_status FROM assessments WHERE shipment_id = ? ORDER BY created_at DESC LIMIT 1",
            (shipment_id,),
        ).fetchone()
        if not row:
            raise KeyError(f"No assessment found for shipment {shipment_id}.")
        if row["approval_status"] != "approved":
            raise PermissionError("Export is gated: human reviewer approval is required before export.")
        return json.loads(row["passport_json"])
    finally:
        conn.close()


def export_live_impex_json(shipment_id: str, db_path: Optional[Path] = None) -> Dict[str, Any]:
    """Generate canonical Live IMPEX JSON payload (gated on human approval)."""
    passport = _get_approved_passport(shipment_id, db_path)
    shipment = passport["shipment"]
    benefit_iq = passport["benefit_iq"]

    bundle = benefit_iq.get("optimal_bundle", [])
    scheme_code = bundle[0]["code"] if bundle else "NONE"

    payload = {
        "scheme_code": scheme_code,
        "dbk_sr_no": next((b["code"] for b in bundle if "B" in b["code"]), None),
        "sw_info_type": "PGT",
        "statement_table": [
            {
                "scheme": b["scheme"],
                "code": b["code"],
                "amount_inr": b["amount_inr"],
                "rate_pct": b["rate_pct"],
            }
            for b in bundle
        ],
        "esanchit_docs": ["Commercial Invoice", "Packing List"],
        "pramaan_audit_meta": {
            "assessment_id": passport["assessment_id"],
            "rule_snapshot_id": passport["rule_snapshot_id"],
            "approved_by": passport.get("approved_by"),
            "approved_at": passport.get("approved_at"),
            "readiness_score": passport["document_dna"]["readiness_score"],
        },
    }

    out_path = settings.GENERATED_DIR / f"{shipment_id}_live_impex.json"
    out_path.write_text(json.dumps(payload, indent=2), encoding="utf-8")
    return {"file_path": str(out_path), "payload": payload}


def export_passport_pdf(shipment_id: str, db_path: Optional[Path] = None) -> str:
    """Generate clean PDF Export Readiness Passport using reportlab (gated on human approval)."""
    passport = _get_approved_passport(shipment_id, db_path)
    shipment = passport["shipment"]
    benefit_iq = passport["benefit_iq"]

    out_path = settings.GENERATED_DIR / f"{shipment_id}_passport.pdf"
    c = canvas.Canvas(str(out_path), pagesize=A4)
    c.setFont("Helvetica-Bold", 16)
    c.drawString(50, 790, "PRAMAAN — Export Readiness Passport")
    c.setFont("Helvetica", 11)
    c.drawString(50, 765, f"Shipment ID: {shipment['shipment_id']} | Exporter: {shipment['exporter_name']}")
    c.drawString(50, 745, f"Confirmed HS8: {shipment['confirmed_hs8']} | Destination: {shipment['destination_country']}")
    c.drawString(50, 725, f"FOB Value (INR): {shipment['fob_value_inr']} | Total Benefit (INR): {benefit_iq['total_benefit_inr']}")
    c.drawString(50, 705, f"Readiness Score: {passport['document_dna']['readiness_score']} | Status: {passport['approval_status'].upper()}")
    c.drawString(50, 685, f"Rule Snapshot: {passport['rule_snapshot_id']} | Approved By: {passport.get('approved_by')}")
    c.save()
    return str(out_path)
