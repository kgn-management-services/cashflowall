// src/context/GlobalStateContext.jsx
import React, {
  useState,
  useEffect,
  useContext,
  createContext,
  useCallback,
  useMemo,
  useRef,
} from "react";
import { useAuth } from "./AuthContext.jsx";
import api from "../services/api.js";

const GlobalStateContext = createContext(null);
const MARKET_KEY = "selected_market_id";

const GLOBAL_ACCESS_ROLES = new Set([
  "admin",
  "super_admin",
  "expense_commission_manager",
  "payroll_manager",
]);

export function GlobalStateProvider({ children }) {
  const { user, isAuthenticated } = useAuth();
  const role = user?.role;

  const isAdmin = role === "admin" || role === "super_admin";
  const hasGlobalAccess = GLOBAL_ACCESS_ROLES.has(role);

  const [markets, setMarkets] = useState([]);
  const [selectedMarket, setSelectedMarket] = useState(() => {
    const saved = localStorage.getItem(MARKET_KEY);
    const parsed = parseInt(saved, 10);
    return Number.isInteger(parsed) && parsed > 0 ? parsed : "";
  });

  const [pendingApprovalsCount, setPendingApprovalsCount] = useState(0);
  const [pendingPayrollCount, setPendingPayrollCount] = useState(0);
  const [pendingCommissionCount, setPendingCommissionCount] = useState(0);

  const selectedMarketRef = useRef(selectedMarket);
  selectedMarketRef.current = selectedMarket;

  const badgeSeqRef = useRef(0);

  const handleSetSelectedMarket = useCallback((marketId) => {
    const parsedId = marketId ? parseInt(marketId, 10) : "";
    const validId = Number.isInteger(parsedId) && parsedId > 0 ? parsedId : "";
    setSelectedMarket(validId);

    if (validId) {
      localStorage.setItem(MARKET_KEY, String(validId));
    } else {
      localStorage.removeItem(MARKET_KEY);
    }
  }, []);

  const fetchMarkets = useCallback(async () => {
    if (!isAuthenticated) return;
    try {
      const data = await api.getMarkets();
      const availableMarkets = Array.isArray(data) ? data : data?.data || [];
      setMarkets(availableMarkets);

      const currentMarket = selectedMarketRef.current;
      const isCurrentValid = availableMarkets.some(
        (m) => String(m.id) === String(currentMarket),
      );

      if (currentMarket && !isCurrentValid) {
        if (!hasGlobalAccess && availableMarkets.length > 0) {
          handleSetSelectedMarket(availableMarkets[0].id);
        } else {
          handleSetSelectedMarket("");
        }
      } else if (!currentMarket && availableMarkets.length > 0) {
        if (!hasGlobalAccess || availableMarkets.length === 1) {
          handleSetSelectedMarket(availableMarkets[0].id);
        }
      }
    } catch (err) {
      console.error("Failed to fetch markets:", err);
    }
  }, [isAuthenticated, hasGlobalAccess, handleSetSelectedMarket]);

  const refreshPendingBadge = useCallback(async () => {
    if (!isAuthenticated) return;
    const seq = ++badgeSeqRef.current;
    try {
      const res = await api.getPendingCounts({
        market_id: selectedMarket || undefined,
      });
      if (seq !== badgeSeqRef.current) return;

      const payload = res?.data ? res.data : res;
      setPendingApprovalsCount(Number(payload?.expenses) || 0);
      setPendingPayrollCount(Number(payload?.payroll) || 0);
      setPendingCommissionCount(Number(payload?.commission) || 0);
    } catch (err) {
      if (seq === badgeSeqRef.current) {
        console.error("Failed to refresh pending badges:", err);
      }
    }
  }, [isAuthenticated, selectedMarket]);

  // Fetch markets on login / user switch, and clear state on logout
  useEffect(() => {
    if (!isAuthenticated) {
      setMarkets([]);
      setPendingApprovalsCount(0);
      setPendingPayrollCount(0);
      setPendingCommissionCount(0);
      return;
    }
    fetchMarkets();
  }, [isAuthenticated, user?.id, fetchMarkets]);

  // Refresh pending counts whenever auth or selected market changes
  useEffect(() => {
    if (isAuthenticated) {
      refreshPendingBadge();
    }
  }, [isAuthenticated, refreshPendingBadge]);

  const value = useMemo(
    () => ({
      markets,
      selectedMarket,
      setSelectedMarket: handleSetSelectedMarket,
      refreshMarkets: fetchMarkets,
      pendingApprovalsCount,
      pendingPayrollCount,
      pendingCommissionCount,
      refreshPendingBadge,
      hasGlobalAccess,
      isAdmin,
    }),
    [
      markets,
      selectedMarket,
      handleSetSelectedMarket,
      fetchMarkets,
      pendingApprovalsCount,
      pendingPayrollCount,
      pendingCommissionCount,
      refreshPendingBadge,
      hasGlobalAccess,
      isAdmin,
    ],
  );

  return (
    <GlobalStateContext.Provider value={value}>
      {children}
    </GlobalStateContext.Provider>
  );
}

export const useGlobalState = () => {
  const context = useContext(GlobalStateContext);
  if (!context) {
    throw new Error("useGlobalState must be used within a GlobalStateProvider");
  }
  return context;
};
