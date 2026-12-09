from typing import Any, Dict

from fastapi import APIRouter
from pydantic import BaseModel

from app.services.doc_dna import reconcile_documents, run_8_checks
from app.services.hold_risk import predict_hold_risk

router = APIRouter()


class DocCheckRequest(BaseModel):
    invoice: Dict[str, Any]
    packing_list: Dict[str, Any]


class ReconcileRequest(BaseModel):
    invoice: Dict[str, Any]
    packing_list: Dict[str, Any]
    fixes: Dict[str, Any]


class HoldRiskRequest(BaseModel):
    qty_mismatch_ratio: float = 0.0
    weight_mismatch_ratio: float = 0.0
    missing_origin_decl: int = 0
    missing_cif_insurance: int = 0


@router.post("/check")
def check_documents_endpoint(req: DocCheckRequest):
    return run_8_checks(req.invoice, req.packing_list)


@router.post("/reconcile")
def reconcile_documents_endpoint(req: ReconcileRequest):
    return reconcile_documents(req.invoice, req.packing_list, req.fixes)


@router.post("/hold-risk")
def hold_risk_endpoint(req: HoldRiskRequest):
    return predict_hold_risk(
        qty_mismatch_ratio=req.qty_mismatch_ratio,
        weight_mismatch_ratio=req.weight_mismatch_ratio,
        missing_origin_decl=req.missing_origin_decl,
        missing_cif_insurance=req.missing_cif_insurance,
    )
