from typing import Optional

from fastapi import APIRouter, Body, Header, HTTPException, Query
from pydantic import BaseModel

from app.services.notification_ingestion import ingest_government_notification
from app.services.policy_repo import (
    create_policy_draft,
    edit_policy_draft,
    get_policy_history,
    list_policies,
    publish_policy,
    reject_policy_source,
    submit_policy_for_review,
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
    issuing_authority: Optional[str] = None
    source_document: Optional[str] = None
    document_hash: Optional[str] = None
    initial_verification_status: str = "unverified"


class PolicyVerifyRequest(BaseModel):
    source_url: Optional[str] = None
    notification_no: Optional[str] = None
    source_document: Optional[str] = None
    issuing_authority: Optional[str] = None
    document_hash: Optional[str] = None
    reviewer_attestation: Optional[str] = None


class PolicyReviewRequest(BaseModel):
    notes: Optional[str] = None


class PolicyRejectRequest(BaseModel):
    reason: str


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


@router.get("/shipments")
def list_all_shipments_for_admin(
    x_user_role: Optional[str] = Header(default=None),
):
    _require_policy_admin(x_user_role)
    from app.database import get_connection

    conn = get_connection()
    try:
        rows = conn.execute(
            """
            SELECT id, exporter_name, hs_code, destination_country, fob_value_inr,
                   shipment_date, status, created_at
            FROM shipments
            ORDER BY created_at DESC
            LIMIT 100
            """
        ).fetchall()
        return {"shipments": [dict(r) for r in rows]}
    finally:
        conn.close()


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
            issuing_authority=req.issuing_authority,
            source_document=req.source_document,
            document_hash=req.document_hash,
            initial_verification_status=req.initial_verification_status,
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


@router.post("/{version_id}/submit-review")
def submit_policy_review_endpoint(
    version_id: str,
    req: Optional[PolicyReviewRequest] = Body(default=None),
    x_user_role: Optional[str] = Header(default=None),
    x_user_id: Optional[str] = Header(default="policy_admin"),
):
    _require_policy_admin(x_user_role)
    try:
        return submit_policy_for_review(
            version_id=version_id,
            actor=x_user_id or "policy_admin",
            notes=req.notes if req else None,
        )
    except KeyError as exc:
        raise HTTPException(status_code=404, detail=str(exc)) from exc


@router.post("/{version_id}/reject")
def reject_policy_endpoint(
    version_id: str,
    req: PolicyRejectRequest,
    x_user_role: Optional[str] = Header(default=None),
    x_user_id: Optional[str] = Header(default="policy_admin"),
):
    _require_policy_admin(x_user_role)
    try:
        return reject_policy_source(
            version_id=version_id,
            actor=x_user_id or "policy_admin",
            reason=req.reason,
        )
    except KeyError as exc:
        raise HTTPException(status_code=404, detail=str(exc)) from exc
    except ValueError as exc:
        raise HTTPException(status_code=400, detail=str(exc)) from exc


@router.post("/{version_id}/verify")
def verify_policy_endpoint(
    version_id: str,
    req: Optional[PolicyVerifyRequest] = Body(default=None),
    x_user_role: Optional[str] = Header(default=None),
    x_user_id: Optional[str] = Header(default="policy_admin"),
):
    _require_policy_admin(x_user_role)
    try:
        return verify_policy_source(
            version_id=version_id,
            actor=x_user_id or "policy_admin",
            source_url=req.source_url if req else None,
            notification_no=req.notification_no if req else None,
            source_document=req.source_document if req else None,
            issuing_authority=req.issuing_authority if req else None,
            document_hash=req.document_hash if req else None,
            reviewer_attestation=req.reviewer_attestation if req else None,
        )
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
