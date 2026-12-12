from fastapi import APIRouter, Depends, HTTPException, status
from app.auth import AuthUser, get_current_user

from app.database import get_connection
from app.schemas import (
    HSClassifyRequest,
    HSClassifyResponse,
    HSConfirmationRequest,
    ShipmentTwin,
)
from app.services.hs_classifier import verify_declared_hs_or_classify
from app.services.intake_hs import _hydrate_twin_documents, confirm_hs
from app.services.workflow_gate import WorkflowBlockedError, require_workflow_stage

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
        twin = _hydrate_twin_documents(conn, ShipmentTwin.model_validate_json(row["twin_json"]))
    finally:
        conn.close()

    try:
        require_workflow_stage(
            twin,
            required_stage="hs_intelligence",
            requested_operation="HS verification & classification",
        )
    except WorkflowBlockedError as exc:
        raise HTTPException(status_code=exc.status_code, detail=exc.to_detail()) from exc

    return verify_declared_hs_or_classify(twin, force_regenerate=req.force_regenerate)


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
    except WorkflowBlockedError as exc:
        raise HTTPException(status_code=exc.status_code, detail=exc.to_detail()) from exc
    except KeyError as exc:
        raise HTTPException(status_code=404, detail=str(exc)) from exc
    except ValueError as exc:
        raise HTTPException(status_code=400, detail=str(exc)) from exc
    except PermissionError as exc:
        raise HTTPException(status_code=403, detail=str(exc)) from exc
