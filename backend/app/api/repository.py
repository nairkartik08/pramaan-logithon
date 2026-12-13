from typing import List, Optional

from fastapi import APIRouter, Query
from pydantic import BaseModel

from app.services.repository_service import (
    apply_historical_baseline,
    get_document_detail,
    get_historical_references,
    search_repository,
)

router = APIRouter()


class ApplyBaselineRequest(BaseModel):
    target_shipment_id: str
    source_shipment_id: str
    fields: List[str]
    actor: str = "exporter"


@router.get("/search")
def search_repository_endpoint(
    query: Optional[str] = Query(default=None),
    buyer: Optional[str] = Query(default=None),
    hs_code: Optional[str] = Query(default=None),
    destination: Optional[str] = Query(default=None),
    doc_type: Optional[str] = Query(default=None),
    state: Optional[str] = Query(default=None),
    approval_status: Optional[str] = Query(default=None),
    date_from: Optional[str] = Query(default=None),
    date_to: Optional[str] = Query(default=None),
    limit: int = Query(default=50, ge=1, le=200),
):
    return search_repository(
        query=query,
        buyer=buyer,
        hs_code=hs_code,
        destination=destination,
        doc_type=doc_type,
        state=state,
        approval_status=approval_status,
        date_from=date_from,
        date_to=date_to,
        limit=limit,
    )


@router.get("/history")
def historical_references_endpoint(
    hs_code: str = Query(...),
    buyer: Optional[str] = Query(default=None),
    destination: Optional[str] = Query(default=None),
    current_unit_weight_g: Optional[int] = Query(default=None),
    current_unit_price_paise: Optional[int] = Query(default=None),
):
    return get_historical_references(
        hs_code=hs_code,
        buyer=buyer,
        destination=destination,
        current_unit_weight_g=current_unit_weight_g,
        current_unit_price_paise=current_unit_price_paise,
    )


@router.get("/documents/{document_id}")
def document_detail_endpoint(document_id: str):
    return get_document_detail(document_id)


@router.post("/apply-baseline")
def apply_baseline_endpoint(req: ApplyBaselineRequest):
    return apply_historical_baseline(
        target_shipment_id=req.target_shipment_id,
        source_shipment_id=req.source_shipment_id,
        fields=req.fields,
        actor=req.actor,
    )
