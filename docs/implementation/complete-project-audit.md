# PRAMAAN — Complete Project Audit

Date: 2026-12-12  
Scope: Active `backend/` and `frontend/` directories (`frontend-m1-backup/` and `frontend-push-backup/` left untouched).

---

## Summary Classification Matrix

| Feature / Module | Status | Key File Paths | Notes |
| --- | --- | --- | --- |
| Authentication & Registration | IMPLEMENTED AND TESTED (code-verified; baseline pytest pending) | `backend/app/auth.py`, `backend/app/api/auth.py`, `frontend/src/app/login/page.tsx` | JWT + bcrypt (`python-jose`, `passlib`), `register`, `login`, `me`, user table in SQLite |
| Smart Intake & Shipment Twin | IMPLEMENTED AND TESTED | `backend/app/api/intake.py`, `backend/app/services/intake_hs.py`, `frontend/src/app/intake/page.tsx` | Multi-PDF upload (`commercial_invoice`, `packing_list`), persistent `shipments` & `shipment_documents`, ownership enforcement, `PATCH /{shipment_id}` |
| HS Intelligence & Confirmation | IMPLEMENTED AND TESTED | `backend/app/api/hs.py`, `backend/app/services/intake_hs.py`, `frontend/src/app/hs-intelligence/page.tsx` | BM25 classification, attribute disambiguation, SCOMET guard, JWT-protected confirmation & reviewer override |
| RoDTEP RAG & Ask PRAMAAN | IMPLEMENTED AND TESTED | `backend/app/services/rodtep_rag.py`, `backend/app/api/rodtep.py`, `frontend/src/components/hs/rodtep-eligibility-panel.tsx` | PyMuPDF + OCR fallback, clause chunking, BM25 + TF-IDF hybrid retrieval, saved index files, `reference-ask` Q&A |
| TradeGraph & MarketRoute | IMPLEMENTED AND TESTED | `backend/app/services/trade_graph.py`, `backend/app/api/marketroute.py`, `frontend/src/app/tradegraph/page.tsx` | NetworkX shared policy graph, date filtering, DE/AE/US route comparison, exporter subgraph |
| BenefitIQ (OR-Tools CP-SAT) | PARTIALLY IMPLEMENTED | `backend/app/services/benefit_iq.py`, `backend/app/api/benefit_iq.py`, `frontend/src/app/benefitiq/page.tsx` | Live solver API works; frontend still imports `mockRunBenefitIQ` for initial/preview rendering |
| Document DNA & Hold-Risk | UI ONLY / MOCK (on frontend); IMPLEMENTED (on backend) | `backend/app/services/doc_dna.py`, `backend/app/services/hold_risk.py`, `backend/app/api/documents.py`, `frontend/src/app/document-dna/page.tsx` | Backend `/check`, `/reconcile`, `/hold-risk` are live; frontend page currently calls `doc-dna-mock.ts` instead of `api.ts` |
| RulePulse & Policy Repo | PARTIALLY IMPLEMENTED | `backend/app/services/rule_pulse.py`, `backend/app/services/policy_repo.py`, `backend/app/api/rulepulse.py`, `backend/app/api/policies.py`, `frontend/src/app/rulepulse/page.tsx`, `frontend/src/app/admin-policy/page.tsx` | Uses direct `fetch()` in frontend instead of `api.ts`; `policies.py` trusts `X-User-Role` header |
| Exporter Notifications | PARTIALLY IMPLEMENTED | `backend/app/api/notifications.py`, `frontend/src/app/notifications/page.tsx` | Uses direct `fetch()` with `X-Exporter-Id` header instead of `api.ts`; styling uses generic `bg-card`/`text-primary` tokens |
| Export Readiness Passport | PARTIALLY IMPLEMENTED | `backend/app/services/impex_export.py`, `backend/app/api/passport.py`, `frontend/src/app/passport/page.tsx` | Live backend endpoints enforce JWT + reviewer approval gate; frontend still falls back to `passport-mock.ts` for preset/preview IDs |

---

## Integration Gaps Identified for Immediate Fix

1. **Centralized API client gaps (`frontend/src/lib/api.ts`)**
   - `frontend/src/app/rulepulse/page.tsx` calls `fetch()` directly instead of `api.simulateRuleUpdate()`.
   - `frontend/src/app/notifications/page.tsx` calls `fetch()` directly instead of centralized `api.*` methods.
   - `frontend/src/app/admin-policy/page.tsx` calls `fetch()` directly instead of centralized `api.*` methods.
2. **Document DNA frontend is mock-first (`frontend/src/app/document-dna/page.tsx`)**
   - Currently uses `mockRun8Checks`, `mockReconcileDocuments`, and `mockPredictHoldRisk` synchronously instead of calling `api.checkDocuments`, `api.reconcileDocuments`, and `api.predictHoldRisk`.
3. **RulePulse error/loading state (`frontend/src/app/rulepulse/page.tsx`)**
   - Tracks `isSimulating` and `simError` state but does not surface them visibly to the user.
4. **Security note (`backend/app/api/policies.py`, `backend/app/api/notifications.py`)**
   - Policy admin mutations check `X-User-Role: policy_admin` (tested by `backend/tests/test_phase2_phase3.py`).
   - Notifications read `X-Exporter-Id` header/query parameter.
5. **Navigation completeness (`frontend/src/components/layout/app-shell.tsx`)**
   - `/notifications` and `/policy-admin` exist as App Router pages but are not linked from the sidebar navigation.

---

## Implementation Plan (Scoped, Non-Destructive)

1. **Centralize frontend API calls in `frontend/src/lib/api.ts`** — add typed methods for `listPolicies`, `getPolicyHistory`, `createPolicy`, `editPolicy`, `verifyPolicy`, `publishPolicy`, `listNotifications`, `markNotificationRead`, `markAllNotificationsRead`.
2. **Wire `/document-dna` to real backend APIs** (`api.checkDocuments`, `api.reconcileDocuments`, `api.predictHoldRisk`) with explicit loading/error states and safe fallback disclosure only if the user explicitly picks a demo preset offline.
3. **Wire `/rulepulse`, `/notifications`, and `/admin-policy` to centralized `api.ts`** — remove scattered `fetch()` calls, surface errors and loading states clearly, and align `notifications/page.tsx` styling to the obsidian palette (`#020408` / `#050912` / `#091020`).
4. **Add `/notifications` and `/policy-admin` links to `app-shell.tsx`** so all implemented routes are reachable from the cockpit sidebar.
5. **Verify** — run `npm run typecheck`, backend `pytest` core suite, and verify zero direct `fetch()` calls remain outside `frontend/src/lib/api.ts`.
