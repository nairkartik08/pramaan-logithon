from typing import Optional

from fastapi import APIRouter, Depends, HTTPException, status
from fastapi.responses import FileResponse
from pydantic import BaseModel

from app.auth import AuthUser, get_current_user
from app.services.impex_export import (
    approve_passport,
    assemble_passport,
    export_live_impex_json,
    export_passport_pdf,
)
from app.services.intake_hs import authorize_shipment_access
from app.services.workflow_gate import WorkflowBlockedError

router = APIRouter()


class PassportApprovalRequest(BaseModel):
    actor: str
    decision: str
    notes: Optional[str] = None


@router.get("/shipments/pending")
def list_shipments_for_reviewer(
    user: AuthUser = Depends(get_current_user),
):
    from app.database import get_connection

    conn = get_connection()
    try:
        rows = conn.execute(
            """
            SELECT id, exporter_name, hs_code, hs_confirmed, destination_country,
                   fob_value_inr, shipment_date, status, created_at
            FROM shipments
            ORDER BY created_at DESC
            LIMIT 50
            """
        ).fetchall()
        return {"shipments": [dict(r) for r in rows]}
    finally:
        conn.close()


@router.get("/{shipment_id}")
def get_passport_endpoint(
    shipment_id: str,
    user: AuthUser = Depends(get_current_user),
):
    try:
        authorize_shipment_access(shipment_id, user.id, user.role)
        return assemble_passport(shipment_id)
    except WorkflowBlockedError as exc:
        raise HTTPException(status_code=exc.status_code, detail=exc.to_detail()) from exc
    except KeyError as exc:
        raise HTTPException(status_code=404, detail=str(exc)) from exc
    except ValueError as exc:
        raise HTTPException(status_code=400, detail=str(exc)) from exc
    except PermissionError as exc:
        raise HTTPException(status_code=403, detail=str(exc)) from exc


@router.post("/{shipment_id}/approve")
def approve_passport_endpoint(
    shipment_id: str,
    req: PassportApprovalRequest,
    user: AuthUser = Depends(get_current_user),
):
    if user.role not in ("Compliance Reviewer", "CHA"):
        raise HTTPException(
            status_code=status.HTTP_403_FORBIDDEN,
            detail="Compliance Reviewer or CHA role required for final approval.",
        )
    try:
        return approve_passport(
            shipment_id=shipment_id,
            actor=user.username,
            decision=req.decision,
            authenticated_role=user.role,
            notes=req.notes,
        )
    except KeyError as exc:
        raise HTTPException(status_code=404, detail=str(exc)) from exc
    except ValueError as exc:
        raise HTTPException(status_code=400, detail=str(exc)) from exc
    except PermissionError as exc:
        raise HTTPException(status_code=403, detail=str(exc)) from exc


@router.get("/{shipment_id}/export/json")
def export_json_endpoint(
    shipment_id: str,
    user: AuthUser = Depends(get_current_user),
):
    try:
        authorize_shipment_access(shipment_id, user.id, user.role)
        return export_live_impex_json(shipment_id)
    except KeyError as exc:
        raise HTTPException(status_code=404, detail=str(exc)) from exc
    except PermissionError as exc:
        raise HTTPException(status_code=403, detail=str(exc)) from exc


@router.get("/{shipment_id}/export/pdf")
def export_pdf_endpoint(
    shipment_id: str,
    user: AuthUser = Depends(get_current_user),
):
    try:
        authorize_shipment_access(shipment_id, user.id, user.role)
        pdf_path = export_passport_pdf(shipment_id)
        return FileResponse(pdf_path, media_type="application/pdf", filename=f"{shipment_id}_passport.pdf")
    except KeyError as exc:
        raise HTTPException(status_code=404, detail=str(exc)) from exc
    except PermissionError as exc:
        raise HTTPException(status_code=403, detail=str(exc)) from exc
