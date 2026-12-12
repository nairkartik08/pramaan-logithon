from datetime import date
from typing import List, Optional

from fastapi import APIRouter, Depends, HTTPException
from pydantic import BaseModel

from app.auth import AuthUser, get_current_user
from app.database import get_connection
from app.schemas import BenefitIQResult, ShipmentTwin
from app.services.benefit_iq import evaluate_benefits, run_what_if
from app.services.intake_hs import _hydrate_twin_documents, authorize_shipment_access
from app.services.workflow_gate import WorkflowBlockedError, require_workflow_stage

router = APIRouter()


class WhatIfRequest(BaseModel):
    shipment_id: str = "WHATIF-SIM"
    hs_code: str
    dest_country: str = "DE"
    fob_value_inr: float
    quantity: float = 1.0
    shipment_date: date = date.today()
    use_advance_authorisation: bool = False
    forced_schemes: Optional[List[str]] = None


@router.post("/whatif", response_model=BenefitIQResult)
def whatif_endpoint(req: WhatIfRequest):
    return run_what_if(
        shipment_id=req.shipment_id,
        hs_code=req.hs_code,
        dest_country=req.dest_country,
        fob_value_inr=req.fob_value_inr,
        quantity=req.quantity,
        shipment_date=req.shipment_date,
        use_advance_authorisation=req.use_advance_authorisation,
        forced_schemes=req.forced_schemes,
    )


@router.post("/evaluate/{shipment_id}", response_model=BenefitIQResult)
def evaluate_shipment_endpoint(
    shipment_id: str,
    user: AuthUser = Depends(get_current_user),
):
    try:
        authorize_shipment_access(shipment_id, user.id, user.role)
    except KeyError as exc:
        raise HTTPException(status_code=404, detail=str(exc)) from exc
    conn = get_connection()
    try:
        row = conn.execute(
            "SELECT twin_json FROM shipments WHERE id = ?",
            (shipment_id,),
        ).fetchone()
        if not row:
            raise HTTPException(status_code=404, detail="Shipment not found")
        twin = _hydrate_twin_documents(conn, ShipmentTwin.model_validate_json(row["twin_json"]))
    finally:
        conn.close()

    try:
        require_workflow_stage(
            twin,
            required_stage="benefitiq",
            requested_operation="BenefitIQ incentive calculation",
        )
    except WorkflowBlockedError as exc:
        raise HTTPException(status_code=exc.status_code, detail=exc.to_detail()) from exc

    exporter_category: Optional[str] = None
    if twin.input_sourcing == "Imported / AA":
        exporter_category = "AA"
    elif twin.input_sourcing or twin.exporter_type:
        exporter_category = "DTA"

    return evaluate_benefits(
        shipment_id=twin.shipment_id,
        confirmed_hs8=twin.confirmed_hs8,
        dest_country=twin.destination_country,
        fob_value_inr=twin.fob_value_inr,
        quantity=twin.quantity,
        shipment_date=twin.shipment_date or date.today(),
        use_advance_authorisation=(twin.input_sourcing == "Imported / AA"),
        exporter_category=exporter_category,
    )
