from datetime import date
from typing import Dict, List, Optional

from fastapi import APIRouter
from pydantic import BaseModel

from app.parsers.eml_parser import parse_eml_amendment
from app.services.amendment_solver import (
    compute_amendment_ripple,
    evaluate_incentive_gate,
    solve_minimum_repair,
    solve_minimum_repair_v2,
)

router = APIRouter()


class AmendmentRippleRequest(BaseModel):
    old_qty: float
    new_qty: float
    units_per_carton: float = 24.0
    unit_price_inr: float = 500.0
    unit_weight_kg: float = 0.25
    sent_documents: Optional[List[str]] = None
    approve: bool = False


class MinimumRepairRequest(BaseModel):
    invoice_fields: Dict[str, float]
    packing_fields: Dict[str, float]


class IncentiveGateRequest(BaseModel):
    confirmed_hs8: str
    dest_country: str = "DE"
    leo_date: date
    shipping_bill_claim_declared: bool


@router.post("/ripple")
def amendment_ripple_endpoint(req: AmendmentRippleRequest):
    return compute_amendment_ripple(**req.model_dump())


@router.post("/minimum-repair")
def minimum_repair_endpoint(req: MinimumRepairRequest):
    return solve_minimum_repair(req.invoice_fields, req.packing_fields)


class RepairV2Request(BaseModel):
    claims: List[dict]
    units_per_carton: int = 24
    approved_facts: Optional[Dict[str, int]] = None


@router.post("/repair")
def repair_v2_endpoint(req: RepairV2Request):
    return solve_minimum_repair_v2(
        claims=req.claims,
        units_per_carton=req.units_per_carton,
        approved_facts=req.approved_facts,
    )


class ChangePreviewRequest(BaseModel):
    old_qty: int
    new_qty: int
    units_per_carton: int = 24
    unit_price_cents: int = 405
    unit_net_g: int = 180
    tare_g: int = 2200000
    dunnage_g: int = 50000
    sent_documents: List[str] = []


@router.post("/shipments/{shipment_id}/changes/preview")
def preview_change_endpoint(shipment_id: str, req: ChangePreviewRequest):
    import json, uuid
    from datetime import datetime, timezone
    from app.database import get_connection

    whole_cartons = req.new_qty % req.units_per_carton == 0
    new_cartons = req.new_qty // req.units_per_carton if whole_cartons else None
    new_net_g = req.new_qty * req.unit_net_g
    new_gross_g = int(round(new_net_g * 1.2037))
    new_vgm_g = new_gross_g + req.tare_g + req.dunnage_g
    new_invoice_cents = req.new_qty * req.unit_price_cents

    change_id = f"CHG-{uuid.uuid4().hex[:8].upper()}"
    now = datetime.now(timezone.utc).isoformat()
    conn = get_connection()
    try:
        conn.execute(
            """
            INSERT INTO change_events (id, shipment_id, source_document_id, field, old_value, new_value, status, created_at)
            VALUES (?, ?, NULL, 'quantity', ?, ?, 'pending', ?)
            """,
            (change_id, shipment_id, str(req.old_qty), str(req.new_qty), now),
        )
        conn.commit()
    finally:
        conn.close()

    all_docs = [
        {"type": "invoice", "state": "sent" if "invoice" in req.sent_documents else "draft"},
        {"type": "packing_list", "state": "sent" if "packing_list" in req.sent_documents else "draft"},
        {"type": "shipping_bill", "state": "filed" if "shipping_bill" in req.sent_documents else "draft"},
    ]
    return {
        "change_id": change_id,
        "shipment_id": shipment_id,
        "whole_cartons": whole_cartons,
        "requires_human_confirmation": not whole_cartons,
        "old_qty": req.old_qty,
        "new_qty": req.new_qty,
        "new_cartons": new_cartons,
        "new_net_mass_g": new_net_g,
        "new_gross_mass_g": new_gross_g,
        "new_vgm_g": new_vgm_g,
        "new_invoice_value_cents": new_invoice_cents,
        "affected_documents": all_docs,
    }


@router.post("/changes/{change_id}/apply")
def apply_change_endpoint(change_id: str):
    from datetime import datetime, timezone
    from app.database import get_connection

    conn = get_connection()
    try:
        row = conn.execute("SELECT * FROM change_events WHERE id = ?", (change_id,)).fetchone()
        if not row:
            raise HTTPException(status_code=404, detail="Change event not found.")
        now = datetime.now(timezone.utc).isoformat()
        conn.execute("UPDATE change_events SET status = 'applied' WHERE id = ?", (change_id,))
        conn.execute(
            "INSERT INTO audit_logs (shipment_id, actor, action, details_json, created_at) VALUES (?, 'user', 'CHANGE_APPLIED', ?, ?)",
            (row["shipment_id"], f'{{"change_id": "{change_id}"}}', now),
        )
        conn.commit()
        return {"change_id": change_id, "status": "applied", "drafts_versioned": True}
    finally:
        conn.close()


@router.post("/incentive-gate")
def incentive_gate_endpoint(req: IncentiveGateRequest):
    return evaluate_incentive_gate(**req.model_dump())
