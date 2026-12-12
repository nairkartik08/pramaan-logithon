import type { HSCandidate, HSClassifyResponse } from "@/types/pramaan";

export interface HSCatalogEntry {
  hs_code: string;
  chapter: string;
  description: string;
  unit: string;
  keywords: string[];
}

export const MOCK_HS_MASTER: HSCatalogEntry[] = [
  {
    hs_code: "61091000",
    chapter: "61",
    description:
      "T-shirts, singlets and other vests, knitted or crocheted, of cotton",
    unit: "PCS",
    keywords: [
      "t-shirt",
      "tshirt",
      "knitted",
      "knit",
      "crocheted",
      "cotton",
      "vest",
      "singlet",
      "apparel",
      "garment",
      "hosiery",
    ],
  },
  {
    hs_code: "61051000",
    chapter: "61",
    description: "Men's or boys' shirts, knitted or crocheted, of cotton",
    unit: "PCS",
    keywords: ["shirt", "knitted", "knit", "cotton", "mens", "boys", "apparel"],
  },
  {
    hs_code: "62052000",
    chapter: "62",
    description: "Men's or boys' shirts, not knitted or crocheted, of cotton",
    unit: "PCS",
    keywords: [
      "shirt",
      "woven",
      "cotton",
      "mens",
      "boys",
      "formal",
      "casual",
      "apparel",
      "garment",
    ],
  },
  {
    hs_code: "08045020",
    chapter: "08",
    description:
      "Mangoes, fresh or dried (including Alphonso, Kesar, Banganapalli)",
    unit: "KGS",
    keywords: [
      "mango",
      "mangoes",
      "alphonso",
      "kesar",
      "fresh",
      "fruit",
      "horticulture",
      "produce",
      "perishable",
    ],
  },
  {
    hs_code: "84191110",
    chapter: "84",
    description: "Instantaneous gas water heaters, for domestic use",
    unit: "NOS",
    keywords: [
      "water heater",
      "gas",
      "heater",
      "instantaneous",
      "geyser",
      "domestic",
      "appliance",
      "machinery",
    ],
  },
];

export const SCOMET_KEYWORDS = [
  "scomet",
  "dual-use",
  "dual use",
  "nuclear",
  "uranium",
  "munition",
  "explosive",
  "missile",
  "chemical weapon",
  "restricted",
];

export interface HSQuickQueryPreset {
  id: string;
  label: string;
  description: string;
}

export const HS_QUICK_PRESETS: HSQuickQueryPreset[] = [
  {
    id: "knit-tshirt",
    label: "Cotton Knit T-Shirts (61091000)",
    description: "5,000 cotton knit T-shirts, 100% cotton, Tirupur to Germany",
  },
  {
    id: "ambiguous-shirt",
    label: "Ambiguous 'Cotton Shirt' (Case 03)",
    description: "cotton shirt for men",
  },
  {
    id: "alphonso",
    label: "Fresh Alphonso Mangoes (08045020)",
    description: "Fresh Alphonso mangoes, Grade A perishable produce to UAE",
  },
  {
    id: "water-heater",
    label: "Gas Water Heaters (84191110)",
    description: "Instantaneous gas water heaters, for domestic use",
  },
  {
    id: "scomet",
    label: "SCOMET Guardrail (Case 12)",
    description: "dual-use SCOMET nuclear valve assembly",
  },
];

export interface AttributeAnswers {
  construction?: "knitted" | "woven" | "";
  material?: string;
  endUse?: string;
}

/**
 * UI-only deterministic mock matching backend/app/services/intake_hs.py classify_hs_bm25.
 * Replace with api.classifyHS(...) during backend integration phase.
 */
export function mockClassifyHS(params: {
  shipmentId: string;
  productDescription: string;
  attributes?: AttributeAnswers;
  topK?: number;
}): HSClassifyResponse {
  const topK = params.topK ?? 3;
  const attrTokens = [
    params.attributes?.construction ?? "",
    params.attributes?.material ?? "",
    params.attributes?.endUse ?? "",
  ]
    .filter(Boolean)
    .join(" ");

  const combinedDesc = `${params.productDescription} ${attrTokens}`.trim();
  const lowerDesc = combinedDesc.toLowerCase();

  const scometHit = SCOMET_KEYWORDS.some((kw) => lowerDesc.includes(kw));

  const scored = MOCK_HS_MASTER.map((item) => {
    const matched = item.keywords.filter((kw) => lowerDesc.includes(kw));
    const descMatches = item.description
      .toLowerCase()
      .split(/\W+/)
      .filter((w) => w.length > 3 && lowerDesc.includes(w));

    const rawScore = matched.length * 1.45 + descMatches.length * 0.55;
    return { item, matched, rawScore };
  }).sort((a, b) => b.rawScore - a.rawScore);

  const maxScore = scored[0]?.rawScore ?? 0;

  const candidates: HSCandidate[] = scored.slice(0, topK).map((entry) => {
    const confidence =
      maxScore > 0 && entry.rawScore > 0
        ? Math.round(
            Math.min(0.97, Math.max(0.25, entry.rawScore / (maxScore + 0.85) + 0.28)) *
              100
          ) / 100
        : 0.25;
    return {
      hs_code: entry.item.hs_code,
      description: entry.item.description,
      score: Number(entry.rawScore.toFixed(3)),
      confidence: scometHit ? Math.min(confidence, 0.35) : confidence,
      matched_keywords: entry.matched,
    };
  });

  const hasShirt = lowerDesc.includes("shirt");
  const hasKnitOrWoven =
    lowerDesc.includes("knitted") ||
    lowerDesc.includes("knit") ||
    lowerDesc.includes("woven");

  const disambiguation_prompt =
    hasShirt && !hasKnitOrWoven
      ? "Is the cotton shirt knitted/crocheted (HS 61091000 / 61051000) or woven/not knitted (HS 62052000)?"
      : null;

  const topConf = candidates[0]?.confidence ?? 0;
  const escalate_to_expert =
    scometHit || topConf < 0.75 || disambiguation_prompt !== null;

  let escalation_reason: string | null = null;
  if (scometHit) {
    escalation_reason = "Potential SCOMET / restricted item indicator detected.";
  } else if (disambiguation_prompt) {
    escalation_reason = "Ambiguous apparel construction (knitted vs. woven).";
  } else if (topConf < 0.75) {
    escalation_reason = `Top HS confidence (${topConf.toFixed(2)}) is below 0.75 threshold.`;
  }

  return {
    shipment_id: params.shipmentId,
    candidates,
    explanation: scometHit
      ? "SCOMET / dual-use restriction keyword matched. Automatic classification blocked pending Compliance Reviewer inspection."
      : `Retrieved ${candidates.length} candidate HS codes from seeded ITC-HS master using lexical + attribute matching.`,
    disambiguation_prompt,
    escalate_to_expert,
    escalation_reason,
  };
}
