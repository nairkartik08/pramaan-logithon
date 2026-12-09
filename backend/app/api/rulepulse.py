from datetime import date
from typing import Optional

from fastapi import APIRouter
from pydantic import BaseModel

from app.services.rule_pulse import simulate_rule_update

router = APIRouter()


class RuleSimulateRequest(BaseModel):
    notification_no: str
    effective_date: date
    target_hs_prefix: str
    new_rate_pct: float
    new_cap_inr_per_unit: Optional[float] = None


@router.post("/simulate")
def simulate_rule_endpoint(req: RuleSimulateRequest):
    return simulate_rule_update(
        notification_no=req.notification_no,
        effective_date=req.effective_date,
        target_hs_prefix=req.target_hs_prefix,
        new_rate_pct=req.new_rate_pct,
        new_cap_inr_per_unit=req.new_cap_inr_per_unit,
    )
