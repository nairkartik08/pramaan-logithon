from datetime import date

from fastapi import APIRouter, Query

from app.services.trade_graph import compare_market_routes, serialize_react_flow

router = APIRouter()


@router.get("/compare")
def compare_routes_endpoint(
    hs_code: str = Query(..., description="Confirmed 8-digit ITC-HS code"),
    shipment_date: date = Query(default_factory=date.today, description="Shipment date (YYYY-MM-DD)"),
):
    return compare_market_routes(confirmed_hs8=hs_code, shipment_date=shipment_date)


@router.get("/graph")
def trade_graph_endpoint(
    hs_code: str = Query(..., description="Confirmed 8-digit ITC-HS code"),
    dest_country: str = Query(default="DE", description="2-letter destination ISO code"),
    shipment_date: date = Query(default_factory=date.today, description="Shipment date (YYYY-MM-DD)"),
):
    return serialize_react_flow(
        confirmed_hs8=hs_code,
        dest_country=dest_country,
        shipment_date=shipment_date,
    )
