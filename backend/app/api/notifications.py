from typing import Optional

from fastapi import APIRouter, Header, HTTPException, Query

from app.database import get_connection

router = APIRouter()


@router.get("")
def list_exporter_notifications(
    unread_only: bool = Query(default=False),
    limit: int = Query(default=20, ge=1, le=100),
    offset: int = Query(default=0, ge=0),
    x_exporter_id: Optional[str] = Header(default=None),
    exporter_id: Optional[str] = Query(default=None),
):
    target_exporter = x_exporter_id or exporter_id
    if not target_exporter:
        raise HTTPException(status_code=401, detail="Authenticated exporter identity required.")

    conn = get_connection()
    try:
        where = "WHERE exporter_id = ?"
        params = [target_exporter]
        if unread_only:
            where += " AND is_read = 0"

        rows = conn.execute(
            f"""
            SELECT * FROM exporter_notifications
            {where}
            ORDER BY created_at DESC
            LIMIT ? OFFSET ?
            """,
            (*params, limit, offset),
        ).fetchall()

        unread_count = conn.execute(
            "SELECT COUNT(*) FROM exporter_notifications WHERE exporter_id = ? AND is_read = 0",
            (target_exporter,),
        ).fetchone()[0]

        return {
            "exporter_id": target_exporter,
            "unread_count": unread_count,
            "notifications": [dict(r) for r in rows],
        }
    finally:
        conn.close()


@router.get("/{notification_id}")
def get_notification_detail(
    notification_id: str,
    x_exporter_id: Optional[str] = Header(default=None),
    exporter_id: Optional[str] = Query(default=None),
):
    target_exporter = x_exporter_id or exporter_id
    if not target_exporter:
        raise HTTPException(status_code=401, detail="Authenticated exporter identity required.")

    conn = get_connection()
    try:
        row = conn.execute(
            "SELECT * FROM exporter_notifications WHERE id = ? AND exporter_id = ?",
            (notification_id, target_exporter),
        ).fetchone()
        if not row:
            raise HTTPException(status_code=404, detail="Notification not found.")
        return dict(row)
    finally:
        conn.close()


@router.post("/{notification_id}/read")
def mark_notification_read(
    notification_id: str,
    x_exporter_id: Optional[str] = Header(default=None),
    exporter_id: Optional[str] = Query(default=None),
):
    target_exporter = x_exporter_id or exporter_id
    if not target_exporter:
        raise HTTPException(status_code=401, detail="Authenticated exporter identity required.")

    conn = get_connection()
    try:
        cur = conn.execute(
            "UPDATE exporter_notifications SET is_read = 1 WHERE id = ? AND exporter_id = ?",
            (notification_id, target_exporter),
        )
        conn.commit()
        if cur.rowcount == 0:
            raise HTTPException(status_code=404, detail="Notification not found.")
        return {"id": notification_id, "is_read": True}
    finally:
        conn.close()


@router.post("/read-all")
def mark_all_notifications_read(
    x_exporter_id: Optional[str] = Header(default=None),
    exporter_id: Optional[str] = Query(default=None),
):
    target_exporter = x_exporter_id or exporter_id
    if not target_exporter:
        raise HTTPException(status_code=401, detail="Authenticated exporter identity required.")

    conn = get_connection()
    try:
        cur = conn.execute(
            "UPDATE exporter_notifications SET is_read = 1 WHERE exporter_id = ? AND is_read = 0",
            (target_exporter,),
        )
        conn.commit()
        return {"exporter_id": target_exporter, "marked_read": cur.rowcount}
    finally:
        conn.close()
