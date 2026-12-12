import { mockRunBenefitIQ } from "@/lib/benefitiq-mock";
import {
  buildDocPairFromShipment,
  DOC_DNA_PRESETS,
  mockPredictHoldRisk,
  mockRun8Checks,
} from "@/lib/doc-dna-mock";
import { RULE_DATASET_VERSION } from "@/lib/tradegraph-mock";
import type {
  DocumentPayload,
  LiveImpexExportResponse,
  PassportApprovalRequest,
  PassportResponse,
  ShipmentTwin,
} from "@/types/pramaan";

export interface PassportAuditEntry {
  id: string;
  shipment_id: string;
  actor: string;
  action: "PASSPORT_ASSEMBLED" | "PASSPORT_APPROVED" | "PASSPORT_ESCALATED";
  notes: string | null;
  created_at: string;
}

export interface PassportScenarioPreset {
  id: string;
  label: string;
  description: string;
  shipment: ShipmentTwin;
  invoice: DocumentPayload;
  packingList: DocumentPayload;
}

export const PASSPORT_SCENARIO_PRESETS: PassportScenarioPreset[] = [
  {
    id: "flagship-6109-de",
    label: "61091000 · Germany (Reconciled 96/100)",
    description:
      "Flagship Tirupur knitwear shipment with HS confirmed, Document DNA reconciled, and RoSCTL + AIR Drawback stack.",
    shipment: {
      shipment_id: "SHP-PASS-6109DE",
      exporter_name: "Tirupur Knitwear Exports Pvt Ltd",
      exporter_type: "Manufacturer Exporter",
      iec_code: "AAACT1234F",
      gst_route: "IGST Paid with Refund",
      input_sourcing: "Domestic 100% Cotton Yarn",
      product_description:
        "100% cotton knitted men's crew-neck t-shirts, dyed, 180 GSM",
      hs_code: "61091000",
      confirmed_hs8: "61091000",
      hs_confirmed: true,
      origin_country: "IN",
      destination_country: "DE",
      incoterm: "FOB",
      fob_value_inr: 5000000,
      quantity: 5000,
      unit: "PCS",
      gross_weight_kg: 1320,
      net_weight_kg: 1250,
      shipment_date: "2026-12-18",
      status: "passport_pending",
    },
    invoice: {
      ...DOC_DNA_PRESETS[0].invoice,
      origin_declaration: "Goods are of Indian Origin (IN).",
    },
    packingList: {
      ...DOC_DNA_PRESETS[0].invoice,
      origin_declaration: "Goods are of Indian Origin (IN).",
    },
  },
  {
    id: "cif-6205-ae",
    label: "62052000 · UAE CIF Review (83/100)",
    description:
      "Woven cotton shirts to Dubai under CIF with missing insurance reference — triggers Action Required review.",
    shipment: {
      shipment_id: "SHP-PASS-6205AE",
      exporter_name: "Alpha Textiles Pvt Ltd",
      exporter_type: "Merchant Exporter",
      iec_code: "AABCA8812K",
      gst_route: "LUT Bond",
      input_sourcing: "Domestic Woven Cotton Poplin",
      product_description:
        "Men's woven 100% cotton formal shirts, long sleeve",
      hs_code: "62052000",
      confirmed_hs8: "62052000",
      hs_confirmed: true,
      origin_country: "IN",
      destination_country: "AE",
      incoterm: "CIF",
      fob_value_inr: 300000,
      quantity: 1000,
      unit: "PCS",
      gross_weight_kg: 280,
      net_weight_kg: 250,
      shipment_date: "2026-12-20",
      status: "passport_pending",
    },
    invoice: { ...DOC_DNA_PRESETS[1].invoice },
    packingList: { ...DOC_DNA_PRESETS[1].packingList },
  },
  {
    id: "rodtep-8419-us",
    label: "84191110 · USA RoDTEP Clean (96/100)",
    description:
      "Instantaneous gas water heaters bound for US with RoDTEP Appendix 4R claim and clean invoice/packing pair.",
    shipment: {
      shipment_id: "SHP-PASS-8419US",
      exporter_name: "Pune Thermal Systems LLP",
      exporter_type: "Manufacturer Exporter",
      iec_code: "AADFP4490M",
      gst_route: "IGST Paid with Refund",
      input_sourcing: "Domestic Copper Heat Exchangers",
      product_description:
        "Instantaneous gas water heaters, non-electric, 12L capacity",
      hs_code: "84191110",
      confirmed_hs8: "84191110",
      hs_confirmed: true,
      origin_country: "IN",
      destination_country: "US",
      incoterm: "FOB",
      fob_value_inr: 1000000,
      quantity: 200,
      unit: "NOS",
      gross_weight_kg: 1920,
      net_weight_kg: 1800,
      shipment_date: "2026-12-22",
      status: "passport_pending",
    },
    invoice: {
      exporter_name: "Pune Thermal Systems LLP",
      hs_code: "84191110",
      quantity: 200,
      uqc: "NOS",
      net_weight_kg: 1800,
      incoterm: "FOB",
      currency: "INR",
      fob_value_inr: 1000000,
      origin_country: "IN",
      origin_declaration: "Goods are of Indian Origin (IN).",
      insurance_ref: "",
    },
    packingList: {
      exporter_name: "Pune Thermal Systems LLP",
      hs_code: "84191110",
      quantity: 200,
      uqc: "NOS",
      net_weight_kg: 1800,
    },
  },
];

function nowIso(): string {
  return new Date().toISOString();
}

function makeHex(len: number): string {
  return Math.random().toString(16).slice(2, 2 + len).toUpperCase().padEnd(len, "0");
}

/**
 * UI-only Export Readiness Passport assembler aligned with
 * backend/app/services/impex_export.py assemble_passport.
 * Replace with api.getPassport(shipmentId) during backend integration.
 */
export function mockAssemblePassport(
  shipment: ShipmentTwin,
  overrideDocs?: { invoice: DocumentPayload; packingList: DocumentPayload }
): { passport: PassportResponse; initialAudit: PassportAuditEntry } {
  const effectiveHs = shipment.confirmed_hs8 ?? shipment.hs_code ?? "61091000";

  const benefitOutput = mockRunBenefitIQ({
    shipment_id: shipment.shipment_id,
    hs_code: effectiveHs,
    dest_country: shipment.destination_country || "DE",
    fob_value_inr: shipment.fob_value_inr > 0 ? shipment.fob_value_inr : 5000000,
    quantity: shipment.quantity > 0 ? shipment.quantity : 5000,
    shipment_date: shipment.shipment_date || "2026-12-18",
    use_advance_authorisation: false,
    forced_schemes: null,
  });

  const docs = overrideDocs ?? buildDocPairFromShipment(shipment);
  const reconciledInv: DocumentPayload = overrideDocs
    ? docs.invoice
    : {
        ...docs.invoice,
        hs_code: effectiveHs,
        origin_declaration:
          String(docs.invoice.origin_declaration ?? "").trim() ||
          "Goods are of Indian Origin (IN).",
      };
  const reconciledPkl: DocumentPayload = overrideDocs
    ? docs.packingList
    : {
        ...reconciledInv,
      };

  const docDna = mockRun8Checks(reconciledInv, reconciledPkl);
  const holdRisk = mockPredictHoldRisk(reconciledInv, reconciledPkl);
  const assessmentId = `ASM-${makeHex(8)}`;
  const createdAt = nowIso();

  const passport: PassportResponse = {
    assessment_id: assessmentId,
    shipment,
    benefit_iq: benefitOutput.result,
    document_dna: {
      checks_run: docDna.checks_run,
      findings: docDna.findings,
      high_severity_count: docDna.high_severity_count,
      med_severity_count: docDna.med_severity_count,
      readiness_score: docDna.readiness_score,
      status: docDna.status,
      passed: docDna.passed,
    },
    hold_risk: holdRisk,
    rule_snapshot_id: benefitOutput.result.rule_snapshot_id || RULE_DATASET_VERSION,
    approval_status: shipment.status === "approved" ? "approved" : "pending",
    created_at: createdAt,
  };

  const initialAudit: PassportAuditEntry = {
    id: `AUD-${makeHex(6)}`,
    shipment_id: shipment.shipment_id,
    actor: "PRAMAAN Assembler",
    action: "PASSPORT_ASSEMBLED",
    notes: `Pinned to rule snapshot ${passport.rule_snapshot_id}; readiness score ${passport.document_dna.readiness_score}/100.`,
    created_at: createdAt,
  };

  return { passport, initialAudit };
}

/**
 * UI-only approval gate transition aligned with
 * backend/app/services/impex_export.py approve_passport.
 */
export function mockApprovePassport(
  passport: PassportResponse,
  req: PassportApprovalRequest
): { passport: PassportResponse; auditEntry: PassportAuditEntry } {
  const normalized = req.decision === "APPROVE" ? "approved" : "escalated";
  const timestamp = nowIso();

  const updatedPassport: PassportResponse = {
    ...passport,
    approval_status: normalized,
    approved_by: req.actor.trim() || "Compliance Reviewer",
    approved_at: timestamp,
    shipment: {
      ...passport.shipment,
      status: normalized === "approved" ? "approved" : "escalated",
    },
  };

  const auditEntry: PassportAuditEntry = {
    id: `AUD-${makeHex(6)}`,
    shipment_id: passport.shipment.shipment_id,
    actor: updatedPassport.approved_by ?? "Compliance Reviewer",
    action: normalized === "approved" ? "PASSPORT_APPROVED" : "PASSPORT_ESCALATED",
    notes: req.notes?.trim() ? req.notes.trim() : null,
    created_at: timestamp,
  };

  return { passport: updatedPassport, auditEntry };
}

/**
 * UI-only canonical Live IMPEX JSON builder aligned with
 * backend/app/services/impex_export.py export_live_impex_json.
 * Strictly gated on human reviewer approval.
 */
export function mockBuildLiveImpexPayload(
  passport: PassportResponse
): LiveImpexExportResponse {
  if (passport.approval_status !== "approved") {
    throw new Error(
      "Export is gated: human reviewer approval is required before export."
    );
  }

  const bundle = passport.benefit_iq.optimal_bundle;
  const schemeCode = bundle.length > 0 ? bundle[0].code : "NONE";
  const dbkSrNo =
    bundle.find((b) => b.code.includes("B"))?.code ?? null;

  return {
    file_path: `generated/${passport.shipment.shipment_id}_live_impex.json`,
    payload: {
      scheme_code: schemeCode,
      dbk_sr_no: dbkSrNo,
      sw_info_type: "PGT",
      statement_table: bundle.map((b) => ({
        scheme: b.scheme,
        code: b.code,
        amount_inr: b.amount_inr,
        rate_pct: b.rate_pct,
      })),
      esanchit_docs: ["Commercial Invoice", "Packing List"],
      pramaan_audit_meta: {
        assessment_id: passport.assessment_id,
        rule_snapshot_id: passport.rule_snapshot_id,
        approved_by: passport.approved_by ?? null,
        approved_at: passport.approved_at ?? null,
        readiness_score: passport.document_dna.readiness_score,
      },
    },
  };
}
