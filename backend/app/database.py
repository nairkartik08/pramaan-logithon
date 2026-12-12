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
            CREATE TABLE IF NOT EXISTS users (
                id TEXT PRIMARY KEY,
                username TEXT NOT NULL UNIQUE,
                password_hash TEXT NOT NULL,
                role TEXT NOT NULL CHECK (role IN ('Exporter', 'Compliance Reviewer')),
                full_name TEXT,
                company_name TEXT,
                email TEXT,
                active INTEGER NOT NULL DEFAULT 1,
                created_at TEXT NOT NULL,
                updated_at TEXT NOT NULL
            );

            CREATE TABLE IF NOT EXISTS shipments (
                id TEXT PRIMARY KEY,
                owner_user_id TEXT REFERENCES users(id),
                exporter_name TEXT NOT NULL,
                iec_code TEXT,
                hs_code TEXT,
                hs_confirmed INTEGER NOT NULL DEFAULT 0,
                origin_city TEXT,
                origin_country TEXT NOT NULL DEFAULT 'IN',
                origin_country_inferred INTEGER NOT NULL DEFAULT 0,
                origin_country_verified INTEGER NOT NULL DEFAULT 0,
                destination_country TEXT NOT NULL,
                incoterm TEXT,
                payment_terms TEXT,
                trade_agreement TEXT,
                fob_value REAL,
                fob_value_inr REAL NOT NULL DEFAULT 0.0,
                fob_currency TEXT NOT NULL DEFAULT 'INR',
                gross_weight_kg REAL DEFAULT 0.0,
                net_weight_kg REAL DEFAULT 0.0,
                shipment_date TEXT,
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
        user_columns = {
            row["name"] for row in conn.execute("PRAGMA table_info(users)").fetchall()
        }
        for column in ("full_name", "company_name", "email"):
            if column not in user_columns:
                conn.execute(f"ALTER TABLE users ADD COLUMN {column} TEXT")
        shipment_columns = {
            row["name"] for row in conn.execute("PRAGMA table_info(shipments)").fetchall()
        }
        for column, column_type in (
            ("owner_user_id", "TEXT REFERENCES users(id)"),
            ("origin_city", "TEXT"),
            ("origin_country_inferred", "INTEGER NOT NULL DEFAULT 0"),
            ("origin_country_verified", "INTEGER NOT NULL DEFAULT 0"),
            ("incoterm", "TEXT"),
            ("payment_terms", "TEXT"),
            ("trade_agreement", "TEXT"),
            ("fob_value", "REAL"),
        ):
            if column not in shipment_columns:
                conn.execute(f"ALTER TABLE shipments ADD COLUMN {column} {column_type}")
        shipment_info = conn.execute("PRAGMA table_info(shipments)").fetchall()
        if any(row["name"] == "shipment_date" and row["notnull"] for row in shipment_info):
            # SQLite cannot drop NOT NULL in place. Rebuild this table while
            # preserving every row and retaining the child tables' FK targets.
            conn.execute("PRAGMA foreign_keys=OFF")
            conn.execute("BEGIN IMMEDIATE")
            conn.execute(
                """
                CREATE TABLE shipments_nullable_date (
                    id TEXT PRIMARY KEY,
                    owner_user_id TEXT REFERENCES users(id),
                    exporter_name TEXT NOT NULL,
                    iec_code TEXT,
                    hs_code TEXT,
                    hs_confirmed INTEGER NOT NULL DEFAULT 0,
                    origin_city TEXT,
                    origin_country TEXT NOT NULL DEFAULT 'IN',
                    origin_country_inferred INTEGER NOT NULL DEFAULT 0,
                    origin_country_verified INTEGER NOT NULL DEFAULT 0,
                    destination_country TEXT NOT NULL,
                    incoterm TEXT,
                    payment_terms TEXT,
                    trade_agreement TEXT,
                    fob_value REAL,
                    fob_value_inr REAL NOT NULL DEFAULT 0.0,
                    fob_currency TEXT NOT NULL DEFAULT 'INR',
                    gross_weight_kg REAL DEFAULT 0.0,
                    net_weight_kg REAL DEFAULT 0.0,
                    shipment_date TEXT,
                    status TEXT NOT NULL DEFAULT 'draft',
                    twin_json TEXT NOT NULL,
                    created_at TEXT NOT NULL,
                    updated_at TEXT NOT NULL
                )
                """
            )
            column_names = [row["name"] for row in shipment_info]
            quoted_columns = ", ".join(f'"{name}"' for name in column_names)
            conn.execute(
                f"INSERT INTO shipments_nullable_date ({quoted_columns}) "
                f"SELECT {quoted_columns} FROM shipments"
            )
            conn.execute("DROP TABLE shipments")
            conn.execute("ALTER TABLE shipments_nullable_date RENAME TO shipments")
            conn.execute(
                "CREATE INDEX IF NOT EXISTS idx_shipments_owner_created "
                "ON shipments(owner_user_id, created_at DESC)"
            )
            conn.commit()
            conn.execute("PRAGMA foreign_keys=ON")
        conn.execute(
            """
            CREATE INDEX IF NOT EXISTS idx_shipments_owner_created
            ON shipments(owner_user_id, created_at DESC)
            """
        )
        conn.execute(
            """
            CREATE UNIQUE INDEX IF NOT EXISTS idx_users_email_unique
            ON users(email COLLATE NOCASE)
            WHERE email IS NOT NULL AND email != ''
            """
        )
        conn.commit()

        try:
            from app.auth import hash_password

            username = settings.AUTH_BOOTSTRAP_USERNAME.strip()
            password = settings.AUTH_BOOTSTRAP_PASSWORD
            role = settings.AUTH_BOOTSTRAP_ROLE.strip()
            if username and password and role in ("Exporter", "Compliance Reviewer"):
                row = conn.execute(
                    "SELECT id FROM users WHERE username = ?",
                    (username,),
                ).fetchone()
                if not row:
                    import uuid
                    from datetime import datetime, timezone

                    now = datetime.now(timezone.utc).isoformat()
                    conn.execute(
                        """
                        INSERT INTO users (
                            id, username, password_hash, role, active, created_at, updated_at
                        ) VALUES (?, ?, ?, ?, 1, ?, ?)
                        """,
                        (
                            f"USR-{uuid.uuid4().hex[:12].upper()}",
                            username,
                            hash_password(password),
                            role,
                            now,
                            now,
                        ),
                    )
                    conn.commit()
        except Exception:
            conn.rollback()
            raise
    finally:
        conn.close()
