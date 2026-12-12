from datetime import date
from typing import List, Optional

from fastapi import APIRouter, HTTPException
from pydantic import BaseModel

from app.database import get_connection
from app.schemas import BenefitIQResult, ShipmentTwin
from app.services.benefit_iq import evaluate_benefits, run_what_if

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
def evaluate_shipment_endpoint(shipment_id: str):
    conn = get_connection()
    try:
        row = conn.execute(
            "SELECT twin_json FROM shipments WHERE id = ?",
            (shipment_id,),
        ).fetchone()
        if not row:
            raise HTTPException(status_code=404, detail="Shipment not found")
        twin = ShipmentTwin.model_validate_json(row["twin_json"])
    finally:
        conn.close()

    if not twin.hs_confirmed or not twin.confirmed_hs8:
        raise HTTPException(status_code=400, detail="HS code must be confirmed before BenefitIQ evaluation")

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
