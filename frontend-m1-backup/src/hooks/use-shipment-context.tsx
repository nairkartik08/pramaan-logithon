"use client";

import React, {
  createContext,
  useCallback,
  useContext,
  useEffect,
  useMemo,
  useState,
} from "react";

import { api } from "@/lib/api";
import type {
  HSCandidate,
  IntakeResponse,
  RuleSimulateResponse,
  ShipmentTwin,
  UserRole,
} from "@/types/pramaan";

interface ShipmentContextValue {
  activeShipment: ShipmentTwin | null;
  recentShipments: ShipmentTwin[];
  hsCandidates: HSCandidate[];
  missingFields: string[];
  slotQuestions: string[];
  extractionSource: string | null;
  sessionAlerts: RuleSimulateResponse[];
  userRole: UserRole;
  backendHealth: "checking" | "online" | "offline";
  setUserRole: (role: UserRole) => void;
  setActiveShipment: (shipment: ShipmentTwin | null) => void;
  ingestIntakeResult: (res: IntakeResponse) => void;
  updateActiveShipmentFields: (patch: Partial<ShipmentTwin>) => void;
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
  extractionSource: string | null;
  sessionAlerts: RuleSimulateResponse[];
  userRole: UserRole;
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
  const [extractionSource, setExtractionSource] = useState<string | null>(null);
  const [sessionAlerts, setSessionAlerts] = useState<RuleSimulateResponse[]>(
    []
  );
  const [userRole, setUserRole] = useState<UserRole>("MSME Exporter");
  const [backendHealth, setBackendHealth] = useState<
    "checking" | "online" | "offline"
  >("checking");
  const [hydrated, setHydrated] = useState(false);

  // Hydrate client session state after mount to avoid SSR hydration mismatch
  useEffect(() => {
    try {
      const raw = window.localStorage.getItem(STORAGE_KEY);
      if (raw) {
        const parsed = JSON.parse(raw) as Partial<PersistedWorkspaceState>;
        if (parsed.activeShipment) setActiveShipmentState(parsed.activeShipment);
        if (Array.isArray(parsed.recentShipments))
          setRecentShipments(parsed.recentShipments);
        if (Array.isArray(parsed.hsCandidates))
          setHsCandidates(parsed.hsCandidates);
        if (Array.isArray(parsed.missingFields))
          setMissingFields(parsed.missingFields);
        if (Array.isArray(parsed.slotQuestions))
          setSlotQuestions(parsed.slotQuestions);
        if (parsed.extractionSource)
          setExtractionSource(parsed.extractionSource);
        if (Array.isArray(parsed.sessionAlerts))
          setSessionAlerts(parsed.sessionAlerts);
        if (parsed.userRole) setUserRole(parsed.userRole);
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
        extractionSource,
        sessionAlerts,
        userRole,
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
    extractionSource,
    sessionAlerts,
    userRole,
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

  const upsertRecentShipment = useCallback((shipment: ShipmentTwin) => {
    setRecentShipments((prev) => {
      const filtered = prev.filter(
        (item) => item.shipment_id !== shipment.shipment_id
      );
      return [shipment, ...filtered].slice(0, 10);
    });
  }, []);

  const setActiveShipment = useCallback(
    (shipment: ShipmentTwin | null) => {
      setActiveShipmentState(shipment);
      if (shipment) {
        upsertRecentShipment(shipment);
      }
    },
    [upsertRecentShipment]
  );

  const ingestIntakeResult = useCallback(
    (res: IntakeResponse) => {
      setActiveShipmentState(res.shipment);
      upsertRecentShipment(res.shipment);
      setHsCandidates(res.hs_candidates);
      setMissingFields(res.missing_fields);
      setSlotQuestions(res.slot_questions);
      setExtractionSource(res.extraction_source);
    },
    [upsertRecentShipment]
  );

  const updateActiveShipmentFields = useCallback(
    (patch: Partial<ShipmentTwin>) => {
      setActiveShipmentState((prev) => {
        if (!prev) return prev;
        const next: ShipmentTwin = { ...prev, ...patch };
        upsertRecentShipment(next);
        const mandatoryKeys: Array<keyof ShipmentTwin> = [
          "exporter_type",
          "iec_code",
          "gst_route",
          "input_sourcing",
        ];
        setMissingFields(
          mandatoryKeys.filter((k) => !next[k]) as string[]
        );
        return next;
      });
    },
    [upsertRecentShipment]
  );

  const addSessionAlert = useCallback((alert: RuleSimulateResponse) => {
    setSessionAlerts((prev) => [alert, ...prev].slice(0, 20));
  }, []);

  const selectShipmentById = useCallback(
    (shipmentId: string) => {
      const found = recentShipments.find((s) => s.shipment_id === shipmentId);
      if (found) {
        setActiveShipmentState(found);
      }
    },
    [recentShipments]
  );

  const clearWorkspaceSession = useCallback(() => {
    setActiveShipmentState(null);
    setHsCandidates([]);
    setMissingFields([]);
    setSlotQuestions([]);
    setExtractionSource(null);
  }, []);

  const value = useMemo<ShipmentContextValue>(
    () => ({
      activeShipment,
      recentShipments,
      hsCandidates,
      missingFields,
      slotQuestions,
      extractionSource,
      sessionAlerts,
      userRole,
      backendHealth,
      setUserRole,
      setActiveShipment,
      ingestIntakeResult,
      updateActiveShipmentFields,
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
      extractionSource,
      sessionAlerts,
      userRole,
      backendHealth,
      setActiveShipment,
      ingestIntakeResult,
      updateActiveShipmentFields,
      addSessionAlert,
      selectShipmentById,
      clearWorkspaceSession,
      refreshHealth,
    ]
  );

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
