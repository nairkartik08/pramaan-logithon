"""SQLite database initialization and connection helper (WAL mode)."""

import json
import sqlite3
from datetime import datetime, timezone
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
                role TEXT NOT NULL CHECK (role IN ('Exporter', 'Compliance Reviewer', 'Policy Admin')),
                full_name TEXT,
                company_name TEXT,
                email TEXT,
                active INTEGER NOT NULL DEFAULT 1,
                created_at TEXT NOT NULL,
                updated_at TEXT NOT NULL
            );

            CREATE TABLE IF NOT EXISTS exporters (
                id TEXT PRIMARY KEY,
                exporter_name TEXT NOT NULL,
                exporter_category TEXT NOT NULL,
                registered_hs_codes_json TEXT NOT NULL,
                created_at TEXT NOT NULL
            );

            CREATE TABLE IF NOT EXISTS shipments (
                id TEXT PRIMARY KEY,
                owner_user_id TEXT REFERENCES users(id),
                exporter_id TEXT,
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
                mime_type TEXT,
                file_size INTEGER NOT NULL DEFAULT 0,
                stored_path TEXT NOT NULL,
                sha256_hash TEXT NOT NULL,
                extraction_status TEXT NOT NULL DEFAULT 'extracted',
                extracted_json TEXT,
                is_active INTEGER NOT NULL DEFAULT 1,
                superseded_by TEXT,
                uploaded_at TEXT NOT NULL,
                updated_at TEXT,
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

            CREATE TABLE IF NOT EXISTS policies (
                version_id TEXT PRIMARY KEY,
                policy_id TEXT NOT NULL,
                version_number INTEGER NOT NULL DEFAULT 1,
                policy_name TEXT NOT NULL,
                scheme TEXT NOT NULL,
                code TEXT NOT NULL,
                hs_prefix TEXT NOT NULL,
                rate_pct REAL NOT NULL DEFAULT 0.0,
                cap_inr_per_unit REAL,
                valid_from TEXT NOT NULL,
                valid_to TEXT,
                notification_no TEXT NOT NULL,
                notification_date TEXT,
                source_url TEXT NOT NULL,
                issuing_authority TEXT,
                source_document TEXT,
                document_hash TEXT,
                reviewer_attestation TEXT,
                rejection_reason TEXT,
                verification_history_json TEXT NOT NULL DEFAULT '[]',
                verification_status TEXT NOT NULL DEFAULT 'unverified',
                status TEXT NOT NULL DEFAULT 'draft',
                mutually_exclusive_with TEXT NOT NULL DEFAULT '[]',
                destinations_json TEXT NOT NULL DEFAULT '[]',
                exporter_categories_json TEXT NOT NULL DEFAULT '[]',
                supersedes_version_id TEXT,
                created_by TEXT NOT NULL DEFAULT 'admin',
                verified_by TEXT,
                verified_at TEXT,
                published_by TEXT,
                published_at TEXT,
                created_at TEXT NOT NULL,
                updated_at TEXT NOT NULL
            );

            CREATE TABLE IF NOT EXISTS exporter_notifications (
                id TEXT PRIMARY KEY,
                exporter_id TEXT NOT NULL,
                shipment_id TEXT NOT NULL,
                policy_id TEXT NOT NULL,
                old_version_id TEXT,
                new_version_id TEXT NOT NULL,
                hs_code TEXT NOT NULL,
                scheme TEXT NOT NULL,
                title TEXT NOT NULL,
                message TEXT NOT NULL,
                effective_date TEXT NOT NULL,
                source_reference TEXT NOT NULL,
                potential_impact_inr REAL NOT NULL DEFAULT 0.0,
                is_read INTEGER NOT NULL DEFAULT 0,
                created_at TEXT NOT NULL,
                UNIQUE(exporter_id, shipment_id, new_version_id)
            );

            CREATE TABLE IF NOT EXISTS destination_policies (
                id TEXT PRIMARY KEY,
                hs_prefix TEXT NOT NULL,
                product_category TEXT NOT NULL,
                origin_country TEXT NOT NULL DEFAULT 'IN',
                destination_country TEXT NOT NULL,
                effective_from TEXT NOT NULL,
                effective_to TEXT,
                import_restrictions_json TEXT NOT NULL DEFAULT '[]',
                required_certifications_json TEXT NOT NULL DEFAULT '[]',
                labelling_packaging_json TEXT NOT NULL DEFAULT '[]',
                trade_agreement TEXT NOT NULL DEFAULT 'MFN',
                rules_of_origin_json TEXT NOT NULL DEFAULT '{}',
                source_url TEXT NOT NULL DEFAULT '',
                document_reference TEXT NOT NULL DEFAULT '',
                verification_status TEXT NOT NULL DEFAULT 'unverified',
                created_at TEXT NOT NULL,
                updated_at TEXT NOT NULL
            );

            CREATE TABLE IF NOT EXISTS import_eligibility_documents (
                id TEXT PRIMARY KEY,
                destination_country TEXT NOT NULL,
                indian_hs8 TEXT,
                dest_tariff_code TEXT,
                document_title TEXT NOT NULL,
                issuing_authority TEXT NOT NULL,
                notification_no TEXT NOT NULL,
                source_url TEXT NOT NULL,
                publication_date TEXT,
                effective_from TEXT,
                effective_to TEXT,
                original_filename TEXT NOT NULL,
                stored_path TEXT NOT NULL,
                sha256_hash TEXT NOT NULL,
                extracted_text TEXT,
                ocr_used INTEGER NOT NULL DEFAULT 0,
                restriction_status TEXT NOT NULL DEFAULT 'NEEDS_REVIEW',
                conditions_json TEXT NOT NULL DEFAULT '[]',
                certifications_json TEXT NOT NULL DEFAULT '[]',
                labelling_json TEXT NOT NULL DEFAULT '[]',
                india_conditions_json TEXT NOT NULL DEFAULT '[]',
                page_or_section TEXT,
                verification_status TEXT NOT NULL DEFAULT 'extracted_unverified',
                reviewer_attestation TEXT,
                verified_by TEXT,
                verified_at TEXT,
                created_at TEXT NOT NULL
            );

            CREATE TABLE IF NOT EXISTS destination_source_cache (
                cache_key TEXT PRIMARY KEY,
                destination_country TEXT NOT NULL,
                indian_hs8 TEXT NOT NULL,
                payload_json TEXT NOT NULL,
                retrieved_at TEXT NOT NULL,
                expires_at TEXT NOT NULL
            );

            CREATE TABLE IF NOT EXISTS destination_tariff_records (
                id INTEGER PRIMARY KEY AUTOINCREMENT,
                destination_country TEXT NOT NULL,
                hs8 TEXT NOT NULL,
                dest_tariff_code TEXT NOT NULL,
                dest_tariff_formatted TEXT NOT NULL,
                description TEXT NOT NULL,
                arabic_description TEXT NOT NULL DEFAULT '',
                unit TEXT NOT NULL,
                duty_rate TEXT NOT NULL,
                prohibited INTEGER NOT NULL DEFAULT 0,
                is_incomplete INTEGER NOT NULL DEFAULT 0,
                page_number INTEGER NOT NULL,
                source_document TEXT NOT NULL,
                source_sha256 TEXT NOT NULL,
                effective_from TEXT,
                effective_to TEXT,
                verification_status TEXT NOT NULL DEFAULT 'EXTRACTED_UNVERIFIED',
                created_at TEXT NOT NULL
            );
            CREATE INDEX IF NOT EXISTS idx_dest_tariff_country_hs8
                ON destination_tariff_records(destination_country, hs8);
            CREATE INDEX IF NOT EXISTS idx_dest_tariff_sha256
                ON destination_tariff_records(source_sha256);
            CREATE TABLE IF NOT EXISTS truth_ledger (
                id TEXT PRIMARY KEY,
                shipment_id TEXT NOT NULL,
                field_name TEXT NOT NULL,
                field_value TEXT NOT NULL,
                source_doc TEXT NOT NULL,
                source_page INTEGER NOT NULL DEFAULT 1,
                ai_confidence REAL NOT NULL DEFAULT 1.0,
                is_human_override INTEGER NOT NULL DEFAULT 0,
                approved_by TEXT,
                approved_at TEXT,
                created_at TEXT NOT NULL,
                updated_at TEXT NOT NULL,
                UNIQUE(shipment_id, field_name)
            );

            CREATE TABLE IF NOT EXISTS documents (
                id TEXT PRIMARY KEY,
                shipment_id TEXT NOT NULL,
                type TEXT NOT NULL,
                version INTEGER NOT NULL DEFAULT 1,
                file_hash TEXT NOT NULL,
                state TEXT NOT NULL DEFAULT 'draft',
                created_at TEXT NOT NULL
            );

            CREATE TABLE IF NOT EXISTS claims (
                id TEXT PRIMARY KEY,
                document_id TEXT NOT NULL,
                shipment_id TEXT NOT NULL,
                field TEXT NOT NULL,
                line_item TEXT NOT NULL DEFAULT '1',
                value TEXT NOT NULL,
                unit TEXT NOT NULL DEFAULT '',
                page INTEGER NOT NULL DEFAULT 1,
                bbox TEXT NOT NULL DEFAULT '[]',
                confidence REAL NOT NULL DEFAULT 1.0,
                created_at TEXT NOT NULL
            );

            CREATE TABLE IF NOT EXISTS facts (
                id TEXT PRIMARY KEY,
                shipment_id TEXT NOT NULL,
                field TEXT NOT NULL,
                line_item TEXT NOT NULL DEFAULT '1',
                value TEXT NOT NULL,
                unit TEXT NOT NULL DEFAULT '',
                source_claim_id TEXT NOT NULL,
                approved_by TEXT,
                approved_at TEXT,
                version INTEGER NOT NULL DEFAULT 1,
                UNIQUE(shipment_id, field, line_item)
            );

            CREATE TABLE IF NOT EXISTS findings (
                id TEXT PRIMARY KEY,
                shipment_id TEXT NOT NULL,
                rule_id TEXT NOT NULL,
                severity TEXT NOT NULL,
                claim_ids TEXT NOT NULL DEFAULT '[]',
                message TEXT NOT NULL,
                money_at_risk_cents INTEGER NOT NULL DEFAULT 0,
                created_at TEXT NOT NULL
            );

            CREATE TABLE IF NOT EXISTS change_events (
                id TEXT PRIMARY KEY,
                shipment_id TEXT NOT NULL,
                source_document_id TEXT,
                field TEXT NOT NULL,
                old_value TEXT,
                new_value TEXT NOT NULL,
                status TEXT NOT NULL DEFAULT 'pending',
                created_at TEXT NOT NULL
            );

            CREATE INDEX IF NOT EXISTS idx_documents_shipment_type_state
                ON documents(shipment_id, type, state, created_at);
            CREATE INDEX IF NOT EXISTS idx_claims_shipment_field
                ON claims(shipment_id, field, document_id);
            CREATE INDEX IF NOT EXISTS idx_facts_shipment_field
                ON facts(shipment_id, field);
            """
        )
        user_columns = {
            row["name"] for row in conn.execute("PRAGMA table_info(users)").fetchall()
        }
        for column in ("full_name", "company_name", "email"):
            if column not in user_columns:
                conn.execute(f"ALTER TABLE users ADD COLUMN {column} TEXT")
        policy_columns = {
            row["name"] for row in conn.execute("PRAGMA table_info(policies)").fetchall()
        }
        for column, column_type in (
            ("issuing_authority", "TEXT"),
            ("source_document", "TEXT"),
            ("document_hash", "TEXT"),
            ("reviewer_attestation", "TEXT"),
            ("rejection_reason", "TEXT"),
            ("verification_history_json", "TEXT NOT NULL DEFAULT '[]'"),
            ("destinations_json", "TEXT NOT NULL DEFAULT '[]'"),
            ("exporter_categories_json", "TEXT NOT NULL DEFAULT '[]'"),
        ):
            if column not in policy_columns:
                conn.execute(f"ALTER TABLE policies ADD COLUMN {column} {column_type}")
        tariff_columns = {
            row["name"] for row in conn.execute("PRAGMA table_info(destination_tariff_records)").fetchall()
        }
        for column, column_type in (
            ("arabic_description", "TEXT NOT NULL DEFAULT ''"),
            ("is_incomplete", "INTEGER NOT NULL DEFAULT 0"),
        ):
            if column not in tariff_columns:
                conn.execute(f"ALTER TABLE destination_tariff_records ADD COLUMN {column} {column_type}")
        shipment_columns = {
            row["name"] for row in conn.execute("PRAGMA table_info(shipments)").fetchall()
        }
        for column, column_type in (
            ("owner_user_id", "TEXT REFERENCES users(id)"),
            ("exporter_id", "TEXT"),
            ("origin_city", "TEXT"),
            ("origin_country_inferred", "INTEGER NOT NULL DEFAULT 0"),
            ("origin_country_verified", "INTEGER NOT NULL DEFAULT 0"),
            ("incoterm", "TEXT"),
            ("payment_terms", "TEXT"),
            ("trade_agreement", "TEXT"),
            ("fob_value", "REAL"),
            ("workflow_state", "TEXT NOT NULL DEFAULT 'DRAFT'"),
            ("shipment_revision", "INTEGER NOT NULL DEFAULT 1"),
            ("doc_dna_passed", "INTEGER NOT NULL DEFAULT 0"),
            ("doc_dna_validated_rev", "INTEGER"),
            ("doc_dna_report_json", "TEXT"),
        ):
            if column not in shipment_columns:
                conn.execute(f"ALTER TABLE shipments ADD COLUMN {column} {column_type}")
        doc_columns = {
            row["name"]
            for row in conn.execute("PRAGMA table_info(shipment_documents)").fetchall()
        }
        for column, column_type in (
            ("mime_type", "TEXT"),
            ("file_size", "INTEGER NOT NULL DEFAULT 0"),
            ("extraction_status", "TEXT NOT NULL DEFAULT 'extracted'"),
            ("is_active", "INTEGER NOT NULL DEFAULT 1"),
            ("superseded_by", "TEXT"),
            ("updated_at", "TEXT"),
        ):
            if column not in doc_columns:
                conn.execute(
                    f"ALTER TABLE shipment_documents ADD COLUMN {column} {column_type}"
                )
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
                    exporter_id TEXT,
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

        _seed_default_exporters(conn)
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
                            id, username, password_hash, role, full_name, company_name, email, active, created_at, updated_at
                        ) VALUES (?, ?, ?, ?, ?, ?, ?, 1, ?, ?)
                        """,
                        (
                            f"USR-{uuid.uuid4().hex[:12].upper()}",
                            username,
                            hash_password(password),
                            role,
                            username,
                            "PRAMAAN Demo",
                            f"{username}@pramaan.local",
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


def _seed_default_exporters(conn: sqlite3.Connection) -> None:
    now = datetime.now(timezone.utc).isoformat()
    default_exporters = [
        ("EXP-TIRUPUR-01", "Tirupur Knitwear Exports", "DTA", ["61091000", "52094200"]),
        ("EXP-SURAT-02", "Surat Denim & Textiles SEZ", "AA / EOU / SEZ", ["52094200", "62052000"]),
        ("EXP-KOCHI-03", "Kochi Spice & Agro Exports", "DTA", ["09041130", "10063012", "08045020"]),
    ]
    for exp_id, name, category, hs_list in default_exporters:
        conn.execute(
            """
            INSERT OR IGNORE INTO exporters (id, exporter_name, exporter_category, registered_hs_codes_json, created_at)
            VALUES (?, ?, ?, ?, ?)
            """,
            (exp_id, name, category, json.dumps(hs_list), now),
        )

    default_shipments = [
        ("SHP-TIRUPUR-101", "EXP-TIRUPUR-01", "Tirupur Knitwear Exports", "DTA", "61091000", "DE", 5000000.0, 5000, "PCS", "2026-12-18", "5,000 cotton knit T-shirts from Tirupur to Germany"),
        ("SHP-SURAT-201", "EXP-SURAT-02", "Surat Denim & Textiles SEZ", "AA / EOU / SEZ", "52094200", "US", 3200000.0, 4000, "m2", "2026-11-20", "4,000 m2 woven cotton denim fabric to USA"),
        ("SHP-KOCHI-301", "EXP-KOCHI-03", "Kochi Spice & Agro Exports", "DTA", "10063012", "AE", 1800000.0, 10000, "kg", "2026-10-15", "10,000 kg Basmati rice to UAE"),
    ]
    for shp_id, exp_id, exp_name, exp_type, hs8, dest, fob, qty, unit, sdate, desc in default_shipments:
        twin = {
            "shipment_id": shp_id,
            "exporter_id": exp_id,
            "exporter_name": exp_name,
            "exporter_type": exp_type,
            "product_description": desc,
            "hs_code": hs8,
            "confirmed_hs8": hs8,
            "hs_confirmed": True,
            "origin_country": "IN",
            "destination_country": dest,
            "incoterm": "FOB",
            "fob_value_inr": fob,
            "quantity": qty,
            "unit": unit,
            "gross_weight_kg": qty * 1.05,
            "net_weight_kg": qty,
            "shipment_date": sdate,
            "status": "hs_confirmed",
        }
        conn.execute(
            """
            INSERT OR IGNORE INTO shipments (
                id, exporter_id, exporter_name, hs_code, hs_confirmed, origin_country,
                destination_country, incoterm, fob_value_inr, shipment_date, status,
                twin_json, created_at, updated_at
            ) VALUES (?, ?, ?, ?, 1, 'IN', ?, 'FOB', ?, ?, 'hs_confirmed', ?, ?, ?)
            """,
            (shp_id, exp_id, exp_name, hs8, dest, fob, sdate, json.dumps(twin), now, now),
        )
