# PRAMAAN — Developer README

> **Every export, proven.**  
> AI-Powered Export Compliance & Incentive Intelligence Assistant  
> Team Hackaholics | LogiTHON 2026 / LogiTHON 3.0

This README is for developers implementing, testing, integrating, and extending the PRAMAAN codebase. It focuses on repository structure, module boundaries, data contracts, APIs, algorithms, local setup, testing, and the responsibilities of the four contributors.

The architecture and required module names below follow the PRAMAAN SRS & Implementation Plan. Where the SRS does not specify an exact class, function, or implementation detail, this README labels it as a **recommended implementation convention** rather than an existing requirement.

---

# 1. What the application does

PRAMAAN accepts shipment details as natural language and/or uploaded Commercial Invoice and Packing List PDFs. It creates a validated Shipment Twin, suggests an ITC-HS code, waits for human confirmation, then evaluates the shipment through three specialist engines:

1. **TradeGraph** — date-aware export and destination rules, document requirements, citations, and MarketRoute.
2. **BenefitIQ** — legally eligible incentive selection and per-unit cap calculations using Google OR-Tools CP-SAT.
3. **Document DNA** — document extraction, eight deterministic cross-checks, readiness scoring, and correction drafts.

RulePulse monitors rule-version changes. The Result Builder combines the outputs into an Export Readiness Passport. A reviewer must approve the Passport before PDF and pre-filing JSON export is unlocked.

## The central code rule

**Generative AI reads and explains. Knowledge Graph + RAG retrieves. Versioned rules + OR-Tools decide.**

Do not implement statutory calculations as LLM-generated answers. Do not hardcode incentive values in React components.

---

# 2. Repository layout

The SRS explicitly names the core files shown below. The `api/`, `models/`, `utils/`, `prompts/`, and feature-based frontend folders are recommended organization for a maintainable implementation.

```text
PRAMAAN/
│
├── README.md
├── .gitignore
├── .env.example
│
├── backend/
│   ├── requirements.txt
│   ├── app/
│   │   ├── __init__.py
│   │   ├── main.py
│   │   ├── schemas.py
│   │   ├── database.py
│   │   ├── config.py
│   │   │
│   │   ├── api/
│   │   │   ├── intake.py
│   │   │   ├── hs.py
│   │   │   ├── passport.py
│   │   │   ├── benefit_iq.py
│   │   │   ├── documents.py
│   │   │   ├── marketroute.py
│   │   │   └── rulepulse.py
│   │   │
│   │   ├── services/
│   │   │   ├── intake_hs.py
│   │   │   ├── trade_graph.py
│   │   │   ├── benefit_iq.py
│   │   │   ├── doc_dna.py
│   │   │   ├── hold_risk.py
│   │   │   ├── rule_pulse.py
│   │   │   └── impex_export.py
│   │   │
│   │   ├── data/
│   │   │   ├── rules_seed.yaml
│   │   │   └── itc_hs_master.json
│   │   │
│   │   ├── models/
│   │   ├── utils/
│   │   └── prompts/
│   │
│   ├── tests/
│   │   ├── test_intake_hs.py
│   │   ├── test_trade_graph.py
│   │   ├── test_benefit_iq.py
│   │   ├── test_doc_dna.py
│   │   ├── test_rule_pulse.py
│   │   ├── test_impex_export.py
│   │   └── test_edge_cases.py
│   │
│   ├── uploads/       # Runtime uploads; do not commit real customer files
│   └── generated/     # Runtime-generated PDF/JSON
│
├── frontend/
│   ├── package.json
│   ├── next.config.ts
│   └── src/
│       ├── app/
│       │   ├── layout.tsx
│       │   ├── page.tsx
│       │   ├── intake/
│       │   ├── hs-intelligence/
│       │   ├── tradegraph/
│       │   ├── benefitiq/
│       │   ├── document-dna/
│       │   ├── rulepulse/
│       │   └── passport/
│       ├── components/
│       ├── lib/
│       │   └── api.ts
│       ├── hooks/
│       └── types/
│
├── docs/
│   ├── architecture.md
│   ├── api-contracts.md
│   ├── database-schema.md
│   ├── rule-data-format.md
│   └── demo-flow.md
│
└── scripts/
    ├── seed_database.py
    └── generate_demo_documents.py
```

## Folder ownership

| Path | What belongs here | What must not go here |
|---|---|---|
| `api/` | HTTP routes, request validation, response status | Solver algorithms or prompt logic |
| `services/` | Business logic, retrieval, graph, optimization | React/UI code |
| `schemas.py` | Shared Pydantic request/response contracts | Database connection logic |
| `models/` | Persistence entities and DB mapping | External API route handlers |
| `data/` | Versioned pilot rules and HS catalogue | Secrets or uploaded customer documents |
| `utils/` | Shared money, citation, audit, hashing helpers | Feature-specific orchestration |
| `prompts/` | Version-controlled extraction and reranking prompts | API keys |
| `tests/` | Unit, integration, regression tests | Demo-only unverified outputs |
| `frontend/src/app/` | Next.js routes and page composition | Backend business rules |
| `frontend/src/components/` | Reusable feature UI | Direct duplicated fetch logic |
| `frontend/src/lib/api.ts` | Typed HTTP client | Incentive calculation rules |

---

# 3. Four-person code ownership

Keep these boundaries stable so the four members can develop in parallel.

## Member 1 — Bhumika Mishra
**Backend Core, Database, BenefitIQ, Export Generation**

Owns:
- `backend/app/main.py`
- `backend/app/schemas.py`
- `backend/app/database.py`
- `backend/app/api/`
- `backend/app/models/`
- `backend/app/services/benefit_iq.py`
- `backend/app/services/impex_export.py`
- `backend/tests/test_benefit_iq.py`
- `backend/tests/test_impex_export.py`

Implementation tasks:
1. FastAPI initialization and CORS.
2. Pydantic v2 shared contracts.
3. SQLite schema and persistence.
4. CP-SAT optimization model.
5. Per-unit cap calculations and exclusion constraints.
6. What-If endpoint.
7. Passport approval gate.
8. Live IMPEX canonical JSON and WeasyPrint PDF output.

## Member 2 — Jashith Poojary
**AI, Smart Intake, HS Intelligence, Document DNA**

Owns:
- `backend/app/services/intake_hs.py`
- `backend/app/services/doc_dna.py`
- `backend/app/services/hold_risk.py`
- `backend/app/data/itc_hs_master.json`
- `backend/app/prompts/`
- `backend/tests/test_intake_hs.py`
- `backend/tests/test_doc_dna.py`

Implementation tasks:
1. Natural-language Shipment Twin extraction.
2. Native PDF parsing using PyMuPDF.
3. Vision-LLM extraction for scanned documents.
4. Pydantic validation and missing-field slot-filling.
5. BM25 + embedding hybrid HS retrieval.
6. Constrained LLM reranking of retrieved candidates.
7. Human HS confirmation gate.
8. Eight deterministic Document DNA checks.
9. Readiness score and correction drafts.
10. Experimental synthetic XGBoost + SHAP model.

## Member 3 — Kartik Nair
**Knowledge Graph, Rules, MarketRoute, RulePulse**

Owns:
- `backend/app/data/rules_seed.yaml`
- `backend/app/services/trade_graph.py`
- `backend/app/services/rule_pulse.py`
- `backend/tests/test_trade_graph.py`
- `backend/tests/test_rule_pulse.py`

Implementation tasks:
1. Curate 3-product × 3-destination pilot rules.
2. Add effective dates, expiry dates, source URLs, notification numbers.
3. Build NetworkX temporal graph.
4. Implement date-aware graph queries.
5. Serialize graph for React Flow.
6. Implement Germany/UAE/USA MarketRoute comparison.
7. Implement old/new rule diff.
8. Traverse affected open shipments and calculate potential rupee deltas.

## Member 4 — Prateek Jethwani
**Next.js Frontend, Passport Cockpit, Demo Integration**

Owns:
- `frontend/src/app/`
- `frontend/src/components/`
- `frontend/src/lib/api.ts`
- `frontend/src/types/`
- `frontend/src/hooks/`

Implementation tasks:
1. Next.js 15 App Router shell.
2. Tailwind CSS and shadcn/ui setup.
3. Six module workspaces.
4. React Flow TradeGraph.
5. Recharts What-If and SHAP visualizations.
6. Document DNA split-diff interface.
7. RulePulse old-vs-new diff interface.
8. Passport review, approval state, PDF/JSON download.
9. API integration and demo scenario controls.

## Shared integration contract

- Member 1 owns the shared Pydantic schema and API contract.
- Member 2 and Member 3 must agree their service input/output models with Member 1 before implementation is considered integrated.
- Member 4 must consume the agreed API response shapes through `api.ts`.
- Frontend must never calculate statutory incentive values independently.
- Every member writes tests for their service.
- No one should silently rename shared fields or change response shapes.

---

# 4. Technology stack and package responsibilities

## Frontend

| Technology | Package / area | Code responsibility |
|---|---|---|
| Next.js 15 | `next` | App Router, pages, layout |
| React | `react`, `react-dom` | UI state and components |
| TypeScript | TypeScript | Typed API and UI contracts |
| Tailwind CSS | Tailwind | Styling |
| shadcn/ui | Radix-based components | Forms, dialogs, tables, navigation |
| React Flow | `@xyflow/react` (confirm chosen version) | Interactive TradeGraph |
| Recharts | `recharts` | Incentive and SHAP charts |

## Backend

| Technology | Package | Code responsibility |
|---|---|---|
| FastAPI | `fastapi` | REST API |
| Uvicorn | `uvicorn[standard]` | ASGI server |
| Pydantic v2 | `pydantic` | Input/output validation |
| Python multipart | `python-multipart` | PDF uploads |
| SQLite | Python `sqlite3` or selected ORM | MVP persistence |
| PyYAML | `PyYAML` | Load rule seeds |
| NetworkX | `networkx` | Policy graph |
| BM25 | `rank-bm25` | Lexical HS retrieval |
| OR-Tools | `ortools` | CP-SAT incentive solver |
| PyMuPDF | `PyMuPDF` | Native PDF extraction |
| XGBoost | `xgboost` | Experimental risk model |
| SHAP | `shap` | Model explanations |
| WeasyPrint | `weasyprint` | Passport PDF |
| pytest | `pytest` | Tests |
| HTTPX | `httpx` | API tests |

## AI provider and embeddings

The SRS specifies a Vision LLM and embeddings but does not require one specific provider SDK. Choose the provider with the team, configure it through environment variables, and hide provider-specific calls behind a small adapter interface.

Do not import a provider SDK throughout the business logic. Keep provider calls inside the intake/LLM adapter so the provider can be changed without rewriting Document DNA or HS retrieval.

## Recommended `backend/requirements.txt`

Pin exact versions after testing the complete environment. This is a starter dependency list, not a claim that a lockfile has already been validated.

```text
fastapi
uvicorn[standard]
pydantic>=2
python-multipart
PyYAML
networkx
rank-bm25
numpy
pandas
scikit-learn
ortools
PyMuPDF
weasyprint
xgboost
shap
pytest
httpx
```

Add the selected LLM and embedding provider SDK after choosing the provider.

---

# 5. Backend application bootstrapping

## 5.1 `main.py`

Responsibilities:
- Create the FastAPI app.
- Configure CORS.
- Register routers.
- Initialize database tables/seed state at startup through a controlled startup/lifespan routine.
- Expose a health endpoint.
- Register common exception handlers.

Recommended shape:

```python
from fastapi import FastAPI
from fastapi.middleware.cors import CORSMiddleware

from app.api import (
    intake,
    hs,
    passport,
    benefit_iq,
    documents,
    marketroute,
    rulepulse,
)

app = FastAPI(
    title="PRAMAAN API",
    version="1.0.0",
    description="Export Readiness Passport API",
)

app.add_middleware(
    CORSMiddleware,
    allow_origins=["http://localhost:3000"],
    allow_credentials=True,
    allow_methods=["*"],
    allow_headers=["*"],
)

app.include_router(intake.router, prefix="/api/v1")
app.include_router(hs.router, prefix="/api/v1")
app.include_router(passport.router, prefix="/api/v1")
app.include_router(benefit_iq.router, prefix="/api/v1")
app.include_router(documents.router, prefix="/api/v1")
app.include_router(marketroute.router, prefix="/api/v1")
app.include_router(rulepulse.router, prefix="/api/v1")


@app.get("/health")
def health():
    return {"status": "ok", "service": "pramaan-api"}
```

This is a suggested starting point. Router modules and database startup functions must be created before imports will work.

## 5.2 `schemas.py`

All cross-service and API contracts should be defined centrally or imported from a clearly versioned schema package.

Recommended schema groups:
- Shipment Twin.
- Intake request and response.
- HS candidate and confirmation.
- Rule citation.
- BenefitIQ result.
- Document DNA finding.
- Readiness score.
- RulePulse alert.
- Passport.
- Approval request.
- Live IMPEX payload.

Do not use unvalidated `dict[str, Any]` for every object. Use typed Pydantic models for important domain data.

---

# 6. Canonical data contracts

The following are recommended initial contracts based on the SRS field descriptions. Adjust them through a team-approved schema change rather than independently in each module.

## 6.1 Shipment Twin

```json
{
  "shipment_id": "generated-id",
  "exporter_name": "Example Textiles",
  "iec": "user-provided-iec",
  "exporter_type": "DTA",
  "gst_route": "LUT",
  "input_sourcing": "domestic",
  "product_desc": "100% cotton knitted T-shirts",
  "candidate_hs_codes": [],
  "confirmed_hs8": null,
  "origin_port": "Tirupur",
  "dest_country": "DE",
  "quantity": 5000,
  "uqc": "PCS",
  "net_weight_kg": 1250.0,
  "fob_inr": 5000000,
  "currency": "EUR",
  "incoterm": "FOB",
  "payment_term": "LC",
  "shipment_date": "2026-12-18",
  "status": "INTAKE_PENDING"
}
```

Notes:
- The SRS uses the field concepts shown above.
- The exact IEC and port values must be provided/confirmed by the user or reviewer.
- Do not use the sample values as real exporter data.
- `confirmed_hs8` must remain null until the user confirms a candidate.

## 6.2 HS candidate

```json
{
  "hs8": "61091000",
  "description": "T-shirts, singlets and other vests, knitted or crocheted, of cotton",
  "lexical_score": 0.91,
  "semantic_score": 0.88,
  "combined_score": 0.895,
  "confidence_tier": "HIGH",
  "explanation": "Candidate matches cotton and knitted construction.",
  "requires_human_confirmation": true
}
```

Scores above are illustrative contract examples, not precomputed facts or required thresholds. The SRS specifies a low-confidence threshold of 0.75 for escalation handling.

## 6.3 Rule citation

```json
{
  "rule_id": "stable-rule-id",
  "rule_version": "version-id",
  "source_agency": "source-agency",
  "notification_no": "notification-number",
  "title": "Rule title",
  "source_url": "https://official-source.example",
  "valid_from": "2026-01-01",
  "valid_to": "2026-12-31",
  "provenance_tier": "TIER_1",
  "verification_status": "VERIFIED"
}
```

Never insert a fake source URL into live output. The example URL above is a placeholder illustrating the shape only.

## 6.4 BenefitIQ result

```json
{
  "shipment_id": "generated-id",
  "solver_status": "OPTIMAL",
  "currency": "INR",
  "total_eligible_incentive": 229000,
  "selected_schemes": [
    {
      "scheme_name": "RoSCTL",
      "scheme_code": "60",
      "amount_inr": 169000,
      "cap_applied": true,
      "calculation_explanation": "Capped by eligible per-unit schedule."
    },
    {
      "scheme_name": "AIR Duty Drawback",
      "dbk_sr_no": "610901B",
      "amount_inr": 60000,
      "cap_applied": true,
      "calculation_explanation": "Capped by eligible per-unit schedule."
    }
  ],
  "excluded_schemes": [],
  "constraints": [],
  "rule_snapshot_version": "seed-version"
}
```

The ₹2,29,000 output is the SRS flagship seeded example. The production calculation must be derived from the rule dataset and the actual shipment facts, not copied as a constant.

## 6.5 Document DNA finding

```json
{
  "field": "quantity",
  "severity": "HIGH",
  "shipment_value": 5000,
  "invoice_value": 5000,
  "packing_list_value": 4950,
  "is_match": false,
  "explanation": "Invoice and Packing List quantities differ.",
  "suggested_fix": "Review and reconcile the Packing List quantity.",
  "requires_human_confirmation": true
}
```

A suggested correction must remain a draft until a user explicitly applies it.

## 6.6 Passport

Recommended top-level sections:
- `passport_id`
- `shipment`
- `hs_classification`
- `trade_graph`
- `marketroute`
- `benefitiq`
- `document_dna`
- `readiness`
- `hold_risk`
- `rule_snapshot_version`
- `citations`
- `approval`
- `lifecycle`
- `created_at`

Keep the Passport as a snapshot of the evaluated shipment. Do not reconstruct old assessments using today's rules.

---

# 7. API routes and implementation responsibilities

Base URL: `http://localhost:8000/api/v1`

| Method | Route | Router file | Main service |
|---|---|---|---|
| POST | `/intake/parse` | `api/intake.py` | `services/intake_hs.py` |
| POST | `/hs/classify` | `api/hs.py` | `services/intake_hs.py` |
| POST | `/hs/confirm` | `api/hs.py` | Orchestrator + TradeGraph/BenefitIQ/Document DNA |
| GET | `/passport/{shipment_id}` | `api/passport.py` | Passport repository/builder |
| POST | `/benefitiq/whatif` | `api/benefit_iq.py` | `services/benefit_iq.py` |
| POST | `/documents/reconcile` | `api/documents.py` | `services/doc_dna.py` |
| GET | `/marketroute/compare` | `api/marketroute.py` | `services/trade_graph.py` |
| POST | `/rulepulse/simulate` | `api/rulepulse.py` | `services/rule_pulse.py` |
| POST | `/passport/{id}/approve` | `api/passport.py` | Approval/audit service |

## 7.1 Intake endpoint

`POST /api/v1/intake/parse`

Accept:
- Free-text shipment prompt.
- Optional Commercial Invoice PDF.
- Optional Packing List PDF.
- Or supported combinations.

Use `multipart/form-data`; `shipment_date` may be supplied separately and
overrides a date in the description (the difference is returned as a conflict).
If no valid shipment date can be extracted or selected, the endpoint returns
HTTP 422 rather than substituting today's date. The response includes the
backend-created Shipment Twin, missing compliance fields, source conflicts,
and extraction warnings. Uploaded originals are retained with the shipment.

Do not run downstream incentive calculations if mandatory intake data or HS confirmation is missing.

## 7.2 HS classification endpoint

`POST /api/v1/hs/classify`

Input:
- `shipment_id`
- `product_desc`
- user answers to disambiguation questions

Output:
- top-three HS candidates
- retrieval scores/confidence tier
- explanation
- escalation flag

## 7.3 HS confirmation endpoint

`POST /api/v1/hs/confirm`

Input:
- `shipment_id`
- `confirmed_hs8`
- `user_role`

Behavior:
1. Validate that the selected code is one of the returned candidates or require an explicit reviewer override.
2. Persist the confirmation and actor.
3. Lock the confirmed HS value for this assessment.
4. Trigger TradeGraph, BenefitIQ, and Document DNA.
5. Save the resulting assessment snapshot.

## 7.4 BenefitIQ What-If endpoint

`POST /api/v1/benefitiq/whatif`

Input includes:
- `shipment_id`
- parameter overrides: HS code, destination, Incoterm, Advance Authorisation flag
- optional forced scheme selections

Output includes:
- solver status
- selected scheme stack
- capped amounts
- excluded schemes
- infeasibility explanations
- rule citations

## 7.5 Document reconciliation endpoint

`POST /api/v1/documents/reconcile`

Input:
- `shipment_id`
- `fixes_to_apply`

Behavior:
1. Validate each proposed fix.
2. Create a new draft/revision; do not overwrite original upload.
3. Generate missing declaration text as a draft where appropriate.
4. Re-run all eight checks.
5. Recalculate readiness.
6. Return before/after findings and score.

## 7.6 RulePulse endpoint

`POST /api/v1/rulepulse/simulate`

Input:
- notification number
- effective date
- target HS prefix
- new rate or cap

Behavior:
1. Load the active rule version.
2. Compare old and new values.
3. Store a new rule version.
4. Add `SUPERSEDES` graph relation.
5. Traverse impacted open shipments.
6. Calculate possible rupee deltas.
7. Preserve historical closed assessments.

## 7.7 Approval endpoint

`POST /api/v1/passport/{id}/approve`

Input:
- reviewer name
- decision: `APPROVE` or `ESCALATE`

Only an authorized reviewer action should unlock PDF and JSON export. Record the decision, actor, timestamp, and assessment version.

---

# 8. Smart Intake and HS Intelligence implementation

Core file: `backend/app/services/intake_hs.py`

The current intake implementation uses deterministic extraction and field
reconciliation; it does not send shipment descriptions to an external LLM.
HS retrieval continues to use BM25 and constrained re-ranking.

## 8.1 Intake processing pipeline

```text
User prompt / uploaded PDFs
          |
          v
Independent prompt, invoice, and packing-list extraction
          |
          +---- scanned PDF ----> PyMuPDF OCR (requires Tesseract on the host)
          |
          v
Normalize fields and report source conflicts
          |
          v
Validate date and persist actual source values
          |
          v
Check mandatory slots
          |
       missing?
       /     \
     yes      no
      |        |
 Ask targeted  Save Shipment Twin
 questions
```

The SRS identifies mandatory slot-filling inputs including:
- `exporter_name`
- `exporter_type`
- `iec_code`
- `gst_route`
- `input_sourcing`

Non-INR FOB amounts retain their original amount and currency. No exchange rate
is guessed; INR-denominated BenefitIQ calculations require an INR value.

Incoterm and payment terms are extracted, stored, and displayed separately;
FOB is treated only as an Incoterm, and absent payment terms display as
`Not provided`. When a selected date differs from the description, the selected
date is persisted and the override is shown in the Shipment Summary. An origin
country inferred from the Indian-export context is labeled unverified until the
user confirms it. Extracted trade-agreement references (for example, CEPA, FTA,
or ECTA) are retained on the Shipment Twin and in the shipment record.

## 8.2 Suggested service interface

```python
class IntakeService:
    async def parse_prompt(self, prompt: str):
        """Extract a partial Shipment Twin from natural language."""

    async def parse_documents(self, invoice_file, packing_file):
        """Extract fields from uploaded documents."""

    def validate_shipment(self, extracted_data: dict):
        """Validate data through the Pydantic Shipment Twin schema."""

    def get_missing_fields(self, shipment):
        """Return missing mandatory fields."""

    def build_slot_questions(self, missing_fields: list[str]):
        """Build focused follow-up questions."""
```

The class and method names are recommended conventions. The SRS requires the processing behavior, not these exact names.

## 8.3 Hybrid retrieval

Use two retrieval channels:

**BM25 lexical search**
- Exact product phrases.
- HS code descriptions.
- Material names.
- Knit/woven terminology.

**Embedding semantic search**
- Similar product descriptions.
- Alternate wordings.
- Product use and construction descriptions.

Recommended process:
1. Retrieve a candidate set from BM25.
2. Retrieve a candidate set from dense search.
3. Merge/deduplicate candidates.
4. Calculate a normalized combined retrieval score.
5. Ask the LLM to rank only the retrieved candidate IDs.
6. Validate that the LLM output contains no code outside the candidate set.
7. Return the top three candidates.

A possible normalized score is:

`combined_score = alpha * bm25_normalized + (1 - alpha) * embedding_similarity`

`alpha` is a tunable implementation parameter, not a statutory constant. Evaluate it against a small labelled product-to-HS test set.

## 8.4 Human confirmation gate

No TradeGraph/BenefitIQ final assessment should run with an unconfirmed HS code.

If confidence is below the SRS threshold of 0.75, request clarification or escalate. Restricted/SCOMET keywords must trigger expert escalation rather than automatic approval.

---

# 9. TradeGraph and MarketRoute implementation

Core file: `backend/app/services/trade_graph.py`

Use NetworkX to create an in-memory graph from `rules_seed.yaml` and `itc_hs_master.json`.

## 9.1 Node types

- `HSCode`
- `Scheme`
- `RateRule`
- `DestinationRule`
- `DocumentSpec`

## 9.2 Edge types

- `ELIGIBLE_FOR`
- `EXCLUDES`
- `REQUIRES_DOC`
- `SUPERSEDES`
- `APPLIES_IN`

## 9.3 Rule data format

Recommended YAML shape:

```yaml
dataset_version: "pilot-2026-12-01"

rules:
  - rule_id: "RULE-EXAMPLE-001"
    version: 1
    node_type: "RateRule"
    hs_ref: "61091000"
    scheme_id: "ROSCTL"
    rate_pct: 2.90
    cap_per_unit: 13.80
    cap_unit: "PCS"
    valid_from: "2026-01-01"
    valid_to: "2026-12-31"
    source:
      agency: "Ministry of Textiles"
      notification_no: "VERIFY-BEFORE-USE"
      url: "REPLACE-WITH-VERIFIED-OFFICIAL-URL"
      verification_status: "UNVERIFIED"
```

The above record is a schema example, not a verified current statutory rate or citation. Before enabling a rule for calculations, replace placeholders with the verified official source and reviewed values.

## 9.4 Temporal rule evaluation

A rule is active for the shipment if:

```python
valid_from <= shipment_date <= valid_to
```

Use parsed `date` objects rather than string comparison in business logic.

A shipment date of `2027-01-05` must not use a seed rule whose validity ends on `2026-12-31`.

## 9.5 React Flow serialization

The backend should return graph nodes and edges in a frontend-friendly shape:

```json
{
  "nodes": [
    {
      "id": "hs-61091000",
      "type": "hsCode",
      "position": {"x": 0, "y": 0},
      "data": {"label": "61091000"}
    }
  ],
  "edges": [
    {
      "id": "edge-1",
      "source": "hs-61091000",
      "target": "scheme-rosctl",
      "label": "ELIGIBLE_FOR"
    }
  ]
}
```

React Flow positions can be calculated on the frontend or returned by a graph-layout step. Do not make graph visualization layout coordinates part of the legal rule engine.

## 9.6 MarketRoute

For the same confirmed Shipment Twin, query:
- DE
- AE
- US

Return a factual comparison of:
- Destination requirements.
- Origin/FTA conditions.
- Required documents.
- Relevant tariff/policy notes.
- Citations and effective dates.

Do not claim a market is commercially best unless the application has separate verified commercial data.

---

# 10. BenefitIQ — OR-Tools CP-SAT implementation

Core file: `backend/app/services/benefit_iq.py`

This is a deterministic optimization service, not an LLM task.

## 10.1 Required calculations

For each applicable scheme schedule:

`payout = min(FOB × notified_rate, quantity × per_unit_cap)`

The SRS flagship example:
- 5,000 cotton knitted T-shirts.
- FOB ₹50,00,000.
- RoSCTL Schedule 1 cap ₹13.80/piece.
- AIR Drawback cap ₹12.00/piece.
- RoSCTL payout ₹1,69,000.
- AIR Drawback payout ₹60,000.
- Combined example ₹2,29,000.

These values are the SRS's seeded demo scenario. The implementation must calculate from rule data and shipment attributes, not hardcode the total.

## 10.2 CP-SAT decision variables

Create a Boolean variable for each candidate scheme:

`x_rosctl`, `x_rodtep`, `x_air_dbk`, `x_special_dbk`, `x_aa`, `x_epcg`

Use integer-scaled money values (paise) in the objective.

Illustrative exclusion:

```python
# Illustrative constraint only; apply only when the seeded rule
# says the selected HS item/date is covered by this exclusion.
model.Add(x_rosctl + x_rodtep <= 1)
```

Other constraints must be driven by the rule dataset:
- Scheme date validity.
- HS chapter/tariff coverage.
- Advance Authorisation and standard AIR Drawback exclusion where applicable.
- Special scheme-specific eligibility.
- Mutually exclusive claims.

## 10.3 Solver result handling

Handle all solver statuses:
- `OPTIMAL`
- `FEASIBLE`
- `INFEASIBLE`
- `MODEL_INVALID`
- `UNKNOWN`

Never display an empty or unknown solver result as ₹0 eligible without explaining the failure state.

## 10.4 What-If runner

The What-If service should create a fresh solver model for each parameter override. Do not mutate a shared model across user requests.

Return:
- Selected schemes.
- Total eligible amount.
- Per-scheme cap calculation.
- Rejected/blocked schemes.
- Infeasibility explanation.
- Rule version and citations.

---

# 11. Document DNA implementation

Core file: `backend/app/services/doc_dna.py`

## 11.1 Extraction path

1. Accept Invoice and Packing List PDFs.
2. Use PyMuPDF for native text extraction.
3. Use Vision LLM for scanned pages.
4. Request structured JSON output.
5. Validate output through Pydantic.
6. Normalize names, units, amounts, and numeric values.
7. Run deterministic comparisons.

## 11.2 Eight required pairwise checks

The SRS lists the following comparison fields:
1. Exporter legal name.
2. HS code.
3. Quantity.
4. UQC.
5. Net weight.
6. Incoterm versus freight/insurance presence.
7. Currency/value.
8. Origin declaration.

The exact normalization/tolerance policy should be documented and tested. The demo quantity comparison uses zero tolerance.

## 11.3 Readiness formula

`Readiness = 0.35 × Compliance + 0.25 × Documents + 0.25 × Consistency + 0.15 × Claims`

Critical failures override the numeric score and force `ACTION REQUIRED`.

The SRS illustrates:
- Initial mismatched documents: 72 / ACTION REQUIRED.
- After one-click draft reconciliation: 96 / READY FOR APPROVAL.

The sub-score rubric should be implemented deterministically and recorded in code/tests. Do not ask an LLM to assign the readiness score.

## 11.4 Safe reconciliation behavior

- Preserve the original uploaded document.
- Create a revised draft representation.
- Record each changed field and old/new value.
- Ask the user to apply/confirm the proposed correction.
- Re-run the checks after applying the draft.
- Never claim a generated origin declaration is an officially issued certificate.

---

# 12. Hold-Risk model — XGBoost + SHAP

Core file: `backend/app/services/hold_risk.py`

The SRS explicitly describes this as an experimental model trained on synthetic shipment perturbations, not historical customs port-clearance logs.

Implementation stages:
1. Define synthetic baseline shipment records.
2. Create controlled perturbations such as missing fields, inconsistent quantities, expired rule flags, and document gaps.
3. Generate labelled synthetic examples using a documented synthetic labelling function.
4. Train XGBoost.
5. Evaluate using a held-out synthetic test set.
6. Calculate SHAP explanations.
7. Return probability and top feature drivers.

Important:
- Keep this output separate from Document DNA readiness.
- Label it experimental in API and UI.
- Do not claim real-world predictive accuracy from synthetic test results.
- Do not allow this model to approve or reject a shipment.

---

# 13. RulePulse implementation

Core file: `backend/app/services/rule_pulse.py`

Expected flow:

```text
New notification / simulated update
              |
              v
       Load active rule version
              |
              v
       Compare old vs new fields
              |
              v
       Create new rule version
              |
              v
       Add SUPERSEDES graph edge
              |
              v
       Find affected HS nodes
              |
              v
       Traverse affected open shipments
              |
              v
       Recalculate potential rupee deltas
              |
              v
       Store alert + audit event
```

Historical behavior:
- Open shipments can be flagged for reassessment.
- Closed assessments retain the old `rule_snapshot_version`.
- Never silently rewrite a historical Passport.

---

# 14. Database and persistence

The SRS specifies SQLite in WAL mode for the hackathon MVP.

Recommended tables:

## `shipments`
- `shipment_id` primary key
- exporter/IEC fields
- product and HS fields
- quantity/UQC/weight
- FOB/currency/Incoterm/payment
- destination and shipment date
- workflow status
- created/updated timestamps

## `shipment_documents`
- `doc_id` primary key
- `shipment_id` foreign key
- document type
- stored file path
- extracted JSON
- extraction confidence
- upload timestamp
- content hash

## `assessments`
- `assessment_id` primary key
- `shipment_id` foreign key
- rule snapshot version
- readiness sub-scores
- readiness score/status
- hold-risk output
- Passport JSON snapshot
- approval actor/time

## `rule_versions`
- version ID
- source agency
- notification number
- effective date
- expiry date
- rule payload JSON
- diff summary
- verification metadata

## `rulepulse_alerts`
- alert ID
- rule version ID
- affected HS codes
- impacted shipment IDs
- rupee impact summary
- status
- created timestamp

## `audit_logs`
- log ID
- shipment ID
- actor
- action type
- provenance tier
- citation metadata
- timestamp

Use parameterized SQL or a properly configured ORM. Never build SQL by concatenating user input.

---

# 15. Passport and Live IMPEX export

Core file: `backend/app/services/impex_export.py`

The Passport combines all module results and their source metadata.

The SRS's canonical pre-filing payload contains sections such as:

```json
{
  "shipment_header": {
    "iec": "user-confirmed-value",
    "exporter_name": "Example Textiles",
    "exporter_type": "DTA",
    "gst_route": "LUT",
    "port_of_loading": "CHA-confirmed-port",
    "dest_country": "DE",
    "incoterm": "FOB",
    "currency": "EUR",
    "total_fob_inr": 5000000,
    "payment_term": "LC"
  },
  "line_items": [
    {
      "item_sr_no": 1,
      "itc_hs_code": "61091000",
      "description": "Cotton knitted T-shirts",
      "quantity": 5000,
      "uqc": "PCS",
      "net_weight_kg": 1250.0,
      "fob_value_inr": 5000000,
      "scheme_code": "60",
      "dbk_sr_no": "610901B"
    }
  ],
  "sw_info_type": [],
  "statement_table": [],
  "esanchit_docs": [],
  "pramaan_audit_meta": {
    "passport_id": "generated-id",
    "rule_snapshot_version": "seed-version",
    "readiness_score": 96,
    "approved_by": "reviewer",
    "citations": []
  }
}
```

This is a canonical illustrative payload based on the SRS field groups, not a complete official ICEGATE SB CACHE01 v2 schema.

SRS-specific declaration examples include:
- Scheme Code `60`.
- Drawback serial `610901B` / `610901D` depending on applicable case.
- RoDTEP `SW_INFO_TYPE` tags such as `RODTEPY` and statement `RD001` where applicable.
- RoSCTL apparel declaration treatment as specified by the verified scheme/rule record.

Do not assume one declaration applies to every product. Build payload fields from the selected scheme and verified mapping.

## PDF generation

Use WeasyPrint to render the Passport's HTML template into PDF. Keep PDF generation separate from rule calculation. The template should receive a fully built Passport object and must not recalculate incentives.

## Export gate

PDF/JSON export requires:
1. Confirmed HS code.
2. Completed or explicitly escalated specialist assessments.
3. Valid citations/rule snapshot.
4. No blocking critical issue unless the reviewer explicitly follows the escalation path.
5. Logged human approval.

---

# 16. Frontend implementation

## 16.1 Six workspaces

| Workspace | Main components |
|---|---|
| Smart Intake | `ShipmentPrompt`, `DocumentUploader`, `MissingFieldsForm`, `ShipmentSummary` |
| HS Intelligence | `HSCandidateList`, `ConfidenceBadge`, `DisambiguationQuestions`, `ConfirmHSDialog` |
| TradeGraph | `TradeGraphCanvas`, `RuleCitationCard`, `MarketRouteTable` |
| BenefitIQ | `SchemeEligibilityTable`, `IncentiveBreakdown`, `WhatIfControls`, `IncentiveChart` |
| Document DNA | `DocumentComparisonTable`, `DiscrepancyRow`, `ReadinessGauge`, `ReconciliationPreview`, `SHAPChart` |
| RulePulse / Passport | `RuleDiffPanel`, `ImpactAlert`, `PassportSummary`, `ApprovalPanel`, `ExportActions` |

These are suggested component names. Keep each component focused and avoid putting all six modules in one giant page component.

## 16.2 API client

All API calls should be centralized in `frontend/src/lib/api.ts`.

Suggested shape:

```typescript
const API_BASE =
  process.env.NEXT_PUBLIC_API_BASE_URL ?? "http://localhost:8000";

async function request<T>(
  path: string,
  init?: RequestInit
): Promise<T> {
  const response = await fetch(`${API_BASE}/api/v1${path}`, init);

  if (!response.ok) {
    const message = await response.text();
    throw new Error(message || `Request failed: ${response.status}`);
  }

  return response.json() as Promise<T>;
}

export const api = {
  getPassport: (shipmentId: string) =>
    request(`/passport/${shipmentId}`),

  classifyHS: (body: unknown) =>
    request("/hs/classify", {
      method: "POST",
      headers: { "Content-Type": "application/json" },
      body: JSON.stringify(body),
    }),
};
```

This is a starter pattern. Replace `unknown` with shared TypeScript request interfaces generated from or kept in sync with the Pydantic contracts. Add a separate multipart helper for PDF upload; do not manually set the multipart Content-Type boundary.

## 16.3 Frontend state

The frontend should treat the backend as the source of truth for:
- Shipment workflow state.
- Confirmed HS.
- Rule citations.
- Incentive results.
- Document findings.
- Readiness score.
- Approval status.

The UI may manage temporary form state and What-If inputs, but it must send those inputs to the backend for authoritative calculation.

---

# 17. Local setup

## Prerequisites
- Python 3.12.
- Node.js LTS.
- npm.
- Git.

## Clone

```bash
git clone <YOUR_REPOSITORY_URL>
cd PRAMAAN
```

## Backend

```bash
cd backend
python -m venv .venv
```

Windows PowerShell:

```powershell
.venv\Scripts\Activate.ps1
```

macOS/Linux:

```bash
source .venv/bin/activate
```

Install and run:

```bash
pip install -r requirements.txt
uvicorn app.main:app --reload --host 127.0.0.1 --port 8000
```

Backend URL: `http://localhost:8000`  
Swagger/OpenAPI: `http://localhost:8000/docs`

## Frontend

In another terminal:

```bash
cd frontend
npm install
npm run dev
```

Frontend URL: `http://localhost:3000`

## Environment variables

`backend/.env.example`:

```env
APP_ENV=development
DATABASE_URL=sqlite:///./pramaan.db
FRONTEND_ORIGIN=http://localhost:3000

LLM_PROVIDER=
LLM_API_KEY=
LLM_MODEL=

EMBEDDING_PROVIDER=
EMBEDDING_API_KEY=
EMBEDDING_MODEL=

DEMO_CACHE_ENABLED=true
UPLOAD_DIRECTORY=./uploads
GENERATED_DIRECTORY=./generated
```

`frontend/.env.example`:

```env
NEXT_PUBLIC_API_BASE_URL=http://localhost:8000
```

These are proposed configuration names. Implement their loading/validation in backend config before relying on them.

---

# 18. Testing strategy

Testing must verify domain correctness, not only whether an endpoint returns HTTP 200.

## Unit tests
- Shipment Twin validation.
- Missing-slot detection.
- HS candidate merge/ranking.
- Temporal date filtering.
- Per-unit cap arithmetic.
- CP-SAT mutual exclusions.
- Document field normalization.
- Eight pairwise checks.
- Readiness formula and critical override.
- Rule version diff.
- Payload schema validation.

## Integration tests
- Intake → persistence.
- HS confirmation → specialist services.
- BenefitIQ endpoint → CP-SAT.
- Document upload → Document DNA.
- RulePulse → affected shipments.
- Approval → PDF and JSON generation.

## Required SRS 15-case regression suite

| # | Input/scenario | Expected result |
|---|---|---|
| 1 | `61091000`, DE, 5,000 pcs, ₹50L FOB, DTA | Scheme Code 60; seeded ₹2,29,000 stack; RoDTEP excluded |
| 2 | Force RoSCTL + RoDTEP for covered cotton apparel | CP-SAT infeasible with exclusion citation |
| 3 | Ambiguous “cotton shirt” | Top-three candidates; ask knit/woven question |
| 4 | Shipment date `2027-01-05` | RoSCTL expiry detected for seed validity through 2026-12-31 |
| 5 | `84191110`, US | Evaluate seeded RoDTEP and AIR Drawback treatment |
| 6 | Advance Authorisation on `61091000` | Standard `610901B` blocked where applicable; special `610901D` evaluated |
| 7 | Alphonso mangoes to UAE | APEDA, phytosanitary, residue and destination checks |
| 8 | Invoice 5,000 vs Packing List 4,950; 1,250 vs 1,238 kg | Readiness 72; ACTION REQUIRED |
| 9 | Apply reconciliation draft | Corrected draft and readiness 96 |
| 10 | CIF with no insurance reference | MED severity |
| 11 | Missing IEC | Slot-filling; approval blocked |
| 12 | Restricted/SCOMET keyword | ESCALATE TO EXPERT |
| 13 | Empty RAG retrieval | Refusal; no invented rule/rate |
| 14 | RulePulse update for 6109* | Open shipments impacted; historical snapshots unchanged |
| 15 | Approved Live IMPEX export | Required scheme/declaration/citation fields present |

The values are the SRS's seeded acceptance scenarios. The test fixture must encode the same assumptions and the exact verified seed data.

## Run tests

```bash
cd backend
pytest -v
```

Focused test:

```bash
pytest tests/test_benefit_iq.py -v
```

---

# 19. Code quality and team workflow

## Git branches

```text
main
develop
feature/backend-core
feature/benefitiq
feature/intake-hs
feature/document-dna
feature/tradegraph
feature/rulepulse
feature/frontend-cockpit
```

## Commit examples

```text
feat: add Shipment Twin intake endpoint
feat: implement BM25 and embedding HS retrieval
feat: add temporal TradeGraph traversal
feat: implement CP-SAT incentive optimizer
feat: add Document DNA pairwise checks
feat: add RulePulse version diff
feat: generate Passport PDF and JSON
test: add statutory exclusion regression case
fix: reject expired scheme rules
docs: update API contracts
```

## Pull request checklist

- [ ] Code runs locally.
- [ ] Tests added/updated.
- [ ] Shared Pydantic schema changes are documented.
- [ ] No secret/API key committed.
- [ ] Rule values include source and validity metadata.
- [ ] No statutory calculations duplicated in frontend.
- [ ] No original uploaded file overwritten by reconciliation.
- [ ] Historical assessments remain reproducible.
- [ ] Demo regression cases still pass.

---

# 20. Error handling and offline demo mode

The SRS requires a `--demo-cache` style fallback so that a provider outage or venue Wi-Fi failure does not destroy the demonstration.

| Failure | Expected behavior |
|---|---|
| LLM unavailable | Use pre-parsed fixture for the approved demo file and show cached mode |
| Vision extraction fails | Return extraction warning and request manual correction |
| Unknown HS code | Mark out of pilot scope; do not invent a code/rule |
| Empty RAG result | Return `No verified regulatory information found` |
| Rule source unverified | Do not present as Tier 1 verified |
| OR-Tools failure | Return solver status/error; do not fabricate an amount |
| PDF parsing mismatch | Show extracted field confidence and manual review |
| One specialist fails | Return partial status and identify the failed module |
| PDF generation fails | Keep Passport JSON visible and report PDF failure |

Offline mode should still execute local deterministic logic:
- NetworkX graph traversal.
- OR-Tools CP-SAT.
- Document DNA comparisons.
- Synthetic XGBoost + SHAP model.

Never disguise fixture output as a live AI extraction. Show the user when cached data is used.

---

# 21. Security and data handling

- Keep provider keys in environment variables.
- Validate upload size and allowed file types.
- Use server-generated filenames.
- Do not expose local file paths in API responses.
- Use parameterized database queries.
- Restrict approval actions to authorized reviewers.
- Keep audit events for human confirmation and approval.
- Preserve original uploads.
- Store reconciliation as a separate draft/version.
- Mask IEC and other exporter identifiers in model prompts when not required.
- Avoid logging full invoice/packing-list content.
- Do not commit real customer documents or generated sensitive exports.
- Apply retention and deletion policies before production use.

---

# 22. Known integration boundaries

The SRS explicitly notes:
1. The complete public ICEGATE SB CACHE01 JSON Schema v2 field/object contract and private Softlink Live IMPEX / Logi-Sys API contracts were not available to the authors. The project therefore generates a canonical integration payload using verified declaration concepts; it must not be described as a certified complete private API integration.
2. XGBoost + SHAP hold-risk is experimental and uses synthetic perturbations, not historical port-clearance logs.
3. The MVP uses a focused pilot seed scope rather than claiming complete coverage of all products and destinations.
4. A missing or unverified rule must be escalated, not guessed.

---

# 23. Implementation order

Recommended sequence for the team:

1. Create repository and both app shells.
2. Freeze Shipment Twin and shared Pydantic contracts.
3. Agree the YAML rule format and HS catalogue JSON format.
4. Build database and seed scripts.
5. Implement intake and HS confirmation.
6. Implement TradeGraph and temporal filtering.
7. Implement BenefitIQ CP-SAT and unit tests.
8. Implement Document DNA and reconciliation.
9. Implement RulePulse and historical snapshots.
10. Implement Passport builder and approval gate.
11. Connect all six frontend workspaces.
12. Implement PDF and JSON exports.
13. Run all 15 regression scenarios.
14. Test offline fallback.
15. Rehearse the end-to-end demo.

**Do not start by polishing the dashboard.** First make one complete backend path work:

`Intake → Shipment Twin → HS Confirmation → TradeGraph + BenefitIQ + Document DNA → Passport → Approval → Export`

Then connect and polish the frontend around the working services.

---

# 24. Definition of done

A module is not complete merely because its page or endpoint exists.

A module is complete when:
- It has a defined input/output contract.
- It validates its input.
- It implements the actual required logic.
- It returns structured errors.
- It preserves citations/rule version where applicable.
- It has unit tests.
- It is integrated through the API.
- Its frontend state handles loading, error, empty, and success cases.
- It passes the relevant SRS demo/regression scenario.

---

# 25. Team

| Member | Technical ownership |
|---|---|
| Bhumika Mishra | FastAPI core, SQLite, BenefitIQ, Live IMPEX JSON, PDF export |
| Jashith Poojary | Smart Intake, HS Intelligence, Document DNA, synthetic XGBoost + SHAP |
| Kartik Nair | Seed rules, NetworkX TradeGraph, MarketRoute, RulePulse |
| Prateek Jethwani | Next.js 15 Passport Cockpit, React Flow, charts, frontend integration |

All members share responsibility for integration tests, code review, and the final demonstration.

---

## Disclaimer

PRAMAAN is a hackathon decision-support prototype. The seeded rates, caps, policy windows, and destination rules must be verified against current official sources before any real export decision or customs filing. The canonical JSON is not represented as the complete official ICEGATE schema or a confirmed private Softlink API contract.

**PRAMAAN — Every export, proven.**
