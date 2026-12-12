from typing import Any, Dict, List, Optional

from fastapi import APIRouter, Depends, HTTPException
from pydantic import BaseModel

from app.auth import AuthUser, get_current_user, get_optional_current_user
from app.database import get_connection
from app.schemas import ShipmentTwin
from app.services.doc_dna import (
    analyze_and_persist_shipment_documents,
    evaluate_document_dna,
    reconcile_documents,
)
from app.services.hold_risk import predict_hold_risk
from app.services.intake_hs import authorize_shipment_access
from app.services.workflow_gate import WorkflowBlockedError

router = APIRouter()


class DocCheckRequest(BaseModel):
    invoice: Dict[str, Any]
    packing_list: Dict[str, Any]
    shipment_id: Optional[str] = None


class ReconcileRequest(BaseModel):
    invoice: Dict[str, Any]
    packing_list: Dict[str, Any]
    fixes: Dict[str, Any]
    shipment_id: Optional[str] = None


class HoldRiskRequest(BaseModel):
    qty_mismatch_ratio: float = 0.0
    weight_mismatch_ratio: float = 0.0
    missing_origin_decl: int = 0
    missing_cif_insurance: int = 0
    findings: Optional[List[Dict[str, Any]]] = None


def _load_authorized_twin(shipment_id: Optional[str], user: Optional[AuthUser]) -> Optional[ShipmentTwin]:
    if not shipment_id or not user:
        return None
    authorize_shipment_access(shipment_id, user.id, user.role)
    conn = get_connection()
    try:
        row = conn.execute(
            "SELECT twin_json FROM shipments WHERE id = ?",
            (shipment_id,),
        ).fetchone()
        if not row:
            raise KeyError(f"Shipment {shipment_id} not found.")
        return ShipmentTwin.model_validate_json(row["twin_json"])
    finally:
        conn.close()


@router.post("/check")
def check_documents_endpoint(
    req: DocCheckRequest,
    user: Optional[AuthUser] = Depends(get_optional_current_user),
):
    try:
        twin = _load_authorized_twin(req.shipment_id, user)
    except KeyError as exc:
        raise HTTPException(status_code=404, detail=str(exc)) from exc
    return evaluate_document_dna(req.invoice, req.packing_list, shipment_twin=twin)


@router.post("/analyze/{shipment_id}")
def analyze_shipment_documents_endpoint(
    shipment_id: str,
    user: AuthUser = Depends(get_current_user),
):
    """Independently analyze persisted Commercial Invoice & Packing List documents for an owned shipment and persist gate state."""
    try:
        authorize_shipment_access(shipment_id, user.id, user.role)
        return analyze_and_persist_shipment_documents(shipment_id)
    except WorkflowBlockedError as exc:
        raise HTTPException(status_code=exc.status_code, detail=exc.to_detail()) from exc
    except KeyError as exc:
        raise HTTPException(status_code=404, detail=str(exc)) from exc


@router.post("/reconcile")
def reconcile_documents_endpoint(
    req: ReconcileRequest,
    user: Optional[AuthUser] = Depends(get_optional_current_user),
):
    try:
        twin = _load_authorized_twin(req.shipment_id, user)
    except KeyError as exc:
        raise HTTPException(status_code=404, detail=str(exc)) from exc
    return reconcile_documents(
        req.invoice,
        req.packing_list,
        req.fixes,
        extended=True,
        shipment_twin=twin,
    )


@router.post("/hold-risk")
def hold_risk_endpoint(req: HoldRiskRequest):
    return predict_hold_risk(
        qty_mismatch_ratio=req.qty_mismatch_ratio,
        weight_mismatch_ratio=req.weight_mismatch_ratio,
        missing_origin_decl=req.missing_origin_decl,
        missing_cif_insurance=req.missing_cif_insurance,
        findings=req.findings,
    )
