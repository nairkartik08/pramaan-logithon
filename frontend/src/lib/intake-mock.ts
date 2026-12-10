import type { HSCandidate, IntakeResponse, ShipmentTwin } from "@/types/pramaan";

export interface IntakeScenarioPreset {
  id: string;
  title: string;
  tag: string;
  notes: string;
  prompt: string;
  mockInvoiceFile?: string;
  mockPackingListFile?: string;
}

export const SAMPLE_INTAKE_SCENARIOS: IntakeScenarioPreset[] = [
  {
    id: "tirupur-tshirts",
    title: "Tirupur Cotton Knit T-Shirts → DE",
    tag: "HS 61091000",
    notes: "5,000 PCS, FOB ₹50,00,000, LUT, triggers mandatory slot prompts",
    prompt:
      "5,000 cotton knit T-shirts from Tirupur to Germany, FOB ₹50,00,000, LC, shipment date 2026-12-18",
    mockInvoiceFile: "INV-TIRUPUR-6109.pdf",
    mockPackingListFile: "PKL-TIRUPUR-6109.pdf",
  },
  {
    id: "woven-shirts-us",
    title: "Mumbai Woven Cotton Shirts → US",
    tag: "HS 62052000",
    notes: "Complete slots with IEC, Manufacturer Exporter, LUT, Domestic",
    prompt:
      "Exporter: Sahyadri Apparel Pvt Ltd, Manufacturer Exporter, IEC AAACS4567M, LUT, Domestic inputs, 3,000 woven cotton men's shirts to United States, FOB ₹36,00,000",
    mockInvoiceFile: "INV-MUM-6205.pdf",
  },
  {
    id: "water-heaters-ae",
    title: "Pune Instantaneous Gas Heaters → AE",
    tag: "HS 84191110",
    notes: "400 NOS engineering goods eligible for RoDTEP + Appendix 4R",
    prompt:
      "400 instantaneous gas water heaters (NOS) from Pune to UAE under CEPA, Manufacturer Exporter, LUT, Domestic, FOB ₹32,00,000",
    mockInvoiceFile: "INV-PUNE-8419.pdf",
    mockPackingListFile: "PKL-PUNE-8419.pdf",
  },
  {
    id: "alphonso-mangoes-de",
    title: "Ratnagiri Alphonso Mangoes → DE",
    tag: "HS 08045020",
    notes: "2,500 KGS fresh produce requiring APEDA phytosanitary compliance",
    prompt:
      "2,500 kg fresh Alphonso mangoes from Ratnagiri to Germany, Merchant Exporter, FOB ₹18,50,000",
  },
];

export interface MandatorySlotConfig {
  field: "exporter_type" | "iec_code" | "gst_route" | "input_sourcing";
  label: string;
  question: string;
  kind: "select" | "text";
  options?: string[];
  placeholder?: string;
  helper: string;
}

export const MANDATORY_SLOT_CONFIG: MandatorySlotConfig[] = [
  {
    field: "exporter_type",
    label: "Exporter Category",
    question:
      "What is your exporter category (e.g., Manufacturer Exporter, Merchant Exporter, Status Holder)?",
    kind: "select",
    options: ["Manufacturer Exporter", "Merchant Exporter", "Status Holder"],
    helper: "Determines eligibility under RoSCTL, Drawback, and Status Holder norms.",
  },
  {
    field: "iec_code",
    label: "Importer-Exporter Code (IEC)",
    question: "Please provide your 10-digit Importer-Exporter Code (IEC).",
    kind: "text",
    placeholder: "e.g. AAACK1234F",
    helper: "10-character alphanumeric DGFT IEC required for Shipping Bill filing.",
  },
  {
    field: "gst_route",
    label: "GST Export Route",
    question:
      "Which GST export route applies (LUT without payment of IGST, or IGST-paid)?",
    kind: "select",
    options: ["LUT", "IGST"],
    helper: "LUT exports zero-rate IGST upfront; IGST-paid claims refund post-EGM.",
  },
  {
    field: "input_sourcing",
    label: "Input Sourcing Mode",
    question:
      "Are inputs domestically sourced, imported under Advance Authorisation, or mixed?",
    kind: "select",
    options: ["Domestic", "Imported / AA", "Mixed"],
    helper:
      "Advance Authorisation (AA) triggers mutual exclusion with standard RoSCTL/DBK rules.",
  },
];

const MANDATORY_QUESTIONS: Record<string, string> = Object.fromEntries(
  MANDATORY_SLOT_CONFIG.map((s) => [s.field, s.question])
);

function inferCandidatesFromPrompt(text: string): HSCandidate[] {
  const lower = text.toLowerCase();
  const catalog: Array<{
    hs_code: string;
    description: string;
    keywords: string[];
  }> = [
    {
      hs_code: "61091000",
      description:
        "T-shirts, singlets and other vests, knitted or crocheted, of cotton",
      keywords: ["t-shirt", "tshirt", "t-shirts", "knit", "knitted", "cotton", "tirupur"],
    },
    {
      hs_code: "62052000",
      description: "Men's or boys' shirts, not knitted or crocheted, of cotton",
      keywords: ["shirt", "shirts", "woven", "cotton", "mens", "boys"],
    },
    {
      hs_code: "84191110",
      description: "Instantaneous gas water heaters, for domestic use",
      keywords: ["water", "heater", "heaters", "gas", "geyser", "domestic", "instantaneous"],
    },
    {
      hs_code: "08045020",
      description:
        "Mangoes, fresh or dried (including Alphonso, Kesar, Banganapalli)",
      keywords: ["mango", "mangoes", "alphonso", "kesar", "fresh", "fruit", "produce"],
    },
  ];

  const scored = catalog
    .map((entry) => {
      const matched = entry.keywords.filter((kw) => lower.includes(kw));
      const score = matched.length * 1.45;
      const confidence =
        matched.length >= 3
          ? 0.91
          : matched.length === 2
          ? 0.79
          : matched.length === 1
          ? 0.56
          : 0.25;
      return {
        hs_code: entry.hs_code,
        description: entry.description,
        score: Number(score.toFixed(2)),
        confidence,
        matched_keywords: matched,
      };
    })
    .sort((a, b) => b.score - a.score);

  return scored.slice(0, 3);
}

export function mockParseIntake(params: {
  prompt: string;
  files: File[];
  selectedDate: string;
}): IntakeResponse {
  const rawPrompt = params.prompt.trim();
  const lower = rawPrompt.toLowerCase();

  let dest = "DE";
  if (/\b(uae|dubai|united arab emirates|ae|cepa)\b/i.test(lower)) {
    dest = "AE";
  } else if (/\b(usa|united states|us)\b/i.test(lower)) {
    dest = "US";
  } else if (/\b(germany|de|eu)\b/i.test(lower)) {
    dest = "DE";
  }

  const fobMatch = rawPrompt.match(/(?:inr|rs\.?|₹)\s*([\d,]+(?:\.\d+)?)/i);
  const fobValue = fobMatch ? Number(fobMatch[1].replace(/,/g, "")) : 5000000;

  const qtyMatch = rawPrompt.match(/([\d,]+(?:\.\d+)?)\s*(?:pcs|pieces|nos|units|kgs|kg|cotton|woven|instantaneous|fresh)/i);
  const quantity = qtyMatch ? Number(qtyMatch[1].replace(/,/g, "")) : 1000;

  let unit = "PCS";
  if (/\b(kgs|kg|mango|mangoes|fruit)\b/i.test(lower)) {
    unit = "KGS";
  } else if (/\b(nos|heater|heaters|geyser|appliance)\b/i.test(lower)) {
    unit = "NOS";
  }

  const iecMatch = rawPrompt.match(/\biec[:\s#-]*([a-z0-9]{10})\b/i);
  const iecCode = iecMatch ? iecMatch[1].toUpperCase() : null;

  const exporterMatch = rawPrompt.match(/exporter[:\s]+([A-Za-z0-9 &.,-]+)/i);
  const exporterName = exporterMatch
    ? exporterMatch[1].split(",")[0].trim()
    : "Demo Exporter Pvt Ltd";

  let gstRoute: string | null = null;
  if (/\blut\b/i.test(lower)) gstRoute = "LUT";
  else if (/\bigst\b/i.test(lower)) gstRoute = "IGST";

  let exporterType: string | null = null;
  if (/manufacturer/i.test(lower)) exporterType = "Manufacturer Exporter";
  else if (/merchant/i.test(lower)) exporterType = "Merchant Exporter";
  else if (/status holder/i.test(lower)) exporterType = "Status Holder";

  let inputSourcing: string | null = null;
  if (/domestic/i.test(lower)) inputSourcing = "Domestic";
  else if (/advance authorisation|\baa\b|imported/i.test(lower)) {
    inputSourcing = "Imported / AA";
  }

  const incoterm = /\bcif\b/i.test(lower) ? "CIF" : "FOB";
  const netWeightKg =
    unit === "KGS" ? quantity : Number((quantity * (unit === "NOS" ? 10 : 0.25)).toFixed(1));
  const grossWeightKg = Number((netWeightKg * 1.06).toFixed(1));

  const candidates = inferCandidatesFromPrompt(rawPrompt);
  const topCandidate = candidates[0];

  const shipmentId = `SHP-${Math.abs(
    rawPrompt.split("").reduce((acc, ch) => (acc * 31 + ch.charCodeAt(0)) | 0, 7)
  )
    .toString(16)
    .toUpperCase()
    .padStart(6, "0")
    .slice(0, 6)}`;

  const shipment: ShipmentTwin = {
    shipment_id: shipmentId,
    exporter_name: exporterName,
    exporter_type: exporterType,
    iec_code: iecCode,
    gst_route: gstRoute,
    input_sourcing: inputSourcing,
    product_description: rawPrompt || "Unspecified export product",
    hs_code: topCandidate?.hs_code ?? null,
    confirmed_hs8: null,
    hs_confirmed: false,
    origin_country: "IN",
    destination_country: dest,
    incoterm,
    fob_value_inr: Number.isFinite(fobValue) && fobValue > 0 ? fobValue : 5000000,
    quantity: Number.isFinite(quantity) && quantity > 0 ? quantity : 1000,
    unit,
    gross_weight_kg: grossWeightKg,
    net_weight_kg: netWeightKg,
    shipment_date: params.selectedDate || "2026-12-18",
    status: "draft",
  };

  const mandatoryKeys: Array<keyof ShipmentTwin> = [
    "exporter_type",
    "iec_code",
    "gst_route",
    "input_sourcing",
  ];
  const missingFields = mandatoryKeys.filter((k) => !shipment[k]) as string[];
  const slotQuestions = missingFields
    .map((f) => MANDATORY_QUESTIONS[f])
    .filter(Boolean);

  return {
    shipment,
    hs_candidates: candidates,
    missing_fields: missingFields,
    slot_questions: slotQuestions,
    extraction_source:
      params.files.length > 0 ? "pdf_pymupdf_mock" : "deterministic_mock",
  };
}
