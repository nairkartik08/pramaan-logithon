import type {
  BenefitIQResult,
  DocDnaCheckResponse,
  DocReconcileFixes,
  DocReconcileResponse,
  DocumentPayload,
  HealthResponse,
  HoldRiskRequest,
  HoldRiskResponse,
  HSClassifyRequest,
  HSClassifyResponse,
  HSConfirmationRequest,
  IntakeResponse,
  LiveImpexExportResponse,
  MarketRouteCompareResponse,
  PassportApprovalRequest,
  PassportResponse,
  RuleSimulateRequest,
  RuleSimulateResponse,
  ShipmentTwin,
  TradeGraphResponse,
  WhatIfRequest,
} from "@/types/pramaan";

const API_BASE = (
  process.env.NEXT_PUBLIC_API_BASE_URL ?? "http://localhost:8000"
).replace(/\/$/, "");

export class ApiError extends Error {
  status: number;
  detail: string;

  constructor(status: number, detail: string) {
    super(detail);
    this.name = "ApiError";
    this.status = status;
    this.detail = detail;
  }
}

async function parseErrorMessage(response: Response): Promise<string> {
  const text = await response.text();
  if (!text) {
    return `Request failed with status ${response.status}`;
  }
  try {
    const parsed = JSON.parse(text) as { detail?: unknown; message?: string };
    if (typeof parsed.detail === "string") {
      return parsed.detail;
    }
    if (Array.isArray(parsed.detail)) {
      return parsed.detail
        .map((d) =>
          typeof d === "object" && d && "msg" in d ? String(d.msg) : JSON.stringify(d)
        )
        .join("; ");
    }
    if (typeof parsed.message === "string") {
      return parsed.message;
    }
  } catch {
    // Non-JSON error body
  }
  return text;
}

async function request<T>(path: string, init?: RequestInit): Promise<T> {
  const url = path.startsWith("/health")
    ? `${API_BASE}${path}`
    : `${API_BASE}/api/v1${path}`;

  const response = await fetch(url, init);
  if (!response.ok) {
    const message = await parseErrorMessage(response);
    throw new ApiError(response.status, message);
  }
  return response.json() as Promise<T>;
}

export const api = {
  getApiBaseUrl: () => API_BASE,

  health: () => request<HealthResponse>("/health"),

  // 1. Smart Intake
  parseIntake: (params: { prompt?: string; file?: File | null }) => {
    const formData = new FormData();
    if (params.prompt && params.prompt.trim().length > 0) {
      formData.append("prompt", params.prompt);
    }
    if (params.file) {
      formData.append("file", params.file);
    }
    return request<IntakeResponse>("/intake/parse", {
      method: "POST",
      body: formData,
    });
  },

  // 2. HS Intelligence
  classifyHS: (body: HSClassifyRequest) =>
    request<HSClassifyResponse>("/hs/classify", {
      method: "POST",
      headers: { "Content-Type": "application/json" },
      body: JSON.stringify(body),
    }),

  confirmHS: (body: HSConfirmationRequest) =>
    request<ShipmentTwin>("/hs/confirm", {
      method: "POST",
      headers: { "Content-Type": "application/json" },
      body: JSON.stringify(body),
    }),

  // 3. TradeGraph & MarketRoute
  getTradeGraph: (params: {
    hs_code: string;
    dest_country?: string;
    shipment_date?: string;
  }) => {
    const query = new URLSearchParams({ hs_code: params.hs_code });
    if (params.dest_country) query.set("dest_country", params.dest_country);
    if (params.shipment_date) query.set("shipment_date", params.shipment_date);
    return request<TradeGraphResponse>(`/marketroute/graph?${query.toString()}`);
  },

  compareMarketRoutes: (params: { hs_code: string; shipment_date?: string }) => {
    const query = new URLSearchParams({ hs_code: params.hs_code });
    if (params.shipment_date) query.set("shipment_date", params.shipment_date);
    return request<MarketRouteCompareResponse>(
      `/marketroute/compare?${query.toString()}`
    );
  },

  // 4. BenefitIQ
  evaluateBenefits: (shipmentId: string) =>
    request<BenefitIQResult>(
      `/benefitiq/evaluate/${encodeURIComponent(shipmentId)}`,
      { method: "POST" }
    ),

  runWhatIf: (body: WhatIfRequest) =>
    request<BenefitIQResult>("/benefitiq/whatif", {
      method: "POST",
      headers: { "Content-Type": "application/json" },
      body: JSON.stringify(body),
    }),

  // 5. Document DNA & Hold-Risk
  checkDocuments: (invoice: DocumentPayload, packing_list: DocumentPayload) =>
    request<DocDnaCheckResponse>("/documents/check", {
      method: "POST",
      headers: { "Content-Type": "application/json" },
      body: JSON.stringify({ invoice, packing_list }),
    }),

  reconcileDocuments: (
    invoice: DocumentPayload,
    packing_list: DocumentPayload,
    fixes: DocReconcileFixes
  ) =>
    request<DocReconcileResponse>("/documents/reconcile", {
      method: "POST",
      headers: { "Content-Type": "application/json" },
      body: JSON.stringify({ invoice, packing_list, fixes }),
    }),

  predictHoldRisk: (body: HoldRiskRequest) =>
    request<HoldRiskResponse>("/documents/hold-risk", {
      method: "POST",
      headers: { "Content-Type": "application/json" },
      body: JSON.stringify(body),
    }),

  // 6. RulePulse
  simulateRuleUpdate: (body: RuleSimulateRequest) =>
    request<RuleSimulateResponse>("/rulepulse/simulate", {
      method: "POST",
      headers: { "Content-Type": "application/json" },
      body: JSON.stringify(body),
    }),

  // 7. Export Readiness Passport & Handoff
  getPassport: (shipmentId: string) =>
    request<PassportResponse>(`/passport/${encodeURIComponent(shipmentId)}`),

  approvePassport: (shipmentId: string, body: PassportApprovalRequest) =>
    request<PassportResponse>(
      `/passport/${encodeURIComponent(shipmentId)}/approve`,
      {
        method: "POST",
        headers: { "Content-Type": "application/json" },
        body: JSON.stringify(body),
      }
    ),

  exportLiveImpexJson: (shipmentId: string) =>
    request<LiveImpexExportResponse>(
      `/passport/${encodeURIComponent(shipmentId)}/export/json`
    ),

  exportPassportPdfBlob: async (shipmentId: string): Promise<Blob> => {
    const response = await fetch(
      `${API_BASE}/api/v1/passport/${encodeURIComponent(shipmentId)}/export/pdf`
    );
    if (!response.ok) {
      const message = await parseErrorMessage(response);
      throw new ApiError(response.status, message);
    }
    return response.blob();
  },
};
