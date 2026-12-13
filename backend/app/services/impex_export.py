"""Export Readiness Passport assembly, approval gate, and Live IMPEX / PDF export."""

import json
import uuid
from datetime import date, datetime, timezone
from pathlib import Path
from typing import Any, Dict, Optional

from reportlab.lib.pagesizes import A4
from reportlab.pdfgen import canvas

from app.config import settings
from app.database import get_connection
from app.schemas import ShipmentTwin
from app.services.benefit_iq import evaluate_benefits
from app.services.doc_dna import evaluate_document_dna, run_8_checks
from app.services.hold_risk import assess_document_risk, predict_hold_risk
from app.services.intake_hs import _hydrate_twin_documents, validate_shipment_for_approval
from app.services.workflow_gate import (
    build_workflow_status_report,
    load_doc_dna_report,
    require_workflow_stage,
)


def _now_iso() -> str:
    return datetime.now(timezone.utc).isoformat()


def _audit_entries(conn, shipment_id: str) -> list[Dict[str, Any]]:
    rows = conn.execute(
        """
        SELECT id, actor, action, details_json, created_at
        FROM audit_logs WHERE shipment_id = ? ORDER BY id DESC
        """,
        (shipment_id,),
    ).fetchall()
    entries = []
    for row in rows:
        details = json.loads(row["details_json"] or "{}")
        notes = details.get("notes")
        if not notes:
            notes = ", ".join(
                f"{key}: {value}"
                for key, value in details.items()
                if key != "assessment_id"
            )
        entries.append(
            {
                "id": f"AUD-{row['id']}",
                "action": row["action"],
                "actor": row["actor"],
                "notes": notes or None,
                "created_at": row["created_at"],
            }
        )
    return entries


def _with_audit_entries(
    conn, shipment_id: str, passport: Dict[str, Any]
) -> Dict[str, Any]:
    result = dict(passport)
    result["audit_log"] = _audit_entries(conn, shipment_id)
    return result


def _benefit_stage_passed(twin: ShipmentTwin, passport: Dict[str, Any], db_path: Optional[Path]) -> bool:
    """Auto-approval requires the prior workflow gates and a feasible BenefitIQ run."""
    workflow = build_workflow_status_report(
        twin, doc_dna_report=load_doc_dna_report(twin.shipment_id, db_path=db_path)
    )
    stages = workflow.stages
    benefit = passport.get("benefit_iq") or {}
    return bool(
        stages["passport"].unlocked
        and stages["benefitiq"].status == "completed"
        and benefit.get("solver_status") in {"OPTIMAL", "FEASIBLE"}
    )


def _apply_auto_approval(passport: Dict[str, Any], twin: ShipmentTwin) -> None:
    now = _now_iso()
    twin.status = "approved"
    twin.workflow_state = "APPROVED"
    passport["approval_status"] = "approved"
    passport["approval_requirements"] = []
    passport["approved_by"] = "PRAMAAN workflow"
    passport["approved_at"] = now
    passport["shipment"] = twin.model_dump(mode="json")
    passport["created_at"] = passport.get("created_at") or now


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
        twin = _hydrate_twin_documents(conn, ShipmentTwin.model_validate_json(row["twin_json"]))
        require_workflow_stage(
            twin,
            required_stage="benefitiq",
            requested_operation="Export Readiness Passport assembly",
            doc_dna_report=load_doc_dna_report(shipment_id, db_path=db_path),
            db_path=db_path,
        )
        latest = conn.execute(
            """
            SELECT id, passport_json, approval_status FROM assessments
            WHERE shipment_id = ? ORDER BY created_at DESC LIMIT 1
            """,
            (shipment_id,),
        ).fetchone()
        if latest and latest["approval_status"] != "stale":
            existing_passport = json.loads(latest["passport_json"])
            snapshot = dict(existing_passport.get("shipment") or {})
            current = twin.model_dump(mode="json")
            snapshot.pop("status", None)
            current.pop("status", None)
            if snapshot == current:
                existing_passport["approval_requirements"] = (
                    []
                    if existing_passport.get("approval_status") == "approved"
                    else validate_shipment_for_approval(twin, db_path=db_path)
                )
                if (
                    existing_passport.get("approval_status") != "approved"
                    and _benefit_stage_passed(twin, existing_passport, db_path)
                ):
                    _apply_auto_approval(existing_passport, twin)
                    now = existing_passport["approved_at"]
                    conn.execute(
                        "UPDATE shipments SET status = 'approved', workflow_state = 'APPROVED', twin_json = ?, updated_at = ? WHERE id = ?",
                        (twin.model_dump_json(), now, shipment_id),
                    )
                    conn.execute(
                        "UPDATE assessments SET approval_status = 'approved', approved_by = ?, approved_at = ?, passport_json = ? WHERE id = ?",
                        (
                            existing_passport["approved_by"],
                            now,
                            json.dumps(existing_passport),
                            latest["id"],
                        ),
                    )
                    conn.execute(
                        "INSERT INTO audit_logs (shipment_id, actor, action, details_json, created_at) VALUES (?, ?, ?, ?, ?)",
                        (
                            shipment_id,
                            "pramaan-engine",
                            "PASSPORT_AUTO_APPROVED",
                            json.dumps({"assessment_id": existing_passport.get("assessment_id"), "reason": "Workflow gates and BenefitIQ passed."}),
                            now,
                        ),
                    )
                    conn.commit()
                return _with_audit_entries(conn, shipment_id, existing_passport)
    finally:
        conn.close()

    if not twin.hs_confirmed or not twin.confirmed_hs8:
        raise ValueError("HS code must be confirmed before assembling Export Readiness Passport.")

    exporter_category: Optional[str] = None
    if twin.input_sourcing == "Imported / AA":
        exporter_category = "AA"
    elif twin.input_sourcing or twin.exporter_type:
        exporter_category = "DTA"

    benefit_iq = evaluate_benefits(
        shipment_id=twin.shipment_id,
        confirmed_hs8=twin.confirmed_hs8,
        dest_country=twin.destination_country,
        fob_value_inr=twin.fob_value_inr,
        quantity=twin.quantity,
        shipment_date=twin.shipment_date or date.today(),
        use_advance_authorisation=(twin.input_sourcing == "Imported / AA"),
        exporter_category=exporter_category,
    )

    inv_source = next(
        (doc for doc in reversed(twin.source_documents) if doc.doc_type == "commercial_invoice"),
        None,
    )
    pkl_source = next(
        (doc for doc in reversed(twin.source_documents) if doc.doc_type == "packing_list"),
        None,
    )
    if inv_source or pkl_source:
        inv_payload = (inv_source.extracted_record or inv_source.extracted_fields) if inv_source else {}
        pkl_payload = (pkl_source.extracted_record or pkl_source.extracted_fields) if pkl_source else {}
        doc_dna = evaluate_document_dna(inv_payload, pkl_payload, shipment_twin=twin)
        hold_risk = assess_document_risk(doc_dna)
    else:
        doc_dna = evaluate_document_dna({}, {}, shipment_twin=twin)
        hold_risk = assess_document_risk(doc_dna)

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
        "approval_requirements": validate_shipment_for_approval(twin),
        "created_at": now,
    }

    auto_approved = _benefit_stage_passed(twin, passport, db_path)
    if auto_approved:
        _apply_auto_approval(passport, twin)
        now = passport["approved_at"]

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
                "approved" if auto_approved else "pending",
                now,
            ),
        )
        conn.execute(
            """
            INSERT INTO audit_logs (shipment_id, actor, action, details_json, created_at)
            VALUES (?, ?, ?, ?, ?)
            """,
            (
                shipment_id,
                "pramaan-engine",
                "PASSPORT_ASSEMBLED",
                json.dumps({"assessment_id": assessment_id}),
                now,
            ),
        )
        if auto_approved:
            conn.execute(
                "UPDATE shipments SET status = 'approved', workflow_state = 'APPROVED', twin_json = ?, updated_at = ? WHERE id = ?",
                (twin.model_dump_json(), now, shipment_id),
            )
            conn.execute(
                "INSERT INTO audit_logs (shipment_id, actor, action, details_json, created_at) VALUES (?, ?, ?, ?, ?)",
                (
                    shipment_id,
                    "pramaan-engine",
                    "PASSPORT_AUTO_APPROVED",
                    json.dumps({"assessment_id": assessment_id, "reason": "Workflow gates and BenefitIQ passed."}),
                    now,
                ),
            )
        conn.commit()
        passport["audit_log"] = _audit_entries(conn, shipment_id)
    finally:
        conn.close()

    return passport


def approve_passport(
    shipment_id: str,
    actor: str,
    decision: str,
    authenticated_role: str,
    notes: Optional[str] = None,
    db_path: Optional[Path] = None,
) -> Dict[str, Any]:
    """Record a Compliance Reviewer or CHA decision in assessments and audit_logs."""
    if authenticated_role not in {"Compliance Reviewer", "CHA"}:
        raise PermissionError("Compliance Reviewer or CHA role required for final approval.")
    normalized = "approved" if decision.upper() in ("APPROVE", "APPROVED") else "escalated"
    if decision.upper() not in ("APPROVE", "APPROVED", "ESCALATE", "ESCALATED"):
        raise ValueError("Decision must be APPROVE or ESCALATE.")

    conn = get_connection(db_path)
    try:
        conn.execute("BEGIN IMMEDIATE")
        row = conn.execute(
            "SELECT id, passport_json, approval_status FROM assessments WHERE shipment_id = ? ORDER BY created_at DESC LIMIT 1",
            (shipment_id,),
        ).fetchone()
        if not row:
            raise KeyError(f"No assessment found for shipment {shipment_id}.")
        if row["approval_status"] == "stale":
            raise ValueError(
                "Shipment data changed after this assessment. Reassemble the passport before approval."
            )

        shipment_row = conn.execute(
            "SELECT twin_json, status FROM shipments WHERE id = ?",
            (shipment_id,),
        ).fetchone()
        if not shipment_row:
            raise KeyError(f"Shipment {shipment_id} not found.")
        shipment = _hydrate_twin_documents(conn, ShipmentTwin.model_validate_json(shipment_row["twin_json"]))
        if normalized == "approved":
            remaining = validate_shipment_for_approval(shipment, db_path=db_path)
            if remaining:
                raise ValueError(
                    "Approval is blocked. Remaining requirements: "
                    + "; ".join(remaining)
                    + "."
                )

        now = _now_iso()
        passport = json.loads(row["passport_json"])
        passport["approval_status"] = normalized
        passport["approved_by"] = actor
        passport["approved_at"] = now
        passport["approval_requirements"] = validate_shipment_for_approval(shipment, db_path=db_path)

        if normalized == "approved":
            shipment.status = "approved"
            shipment.workflow_state = "APPROVED"
            passport["shipment"] = shipment.model_dump(mode="json")
            conn.execute(
                """
                UPDATE shipments SET status = 'approved', workflow_state = 'APPROVED', twin_json = ?, updated_at = ?
                WHERE id = ?
                """,
                (shipment.model_dump_json(), now, shipment_id),
            )
        conn.execute(
            """
            UPDATE assessments
            SET approval_status = ?, approved_by = ?, approved_at = ?, passport_json = ?
            WHERE id = ?
            """,
            (normalized, actor, now, json.dumps(passport), row["id"]),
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
        return _with_audit_entries(conn, shipment_id, passport)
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
            raise PermissionError("Export is gated until the shipment passes workflow checks and BenefitIQ or is approved by a reviewer.")
        return json.loads(row["passport_json"])
    finally:
        conn.close()


def export_live_impex_json(shipment_id: str, db_path: Optional[Path] = None) -> Dict[str, Any]:
    """Generate canonical Live IMPEX JSON payload for an approved shipment."""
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
    """Generate a PDF Export Readiness Passport for an approved shipment."""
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
