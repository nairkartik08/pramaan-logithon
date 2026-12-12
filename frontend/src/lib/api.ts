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
  ImportEligibilityResponse,
  ExtractedTariffRecordsResponse,
  SourceStatusResponse,
  IntakeResponse,
  AuthUser,
  LoginResponse,
  LiveImpexExportResponse,
  MarketRouteCompareResponse,
  PassportApprovalRequest,
  PassportResponse,
  RegisteredCountryItem,
  RegistrationRequest,
  RoDTEPCheckRequest,
  RoDTEPCheckResponse,
  RoDTEPReferenceAskRequest,
  RoDTEPReferenceAskResponse,
  RuleSimulateRequest,
  RuleSimulateResponse,
  ShipmentTwin,
  ShipmentRecordResponse,
  ShipmentUpdate,
  TradeGraphResponse,
  WhatIfRequest,
  WorkflowStatusReport,
} from "@/types/pramaan";

const DEFAULT_API_BASE_URL = "http://localhost:8000";
const REQUEST_TIMEOUT_MS = 45_000;

export class ApiError extends Error {
  status: number;
  detail: string;
  structuredDetail?: Record<string, unknown>;

  constructor(
    status: number,
    detail: string,
    structuredDetail?: Record<string, unknown>
  ) {
    super(`API Error ${status}: ${detail}`);
    this.name = "ApiError";
    this.status = status;
    this.detail = detail;
    this.structuredDetail = structuredDetail;
  }
}

function getApiBaseUrl(): string {
  const configured = process.env.NEXT_PUBLIC_API_BASE_URL?.trim();
  const base = configured && configured.length > 0 ? configured : DEFAULT_API_BASE_URL;
  return base.replace(/\/+$/, "");
}

function requiredAuthHeaders(): Record<string, string> {
  const token =
    typeof window === "undefined"
      ? null
      : window.localStorage.getItem("pramaan.auth.token");
  if (!token) {
    throw new ApiError(401, "Sign in to access your saved shipments.");
  }
  return { Authorization: `Bearer ${token}` };
}

async function requestJson<T>(
  path: string,
  init?: RequestInit & { timeoutMs?: number }
): Promise<T> {
  const url = `${getApiBaseUrl()}${path}`;
  const controller = new AbortController();
  let timedOut = false;
  const timeoutMs = init?.timeoutMs ?? REQUEST_TIMEOUT_MS;
  const timeoutId = setTimeout(() => {
    timedOut = true;
    controller.abort();
  }, timeoutMs);
  const externalSignal = init?.signal;
  const abortFromCaller = () => controller.abort();

  if (externalSignal?.aborted) {
    abortFromCaller();
  } else {
    externalSignal?.addEventListener("abort", abortFromCaller, { once: true });
  }

  try {
    let response: Response;
    try {
      response = await fetch(url, { ...init, signal: controller.signal });
    } catch (error) {
      if (timedOut) {
        throw new ApiError(
          408,
          `The request to ${getApiBaseUrl()} timed out. Check that the backend is running and try again.`
        );
      }
      if (error instanceof TypeError) {
        throw new ApiError(
          0,
          `Could not reach the backend at ${getApiBaseUrl()}. Check the API URL and backend service.`
        );
      }
      throw error;
    }

    if (!response.ok) {
      let detail = response.statusText || "Request failed";
      let structuredDetail: Record<string, unknown> | undefined;
      try {
        const errBody = (await response.json()) as { detail?: unknown };
        if (typeof errBody.detail === "string") {
          detail = errBody.detail;
        } else if (Array.isArray(errBody.detail)) {
          const messages = errBody.detail
            .map((issue: unknown) => {
              if (!issue || typeof issue !== "object") return "";
              const validationError = issue as { loc?: unknown; msg?: unknown };
              if (typeof validationError.msg !== "string") return "";
              const location = Array.isArray(validationError.loc)
                ? validationError.loc
                    .filter(
                      (part): part is string | number =>
                        typeof part === "string" || typeof part === "number"
                    )
                    .slice(1)
                    .join(" ")
                : "";
              return location
                ? `${location}: ${validationError.msg}`
                : validationError.msg;
            })
            .filter(Boolean);
          if (messages.length > 0) detail = messages.join("; ");
        } else if (errBody.detail && typeof errBody.detail === "object") {
          structuredDetail = errBody.detail as Record<string, unknown>;
          const rec = structuredDetail;
          detail =
            (typeof rec.recommended_next_action === "string" &&
              rec.recommended_next_action) ||
            (typeof rec.message === "string" && rec.message) ||
            JSON.stringify(errBody.detail);
        } else if (errBody.detail !== undefined) {
          detail = JSON.stringify(errBody.detail);
        }
      } catch {
        if (timedOut) {
          throw new ApiError(
            408,
            `The request to ${getApiBaseUrl()} timed out. Check that the backend is running and try again.`
          );
        }
      }
      throw new ApiError(response.status, detail, structuredDetail);
    }

    try {
      return (await response.json()) as T;
    } catch (error) {
      if (timedOut) {
        throw new ApiError(
          408,
          `The request to ${getApiBaseUrl()} timed out. Check that the backend is running and try again.`
        );
      }
      throw error;
    }
  } finally {
    clearTimeout(timeoutId);
    externalSignal?.removeEventListener("abort", abortFromCaller);
  }
}

function appendFilesToFormData(
  formData: FormData,
  field: string,
  value?: File | File[]
) {
  if (!value) return;
  const list = Array.isArray(value) ? value : [value];
  for (const file of list) {
    formData.append(field, file);
  }
}

export const api = {
  getApiBaseUrl,

  login(username: string, password: string): Promise<LoginResponse> {
    return requestJson<LoginResponse>("/api/v1/auth/login", {
      method: "POST",
      headers: { "Content-Type": "application/json" },
      body: JSON.stringify({ username, password }),
    });
  },

  register(req: RegistrationRequest): Promise<AuthUser> {
    return requestJson<AuthUser>("/api/v1/auth/register", {
      method: "POST",
      headers: { "Content-Type": "application/json" },
      body: JSON.stringify(req),
    });
  },

  me(token: string): Promise<AuthUser> {
    return requestJson<AuthUser>("/api/v1/auth/me", {
      headers: { Authorization: `Bearer ${token}` },
    });
  },

  health(): Promise<HealthResponse> {
    return requestJson<HealthResponse>("/health");
  },

  parseIntake(params: {
    prompt?: string;
    shipmentDate?: string;
    allowEmptyDraft?: boolean;
    commercialInvoice?: File;
    packingList?: File;
    buyerPo?: File | File[];
    supplierInvoice?: File | File[];
    productionTechnicalSpecification?: File | File[];
    manufacturerDeclaration?: File | File[];
    billOfLading?: File | File[];
    countryOfOriginMarkingEvidence?: File | File[];
    certificateOfOrigin?: File | File[];
    file?: File;
  }): Promise<IntakeResponse> {
    const formData = new FormData();
    if (params.prompt?.trim()) {
      formData.append("prompt", params.prompt.trim());
    }
    if (params.shipmentDate) {
      formData.append("shipment_date", params.shipmentDate);
    }
    if (params.allowEmptyDraft) {
      formData.append("allow_empty_draft", "true");
    }
    appendFilesToFormData(formData, "commercial_invoice", params.commercialInvoice);
    appendFilesToFormData(formData, "packing_list", params.packingList);
    appendFilesToFormData(formData, "buyer_po", params.buyerPo);
    appendFilesToFormData(formData, "supplier_invoice", params.supplierInvoice);
    appendFilesToFormData(
      formData,
      "production_technical_specification",
      params.productionTechnicalSpecification
    );
    appendFilesToFormData(
      formData,
      "manufacturer_declaration",
      params.manufacturerDeclaration
    );
    appendFilesToFormData(formData, "bill_of_lading", params.billOfLading);
    appendFilesToFormData(
      formData,
      "country_of_origin_marking_evidence",
      params.countryOfOriginMarkingEvidence
    );
    appendFilesToFormData(
      formData,
      "certificate_of_origin",
      params.certificateOfOrigin
    );
    appendFilesToFormData(formData, "file", params.file);
    const token =
      typeof window === "undefined"
        ? null
        : window.localStorage.getItem("pramaan.auth.token");
    const headers: Record<string, string> = {};
    if (token) headers.Authorization = `Bearer ${token}`;
    return requestJson<IntakeResponse>("/api/v1/intake/parse", {
      method: "POST",
      headers,
      body: formData,
    });
  },

  addShipmentDocuments(
    shipmentId: string,
    params: {
      prompt?: string;
      replaceExisting?: boolean;
      replaceDocumentId?: string;
      commercialInvoice?: File;
      packingList?: File;
      buyerPo?: File | File[];
      supplierInvoice?: File | File[];
      productionTechnicalSpecification?: File | File[];
      manufacturerDeclaration?: File | File[];
      billOfLading?: File | File[];
      countryOfOriginMarkingEvidence?: File | File[];
      certificateOfOrigin?: File | File[];
    }
  ): Promise<ShipmentRecordResponse> {
    const formData = new FormData();
    if (params.prompt?.trim()) formData.append("prompt", params.prompt.trim());
    if (params.replaceExisting) {
      formData.append("replace_existing", "true");
    }
    if (params.replaceDocumentId) {
      formData.append("replace_document_id", params.replaceDocumentId);
    }
    appendFilesToFormData(formData, "commercial_invoice", params.commercialInvoice);
    appendFilesToFormData(formData, "packing_list", params.packingList);
    appendFilesToFormData(formData, "buyer_po", params.buyerPo);
    appendFilesToFormData(formData, "supplier_invoice", params.supplierInvoice);
    appendFilesToFormData(
      formData,
      "production_technical_specification",
      params.productionTechnicalSpecification
    );
    appendFilesToFormData(
      formData,
      "manufacturer_declaration",
      params.manufacturerDeclaration
    );
    appendFilesToFormData(formData, "bill_of_lading", params.billOfLading);
    appendFilesToFormData(
      formData,
      "country_of_origin_marking_evidence",
      params.countryOfOriginMarkingEvidence
    );
    appendFilesToFormData(
      formData,
      "certificate_of_origin",
      params.certificateOfOrigin
    );
    return requestJson<ShipmentRecordResponse>(
      `/api/v1/intake/${encodeURIComponent(shipmentId)}/documents`,
      {
        method: "POST",
        headers: requiredAuthHeaders(),
        body: formData,
      }
    );
  },

  async downloadShipmentDocument(
    shipmentId: string,
    documentId: string
  ): Promise<{ blob: Blob; contentType: string }> {
    const url = `${getApiBaseUrl()}/api/v1/intake/${encodeURIComponent(shipmentId)}/documents/${encodeURIComponent(documentId)}/download`;
    const response = await fetch(url, { headers: requiredAuthHeaders() });
    if (!response.ok) {
      throw new ApiError(response.status, response.statusText || "Download failed");
    }
    const contentType = response.headers.get("content-type") || "application/octet-stream";
    return { blob: await response.blob(), contentType };
  },

  getShipmentWorkflow(shipmentId: string): Promise<WorkflowStatusReport> {
    return requestJson<WorkflowStatusReport>(
      `/api/v1/intake/${encodeURIComponent(shipmentId)}/workflow`,
      { headers: requiredAuthHeaders() }
    );
  },

  removeShipmentDocument(
    shipmentId: string,
    documentId: string
  ): Promise<ShipmentRecordResponse> {
    return requestJson<ShipmentRecordResponse>(
      `/api/v1/intake/${encodeURIComponent(shipmentId)}/documents/${encodeURIComponent(documentId)}`,
      {
        method: "DELETE",
        headers: requiredAuthHeaders(),
      }
    );
  },

  listOwnedShipments(): Promise<ShipmentRecordResponse[]> {
    return requestJson<ShipmentRecordResponse[]>("/api/v1/intake/shipments", {
      headers: requiredAuthHeaders(),
    });
  },

  getOwnedShipment(shipmentId: string): Promise<ShipmentRecordResponse> {
    return requestJson<ShipmentRecordResponse>(
      `/api/v1/intake/${encodeURIComponent(shipmentId)}`,
      { headers: requiredAuthHeaders() }
    );
  },

  updateOwnedShipment(
    shipmentId: string,
    patch: ShipmentUpdate
  ): Promise<ShipmentRecordResponse> {
    return requestJson<ShipmentRecordResponse>(
      `/api/v1/intake/${encodeURIComponent(shipmentId)}`,
      {
        method: "PATCH",
        headers: {
          ...requiredAuthHeaders(),
          "Content-Type": "application/json",
        },
        body: JSON.stringify(patch),
      }
    );
  },

  confirmOriginCountry(shipmentId: string): Promise<ShipmentRecordResponse> {
    return requestJson<ShipmentRecordResponse>(
      `/api/v1/intake/${encodeURIComponent(shipmentId)}/confirm-origin-country`,
      { method: "POST", headers: requiredAuthHeaders() }
    );
  },

  classifyHs(req: HSClassifyRequest): Promise<HSClassifyResponse> {
    return requestJson<HSClassifyResponse>("/api/v1/hs/classify", {
      method: "POST",
      headers: { ...requiredAuthHeaders(), "Content-Type": "application/json" },
      body: JSON.stringify(req),
    });
  },

  confirmHs(req: HSConfirmationRequest): Promise<ShipmentTwin> {
    const token = window.localStorage.getItem("pramaan.auth.token");
    const headers: Record<string, string> = {
      "Content-Type": "application/json",
    };
    if (token) headers.Authorization = `Bearer ${token}`;
    return requestJson<ShipmentTwin>("/api/v1/hs/confirm", {
      method: "POST",
      headers,
      body: JSON.stringify(req),
    });
  },

  compareMarketRoutes(
    hsCode: string,
    shipmentDate?: string,
    options?: {
      exporterCategory?: string;
      originCountry?: string;
      originCountryVerified?: boolean;
      destinations?: string[];
    }
  ): Promise<MarketRouteCompareResponse> {
    const query = new URLSearchParams({ hs_code: hsCode });
    if (shipmentDate) query.set("shipment_date", shipmentDate);
    if (options?.exporterCategory) query.set("exporter_category", options.exporterCategory);
    if (options?.originCountry) query.set("origin_country", options.originCountry);
    if (options?.originCountryVerified !== undefined) {
      query.set("origin_country_verified", String(options.originCountryVerified));
    }
    if (options?.destinations?.length) {
      query.set("destinations", options.destinations.join(","));
    }
    return requestJson<MarketRouteCompareResponse>(
      `/api/v1/marketroute/compare?${query.toString()}`
    );
  },

  getTradeGraph(
    hsCode: string,
    destCountry = "DE",
    shipmentDate?: string,
    options?: {
      exporterCategory?: string;
      originCountry?: string;
      originCountryVerified?: boolean;
      shipmentId?: string | null;
    }
  ): Promise<TradeGraphResponse> {
    const query = new URLSearchParams({
      hs_code: hsCode,
      dest_country: destCountry,
    });
    if (shipmentDate) query.set("shipment_date", shipmentDate);
    if (options?.exporterCategory) query.set("exporter_category", options.exporterCategory);
    if (options?.originCountry) query.set("origin_country", options.originCountry);
    if (options?.originCountryVerified !== undefined) {
      query.set("origin_country_verified", String(options.originCountryVerified));
    }
    if (options?.shipmentId) query.set("shipment_id", options.shipmentId);
    return requestJson<TradeGraphResponse>(
      `/api/v1/marketroute/graph?${query.toString()}`,
      { timeoutMs: 45_000 }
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

  listRegisteredCountries(): Promise<{ countries: RegisteredCountryItem[] }> {
    return requestJson<{ countries: RegisteredCountryItem[] }>(
      "/api/v1/marketroute/countries"
    );
  },

  getImportEligibility(params: {
    destCountry: string;
    shipmentId?: string | null;
    hsCode?: string;
    productDescription?: string;
    originCountry?: string;
    shipmentDate?: string;
    forceRefresh?: boolean;
  }): Promise<ImportEligibilityResponse> {
    const query = new URLSearchParams({ dest_country: params.destCountry });
    if (params.shipmentId) query.set("shipment_id", params.shipmentId);
    if (params.hsCode) query.set("hs_code", params.hsCode);
    if (params.productDescription) {
      query.set("product_description", params.productDescription);
    }
    if (params.originCountry) query.set("origin_country", params.originCountry);
    if (params.shipmentDate) query.set("shipment_date", params.shipmentDate);
    if (params.forceRefresh) query.set("force_refresh", "true");
    return requestJson<ImportEligibilityResponse>(
      `/api/v1/marketroute/import-eligibility?${query.toString()}`,
      { timeoutMs: 45_000 }
    );
  },

  getImportEligibilitySources(
    destCountry: string,
    probeLive = false
  ): Promise<SourceStatusResponse> {
    const query = new URLSearchParams({
      dest_country: destCountry,
      probe_live: String(probeLive),
    });
    return requestJson<SourceStatusResponse>(
      `/api/v1/marketroute/import-eligibility/sources?${query.toString()}`,
      { timeoutMs: 45_000 }
    );
  },

  scanImportEligibilitySources(
    destCountry: string
  ): Promise<SourceStatusResponse> {
    const query = new URLSearchParams({ dest_country: destCountry });
    return requestJson<SourceStatusResponse>(
      `/api/v1/marketroute/import-eligibility/sources/scan?${query.toString()}`,
      { method: "POST", timeoutMs: 60_000 }
    );
  },

  refreshImportEligibilitySources(
    destCountry: string
  ): Promise<SourceStatusResponse> {
    const query = new URLSearchParams({ dest_country: destCountry });
    return requestJson<SourceStatusResponse>(
      `/api/v1/marketroute/import-eligibility/sources/refresh?${query.toString()}`,
      { method: "POST", timeoutMs: 30_000 }
    );
  },

  getImportEligibilityRecords(
    destCountry: string,
    hsCode?: string,
    limit = 25
  ): Promise<ExtractedTariffRecordsResponse> {
    const query = new URLSearchParams({
      dest_country: destCountry,
      limit: String(limit),
    });
    if (hsCode) query.set("hs_code", hsCode);
    return requestJson<ExtractedTariffRecordsResponse>(
      `/api/v1/marketroute/import-eligibility/records?${query.toString()}`
    );
  },

  getExporterTradeGraph(params: {
    exporterId: string;
    shipmentId?: string | null;
    hsCode?: string;
    destCountry?: string;
    shipmentDate?: string;
    originCountry?: string;
    originCountryVerified?: boolean;
  }): Promise<ExporterTradeGraphResponse> {
    const query = new URLSearchParams({ exporter_id: params.exporterId });
    if (params.shipmentId) query.set("shipment_id", params.shipmentId);
    if (params.hsCode) query.set("hs_code", params.hsCode);
    if (params.destCountry) query.set("dest_country", params.destCountry);
    if (params.shipmentDate) query.set("shipment_date", params.shipmentDate);
    if (params.originCountry) query.set("origin_country", params.originCountry);
    if (params.originCountryVerified !== undefined) {
      query.set("origin_country_verified", String(params.originCountryVerified));
    }
    return requestJson<ExporterTradeGraphResponse>(
      `/api/v1/marketroute/exporter-graph?${query.toString()}`
    );
  },

  evaluateBenefits(shipmentId: string): Promise<BenefitIQResult> {
    return requestJson<BenefitIQResult>(
      `/api/v1/benefitiq/evaluate/${encodeURIComponent(shipmentId)}`,
      { method: "POST", headers: requiredAuthHeaders() }
    );
  },

  whatIfBenefits(req: WhatIfRequest): Promise<BenefitIQResult> {
    return requestJson<BenefitIQResult>("/api/v1/benefitiq/whatif", {
      method: "POST",
      headers: { "Content-Type": "application/json" },
      body: JSON.stringify(req),
    });
  },

  analyzeShipmentDocuments(shipmentId: string): Promise<DocDnaCheckResponse> {
    return requestJson<DocDnaCheckResponse>(
      `/api/v1/documents/analyze/${encodeURIComponent(shipmentId)}`,
      {
        method: "POST",
        headers: requiredAuthHeaders(),
      }
    );
  },

  checkDocuments(
    invoice: DocumentPayload,
    packingList: DocumentPayload,
    shipmentId?: string | null
  ): Promise<DocDnaCheckResponse> {
    const token =
      typeof window === "undefined"
        ? null
        : window.localStorage.getItem("pramaan.auth.token");
    const headers: Record<string, string> = {
      "Content-Type": "application/json",
    };
    if (token) headers.Authorization = `Bearer ${token}`;
    return requestJson<DocDnaCheckResponse>("/api/v1/documents/check", {
      method: "POST",
      headers,
      body: JSON.stringify({
        invoice,
        packing_list: packingList,
        ...(shipmentId ? { shipment_id: shipmentId } : {}),
      }),
    });
  },

  reconcileDocuments(
    invoice: DocumentPayload,
    packingList: DocumentPayload,
    fixes: DocReconcileFixes,
    shipmentId?: string | null
  ): Promise<DocReconcileResponse> {
    const token =
      typeof window === "undefined"
        ? null
        : window.localStorage.getItem("pramaan.auth.token");
    const headers: Record<string, string> = {
      "Content-Type": "application/json",
    };
    if (token) headers.Authorization = `Bearer ${token}`;
    return requestJson<DocReconcileResponse>("/api/v1/documents/reconcile", {
      method: "POST",
      headers,
      body: JSON.stringify({
        invoice,
        packing_list: packingList,
        fixes,
        ...(shipmentId ? { shipment_id: shipmentId } : {}),
      }),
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
      `/api/v1/passport/${encodeURIComponent(shipmentId)}`,
      { headers: requiredAuthHeaders() }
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
        headers: {
          ...requiredAuthHeaders(),
          "Content-Type": "application/json",
        },
        body: JSON.stringify(req),
      }
    );
  },

  exportPassportJson(shipmentId: string): Promise<LiveImpexExportResponse> {
    return requestJson<LiveImpexExportResponse>(
      `/api/v1/passport/${encodeURIComponent(shipmentId)}/export/json`,
      { headers: requiredAuthHeaders() }
    );
  },

  async exportPassportPdf(shipmentId: string): Promise<Blob> {
    const response = await fetch(
      `${getApiBaseUrl()}/api/v1/passport/${encodeURIComponent(
        shipmentId
      )}/export/pdf`,
      { headers: requiredAuthHeaders() }
    );
    if (!response.ok) {
      let detail = response.statusText || "Request failed";
      try {
        const body = (await response.json()) as { detail?: unknown };
        if (typeof body.detail === "string") detail = body.detail;
      } catch {
        // The server may return a non-JSON error body.
      }
      throw new ApiError(response.status, detail);
    }
    return response.blob();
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

  listPolicies<T = Record<string, unknown>>(params?: {
    search?: string;
    scheme?: string;
    status?: string;
  }): Promise<{ policies: T[] }> {
    const query = new URLSearchParams();
    if (params?.search) query.set("search", params.search);
    if (params?.scheme) query.set("scheme", params.scheme);
    if (params?.status) query.set("status", params.status);
    const qs = query.toString();
    return requestJson<{ policies: T[] }>(
      `/api/v1/policies${qs ? `?${qs}` : ""}`
    );
  },

  getPolicyHistory<T = Record<string, unknown>>(
    policyId: string
  ): Promise<{ policy_id: string; versions: T[] }> {
    return requestJson<{ policy_id: string; versions: T[] }>(
      `/api/v1/policies/${encodeURIComponent(policyId)}/history`
    );
  },

  savePolicy<T = Record<string, unknown>>(
    payload: Record<string, unknown>,
    options: { editingVersionId?: string | null; role: string; userId?: string }
  ): Promise<T> {
    const path = options.editingVersionId
      ? `/api/v1/policies/${encodeURIComponent(options.editingVersionId)}`
      : "/api/v1/policies";
    return requestJson<T>(path, {
      method: options.editingVersionId ? "PUT" : "POST",
      headers: {
        "Content-Type": "application/json",
        "X-User-Role": options.role,
        "X-User-Id": options.userId ?? "policy_admin",
      },
      body: JSON.stringify(payload),
    });
  },

  verifyPolicy<T = Record<string, unknown>>(
    versionId: string,
    role: string,
    userId = "policy_admin"
  ): Promise<T> {
    return requestJson<T>(
      `/api/v1/policies/${encodeURIComponent(versionId)}/verify`,
      {
        method: "POST",
        headers: {
          "X-User-Role": role,
          "X-User-Id": userId,
        },
      }
    );
  },

  publishPolicy<T = Record<string, unknown>>(
    versionId: string,
    role: string,
    userId = "policy_admin"
  ): Promise<T> {
    return requestJson<T>(
      `/api/v1/policies/${encodeURIComponent(versionId)}/publish`,
      {
        method: "POST",
        headers: {
          "X-User-Role": role,
          "X-User-Id": userId,
        },
      }
    );
  },

  listNotifications<T = Record<string, unknown>>(
    exporterId: string,
    unreadOnly = false
  ): Promise<{
    exporter_id: string;
    unread_count: number;
    notifications: T[];
  }> {
    return requestJson<{
      exporter_id: string;
      unread_count: number;
      notifications: T[];
    }>(`/api/exporter/notifications?unread_only=${unreadOnly}`, {
      headers: { "X-Exporter-Id": exporterId },
    });
  },

  markNotificationRead(
    notificationId: string,
    exporterId: string
  ): Promise<{ id: string; is_read: boolean }> {
    return requestJson<{ id: string; is_read: boolean }>(
      `/api/exporter/notifications/${encodeURIComponent(notificationId)}/read`,
      {
        method: "POST",
        headers: { "X-Exporter-Id": exporterId },
      }
    );
  },

  markAllNotificationsRead(
    exporterId: string
  ): Promise<{ exporter_id: string; marked_read: number }> {
    return requestJson<{ exporter_id: string; marked_read: number }>(
      "/api/exporter/notifications/read-all",
      {
        method: "POST",
        headers: { "X-Exporter-Id": exporterId },
      }
    );
  },
};
