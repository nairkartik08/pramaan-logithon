from typing import Optional

from fastapi import APIRouter, HTTPException
from fastapi.responses import FileResponse
from pydantic import BaseModel

from app.services.impex_export import (
    approve_passport,
    assemble_passport,
    export_live_impex_json,
    export_passport_pdf,
)

router = APIRouter()


class PassportApprovalRequest(BaseModel):
    actor: str
    decision: str
    notes: Optional[str] = None


@router.get("/{shipment_id}")
def get_passport_endpoint(shipment_id: str):
    try:
        return assemble_passport(shipment_id)
    except KeyError as exc:
        raise HTTPException(status_code=404, detail=str(exc)) from exc
    except ValueError as exc:
        raise HTTPException(status_code=400, detail=str(exc)) from exc


@router.post("/{shipment_id}/approve")
def approve_passport_endpoint(shipment_id: str, req: PassportApprovalRequest):
    try:
        return approve_passport(
            shipment_id=shipment_id,
            actor=req.actor,
            decision=req.decision,
            notes=req.notes,
        )
    except KeyError as exc:
        raise HTTPException(status_code=404, detail=str(exc)) from exc


@router.get("/{shipment_id}/export/json")
def export_json_endpoint(shipment_id: str):
    try:
        return export_live_impex_json(shipment_id)
    except KeyError as exc:
        raise HTTPException(status_code=404, detail=str(exc)) from exc
    except PermissionError as exc:
        raise HTTPException(status_code=403, detail=str(exc)) from exc


@router.get("/{shipment_id}/export/pdf")
def export_pdf_endpoint(shipment_id: str):
    try:
        pdf_path = export_passport_pdf(shipment_id)
        return FileResponse(pdf_path, media_type="application/pdf", filename=f"{shipment_id}_passport.pdf")
    except KeyError as exc:
        raise HTTPException(status_code=404, detail=str(exc)) from exc
    except PermissionError as exc:
        raise HTTPException(status_code=403, detail=str(exc)) from exc
