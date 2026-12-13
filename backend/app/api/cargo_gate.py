from typing import List, Optional

from fastapi import APIRouter
from pydantic import BaseModel

from app.services.cargo_gate import evaluate_cargo_gate

router = APIRouter()


class CargoGateRequest(BaseModel):
    container_no: str
    container_type: str = "20FT"
    cargo_weight_kg: float
    packing_weight_kg: float
    tare_weight_kg: float
    weighbridge_slip_kg: float
    cargo_volume_cbm: float
    carton_numbers: Optional[List[int]] = None
    expected_carton_count: Optional[int] = None


@router.post("/check")
def check_cargo_gate_endpoint(req: CargoGateRequest):
    return evaluate_cargo_gate(**req.model_dump())
