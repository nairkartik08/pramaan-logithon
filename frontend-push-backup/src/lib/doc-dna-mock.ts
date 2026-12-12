import type {
  DocDnaCheckResponse,
  DocDnaFinding,
  DocReconcileFixes,
  DocReconcileResponse,
  DocumentPayload,
  HoldRiskDriver,
  HoldRiskResponse,
  ShipmentTwin,
} from "@/types/pramaan";

export interface DocDnaScenarioPreset {
  id: string;
  label: string;
  tag: string;
  invoice: DocumentPayload;
  packingList: DocumentPayload;
}

export const DOC_DNA_PRESETS: DocDnaScenarioPreset[] = [
  {
    id: "flagship-mismatch",
    label: "Flagship Mismatch (5,000 vs 4,950 · 72 → 96)",
    tag: "SRS Case 08 / 09",
    invoice: {
      exporter_name: "Tirupur Knitwear Exports Pvt Ltd",
      hs_code: "61091000",
      quantity: 5000,
      uqc: "PCS",
      net_weight_kg: 1250,
      incoterm: "FOB",
      currency: "INR",
      fob_value_inr: 5000000,
      origin_country: "IN",
      origin_declaration: "",
      insurance_ref: "",
    },
    packingList: {
      exporter_name: "Tirupur Knitwear Exports Pvt Ltd",
      hs_code: "61091000",
      quantity: 4950,
      uqc: "PCS",
      net_weight_kg: 1238,
    },
  },
  {
    id: "cif-no-insurance",
    label: "CIF Incoterm Missing Insurance (MED)",
    tag: "SRS Case 10",
    invoice: {
      exporter_name: "Alpha Textiles Pvt Ltd",
      hs_code: "62052000",
      quantity: 1000,
      uqc: "PCS",
      net_weight_kg: 250,
      incoterm: "CIF",
      currency: "INR",
      fob_value_inr: 300000,
      origin_country: "IN",
      origin_declaration: "Goods are of Indian Origin (IN).",
      insurance_ref: "",
    },
    packingList: {
      exporter_name: "Alpha Textiles Pvt Ltd",
      hs_code: "62052000",
      quantity: 1000,
      uqc: "PCS",
      net_weight_kg: 250,
    },
  },
  {
    id: "clean-matched",
    label: "Clean Matched Documents",
    tag: "Ready Baseline",
    invoice: {
      exporter_name: "Alpha Engineering Works Ltd",
      hs_code: "84191110",
      quantity: 200,
      uqc: "NOS",
      net_weight_kg: 2200,
      incoterm: "FOB",
      currency: "INR",
      fob_value_inr: 1000000,
      origin_country: "IN",
      origin_declaration: "Goods are of Indian Origin (IN).",
      insurance_ref: "",
    },
    packingList: {
      exporter_name: "Alpha Engineering Works Ltd",
      hs_code: "84191110",
      quantity: 200,
      uqc: "NOS",
      net_weight_kg: 2200,
    },
  },
];

export function buildDocPairFromShipment(
  twin: ShipmentTwin | null
): { invoice: DocumentPayload; packingList: DocumentPayload } {
  if (!twin) {
    return {
      invoice: { ...DOC_DNA_PRESETS[0].invoice },
      packingList: { ...DOC_DNA_PRESETS[0].packingList },
    };
  }
  const qty = twin.quantity > 0 ? twin.quantity : 5000;
  const wt = twin.net_weight_kg > 0 ? twin.net_weight_kg : 1250;
  return {
    invoice: {
      exporter_name: twin.exporter_name,
      hs_code: twin.confirmed_hs8 ?? twin.hs_code ?? "61091000",
      quantity: qty,
      uqc: twin.unit || "PCS",
      net_weight_kg: wt,
      incoterm: twin.incoterm || "FOB",
      currency: "INR",
      fob_value_inr: twin.fob_value_inr > 0 ? twin.fob_value_inr : 5000000,
      origin_country: twin.origin_country || "IN",
      origin_declaration: "",
      insurance_ref: "",
    },
    packingList: {
      exporter_name: twin.exporter_name,
      hs_code: twin.confirmed_hs8 ?? twin.hs_code ?? "61091000",
      // Seed realistic small mismatch on draft shipments so user can test 72 -> 96 flow
      quantity: Math.max(1, qty - Math.max(1, Math.round(qty * 0.01))),
      uqc: twin.unit || "PCS",
      net_weight_kg: Math.max(1, Math.round((wt - wt * 0.01) * 10) / 10),
    },
  };
}

export interface ExtendedDocCheckResult extends DocDnaCheckResponse {
  subScores: {
    compliance: number;
    documents: number;
    consistency: number;
    claims: number;
  };
}

/**
 * UI-only deterministic 8-check runner aligned with backend/app/services/doc_dna.py.
 * Replace with api.checkDocuments(...) during backend integration.
 */
export function mockRun8Checks(
  invoice: DocumentPayload,
  packingList: DocumentPayload,
  complianceScore = 100,
  claimsScore = 100
): ExtendedDocCheckResult {
  const findings: DocDnaFinding[] = [];

  // 1. Exporter legal name
  const invExp = String(invoice.exporter_name ?? "").trim();
  const pklExp = String(packingList.exporter_name ?? "").trim();
  if (invExp.toLowerCase() !== pklExp.toLowerCase() || !invExp) {
    findings.push({
      check: "exporter_legal_name",
      severity: "HIGH",
      invoice_val: invExp || "(missing)",
      packing_list_val: pklExp || "(missing)",
      message: "Exporter legal name mismatch or missing.",
    });
  }

  // 2. HS code
  const invHs = String(invoice.hs_code ?? "").trim();
  const pklHs = String(packingList.hs_code ?? "").trim();
  if (invHs !== pklHs || !invHs) {
    findings.push({
      check: "hs_code",
      severity: "HIGH",
      invoice_val: invHs || "(missing)",
      packing_list_val: pklHs || "(missing)",
      message: "HS code mismatch between Invoice and Packing List.",
    });
  }

  // 3. Quantity (zero tolerance)
  const invQty = Number(invoice.quantity ?? 0);
  const pklQty = Number(packingList.quantity ?? 0);
  if (invQty !== pklQty) {
    findings.push({
      check: "quantity",
      severity: "HIGH",
      invoice_val: invQty,
      packing_list_val: pklQty,
      message: `Quantity mismatch: Invoice ${invQty} vs Packing List ${pklQty}.`,
    });
  }

  // 4. UQC
  const invUqc = String(invoice.uqc ?? "PCS").trim().toUpperCase();
  const pklUqc = String(packingList.uqc ?? "PCS").trim().toUpperCase();
  if (invUqc !== pklUqc) {
    findings.push({
      check: "uqc",
      severity: "MED",
      invoice_val: invUqc,
      packing_list_val: pklUqc,
      message: `UQC mismatch: ${invUqc} vs ${pklUqc}.`,
    });
  }

  // 5. Net weight
  const invWt = Number(invoice.net_weight_kg ?? 0);
  const pklWt = Number(packingList.net_weight_kg ?? 0);
  if (invWt !== pklWt) {
    findings.push({
      check: "net_weight",
      severity: "HIGH",
      invoice_val: `${invWt} kg`,
      packing_list_val: `${pklWt} kg`,
      message: `Net weight mismatch: Invoice ${invWt} kg vs Packing List ${pklWt} kg.`,
    });
  }

  // 6. Incoterm vs freight/insurance presence
  const incoterm = String(invoice.incoterm ?? "FOB").trim().toUpperCase();
  const hasInsurance = Boolean(String(invoice.insurance_ref ?? "").trim());
  if (incoterm === "CIF" && !hasInsurance) {
    findings.push({
      check: "incoterm_insurance",
      severity: "MED",
      invoice_val: `${incoterm} (no insurance_ref)`,
      packing_list_val: incoterm,
      message: "CIF incoterm requires insurance reference.",
    });
  }

  // 7. Currency / value
  const invCurr = String(invoice.currency ?? "INR").trim().toUpperCase();
  const invVal = Number(invoice.fob_value_inr ?? 0);
  if (!invCurr || invVal <= 0) {
    findings.push({
      check: "currency_value",
      severity: "HIGH",
      invoice_val: `${invCurr} ${invVal}`,
      packing_list_val: "N/A",
      message: "Currency or FOB value is missing or non-positive.",
    });
  }

  // 8. Origin declaration presence/consistency
  const invOrigin = String(invoice.origin_country ?? "IN").trim().toUpperCase();
  const hasOriginDecl = Boolean(String(invoice.origin_declaration ?? "").trim());
  if (!hasOriginDecl || invOrigin !== "IN") {
    findings.push({
      check: "origin_declaration",
      severity: "MED",
      invoice_val: `${invOrigin} (decl=${hasOriginDecl})`,
      packing_list_val: invOrigin,
      message: "Origin declaration missing or inconsistent.",
    });
  }

  const highCount = findings.filter((f) => f.severity === "HIGH").length;
  const medCount = findings.filter((f) => f.severity === "MED").length;

  const documentsScore = Math.max(0, 100 - (highCount * 20 + medCount * 10));
  const consistencyScore = Math.max(0, 100 - (highCount * 25 + medCount * 10));

  const readinessScore = Math.round(
    (0.35 * complianceScore +
      0.25 * documentsScore +
      0.25 * consistencyScore +
      0.15 * claimsScore) *
      100
  ) / 100;

  const status =
    highCount > 0 || readinessScore < 85
      ? "ACTION REQUIRED"
      : "READY FOR APPROVAL";

  return {
    checks_run: 8,
    findings,
    high_severity_count: highCount,
    med_severity_count: medCount,
    readiness_score: readinessScore,
    status,
    passed: findings.length === 0,
    subScores: {
      compliance: complianceScore,
      documents: documentsScore,
      consistency: consistencyScore,
      claims: claimsScore,
    },
  };
}

/**
 * UI-only non-destructive draft reconciliation aligned with
 * backend/app/services/doc_dna.py reconcile_documents.
 */
export function mockReconcileDocuments(
  invoice: DocumentPayload,
  packingList: DocumentPayload,
  fixes: DocReconcileFixes
): DocReconcileResponse {
  const before = mockRun8Checks(invoice, packingList);

  const draft_invoice: DocumentPayload = { ...invoice };
  const draft_packing_list: DocumentPayload = { ...packingList };

  if (fixes.quantity !== undefined) {
    draft_packing_list.quantity = fixes.quantity;
    draft_invoice.quantity = fixes.quantity;
  }
  if (fixes.net_weight_kg !== undefined) {
    draft_packing_list.net_weight_kg = fixes.net_weight_kg;
    draft_invoice.net_weight_kg = fixes.net_weight_kg;
  }
  if (fixes.insurance_ref !== undefined && fixes.insurance_ref.trim()) {
    draft_invoice.insurance_ref = fixes.insurance_ref.trim();
  }
  if (
    fixes.generate_origin_declaration !== false &&
    !String(draft_invoice.origin_declaration ?? "").trim()
  ) {
    draft_invoice.origin_declaration =
      "DRAFT - NOT AN OFFICIAL CERTIFICATE: Goods are of Indian Origin (IN).";
  }

  const after = mockRun8Checks(draft_invoice, draft_packing_list);

  return {
    original_preserved: true,
    draft_invoice,
    draft_packing_list,
    before,
    after,
  };
}

/**
 * UI-only experimental synthetic hold-risk approximation aligned with
 * backend/app/services/hold_risk.py FEATURE_NAMES & contract.
 */
export function mockPredictHoldRisk(
  invoice: DocumentPayload,
  packingList: DocumentPayload
): HoldRiskResponse {
  const invQty = Math.max(1, Number(invoice.quantity ?? 1));
  const pklQty = Number(packingList.quantity ?? invQty);
  const qtyRatio = Math.abs(invQty - pklQty) / invQty;

  const invWt = Math.max(1, Number(invoice.net_weight_kg ?? 1));
  const pklWt = Number(packingList.net_weight_kg ?? invWt);
  const wtRatio = Math.abs(invWt - pklWt) / invWt;

  const missingOrigin = String(invoice.origin_declaration ?? "").trim() ? 0 : 1;
  const incoterm = String(invoice.incoterm ?? "FOB").trim().toUpperCase();
  const missingCifIns =
    incoterm === "CIF" && !String(invoice.insurance_ref ?? "").trim() ? 1 : 0;

  const shap_drivers: HoldRiskDriver[] = [
    {
      feature: "qty_mismatch_ratio",
      shap_value: Number((qtyRatio > 0 ? 0.18 + qtyRatio * 2.2 : -0.09).toFixed(4)),
    },
    {
      feature: "weight_mismatch_ratio",
      shap_value: Number((wtRatio > 0 ? 0.15 + wtRatio * 2.0 : -0.08).toFixed(4)),
    },
    {
      feature: "missing_origin_decl",
      shap_value: missingOrigin ? 0.24 : -0.11,
    },
    {
      feature: "missing_cif_insurance",
      shap_value: missingCifIns ? 0.14 : -0.04,
    },
  ].sort((a, b) => Math.abs(b.shap_value) - Math.abs(a.shap_value));

  const rawLogit =
    -2.1 +
    (qtyRatio > 0.005 ? 2.1 : 0) +
    (wtRatio > 0.005 ? 1.8 : 0) +
    missingOrigin * 1.45 +
    missingCifIns * 0.95;

  const prob = Math.min(0.96, Math.max(0.04, 1 / (1 + Math.exp(-rawLogit))));

  return {
    experimental_synthetic: true,
    disclaimer:
      "Experimental synthetic perturbation model; not historical customs port-clearance data.",
    hold_probability: Number(prob.toFixed(4)),
    shap_drivers,
  };
}
