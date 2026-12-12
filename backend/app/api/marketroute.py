from datetime import date
from typing import Optional

from fastapi import APIRouter, HTTPException, Query

from app.database import get_connection
from app.schemas import ShipmentTwin
from app.services.intake_hs import _hydrate_twin_documents
from app.services.workflow_gate import WorkflowBlockedError, require_workflow_stage
from app.services.trade_graph import (
    compare_market_routes,
    list_exporter_shipments,
    list_exporters,
    serialize_exporter_subgraph,
    serialize_react_flow,
)

router = APIRouter()


@router.get("/compare")
def compare_routes_endpoint(
    hs_code: str = Query(..., description="Confirmed 8-digit ITC-HS code"),
    shipment_date: date = Query(default_factory=date.today, description="Shipment date (YYYY-MM-DD)"),
    exporter_category: Optional[str] = Query(default=None, description="Exporter category (DTA or AA/EOU/SEZ)"),
):
    return compare_market_routes(
        confirmed_hs8=hs_code,
        shipment_date=shipment_date,
        exporter_category=exporter_category,
    )


@router.get("/graph")
def trade_graph_endpoint(
    hs_code: str = Query(..., description="Confirmed 8-digit ITC-HS code"),
    dest_country: str = Query(default="DE", description="2-letter destination ISO code"),
    shipment_date: date = Query(default_factory=date.today, description="Shipment date (YYYY-MM-DD)"),
    exporter_category: Optional[str] = Query(default=None, description="Exporter category (DTA or AA/EOU/SEZ)"),
):
    return serialize_react_flow(
        confirmed_hs8=hs_code,
        dest_country=dest_country,
        shipment_date=shipment_date,
        exporter_category=exporter_category,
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
        )
    except PermissionError as exc:
        raise HTTPException(status_code=403, detail=str(exc)) from exc
    except KeyError as exc:
        raise HTTPException(status_code=404, detail=str(exc)) from exc
