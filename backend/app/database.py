"""SQLite database initialization and connection helper (WAL mode)."""

import sqlite3
from pathlib import Path
from typing import Optional

from app.config import settings


def get_connection(db_path: Optional[Path] = None) -> sqlite3.Connection:
    target = db_path or settings.DATABASE_PATH
    conn = sqlite3.connect(str(target), check_same_thread=False)
    conn.row_factory = sqlite3.Row
    conn.execute("PRAGMA journal_mode=WAL;")
    conn.execute("PRAGMA foreign_keys=ON;")
    return conn


def init_db(db_path: Optional[Path] = None) -> None:
    conn = get_connection(db_path)
    try:
        conn.executescript(
            """
            CREATE TABLE IF NOT EXISTS shipments (
                id TEXT PRIMARY KEY,
                exporter_name TEXT NOT NULL,
                iec_code TEXT,
                hs_code TEXT,
                hs_confirmed INTEGER NOT NULL DEFAULT 0,
                origin_country TEXT NOT NULL DEFAULT 'IN',
                destination_country TEXT NOT NULL,
                incoterm TEXT,
                fob_value_inr REAL NOT NULL DEFAULT 0.0,
                fob_currency TEXT NOT NULL DEFAULT 'INR',
                gross_weight_kg REAL DEFAULT 0.0,
                net_weight_kg REAL DEFAULT 0.0,
                shipment_date TEXT NOT NULL,
                status TEXT NOT NULL DEFAULT 'draft',
                twin_json TEXT NOT NULL,
                created_at TEXT NOT NULL,
                updated_at TEXT NOT NULL
            );

            CREATE TABLE IF NOT EXISTS shipment_documents (
                id TEXT PRIMARY KEY,
                shipment_id TEXT NOT NULL,
                doc_type TEXT NOT NULL,
                original_filename TEXT NOT NULL,
                stored_path TEXT NOT NULL,
                sha256_hash TEXT NOT NULL,
                extracted_json TEXT,
                uploaded_at TEXT NOT NULL,
                FOREIGN KEY (shipment_id) REFERENCES shipments(id) ON DELETE CASCADE
            );

            CREATE TABLE IF NOT EXISTS assessments (
                id TEXT PRIMARY KEY,
                shipment_id TEXT NOT NULL,
                rule_snapshot_id TEXT NOT NULL,
                passport_json TEXT NOT NULL,
                readiness_score REAL NOT NULL DEFAULT 0.0,
                approval_status TEXT NOT NULL DEFAULT 'pending',
                approved_by TEXT,
                approved_at TEXT,
                created_at TEXT NOT NULL,
                FOREIGN KEY (shipment_id) REFERENCES shipments(id) ON DELETE CASCADE
            );

            CREATE TABLE IF NOT EXISTS rule_versions (
                id TEXT PRIMARY KEY,
                rule_id TEXT NOT NULL,
                version TEXT NOT NULL,
                valid_from TEXT NOT NULL,
                valid_to TEXT,
                supersedes TEXT,
                notification_no TEXT NOT NULL,
                source_url TEXT,
                verification_status TEXT NOT NULL DEFAULT 'verified',
                rule_yaml_json TEXT NOT NULL,
                created_at TEXT NOT NULL
            );

            CREATE TABLE IF NOT EXISTS rulepulse_alerts (
                id TEXT PRIMARY KEY,
                rule_id TEXT NOT NULL,
                severity TEXT NOT NULL,
                title TEXT NOT NULL,
                summary TEXT NOT NULL,
                effective_date TEXT NOT NULL,
                affected_hs_codes TEXT NOT NULL,
                status TEXT NOT NULL DEFAULT 'active',
                created_at TEXT NOT NULL
            );

            CREATE TABLE IF NOT EXISTS audit_logs (
                id INTEGER PRIMARY KEY AUTOINCREMENT,
                shipment_id TEXT,
                actor TEXT NOT NULL,
                action TEXT NOT NULL,
                details_json TEXT,
                created_at TEXT NOT NULL
            );
            """
        )
        conn.commit()
    finally:
        conn.close()
