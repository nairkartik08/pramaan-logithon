from pathlib import Path
import re
from typing import List, Optional, Tuple

from fastapi import APIRouter, Depends, File, Form, HTTPException, Response, UploadFile

from app.auth import AuthUser, get_current_user, get_optional_current_user
from app.config import settings
from app.database import get_connection
from app.services.workflow_gate import build_workflow_status_report, load_doc_dna_report
from app.schemas import (
    IntakeResponse,
    ShipmentRecordResponse,
    ShipmentUpdateRequest,
)
from app.services.intake_hs import (
    MAX_PDF_BYTES,
    add_documents_to_owned_shipment,
    authorize_shipment_access,
    confirm_owned_origin_country,
    get_owned_shipment,
    list_owned_shipments,
    parse_intake,
    remove_owned_shipment_document,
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
            raise HTTPException(status_code=413, detail="Uploaded file exceeds the 12 MB size limit.")
        chunks.append(chunk)
    return b"".join(chunks)


async def _collect_extra_documents(
    buyer_po: Optional[List[UploadFile]] = None,
    supplier_invoice: Optional[List[UploadFile]] = None,
    production_technical_specification: Optional[List[UploadFile]] = None,
    manufacturer_declaration: Optional[List[UploadFile]] = None,
    bill_of_lading: Optional[List[UploadFile]] = None,
    country_of_origin_marking_evidence: Optional[List[UploadFile]] = None,
    certificate_of_origin: Optional[List[UploadFile]] = None,
) -> List[Tuple[str, Optional[str], Optional[bytes]]]:
    extra: List[Tuple[str, Optional[str], Optional[bytes]]] = []
    for doc_type, uploads in (
        ("buyer_po", buyer_po),
        ("supplier_invoice", supplier_invoice),
        ("production_technical_specification", production_technical_specification),
        ("manufacturer_declaration", manufacturer_declaration),
        ("bill_of_lading", bill_of_lading),
        ("country_of_origin_marking_evidence", country_of_origin_marking_evidence),
        ("certificate_of_origin", certificate_of_origin),
    ):
        for upload in uploads or []:
            extra.append((doc_type, upload.filename, await _read_upload(upload)))
    return extra


@router.post("/parse", response_model=IntakeResponse)
async def parse_intake_endpoint(
    prompt: Optional[str] = Form(default=None),
    shipment_date: Optional[str] = Form(default=None),
    allow_empty_draft: bool = Form(default=False),
    file: Optional[UploadFile] = File(default=None),
    commercial_invoice: Optional[UploadFile] = File(default=None),
    packing_list: Optional[UploadFile] = File(default=None),
    buyer_po: Optional[List[UploadFile]] = File(default=None),
    supplier_invoice: Optional[List[UploadFile]] = File(default=None),
    production_technical_specification: Optional[List[UploadFile]] = File(default=None),
    manufacturer_declaration: Optional[List[UploadFile]] = File(default=None),
    bill_of_lading: Optional[List[UploadFile]] = File(default=None),
    country_of_origin_marking_evidence: Optional[List[UploadFile]] = File(default=None),
    certificate_of_origin: Optional[List[UploadFile]] = File(default=None),
    user: Optional[AuthUser] = Depends(get_optional_current_user),
):
    try:
        extra_documents = await _collect_extra_documents(
            buyer_po=buyer_po,
            supplier_invoice=supplier_invoice,
            production_technical_specification=production_technical_specification,
            manufacturer_declaration=manufacturer_declaration,
            bill_of_lading=bill_of_lading,
            country_of_origin_marking_evidence=country_of_origin_marking_evidence,
            certificate_of_origin=certificate_of_origin,
        )
        return parse_intake(
            prompt_text=prompt,
            selected_date=shipment_date,
            file_bytes=await _read_upload(file),
            filename=file.filename if file else None,
            invoice_file_bytes=await _read_upload(commercial_invoice),
            invoice_filename=commercial_invoice.filename if commercial_invoice else None,
            packing_list_file_bytes=await _read_upload(packing_list),
            packing_list_filename=packing_list.filename if packing_list else None,
            extra_documents=extra_documents,
            owner_user_id=user.id if user else None,
            allow_empty_draft=allow_empty_draft,
        )
    except ValueError as exc:
        raise HTTPException(status_code=422, detail=str(exc)) from exc


@router.post("/{shipment_id}/documents", response_model=ShipmentRecordResponse)
async def add_shipment_documents_endpoint(
    shipment_id: str,
    prompt: Optional[str] = Form(default=None),
    replace_existing: bool = Form(default=False),
    replace_document_id: Optional[str] = Form(default=None),
    commercial_invoice: Optional[UploadFile] = File(default=None),
    packing_list: Optional[UploadFile] = File(default=None),
    buyer_po: Optional[List[UploadFile]] = File(default=None),
    supplier_invoice: Optional[List[UploadFile]] = File(default=None),
    production_technical_specification: Optional[List[UploadFile]] = File(default=None),
    manufacturer_declaration: Optional[List[UploadFile]] = File(default=None),
    bill_of_lading: Optional[List[UploadFile]] = File(default=None),
    country_of_origin_marking_evidence: Optional[List[UploadFile]] = File(default=None),
    certificate_of_origin: Optional[List[UploadFile]] = File(default=None),
    user: AuthUser = Depends(get_current_user),
):
    try:
        extra_documents = await _collect_extra_documents(
            buyer_po=buyer_po,
            supplier_invoice=supplier_invoice,
            production_technical_specification=production_technical_specification,
            manufacturer_declaration=manufacturer_declaration,
            bill_of_lading=bill_of_lading,
            country_of_origin_marking_evidence=country_of_origin_marking_evidence,
            certificate_of_origin=certificate_of_origin,
        )
        return add_documents_to_owned_shipment(
            shipment_id,
            owner_user_id=user.id,
            actor=user.username,
            prompt_text=prompt,
            replace_existing=replace_existing,
            replace_document_id=replace_document_id,
            invoice_file_bytes=await _read_upload(commercial_invoice),
            invoice_filename=commercial_invoice.filename if commercial_invoice else None,
            packing_list_file_bytes=await _read_upload(packing_list),
            packing_list_filename=packing_list.filename if packing_list else None,
            extra_documents=extra_documents,
        )
    except KeyError as exc:
        raise HTTPException(status_code=404, detail=str(exc)) from exc
    except ValueError as exc:
        raise HTTPException(status_code=422, detail=str(exc)) from exc


@router.get("/{shipment_id}/documents/{document_id}/download")
def download_shipment_document_endpoint(
    shipment_id: str,
    document_id: str,
    user: AuthUser = Depends(get_current_user),
):
    """Download or preview an uploaded shipment document owned by the active exporter."""
    try:
        authorize_shipment_access(shipment_id, user.id, user.role)
    except KeyError as exc:
        raise HTTPException(status_code=404, detail=str(exc)) from exc

    conn = get_connection()
    try:
        row = conn.execute(
            """
            SELECT original_filename, mime_type, stored_path
            FROM shipment_documents
            WHERE id = ? AND shipment_id = ? AND COALESCE(is_active, 1) = 1
            """,
            (document_id, shipment_id),
        ).fetchone()
    finally:
        conn.close()

    if not row or not row["stored_path"]:
        raise HTTPException(status_code=404, detail=f"Document {document_id} not found.")

    stored = Path(row["stored_path"]).resolve()
    uploads_root = settings.UPLOADS_DIR.resolve()
    try:
        stored.relative_to(uploads_root)
    except ValueError as exc:
        raise HTTPException(status_code=403, detail="Invalid document storage path.") from exc

    if not stored.exists():
        raise HTTPException(status_code=404, detail="Stored document file is unavailable.")

    safe_name = re.sub(r'["\\/\r\n]', "_", row["original_filename"] or "document")
    return Response(
        content=stored.read_bytes(),
        media_type=row["mime_type"] or "application/octet-stream",
        headers={"Content-Disposition": f'inline; filename="{safe_name}"'},
    )


@router.delete(
    "/{shipment_id}/documents/{document_id}",
    response_model=ShipmentRecordResponse,
)
def remove_shipment_document_endpoint(
    shipment_id: str,
    document_id: str,
    user: AuthUser = Depends(get_current_user),
):
    try:
        return remove_owned_shipment_document(
            shipment_id,
            document_id,
            owner_user_id=user.id,
            actor=user.username,
        )
    except KeyError as exc:
        raise HTTPException(status_code=404, detail=str(exc)) from exc
    except ValueError as exc:
        raise HTTPException(status_code=409, detail=str(exc)) from exc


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


@router.get("/{shipment_id}/workflow")
def get_shipment_workflow_endpoint(
    shipment_id: str,
    user: AuthUser = Depends(get_current_user),
):
    try:
        record = get_owned_shipment(shipment_id, user.id)
        return record.workflow_gate or build_workflow_status_report(
            record.shipment,
            doc_dna_report=load_doc_dna_report(shipment_id),
        )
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
