import type {
  DocDnaCheckResponse,
  DocDnaFinding,
  DocReconcileFixes,
  DocReconcileResponse,
  DocumentPayload,
  HoldRiskResponse,
  ShipmentTwin,
} from "@/types/pramaan";

export interface ExtendedDocCheckResult extends DocDnaCheckResponse {
  subScores: {
    compliance: number;
    documents: number;
    consistency: number;
    claims: number;
  };
}

export interface DocDnaPreset {
  id: string;
  label: string;
  invoice: DocumentPayload;
  packingList: DocumentPayload;
}

export const DOC_DNA_PRESETS: DocDnaPreset[] = [
  {
    id: "mismatch-demo",
    label: "Quantity + Weight + Origin Mismatch",
    invoice: {
      exporter_name: "Kaveri Knitwear Exports Pvt Ltd",
      hs_code: "61091000",
      quantity: 5000,
      uqc: "PCS",
      net_weight_kg: 1250,
      incoterm: "FOB",
      insurance_ref: "",
      currency: "INR",
      fob_value_inr: 5000000,
      origin_country: "IN",
      origin_declaration: "",
    },
    packingList: {
      exporter_name: "Kaveri Knitwear Exports Pvt Ltd",
      hs_code: "61091000",
      quantity: 4920,
      uqc: "PCS",
      net_weight_kg: 1210,
      incoterm: "FOB",
      origin_country: "IN",
    },
  },
  {
    id: "cif-no-insurance",
    label: "CIF Missing Insurance + UQC Drift",
    invoice: {
      exporter_name: "Sahyadri Thermal Systems LLP",
      hs_code: "84191110",
      quantity: 400,
      uqc: "NOS",
      net_weight_kg: 4000,
      incoterm: "CIF",
      insurance_ref: "",
      currency: "INR",
      fob_value_inr: 3200000,
      origin_country: "IN",
      origin_declaration: "",
    },
    packingList: {
      exporter_name: "Sahyadri Thermal Systems LLP",
      hs_code: "84191110",
      quantity: 400,
      uqc: "PCS",
      net_weight_kg: 4000,
      incoterm: "CIF",
      origin_country: "IN",
    },
  },
  {
    id: "clean-parity",
    label: "Clean 100/100 Parity",
    invoice: {
      exporter_name: "Kaveri Knitwear Exports Pvt Ltd",
      hs_code: "61091000",
      quantity: 5000,
      uqc: "PCS",
      net_weight_kg: 1250,
      incoterm: "FOB",
      insurance_ref: "",
      currency: "INR",
      fob_value_inr: 5000000,
      origin_country: "IN",
      origin_declaration: "Goods are wholly of Indian Origin (IN).",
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
];

function readExtractedStr(
  fields: Record<string, unknown> | undefined,
  key: string,
  fallback: string
): string {
  const val = fields?.[key];
  if (typeof val === "string" && val.trim()) return val.trim();
  return fallback;
}

function readExtractedNum(
  fields: Record<string, unknown> | undefined,
  key: string,
  fallback: number
): number {
  const val = fields?.[key];
  if (typeof val === "number" && Number.isFinite(val)) return val;
  if (typeof val === "string" && val.trim() !== "") {
    const parsed = Number(val);
    if (Number.isFinite(parsed)) return parsed;
  }
  return fallback;
}

export function buildDocPairFromShipment(
  shipment: ShipmentTwin | null
): { invoice: DocumentPayload; packingList: DocumentPayload } {
  if (!shipment) {
    return {
      invoice: { ...DOC_DNA_PRESETS[0].invoice },
      packingList: { ...DOC_DNA_PRESETS[0].packingList },
    };
  }

  const docs = shipment.source_documents ?? [];
  const invDoc = [...docs]
    .reverse()
    .find((doc) => doc.doc_type === "commercial_invoice");
  const pklDoc = [...docs]
    .reverse()
    .find((doc) => doc.doc_type === "packing_list");

  const invRec =
    (invDoc?.extracted_record as Record<string, unknown> | null | undefined) ??
    invDoc?.extracted_fields;
  const pklRec =
    (pklDoc?.extracted_record as Record<string, unknown> | null | undefined) ??
    pklDoc?.extracted_fields;

  // Never copy missing fields across Commercial Invoice and Packing List or from ShipmentTwin!
  if (invDoc && invRec) {
    const invoicePayload: DocumentPayload = {
      ...invRec,
      document_id: invDoc.document_id ?? invRec.document_id,
      original_filename: invDoc.original_filename,
      uqc: String(invRec.uqc ?? invRec.unit ?? ""),
      fob_value_inr: Number(
        invRec.fob_value_inr ?? invRec.fob_value ?? invRec.total_invoice_value ?? 0
      ),
    };
    const packingPayload: DocumentPayload = pklDoc && pklRec
      ? {
          ...pklRec,
          document_id: pklDoc.document_id ?? pklRec.document_id,
          original_filename: pklDoc.original_filename,
          uqc: String(pklRec.uqc ?? pklRec.unit ?? ""),
        }
      : {
          exporter_name: "",
          hs_code: "",
          quantity: 0,
          uqc: "",
          net_weight_kg: 0,
        };
    return { invoice: invoicePayload, packingList: packingPayload };
  }

  const fallbackHs = shipment.confirmed_hs8 ?? shipment.hs_code ?? "";
  const fallbackQty = shipment.quantity > 0 ? shipment.quantity : 0;
  const fallbackWeight = shipment.net_weight_kg > 0 ? shipment.net_weight_kg : 0;
  const fallbackUnit = shipment.unit || "PCS";
  const fallbackIncoterm = shipment.incoterm || "FOB";
  const fallbackOrigin = shipment.origin_country || "";

  const invCurrency = readExtractedStr(
    invRec,
    "fob_currency",
    shipment.fob_currency || "INR"
  );
  const invFobRaw = invRec?.fob_value;
  const invFob =
    typeof invFobRaw === "number" && Number.isFinite(invFobRaw) && invFobRaw > 0
      ? invFobRaw
      : shipment.fob_value_inr > 0
      ? shipment.fob_value_inr
      : shipment.fob_value ?? 0;

  return {
    invoice: {
      exporter_name: readExtractedStr(
        invRec,
        "exporter_name",
        shipment.exporter_name
      ),
      hs_code: readExtractedStr(invRec, "hs_code", fallbackHs),
      quantity: readExtractedNum(
        invRec,
        "quantity",
        invDoc ? 0 : fallbackQty
      ),
      uqc: readExtractedStr(invRec, "unit", fallbackUnit),
      net_weight_kg: readExtractedNum(
        invRec,
        "net_weight_kg",
        invDoc ? 0 : fallbackWeight
      ),
      gross_weight_kg: readExtractedNum(
        invRec,
        "gross_weight_kg",
        invDoc ? 0 : shipment.gross_weight_kg ?? 0
      ),
      incoterm: readExtractedStr(invRec, "incoterm", fallbackIncoterm),
      insurance_ref: "",
      currency: invCurrency,
      fob_value_inr: invFob,
      origin_country: readExtractedStr(
        invRec,
        "origin_country",
        fallbackOrigin
      ),
      origin_declaration:
        shipment.hs_confirmed && shipment.status === "approved" && fallbackOrigin
          ? `Goods are of Indian Origin (${fallbackOrigin}).`
          : "",
    },
    packingList: pklDoc && pklRec
      ? {
          ...pklRec,
          document_id: pklDoc.document_id ?? pklRec.document_id,
          original_filename: pklDoc.original_filename,
          uqc: String(pklRec.uqc ?? pklRec.unit ?? ""),
        }
      : {
          exporter_name: readExtractedStr(
            pklRec,
            "exporter_name",
            shipment.exporter_name
          ),
          hs_code: readExtractedStr(pklRec, "hs_code", fallbackHs),
          quantity: readExtractedNum(pklRec, "quantity", fallbackQty),
          uqc: readExtractedStr(pklRec, "unit", fallbackUnit),
          net_weight_kg: readExtractedNum(pklRec, "net_weight_kg", fallbackWeight),
          gross_weight_kg: readExtractedNum(
            pklRec,
            "gross_weight_kg",
            shipment.gross_weight_kg ?? 0
          ),
          incoterm: readExtractedStr(pklRec, "incoterm", fallbackIncoterm),
          origin_country: readExtractedStr(
            pklRec,
            "origin_country",
            fallbackOrigin
          ),
        },
  };
}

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
      invoice_val: invExp,
      packing_list_val: pklExp,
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
      invoice_val: invHs,
      packing_list_val: pklHs,
      message: "HS code mismatch between Invoice and Packing List.",
    });
  }

  // 3. Quantity (zero-tolerance)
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
      invoice_val: invWt,
      packing_list_val: pklWt,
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

  const readinessScore = Number(
    (
      0.35 * complianceScore +
      0.25 * documentsScore +
      0.25 * consistencyScore +
      0.15 * claimsScore
    ).toFixed(2)
  );

  const status =
    highCount > 0 || readinessScore < 85 ? "ACTION REQUIRED" : "READY FOR APPROVAL";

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

export function mockReconcileDocuments(
  invoice: DocumentPayload,
  packingList: DocumentPayload,
  fixes: DocReconcileFixes
): DocReconcileResponse {
  const before = mockRun8Checks(invoice, packingList);

  const draftInvoice: DocumentPayload = { ...invoice };
  const draftPackingList: DocumentPayload = { ...packingList };

  if (fixes.quantity !== undefined) {
    draftPackingList.quantity = fixes.quantity;
    draftInvoice.quantity = fixes.quantity;
  }
  if (fixes.net_weight_kg !== undefined) {
    draftPackingList.net_weight_kg = fixes.net_weight_kg;
    draftInvoice.net_weight_kg = fixes.net_weight_kg;
  }
  if (fixes.insurance_ref !== undefined) {
    draftInvoice.insurance_ref = fixes.insurance_ref;
  }
  if (
    String(draftInvoice.uqc ?? "PCS").toUpperCase() !==
    String(draftPackingList.uqc ?? "PCS").toUpperCase()
  ) {
    draftPackingList.uqc = draftInvoice.uqc ?? "PCS";
  }
  if (
    (fixes.generate_origin_declaration ?? true) &&
    !String(draftInvoice.origin_declaration ?? "").trim()
  ) {
    draftInvoice.origin_declaration =
      "DRAFT - NOT AN OFFICIAL CERTIFICATE: Goods are of Indian Origin (IN).";
  }

  const after = mockRun8Checks(draftInvoice, draftPackingList);

  return {
    original_preserved: true,
    draft_invoice: draftInvoice,
    draft_packing_list: draftPackingList,
    before,
    after,
  };
}

export function mockPredictHoldRisk(
  invoice: DocumentPayload,
  packingList: DocumentPayload
): HoldRiskResponse {
  const invQty = Math.max(1, Number(invoice.quantity ?? 1));
  const pklQty = Number(packingList.quantity ?? invQty);
  const qtyRatio = Number((Math.abs(invQty - pklQty) / invQty).toFixed(4));

  const invWt = Math.max(1, Number(invoice.net_weight_kg ?? 1));
  const pklWt = Number(packingList.net_weight_kg ?? invWt);
  const wtRatio = Number((Math.abs(invWt - pklWt) / invWt).toFixed(4));

  const missingOrigin = String(invoice.origin_declaration ?? "").trim() ? 0 : 1;
  const incoterm = String(invoice.incoterm ?? "FOB").toUpperCase();
  const missingCifIns =
    incoterm === "CIF" && !String(invoice.insurance_ref ?? "").trim() ? 1 : 0;

  const qtyShap = Number((qtyRatio > 0.02 ? 0.24 + qtyRatio * 1.4 : -0.08).toFixed(4));
  const wtShap = Number((wtRatio > 0.02 ? 0.19 + wtRatio * 1.2 : -0.06).toFixed(4));
  const originShap = Number((missingOrigin ? 0.16 : -0.09).toFixed(4));
  const insShap = Number((missingCifIns ? 0.11 : -0.04).toFixed(4));

  const rawLogit = -1.65 + qtyShap * 4 + wtShap * 3.5 + originShap * 3 + insShap * 2.5;
  const prob = Number((1 / (1 + Math.exp(-rawLogit))).toFixed(4));

  const shapDrivers = [
    { feature: "qty_mismatch_ratio", shap_value: qtyShap },
    { feature: "weight_mismatch_ratio", shap_value: wtShap },
    { feature: "missing_origin_decl", shap_value: originShap },
    { feature: "missing_cif_insurance", shap_value: insShap },
  ].sort((a, b) => Math.abs(b.shap_value) - Math.abs(a.shap_value));

  return {
    experimental_synthetic: true,
    disclaimer:
      "Experimental synthetic perturbation model; not historical customs port-clearance data.",
    hold_probability: prob,
    shap_drivers: shapDrivers,
  };
}
