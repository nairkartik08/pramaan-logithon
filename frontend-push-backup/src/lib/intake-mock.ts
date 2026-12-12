import type { HSCandidate, IntakeResponse, ShipmentTwin } from "@/types/pramaan";

export interface IntakeScenarioPreset {
  id: string;
  title: string;
  tag: string;
  prompt: string;
  mockInvoiceFile?: string;
  mockPackingListFile?: string;
  notes: string;
}

export const SAMPLE_INTAKE_SCENARIOS: IntakeScenarioPreset[] = [
  {
    id: "flagship-tshirts",
    title: "Cotton Knit T-Shirts → DE",
    tag: "Flagship · Missing Slots",
    prompt:
      "5,000 cotton knit T-shirts from Tirupur to Germany, FOB ₹50,00,000, LC, shipment date 2026-12-18",
    mockInvoiceFile: "CI_Tirupur_61091000_5000pcs.pdf",
    mockPackingListFile: "PL_Tirupur_61091000_4950pcs.pdf",
    notes: "Triggers 4 missing mandatory compliance slots for slot-filling.",
  },
  {
    id: "woven-shirts-us",
    title: "Men's Woven Shirts → US",
    tag: "Complete Slots",
    prompt:
      "Exporter: Alpha Textiles Pvt Ltd, IEC: ABCDE1234F, 500 pcs woven cotton shirts to USA, INR 3,20,000, LUT, Manufacturer Exporter, Domestic",
    mockInvoiceFile: "CI_Mumbai_62052000.pdf",
    notes: "All 4 mandatory slots populated at intake.",
  },
  {
    id: "alphonso-ae",
    title: "Alphonso Mangoes → AE",
    tag: "Perishable · CEPA",
    prompt:
      "2,000 KGS fresh Alphonso mangoes from Nhava Sheva to UAE, FOB ₹8,50,000, Manufacturer Exporter, LUT, Domestic",
    notes: "Surfaces HS 08045020 and UAE perishable corridor.",
  },
  {
    id: "water-heaters-us",
    title: "Gas Water Heaters → US",
    tag: "Engineering · RoDTEP",
    prompt:
      "200 NOS instantaneous gas water heaters to USA, FOB ₹10,00,000, IEC: ZYXWV9876A, Manufacturer Exporter, LUT, Domestic",
    notes: "Surfaces HS 84191110 (RoDTEP stackable with AIR Drawback).",
  },
  {
    id: "scomet-check",
    title: "Dual-Use SCOMET Valve → DE",
    tag: "Escalation Guardrail",
    prompt:
      "100 NOS dual-use SCOMET nuclear valve assembly to Germany, FOB ₹25,00,000",
    notes: "Triggers SCOMET escalation gate in HS Intelligence.",
  },
];

export interface MandatorySlotMeta {
  field: "exporter_type" | "iec_code" | "gst_route" | "input_sourcing";
  label: string;
  question: string;
  kind: "select" | "text";
  options?: string[];
  placeholder?: string;
  helper: string;
}

export const MANDATORY_SLOT_CONFIG: MandatorySlotMeta[] = [
  {
    field: "exporter_type",
    label: "Exporter Category",
    question:
      "What is your exporter category (e.g., Manufacturer Exporter, Merchant Exporter, Status Holder)?",
    kind: "select",
    options: [
      "Manufacturer Exporter",
      "Merchant Exporter",
      "Status Holder",
      "EOU / SEZ Unit",
    ],
    helper: "Required to determine Appendix 4R vs 4RE & scheme eligibility.",
  },
  {
    field: "iec_code",
    label: "10-Digit IEC Code",
    question: "Please provide your 10-digit Importer-Exporter Code (IEC).",
    kind: "text",
    placeholder: "e.g. ABCDE1234F",
    helper: "10-character alphanumeric DGFT IEC (required before approval).",
  },
  {
    field: "gst_route",
    label: "GST Export Route",
    question:
      "Which GST export route applies (LUT without payment of IGST, or IGST-paid)?",
    kind: "select",
    options: ["LUT", "IGST"],
    helper: "Zero-rated export declaration under GST.",
  },
  {
    field: "input_sourcing",
    label: "Input Sourcing",
    question:
      "Are inputs domestically sourced, imported under Advance Authorisation, or mixed?",
    kind: "select",
    options: ["Domestic", "Imported / AA", "Mixed"],
    helper:
      "Controls standard AIR Drawback vs Special Advance Authorisation ('D' suffix).",
  },
];

const MOCK_HS_CATALOG: Array<{
  hs_code: string;
  description: string;
  keywords: string[];
}> = [
  {
    hs_code: "61091000",
    description:
      "T-shirts, singlets and other vests, knitted or crocheted, of cotton",
    keywords: ["t-shirt", "tshirt", "knitted", "knit", "cotton", "vest"],
  },
  {
    hs_code: "62052000",
    description: "Men's or boys' shirts, not knitted or crocheted, of cotton",
    keywords: ["shirt", "woven", "cotton", "mens", "boys"],
  },
  {
    hs_code: "08045020",
    description:
      "Mangoes, fresh or dried (including Alphonso, Kesar, Banganapalli)",
    keywords: ["mango", "mangoes", "alphonso", "fruit", "fresh"],
  },
  {
    hs_code: "84191110",
    description: "Instantaneous gas water heaters, for domestic use",
    keywords: ["water heater", "gas", "instantaneous", "heater", "geyser"],
  },
];

function extractDestCountry(lower: string): string {
  if (/\b(uae|dubai|united arab emirates|ae)\b/.test(lower)) return "AE";
  if (/\b(usa|united states|us)\b/.test(lower)) return "US";
  return "DE";
}

function extractFobInr(lower: string): number {
  const lakhMatch = lower.match(/(?:inr|rs\.?|₹)\s*([\d,.]+)\s*(?:l|lakh|lakhs)\b/);
  if (lakhMatch) {
    return Math.round(parseFloat(lakhMatch[1].replace(/,/g, "")) * 100000);
  }
  const numMatch = lower.match(/(?:inr|rs\.?|₹)\s*([\d,]+(?:\.\d+)?)/);
  if (numMatch) {
    return Math.round(parseFloat(numMatch[1].replace(/,/g, "")));
  }
  return 0;
}

function extractQuantityAndUnit(lower: string): { quantity: number; unit: string } {
  const match = lower.match(
    /([\d,]+(?:\.\d+)?)\s*(pcs|pieces|nos|units|kgs|kg)\b/
  );
  if (!match) return { quantity: 1, unit: "PCS" };
  const quantity = parseFloat(match[1].replace(/,/g, "")) || 1;
  const rawUnit = match[2];
  const unit =
    rawUnit === "kg" || rawUnit === "kgs"
      ? "KGS"
      : rawUnit === "nos"
      ? "NOS"
      : "PCS";
  return { quantity, unit };
}

function buildMockCandidates(desc: string): HSCandidate[] {
  const lower = desc.toLowerCase();
  const scored = MOCK_HS_CATALOG.map((item) => {
    const matched = item.keywords.filter((kw) => lower.includes(kw));
    const score = matched.length * 1.4 + (matched.length > 0 ? 0.5 : 0.1);
    const confidence = Math.min(0.95, Math.max(0.25, 0.35 + matched.length * 0.2));
    return {
      hs_code: item.hs_code,
      description: item.description,
      score: Number(score.toFixed(2)),
      confidence: Number(confidence.toFixed(2)),
      matched_keywords: matched,
    };
  });
  scored.sort((a, b) => b.score - a.score);
  return scored.slice(0, 3);
}

/**
 * UI-only mock parser producing the exact IntakeResponse contract from backend/app/schemas.py.
 * Replace with api.parseIntake(...) during backend integration phase.
 */
export function mockParseIntake(params: {
  prompt: string;
  files: File[];
  selectedDate?: string;
}): IntakeResponse {
  const combinedText = [
    params.prompt.trim(),
    ...params.files.map((f) => f.name.replace(/[_.-]/g, " ")),
  ]
    .filter(Boolean)
    .join(" ");

  const lower = combinedText.toLowerCase();
  const iecMatch = combinedText.match(/\biec[:\s#-]*([a-z0-9]{10})\b/i);
  const exporterMatch = combinedText.match(
    /exporter[:\s]+([A-Za-z0-9 &.,-]+?)(?:,|\n|$)/i
  );
  const dateMatch = combinedText.match(/\b(20\d{2}-\d{2}-\d{2})\b/);

  const exporter_type = lower.includes("manufacturer")
    ? "Manufacturer Exporter"
    : lower.includes("merchant")
    ? "Merchant Exporter"
    : lower.includes("status holder")
    ? "Status Holder"
    : null;

  const gst_route = lower.includes("lut")
    ? "LUT"
    : lower.includes("igst")
    ? "IGST"
    : null;

  const input_sourcing = lower.includes("domestic")
    ? "Domestic"
    : lower.includes("advance authorisation") || lower.includes("imported")
    ? "Imported / AA"
    : null;

  const { quantity, unit } = extractQuantityAndUnit(lower);
  const fob_value_inr = extractFobInr(lower);
  const dest = extractDestCountry(lower);
  const incoterm = /\bcif\b/.test(lower) ? "CIF" : "FOB";
  const netWeight =
    unit === "KGS"
      ? quantity
      : quantity >= 1000
      ? Math.round(quantity * 0.25)
      : Math.round(quantity * 0.3 * 10) / 10;

  const shipmentId = `SHP-${Math.random()
    .toString(16)
    .slice(2, 10)
    .toUpperCase()}`;

  const twin: ShipmentTwin = {
    shipment_id: shipmentId,
    exporter_name: exporterMatch ? exporterMatch[1].trim() : "Tirupur Knitwear Exports Pvt Ltd",
    exporter_type,
    iec_code: iecMatch ? iecMatch[1].toUpperCase() : null,
    gst_route,
    input_sourcing,
    product_description: params.prompt.trim() || combinedText || "Unspecified export shipment",
    hs_code: null,
    confirmed_hs8: null,
    hs_confirmed: false,
    origin_country: "IN",
    destination_country: dest,
    incoterm,
    fob_value_inr,
    quantity,
    unit,
    gross_weight_kg: Math.round(netWeight * 1.05 * 10) / 10,
    net_weight_kg: netWeight,
    shipment_date:
      dateMatch?.[1] ?? params.selectedDate ?? "2026-12-18",
    status: "draft",
  };

  const missing_fields: string[] = [];
  const slot_questions: string[] = [];
  for (const slot of MANDATORY_SLOT_CONFIG) {
    if (!twin[slot.field]) {
      missing_fields.push(slot.field);
      slot_questions.push(slot.question);
    }
  }

  return {
    shipment: twin,
    hs_candidates: buildMockCandidates(twin.product_description),
    missing_fields,
    slot_questions,
    extraction_source:
      params.files.length > 0
        ? "mock_pymupdf_preview"
        : "mock_deterministic_preview",
  };
}
