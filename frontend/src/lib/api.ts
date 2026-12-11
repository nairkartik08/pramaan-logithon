import type {
  BenefitIQResult,
  DocDnaCheckResponse,
  DocReconcileFixes,
  DocReconcileResponse,
  DocumentPayload,
  ExporterShipmentSummary,
  ExporterSummary,
  ExporterTradeGraphResponse,
  HSClassifyRequest,
  HSClassifyResponse,
  HSConfirmationRequest,
  HealthResponse,
  HoldRiskRequest,
  HoldRiskResponse,
  IntakeResponse,
  LiveImpexExportResponse,
  MarketRouteCompareResponse,
  PassportApprovalRequest,
  PassportResponse,
  RoDTEPCheckRequest,
  RoDTEPCheckResponse,
  RoDTEPReferenceAskRequest,
  RoDTEPReferenceAskResponse,
  RuleSimulateRequest,
  RuleSimulateResponse,
  ShipmentTwin,
  TradeGraphResponse,
  WhatIfRequest,
} from "@/types/pramaan";

const DEFAULT_API_BASE_URL = "http://localhost:8000";

export class ApiError extends Error {
  status: number;
  detail: string;

  constructor(status: number, detail: string) {
    super(`API Error ${status}: ${detail}`);
    this.name = "ApiError";
    this.status = status;
    this.detail = detail;
  }
}

function getApiBaseUrl(): string {
  const configured = process.env.NEXT_PUBLIC_API_BASE_URL?.trim();
  const base = configured && configured.length > 0 ? configured : DEFAULT_API_BASE_URL;
  return base.replace(/\/+$/, "");
}

async function requestJson<T>(path: string, init?: RequestInit): Promise<T> {
  const url = `${getApiBaseUrl()}${path}`;
  const response = await fetch(url, init);

  if (!response.ok) {
    let detail = response.statusText || "Request failed";
    try {
      const errBody = (await response.json()) as { detail?: unknown };
      if (typeof errBody.detail === "string") {
        detail = errBody.detail;
      } else if (errBody.detail !== undefined) {
        detail = JSON.stringify(errBody.detail);
      }
    } catch {
      // Fall back to statusText if body is not JSON
    }
    throw new ApiError(response.status, detail);
  }

  return (await response.json()) as T;
}

export const api = {
  getApiBaseUrl,

  health(): Promise<HealthResponse> {
    return requestJson<HealthResponse>("/health");
  },

  parseIntake(params: { prompt?: string; file?: File }): Promise<IntakeResponse> {
    const formData = new FormData();
    if (params.prompt) {
      formData.append("prompt", params.prompt);
    }
    if (params.file) {
      formData.append("file", params.file);
    }
    return requestJson<IntakeResponse>("/api/v1/intake/parse", {
      method: "POST",
      body: formData,
    });
  },

  classifyHs(req: HSClassifyRequest): Promise<HSClassifyResponse> {
    return requestJson<HSClassifyResponse>("/api/v1/hs/classify", {
      method: "POST",
      headers: { "Content-Type": "application/json" },
      body: JSON.stringify(req),
    });
  },

  confirmHs(req: HSConfirmationRequest): Promise<ShipmentTwin> {
    return requestJson<ShipmentTwin>("/api/v1/hs/confirm", {
      method: "POST",
      headers: { "Content-Type": "application/json" },
      body: JSON.stringify(req),
    });
  },

  compareMarketRoutes(
    hsCode: string,
    shipmentDate?: string
  ): Promise<MarketRouteCompareResponse> {
    const query = new URLSearchParams({ hs_code: hsCode });
    if (shipmentDate) query.set("shipment_date", shipmentDate);
    return requestJson<MarketRouteCompareResponse>(
      `/api/v1/marketroute/compare?${query.toString()}`
    );
  },

  getTradeGraph(
    hsCode: string,
    destCountry = "DE",
    shipmentDate?: string
  ): Promise<TradeGraphResponse> {
    const query = new URLSearchParams({
      hs_code: hsCode,
      dest_country: destCountry,
    });
    if (shipmentDate) query.set("shipment_date", shipmentDate);
    return requestJson<TradeGraphResponse>(
      `/api/v1/marketroute/graph?${query.toString()}`
    );
  },

  listExporters(): Promise<{ exporters: ExporterSummary[] }> {
    return requestJson<{ exporters: ExporterSummary[] }>(
      "/api/v1/marketroute/exporters"
    );
  },

  listExporterShipments(
    exporterId: string
  ): Promise<{ exporter_id: string; shipments: ExporterShipmentSummary[] }> {
    return requestJson<{
      exporter_id: string;
      shipments: ExporterShipmentSummary[];
    }>(`/api/v1/marketroute/exporters/${encodeURIComponent(exporterId)}/shipments`);
  },

  getExporterTradeGraph(params: {
    exporterId: string;
    shipmentId?: string | null;
    hsCode?: string;
    destCountry?: string;
    shipmentDate?: string;
  }): Promise<ExporterTradeGraphResponse> {
    const query = new URLSearchParams({ exporter_id: params.exporterId });
    if (params.shipmentId) query.set("shipment_id", params.shipmentId);
    if (params.hsCode) query.set("hs_code", params.hsCode);
    if (params.destCountry) query.set("dest_country", params.destCountry);
    if (params.shipmentDate) query.set("shipment_date", params.shipmentDate);
    return requestJson<ExporterTradeGraphResponse>(
      `/api/v1/marketroute/exporter-graph?${query.toString()}`
    );
  },

  evaluateBenefits(shipmentId: string): Promise<BenefitIQResult> {
    return requestJson<BenefitIQResult>(
      `/api/v1/benefitiq/evaluate/${encodeURIComponent(shipmentId)}`,
      { method: "POST" }
    );
  },

  whatIfBenefits(req: WhatIfRequest): Promise<BenefitIQResult> {
    return requestJson<BenefitIQResult>("/api/v1/benefitiq/whatif", {
      method: "POST",
      headers: { "Content-Type": "application/json" },
      body: JSON.stringify(req),
    });
  },

  checkDocuments(
    invoice: DocumentPayload,
    packingList: DocumentPayload
  ): Promise<DocDnaCheckResponse> {
    return requestJson<DocDnaCheckResponse>("/api/v1/documents/check", {
      method: "POST",
      headers: { "Content-Type": "application/json" },
      body: JSON.stringify({ invoice, packing_list: packingList }),
    });
  },

  reconcileDocuments(
    invoice: DocumentPayload,
    packingList: DocumentPayload,
    fixes: DocReconcileFixes
  ): Promise<DocReconcileResponse> {
    return requestJson<DocReconcileResponse>("/api/v1/documents/reconcile", {
      method: "POST",
      headers: { "Content-Type": "application/json" },
      body: JSON.stringify({ invoice, packing_list: packingList, fixes }),
    });
  },

  predictHoldRisk(req: HoldRiskRequest): Promise<HoldRiskResponse> {
    return requestJson<HoldRiskResponse>("/api/v1/documents/hold-risk", {
      method: "POST",
      headers: { "Content-Type": "application/json" },
      body: JSON.stringify(req),
    });
  },

  simulateRuleUpdate(req: RuleSimulateRequest): Promise<RuleSimulateResponse> {
    return requestJson<RuleSimulateResponse>("/api/v1/rulepulse/simulate", {
      method: "POST",
      headers: { "Content-Type": "application/json" },
      body: JSON.stringify(req),
    });
  },

  getPassport(shipmentId: string): Promise<PassportResponse> {
    return requestJson<PassportResponse>(
      `/api/v1/passport/${encodeURIComponent(shipmentId)}`
    );
  },

  approvePassport(
    shipmentId: string,
    req: PassportApprovalRequest
  ): Promise<PassportResponse> {
    return requestJson<PassportResponse>(
      `/api/v1/passport/${encodeURIComponent(shipmentId)}/approve`,
      {
        method: "POST",
        headers: { "Content-Type": "application/json" },
        body: JSON.stringify(req),
      }
    );
  },

  exportPassportJson(shipmentId: string): Promise<LiveImpexExportResponse> {
    return requestJson<LiveImpexExportResponse>(
      `/api/v1/passport/${encodeURIComponent(shipmentId)}/export/json`
    );
  },

  getPassportPdfUrl(shipmentId: string): string {
    return `${getApiBaseUrl()}/api/v1/passport/${encodeURIComponent(
      shipmentId
    )}/export/pdf`;
  },

  checkRodtep(req: RoDTEPCheckRequest): Promise<RoDTEPCheckResponse> {
    return requestJson<RoDTEPCheckResponse>("/api/v1/rodtep/check", {
      method: "POST",
      headers: { "Content-Type": "application/json" },
      body: JSON.stringify(req),
    });
  },

  askRodtepReference(
    req: RoDTEPReferenceAskRequest
  ): Promise<RoDTEPReferenceAskResponse> {
    return requestJson<RoDTEPReferenceAskResponse>(
      "/api/v1/rodtep/reference-ask",
      {
        method: "POST",
        headers: { "Content-Type": "application/json" },
        body: JSON.stringify(req),
      }
    );
  },
};
