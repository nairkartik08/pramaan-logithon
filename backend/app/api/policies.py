from typing import Optional

from fastapi import APIRouter, Header, HTTPException, Query
from pydantic import BaseModel

from app.services.notification_ingestion import ingest_government_notification
from app.services.policy_repo import (
    create_policy_draft,
    edit_policy_draft,
    get_policy_history,
    list_policies,
    publish_policy,
    verify_policy_source,
)

router = APIRouter()


def _require_policy_admin(x_user_role: Optional[str]) -> None:
    if (x_user_role or "").lower() != "policy_admin":
        raise HTTPException(
            status_code=403,
            detail="Policy Admin role required for this action.",
        )


class PolicyCreateRequest(BaseModel):
    policy_name: str
    scheme: str
    code: str
    hs_prefix: str
    rate_pct: float
    cap_inr_per_unit: Optional[float] = None
    valid_from: str
    valid_to: Optional[str] = None
    notification_no: str
    notification_date: Optional[str] = None
    source_url: str


class PolicyEditRequest(BaseModel):
    policy_name: Optional[str] = None
    scheme: Optional[str] = None
    code: Optional[str] = None
    hs_prefix: Optional[str] = None
    rate_pct: Optional[float] = None
    cap_inr_per_unit: Optional[float] = None
    valid_from: Optional[str] = None
    valid_to: Optional[str] = None
    notification_no: Optional[str] = None
    notification_date: Optional[str] = None
    source_url: Optional[str] = None


@router.get("")
def list_policies_endpoint(
    search: Optional[str] = Query(default=None),
    scheme: Optional[str] = Query(default=None),
    status: Optional[str] = Query(default=None),
):
    return {"policies": list_policies(search=search, scheme=scheme, status=status)}


@router.get("/{policy_id}/history")
def policy_history_endpoint(policy_id: str):
    return {"policy_id": policy_id, "versions": get_policy_history(policy_id)}


@router.post("")
def create_policy_endpoint(
    req: PolicyCreateRequest,
    x_user_role: Optional[str] = Header(default=None),
    x_user_id: Optional[str] = Header(default="policy_admin"),
):
    _require_policy_admin(x_user_role)
    try:
        return create_policy_draft(
            policy_name=req.policy_name,
            scheme=req.scheme,
            code=req.code,
            hs_prefix=req.hs_prefix,
            rate_pct=req.rate_pct,
            cap_inr_per_unit=req.cap_inr_per_unit,
            valid_from=req.valid_from,
            valid_to=req.valid_to,
            notification_no=req.notification_no,
            notification_date=req.notification_date,
            source_url=req.source_url,
            created_by=x_user_id or "policy_admin",
        )
    except ValueError as exc:
        raise HTTPException(status_code=400, detail=str(exc)) from exc


@router.put("/{version_id}")
def edit_policy_endpoint(
    version_id: str,
    req: PolicyEditRequest,
    x_user_role: Optional[str] = Header(default=None),
    x_user_id: Optional[str] = Header(default="policy_admin"),
):
    _require_policy_admin(x_user_role)
    try:
        updates = {k: v for k, v in req.model_dump().items() if v is not None}
        return edit_policy_draft(version_id=version_id, updates=updates, actor=x_user_id or "policy_admin")
    except KeyError as exc:
        raise HTTPException(status_code=404, detail=str(exc)) from exc


@router.post("/{version_id}/verify")
def verify_policy_endpoint(
    version_id: str,
    x_user_role: Optional[str] = Header(default=None),
    x_user_id: Optional[str] = Header(default="policy_admin"),
):
    _require_policy_admin(x_user_role)
    try:
        return verify_policy_source(version_id=version_id, actor=x_user_id or "policy_admin")
    except KeyError as exc:
        raise HTTPException(status_code=404, detail=str(exc)) from exc
    except ValueError as exc:
        raise HTTPException(status_code=400, detail=str(exc)) from exc


class NotificationIngestRequest(BaseModel):
    notification_title: str
    source_url: str
    notification_no: str
    notification_date: str
    scheme: str
    code: str
    hs_prefix: str
    rate_pct: float
    cap_inr_per_unit: Optional[float] = None
    valid_from: Optional[str] = None
    valid_to: Optional[str] = None


@router.post("/ingest")
def ingest_notification_endpoint(
    req: NotificationIngestRequest,
    x_user_role: Optional[str] = Header(default=None),
    x_user_id: Optional[str] = Header(default="policy_admin"),
):
    _require_policy_admin(x_user_role)
    try:
        return ingest_government_notification(
            payload=req.model_dump(),
            actor=x_user_id or "policy_admin",
        )
    except ValueError as exc:
        raise HTTPException(status_code=400, detail=str(exc)) from exc


@router.post("/{version_id}/publish")
def publish_policy_endpoint(
    version_id: str,
    x_user_role: Optional[str] = Header(default=None),
    x_user_id: Optional[str] = Header(default="policy_admin"),
):
    _require_policy_admin(x_user_role)
    try:
        return publish_policy(version_id=version_id, actor=x_user_id or "policy_admin")
    except KeyError as exc:
        raise HTTPException(status_code=404, detail=str(exc)) from exc
    except ValueError as exc:
        raise HTTPException(status_code=400, detail=str(exc)) from exc
