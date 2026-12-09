from fastapi import APIRouter, HTTPException

from app.database import get_connection
from app.schemas import (
    HSClassifyRequest,
    HSClassifyResponse,
    HSConfirmationRequest,
    ShipmentTwin,
)
from app.services.intake_hs import classify_hs_bm25, confirm_hs

router = APIRouter()


@router.post("/classify", response_model=HSClassifyResponse)
def classify_hs_endpoint(req: HSClassifyRequest):
    desc = req.product_description
    if not desc:
        conn = get_connection()
        try:
            row = conn.execute(
                "SELECT twin_json FROM shipments WHERE id = ?",
                (req.shipment_id,),
            ).fetchone()
            if not row:
                raise HTTPException(status_code=404, detail="Shipment not found")
            twin = ShipmentTwin.model_validate_json(row["twin_json"])
            desc = twin.product_description
        finally:
            conn.close()
    return classify_hs_bm25(req.shipment_id, desc)


@router.post("/confirm", response_model=ShipmentTwin)
def confirm_hs_endpoint(req: HSConfirmationRequest):
    try:
        return confirm_hs(
            shipment_id=req.shipment_id,
            hs_code=req.hs_code,
            confirmed_by=req.confirmed_by,
            override=req.override,
        )
    except KeyError as exc:
        raise HTTPException(status_code=404, detail=str(exc)) from exc
    except ValueError as exc:
        raise HTTPException(status_code=400, detail=str(exc)) from exc
