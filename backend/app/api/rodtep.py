"""RoDTEP RAG-Based Eligibility Check API router."""

import re
from datetime import date
from typing import Optional

from fastapi import APIRouter, HTTPException

from app.database import get_connection
from app.schemas import (
    PendingOfficialDocument,
    RoDTEPCheckRequest,
    RoDTEPCheckResponse,
    RoDTEPClause,
    RoDTEPReferenceAskRequest,
    RoDTEPReferenceAskResponse,
    ShipmentTwin,
)
from app.services.intake_hs import _hydrate_twin_documents
from app.services.workflow_gate import WorkflowBlockedError, require_workflow_stage
from app.services.rodtep_data import load_rodtep_dataset, select_schedule, validate_rodtep_eligibility
from app.services.rodtep_schedule import load_consolidated_schedule, lookup_consolidated_entry
from app.services.rodtep_rag import (
    REFERENCE_MODE_LABEL,
    answer_reference_policy_question,
    explain_rodtep_with_llm,
    retrieve_rodtep_clauses,
)

router = APIRouter()


@router.post("/check", response_model=RoDTEPCheckResponse)
def check_rodtep_eligibility(req: RoDTEPCheckRequest):
    """Run deterministic RoDTEP eligibility validation + RAG clause retrieval."""
    twin: Optional[ShipmentTwin] = None
    if req.shipment_id:
        conn = get_connection()
        try:
            row = conn.execute(
                "SELECT owner_user_id, twin_json FROM shipments WHERE id = ?",
                (req.shipment_id,),
            ).fetchone()
            if row:
                twin = _hydrate_twin_documents(conn, ShipmentTwin.model_validate_json(row["twin_json"]))
                if row["owner_user_id"] is not None:
                    try:
                        require_workflow_stage(
                            twin,
                            required_stage="hs_intelligence",
                            requested_operation="RoDTEP shipment eligibility check",
                        )
                    except WorkflowBlockedError as exc:
                        raise HTTPException(status_code=exc.status_code, detail=exc.to_detail()) from exc
        finally:
            conn.close()

    # Prefer confirmed shipment data from persistence layer over arbitrary client HS codes
    hs_code = (
        (twin.confirmed_hs8 if twin and twin.hs_confirmed and twin.confirmed_hs8 else None)
        or (twin.hs_code if twin and twin.hs_code else None)
        or (req.hs_code or "").strip()
    )
    if not hs_code:
        raise HTTPException(
            status_code=400,
            detail="Confirmed 8-digit HS code is required to run RoDTEP eligibility check.",
        )

    exporter_category = (
        req.exporter_category
        or (twin.exporter_type if twin and twin.exporter_type else None)
        or "DTA"
    )
    input_sourcing = twin.input_sourcing if twin else None
    shipment_date = req.shipment_date or (twin.shipment_date if twin else date.today())
    product_desc = req.product_description or (twin.product_description if twin else "")

    # Step 1: Retrieve relevant government notification clauses via hybrid RAG
    schedule_hint = (
        "Appendix 4RE"
        if any(k in f"{exporter_category} {input_sourcing or ''}".lower() for k in ("aa", "eou", "sez", "advance"))
        else "Appendix 4R"
    )
    rag_result = retrieve_rodtep_clauses(
        query=f"{product_desc} RoDTEP {schedule_hint}".strip(),
        hs_code=hs_code,
        schedule=schedule_hint,
    )
    clauses = rag_result["clauses"]

    # Step 2: Deterministic validation using consolidated official schedules + starter Excel + RAG
    validation = validate_rodtep_eligibility(
        hs_code=hs_code,
        exporter_category=exporter_category,
        shipment_date=shipment_date,
        input_sourcing=input_sourcing,
        rag_clauses=clauses,
        product_description=product_desc,
    )

    # Step 3: LLM natural-language explanation of deterministic result + retrieved evidence
    explanation, explanation_source = explain_rodtep_with_llm(validation, clauses)

    # Collect notification references and top citation metadata
    dataset_sources = validation.get("sources", [])
    notif_refs = []
    if validation.get("official_notification_no"):
        notif_refs.append(validation["official_notification_no"])
    for c in clauses:
        if c.get("notification_no") and c["notification_no"] not in notif_refs:
            notif_refs.append(c["notification_no"])
    if not notif_refs and dataset_sources:
        notif_refs = [s["source"] for s in dataset_sources if s.get("source")]

    top_clause = clauses[0] if clauses else None
    top_source = dataset_sources[0] if dataset_sources else None
    official_doc = validation.get("official_source_document")
    official_page = validation.get("official_page_number")

    final_product_desc = (
        validation.get("product_description")
        or product_desc
        or f"HS {validation['hs_code']}"
    )

    doc_status = rag_result.get("document_status", {})
    pending_docs = [
        PendingOfficialDocument(**d)
        for d in doc_status.get("pending_official_documents", [])
    ]
    is_reference_mode = bool(
        doc_status.get("appendix_4r_missing")
        or doc_status.get("appendix_4re_missing")
    )

    return RoDTEPCheckResponse(
        product_description=final_product_desc,
        hs_code=validation["hs_code"],
        exporter_category=validation["exporter_category"],
        shipment_date=validation["shipment_date"],
        applicable_schedule=validation["applicable_schedule"],
        eligibility_status=validation["eligibility_status"],
        rate_pct=validation["rate_pct"],
        cap_inr_per_unit=validation["cap_inr_per_unit"],
        uqc=validation.get("uqc"),
        is_future_shipment=validation.get("is_future_shipment", False),
        unverified_starter_rate_pct=validation.get("unverified_starter_rate_pct"),
        explanation=explanation,
        conditions_and_exclusions=validation["conditions_and_exclusions"],
        notification_references=notif_refs,
        source_document=(
            official_doc
            or (top_clause["document_name"] if top_clause else (top_source["source"] if top_source else None))
        ),
        page_number=(
            official_page
            or (top_clause["page_number"] if top_clause else None)
        ),
        citation_url=(
            (top_clause.get("source_url") or None)
            if top_clause
            else (top_source["url"] if top_source else None)
        ),
        verification_status=validation["verification_status"],
        verification_note=validation["verification_note"],
        clauses=[RoDTEPClause(**c) for c in clauses],
        missing_documents=rag_result.get("missing_documents", []),
        pending_official_documents=pending_docs,
        document_status=doc_status,
        reference_mode=is_reference_mode,
        reference_label=REFERENCE_MODE_LABEL if is_reference_mode else None,
        explanation_source=explanation_source,
    )


@router.post("/reference-ask", response_model=RoDTEPReferenceAskResponse)
def ask_rodtep_reference(req: RoDTEPReferenceAskRequest):
    """Answer RoDTEP policy questions in Reference Mode using indexed reference PDFs."""
    question = (req.question or "").strip()
    if not question:
        raise HTTPException(status_code=400, detail="Policy question is required.")

    # Prefer any 8-digit HS code or known product name mentioned in the question, else req.hs_code
    q_hs_match = re.search(r"\b(\d{8})\b", question)
    clean_hs = q_hs_match.group(1) if q_hs_match else ""
    if not clean_hs:
        q_lower = question.lower()
        for rec in load_rodtep_dataset().get("records", []):
            prod_words = [w for w in re.findall(r"[a-z]{4,}", rec["product"].lower()) if w not in {"rice", "leather", "fabric"}]
            if prod_words and any(w in q_lower for w in prod_words):
                clean_hs = rec["hs_code"]
                break
    if not clean_hs:
        clean_hs = (req.hs_code or "").strip()

    topic = (req.topic or "all").strip().lower()
    schedule_hint = select_schedule(req.exporter_category) if req.exporter_category else ""
    rag_result = retrieve_rodtep_clauses(
        query=question,
        hs_code=clean_hs,
        schedule=schedule_hint,
        top_k=5,
        filter_topic=topic,
    )
    clauses = rag_result["clauses"]

    # Include exact consolidated tariff-line evidence if an HS code was provided or mentioned
    if clean_hs:
        sched_data = load_consolidated_schedule()
        hs_clauses = []
        for sched_name in ("Appendix 4R", "Appendix 4RE"):
            entry = lookup_consolidated_entry(clean_hs, sched_name, date.today(), sched_data)
            if entry:
                hs_clauses.append(
                    {
                        "document_name": entry["source_document"],
                        "notification_no": entry["notification_no"],
                        "source_url": "",
                        "page_number": entry["page_number"],
                        "clause_or_section": f"{sched_name} · HS {clean_hs}",
                        "publication_date": entry.get("effective_from", ""),
                        "effective_date": entry.get("effective_from", ""),
                        "appendix": sched_name,
                        "source_type": "official_primary",
                        "verification_status": entry.get("verification_status", "extracted_unverified"),
                        "excerpt": (
                            f"{sched_name}: HS {clean_hs} ({entry.get('description', '')}) — "
                            f"UQC {entry.get('uqc', '')}, Rate {entry.get('rate_pct')}%, "
                            f"Cap {entry.get('cap_inr_per_unit')}, effective from {entry.get('effective_from')} "
                            f"through {entry.get('effective_to')}."
                        ),
                        "score": 1.0,
                    }
                )
        if hs_clauses:
            clauses = hs_clauses + clauses[:4]

    answer, explanation_source = answer_reference_policy_question(question, clauses)
    doc_status = rag_result.get("document_status", {})
    pending_docs = [
        PendingOfficialDocument(**d)
        for d in doc_status.get("pending_official_documents", [])
    ]

    return RoDTEPReferenceAskResponse(
        question=question,
        topic=topic,
        answer=answer,
        reference_mode=True,
        reference_label=REFERENCE_MODE_LABEL,
        eligibility_status="NEEDS_REVIEW",
        rate_pct=None,
        cap_inr_per_unit=None,
        clauses=[RoDTEPClause(**c) for c in clauses],
        pending_official_documents=pending_docs,
        document_status=doc_status,
        explanation_source=explanation_source,
    )
