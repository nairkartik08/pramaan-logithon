import type { HSCandidate, HSClassifyResponse } from "@/types/pramaan";

export interface AttributeAnswers {
  construction: "" | "knitted" | "woven";
  material: string;
  endUse: string;
}

export interface HSQuickPreset {
  id: string;
  label: string;
  description: string;
}

export const HS_QUICK_PRESETS: HSQuickPreset[] = [
  {
    id: "knit-tshirt",
    label: "Cotton Knit T-Shirts (61091000)",
    description: "5,000 cotton knit T-shirts from Tirupur to Germany",
  },
  {
    id: "woven-shirt",
    label: "Woven Men's Shirts (62052000)",
    description: "3,000 woven cotton men's formal shirts to United States",
  },
  {
    id: "ambiguous-apparel",
    label: "Ambiguous Shirt (Disambiguation)",
    description: "1,000 cotton shirt apparel export",
  },
  {
    id: "gas-heater",
    label: "Gas Water Heaters (84191110)",
    description: "400 instantaneous gas water heaters for domestic use",
  },
  {
    id: "denim-fabric",
    label: "Denim Fabric (52094200)",
    description: "2,000 m2 woven cotton denim fabric export",
  },
  {
    id: "basmati-rice",
    label: "Basmati Rice (10063012)",
    description: "10,000 kg basmati rice export",
  },
  {
    id: "mangoes",
    label: "Alphonso Mangoes (08045020)",
    description: "2,500 kg fresh Alphonso mangoes produce export",
  },
  {
    id: "scomet-trigger",
    label: "SCOMET Dual-Use Guard",
    description: "Dual-use industrial valve with nuclear grade alloy coating",
  },
];

const SCOMET_KEYWORDS = [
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

interface MasterEntry {
  hs_code: string;
  chapter: string;
  description: string;
  keywords: string[];
}

const ITC_HS_MASTER: MasterEntry[] = [
  {
    hs_code: "52094200",
    chapter: "52",
    description: "Denim — woven fabrics of cotton",
    keywords: ["denim", "fabric", "woven", "cotton", "52094200"],
  },
  {
    hs_code: "10063012",
    chapter: "10",
    description: "Basmati rice",
    keywords: ["basmati", "rice", "10063012"],
  },
  {
    hs_code: "61091000",
    chapter: "61",
    description:
      "T-shirts, singlets and other vests, knitted or crocheted, of cotton",
    keywords: [
      "t-shirt",
      "t-shirts",
      "tshirt",
      "knit",
      "knitted",
      "crocheted",
      "cotton",
      "vest",
      "singlet",
      "apparel",
      "garment",
      "hosiery",
      "tirupur",
    ],
  },
  {
    hs_code: "62052000",
    chapter: "62",
    description: "Men's or boys' shirts, not knitted or crocheted, of cotton",
    keywords: [
      "shirt",
      "shirts",
      "woven",
      "cotton",
      "mens",
      "men's",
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
    keywords: [
      "water",
      "heater",
      "heaters",
      "gas",
      "instantaneous",
      "geyser",
      "domestic",
      "appliance",
      "machinery",
    ],
  },
];

export function mockClassifyHS(params: {
  shipmentId: string;
  productDescription: string;
  attributes: AttributeAnswers;
}): HSClassifyResponse {
  const combined = [
    params.productDescription,
    params.attributes.construction,
    params.attributes.material,
    params.attributes.endUse,
  ]
    .filter(Boolean)
    .join(" ")
    .toLowerCase();

  const matchedScomet = SCOMET_KEYWORDS.filter((kw) => combined.includes(kw));

  const scored: HSCandidate[] = ITC_HS_MASTER.map((item) => {
    const matched = item.keywords.filter((kw) => combined.includes(kw));
    let bonus = 0;

    if (params.attributes.construction === "knitted" && item.chapter === "61") {
      bonus += 2.2;
    } else if (params.attributes.construction === "woven" && item.chapter === "62") {
      bonus += 2.2;
    } else if (
      params.attributes.construction === "knitted" &&
      item.chapter === "62"
    ) {
      bonus -= 1.0;
    } else if (
      params.attributes.construction === "woven" &&
      item.chapter === "61"
    ) {
      bonus -= 1.0;
    }

    const rawScore = Math.max(0.1, matched.length * 1.45 + bonus);
    const confidence = Number(
      Math.min(
        0.96,
        Math.max(0.22, 0.34 + matched.length * 0.14 + bonus * 0.1)
      ).toFixed(2)
    );

    return {
      hs_code: item.hs_code,
      description: item.description,
      score: Number(rawScore.toFixed(2)),
      confidence,
      matched_keywords: matched,
    };
  }).sort((a, b) => b.confidence - a.confidence || b.score - a.score);

  const top = scored[0];
  const second = scored[1];
  const isCloseApparelTie =
    top &&
    second &&
    ["61", "62"].includes(top.hs_code.slice(0, 2)) &&
    ["61", "62"].includes(second.hs_code.slice(0, 2)) &&
    !params.attributes.construction &&
    Math.abs(top.confidence - second.confidence) < 0.16;

  const isLowConfidence = !top || top.confidence < 0.75;
  const scometTriggered = matchedScomet.length > 0;

  let escalateToExpert = false;
  let escalationReason: string | null = null;
  let disambiguationPrompt: string | null = null;

  if (scometTriggered) {
    escalateToExpert = true;
    escalationReason = `Potential SCOMET / restricted export trigger detected (${matchedScomet.join(
      ", "
    )}). One-click confirmation blocked; Compliance Reviewer override required.`;
  } else if (isCloseApparelTie) {
    escalateToExpert = true;
    disambiguationPrompt =
      "Ambiguous garment construction: specify whether the fabric is Knitted/Crocheted (Ch. 61) or Woven (Ch. 62) to cross the 0.75 confidence gate.";
    escalationReason =
      "Top candidates span Chapters 61 and 62 with < 0.75 confidence separation. Select fabric construction attributes to disambiguate.";
  } else if (isLowConfidence) {
    escalateToExpert = true;
    disambiguationPrompt =
      "Top BM25 confidence is below 0.75. Provide material composition and end-use details or escalate to a Compliance Reviewer.";
    escalationReason = `Top candidate confidence (${
      top?.confidence ?? 0
    }) is below the 0.75 deterministic auto-approval threshold.`;
  }

  const explanation = scometTriggered
    ? `SCOMET keyword match (${matchedScomet.join(
        ", "
      )}) forces mandatory Compliance Reviewer escalation.`
    : top
    ? `Ranked ITC-HS candidates via BM25 lexical overlap. Top match ${
        top.hs_code
      } (${Math.round(top.confidence * 100)}% confidence) matched: ${
        top.matched_keywords.join(", ") || "fallback similarity"
      }.`
    : "No ITC-HS candidates matched.";

  return {
    shipment_id: params.shipmentId,
    candidates: scored,
    explanation,
    disambiguation_prompt: disambiguationPrompt,
    escalate_to_expert: escalateToExpert,
    escalation_reason: escalationReason,
  };
}
