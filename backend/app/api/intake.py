from typing import List, Optional

from fastapi import APIRouter, Depends, File, Form, HTTPException, UploadFile

from app.auth import AuthUser, get_current_user, get_optional_current_user
from app.schemas import (
    IntakeResponse,
    ShipmentRecordResponse,
    ShipmentUpdateRequest,
)
from app.services.intake_hs import (
    MAX_PDF_BYTES,
    add_documents_to_owned_shipment,
    confirm_owned_origin_country,
    get_owned_shipment,
    list_owned_shipments,
    parse_intake,
    update_owned_shipment,
)

router = APIRouter()


async def _read_upload(upload: Optional[UploadFile]) -> Optional[bytes]:
    if upload is None:
        return None
    chunks = []
    size = 0
    while True:
        chunk = await upload.read(min(1024 * 1024, MAX_PDF_BYTES + 1 - size))
        if not chunk:
            break
        size += len(chunk)
        if size > MAX_PDF_BYTES:
            raise HTTPException(status_code=413, detail="PDF exceeds the 12 MB size limit.")
        chunks.append(chunk)
    return b"".join(chunks)


@router.post("/parse", response_model=IntakeResponse)
async def parse_intake_endpoint(
    prompt: Optional[str] = Form(default=None),
    shipment_date: Optional[str] = Form(default=None),
    file: Optional[UploadFile] = File(default=None),
    commercial_invoice: Optional[UploadFile] = File(default=None),
    packing_list: Optional[UploadFile] = File(default=None),
    user: Optional[AuthUser] = Depends(get_optional_current_user),
):
    try:
        return parse_intake(
            prompt_text=prompt,
            selected_date=shipment_date,
            file_bytes=await _read_upload(file),
            filename=file.filename if file else None,
            invoice_file_bytes=(
                await _read_upload(commercial_invoice)
            ),
            invoice_filename=commercial_invoice.filename if commercial_invoice else None,
            packing_list_file_bytes=(
                await _read_upload(packing_list)
            ),
            packing_list_filename=(
                packing_list.filename if packing_list else None
            ),
            owner_user_id=user.id if user else None,
        )
    except ValueError as exc:
        raise HTTPException(status_code=422, detail=str(exc)) from exc


@router.post("/{shipment_id}/documents", response_model=ShipmentRecordResponse)
async def add_shipment_documents_endpoint(
    shipment_id: str,
    prompt: Optional[str] = Form(default=None),
    commercial_invoice: Optional[UploadFile] = File(default=None),
    packing_list: Optional[UploadFile] = File(default=None),
    user: AuthUser = Depends(get_current_user),
):
    try:
        return add_documents_to_owned_shipment(
            shipment_id,
            owner_user_id=user.id,
            actor=user.username,
            prompt_text=prompt,
            invoice_file_bytes=(
                await _read_upload(commercial_invoice)
            ),
            invoice_filename=(
                commercial_invoice.filename if commercial_invoice else None
            ),
            packing_list_file_bytes=(
                await _read_upload(packing_list)
            ),
            packing_list_filename=(
                packing_list.filename if packing_list else None
            ),
        )
    except KeyError as exc:
        raise HTTPException(status_code=404, detail=str(exc)) from exc
    except ValueError as exc:
        raise HTTPException(status_code=422, detail=str(exc)) from exc


@router.get("/shipments", response_model=List[ShipmentRecordResponse])
def list_shipments_endpoint(user: AuthUser = Depends(get_current_user)):
    return list_owned_shipments(user.id)


@router.get("/{shipment_id}", response_model=ShipmentRecordResponse)
def get_shipment_endpoint(
    shipment_id: str,
    user: AuthUser = Depends(get_current_user),
):
    try:
        return get_owned_shipment(shipment_id, user.id)
    except KeyError as exc:
        raise HTTPException(status_code=404, detail=str(exc)) from exc


@router.patch("/{shipment_id}", response_model=ShipmentRecordResponse)
def update_shipment_endpoint(
    shipment_id: str,
    request: ShipmentUpdateRequest,
    user: AuthUser = Depends(get_current_user),
):
    try:
        return update_owned_shipment(
            shipment_id,
            owner_user_id=user.id,
            actor=user.username,
            update=request,
        )
    except KeyError as exc:
        raise HTTPException(status_code=404, detail=str(exc)) from exc
    except ValueError as exc:
        raise HTTPException(status_code=409, detail=str(exc)) from exc


@router.post(
    "/{shipment_id}/confirm-origin-country",
    response_model=ShipmentRecordResponse,
)
def confirm_origin_country_endpoint(
    shipment_id: str,
    user: AuthUser = Depends(get_current_user),
):
    try:
        return confirm_owned_origin_country(
            shipment_id,
            owner_user_id=user.id,
            actor=user.username,
        )
    except KeyError as exc:
        raise HTTPException(status_code=404, detail=str(exc)) from exc
    except ValueError as exc:
        raise HTTPException(status_code=409, detail=str(exc)) from exc
