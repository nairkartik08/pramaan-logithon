from fastapi import APIRouter, Depends, HTTPException, status
from app.auth import AuthUser, get_current_user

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
def classify_hs_endpoint(
    req: HSClassifyRequest,
    user: AuthUser = Depends(get_current_user),
):
    conn = get_connection()
    try:
        row = conn.execute(
            "SELECT owner_user_id, twin_json FROM shipments WHERE id = ?",
            (req.shipment_id,),
        ).fetchone()
        if (
            not row
            or (user.role != "Compliance Reviewer" and row["owner_user_id"] != user.id)
        ):
            raise HTTPException(status_code=404, detail="Shipment not found")
        twin = ShipmentTwin.model_validate_json(row["twin_json"])
    finally:
        conn.close()

    # The client-supplied description is intentionally ignored. The selected,
    # authorized persisted shipment is the sole source for classification.
    return classify_hs_bm25(
        req.shipment_id,
        twin.product_description,
        classification_attributes=twin.classification_attributes,
        printed_hs_code=twin.hs_code,
    )


@router.post("/confirm", response_model=ShipmentTwin)
def confirm_hs_endpoint(
    req: HSConfirmationRequest,
    user: AuthUser = Depends(get_current_user),
):
    if req.override and user.role != "Compliance Reviewer":
        raise HTTPException(
            status_code=403,
            detail="Compliance Reviewer role required for HS override.",
        )

    try:
        return confirm_hs(
            shipment_id=req.shipment_id,
            hs_code=req.hs_code,
            confirmed_by=user.username,
            override=req.override,
            authenticated_role=user.role,
            authenticated_user_id=user.id,
        )
    except KeyError as exc:
        raise HTTPException(status_code=404, detail=str(exc)) from exc
    except ValueError as exc:
        raise HTTPException(status_code=400, detail=str(exc)) from exc
    except PermissionError as exc:
        raise HTTPException(status_code=403, detail=str(exc)) from exc
