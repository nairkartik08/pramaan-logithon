from typing import Any, Dict, List, Optional

from fastapi import APIRouter, HTTPException
from pydantic import BaseModel

from app.services.truth_ledger import (
    approve_fact,
    get_ledger,
    ingest_document_claims,
)

router = APIRouter()


class ClaimInput(BaseModel):
    field: str
    line_item: str = "1"
    value: str
    unit: str = ""
    page: int = 1
    bbox: List[float] = []
    confidence: float = 1.0


class DocumentIngestRequest(BaseModel):
    doc_type: str
    state: str = "draft"
    claims: List[ClaimInput]


class FactApproveRequest(BaseModel):
    shipment_id: str
    field: str
    line_item: str = "1"
    approved_by: str
    reason: str
    override_value: Optional[str] = None
    override_unit: Optional[str] = None


@router.post("/shipments/{shipment_id}/documents")
def ingest_document_endpoint(shipment_id: str, req: DocumentIngestRequest):
    return ingest_document_claims(
        shipment_id=shipment_id,
        doc_type=req.doc_type,
        claims_input=[c.model_dump() for c in req.claims],
        state=req.state,
    )


@router.get("/shipments/{shipment_id}/ledger")
def get_ledger_endpoint(shipment_id: str):
    return get_ledger(shipment_id)


@router.post("/facts/approve")
def approve_fact_endpoint(req: FactApproveRequest):
    try:
        return approve_fact(**req.model_dump())
    except KeyError as exc:
        raise HTTPException(status_code=404, detail=str(exc)) from exc
    except ValueError as exc:
        raise HTTPException(status_code=400, detail=str(exc)) from exc
