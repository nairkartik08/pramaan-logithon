"use client";

import React, {
  createContext,
  useCallback,
  useContext,
  useEffect,
  useMemo,
  useRef,
  useState,
} from "react";

import { api } from "@/lib/api";
import type {
  HSCandidate,
  IntakeResponse,
  ExtractionConflict,
  RuleSimulateResponse,
  ShipmentTwin,
  RequiredFieldDefinition,
  ShipmentRecordResponse,
  ShipmentUpdate,
  UserRole,
  AuthUser,
  WorkflowStatusReport,
  FieldResolutionEntry,
} from "@/types/pramaan";

interface ShipmentContextValue {
  activeShipment: ShipmentTwin | null;
  recentShipments: ShipmentTwin[];
  hsCandidates: HSCandidate[];
  missingFields: string[];
  slotQuestions: string[];
  requiredFields: RequiredFieldDefinition[];
  workflowGate: WorkflowStatusReport | null;
  multiSourceFields: Record<string, FieldResolutionEntry>;
  extractionSource: string | null;
  extractionConflicts: ExtractionConflict[];
  extractionWarnings: string[];
  sessionAlerts: RuleSimulateResponse[];
  userRole: UserRole;
  authUser: AuthUser | null;
  authLoading: boolean;
  hydrated: boolean;
  login: (username: string, password: string) => Promise<void>;
  logout: () => void;
  backendHealth: "checking" | "online" | "offline";
  shipmentSyncError: string | null;
  draftPrompts: Record<string, string>;
  draftShipmentDates: Record<string, string>;
  setPromptDraft: (shipmentKey: string, value: string) => void;
  setShipmentDateDraft: (shipmentKey: string, value: string) => void;
  clearPromptDraft: (shipmentKey: string) => void;
  removeActiveShipmentDocument: (
    documentId: string
  ) => Promise<ShipmentRecordResponse>;
  replaceActiveShipmentDocument: (params: {
    replaceDocumentId?: string;
    commercialInvoice?: File;
    packingList?: File;
    buyerPo?: File;
    supplierInvoice?: File;
    productionTechnicalSpecification?: File;
    manufacturerDeclaration?: File;
    billOfLading?: File;
    countryOfOriginMarkingEvidence?: File;
  }) => Promise<ShipmentRecordResponse>;
  refreshActiveShipment: () => Promise<ShipmentRecordResponse | null>;
  setUserRole: (role: UserRole) => void;
  setActiveShipment: (shipment: ShipmentTwin | null) => void;
  ingestIntakeResult: (res: IntakeResponse) => void;
  ingestShipmentRecord: (record: ShipmentRecordResponse) => void;
  updateActiveShipmentFields: (patch: ShipmentUpdate) => Promise<void>;
  confirmInferredOriginCountry: () => Promise<void>;
  refreshOwnedShipments: () => Promise<void>;
  setHsCandidates: (candidates: HSCandidate[]) => void;
  addSessionAlert: (alert: RuleSimulateResponse) => void;
  selectShipmentById: (shipmentId: string) => void;
  clearWorkspaceSession: () => void;
  refreshHealth: () => Promise<void>;
}

const STORAGE_KEY = "pramaan.workspace.v1";

interface PersistedWorkspaceState {
  activeShipment: ShipmentTwin | null;
  recentShipments: ShipmentTwin[];
  hsCandidates: HSCandidate[];
  missingFields: string[];
  slotQuestions: string[];
  requiredFields: RequiredFieldDefinition[];
  extractionSource: string | null;
  extractionConflicts: ExtractionConflict[];
  extractionWarnings: string[];
  sessionAlerts: RuleSimulateResponse[];
  userRole: UserRole;
  draftPrompts: Record<string, string>;
  draftShipmentDates: Record<string, string>;
}

const ShipmentContext = createContext<ShipmentContextValue | undefined>(
  undefined
);

export function ShipmentProvider({ children }: { children: React.ReactNode }) {
  const [activeShipment, setActiveShipmentState] =
    useState<ShipmentTwin | null>(null);
  const [recentShipments, setRecentShipments] = useState<ShipmentTwin[]>([]);
  const [hsCandidates, setHsCandidates] = useState<HSCandidate[]>([]);
  const [missingFields, setMissingFields] = useState<string[]>([]);
  const [slotQuestions, setSlotQuestions] = useState<string[]>([]);
  const [requiredFields, setRequiredFields] = useState<
    RequiredFieldDefinition[]
  >([]);
  const [workflowGate, setWorkflowGate] = useState<WorkflowStatusReport | null>(
    null
  );
  const [multiSourceFields, setMultiSourceFields] = useState<
    Record<string, FieldResolutionEntry>
  >({});
  const [extractionSource, setExtractionSource] = useState<string | null>(null);
  const [extractionConflicts, setExtractionConflicts] = useState<
    ExtractionConflict[]
  >([]);
  const [extractionWarnings, setExtractionWarnings] = useState<string[]>([]);
  const [sessionAlerts, setSessionAlerts] = useState<RuleSimulateResponse[]>(
    []
  );
  const [userRole, setUserRole] = useState<UserRole>("MSME Exporter");
  const [authUser, setAuthUser] = useState<AuthUser | null>(null);
  const [authLoading, setAuthLoading] = useState(true);
  const [backendHealth, setBackendHealth] = useState<
    "checking" | "online" | "offline"
  >("checking");
  const [shipmentSyncError, setShipmentSyncError] = useState<string | null>(
    null
  );
  const [draftPrompts, setDraftPrompts] = useState<Record<string, string>>({});
  const [draftShipmentDates, setDraftShipmentDates] = useState<
    Record<string, string>
  >({});
  const [hydrated, setHydrated] = useState(false);
  const activeShipmentIdRef = useRef<string | null>(null);
  const activeShipmentRef = useRef<ShipmentTwin | null>(null);
  const selectionRequestRef = useRef(0);

  useEffect(() => {
    activeShipmentIdRef.current = activeShipment?.shipment_id ?? null;
    activeShipmentRef.current = activeShipment;
  }, [activeShipment?.shipment_id]);

  // Hydrate client session state after mount to avoid SSR hydration mismatch
  useEffect(() => {
    try {
      const raw = window.localStorage.getItem(STORAGE_KEY);
      if (raw) {
        const parsed = JSON.parse(raw) as Partial<PersistedWorkspaceState>;
        if (parsed.activeShipment) {
          setActiveShipmentState(parsed.activeShipment);
          activeShipmentRef.current = parsed.activeShipment;
          activeShipmentIdRef.current = parsed.activeShipment.shipment_id;
        }
        if (Array.isArray(parsed.recentShipments))
          setRecentShipments(parsed.recentShipments);
        if (Array.isArray(parsed.hsCandidates))
          setHsCandidates(parsed.hsCandidates);
        if (Array.isArray(parsed.missingFields))
          setMissingFields(parsed.missingFields);
        if (Array.isArray(parsed.slotQuestions))
          setSlotQuestions(parsed.slotQuestions);
        if (Array.isArray(parsed.requiredFields))
          setRequiredFields(parsed.requiredFields);
        if (parsed.extractionSource)
          setExtractionSource(parsed.extractionSource);
        if (Array.isArray(parsed.extractionConflicts))
          setExtractionConflicts(parsed.extractionConflicts);
        if (Array.isArray(parsed.extractionWarnings))
          setExtractionWarnings(parsed.extractionWarnings);
        if (Array.isArray(parsed.sessionAlerts))
          setSessionAlerts(parsed.sessionAlerts);
        if (parsed.userRole) setUserRole(parsed.userRole);
        if (parsed.draftPrompts && typeof parsed.draftPrompts === "object")
          setDraftPrompts(parsed.draftPrompts);
        if (
          parsed.draftShipmentDates &&
          typeof parsed.draftShipmentDates === "object"
        )
          setDraftShipmentDates(parsed.draftShipmentDates);
      }
    } catch {
      // Ignore malformed localStorage state
    } finally {
      setHydrated(true);
    }
  }, []);

  useEffect(() => {
    if (!hydrated) return;
    try {
      const state: PersistedWorkspaceState = {
        activeShipment,
        recentShipments,
        hsCandidates,
        missingFields,
        slotQuestions,
        requiredFields,
        extractionSource,
        extractionConflicts,
        extractionWarnings,
        sessionAlerts,
        userRole,
        draftPrompts,
        draftShipmentDates,
      };
      window.localStorage.setItem(STORAGE_KEY, JSON.stringify(state));
    } catch {
      // Ignore storage quota errors
    }
  }, [
    hydrated,
    activeShipment,
    recentShipments,
    hsCandidates,
    missingFields,
    slotQuestions,
    requiredFields,
    extractionSource,
    extractionConflicts,
    extractionWarnings,
    sessionAlerts,
    userRole,
    draftPrompts,
    draftShipmentDates,
  ]);

  const refreshHealth = useCallback(async () => {
    setBackendHealth("checking");
    try {
      const res = await api.health();
      setBackendHealth(res.status === "ok" ? "online" : "offline");
    } catch {
      setBackendHealth("offline");
    }
  }, []);

  useEffect(() => {
    void refreshHealth();
  }, [refreshHealth]);

  const login = useCallback(async (username: string, password: string) => {
    const result = await api.login(username, password);
    window.localStorage.setItem("pramaan.auth.token", result.access_token);
    try {
      const verifiedUser = await api.me(result.access_token);
      setAuthUser(verifiedUser);
    } catch (error) {
      window.localStorage.removeItem("pramaan.auth.token");
      setAuthUser(null);
      throw error;
    }
  }, []);

  const logout = useCallback(() => {
    window.localStorage.removeItem("pramaan.auth.token");
    window.localStorage.removeItem("pramaan.auth.user");
    window.localStorage.removeItem(STORAGE_KEY);
    setAuthUser(null);
    selectionRequestRef.current += 1;
    setActiveShipmentState(null);
    activeShipmentRef.current = null;
    activeShipmentIdRef.current = null;
    setRecentShipments([]);
    setHsCandidates([]);
    setMissingFields([]);
    setSlotQuestions([]);
    setRequiredFields([]);
    setWorkflowGate(null);
    setMultiSourceFields({});
    setExtractionSource(null);
    setExtractionConflicts([]);
    setExtractionWarnings([]);
    setDraftPrompts({});
    setDraftShipmentDates({});
  }, []);

  useEffect(() => {
    const token = window.localStorage.getItem("pramaan.auth.token");
    if (!token) {
      window.localStorage.removeItem("pramaan.auth.user");
      setAuthLoading(false);
      return;
    }
    void api
      .me(token)
      .then(setAuthUser)
      .catch(logout)
      .finally(() => setAuthLoading(false));
  }, [logout]);

  const upsertRecentShipment = useCallback((shipment: ShipmentTwin) => {
    setRecentShipments((prev) => {
      const filtered = prev.filter(
        (item) => item.shipment_id !== shipment.shipment_id
      );
      return [shipment, ...filtered].slice(0, 10);
    });
  }, []);

  const ingestShipmentRecord = useCallback(
    (record: ShipmentRecordResponse) => {
      const shipmentChanged =
        activeShipmentIdRef.current !== record.shipment.shipment_id;
      const previous = activeShipmentRef.current;
      const classificationChanged = Boolean(
        previous?.shipment_id === record.shipment.shipment_id &&
        (previous.product_description !== record.shipment.product_description ||
          JSON.stringify(previous.classification_attributes ?? {}) !==
            JSON.stringify(record.shipment.classification_attributes ?? {}))
      );
      setActiveShipmentState(record.shipment);
      activeShipmentRef.current = record.shipment;
      activeShipmentIdRef.current = record.shipment.shipment_id;
      upsertRecentShipment(record.shipment);
      setMissingFields(record.missing_fields);
      setSlotQuestions(record.slot_questions);
      setRequiredFields(record.required_fields);
      setWorkflowGate(record.workflow_gate ?? null);
      setMultiSourceFields(
        record.multi_source_fields ?? record.shipment.multi_source_fields ?? {}
      );
      setExtractionConflicts(record.shipment.extraction_conflicts ?? []);
      setExtractionWarnings(record.shipment.extraction_warnings ?? []);
      if (shipmentChanged || classificationChanged) {
        setHsCandidates([]);
        setExtractionSource(null);
      }
      setShipmentSyncError(null);
    },
    [upsertRecentShipment]
  );

  const setActiveShipment = useCallback(
    (shipment: ShipmentTwin | null) => {
      selectionRequestRef.current += 1;
      setActiveShipmentState(shipment);
      activeShipmentRef.current = shipment;
      activeShipmentIdRef.current = shipment?.shipment_id ?? null;
      setHsCandidates([]);
      setExtractionConflicts([]);
      setExtractionWarnings([]);
      setMissingFields([]);
      setSlotQuestions([]);
      setRequiredFields([]);
      setWorkflowGate(null);
      setMultiSourceFields({});
      setExtractionSource(null);
      setShipmentSyncError(null);
      if (shipment) {
        upsertRecentShipment(shipment);
      }
    },
    [upsertRecentShipment]
  );

  const setPromptDraft = useCallback((shipmentKey: string, value: string) => {
    setDraftPrompts((prev) => {
      if (prev[shipmentKey] === value) return prev;
      return { ...prev, [shipmentKey]: value };
    });
  }, []);

  const setShipmentDateDraft = useCallback(
    (shipmentKey: string, value: string) => {
      setDraftShipmentDates((prev) => {
        if (prev[shipmentKey] === value) return prev;
        return { ...prev, [shipmentKey]: value };
      });
    },
    []
  );

  const clearPromptDraft = useCallback((shipmentKey: string) => {
    setDraftPrompts((prev) => ({ ...prev, [shipmentKey]: "" }));
    setDraftShipmentDates((prev) => ({ ...prev, [shipmentKey]: "" }));
  }, []);

  const ingestIntakeResult = useCallback(
    (res: IntakeResponse) => {
      selectionRequestRef.current += 1;
      setActiveShipmentState(res.shipment);
      activeShipmentRef.current = res.shipment;
      activeShipmentIdRef.current = res.shipment.shipment_id;
      upsertRecentShipment(res.shipment);
      setHsCandidates(res.hs_candidates);
      setMissingFields(res.missing_fields);
      setSlotQuestions(res.slot_questions);
      setRequiredFields(res.required_fields);
      setWorkflowGate(res.workflow_gate ?? null);
      setMultiSourceFields(
        res.multi_source_fields ?? res.shipment.multi_source_fields ?? {}
      );
      setExtractionSource(res.extraction_source);
      setExtractionConflicts(res.extraction_conflicts ?? []);
      setExtractionWarnings(res.extraction_warnings ?? []);
      setDraftPrompts((prev) => {
        const preservedText =
          res.shipment.original_input_text ??
          prev.__new__ ??
          "";
        const next = {
          ...prev,
          [res.shipment.shipment_id]: preservedText,
        };
        delete next.__new__;
        return next;
      });
      setDraftShipmentDates((prev) => {
        const preservedDate =
          res.shipment.shipment_date ?? prev.__new__ ?? "";
        const next = {
          ...prev,
          [res.shipment.shipment_id]: preservedDate,
        };
        delete next.__new__;
        return next;
      });
      setShipmentSyncError(null);
    },
    [upsertRecentShipment]
  );

  const updateActiveShipmentFields = useCallback(
    async (patch: ShipmentUpdate) => {
      if (!activeShipment) {
        throw new Error("No active shipment is available to update.");
      }
      const record = await api.updateOwnedShipment(
        activeShipment.shipment_id,
        patch
      );
      if (activeShipmentIdRef.current === activeShipment.shipment_id) {
        ingestShipmentRecord(record);
      } else {
        upsertRecentShipment(record.shipment);
      }
    },
    [activeShipment, ingestShipmentRecord, upsertRecentShipment]
  );

  const confirmInferredOriginCountry = useCallback(async () => {
    if (!activeShipment) {
      throw new Error("No active shipment is available to confirm.");
    }
    const record = await api.confirmOriginCountry(activeShipment.shipment_id);
    if (activeShipmentIdRef.current === activeShipment.shipment_id) {
      ingestShipmentRecord(record);
    } else {
      upsertRecentShipment(record.shipment);
    }
  }, [activeShipment, ingestShipmentRecord, upsertRecentShipment]);

  const removeActiveShipmentDocument = useCallback(
    async (documentId: string): Promise<ShipmentRecordResponse> => {
      if (!activeShipment) {
        throw new Error("No active shipment is available.");
      }
      const targetShipmentId = activeShipment.shipment_id;
      const record = await api.removeShipmentDocument(
        targetShipmentId,
        documentId
      );
      if (activeShipmentIdRef.current === targetShipmentId) {
        ingestShipmentRecord(record);
      } else {
        upsertRecentShipment(record.shipment);
      }
      return record;
    },
    [activeShipment, ingestShipmentRecord, upsertRecentShipment]
  );

  const replaceActiveShipmentDocument = useCallback(
    async (params: {
      replaceDocumentId?: string;
      commercialInvoice?: File;
      packingList?: File;
      buyerPo?: File;
      supplierInvoice?: File;
      productionTechnicalSpecification?: File;
      manufacturerDeclaration?: File;
      billOfLading?: File;
      countryOfOriginMarkingEvidence?: File;
    }): Promise<ShipmentRecordResponse> => {
      if (!activeShipment) {
        throw new Error("No active shipment is available.");
      }
      const targetShipmentId = activeShipment.shipment_id;
      const record = await api.addShipmentDocuments(targetShipmentId, {
        replaceExisting: true,
        replaceDocumentId: params.replaceDocumentId,
        commercialInvoice: params.commercialInvoice,
        packingList: params.packingList,
        buyerPo: params.buyerPo,
        supplierInvoice: params.supplierInvoice,
        productionTechnicalSpecification:
          params.productionTechnicalSpecification,
        manufacturerDeclaration: params.manufacturerDeclaration,
        billOfLading: params.billOfLading,
        countryOfOriginMarkingEvidence:
          params.countryOfOriginMarkingEvidence,
      });
      if (activeShipmentIdRef.current === targetShipmentId) {
        ingestShipmentRecord(record);
      } else {
        upsertRecentShipment(record.shipment);
      }
      return record;
    },
    [activeShipment, ingestShipmentRecord, upsertRecentShipment]
  );

  const refreshActiveShipment = useCallback(async (): Promise<ShipmentRecordResponse | null> => {
    const targetId = activeShipmentIdRef.current;
    if (!targetId) return null;
    const record = await api.getOwnedShipment(targetId);
    if (activeShipmentIdRef.current === targetId) {
      ingestShipmentRecord(record);
    }
    return record;
  }, [ingestShipmentRecord]);

  const refreshOwnedShipments = useCallback(async () => {
    const selectionRequest = selectionRequestRef.current;
    const records = await api.listOwnedShipments();
    if (selectionRequest !== selectionRequestRef.current) return;
    const preferredId = activeShipmentIdRef.current;
    const selected = preferredId
      ? records.find((record) => record.shipment.shipment_id === preferredId)
      : undefined;
    setRecentShipments(records.map((record) => record.shipment));
    if (selected) {
      ingestShipmentRecord(selected);
    } else {
      setActiveShipmentState(null);
      activeShipmentRef.current = null;
      activeShipmentIdRef.current = null;
      setMissingFields([]);
      setSlotQuestions([]);
      setRequiredFields([]);
      setExtractionConflicts([]);
      setExtractionWarnings([]);
      setShipmentSyncError(null);
    }
  }, [ingestShipmentRecord]);

  const addSessionAlert = useCallback((alert: RuleSimulateResponse) => {
    setSessionAlerts((prev) => [alert, ...prev].slice(0, 20));
  }, []);

  const selectShipmentById = useCallback(
    (shipmentId: string) => {
      const selectionRequest = ++selectionRequestRef.current;
      void api
        .getOwnedShipment(shipmentId)
        .then((record) => {
          if (selectionRequest === selectionRequestRef.current) {
            ingestShipmentRecord(record);
          }
        })
        .catch((error: unknown) => {
          if (selectionRequest === selectionRequestRef.current) {
            setShipmentSyncError(
              error instanceof Error
                ? error.message
                : "Could not load the saved shipment."
            );
          }
        });
    },
    [ingestShipmentRecord]
  );

  const clearWorkspaceSession = useCallback(() => {
    selectionRequestRef.current += 1;
    setActiveShipmentState(null);
    activeShipmentRef.current = null;
    activeShipmentIdRef.current = null;
    setHsCandidates([]);
    setMissingFields([]);
    setSlotQuestions([]);
    setRequiredFields([]);
    setWorkflowGate(null);
    setMultiSourceFields({});
    setExtractionSource(null);
    setExtractionConflicts([]);
    setExtractionWarnings([]);
    setDraftPrompts((prev) => ({ ...prev, __new__: "" }));
    setDraftShipmentDates((prev) => ({ ...prev, __new__: "" }));
  }, []);

  const value = useMemo<ShipmentContextValue>(
    () => ({
      activeShipment,
      recentShipments,
      hsCandidates,
      missingFields,
      slotQuestions,
      requiredFields,
      workflowGate,
      multiSourceFields,
      extractionSource,
      extractionConflicts,
      extractionWarnings,
      sessionAlerts,
      userRole,
      backendHealth,
      shipmentSyncError,
      draftPrompts,
      draftShipmentDates,
      setPromptDraft,
      setShipmentDateDraft,
      clearPromptDraft,
      removeActiveShipmentDocument,
      replaceActiveShipmentDocument,
      refreshActiveShipment,
      authUser,
      authLoading,
      hydrated,
      login,
      logout,
      setUserRole,
      setActiveShipment,
      ingestIntakeResult,
      ingestShipmentRecord,
      updateActiveShipmentFields,
      confirmInferredOriginCountry,
      refreshOwnedShipments,
      setHsCandidates,
      addSessionAlert,
      selectShipmentById,
      clearWorkspaceSession,
      refreshHealth,
    }),
    [
      activeShipment,
      recentShipments,
      hsCandidates,
      missingFields,
      slotQuestions,
      requiredFields,
      workflowGate,
      multiSourceFields,
      extractionSource,
      extractionConflicts,
      extractionWarnings,
      sessionAlerts,
      userRole,
      backendHealth,
      shipmentSyncError,
      draftPrompts,
      draftShipmentDates,
      setPromptDraft,
      setShipmentDateDraft,
      clearPromptDraft,
      removeActiveShipmentDocument,
      replaceActiveShipmentDocument,
      refreshActiveShipment,
      authUser,
      authLoading,
      hydrated,
      login,
      logout,
      setActiveShipment,
      ingestIntakeResult,
      ingestShipmentRecord,
      updateActiveShipmentFields,
      confirmInferredOriginCountry,
      refreshOwnedShipments,
      addSessionAlert,
      selectShipmentById,
      clearWorkspaceSession,
      refreshHealth,
    ]
  );

  useEffect(() => {
    if (!authUser || !hydrated) return;
    setShipmentSyncError(null);
    void refreshOwnedShipments().catch((error: unknown) => {
      setShipmentSyncError(
        error instanceof Error
          ? error.message
          : "Could not refresh saved shipments from the backend."
      );
    });
  }, [authUser, hydrated, refreshOwnedShipments]);

  return (
    <ShipmentContext.Provider value={value}>
      {children}
    </ShipmentContext.Provider>
  );
}

export function useShipmentContext(): ShipmentContextValue {
  const ctx = useContext(ShipmentContext);
  if (!ctx) {
    throw new Error(
      "useShipmentContext must be used inside a ShipmentProvider"
    );
  }
  return ctx;
}
