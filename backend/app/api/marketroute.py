from datetime import date
from typing import Optional

from fastapi import APIRouter, File, Form, Header, HTTPException, Query, UploadFile
from pydantic import BaseModel

from app.database import get_connection
from app.schemas import ShipmentTwin
from app.services.intake_hs import _hydrate_twin_documents
from app.services.workflow_gate import WorkflowBlockedError, require_workflow_stage
from app.services.country_adapters import get_country_source_status, load_country_registry
from app.services.uae_ingestion import ingest_uae_documents, query_uae_tariff_records
from app.services.usa_ingestion import ingest_usa_documents, query_usa_tariff_records, retrieve_usa_rag_clauses
from app.services.import_eligibility import (
    check_destination_import_eligibility,
    ingest_official_import_document,
    list_import_documents,
    verify_import_document,
)
from app.services.trade_graph import (
    compare_market_routes,
    list_exporter_shipments,
    list_exporters,
    serialize_exporter_subgraph,
    serialize_react_flow,
)

router = APIRouter()


def _parse_selected_schemes(selected_schemes: Optional[str]) -> Optional[list[str]]:
    if not selected_schemes:
        return None
    items = [s.strip() for s in selected_schemes.split(",") if s.strip()]
    return items or None


@router.get("/compare")
def compare_routes_endpoint(
    hs_code: str = Query(..., description="Confirmed 8-digit ITC-HS code"),
    shipment_date: date = Query(default_factory=date.today, description="Shipment date (YYYY-MM-DD)"),
    exporter_category: Optional[str] = Query(default=None, description="Exporter category (DTA or AA/EOU/SEZ)"),
    origin_country: Optional[str] = Query(default=None, description="2-letter origin ISO code"),
    origin_country_verified: bool = Query(default=True, description="Whether origin country is verified"),
    selected_schemes: Optional[str] = Query(default=None, description="Comma-separated user-selected schemes"),
    destinations: Optional[str] = Query(default=None, description="Comma-separated 2-letter destination ISO codes"),
):
    return compare_market_routes(
        confirmed_hs8=hs_code,
        shipment_date=shipment_date,
        exporter_category=exporter_category,
        origin_country=origin_country,
        origin_country_verified=origin_country_verified,
        selected_schemes=_parse_selected_schemes(selected_schemes),
        destinations=_parse_selected_schemes(destinations),
    )


@router.get("/graph")
def trade_graph_endpoint(
    hs_code: str = Query(..., description="Confirmed 8-digit ITC-HS code"),
    dest_country: str = Query(default="DE", description="2-letter destination ISO code"),
    shipment_date: date = Query(default_factory=date.today, description="Shipment date (YYYY-MM-DD)"),
    exporter_category: Optional[str] = Query(default=None, description="Exporter category (DTA or AA/EOU/SEZ)"),
    origin_country: Optional[str] = Query(default=None, description="2-letter origin ISO code"),
    origin_country_verified: bool = Query(default=True, description="Whether origin country is verified"),
    selected_schemes: Optional[str] = Query(default=None, description="Comma-separated user-selected schemes"),
    shipment_id: Optional[str] = Query(default=None, description="Active shipment ID"),
):
    return serialize_react_flow(
        confirmed_hs8=hs_code,
        dest_country=dest_country,
        shipment_date=shipment_date,
        exporter_category=exporter_category,
        origin_country=origin_country,
        origin_country_verified=origin_country_verified,
        selected_schemes=_parse_selected_schemes(selected_schemes),
        shipment_id=shipment_id,
    )


@router.get("/exporters")
def list_exporters_endpoint():
    return {"exporters": list_exporters()}


@router.get("/exporters/{exporter_id}/shipments")
def list_exporter_shipments_endpoint(exporter_id: str):
    try:
        return {"exporter_id": exporter_id, "shipments": list_exporter_shipments(exporter_id)}
    except KeyError as exc:
        raise HTTPException(status_code=404, detail=str(exc)) from exc


@router.get("/exporter-graph")
def exporter_trade_graph_endpoint(
    exporter_id: str = Query(..., description="Logged-in exporter ID"),
    shipment_id: Optional[str] = Query(default=None, description="Selected shipment ID owned by exporter"),
    hs_code: Optional[str] = Query(default=None, description="Optional HS8 override"),
    dest_country: Optional[str] = Query(default=None, description="Optional 2-letter destination override"),
    shipment_date: Optional[date] = Query(default=None, description="Optional shipment date override"),
    origin_country: Optional[str] = Query(default=None, description="Optional 2-letter origin override"),
    selected_schemes: Optional[str] = Query(default=None, description="Comma-separated user-selected schemes"),
):
    if shipment_id:
        conn = get_connection()
        try:
            row = conn.execute(
                "SELECT owner_user_id, twin_json FROM shipments WHERE id = ?",
                (shipment_id,),
            ).fetchone()
            if row and row["owner_user_id"] is not None:
                twin = _hydrate_twin_documents(conn, ShipmentTwin.model_validate_json(row["twin_json"]))
                try:
                    require_workflow_stage(
                        twin,
                        required_stage="tradegraph",
                        requested_operation="MarketRoute trade graph lookup",
                    )
                except WorkflowBlockedError as exc:
                    raise HTTPException(status_code=exc.status_code, detail=exc.to_detail()) from exc
        finally:
            conn.close()

    try:
        return serialize_exporter_subgraph(
            exporter_id=exporter_id,
            shipment_id=shipment_id,
            hs_code=hs_code,
            dest_country=dest_country,
            shipment_date=shipment_date,
            origin_country=origin_country,
            selected_schemes=_parse_selected_schemes(selected_schemes),
        )
    except PermissionError as exc:
        raise HTTPException(status_code=403, detail=str(exc)) from exc
    except KeyError as exc:
        raise HTTPException(status_code=404, detail=str(exc)) from exc


class VerifyImportDocRequest(BaseModel):
    reviewer_attestation: str


@router.get("/countries")
def list_registered_countries_endpoint():
    """Return all dynamically registered destination countries and their official source manifests."""
    return {
        "countries": [
            {
                "iso_code": c["iso_code"],
                "country_name": c["country_name"],
                "adapter": c.get("adapter"),
                "customs_authority": c.get("manifest", {}).get("customs_authority"),
                "official_tariff_database_url": c.get("manifest", {}).get("official_tariff_database_url"),
                "verification_status": c.get("manifest", {}).get("verification_status", "NEEDS_REVIEW"),
            }
            for c in load_country_registry()
        ]
    }


@router.get("/import-eligibility")
def import_eligibility_endpoint(
    dest_country: str = Query(..., description="2-letter destination ISO code"),
    shipment_id: Optional[str] = Query(default=None, description="Confirmed shipment ID"),
    hs_code: Optional[str] = Query(default=None, description="Confirmed 8-digit Indian HS code"),
    product_description: Optional[str] = Query(default=None, description="Product description"),
    origin_country: str = Query(default="IN", description="Origin country ISO code"),
    shipment_date: Optional[date] = Query(default=None, description="Shipment date (YYYY-MM-DD)"),
    probe_live: bool = Query(default=True, description="Whether to query live official portals"),
    force_refresh: bool = Query(default=False, description="Bypass cache and revalidate official sources"),
):
    try:
        return check_destination_import_eligibility(
            dest_country=dest_country,
            indian_hs8=hs_code,
            product_description=product_description,
            origin_country=origin_country,
            shipment_date=shipment_date,
            shipment_id=shipment_id,
            probe_live=probe_live,
            force_refresh=force_refresh,
        )
    except KeyError as exc:
        raise HTTPException(status_code=404, detail=str(exc)) from exc
    except ValueError as exc:
        raise HTTPException(status_code=400, detail=str(exc)) from exc


@router.get("/import-eligibility/sources")
def get_import_eligibility_sources_endpoint(
    dest_country: str = Query(default="AE", description="2-letter ISO destination country"),
    probe_live: bool = Query(default=True, description="Probe live official URLs"),
):
    code = (dest_country or "AE").strip().upper()
    registered = {c["iso_code"].upper() for c in load_country_registry()}
    if registered and code not in registered:
        raise HTTPException(status_code=404, detail=f"Destination country '{code}' is not registered.")
    return get_country_source_status(code, probe_live=probe_live)


@router.post("/import-eligibility/sources/scan")
def scan_import_eligibility_sources_endpoint(
    dest_country: str = Query(default="AE", description="2-letter ISO destination country"),
    force: bool = Query(default=False, description="Force re-insertion of extracted records"),
):
    code = (dest_country or "AE").strip().upper()
    registered = {c["iso_code"].upper() for c in load_country_registry()}
    if registered and code not in registered:
        raise HTTPException(status_code=404, detail=f"Destination country '{code}' is not registered.")
    try:
        if code == "AE":
            res = ingest_uae_documents(force=force)
            status = get_country_source_status(code, probe_live=False)
            return {**status, "ingestion_status": res["ingestion_status"]}
        if code == "US":
            res = ingest_usa_documents(force=force)
            status = get_country_source_status(code, probe_live=False)
            return {**status, "ingestion_status": res["ingestion_status"]}
        return get_country_source_status(code, probe_live=False)
    except Exception as exc:
        raise HTTPException(status_code=500, detail=f"Document scan failed for {code}: {exc}") from exc


@router.post("/import-eligibility/sources/refresh")
def refresh_import_eligibility_sources_endpoint(
    dest_country: str = Query(default="AE", description="2-letter ISO destination country"),
):
    code = (dest_country or "AE").strip().upper()
    registered = {c["iso_code"].upper() for c in load_country_registry()}
    if registered and code not in registered:
        raise HTTPException(status_code=404, detail=f"Destination country '{code}' is not registered.")
    return get_country_source_status(code, probe_live=True)


@router.get("/import-eligibility/records")
def get_import_eligibility_records_endpoint(
    dest_country: str = Query(default="AE", description="2-letter ISO destination country"),
    hs_code: Optional[str] = Query(default=None, description="Optional HS8 prefix filter"),
    limit: int = Query(default=50, ge=1, le=200),
):
    code = (dest_country or "AE").strip().upper()
    registered = {c["iso_code"].upper() for c in load_country_registry()}
    if registered and code not in registered:
        raise HTTPException(status_code=404, detail=f"Destination country '{code}' is not registered.")
    if code == "AE":
        records = query_uae_tariff_records(hs_code=hs_code, limit=limit)
        return {"destination_country": code, "hs_code": hs_code, "count": len(records), "records": records}
    if code == "US":
        records = query_usa_tariff_records(hs_code=hs_code, limit=limit)
        return {"destination_country": code, "hs_code": hs_code, "count": len(records), "records": records}
    return {"destination_country": code, "hs_code": hs_code, "count": 0, "records": []}


@router.get("/import-eligibility/rag")
def get_import_eligibility_rag_endpoint(
    dest_country: str = Query(default="US", description="2-letter ISO destination country"),
    hs_code: str = Query(..., description="Confirmed 8-digit Indian HS code"),
    product_description: str = Query(default="", description="Product description"),
    origin_country: str = Query(default="IN", description="Origin ISO code"),
    top_k: int = Query(default=6, ge=1, le=20),
):
    code = (dest_country or "US").strip().upper()
    if code == "US":
        clauses = retrieve_usa_rag_clauses(
            indian_hs8=hs_code,
            product_description=product_description,
            origin_country=origin_country,
            top_k=top_k,
        )
        return {"destination_country": code, "hs_code": hs_code, "count": len(clauses), "clauses": clauses}
    return {"destination_country": code, "hs_code": hs_code, "count": 0, "clauses": []}


@router.get("/import-eligibility/documents")
def list_import_eligibility_documents_endpoint(
    dest_country: Optional[str] = Query(default=None),
    hs_code: Optional[str] = Query(default=None),
):
    return {"documents": list_import_documents(dest_country=dest_country, indian_hs8=hs_code)}


@router.post("/import-eligibility/documents")
async def upload_import_eligibility_document_endpoint(
    destination_country: str = Form(...),
    document_title: str = Form(...),
    issuing_authority: str = Form(...),
    notification_no: str = Form(...),
    source_url: str = Form(...),
    file: UploadFile = File(...),
    indian_hs8: Optional[str] = Form(default=None),
    dest_tariff_code: Optional[str] = Form(default=None),
    publication_date: Optional[str] = Form(default=None),
    effective_from: Optional[str] = Form(default=None),
    effective_to: Optional[str] = Form(default=None),
    restriction_status: str = Form(default="NEEDS_REVIEW"),
    conditions: Optional[str] = Form(default=None),
    certifications: Optional[str] = Form(default=None),
    labelling: Optional[str] = Form(default=None),
    india_conditions: Optional[str] = Form(default=None),
    page_or_section: Optional[str] = Form(default=None),
):
    raw_bytes = await file.read()
    split_items = lambda v: [x.strip() for x in (v or "").split(";") if x.strip()]
    try:
        return ingest_official_import_document(
            destination_country=destination_country,
            document_title=document_title,
            issuing_authority=issuing_authority,
            notification_no=notification_no,
            source_url=source_url,
            file_bytes=raw_bytes,
            filename=file.filename or "official_doc.pdf",
            indian_hs8=indian_hs8,
            dest_tariff_code=dest_tariff_code,
            publication_date=publication_date,
            effective_from=effective_from,
            effective_to=effective_to,
            restriction_status=restriction_status,  # type: ignore[arg-type]
            conditions=split_items(conditions),
            certifications=split_items(certifications),
            labelling=split_items(labelling),
            india_conditions=split_items(india_conditions),
            page_or_section=page_or_section,
        )
    except ValueError as exc:
        raise HTTPException(status_code=400, detail=str(exc)) from exc


@router.post("/import-eligibility/documents/{doc_id}/verify")
def verify_import_eligibility_document_endpoint(
    doc_id: str,
    req: VerifyImportDocRequest,
    x_user_id: Optional[str] = Header(default="compliance_reviewer"),
):
    try:
        return verify_import_document(
            doc_id=doc_id,
            actor=x_user_id or "compliance_reviewer",
            reviewer_attestation=req.reviewer_attestation,
        )
    except KeyError as exc:
        raise HTTPException(status_code=404, detail=str(exc)) from exc
    except ValueError as exc:
        raise HTTPException(status_code=400, detail=str(exc)) from exc
