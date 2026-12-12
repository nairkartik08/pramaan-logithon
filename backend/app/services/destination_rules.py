"""Versioned, HS-specific destination-country policy and Rules of Origin repository."""

import json
import uuid
from datetime import date, datetime, timezone
from pathlib import Path
from typing import Any, Dict, List, Optional

from app.database import get_connection

COUNTRY_NAMES: Dict[str, str] = {
    "DE": "Germany (EU)",
    "AE": "United Arab Emirates",
    "US": "United States",
    "GB": "United Kingdom",
    "AU": "Australia",
    "JP": "Japan",
    "SG": "Singapore",
    "FR": "France (EU)",
    "NL": "Netherlands (EU)",
    "CA": "Canada",
}

# Initial development seed rules — explicitly marked 'unverified' until legally attested.
# Scoped by HS prefix and product category (never generic country-wide stubs).
DEFAULT_DESTINATION_SEED: List[Dict[str, Any]] = [
    {
        "id": "DEST-DE-TEXTILE-61",
        "hs_prefix": "61",
        "product_category": "Knitted Apparel & Textiles",
        "origin_country": "IN",
        "destination_country": "DE",
        "effective_from": "2024-01-01",
        "effective_to": None,
        "import_restrictions": ["EU REACH Annex XVII Restricted Substances (azo dyes, nickel, phthalates)"],
        "required_certifications": ["Commercial Invoice", "Packing List", "Bill of Lading", "Certificate of Origin (Non-Preferential)", "EU REACH Compliance Declaration"],
        "labelling_packaging": ["EU Textile Labelling Regulation (EU) No 1007/2011 fiber composition label"],
        "trade_agreement": "MFN (India-EU BTIA under negotiation; GSP withdrawn for Ch. 61)",
        "rules_of_origin": {"supported": False, "criteria": None, "note": "MFN tariff applies; no active preferential RoO."},
        "source_url": "https://trade.ec.europa.eu/access-to-markets/",
        "document_reference": "EU Regulation 1007/2011 & REACH Annex XVII (dev seed)",
        "verification_status": "unverified",
    },
    {
        "id": "DEST-DE-COTTON-52",
        "hs_prefix": "52",
        "product_category": "Cotton Woven Fabrics",
        "origin_country": "IN",
        "destination_country": "DE",
        "effective_from": "2024-01-01",
        "effective_to": None,
        "import_restrictions": ["EU REACH chemical compliance for dyed/finished fabrics"],
        "required_certifications": ["Commercial Invoice", "Packing List", "Bill of Lading", "Certificate of Origin (Non-Preferential)"],
        "labelling_packaging": ["Bale/roll fiber & GSM specification marking"],
        "trade_agreement": "MFN (No active India-EU FTA)",
        "rules_of_origin": {"supported": False, "criteria": None},
        "source_url": "https://trade.ec.europa.eu/access-to-markets/",
        "document_reference": "EU TARIC Ch. 52 Reference (dev seed)",
        "verification_status": "unverified",
    },
    {
        "id": "DEST-AE-TEXTILE-61",
        "hs_prefix": "61",
        "product_category": "Knitted Apparel & Textiles",
        "origin_country": "IN",
        "destination_country": "AE",
        "effective_from": "2022-05-01",
        "effective_to": None,
        "import_restrictions": [],
        "required_certifications": ["Commercial Invoice", "Packing List", "Bill of Lading", "India-UAE CEPA Certificate of Origin (EIA/FIEO)"],
        "labelling_packaging": ["Country of Origin 'Made in India' permanent garment label"],
        "trade_agreement": "India-UAE CEPA",
        "rules_of_origin": {"supported": True, "criteria": "CTH + RVC 40%", "requires_origin_verified": True},
        "source_url": "https://commerce.gov.in/",
        "document_reference": "India-UAE CEPA Annex 3A Product Specific Rules (dev seed)",
        "verification_status": "unverified",
    },
    {
        "id": "DEST-AE-AGRI-10",
        "hs_prefix": "10",
        "product_category": "Cereals / Basmati Rice",
        "origin_country": "IN",
        "destination_country": "AE",
        "effective_from": "2022-05-01",
        "effective_to": None,
        "import_restrictions": ["UAE MOCCAE Phytosanitary & pesticide residue MRL limits"],
        "required_certifications": ["Commercial Invoice", "Packing List", "Bill of Lading", "Phytosanitary Certificate", "India-UAE CEPA Certificate of Origin"],
        "labelling_packaging": ["Arabic/English food grade packaging with harvest/expiry dates"],
        "trade_agreement": "India-UAE CEPA",
        "rules_of_origin": {"supported": True, "criteria": "WO (Wholly Obtained in India)", "requires_origin_verified": True},
        "source_url": "https://commerce.gov.in/",
        "document_reference": "India-UAE CEPA & UAE MOCCAE Import Guide (dev seed)",
        "verification_status": "unverified",
    },
    {
        "id": "DEST-US-TEXTILE-61",
        "hs_prefix": "61",
        "product_category": "Knitted Apparel & Textiles",
        "origin_country": "IN",
        "destination_country": "US",
        "effective_from": "2024-01-01",
        "effective_to": None,
        "import_restrictions": ["UFLPA forced-labor supply chain traceability attestation", "CPSIA children's apparel lead/flammability limits"],
        "required_certifications": ["Commercial Invoice", "Packing List", "Bill of Lading", "Importer Security Filing (ISF 10+2)"],
        "labelling_packaging": ["19 CFR 134 Country of Origin marking & FTC Textile Fiber Products Identification Act label"],
        "trade_agreement": "MFN (No active India-US FTA)",
        "rules_of_origin": {"supported": False, "criteria": None},
        "source_url": "https://www.cbp.gov/trade",
        "document_reference": "19 CFR 134 & FTC Textile Rules (dev seed)",
        "verification_status": "unverified",
    },
    {
        "id": "DEST-AU-TEXTILE-61",
        "hs_prefix": "61",
        "product_category": "Knitted Apparel & Textiles",
        "origin_country": "IN",
        "destination_country": "AU",
        "effective_from": "2022-12-29",
        "effective_to": None,
        "import_restrictions": [],
        "required_certifications": ["Commercial Invoice", "Packing List", "Bill of Lading", "IndAus ECTA Certificate of Origin"],
        "labelling_packaging": ["Australian Commerce (Trade Descriptions) Act origin & care label"],
        "trade_agreement": "India-Australia ECTA",
        "rules_of_origin": {"supported": True, "criteria": "CTSH + RVC 35%", "requires_origin_verified": True},
        "source_url": "https://commerce.gov.in/",
        "document_reference": "India-Australia ECTA Annex 4B Rules of Origin (dev seed)",
        "verification_status": "unverified",
    },
    {
        "id": "DEST-GB-MACHINERY-84",
        "hs_prefix": "84",
        "product_category": "Industrial Machinery & Water Heaters",
        "origin_country": "IN",
        "destination_country": "GB",
        "effective_from": "2024-01-01",
        "effective_to": None,
        "import_restrictions": ["UKCA / CE electrical safety & electromagnetic compatibility compliance"],
        "required_certifications": ["Commercial Invoice", "Packing List", "Bill of Lading", "UKCA/CE Declaration of Conformity"],
        "labelling_packaging": ["UKCA / CE mark and rated voltage/wattage nameplate"],
        "trade_agreement": "MFN (India-UK FTA under negotiation)",
        "rules_of_origin": {"supported": False, "criteria": None},
        "source_url": "https://www.gov.uk/guidance/import-goods-into-the-uk",
        "document_reference": "UK Trade Tariff Ch. 84 & UKCA Guidance (dev seed)",
        "verification_status": "unverified",
    },
    {
        "id": "DEST-AE-STEEL-73",
        "hs_prefix": "73",
        "product_category": "Stainless Steel Sanitary Ware & Kitchen Sinks",
        "origin_country": "IN",
        "destination_country": "AE",
        "effective_from": "2022-05-01",
        "effective_to": None,
        "import_restrictions": ["UAE MoIAT / ESMA conformity check for sanitary & plumbing fixtures"],
        "required_certifications": ["Commercial Invoice", "Packing List", "Bill of Lading", "India-UAE CEPA Certificate of Origin (EIA/FIEO)"],
        "labelling_packaging": ["Permanent 'Made in India' origin marking and grade/dimension label"],
        "trade_agreement": "India-UAE CEPA",
        "rules_of_origin": {"supported": True, "criteria": "CTH + RVC 40%", "requires_origin_verified": True},
        "source_url": "https://commerce.gov.in/",
        "document_reference": "India-UAE CEPA Annex 3A Ch. 73 & UAE Customs Tariff (dev seed)",
        "verification_status": "unverified",
    },
    {
        "id": "DEST-DE-STEEL-73",
        "hs_prefix": "73",
        "product_category": "Stainless Steel Sanitary Ware & Kitchen Sinks",
        "origin_country": "IN",
        "destination_country": "DE",
        "effective_from": "2024-01-01",
        "effective_to": None,
        "import_restrictions": ["EU Construction Products Regulation (CPR) / EN 13310 kitchen sink compliance", "EU CBAM / steel origin traceability where applicable"],
        "required_certifications": ["Commercial Invoice", "Packing List", "Bill of Lading", "CE Declaration of Performance (EN 13310)", "Certificate of Origin (Non-Preferential)"],
        "labelling_packaging": ["CE marking & EN 13310 performance label on packaging"],
        "trade_agreement": "MFN (No active India-EU FTA)",
        "rules_of_origin": {"supported": False, "criteria": None},
        "source_url": "https://trade.ec.europa.eu/access-to-markets/",
        "document_reference": "EU TARIC Ch. 73 & CPR EN 13310 (dev seed)",
        "verification_status": "unverified",
    },
    {
        "id": "DEST-US-STEEL-73",
        "hs_prefix": "73",
        "product_category": "Stainless Steel Sanitary Ware & Kitchen Sinks",
        "origin_country": "IN",
        "destination_country": "US",
        "effective_from": "2024-01-01",
        "effective_to": None,
        "import_restrictions": ["CBP steel melt-and-pour country-of-origin documentation"],
        "required_certifications": ["Commercial Invoice", "Packing List", "Bill of Lading", "Importer Security Filing (ISF 10+2)"],
        "labelling_packaging": ["19 CFR 134 permanent die-stamped 'Made in India' country-of-origin marking"],
        "trade_agreement": "MFN (No active India-US FTA)",
        "rules_of_origin": {"supported": False, "criteria": None},
        "source_url": "https://www.cbp.gov/trade",
        "document_reference": "US HTS Ch. 7324 & 19 CFR 134 (dev seed)",
        "verification_status": "unverified",
    },
]


def _now_iso() -> str:
    return datetime.now(timezone.utc).isoformat()


def _parse_date(val: Optional[str]) -> Optional[date]:
    if not val:
        return None
    return date.fromisoformat(str(val))


def seed_destination_policies_if_empty(db_path: Optional[Path] = None) -> None:
    conn = get_connection(db_path)
    try:
        now = _now_iso()
        for item in DEFAULT_DESTINATION_SEED:
            conn.execute(
                """
                INSERT OR IGNORE INTO destination_policies (
                    id, hs_prefix, product_category, origin_country, destination_country,
                    effective_from, effective_to, import_restrictions_json,
                    required_certifications_json, labelling_packaging_json,
                    trade_agreement, rules_of_origin_json, source_url,
                    document_reference, verification_status, created_at, updated_at
                ) VALUES (?, ?, ?, ?, ?, ?, ?, ?, ?, ?, ?, ?, ?, ?, ?, ?, ?)
                """,
                (
                    item["id"],
                    item["hs_prefix"],
                    item["product_category"],
                    item["origin_country"],
                    item["destination_country"],
                    item["effective_from"],
                    item["effective_to"],
                    json.dumps(item["import_restrictions"]),
                    json.dumps(item["required_certifications"]),
                    json.dumps(item["labelling_packaging"]),
                    item["trade_agreement"],
                    json.dumps(item["rules_of_origin"]),
                    item["source_url"],
                    item["document_reference"],
                    item.get("verification_status", "unverified"),
                    now,
                    now,
                ),
            )
        conn.commit()
    finally:
        conn.close()


def create_destination_rule(
    hs_prefix: str,
    product_category: str,
    destination_country: str,
    effective_from: str,
    origin_country: str = "IN",
    effective_to: Optional[str] = None,
    import_restrictions: Optional[List[str]] = None,
    required_certifications: Optional[List[str]] = None,
    labelling_packaging: Optional[List[str]] = None,
    trade_agreement: str = "MFN",
    rules_of_origin: Optional[Dict[str, Any]] = None,
    source_url: str = "",
    document_reference: str = "",
    verification_status: str = "unverified",
    db_path: Optional[Path] = None,
) -> Dict[str, Any]:
    now = _now_iso()
    rule_id = f"DEST-{destination_country.upper()}-{hs_prefix}-{uuid.uuid4().hex[:6].upper()}"
    conn = get_connection(db_path)
    try:
        conn.execute(
            """
            INSERT INTO destination_policies (
                id, hs_prefix, product_category, origin_country, destination_country,
                effective_from, effective_to, import_restrictions_json,
                required_certifications_json, labelling_packaging_json,
                trade_agreement, rules_of_origin_json, source_url,
                document_reference, verification_status, created_at, updated_at
            ) VALUES (?, ?, ?, ?, ?, ?, ?, ?, ?, ?, ?, ?, ?, ?, ?, ?, ?)
            """,
            (
                rule_id,
                hs_prefix.strip(),
                product_category.strip(),
                origin_country.strip().upper(),
                destination_country.strip().upper(),
                effective_from,
                effective_to,
                json.dumps(import_restrictions or []),
                json.dumps(required_certifications or []),
                json.dumps(labelling_packaging or []),
                trade_agreement.strip(),
                json.dumps(rules_of_origin or {}),
                source_url.strip(),
                document_reference.strip(),
                verification_status,
                now,
                now,
            ),
        )
        conn.commit()
        row = conn.execute("SELECT * FROM destination_policies WHERE id = ?", (rule_id,)).fetchone()
        return _hydrate_row(dict(row))
    finally:
        conn.close()


def _hydrate_row(row: Dict[str, Any]) -> Dict[str, Any]:
    row["import_restrictions"] = json.loads(row.get("import_restrictions_json") or "[]")
    row["required_certifications"] = json.loads(row.get("required_certifications_json") or "[]")
    row["labelling_packaging"] = json.loads(row.get("labelling_packaging_json") or "[]")
    row["rules_of_origin"] = json.loads(row.get("rules_of_origin_json") or "{}")
    return row


def list_destination_rules(
    dest_country: Optional[str] = None,
    db_path: Optional[Path] = None,
) -> List[Dict[str, Any]]:
    seed_destination_policies_if_empty(db_path)
    conn = get_connection(db_path)
    try:
        if dest_country:
            rows = conn.execute(
                "SELECT * FROM destination_policies WHERE destination_country = ? ORDER BY LENGTH(hs_prefix) DESC",
                (dest_country.strip().upper(),),
            ).fetchall()
        else:
            rows = conn.execute(
                "SELECT * FROM destination_policies ORDER BY destination_country, LENGTH(hs_prefix) DESC"
            ).fetchall()
        return [_hydrate_row(dict(r)) for r in rows]
    finally:
        conn.close()


def evaluate_destination_policy(
    confirmed_hs8: str,
    dest_country: str,
    shipment_date: date,
    origin_country: str = "IN",
    origin_country_verified: bool = True,
    db_path: Optional[Path] = None,
) -> Dict[str, Any]:
    """Evaluate HS-specific, date-scoped destination requirements and Rules of Origin."""
    dest = (dest_country or "").strip().upper()
    origin = (origin_country or "IN").strip().upper()
    country_name = COUNTRY_NAMES.get(dest, dest)
    candidates = list_destination_rules(dest_country=dest, db_path=db_path)

    matched: List[Dict[str, Any]] = []
    expired_matches: List[Dict[str, Any]] = []
    for rule in candidates:
        hs_prefix = str(rule.get("hs_prefix", ""))
        if not confirmed_hs8.startswith(hs_prefix):
            continue
        rule_origin = str(rule.get("origin_country", "IN")).upper()
        if rule_origin != "*" and rule_origin != origin:
            continue
        eff_from = _parse_date(rule.get("effective_from"))
        eff_to = _parse_date(rule.get("effective_to"))
        if (eff_from and shipment_date < eff_from) or (eff_to and shipment_date > eff_to):
            expired_matches.append(rule)
            continue
        matched.append(rule)

    if not matched:
        return {
            "destination_country": dest,
            "country_name": country_name,
            "hs_code": confirmed_hs8,
            "origin_country": origin,
            "origin_country_verified": origin_country_verified,
            "status": "NEEDS_REVIEW",
            "fta_status": "Unknown — no verified HS-specific destination rule found",
            "fta_eligible": False,
            "rules_of_origin": {"supported": False, "status": "MISSING_EVIDENCE"},
            "import_restrictions": [],
            "required_documents": [],
            "labelling_packaging_requirements": [],
            "compliance_notes": (
                f"No HS-specific destination policy found for HS {confirmed_hs8} -> {dest} on {shipment_date.isoformat()}. Manual review required."
            ),
            "citations": [],
            "expired_rules": expired_matches,
        }

    max_spec = max(len(r["hs_prefix"]) for r in matched)
    specific_rules = [r for r in matched if len(r["hs_prefix"]) == max_spec]
    primary = specific_rules[0]

    roo = dict(primary.get("rules_of_origin") or {})
    all_verified = all(r.get("verification_status") == "verified" for r in specific_rules)
    fta_eligible = False
    if roo.get("supported"):
        if not all_verified:
            roo["status"] = "UNVERIFIED_SEED_REQUIRES_OFFICIAL_PSR"
            roo["note"] = (
                f"{primary['trade_agreement']} Rules of Origin ({roo.get('criteria', 'PSR')}) are unverified seed data "
                "and cannot be treated as confirmed without official PSR evidence."
            )
        elif not origin_country_verified:
            roo["status"] = "ORIGIN_UNVERIFIED"
            roo["note"] = "Origin country must be verified before claiming preferential FTA / Rules of Origin benefits."
        elif origin != str(primary.get("origin_country", "IN")).upper():
            roo["status"] = "ORIGIN_INELIGIBLE"
            roo["note"] = f"Origin {origin} is not eligible for {primary['trade_agreement']}."
        else:
            roo["status"] = "ELIGIBLE_SUBJECT_TO_ROO"
            fta_eligible = True
    else:
        roo["status"] = "NOT_APPLICABLE"

    overall_status = "VERIFIED" if (all_verified and (not roo.get("supported") or origin_country_verified)) else "NEEDS_REVIEW"

    restrictions: List[str] = []
    certs: List[str] = []
    labelling: List[str] = []
    citations: List[Dict[str, Any]] = []
    for r in specific_rules:
        restrictions.extend(x for x in r["import_restrictions"] if x not in restrictions)
        certs.extend(x for x in r["required_certifications"] if x not in certs)
        labelling.extend(x for x in r["labelling_packaging"] if x not in labelling)
        citations.append(
            {
                "rule_id": r["id"],
                "hs_prefix": r["hs_prefix"],
                "product_category": r["product_category"],
                "trade_agreement": r["trade_agreement"],
                "document_reference": r["document_reference"],
                "source_url": r["source_url"],
                "effective_from": r["effective_from"],
                "effective_to": r["effective_to"],
                "verification_status": r["verification_status"],
            }
        )

    notes_parts = [f"Category: {primary['product_category']}."]
    if not all_verified:
        notes_parts.append("Development/unverified destination rule — independent official verification required.")
    if roo.get("note"):
        notes_parts.append(roo["note"])

    return {
        "destination_country": dest,
        "country_name": country_name,
        "hs_code": confirmed_hs8,
        "origin_country": origin,
        "origin_country_verified": origin_country_verified,
        "status": overall_status,
        "fta_status": (
            primary["trade_agreement"]
            if all_verified
            else f"{primary['trade_agreement']} (Unverified — PSR & official schedule verification required)"
        ),
        "fta_eligible": fta_eligible,
        "rules_of_origin": roo,
        "import_restrictions": restrictions,
        "required_documents": certs,
        "labelling_packaging_requirements": labelling,
        "compliance_notes": " ".join(notes_parts),
        "citations": citations,
        "expired_rules": expired_matches,
    }
