"""Versioned Active-Rule Repository & Policy Lifecycle Service."""

import json
import re
import uuid
from datetime import date, datetime, timezone
from pathlib import Path
from typing import Any, Dict, List, Optional
from urllib.parse import urlparse

import yaml

from app.config import settings
from app.database import get_connection

VERIFICATION_STATUSES = {
    "unverified",
    "extracted_unverified",
    "pending_review",
    "verified",
    "rejected",
}

OFFICIAL_SOURCE_DOMAINS = (
    "dgft.gov.in",
    "cbic-gst.gov.in",
    "cbic.gov.in",
    "egazette.gov.in",
    "apeda.gov.in",
    "icegate.gov.in",
    "commerce.gov.in",
    "pib.gov.in",
)


def _is_official_source_url(url: str) -> bool:
    try:
        parsed = urlparse((url or "").strip())
    except Exception:
        return False
    if parsed.scheme.lower() != "https" or not parsed.netloc:
        return False
    host = parsed.netloc.split(":")[0].lower()
    if any(host == d or host.endswith(f".{d}") for d in OFFICIAL_SOURCE_DOMAINS):
        return True
    return host.endswith(".gov.in") or host.endswith(".nic.in")


def _append_verification_history(
    existing_json: Optional[str],
    status: str,
    actor: str,
    timestamp: str,
    note: str = "",
    details: Optional[Dict[str, Any]] = None,
) -> str:
    try:
        history = json.loads(existing_json or "[]")
        if not isinstance(history, list):
            history = []
    except Exception:
        history = []
    entry: Dict[str, Any] = {
        "status": status,
        "actor": actor,
        "timestamp": timestamp,
        "note": note,
    }
    if details:
        entry["details"] = details
    history.append(entry)
    return json.dumps(history)


def _now_iso() -> str:
    return datetime.now(timezone.utc).isoformat()


def _parse_date(val: Optional[str]) -> Optional[date]:
    if not val:
        return None
    return date.fromisoformat(str(val))


def seed_policies_if_empty(db_path: Optional[Path] = None) -> None:
    """Seed initial published policies from rules_seed.yaml if the policies table is empty."""
    conn = get_connection(db_path)
    try:
        count = conn.execute("SELECT COUNT(*) FROM policies").fetchone()[0]
        if count > 0:
            return

        rules_path = settings.DATA_DIR / "rules_seed.yaml"
        if not rules_path.exists():
            return
        seed = yaml.safe_load(rules_path.read_text(encoding="utf-8"))
        now = _now_iso()

        for rule in seed.get("rules", []):
            ver_status = rule.get("verification_status", "unverified")
            if ver_status == "verified" or rule.get("is_pilot", True):
                ver_status = "unverified"
            history_json = _append_verification_history(
                "[]",
                status=ver_status,
                actor="system_seed",
                timestamp=now,
                note="Seeded from rules_seed.yaml (pilot/demo data; not legally verified)",
            )
            for hs_code in rule.get("hs_codes", []):
                policy_id = f"POL-{rule['code']}-{hs_code}"
                version_id = rule["rule_id"] if len(rule.get("hs_codes", [])) == 1 else f"{rule['rule_id']}-{hs_code}"
                conn.execute(
                    """
                    INSERT OR IGNORE INTO policies (
                        version_id, policy_id, version_number, policy_name, scheme, code,
                        hs_prefix, rate_pct, cap_inr_per_unit, valid_from, valid_to,
                        notification_no, notification_date, source_url,
                        issuing_authority, source_document, document_hash,
                        reviewer_attestation, rejection_reason, verification_history_json,
                        verification_status, status, mutually_exclusive_with,
                        destinations_json, exporter_categories_json, supersedes_version_id,
                        created_by, verified_by, verified_at, published_by, published_at,
                        created_at, updated_at
                    ) VALUES (?, ?, ?, ?, ?, ?, ?, ?, ?, ?, ?, ?, ?, ?, ?, ?, ?, ?, ?, ?, ?, ?, ?, ?, ?, ?, ?, ?, ?, ?, ?, ?, ?)
                    """,
                    (
                        version_id,
                        policy_id,
                        1,
                        f"{rule['scheme']} ({rule['code']}) — HS {hs_code}",
                        rule["scheme"],
                        rule["code"],
                        hs_code,
                        float(rule.get("rate_pct", 0.0)),
                        rule.get("cap_inr_per_unit"),
                        rule["valid_from"],
                        rule.get("valid_to"),
                        rule["notification_no"],
                        rule["valid_from"],
                        rule.get("source_url") or "",
                        rule.get("issuing_authority"),
                        rule.get("source_document"),
                        rule.get("document_hash"),
                        None,
                        None,
                        history_json,
                        ver_status,
                        "published",
                        json.dumps(rule.get("mutually_exclusive_with", [])),
                        json.dumps(rule.get("destinations", [])),
                        json.dumps(rule.get("exporter_categories", [])),
                        rule.get("supersedes"),
                        "system_seed",
                        None,
                        None,
                        "system_seed",
                        now,
                        now,
                        now,
                    ),
                )
        conn.commit()
    finally:
        conn.close()


def list_policies(
    search: Optional[str] = None,
    scheme: Optional[str] = None,
    status: Optional[str] = None,
    db_path: Optional[Path] = None,
) -> List[Dict[str, Any]]:
    seed_policies_if_empty(db_path)
    conn = get_connection(db_path)
    try:
        query = "SELECT * FROM policies WHERE 1=1"
        params: List[Any] = []
        if search:
            query += " AND (policy_name LIKE ? OR hs_prefix LIKE ? OR notification_no LIKE ? OR code LIKE ?)"
            like = f"%{search}%"
            params.extend([like, like, like, like])
        if scheme:
            query += " AND scheme = ?"
            params.append(scheme)
        if status:
            query += " AND status = ?"
            params.append(status)
        query += " ORDER BY updated_at DESC, version_number DESC"
        rows = conn.execute(query, params).fetchall()
        results: List[Dict[str, Any]] = []
        for r in rows:
            item = dict(r)
            try:
                item["destinations"] = json.loads(item.get("destinations_json") or "[]")
            except Exception:
                item["destinations"] = []
            try:
                item["exporter_categories"] = json.loads(item.get("exporter_categories_json") or "[]")
            except Exception:
                item["exporter_categories"] = []
            try:
                item["mutually_exclusive_codes"] = json.loads(item.get("mutually_exclusive_with") or "[]")
            except Exception:
                item["mutually_exclusive_codes"] = []
            results.append(item)
        return results
    finally:
        conn.close()


def get_policy_history(policy_id: str, db_path: Optional[Path] = None) -> List[Dict[str, Any]]:
    conn = get_connection(db_path)
    try:
        rows = conn.execute(
            "SELECT * FROM policies WHERE policy_id = ? ORDER BY version_number DESC",
            (policy_id,),
        ).fetchall()
        return [dict(r) for r in rows]
    finally:
        conn.close()


def create_policy_draft(
    policy_name: str,
    scheme: str,
    code: str,
    hs_prefix: str,
    rate_pct: float,
    cap_inr_per_unit: Optional[float],
    valid_from: str,
    valid_to: Optional[str],
    notification_no: str,
    notification_date: Optional[str],
    source_url: str,
    created_by: str = "policy_admin",
    issuing_authority: Optional[str] = None,
    source_document: Optional[str] = None,
    document_hash: Optional[str] = None,
    initial_verification_status: str = "unverified",
    destinations: Optional[List[str]] = None,
    exporter_categories: Optional[List[str]] = None,
    mutually_exclusive_with: Optional[List[str]] = None,
    db_path: Optional[Path] = None,
) -> Dict[str, Any]:
    if not re.fullmatch(r"\d{4,8}", hs_prefix.strip()):
        raise ValueError("HS code / prefix must be 4 to 8 digits.")
    if not notification_no.strip() or not source_url.strip():
        raise ValueError("Official notification reference and source URL are required.")
    if initial_verification_status not in ("unverified", "extracted_unverified"):
        raise ValueError("New policy drafts must start as 'unverified' or 'extracted_unverified'.")
    d_from = _parse_date(valid_from)
    d_to = _parse_date(valid_to)
    if d_from and d_to and d_to < d_from:
        raise ValueError("Effective end date cannot be earlier than effective start date.")

    policy_id = f"POL-{code.upper()}-{hs_prefix}"
    version_id = f"VER-{uuid.uuid4().hex[:8].upper()}"
    now = _now_iso()
    history_json = _append_verification_history(
        "[]",
        status=initial_verification_status,
        actor=created_by,
        timestamp=now,
        note="Policy draft created",
    )

    conn = get_connection(db_path)
    try:
        conn.execute(
            """
            INSERT INTO policies (
                version_id, policy_id, version_number, policy_name, scheme, code,
                hs_prefix, rate_pct, cap_inr_per_unit, valid_from, valid_to,
                notification_no, notification_date, source_url,
                issuing_authority, source_document, document_hash,
                verification_history_json, verification_status,
                status, mutually_exclusive_with, destinations_json, exporter_categories_json,
                supersedes_version_id, created_by, created_at, updated_at
            ) VALUES (?, ?, ?, ?, ?, ?, ?, ?, ?, ?, ?, ?, ?, ?, ?, ?, ?, ?, ?, 'draft', ?, ?, ?, NULL, ?, ?, ?)
            """,
            (
                version_id,
                policy_id,
                1,
                policy_name.strip(),
                scheme.strip(),
                code.strip().upper(),
                hs_prefix.strip(),
                float(rate_pct),
                cap_inr_per_unit,
                valid_from,
                valid_to,
                notification_no.strip(),
                notification_date or valid_from,
                source_url.strip(),
                (issuing_authority or "").strip() or None,
                (source_document or "").strip() or None,
                (document_hash or "").strip() or None,
                history_json,
                initial_verification_status,
                json.dumps([c.strip().upper() for c in (mutually_exclusive_with or []) if c.strip()]),
                json.dumps([d.strip().upper() for d in (destinations or []) if d.strip()]),
                json.dumps([c.strip() for c in (exporter_categories or []) if c.strip()]),
                created_by,
                now,
                now,
            ),
        )
        conn.execute(
            """
            INSERT INTO audit_logs (shipment_id, actor, action, details_json, created_at)
            VALUES (NULL, ?, 'POLICY_CREATED', ?, ?)
            """,
            (created_by, json.dumps({"policy_id": policy_id, "version_id": version_id}), now),
        )
        conn.commit()
        row = conn.execute("SELECT * FROM policies WHERE version_id = ?", (version_id,)).fetchone()
        return dict(row)
    finally:
        conn.close()


def edit_policy_draft(
    version_id: str,
    updates: Dict[str, Any],
    actor: str = "policy_admin",
    db_path: Optional[Path] = None,
) -> Dict[str, Any]:
    """Edit a draft in place, or create a new draft version if the target is already published/superseded."""
    conn = get_connection(db_path)
    try:
        row = conn.execute("SELECT * FROM policies WHERE version_id = ?", (version_id,)).fetchone()
        if not row:
            raise KeyError(f"Policy version {version_id} not found.")
        existing = dict(row)
        now = _now_iso()

        if existing["status"] in ("published", "superseded"):
            # Immutable historical version: create a new draft version
            max_ver = conn.execute(
                "SELECT MAX(version_number) FROM policies WHERE policy_id = ?",
                (existing["policy_id"],),
            ).fetchone()[0] or 1
            new_version_id = f"VER-{uuid.uuid4().hex[:8].upper()}"
            new_history = _append_verification_history(
                "[]",
                status="unverified",
                actor=actor,
                timestamp=now,
                note=f"New draft version created from {version_id}",
            )
            conn.execute(
                """
                INSERT INTO policies (
                    version_id, policy_id, version_number, policy_name, scheme, code,
                    hs_prefix, rate_pct, cap_inr_per_unit, valid_from, valid_to,
                    notification_no, notification_date, source_url,
                    issuing_authority, source_document, document_hash,
                    verification_history_json, verification_status,
                    status, mutually_exclusive_with, supersedes_version_id,
                    created_by, created_at, updated_at
                ) VALUES (?, ?, ?, ?, ?, ?, ?, ?, ?, ?, ?, ?, ?, ?, ?, ?, ?, ?, 'unverified', 'draft', ?, ?, ?, ?, ?)
                """,
                (
                    new_version_id,
                    existing["policy_id"],
                    max_ver + 1,
                    updates.get("policy_name", existing["policy_name"]),
                    updates.get("scheme", existing["scheme"]),
                    updates.get("code", existing["code"]),
                    updates.get("hs_prefix", existing["hs_prefix"]),
                    float(updates.get("rate_pct", existing["rate_pct"])),
                    updates.get("cap_inr_per_unit", existing["cap_inr_per_unit"]),
                    updates.get("valid_from", existing["valid_from"]),
                    updates.get("valid_to", existing["valid_to"]),
                    updates.get("notification_no", existing["notification_no"]),
                    updates.get("notification_date", existing["notification_date"]),
                    updates.get("source_url", existing["source_url"]),
                    updates.get("issuing_authority", existing.get("issuing_authority")),
                    updates.get("source_document", existing.get("source_document")),
                    updates.get("document_hash", existing.get("document_hash")),
                    new_history,
                    existing["mutually_exclusive_with"],
                    version_id,
                    actor,
                    now,
                    now,
                ),
            )
            conn.execute(
                """
                INSERT INTO audit_logs (shipment_id, actor, action, details_json, created_at)
                VALUES (NULL, ?, 'POLICY_NEW_DRAFT_FROM_PUBLISHED', ?, ?)
                """,
                (actor, json.dumps({"policy_id": existing["policy_id"], "new_version_id": new_version_id, "from_version_id": version_id}), now),
            )
            conn.commit()
            new_row = conn.execute("SELECT * FROM policies WHERE version_id = ?", (new_version_id,)).fetchone()
            return dict(new_row)

        # Update draft/verified in place and reset verification_status to unverified
        updated_history = _append_verification_history(
            existing.get("verification_history_json"),
            status="unverified",
            actor=actor,
            timestamp=now,
            note="Policy draft edited; verification reset",
        )
        conn.execute(
            """
            UPDATE policies
            SET policy_name = ?, scheme = ?, code = ?, hs_prefix = ?,
                rate_pct = ?, cap_inr_per_unit = ?, valid_from = ?, valid_to = ?,
                notification_no = ?, notification_date = ?, source_url = ?,
                issuing_authority = ?, source_document = ?, document_hash = ?,
                reviewer_attestation = NULL, rejection_reason = NULL,
                verified_by = NULL, verified_at = NULL,
                verification_history_json = ?,
                verification_status = 'unverified', status = 'draft', updated_at = ?
            WHERE version_id = ?
            """,
            (
                updates.get("policy_name", existing["policy_name"]),
                updates.get("scheme", existing["scheme"]),
                updates.get("code", existing["code"]),
                updates.get("hs_prefix", existing["hs_prefix"]),
                float(updates.get("rate_pct", existing["rate_pct"])),
                updates.get("cap_inr_per_unit", existing["cap_inr_per_unit"]),
                updates.get("valid_from", existing["valid_from"]),
                updates.get("valid_to", existing["valid_to"]),
                updates.get("notification_no", existing["notification_no"]),
                updates.get("notification_date", existing["notification_date"]),
                updates.get("source_url", existing["source_url"]),
                updates.get("issuing_authority", existing.get("issuing_authority")),
                updates.get("source_document", existing.get("source_document")),
                updates.get("document_hash", existing.get("document_hash")),
                updated_history,
                now,
                version_id,
            ),
        )
        conn.execute(
            """
            INSERT INTO audit_logs (shipment_id, actor, action, details_json, created_at)
            VALUES (NULL, ?, 'POLICY_EDITED', ?, ?)
            """,
            (actor, json.dumps({"version_id": version_id}), now),
        )
        conn.commit()
        updated = conn.execute("SELECT * FROM policies WHERE version_id = ?", (version_id,)).fetchone()
        return dict(updated)
    finally:
        conn.close()


def submit_policy_for_review(
    version_id: str,
    actor: str = "policy_admin",
    notes: Optional[str] = None,
    db_path: Optional[Path] = None,
) -> Dict[str, Any]:
    """Transition an unverified or extracted_unverified policy to pending_review."""
    conn = get_connection(db_path)
    try:
        row = conn.execute("SELECT * FROM policies WHERE version_id = ?", (version_id,)).fetchone()
        if not row:
            raise KeyError(f"Policy version {version_id} not found.")
        pol = dict(row)
        now = _now_iso()
        history_json = _append_verification_history(
            pol.get("verification_history_json"),
            status="pending_review",
            actor=actor,
            timestamp=now,
            note=(notes or "Submitted for compliance verification review").strip(),
        )
        conn.execute(
            """
            UPDATE policies
            SET verification_status = 'pending_review',
                rejection_reason = NULL,
                verification_history_json = ?,
                updated_at = ?
            WHERE version_id = ?
            """,
            (history_json, now, version_id),
        )
        conn.execute(
            """
            INSERT INTO audit_logs (shipment_id, actor, action, details_json, created_at)
            VALUES (NULL, ?, 'POLICY_SUBMITTED_FOR_REVIEW', ?, ?)
            """,
            (actor, json.dumps({"version_id": version_id, "policy_id": pol["policy_id"]}), now),
        )
        conn.commit()
        return dict(conn.execute("SELECT * FROM policies WHERE version_id = ?", (version_id,)).fetchone())
    finally:
        conn.close()


def reject_policy_source(
    version_id: str,
    actor: str = "policy_admin",
    reason: str = "",
    db_path: Optional[Path] = None,
) -> Dict[str, Any]:
    """Mark a policy version as rejected during verification review."""
    clean_reason = (reason or "").strip()
    if not clean_reason:
        raise ValueError("Rejection reason is required.")
    conn = get_connection(db_path)
    try:
        row = conn.execute("SELECT * FROM policies WHERE version_id = ?", (version_id,)).fetchone()
        if not row:
            raise KeyError(f"Policy version {version_id} not found.")
        pol = dict(row)
        now = _now_iso()
        history_json = _append_verification_history(
            pol.get("verification_history_json"),
            status="rejected",
            actor=actor,
            timestamp=now,
            note=clean_reason,
        )
        conn.execute(
            """
            UPDATE policies
            SET verification_status = 'rejected',
                rejection_reason = ?,
                verified_by = NULL,
                verified_at = NULL,
                reviewer_attestation = NULL,
                verification_history_json = ?,
                updated_at = ?
            WHERE version_id = ?
            """,
            (clean_reason, history_json, now, version_id),
        )
        conn.execute(
            """
            INSERT INTO audit_logs (shipment_id, actor, action, details_json, created_at)
            VALUES (NULL, ?, 'POLICY_REJECTED', ?, ?)
            """,
            (actor, json.dumps({"version_id": version_id, "policy_id": pol["policy_id"], "reason": clean_reason}), now),
        )
        conn.commit()
        return dict(conn.execute("SELECT * FROM policies WHERE version_id = ?", (version_id,)).fetchone())
    finally:
        conn.close()


def verify_policy_source(
    version_id: str,
    actor: str = "policy_admin",
    source_url: Optional[str] = None,
    notification_no: Optional[str] = None,
    source_document: Optional[str] = None,
    issuing_authority: Optional[str] = None,
    document_hash: Optional[str] = None,
    reviewer_attestation: Optional[str] = None,
    db_path: Optional[Path] = None,
) -> Dict[str, Any]:
    """Verify a policy only when official source URL, notification no, source document, and reviewer attestation are present."""
    clean_actor = (actor or "").strip()
    if not clean_actor or clean_actor.lower() in ("system_seed", "system", "auto"):
        raise ValueError("Explicit human reviewer identity is required for policy verification.")

    conn = get_connection(db_path)
    try:
        row = conn.execute("SELECT * FROM policies WHERE version_id = ?", (version_id,)).fetchone()
        if not row:
            raise KeyError(f"Policy version {version_id} not found.")
        pol = dict(row)

        resolved_url = (source_url if source_url is not None else pol.get("source_url") or "").strip()
        resolved_notif = (notification_no if notification_no is not None else pol.get("notification_no") or "").strip()
        resolved_doc = (source_document if source_document is not None else pol.get("source_document") or "").strip()
        resolved_authority = (issuing_authority if issuing_authority is not None else pol.get("issuing_authority") or "").strip()
        resolved_hash = (document_hash if document_hash is not None else pol.get("document_hash") or "").strip()
        resolved_attestation = (reviewer_attestation or "").strip()

        if not resolved_notif:
            raise ValueError("Official notification number is required before marking a policy verified.")
        if not _is_official_source_url(resolved_url):
            raise ValueError(
                "Official government/regulatory HTTPS source URL (e.g. dgft.gov.in, cbic-gst.gov.in, egazette.gov.in) is required."
            )
        if not resolved_doc:
            raise ValueError("Official source document reference is required before marking a policy verified.")
        if len(resolved_attestation) < 10:
            raise ValueError("Explicit reviewer attestation (at least 10 characters) is required before marking a policy verified.")

        now = _now_iso()
        history_json = _append_verification_history(
            pol.get("verification_history_json"),
            status="verified",
            actor=clean_actor,
            timestamp=now,
            note=resolved_attestation,
            details={
                "source_url": resolved_url,
                "notification_no": resolved_notif,
                "source_document": resolved_doc,
                "issuing_authority": resolved_authority or None,
                "document_hash": resolved_hash or None,
            },
        )
        next_status = pol["status"] if pol["status"] == "published" else "verified"
        conn.execute(
            """
            UPDATE policies
            SET verification_status = 'verified',
                status = ?,
                source_url = ?,
                notification_no = ?,
                source_document = ?,
                issuing_authority = COALESCE(NULLIF(?, ''), issuing_authority),
                document_hash = COALESCE(NULLIF(?, ''), document_hash),
                reviewer_attestation = ?,
                rejection_reason = NULL,
                verification_history_json = ?,
                verified_by = ?,
                verified_at = ?,
                updated_at = ?
            WHERE version_id = ?
            """,
            (
                next_status,
                resolved_url,
                resolved_notif,
                resolved_doc,
                resolved_authority,
                resolved_hash,
                resolved_attestation,
                history_json,
                clean_actor,
                now,
                now,
                version_id,
            ),
        )
        conn.execute(
            """
            INSERT INTO audit_logs (shipment_id, actor, action, details_json, created_at)
            VALUES (NULL, ?, 'POLICY_VERIFIED', ?, ?)
            """,
            (
                clean_actor,
                json.dumps(
                    {
                        "version_id": version_id,
                        "policy_id": pol["policy_id"],
                        "source_document": resolved_doc,
                        "document_hash": resolved_hash or None,
                        "issuing_authority": resolved_authority or None,
                    }
                ),
                now,
            ),
        )
        conn.commit()
        return dict(conn.execute("SELECT * FROM policies WHERE version_id = ?", (version_id,)).fetchone())
    finally:
        conn.close()


def _compute_benefit_inr(fob_inr: float, rate_pct: float, qty: float, cap_per_unit: Optional[float]) -> float:
    raw = fob_inr * (rate_pct / 100.0)
    if cap_per_unit is not None:
        return round(min(raw, qty * float(cap_per_unit)), 2)
    return round(raw, 2)


def publish_policy(
    version_id: str,
    actor: str = "policy_admin",
    db_path: Optional[Path] = None,
) -> Dict[str, Any]:
    """Transactionally publish a verified policy version, supersede previous active version, and generate exporter alerts."""
    conn = get_connection(db_path)
    try:
        row = conn.execute("SELECT * FROM policies WHERE version_id = ?", (version_id,)).fetchone()
        if not row:
            raise KeyError(f"Policy version {version_id} not found.")
        pol = dict(row)

        if pol["verification_status"] != "verified":
            raise ValueError("Cannot publish an unverified policy. Verify source first.")
        if not pol.get("reviewer_attestation") or not pol.get("source_document") or pol.get("verified_by") == "system_seed":
            raise ValueError("Cannot publish without explicit reviewer attestation and official source document.")
        if pol["status"] == "published":
            raise ValueError("This policy version is already published.")
        if not re.fullmatch(r"\d{4,8}", str(pol["hs_prefix"])):
            raise ValueError("Invalid HS code/prefix.")
        if not _is_official_source_url(pol["source_url"]) or not pol["notification_no"]:
            raise ValueError("Missing or non-official source reference.")

        now = _now_iso()

        # Find previous published version for same scheme & hs_prefix
        prev_row = conn.execute(
            """
            SELECT * FROM policies
            WHERE scheme = ? AND hs_prefix = ? AND status = 'published' AND version_id != ?
            ORDER BY version_number DESC LIMIT 1
            """,
            (pol["scheme"], pol["hs_prefix"], version_id),
        ).fetchone()
        prev_pol = dict(prev_row) if prev_row else None

        if prev_pol:
            conn.execute(
                "UPDATE policies SET status = 'superseded', updated_at = ? WHERE version_id = ?",
                (now, prev_pol["version_id"]),
            )
            conn.execute(
                """
                INSERT INTO audit_logs (shipment_id, actor, action, details_json, created_at)
                VALUES (NULL, ?, 'POLICY_SUPERSEDED', ?, ?)
                """,
                (actor, json.dumps({"superseded_version_id": prev_pol["version_id"], "by_version_id": version_id}), now),
            )

        conn.execute(
            """
            UPDATE policies
            SET status = 'published', published_by = ?, published_at = ?,
                supersedes_version_id = COALESCE(supersedes_version_id, ?), updated_at = ?
            WHERE version_id = ?
            """,
            (actor, now, prev_pol["version_id"] if prev_pol else None, now, version_id),
        )

        # Impact detection & exporter notifications for open shipments
        open_shipments = conn.execute(
            "SELECT id, exporter_name, hs_code, fob_value_inr, shipment_date, twin_json FROM shipments WHERE hs_code LIKE ? AND status != 'approved'",
            (f"{pol['hs_prefix']}%",),
        ).fetchall()

        notifications_created = 0
        for shp in open_shipments:
            twin_data = json.loads(shp["twin_json"]) if shp["twin_json"] else {}
            qty = float(twin_data.get("quantity") or 1.0)
            fob = float(twin_data.get("fob_value_inr") or shp["fob_value_inr"] or 0.0)
            old_benefit = (
                _compute_benefit_inr(fob, float(prev_pol["rate_pct"]), qty, prev_pol["cap_inr_per_unit"])
                if prev_pol
                else 0.0
            )
            new_benefit = _compute_benefit_inr(fob, float(pol["rate_pct"]), qty, pol["cap_inr_per_unit"])
            impact_inr = round(new_benefit - old_benefit, 2)

            notif_id = f"NTF-{uuid.uuid4().hex[:8].upper()}"
            conn.execute(
                """
                INSERT OR IGNORE INTO exporter_notifications (
                    id, exporter_id, shipment_id, policy_id, old_version_id, new_version_id,
                    hs_code, scheme, title, message, effective_date, source_reference,
                    potential_impact_inr, is_read, created_at
                ) VALUES (?, ?, ?, ?, ?, ?, ?, ?, ?, ?, ?, ?, ?, 0, ?)
                """,
                (
                    notif_id,
                    shp["exporter_name"],
                    shp["id"],
                    pol["policy_id"],
                    prev_pol["version_id"] if prev_pol else None,
                    version_id,
                    shp["hs_code"] or pol["hs_prefix"],
                    pol["scheme"],
                    f"Policy Update: {pol['scheme']} ({pol['notification_no']})",
                    f"Estimated benefit impact of ₹{impact_inr:,.2f} on shipment {shp['id']} effective {pol['valid_from']}.",
                    pol["valid_from"],
                    pol["notification_no"],
                    impact_inr,
                    now,
                ),
            )
            notifications_created += 1

        conn.execute(
            """
            INSERT INTO audit_logs (shipment_id, actor, action, details_json, created_at)
            VALUES (NULL, ?, 'POLICY_PUBLISHED', ?, ?)
            """,
            (actor, json.dumps({"version_id": version_id, "policy_id": pol["policy_id"], "notifications_created": notifications_created}), now),
        )
        conn.commit()
        published_row = dict(conn.execute("SELECT * FROM policies WHERE version_id = ?", (version_id,)).fetchone())
        published_row["notifications_created"] = notifications_created
        return published_row
    except Exception:
        conn.rollback()
        raise
    finally:
        conn.close()
