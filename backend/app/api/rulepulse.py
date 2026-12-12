from datetime import date
from typing import Optional

from fastapi import APIRouter
from pydantic import BaseModel

from app.services.rule_pulse import list_published_policies, simulate_rule_update

router = APIRouter()


class RuleSimulateRequest(BaseModel):
    notification_no: str
    effective_date: date
    target_hs_prefix: str
    new_rate_pct: float
    new_cap_inr_per_unit: Optional[float] = None
    policy_name: Optional[str] = None
    scheme: Optional[str] = None
    source_url: Optional[str] = None


@router.get("/policies")
def list_policies_endpoint():
    return {"policies": list_published_policies()}


@router.post("/simulate")
def simulate_rule_endpoint(req: RuleSimulateRequest):
    return simulate_rule_update(
        notification_no=req.notification_no,
        effective_date=req.effective_date,
        target_hs_prefix=req.target_hs_prefix,
        new_rate_pct=req.new_rate_pct,
        new_cap_inr_per_unit=req.new_cap_inr_per_unit,
        policy_name=req.policy_name,
        scheme=req.scheme,
        source_url=req.source_url,
    )
