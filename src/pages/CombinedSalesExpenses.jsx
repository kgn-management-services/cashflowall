// src/pages/CombinedSalesExpenses.jsx
import React, {
  useState,
  useEffect,
  useCallback,
  useMemo,
  useRef,
} from "react";
import toast from "react-hot-toast";
import { useGlobalState } from "../context/GlobalStateContext.jsx";
import api from "../services/api.js";
import { fmt2, downloadCSV } from "../utils/utils.js";
import FinancialCards from "../components/FinancialCards.jsx";
import SpecificDayFilter from "../components/SpecificDayFilter.jsx";
import DepositDayDetailDrawer from "../components/DepositDayDetailDrawer.jsx";
import CashInHandDayDetailDrawer from "../components/CashInHandDayDetailDrawer.jsx";
import DepositExpenseModal from "../components/DepositExpenseModal.jsx";
import ChargebackEntryModal from "../components/ChargebackEntryModal.jsx";
import BookClosedPopup from "../components/BookClosedPopup.jsx";

const ROWS_PER_PAGE = 25;
const SEARCH_DEBOUNCE_MS = 350;
const STORAGE_KEY = "cashflow_combined_tracker_filters";

const MONTH_OPTIONS = [
  { v: 1, label: "Jan" },
  { v: 2, label: "Feb" },
  { v: 3, label: "Mar" },
  { v: 4, label: "Apr" },
  { v: 5, label: "May" },
  { v: 6, label: "Jun" },
  { v: 7, label: "Jul" },
  { v: 8, label: "Aug" },
  { v: 9, label: "Sep" },
  { v: 10, label: "Oct" },
  { v: 11, label: "Nov" },
  { v: 12, label: "Dec" },
];

function getCurrentYearMonth() {
  const d = new Date();
  return { y: d.getFullYear(), m: d.getMonth() + 1 };
}

function pad2(n) {
  return String(n).padStart(2, "0");
}

function daysInMonth(year, month) {
  return new Date(year, month, 0).getDate();
}

function diffClass(val) {
  const n = Number(val) || 0;
  if (Math.abs(n) < 0.005) return "text-slate-500";
  return n < 0 ? "text-rose-600" : "text-emerald-600";
}

function csvCell(value) {
  const str = value === null || value === undefined ? "" : String(value);
  const safe = /^[=+\-@\t\r]/.test(str) ? `'${str}` : str;
  if (/[",\n\r]/.test(safe)) {
    return `"${safe.replace(/"/g, '""')}"`;
  }
  return safe;
}

function loadSavedTrackerState(curY, curM, selectedStore) {
  const defaults = {
    activeView: "deposits",
    searchInput: "",
    filters: {
      year: curY,
      month: curM,
      storeId: selectedStore ? String(selectedStore) : "",
      specificDates: [],
      page: 1,
    },
  };
  try {
    const raw = sessionStorage.getItem(STORAGE_KEY);
    if (!raw) return defaults;
    const saved = JSON.parse(raw);
    return {
      activeView:
        saved.activeView === "cash_in_hand" ? "cash_in_hand" : "deposits",
      searchInput:
        typeof saved.searchInput === "string" ? saved.searchInput : "",
      filters: {
        year: Number(saved.filters?.year) || curY,
        month: Number(saved.filters?.month) || curM,
        storeId: saved.filters?.storeId
          ? String(saved.filters.storeId)
          : defaults.filters.storeId,
        specificDates: Array.isArray(saved.filters?.specificDates)
          ? saved.filters.specificDates
          : [],
        page: Math.max(1, Number(saved.filters?.page) || 1),
      },
    };
  } catch {
    return defaults;
  }
}

function DepositsTableSkeleton() {
  return (
    <>
      {Array.from({ length: 8 }).map((_, i) => (
        <tr key={i} className="animate-pulse">
          <td className="px-3 py-3 sticky left-0 bg-white border-r">
            <div className="h-3.5 w-20 bg-slate-200 rounded" />
          </td>
          <td className="px-3 py-3 sticky left-[104px] bg-white border-r">
            <div className="h-3.5 w-28 bg-slate-200 rounded mb-1" />
            <div className="h-2.5 w-16 bg-slate-100 rounded" />
          </td>
          {Array.from({ length: 16 }).map((__, j) => (
            <td key={j} className="px-3 py-3 text-right">
              <div className="h-3.5 w-14 bg-slate-200 rounded ml-auto" />
            </td>
          ))}
        </tr>
      ))}
    </>
  );
}

function CashInHandSkeleton() {
  return (
    <div className="space-y-6">
      {Array.from({ length: 2 }).map((_, idx) => (
        <div
          key={idx}
          className="bg-white rounded-xl border border-slate-200 overflow-hidden animate-pulse"
        >
          <div className="px-5 py-4 bg-slate-800 flex justify-between items-center">
            <div className="h-4 w-36 bg-slate-600 rounded" />
            <div className="flex gap-3">
              <div className="h-6 w-32 bg-slate-700 rounded-full" />
              <div className="h-6 w-40 bg-slate-700 rounded-full" />
            </div>
          </div>
          <div className="p-4 space-y-3">
            {Array.from({ length: 4 }).map((__, rowIdx) => (
              <div key={rowIdx} className="grid grid-cols-7 gap-4">
                {Array.from({ length: 7 }).map((___, colIdx) => (
                  <div key={colIdx} className="h-4 bg-slate-200 rounded" />
                ))}
              </div>
            ))}
          </div>
        </div>
      ))}
    </div>
  );
}

export default function CombinedSalesExpenses({ onNavigate }) {
  const { selectedMarket, selectedStore, markets } = useGlobalState();
  const { y: curY, m: curM } = useMemo(getCurrentYearMonth, []);

  const currentMarketObj = useMemo(
    () => (markets || []).find((m) => String(m.id) === String(selectedMarket)),
    [markets, selectedMarket],
  );
  const displayMarketName = currentMarketObj
    ? currentMarketObj.name
    : "All Markets";

  const initialSaved = useMemo(
    () => loadSavedTrackerState(curY, curM, selectedStore),
    // eslint-disable-next-line react-hooks/exhaustive-deps
    [],
  );

  const [activeView, setActiveView] = useState(initialSaved.activeView);
  const [filters, setFilters] = useState(initialSaved.filters);
  const [searchInput, setSearchInput] = useState(initialSaved.searchInput);
  const [debouncedSearch, setDebouncedSearch] = useState(
    initialSaved.searchInput.trim(),
  );

  const [availableStores, setAvailableStores] = useState([]);
  const [availableDatesInMonth, setAvailableDatesInMonth] = useState([]);

  const [rows, setRows] = useState([]);
  const [cashInHandMarkets, setCashInHandMarkets] = useState([]);
  const [totals, setTotals] = useState({});
  const [pagination, setPagination] = useState({
    total: 0,
    page: initialSaved.filters.page,
    limit: ROWS_PER_PAGE,
    totalPages: 1,
  });
  const [isLoading, setIsLoading] = useState(true);
  const [errorMsg, setErrorMsg] = useState("");

  // Drill-down detail drawers
  const [depositDrawer, setDepositDrawer] = useState(null);
  const [cashInHandDrawer, setCashInHandDrawer] = useState(null);

  // Action modals (+ Deposit Expense & + Chargeback)
  const [depositExpModal, setDepositExpModal] = useState(null);
  const [cbModalData, setCbModalData] = useState(null);
  const [cbStores, setCbStores] = useState([]);
  const [showClosedPopup, setShowClosedPopup] = useState(false);

  const fetchSeqRef = useRef(0);
  const prevMarketRef = useRef(selectedMarket);
  const prevStoreRef = useRef(selectedStore);

  // Persist active tab, search, and filters across reloads
  useEffect(() => {
    try {
      sessionStorage.setItem(
        STORAGE_KEY,
        JSON.stringify({ activeView, searchInput, filters }),
      );
    } catch {
      // Ignore storage quota errors
    }
  }, [activeView, searchInput, filters]);

  const updateFilters = useCallback((patch) => {
    setFilters((prev) => {
      const next = { ...prev, ...patch };
      if (!Object.prototype.hasOwnProperty.call(patch, "page")) {
        next.page = 1;
      }
      if (
        (patch.year !== undefined && patch.year !== prev.year) ||
        (patch.month !== undefined && patch.month !== prev.month)
      ) {
        next.specificDates = [];
      }
      return next;
    });
  }, []);

  useEffect(() => {
    const timer = setTimeout(() => {
      const trimmed = searchInput.trim();
      setDebouncedSearch((prev) => {
        if (prev !== trimmed) {
          setFilters((f) => (f.page === 1 ? f : { ...f, page: 1 }));
        }
        return trimmed;
      });
    }, SEARCH_DEBOUNCE_MS);
    return () => clearTimeout(timer);
  }, [searchInput]);

  // Only reset storeId/page when global market or store actually changes (not on reload)
  useEffect(() => {
    let active = true;

    const marketChanged = prevMarketRef.current !== selectedMarket;
    const storeChanged = prevStoreRef.current !== selectedStore;
    prevMarketRef.current = selectedMarket;
    prevStoreRef.current = selectedStore;

    if (marketChanged || storeChanged) {
      setFilters((prev) => ({
        ...prev,
        storeId: selectedStore ? String(selectedStore) : "",
        page: 1,
      }));
    }

    if (!selectedMarket) {
      setAvailableStores([]);
      return () => {
        active = false;
      };
    }

    api
      .getStores(selectedMarket)
      .then((res) => {
        if (!active) return;
        setAvailableStores(Array.isArray(res) ? res : res?.data || []);
      })
      .catch(() => {
        if (active) setAvailableStores([]);
      });

    return () => {
      active = false;
    };
  }, [selectedMarket, selectedStore]);

  // Load stores for Chargeback modal when opened on a row from another market
  useEffect(() => {
    let active = true;
    const targetMarketId = cbModalData?.market_id || selectedMarket;
    if (!cbModalData || !targetMarketId) {
      setCbStores([]);
      return;
    }
    if (
      String(targetMarketId) === String(selectedMarket) &&
      availableStores.length
    ) {
      setCbStores(availableStores);
      return;
    }
    api
      .getStores(targetMarketId)
      .then((res) => {
        if (active) setCbStores(Array.isArray(res) ? res : res?.data || []);
      })
      .catch(() => {
        if (active) setCbStores([]);
      });
    return () => {
      active = false;
    };
  }, [cbModalData, selectedMarket, availableStores]);

  const { fromDate, toDate } = useMemo(() => {
    const d = daysInMonth(filters.year, filters.month);
    return {
      fromDate: `${filters.year}-${pad2(filters.month)}-01`,
      toDate: `${filters.year}-${pad2(filters.month)}-${pad2(d)}`,
    };
  }, [filters.year, filters.month]);

  const fetchData = useCallback(async () => {
    const seq = ++fetchSeqRef.current;
    setIsLoading(true);
    setErrorMsg("");

    try {
      const hasSpecificDates = filters.specificDates.length > 0;
      const payload = {
        market_id: selectedMarket ? parseInt(selectedMarket, 10) : undefined,
        store_id:
          activeView === "deposits" && filters.storeId
            ? parseInt(filters.storeId, 10)
            : undefined,
        date_from: hasSpecificDates ? undefined : fromDate,
        date_to: hasSpecificDates ? undefined : toDate,
        specific_dates: hasSpecificDates
          ? filters.specificDates.join(",")
          : undefined,
        search: debouncedSearch || undefined,
        page: filters.page,
        limit: ROWS_PER_PAGE,
      };

      const data = await api.getDashboard(payload);
      if (seq !== fetchSeqRef.current) return;

      setRows(data.data || []);
      setCashInHandMarkets(data.cashInHandMarkets || []);
      setTotals(data.summary?.totals || {});
      setPagination({
        total: data.pagination?.total ?? 0,
        page: data.pagination?.page ?? filters.page,
        limit: data.pagination?.limit ?? ROWS_PER_PAGE,
        totalPages: Math.max(data.pagination?.totalPages ?? 1, 1),
      });

      if (!hasSpecificDates) {
        setAvailableDatesInMonth(data.summary?.availableDates || []);
      }
    } catch (err) {
      if (seq !== fetchSeqRef.current) return;
      const msg =
        err?.response?.data?.message ||
        err?.message ||
        "Could not load cash tracker data.";
      setErrorMsg(msg);
      toast.error(msg);
    } finally {
      if (seq === fetchSeqRef.current) {
        setIsLoading(false);
      }
    }
  }, [
    selectedMarket,
    activeView,
    filters.storeId,
    filters.specificDates,
    filters.page,
    fromDate,
    toDate,
    debouncedSearch,
  ]);

  useEffect(() => {
    fetchData();
  }, [fetchData]);

  const hasActiveFilters = Boolean(
    searchInput.trim() || filters.storeId || filters.specificDates.length > 0,
  );

  const handleClearFilters = () => {
    setSearchInput("");
    setDebouncedSearch("");
    setFilters((prev) => ({
      ...prev,
      storeId: "",
      specificDates: [],
      page: 1,
    }));
  };

  const handleExport = () => {
    if (activeView === "deposits") {
      if (!rows.length) {
        toast.error("No deposit records to export on this page.");
        return;
      }

      const headers = [
        "Date",
        "Market",
        "Store",
        "Pickup",
        "Cash POS",
        "Cash in Bank",
        "Cash Difference",
        "Card POS",
        "Card Bank",
        "Card Difference",
        "Actual POS Diff",
        "Adjustment",
        "Deposit Expense",
        "Chargebacks",
        "Final POS Variance",
        "QPay Amount",
        "QPay Debit",
        "QPay Difference",
      ];

      const lines = [headers.map(csvCell).join(",")];
      rows.forEach((r) => {
        lines.push(
          [
            r.date,
            r.market || "",
            r.store || "",
            r.pickup,
            r.pos_cash,
            r.pos_cashinbank,
            r.cash_diff,
            r.pos_debit,
            r.pos_debitinbank,
            r.card_diff,
            r.actual_pos_diff,
            r.adjustment_amount,
            r.deposit_expense || 0,
            r.chargebacks,
            r.final_pos_variance,
            r.qpay_payment,
            r.qpay_inbank,
            r.qpay_diff,
          ]
            .map(csvCell)
            .join(","),
        );
      });

      downloadCSV(
        `deposits_p${filters.page}_${filters.year}_${pad2(filters.month)}.csv`,
        lines.join("\n"),
      );
      toast.success(`Exported ${rows.length} deposit rows.`);
    } else {
      if (!cashInHandMarkets.length) {
        toast.error("No cash-in-hand ledger data to export.");
        return;
      }

      const headers = [
        "Market",
        "Opening Bal",
        "Date",
        "Pickup + Opening Bal",
        "Store Expenses",
        "Payroll",
        "Commission",
        "Total Expenses",
        "Cash In Hand",
      ];

      const lines = [headers.map(csvCell).join(",")];
      cashInHandMarkets.forEach((m) => {
        if (m.rows.length === 0) {
          lines.push(
            [
              m.market,
              m.opening_balance,
              "Carried Forward",
              m.opening_balance,
              0,
              0,
              0,
              0,
              m.totals.closing_cash_in_hand,
            ]
              .map(csvCell)
              .join(","),
          );
          return;
        }

        m.rows.forEach((r) => {
          lines.push(
            [
              m.market,
              m.opening_balance,
              r.date,
              r.pickup_plus_opening,
              r.store_expenses,
              r.payroll,
              r.commission,
              r.total_expenses,
              r.cash_in_hand,
            ]
              .map(csvCell)
              .join(","),
          );
        });
      });

      downloadCSV(
        `cash_in_hand_${filters.year}_${pad2(filters.month)}.csv`,
        lines.join("\n"),
      );
      toast.success("Exported market cash-in-hand ledger.");
    }
  };

  const yearOptions = useMemo(
    () => Array.from({ length: 6 }, (_, i) => curY - 4 + i),
    [curY],
  );

  const rangeStart =
    pagination.total === 0 ? 0 : (pagination.page - 1) * pagination.limit + 1;
  const rangeEnd = Math.min(
    pagination.page * pagination.limit,
    pagination.total,
  );

  return (
    <section className="p-4 sm:p-6 space-y-6 max-w-[1600px] mx-auto relative">
      {/* FINANCIAL SUMMARY CARDS */}
      <FinancialCards
        sales={totals.sales_total || 0}
        bank={totals.cash_in_bank || 0}
        pickup={totals.pickup || 0}
        expenses={totals.expense_total || 0}
        storeExpenses={totals.expense_other || 0}
        payroll={totals.expense_payroll || 0}
        commission={totals.expense_commission || 0}
        openingBalance={totals.opening_balance || 0}
        variance={totals.final_pos_variance || 0}
        loading={isLoading}
        onNavigate={onNavigate}
      />

      {/* FILTERS + VIEW TOGGLE */}
      <div className="bg-white rounded-xl shadow-sm border border-slate-200 p-4">
        <div className="mb-4 flex flex-col lg:flex-row gap-4 items-center justify-between border-b border-slate-100 pb-4">
          <div className="inline-flex rounded-xl bg-slate-100 p-1 border border-slate-200 w-full lg:w-auto">
            <button
              type="button"
              onClick={() => {
                setActiveView("deposits");
                updateFilters({ page: 1 });
              }}
              className={`flex-1 lg:flex-none px-5 py-2 rounded-lg text-xs font-extrabold uppercase tracking-wider transition-all ${
                activeView === "deposits"
                  ? "bg-indigo-600 text-white shadow-sm"
                  : "text-slate-600 hover:text-slate-900"
              }`}
            >
              Deposits (Store-wise)
            </button>
            <button
              type="button"
              onClick={() => setActiveView("cash_in_hand")}
              className={`flex-1 lg:flex-none px-5 py-2 rounded-lg text-xs font-extrabold uppercase tracking-wider transition-all ${
                activeView === "cash_in_hand"
                  ? "bg-indigo-600 text-white shadow-sm"
                  : "text-slate-600 hover:text-slate-900"
              }`}
            >
              Cash In Hand (Market-wise)
            </button>
          </div>

          <div className="flex flex-col sm:flex-row gap-2.5 w-full lg:w-auto items-center">
            <input
              type="text"
              placeholder="Search market or store..."
              value={searchInput}
              onChange={(e) => setSearchInput(e.target.value)}
              className="w-full sm:w-56 px-3.5 py-2 border border-slate-300 rounded-lg text-sm focus:ring-2 focus:ring-indigo-500 outline-none"
            />
            {hasActiveFilters && (
              <button
                type="button"
                onClick={handleClearFilters}
                className="w-full sm:w-auto px-3 py-2 text-xs font-bold text-slate-600 bg-slate-100 hover:bg-slate-200 rounded-lg whitespace-nowrap transition-colors"
              >
                Clear
              </button>
            )}
            <button
              type="button"
              onClick={() =>
                setDepositExpModal({
                  market_id: selectedMarket || undefined,
                  market: displayMarketName,
                  store_id: filters.storeId || undefined,
                })
              }
              className="w-full sm:w-auto bg-amber-600 hover:bg-amber-700 text-white font-bold text-xs px-3.5 py-2.5 rounded-lg whitespace-nowrap shadow-sm transition-colors"
            >
              + Deposit Expense
            </button>
            <button
              type="button"
              onClick={() =>
                setCbModalData({
                  market_id: selectedMarket || undefined,
                  store_id: filters.storeId || undefined,
                  date: "",
                  chargeback_amount: "",
                  notes: "",
                })
              }
              className="w-full sm:w-auto bg-rose-600 hover:bg-rose-700 text-white font-bold text-xs px-3.5 py-2.5 rounded-lg whitespace-nowrap shadow-sm transition-colors"
            >
              + Chargeback
            </button>
            <button
              type="button"
              onClick={handleExport}
              disabled={isLoading}
              className="w-full sm:w-auto bg-slate-800 hover:bg-slate-900 disabled:bg-slate-400 text-white font-bold text-xs px-4 py-2.5 rounded-lg whitespace-nowrap shadow-sm transition-colors"
            >
              {activeView === "deposits" ? "Export CSV" : "Export Ledger"}
            </button>
          </div>
        </div>

        <div className="grid gap-4 grid-cols-2 sm:grid-cols-4 items-end">
          <div>
            <label className="block text-[11px] font-bold text-slate-500 uppercase mb-1">
              Year
            </label>
            <select
              className="border border-slate-300 rounded-md px-3 py-2 text-sm w-full bg-white"
              value={filters.year}
              onChange={(e) => updateFilters({ year: Number(e.target.value) })}
            >
              {yearOptions.map((y) => (
                <option key={y} value={y}>
                  {y}
                </option>
              ))}
            </select>
          </div>

          <div>
            <div className="flex items-center justify-between mb-1">
              <label className="block text-[11px] font-bold text-slate-500 uppercase">
                Month
              </label>
              <SpecificDayFilter
                availableDates={availableDatesInMonth}
                selectedDates={filters.specificDates}
                onChange={(dates) => updateFilters({ specificDates: dates })}
              />
            </div>
            <select
              className="border border-slate-300 rounded-md px-3 py-2 text-sm w-full bg-white"
              value={filters.month}
              onChange={(e) => updateFilters({ month: Number(e.target.value) })}
            >
              {MONTH_OPTIONS.map((m) => (
                <option key={m.v} value={m.v}>
                  {m.label}
                </option>
              ))}
            </select>
          </div>

          <div>
            <label className="block text-[11px] font-bold text-slate-500 uppercase mb-1">
              Market
            </label>
            <input
              type="text"
              value={displayMarketName}
              disabled
              className="border border-slate-200 rounded-md px-3 py-2 text-sm w-full bg-slate-50 text-slate-500"
            />
          </div>

          <div>
            <label className="block text-[11px] font-bold text-slate-500 uppercase mb-1">
              Store {activeView === "cash_in_hand" && "(Market-Level View)"}
            </label>
            <select
              disabled={activeView === "cash_in_hand" || !selectedMarket}
              className="border border-slate-300 rounded-md px-3 py-2 text-sm w-full bg-white disabled:bg-slate-50 disabled:text-slate-400"
              value={activeView === "cash_in_hand" ? "" : filters.storeId}
              onChange={(e) => updateFilters({ storeId: e.target.value })}
            >
              <option value="">
                {selectedMarket ? "All Stores" : "Select a market first"}
              </option>
              {availableStores.map((s) => (
                <option key={s.id} value={String(s.id)}>
                  {s.name} {s.code ? `(${s.code})` : ""}
                </option>
              ))}
            </select>
          </div>
        </div>
      </div>

      {/* ERROR BANNER */}
      {errorMsg && (
        <div className="bg-rose-50 border border-rose-200 text-rose-800 rounded-xl px-4 py-3 flex items-center justify-between gap-4">
          <span className="text-sm font-medium">{errorMsg}</span>
          <button
            type="button"
            onClick={fetchData}
            className="px-3 py-1.5 bg-rose-600 hover:bg-rose-700 text-white text-xs font-bold rounded-lg whitespace-nowrap"
          >
            Retry
          </button>
        </div>
      )}

      {/* VIEW 1: DEPOSITS (STORE-WISE) */}
      {activeView === "deposits" && (
        <div className="bg-white rounded-xl shadow-sm border border-slate-200 p-4">
          <div className="flex flex-wrap justify-between items-center gap-2 mb-4">
            <div>
              <h2 className="text-lg font-bold text-slate-800">
                Deposits &amp; POS Variance (Store-Wise)
              </h2>
              <p className="text-xs text-slate-400">
                Click any row to inspect POS entries, pickups, deposit expenses,
                and chargebacks.
              </p>
            </div>
            <span className="text-xs font-bold bg-slate-100 text-slate-600 px-3 py-1 rounded-full">
              {pagination.total > 0
                ? `Showing ${rangeStart}–${rangeEnd} of ${pagination.total}`
                : "0 records"}
            </span>
          </div>

          <div className="overflow-x-auto rounded-lg border border-slate-200 custom-scrollbar">
            <table className="w-full text-left text-xs whitespace-nowrap">
              <thead className="bg-slate-50 text-slate-500 font-bold uppercase tracking-wider border-b border-slate-200">
                <tr>
                  <th className="px-3 py-3 w-[104px] min-w-[104px] sticky left-0 bg-slate-50 z-20 border-r">
                    Date
                  </th>
                  <th className="px-3 py-3 min-w-[160px] sticky left-[104px] bg-slate-50 z-20 border-r">
                    Market / Store
                  </th>
                  <th className="px-3 py-3 text-right">Pickup</th>
                  <th className="px-3 py-3 text-right">Cash POS</th>
                  <th className="px-3 py-3 text-right">Cash in Bank</th>
                  <th className="px-3 py-3 text-right bg-slate-100/70">
                    Cash Diff
                  </th>
                  <th className="px-3 py-3 text-right border-l">Card POS</th>
                  <th className="px-3 py-3 text-right">Card Bank</th>
                  <th className="px-3 py-3 text-right bg-slate-100/70">
                    Card Diff
                  </th>
                  <th className="px-3 py-3 text-right border-l font-extrabold text-slate-700">
                    Actual POS Diff
                  </th>
                  <th className="px-3 py-3 text-right text-amber-700">
                    Adjustment
                  </th>
                  <th className="px-3 py-3 text-right text-amber-800 bg-amber-50/60">
                    Deposit Exp
                  </th>
                  <th className="px-3 py-3 text-right text-rose-700">
                    Chargebacks
                  </th>
                  <th className="px-3 py-3 text-right bg-indigo-50 text-indigo-900 font-extrabold border-l">
                    Final POS Variance
                  </th>
                  <th className="px-3 py-3 text-right border-l">QPay Amt</th>
                  <th className="px-3 py-3 text-right">QPay Debit</th>
                  <th className="px-3 py-3 text-right bg-slate-100/70">
                    QPay Diff
                  </th>
                  <th className="px-3 py-3 text-center border-l">Actions</th>
                </tr>
              </thead>
              <tbody className="divide-y divide-slate-100 bg-white font-mono">
                {isLoading ? (
                  <DepositsTableSkeleton />
                ) : rows.length === 0 ? (
                  <tr>
                    <td
                      colSpan={18}
                      className="py-12 text-center font-sans text-slate-500"
                    >
                      No deposit records match your current filters.
                    </td>
                  </tr>
                ) : (
                  rows.map((r) => (
                    <tr
                      key={r.unique_id}
                      onClick={() =>
                        setDepositDrawer({ ...r, initialTab: "sales" })
                      }
                      title="Click to inspect POS entries, pickups, deposit expenses & chargebacks"
                      className="group hover:bg-blue-50/50 transition-colors cursor-pointer"
                    >
                      <td className="px-3 py-2.5 w-[104px] min-w-[104px] sticky left-0 bg-white group-hover:bg-blue-50/50 border-r font-sans font-semibold text-indigo-700 group-hover:underline">
                        {r.date}
                      </td>
                      <td className="px-3 py-2.5 min-w-[160px] sticky left-[104px] bg-white group-hover:bg-blue-50/50 border-r font-sans">
                        <div className="font-semibold text-slate-800">
                          {r.store || "—"}
                        </div>
                        <div className="text-[10px] text-slate-400">
                          {r.market || "—"}
                        </div>
                      </td>
                      <td
                        onClick={(e) => {
                          e.stopPropagation();
                          setDepositDrawer({ ...r, initialTab: "pickups" });
                        }}
                        className="px-3 py-2.5 text-right text-slate-700 hover:text-indigo-700 hover:underline"
                      >
                        ${fmt2(r.pickup)}
                      </td>
                      <td className="px-3 py-2.5 text-right text-slate-700">
                        ${fmt2(r.pos_cash)}
                      </td>
                      <td className="px-3 py-2.5 text-right text-slate-700">
                        ${fmt2(r.pos_cashinbank)}
                      </td>
                      <td
                        className={`px-3 py-2.5 text-right font-bold bg-slate-50/60 ${diffClass(r.cash_diff)}`}
                      >
                        ${fmt2(r.cash_diff)}
                      </td>
                      <td className="px-3 py-2.5 text-right border-l text-slate-700">
                        ${fmt2(r.pos_debit)}
                      </td>
                      <td className="px-3 py-2.5 text-right text-slate-700">
                        ${fmt2(r.pos_debitinbank)}
                      </td>
                      <td
                        className={`px-3 py-2.5 text-right font-bold bg-slate-50/60 ${diffClass(r.card_diff)}`}
                      >
                        ${fmt2(r.card_diff)}
                      </td>
                      <td
                        className={`px-3 py-2.5 text-right border-l font-bold ${diffClass(r.actual_pos_diff)}`}
                      >
                        ${fmt2(r.actual_pos_diff)}
                      </td>
                      <td className="px-3 py-2.5 text-right text-amber-700">
                        ${fmt2(r.adjustment_amount)}
                      </td>
                      <td
                        onClick={(e) => {
                          e.stopPropagation();
                          setDepositDrawer({
                            ...r,
                            initialTab: "deposit_expenses",
                          });
                        }}
                        className="px-3 py-2.5 text-right font-bold text-amber-800 bg-amber-50/40 hover:underline"
                      >
                        ${fmt2(r.deposit_expense || 0)}
                      </td>
                      <td
                        onClick={(e) => {
                          e.stopPropagation();
                          setDepositDrawer({ ...r, initialTab: "chargebacks" });
                        }}
                        className="px-3 py-2.5 text-right text-rose-700 hover:underline"
                      >
                        ${fmt2(r.chargebacks)}
                      </td>
                      <td
                        className={`px-3 py-2.5 text-right border-l font-extrabold bg-indigo-50/30 ${diffClass(r.final_pos_variance)}`}
                      >
                        ${fmt2(r.final_pos_variance)}
                      </td>
                      <td className="px-3 py-2.5 text-right border-l text-slate-700">
                        ${fmt2(r.qpay_payment)}
                      </td>
                      <td className="px-3 py-2.5 text-right text-slate-700">
                        ${fmt2(r.qpay_inbank)}
                      </td>
                      <td
                        className={`px-3 py-2.5 text-right font-bold bg-slate-50/60 ${diffClass(r.qpay_diff)}`}
                      >
                        ${fmt2(r.qpay_diff)}
                      </td>
                      <td
                        className="px-3 py-2 text-center border-l font-sans"
                        onClick={(e) => e.stopPropagation()}
                      >
                        <div className="flex items-center justify-center gap-1.5">
                          <button
                            type="button"
                            onClick={() =>
                              setDepositExpModal({
                                date: r.date,
                                market_id: r.market_id,
                                market: r.market,
                                store_id: r.store_id,
                                store: r.store,
                              })
                            }
                            className="px-2 py-1 rounded bg-amber-50 hover:bg-amber-100 text-amber-800 border border-amber-200 text-[10px] font-bold transition-colors"
                          >
                            + Expense
                          </button>
                          <button
                            type="button"
                            onClick={() =>
                              setCbModalData({
                                market_id: r.market_id,
                                store_id: r.store_id,
                                date: r.date,
                                chargeback_amount:
                                  Number(r.final_pos_variance) < -0.005
                                    ? Math.abs(
                                        Number(r.final_pos_variance),
                                      ).toFixed(2)
                                    : "",
                                notes: "",
                              })
                            }
                            className="px-2 py-1 rounded bg-rose-50 hover:bg-rose-100 text-rose-700 border border-rose-200 text-[10px] font-bold transition-colors"
                          >
                            + Chargeback
                          </button>
                        </div>
                      </td>
                    </tr>
                  ))
                )}
              </tbody>
              <tfoot>
                <tr className="bg-indigo-50 border-t border-indigo-200 font-bold font-mono text-indigo-900">
                  <td
                    colSpan={2}
                    className="px-3 py-3 sticky left-0 bg-indigo-50 z-10 border-r text-right font-sans uppercase text-xs"
                  >
                    Filtered Grand Total:
                  </td>
                  <td className="px-3 py-3 text-right">
                    ${fmt2(totals.pickup)}
                  </td>
                  <td className="px-3 py-3 text-right">
                    ${fmt2(totals.pos_cash)}
                  </td>
                  <td className="px-3 py-3 text-right">
                    ${fmt2(totals.pos_cashinbank)}
                  </td>
                  <td
                    className={`px-3 py-3 text-right ${diffClass(totals.cash_diff)}`}
                  >
                    ${fmt2(totals.cash_diff)}
                  </td>
                  <td className="px-3 py-3 text-right border-l">
                    ${fmt2(totals.pos_debit)}
                  </td>
                  <td className="px-3 py-3 text-right">
                    ${fmt2(totals.pos_debitinbank)}
                  </td>
                  <td
                    className={`px-3 py-3 text-right ${diffClass(totals.card_diff)}`}
                  >
                    ${fmt2(totals.card_diff)}
                  </td>
                  <td
                    className={`px-3 py-3 text-right border-l ${diffClass(totals.actual_pos_diff)}`}
                  >
                    ${fmt2(totals.actual_pos_diff)}
                  </td>
                  <td className="px-3 py-3 text-right text-amber-800">
                    ${fmt2(totals.adjustment_amount)}
                  </td>
                  <td className="px-3 py-3 text-right text-amber-900 bg-amber-100/60">
                    ${fmt2(totals.deposit_expense || 0)}
                  </td>
                  <td className="px-3 py-3 text-right text-rose-800">
                    ${fmt2(totals.chargebacks)}
                  </td>
                  <td
                    className={`px-3 py-3 text-right border-l font-extrabold bg-indigo-100/60 ${diffClass(totals.final_pos_variance)}`}
                  >
                    ${fmt2(totals.final_pos_variance)}
                  </td>
                  <td className="px-3 py-3 text-right border-l">
                    ${fmt2(totals.qpay_payment)}
                  </td>
                  <td className="px-3 py-3 text-right">
                    ${fmt2(totals.qpay_inbank)}
                  </td>
                  <td
                    className={`px-3 py-3 text-right ${diffClass(totals.qpay_diff)}`}
                  >
                    ${fmt2(totals.qpay_diff)}
                  </td>
                  <td className="border-l" />
                </tr>
              </tfoot>
            </table>
          </div>

          <div className="flex items-center justify-between pt-4">
            <span className="text-xs font-bold text-slate-500">
              Page {pagination.page} of {pagination.totalPages}
            </span>
            <div className="flex gap-2">
              <button
                type="button"
                onClick={() =>
                  updateFilters({ page: Math.max(1, filters.page - 1) })
                }
                disabled={filters.page <= 1 || isLoading}
                className="px-4 py-1.5 bg-slate-200 hover:bg-slate-300 text-slate-700 rounded-md text-xs font-bold disabled:opacity-50 transition-colors"
              >
                Prev
              </button>
              <button
                type="button"
                onClick={() =>
                  updateFilters({
                    page: Math.min(pagination.totalPages, filters.page + 1),
                  })
                }
                disabled={filters.page >= pagination.totalPages || isLoading}
                className="px-4 py-1.5 bg-slate-200 hover:bg-slate-300 text-slate-700 rounded-md text-xs font-bold disabled:opacity-50 transition-colors"
              >
                Next
              </button>
            </div>
          </div>
        </div>
      )}

      {/* VIEW 2: CASH IN HAND (MARKET-WISE RUNNING LEDGER - ALL EXPENSES) */}
      {activeView === "cash_in_hand" && (
        <div className="space-y-6">
          {isLoading ? (
            <CashInHandSkeleton />
          ) : cashInHandMarkets.length === 0 ? (
            <div className="bg-white rounded-xl border border-slate-200 p-12 text-center text-sm text-slate-500">
              No pickup, expense, or carried-forward activity found for this
              period.
            </div>
          ) : (
            cashInHandMarkets.map((m) => {
              const closingNeg = Number(m.totals.closing_cash_in_hand) < -0.005;
              return (
                <div
                  key={m.market_id}
                  className="bg-white rounded-xl shadow-sm border border-slate-200 overflow-hidden"
                >
                  <div className="px-5 py-3.5 bg-slate-900 text-white flex flex-col sm:flex-row sm:items-center justify-between gap-2">
                    <div>
                      <h3 className="text-base font-extrabold tracking-wide uppercase">
                        {m.market}
                      </h3>
                      <p className="text-[11px] text-slate-400">
                        Click any date or amount to view store-wise breakdown
                        and receipts.
                      </p>
                    </div>
                    <div className="flex flex-wrap items-center gap-3 text-xs font-mono">
                      <span className="bg-white/10 px-3 py-1 rounded-full">
                        Opening Bal:{" "}
                        <strong className="text-emerald-300">
                          ${fmt2(m.opening_balance)}
                        </strong>
                      </span>
                      <span
                        className={`px-3 py-1 rounded-full border ${
                          closingNeg
                            ? "bg-rose-500/30 border-rose-400/50"
                            : "bg-indigo-500/30 border-indigo-400/40"
                        }`}
                      >
                        Closing Cash In Hand:{" "}
                        <strong
                          className={
                            closingNeg ? "text-rose-200" : "text-white"
                          }
                        >
                          ${fmt2(m.totals.closing_cash_in_hand)}
                        </strong>
                      </span>
                    </div>
                  </div>

                  <div className="overflow-x-auto">
                    <table className="w-full text-left text-xs whitespace-nowrap">
                      <thead className="bg-slate-50 text-slate-500 font-bold uppercase tracking-wider border-b border-slate-200">
                        <tr>
                          <th className="px-4 py-3">Date</th>
                          <th className="px-4 py-3 text-right bg-emerald-50/50 text-emerald-800">
                            Pickup + Opening Bal
                          </th>
                          <th className="px-4 py-3 text-right border-l">
                            Store Exp
                          </th>
                          <th className="px-4 py-3 text-right">Payroll</th>
                          <th className="px-4 py-3 text-right">Commission</th>
                          <th className="px-4 py-3 text-right text-rose-700 bg-rose-50/40 font-extrabold">
                            Total Expenses
                          </th>
                          <th className="px-4 py-3 text-right border-l bg-indigo-50/60 text-indigo-900 font-extrabold">
                            Cash In Hand
                          </th>
                        </tr>
                      </thead>
                      <tbody className="divide-y divide-slate-100 font-mono">
                        {m.rows.length === 0 ? (
                          <tr>
                            <td
                              colSpan={7}
                              className="py-6 text-center font-sans text-slate-400"
                            >
                              Opening balance carried forward; no daily entries
                              in this period.
                            </td>
                          </tr>
                        ) : (
                          m.rows.map((r, rowIdx) => {
                            const openCashDrawer = (initialTab) =>
                              setCashInHandDrawer({
                                ...r,
                                market_id: m.market_id,
                                market: m.market,
                                opening_balance: m.opening_balance,
                                opening_included:
                                  rowIdx === 0 &&
                                  Number(m.opening_balance) !== 0,
                                initialTab,
                              });

                            return (
                              <tr
                                key={`${m.market_id}_${r.date}`}
                                onClick={() => openCashDrawer("stores")}
                                title="Click to view store-wise breakdown & receipts"
                                className="hover:bg-indigo-50/40 transition-colors cursor-pointer"
                              >
                                <td className="px-4 py-2.5 font-sans font-semibold text-indigo-700 hover:underline">
                                  {r.date}
                                </td>
                                <td
                                  onClick={(e) => {
                                    e.stopPropagation();
                                    openCashDrawer("pickups");
                                  }}
                                  className="px-4 py-2.5 text-right font-bold text-emerald-700 bg-emerald-50/20 hover:underline"
                                >
                                  {Math.abs(r.pickup_plus_opening) >= 0.005
                                    ? `$${fmt2(r.pickup_plus_opening)}`
                                    : "—"}
                                </td>
                                <td
                                  onClick={(e) => {
                                    e.stopPropagation();
                                    openCashDrawer("expenses");
                                  }}
                                  className="px-4 py-2.5 text-right border-l text-slate-700 hover:text-indigo-700 hover:underline"
                                >
                                  {Math.abs(r.store_expenses) >= 0.005
                                    ? `$${fmt2(r.store_expenses)}`
                                    : "—"}
                                </td>
                                <td
                                  onClick={(e) => {
                                    e.stopPropagation();
                                    openCashDrawer("payroll");
                                  }}
                                  className="px-4 py-2.5 text-right text-slate-700 hover:text-indigo-700 hover:underline"
                                >
                                  {Math.abs(r.payroll) >= 0.005
                                    ? `$${fmt2(r.payroll)}`
                                    : "—"}
                                </td>
                                <td
                                  onClick={(e) => {
                                    e.stopPropagation();
                                    openCashDrawer("commission");
                                  }}
                                  className="px-4 py-2.5 text-right text-slate-700 hover:text-indigo-700 hover:underline"
                                >
                                  {Math.abs(r.commission) >= 0.005
                                    ? `$${fmt2(r.commission)}`
                                    : "—"}
                                </td>
                                <td className="px-4 py-2.5 text-right font-bold text-rose-700 bg-rose-50/20">
                                  {Math.abs(r.total_expenses) >= 0.005
                                    ? `$${fmt2(r.total_expenses)}`
                                    : "—"}
                                </td>
                                <td
                                  className={`px-4 py-2.5 text-right border-l font-extrabold bg-indigo-50/30 ${
                                    r.cash_in_hand < -0.005
                                      ? "text-rose-700"
                                      : "text-indigo-900"
                                  }`}
                                >
                                  ${fmt2(r.cash_in_hand)}
                                </td>
                              </tr>
                            );
                          })
                        )}
                      </tbody>
                      <tfoot>
                        <tr className="bg-slate-100/80 border-t border-slate-200 font-bold font-mono text-slate-800">
                          <td className="px-4 py-3 font-sans uppercase text-xs">
                            Market Totals:
                          </td>
                          <td className="px-4 py-3 text-right text-emerald-800">
                            ${fmt2(m.totals.pickup_plus_opening)}
                          </td>
                          <td className="px-4 py-3 text-right border-l">
                            ${fmt2(m.totals.store_expenses)}
                          </td>
                          <td className="px-4 py-3 text-right">
                            ${fmt2(m.totals.payroll)}
                          </td>
                          <td className="px-4 py-3 text-right">
                            ${fmt2(m.totals.commission)}
                          </td>
                          <td className="px-4 py-3 text-right text-rose-800">
                            ${fmt2(m.totals.total_expenses)}
                          </td>
                          <td
                            className={`px-4 py-3 text-right border-l font-extrabold bg-indigo-100/50 ${
                              closingNeg ? "text-rose-700" : "text-indigo-900"
                            }`}
                          >
                            ${fmt2(m.totals.closing_cash_in_hand)}
                          </td>
                        </tr>
                      </tfoot>
                    </table>
                  </div>
                </div>
              );
            })
          )}
        </div>
      )}

      {/* DRILL-DOWN DETAIL DRAWERS */}
      <DepositDayDetailDrawer
        selection={depositDrawer}
        onClose={() => setDepositDrawer(null)}
      />
      <CashInHandDayDetailDrawer
        selection={cashInHandDrawer}
        onClose={() => setCashInHandDrawer(null)}
      />

      {/* ACTION MODALS */}
      <DepositExpenseModal
        isOpen={Boolean(depositExpModal)}
        initialData={depositExpModal}
        onClose={() => setDepositExpModal(null)}
        onSuccess={fetchData}
        onBookClosed={() => setShowClosedPopup(true)}
      />

      <ChargebackEntryModal
        isOpen={Boolean(cbModalData)}
        onClose={() => setCbModalData(null)}
        onSuccess={fetchData}
        onBookClosed={() => setShowClosedPopup(true)}
        marketId={cbModalData?.market_id || selectedMarket}
        availableStores={cbStores}
        initialData={cbModalData}
      />

      <BookClosedPopup
        isOpen={showClosedPopup}
        onClose={() => setShowClosedPopup(false)}
      />
    </section>
  );
}
