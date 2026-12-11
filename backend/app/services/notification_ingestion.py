"""Modular Government Notification Ingestion Adapter (Phase 3)."""

import json
from abc import ABC, abstractmethod
from datetime import datetime, timezone
from pathlib import Path
from typing import Any, Dict, Optional

from app.database import get_connection
from app.services.policy_repo import create_policy_draft


class NotificationSourceAdapter(ABC):
    """Abstract adapter for official government notification sources (DGFT, CBIC, APEDA)."""

    @abstractmethod
    def fetch_and_parse(self, payload: Dict[str, Any]) -> Dict[str, Any]:
        """Normalize an incoming notification into draft policy fields."""


class ManualNotificationAdapter(NotificationSourceAdapter):
    """Manual / simulated notification ingestion adapter when no live govt API credentials exist."""

    def fetch_and_parse(self, payload: Dict[str, Any]) -> Dict[str, Any]:
        return {
            "source_mode": "manual_ingested",
            "notification_title": payload["notification_title"],
            "source_url": payload["source_url"],
            "notification_no": payload["notification_no"],
            "notification_date": payload["notification_date"],
            "scheme": payload["scheme"],
            "code": payload["code"],
            "hs_prefix": payload["hs_prefix"],
            "rate_pct": float(payload["rate_pct"]),
            "cap_inr_per_unit": payload.get("cap_inr_per_unit"),
            "valid_from": payload.get("valid_from") or payload["notification_date"],
            "valid_to": payload.get("valid_to"),
        }


def ingest_government_notification(
    payload: Dict[str, Any],
    actor: str = "policy_admin",
    adapter: Optional[NotificationSourceAdapter] = None,
    db_path: Optional[Path] = None,
) -> Dict[str, Any]:
    """Ingest a government notification into an UNVERIFIED draft policy version."""
    active_adapter = adapter or ManualNotificationAdapter()
    parsed = active_adapter.fetch_and_parse(payload)

    draft = create_policy_draft(
        policy_name=parsed["notification_title"],
        scheme=parsed["scheme"],
        code=parsed["code"],
        hs_prefix=parsed["hs_prefix"],
        rate_pct=parsed["rate_pct"],
        cap_inr_per_unit=parsed["cap_inr_per_unit"],
        valid_from=parsed["valid_from"],
        valid_to=parsed["valid_to"],
        notification_no=parsed["notification_no"],
        notification_date=parsed["notification_date"],
        source_url=parsed["source_url"],
        created_by=actor,
        db_path=db_path,
    )

    conn = get_connection(db_path)
    try:
        conn.execute(
            """
            INSERT INTO audit_logs (shipment_id, actor, action, details_json, created_at)
            VALUES (NULL, ?, 'NOTIFICATION_INGESTED', ?, ?)
            """,
            (
                actor,
                json.dumps({
                    "source_mode": parsed["source_mode"],
                    "notification_no": parsed["notification_no"],
                    "version_id": draft["version_id"],
                }),
                datetime.now(timezone.utc).isoformat(),
            ),
        )
        conn.commit()
    finally:
        conn.close()

    draft["source_mode"] = parsed["source_mode"]
    return draft
