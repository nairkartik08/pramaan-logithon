import { mockRunBenefitIQ } from "@/lib/benefitiq-mock";
import {
  buildDocPairFromShipment,
  mockPredictHoldRisk,
  mockRun8Checks,
} from "@/lib/doc-dna-mock";
import { RULE_SNAPSHOT_VERSION } from "@/lib/tradegraph-mock";
import type {
  DocumentPayload,
  LiveImpexExportResponse,
  PassportApprovalRequest,
  PassportResponse,
  ShipmentTwin,
} from "@/types/pramaan";

export interface PassportAuditEntry {
  id: string;
  action: string;
  actor: string;
  notes?: string | null;
  created_at: string;
}

export interface PassportScenarioPreset {
  id: string;
  label: string;
  shipment: ShipmentTwin;
  invoice: DocumentPayload;
  packingList: DocumentPayload;
}

export const PASSPORT_SCENARIO_PRESETS: PassportScenarioPreset[] = [
  {
    id: "tirupur-ready",
    label: "Tirupur 61091000 · Clean Parity",
    shipment: {
      shipment_id: "SHP-PASSPORT-6109",
      exporter_name: "Kaveri Knitwear Exports Pvt Ltd",
      exporter_type: "Manufacturer Exporter",
      iec_code: "AAACK1234F",
      gst_route: "LUT",
      input_sourcing: "Domestic",
      product_description:
        "5,000 cotton knit T-shirts from Tirupur to Germany, FOB ₹50,00,000",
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
      status: "hs_confirmed",
    },
    invoice: {
      exporter_name: "Kaveri Knitwear Exports Pvt Ltd",
      hs_code: "61091000",
      quantity: 5000,
      uqc: "PCS",
      net_weight_kg: 1250,
      incoterm: "FOB",
      currency: "INR",
      fob_value_inr: 5000000,
      origin_country: "IN",
      origin_declaration: "Goods are of Indian Origin (IN).",
    },
    packingList: {
      exporter_name: "Kaveri Knitwear Exports Pvt Ltd",
      hs_code: "61091000",
      quantity: 5000,
      uqc: "PCS",
      net_weight_kg: 1250,
      incoterm: "FOB",
      origin_country: "IN",
    },
  },
  {
    id: "pune-ae-cepa",
    label: "Pune 84191110 → UAE (CEPA)",
    shipment: {
      shipment_id: "SHP-PASSPORT-8419",
      exporter_name: "Sahyadri Thermal Systems LLP",
      exporter_type: "Manufacturer Exporter",
      iec_code: "AABCS9087K",
      gst_route: "LUT",
      input_sourcing: "Domestic",
      product_description:
        "400 instantaneous gas water heaters for domestic use to UAE",
      hs_code: "84191110",
      confirmed_hs8: "84191110",
      hs_confirmed: true,
      origin_country: "IN",
      destination_country: "AE",
      incoterm: "CIF",
      fob_value_inr: 3200000,
      quantity: 400,
      unit: "NOS",
      gross_weight_kg: 4400,
      net_weight_kg: 4000,
      shipment_date: "2026-12-18",
      status: "hs_confirmed",
    },
    invoice: {
      exporter_name: "Sahyadri Thermal Systems LLP",
      hs_code: "84191110",
      quantity: 400,
      uqc: "NOS",
      net_weight_kg: 4000,
      incoterm: "CIF",
      insurance_ref: "MARITIME-INS-2026-884",
      currency: "INR",
      fob_value_inr: 3200000,
      origin_country: "IN",
      origin_declaration: "CEPA Indian Origin (IN).",
    },
    packingList: {
      exporter_name: "Sahyadri Thermal Systems LLP",
      hs_code: "84191110",
      quantity: 400,
      uqc: "NOS",
      net_weight_kg: 4000,
      incoterm: "CIF",
      origin_country: "IN",
    },
  },
];

export function mockAssemblePassport(
  shipment: ShipmentTwin,
  docs?: { invoice?: DocumentPayload; packingList?: DocumentPayload }
): { passport: PassportResponse; initialAudit: PassportAuditEntry } {
  const hsCode = shipment.confirmed_hs8 ?? shipment.hs_code ?? "61091000";
  const benefitSim = mockRunBenefitIQ({
    shipment_id: shipment.shipment_id,
    hs_code: hsCode,
    dest_country: shipment.destination_country,
    fob_value_inr: shipment.fob_value_inr,
    quantity: shipment.quantity,
    shipment_date: shipment.shipment_date ?? "",
    use_advance_authorisation:
      shipment.input_sourcing?.toLowerCase().includes("aa") ?? false,
    forced_schemes: null,
  });

  const fallbackPair = buildDocPairFromShipment({
    ...shipment,
    status: "approved",
  });
  const invoice = docs?.invoice ?? fallbackPair.invoice;
  const packingList = docs?.packingList ?? fallbackPair.packingList;

  const docCheck = mockRun8Checks(invoice, packingList);
  const holdRisk = mockPredictHoldRisk(invoice, packingList);

  const now = new Date().toISOString();
  const assessmentId = `ASM-${Math.random()
    .toString(16)
    .slice(2, 10)
    .toUpperCase()}`;

  const approvalStatus =
    shipment.status === "approved"
      ? "approved"
      : shipment.status === "escalated"
      ? "escalated"
      : "pending";

  const passport: PassportResponse = {
    assessment_id: assessmentId,
    shipment,
    benefit_iq: benefitSim.result,
    document_dna: {
      checks_run: docCheck.checks_run,
      findings: docCheck.findings,
      high_severity_count: docCheck.high_severity_count,
      med_severity_count: docCheck.med_severity_count,
      readiness_score: docCheck.readiness_score,
      status: docCheck.status,
      passed: docCheck.passed,
    },
    hold_risk: holdRisk,
    rule_snapshot_id: benefitSim.result.rule_snapshot_id || RULE_SNAPSHOT_VERSION,
    approval_status: approvalStatus,
    created_at: now,
  };

  return {
    passport,
    initialAudit: {
      id: `AUD-${Math.random().toString(16).slice(2, 10).toUpperCase()}`,
      action: "PASSPORT_ASSEMBLED",
      actor: "pramaan-engine",
      notes: `Assembled snapshot ${assessmentId} pinned to ${passport.rule_snapshot_id}.`,
      created_at: now,
    },
  };
}

export function mockApprovePassport(
  passport: PassportResponse,
  req: PassportApprovalRequest
): { passport: PassportResponse; auditEntry: PassportAuditEntry } {
  const now = new Date().toISOString();
  const normalized = req.decision === "APPROVE" ? "approved" : "escalated";

  const updated: PassportResponse = {
    ...passport,
    approval_status: normalized,
    approved_by: req.actor,
    approved_at: now,
    shipment: {
      ...passport.shipment,
      status: normalized,
    },
  };

  const auditEntry: PassportAuditEntry = {
    id: `AUD-${Math.random().toString(16).slice(2, 10).toUpperCase()}`,
    action: normalized === "approved" ? "PASSPORT_APPROVED" : "PASSPORT_ESCALATED",
    actor: req.actor,
    notes: req.notes,
    created_at: now,
  };

  return { passport: updated, auditEntry };
}

export function mockBuildLiveImpexPayload(
  passport: PassportResponse
): LiveImpexExportResponse {
  const bundle = passport.benefit_iq.optimal_bundle ?? [];
  const schemeCode = bundle[0]?.code ?? "NONE";
  const dbkSrNo = bundle.find((b) => b.code.includes("B"))?.code ?? null;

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
