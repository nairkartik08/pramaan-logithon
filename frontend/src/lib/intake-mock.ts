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
