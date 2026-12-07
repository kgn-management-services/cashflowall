// src/pages/ExpenseHistoryPage.jsx
import React, {
  useState,
  useEffect,
  useCallback,
  useMemo,
  useRef,
} from "react";
import { useNavigate } from "react-router-dom";
import toast from "react-hot-toast";
import { useGlobalState } from "../context/GlobalStateContext.jsx";
import api from "../services/api.js";
import { toISO, fmt2, downloadCSV } from "../utils/utils.js";
import SpecificDayFilter from "../components/SpecificDayFilter.jsx";
import BookClosedPopup from "../components/BookClosedPopup.jsx";
import EditExpenseModal, {
  isBookClosedError,
  getExpenseErrorMessage,
} from "../components/EditExpenseModal.jsx";

const ROWS_PER_PAGE = 20;
const STORAGE_KEY = "cashflow_expense_history_filters";

const EXPENSE_TYPE_TABS = [
  {
    value: "store_expense",
    label: "Store Expenses",
    title: "Store Expense History",
    emptyLabel: "store expenses",
    accent: "indigo",
  },
  {
    value: "deposit_expense",
    label: "Deposit Expenses",
    title: "Deposit Expense History",
    emptyLabel: "deposit expenses",
    accent: "amber",
  },
  {
    value: "all",
    label: "All Expenses",
    title: "All Expense History",
    emptyLabel: "expenses",
    accent: "indigo",
  },
];

const VALID_TABS = new Set(EXPENSE_TYPE_TABS.map((t) => t.value));

const MONTHS = [
  { value: 1, label: "Jan" },
  { value: 2, label: "Feb" },
  { value: 3, label: "Mar" },
  { value: 4, label: "Apr" },
  { value: 5, label: "May" },
  { value: 6, label: "Jun" },
  { value: 7, label: "Jul" },
  { value: 8, label: "Aug" },
  { value: 9, label: "Sep" },
  { value: 10, label: "Oct" },
  { value: 11, label: "Nov" },
  { value: 12, label: "Dec" },
];

function getCurrentYearMonth() {
  const now = new Date();
  return { year: now.getFullYear(), month: now.getMonth() + 1 };
}

function daysInMonth(year, month) {
  return new Date(year, month, 0).getDate();
}

function pad2(n) {
  return String(n).padStart(2, "0");
}

function csvCell(val) {
  const str = String(val ?? "");
  const safe = /^[=+\-@\t\r]/.test(str) ? `'${str}` : str;
  return `"${safe.replaceAll('"', '""')}"`;
}

function buildDefaultFilters(
  year,
  month,
  storeId,
  expenseType = "store_expense",
) {
  return {
    expenseType,
    storeId: storeId || "",
    year,
    month,
    status: "all",
    auditStatus: "all",
    searchTerm: "",
    specificDates: [],
    page: 1,
  };
}

function loadSavedFilters(year, month, storeId) {
  const defaults = buildDefaultFilters(year, month, storeId);
  try {
    const raw = sessionStorage.getItem(STORAGE_KEY);
    if (!raw) return defaults;
    const saved = JSON.parse(raw);
    const savedType = VALID_TABS.has(saved.expenseType)
      ? saved.expenseType
      : defaults.expenseType;
    return {
      expenseType: savedType,
      storeId: saved.storeId ?? defaults.storeId,
      year: Number(saved.year) || year,
      month: Number(saved.month) || month,
      status: saved.status || "all",
      auditStatus: saved.auditStatus || "all",
      searchTerm: saved.searchTerm || "",
      specificDates: Array.isArray(saved.specificDates)
        ? saved.specificDates
        : [],
      page: Number(saved.page) || 1,
    };
  } catch {
    return defaults;
  }
}

export default function ExpenseHistoryPage() {
  const navigate = useNavigate();
  const { selectedMarket, selectedStore, markets } = useGlobalState();
  const { year: curYear, month: curMonth } = useMemo(getCurrentYearMonth, []);

  const [filters, setFilters] = useState(() =>
    loadSavedFilters(curYear, curMonth, selectedStore),
  );
  const [debouncedSearch, setDebouncedSearch] = useState(() =>
    filters.searchTerm.trim(),
  );

  const [rows, setRows] = useState([]);
  const [totalPages, setTotalPages] = useState(1);
  const [grandTotal, setGrandTotal] = useState(0);
  const [isLoading, setIsLoading] = useState(true);
  const [availableStores, setAvailableStores] = useState([]);
  const [availableDatesInMonth, setAvailableDatesInMonth] = useState([]);

  const [editingExpense, setEditingExpense] = useState(null);
  const [showClosedPopup, setShowClosedPopup] = useState(false);

  const fetchSeqRef = useRef(0);
  const prevMarketRef = useRef(selectedMarket);
  const prevStoreRef = useRef(selectedStore);

  const activeTabMeta = useMemo(
    () =>
      EXPENSE_TYPE_TABS.find((t) => t.value === filters.expenseType) ||
      EXPENSE_TYPE_TABS[0],
    [filters.expenseType],
  );
  const isDepositTab = filters.expenseType === "deposit_expense";

  const displayMarketName = useMemo(
    () =>
      (markets || []).find((m) => String(m.id) === String(selectedMarket))
        ?.name || "All Markets",
    [markets, selectedMarket],
  );

  const yearOptions = useMemo(
    () => Array.from({ length: 6 }, (_, i) => curYear - 4 + i),
    [curYear],
  );

  const updateFilters = useCallback((patch) => {
    setFilters((prev) => ({
      ...prev,
      ...patch,
      page: patch.page !== undefined ? patch.page : 1,
    }));
  }, []);

  useEffect(() => {
    try {
      sessionStorage.setItem(STORAGE_KEY, JSON.stringify(filters));
    } catch {
      // Ignore storage quota errors
    }
  }, [filters]);

  // Debounce search input
  useEffect(() => {
    const timer = setTimeout(() => {
      const next = filters.searchTerm.trim();
      setDebouncedSearch((prev) => {
        if (prev !== next) {
          setFilters((f) => (f.page === 1 ? f : { ...f, page: 1 }));
        }
        return next;
      });
    }, 350);
    return () => clearTimeout(timer);
  }, [filters.searchTerm]);

  // Load stores for market with cancellation guard
  useEffect(() => {
    let active = true;
    if (!selectedMarket) {
      setAvailableStores([]);
      return;
    }

    api
      .getStores(selectedMarket)
      .then((res) => {
        if (active) {
          setAvailableStores(Array.isArray(res) ? res : res?.data || []);
        }
      })
      .catch(() => {
        if (active) {
          setAvailableStores([]);
          toast.error("Couldn't load stores for this market.");
        }
      });

    return () => {
      active = false;
    };
  }, [selectedMarket]);

  useEffect(() => {
    if (prevMarketRef.current !== selectedMarket) {
      prevMarketRef.current = selectedMarket;
      setFilters((prev) => ({
        ...prev,
        storeId: selectedStore || "",
        page: 1,
      }));
    }
  }, [selectedMarket, selectedStore]);

  useEffect(() => {
    if (prevStoreRef.current !== selectedStore) {
      prevStoreRef.current = selectedStore;
      setFilters((prev) => ({
        ...prev,
        storeId: selectedStore || "",
        page: 1,
      }));
    }
  }, [selectedStore]);

  const { fromDate, toDate } = useMemo(() => {
    const lastDay = daysInMonth(filters.year, filters.month);
    const prefix = `${filters.year}-${pad2(filters.month)}-`;
    return { fromDate: `${prefix}01`, toDate: `${prefix}${pad2(lastDay)}` };
  }, [filters.year, filters.month]);

  const fetchFiltered = useCallback(async () => {
    const seq = ++fetchSeqRef.current;
    setIsLoading(true);
    try {
      const params = new URLSearchParams();

      if (selectedMarket && selectedMarket !== "all") {
        const parsedMarket = parseInt(selectedMarket, 10);
        if (!Number.isNaN(parsedMarket)) params.set("market_id", parsedMarket);
      }
      if (filters.storeId) {
        params.set("store_id", parseInt(filters.storeId, 10));
      }
      if (filters.expenseType && filters.expenseType !== "all") {
        params.set("expense_type", filters.expenseType);
      }
      if (filters.status !== "all") {
        params.set("status", filters.status);
      }
      if (filters.auditStatus !== "all") {
        params.set("audit_status", filters.auditStatus);
      }

      if (filters.specificDates.length === 1) {
        params.set("date", filters.specificDates[0]);
      } else if (filters.specificDates.length > 1) {
        params.set("specific_dates", filters.specificDates.join(","));
      } else {
        params.set("date_from", fromDate);
        params.set("date_to", toDate);
      }

      if (debouncedSearch) {
        params.set("search", debouncedSearch);
      }
      params.set("page", String(filters.page));
      params.set("limit", String(ROWS_PER_PAGE));

      const response = await api.request(
        `expense-approvals?${params.toString()}`,
      );

      if (seq !== fetchSeqRef.current) return;

      setRows(response.data || []);
      setTotalPages(Math.max(1, response.pagination?.totalPages || 1));
      setGrandTotal(Number(response.summary?.totalAmount) || 0);

      if (filters.specificDates.length === 0) {
        setAvailableDatesInMonth(response.summary?.availableDates || []);
      }
    } catch (err) {
      if (seq !== fetchSeqRef.current) return;
      console.error("Failed to load expense history:", err);
      toast.error("Couldn't load expense history. Please try again.");
    } finally {
      if (seq === fetchSeqRef.current) setIsLoading(false);
    }
  }, [
    selectedMarket,
    filters.storeId,
    filters.expenseType,
    filters.status,
    filters.auditStatus,
    filters.specificDates,
    filters.page,
    fromDate,
    toDate,
    debouncedSearch,
  ]);

  useEffect(() => {
    fetchFiltered();
  }, [fetchFiltered]);

  const handleResetFilters = () => {
    setFilters(
      buildDefaultFilters(
        curYear,
        curMonth,
        selectedStore,
        filters.expenseType,
      ),
    );
    setDebouncedSearch("");
  };

  const handleUpdateAmount = async (id, newAmount, file) => {
    try {
      let finalUrl;
      if (file) {
        const formData = new FormData();
        formData.append("file", file);
        const uploaded = await api.uploadExpenseFile(formData);
        finalUrl = uploaded.url || null;
      }

      await api.updateExpense(id, {
        amount: newAmount,
        ...(finalUrl && { uploadurl: finalUrl }),
      });

      toast.success("Expense updated.");
      setEditingExpense(null);
      fetchFiltered();
    } catch (err) {
      if (isBookClosedError(err)) {
        setEditingExpense(null);
        setShowClosedPopup(true);
      } else {
        toast.error(
          getExpenseErrorMessage(err, "Couldn't update this expense."),
        );
      }
    }
  };

  const handleExport = () => {
    if (rows.length === 0) {
      toast.error("There are no records on this page to export.");
      return;
    }

    const header = [
      "Date",
      "Market",
      "Store",
      "Expense Type",
      "Manager Name",
      "Category",
      "Amount",
      "Receipt URL",
      "Comment",
      "Status",
      "Reason",
      "Audit Status",
      "Audit By",
    ];

    const lines = [
      header.map(csvCell).join(","),
      ...rows.map((r) => {
        const amtNum = Number(r.amount) || Number(r.amount_numeric) || 0;
        const typeLabel =
          r.expense_type === "deposit_expense"
            ? "Deposit Expense"
            : "Store Expense";
        return [
          toISO(r.date || r.expense_date || ""),
          r.market ?? "",
          r.store ?? "",
          typeLabel,
          r.managername ?? r.manager_name ?? r.managerName ?? "",
          r.category ?? "",
          amtNum,
          r.upload_url ?? "",
          r.comment ?? r.notes ?? "",
          r.status ?? "pending",
          r.reason ?? "",
          r.audit_status ?? "pending",
          r.audit_by ?? "",
        ]
          .map(csvCell)
          .join(",");
      }),
    ];

    const typeSlug =
      filters.expenseType === "all"
        ? "all-expenses"
        : filters.expenseType.replace(/_/g, "-");
    downloadCSV(
      `${typeSlug}-history-page-${filters.page}-${displayMarketName.replaceAll(" ", "_")}.csv`,
      lines.join("\n"),
    );
  };

  const openExpenseDetail = (expense) => {
    if (!expense?.id) return;
    navigate(`/cashflow/expense-history/${expense.id}`, {
      state: { expense },
    });
  };

  return (
    <section className="h-full flex flex-col">
      {/* Sticky Expense Type Tabs (matches StoreExpensePage layout) */}
      <div
        role="tablist"
        aria-label="Expense history views"
        className="px-4 sm:px-6 pt-4 border-b border-slate-200 bg-slate-50/50 backdrop-blur-sm sticky top-0 z-30 flex items-end gap-2 overflow-x-auto"
      >
        {EXPENSE_TYPE_TABS.map((tab) => {
          const isActive = filters.expenseType === tab.value;
          const activeColor =
            tab.accent === "amber" ? "text-amber-700" : "text-indigo-700";

          return (
            <button
              key={tab.value}
              type="button"
              role="tab"
              aria-selected={isActive}
              onClick={() =>
                updateFilters({ expenseType: tab.value, specificDates: [] })
              }
              className={`min-w-[140px] py-2 px-4 text-xs sm:text-sm font-bold tracking-wide uppercase transition-colors rounded-t-lg border-t border-l border-r -mb-px whitespace-nowrap ${
                isActive
                  ? `bg-white ${activeColor} border-slate-200 z-10`
                  : "bg-slate-100 text-slate-500 border-transparent hover:bg-slate-200 hover:text-slate-700"
              }`}
            >
              {tab.label}
            </button>
          );
        })}
      </div>

      <div className="flex-1 bg-slate-50/30 p-4 sm:p-6 space-y-6 max-w-[1600px] w-full mx-auto relative">
        {/* Filter Bar */}
        <div className="bg-white rounded-xl shadow-sm border border-slate-200 p-4">
          <div className="mb-4 flex flex-col sm:flex-row gap-3 items-stretch sm:items-center justify-between border-b border-slate-100 pb-4">
            <div className="relative w-full sm:max-w-md">
              <svg
                className="absolute left-3 top-1/2 -translate-y-1/2 h-4 w-4 text-slate-400"
                fill="none"
                viewBox="0 0 24 24"
                stroke="currentColor"
                strokeWidth={2}
              >
                <path
                  strokeLinecap="round"
                  strokeLinejoin="round"
                  d="M21 21l-6-6m2-5a7 7 0 11-14 0 7 7 0 0114 0z"
                />
              </svg>
              <input
                type="text"
                placeholder="Search by manager, store, or comment..."
                value={filters.searchTerm}
                onChange={(e) =>
                  setFilters((prev) => ({
                    ...prev,
                    searchTerm: e.target.value,
                  }))
                }
                className="w-full pl-9 pr-4 py-2 border border-slate-300 rounded-lg text-sm focus:ring-2 focus:ring-indigo-500 focus:border-indigo-500 outline-none"
              />
            </div>

            <div className="flex items-center gap-2 justify-end">
              <button
                type="button"
                onClick={handleResetFilters}
                className="bg-slate-100 hover:bg-slate-200 text-slate-700 font-semibold text-sm px-4 py-2 rounded-lg transition-colors whitespace-nowrap"
              >
                Reset Filters
              </button>
              <button
                type="button"
                onClick={handleExport}
                disabled={isLoading || rows.length === 0}
                className="bg-slate-800 hover:bg-slate-900 disabled:opacity-50 text-white font-semibold text-sm px-5 py-2 rounded-lg transition-colors shadow-sm whitespace-nowrap"
              >
                Export Page CSV
              </button>
            </div>
          </div>

          <div className="grid gap-3 sm:gap-4 grid-cols-2 sm:grid-cols-3 lg:grid-cols-6 items-end">
            <div>
              <label className="block text-[11px] font-bold text-slate-500 uppercase tracking-wide mb-1">
                Market
              </label>
              <input
                type="text"
                value={displayMarketName}
                className="border border-slate-200 rounded-md px-3 py-2 text-sm w-full bg-slate-50 text-slate-500"
                disabled
              />
            </div>

            <div>
              <label className="block text-[11px] font-bold text-slate-500 uppercase tracking-wide mb-1">
                Store
              </label>
              <select
                className="border border-slate-300 rounded-md px-3 py-2 text-sm w-full focus:outline-none focus:ring-1 focus:ring-indigo-500 bg-white"
                value={filters.storeId}
                onChange={(e) =>
                  updateFilters({
                    storeId: e.target.value ? parseInt(e.target.value, 10) : "",
                  })
                }
              >
                <option value="">All Stores</option>
                {availableStores.map((s) => (
                  <option key={s.id} value={s.id}>
                    {s.name} {s.code ? `(${s.code})` : ""}
                  </option>
                ))}
              </select>
            </div>

            <div>
              <label className="block text-[11px] font-bold text-slate-500 uppercase tracking-wide mb-1">
                Year
              </label>
              <select
                className="border border-slate-300 rounded-md px-3 py-2 text-sm w-full focus:outline-none focus:ring-1 focus:ring-indigo-500 bg-white"
                value={filters.year}
                onChange={(e) =>
                  updateFilters({
                    year: Number(e.target.value),
                    specificDates: [],
                  })
                }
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
                <label className="block text-[11px] font-bold text-slate-500 uppercase tracking-wide">
                  Month
                </label>
                <SpecificDayFilter
                  availableDates={availableDatesInMonth}
                  selectedDates={filters.specificDates}
                  onChange={(dates) => updateFilters({ specificDates: dates })}
                />
              </div>
              <select
                className="border border-slate-300 rounded-md px-3 py-2 text-sm w-full focus:outline-none focus:ring-1 focus:ring-indigo-500 bg-white"
                value={filters.month}
                onChange={(e) =>
                  updateFilters({
                    month: Number(e.target.value),
                    specificDates: [],
                  })
                }
              >
                {MONTHS.map((m) => (
                  <option key={m.value} value={m.value}>
                    {m.label}
                  </option>
                ))}
              </select>
            </div>

            <div>
              <label className="block text-[11px] font-bold text-slate-500 uppercase tracking-wide mb-1">
                Status
              </label>
              <select
                className="border border-slate-300 rounded-md px-3 py-2 text-sm w-full focus:outline-none focus:ring-1 focus:ring-indigo-500 bg-white"
                value={filters.status}
                onChange={(e) => updateFilters({ status: e.target.value })}
              >
                <option value="all">All</option>
                <option value="pending">Pending</option>
                <option value="approved">Approved</option>
                <option value="rejected">Rejected</option>
              </select>
            </div>

            <div>
              <label className="block text-[11px] font-bold text-slate-500 uppercase tracking-wide mb-1">
                Audit Status
              </label>
              <select
                className="border border-slate-300 rounded-md px-3 py-2 text-sm w-full focus:outline-none focus:ring-1 focus:ring-indigo-500 bg-white"
                value={filters.auditStatus}
                onChange={(e) => updateFilters({ auditStatus: e.target.value })}
              >
                <option value="all">All</option>
                <option value="pending">Pending</option>
                <option value="audited">Audited</option>
              </select>
            </div>
          </div>
        </div>

        {/* Data Table */}
        <div className="bg-white rounded-xl shadow-sm border border-slate-200 p-4">
          <div className="flex flex-col sm:flex-row items-start sm:items-center justify-between mb-4 gap-2">
            <div className="flex items-center gap-3 flex-wrap">
              <h1 className="text-lg font-bold text-slate-800">
                {activeTabMeta.title}
              </h1>
              <span className="text-xs font-semibold bg-slate-100 text-slate-600 px-3 py-1 rounded-full">
                {isLoading ? "Loading..." : `${rows.length} shown`}
              </span>
            </div>

            <span
              className={`text-sm font-bold px-4 py-1.5 rounded-full border ${
                isDepositTab
                  ? "bg-amber-50 text-amber-800 border-amber-200"
                  : "bg-indigo-50 text-indigo-700 border-indigo-100"
              }`}
            >
              Filtered Total: ${fmt2(grandTotal)}
            </span>
          </div>

          <div className="overflow-x-auto rounded-lg border border-slate-200 custom-scrollbar">
            <table className="w-full text-left text-xs whitespace-nowrap">
              <thead className="bg-slate-50 text-slate-500 font-bold uppercase tracking-wider border-b border-slate-200">
                <tr>
                  <th className="px-3 py-3 sticky left-0 bg-slate-50 z-20 border-r shadow-[2px_0_5px_-2px_rgba(0,0,0,0.08)]">
                    Date
                  </th>
                  <th className="px-3 py-3">Market / Store</th>
                  <th className="px-3 py-3">Type</th>
                  <th className="px-3 py-3">Manager</th>
                  <th className="px-3 py-3">Category</th>
                  <th className="px-3 py-3 text-right">Amount</th>
                  <th className="px-3 py-3 text-center">Status</th>
                  <th className="px-3 py-3 text-center">Audit Status</th>
                  <th className="px-3 py-3 text-center">Details</th>
                </tr>
              </thead>

              <tbody className="divide-y divide-slate-100 bg-white">
                {isLoading ? (
                  Array.from({ length: 6 }).map((_, rIdx) => (
                    <tr key={rIdx} className="h-12">
                      {Array.from({ length: 9 }).map((__, cIdx) => (
                        <td key={cIdx} className="px-3 py-3">
                          <div className="h-3.5 bg-slate-200/80 rounded animate-pulse w-full max-w-[100px]" />
                        </td>
                      ))}
                    </tr>
                  ))
                ) : rows.length === 0 ? (
                  <tr>
                    <td
                      colSpan={9}
                      className="py-12 text-center text-slate-500 font-medium"
                    >
                      No {activeTabMeta.emptyLabel} match your current filters.
                    </td>
                  </tr>
                ) : (
                  rows.map((r, index) => {
                    const amtNum =
                      Number(r.amount) || Number(r.amount_numeric) || 0;
                    const isAudited = r.audit_status === "audited";
                    const isDeposit = r.expense_type === "deposit_expense";
                    const statusClass =
                      r.status === "approved"
                        ? "bg-emerald-100 text-emerald-700"
                        : r.status === "rejected"
                          ? "bg-rose-100 text-rose-700"
                          : "bg-amber-100 text-amber-800";

                    return (
                      <tr
                        key={r.id ?? index}
                        onClick={() => openExpenseDetail(r)}
                        className="hover:bg-blue-50/70 transition-colors group h-12 cursor-pointer"
                      >
                        <td className="px-3 py-2 sticky left-0 bg-white group-hover:bg-blue-50 z-10 border-r shadow-[2px_0_5px_-2px_rgba(0,0,0,0.08)] font-medium text-slate-700">
                          {toISO(r.date || r.expense_date)}
                        </td>
                        <td className="px-3 py-2">
                          <div className="font-semibold text-slate-800">
                            {r.store ?? "—"}
                          </div>
                          <div className="text-[10px] text-slate-400 font-mono">
                            {r.market ?? "—"}
                          </div>
                        </td>
                        <td className="px-3 py-2">
                          <span
                            className={`inline-flex px-2 py-0.5 rounded-full text-[10px] font-bold uppercase tracking-wider ${
                              isDeposit
                                ? "bg-amber-100 text-amber-800"
                                : "bg-slate-100 text-slate-600"
                            }`}
                          >
                            {isDeposit ? "Deposit" : "Store"}
                          </span>
                        </td>
                        <td className="px-3 py-2 font-semibold text-slate-800">
                          {r.managername ??
                            r.manager_name ??
                            r.managerName ??
                            "—"}
                        </td>
                        <td className="px-3 py-2 capitalize font-medium text-slate-600">
                          {r.category ? r.category.replace(/_/g, " ") : "—"}
                        </td>
                        <td
                          className={`px-3 py-2 text-right font-mono font-extrabold ${
                            amtNum < 0 ? "text-rose-600" : "text-slate-900"
                          }`}
                        >
                          <div className="flex items-center justify-end gap-2">
                            <span>${fmt2(amtNum)}</span>
                            {!isAudited && (
                              <button
                                type="button"
                                onClick={(e) => {
                                  e.stopPropagation();
                                  setEditingExpense(r);
                                }}
                                aria-label="Edit expense amount"
                                title="Edit amount"
                                className="text-slate-400 hover:text-indigo-600 transition-colors"
                              >
                                <svg
                                  className="w-4 h-4"
                                  fill="none"
                                  viewBox="0 0 24 24"
                                  stroke="currentColor"
                                  strokeWidth={2}
                                >
                                  <path
                                    strokeLinecap="round"
                                    strokeLinejoin="round"
                                    d="M12 20h9M16.5 3.5a2.121 2.121 0 013 3L7 19l-4 1 1-4L16.5 3.5z"
                                  />
                                </svg>
                              </button>
                            )}
                          </div>
                        </td>
                        <td className="px-3 py-2 text-center">
                          <span
                            className={`inline-flex px-2 py-0.5 rounded text-[10px] font-bold uppercase tracking-wider ${statusClass}`}
                          >
                            {r.status || "pending"}
                          </span>
                        </td>
                        <td className="px-3 py-2 text-center">
                          <span
                            className={`px-2 py-0.5 rounded text-[10px] font-bold uppercase tracking-wider ${
                              isAudited
                                ? "bg-blue-100 text-blue-700"
                                : "bg-slate-100 text-slate-500"
                            }`}
                          >
                            {isAudited
                              ? `Audited${r.audit_by ? `: ${r.audit_by.split(" ")[0]}` : ""}`
                              : "Audit Pending"}
                          </span>
                        </td>
                        <td className="px-3 py-2 text-center">
                          <button
                            type="button"
                            onClick={(e) => {
                              e.stopPropagation();
                              openExpenseDetail(r);
                            }}
                            className="px-2.5 py-1 rounded-md bg-indigo-50 text-indigo-700 hover:bg-indigo-100 font-semibold text-[11px] transition-colors"
                          >
                            View
                          </button>
                        </td>
                      </tr>
                    );
                  })
                )}
              </tbody>

              <tfoot>
                <tr
                  className={`border-t ${
                    isDepositTab
                      ? "bg-amber-50/40 border-amber-200"
                      : "bg-indigo-50/30 border-indigo-100"
                  }`}
                >
                  <td
                    className={`px-3 py-3 text-right font-extrabold uppercase ${
                      isDepositTab ? "text-amber-900" : "text-indigo-900"
                    }`}
                    colSpan={5}
                  >
                    Grand Total:
                  </td>
                  <td
                    className={`px-3 py-3 text-right font-mono font-extrabold text-base ${
                      isDepositTab ? "text-amber-900" : "text-indigo-900"
                    }`}
                  >
                    ${fmt2(grandTotal)}
                  </td>
                  <td colSpan={3} />
                </tr>
              </tfoot>
            </table>
          </div>

          <div className="flex items-center justify-between pt-4">
            <span className="text-xs font-semibold text-slate-500">
              Page {filters.page} of {totalPages}
            </span>
            <div className="flex gap-2">
              <button
                type="button"
                onClick={() =>
                  updateFilters({ page: Math.max(filters.page - 1, 1) })
                }
                disabled={filters.page <= 1 || isLoading}
                className="px-4 py-1.5 bg-slate-100 hover:bg-slate-200 text-slate-700 rounded-md text-xs font-semibold disabled:opacity-50 transition-colors"
              >
                Previous
              </button>
              <button
                type="button"
                onClick={() =>
                  updateFilters({
                    page: Math.min(filters.page + 1, totalPages),
                  })
                }
                disabled={filters.page >= totalPages || isLoading}
                className="px-4 py-1.5 bg-slate-100 hover:bg-slate-200 text-slate-700 rounded-md text-xs font-semibold disabled:opacity-50 transition-colors"
              >
                Next
              </button>
            </div>
          </div>
        </div>
      </div>

      <EditExpenseModal
        isOpen={Boolean(editingExpense)}
        onClose={() => setEditingExpense(null)}
        expense={editingExpense}
        onSave={handleUpdateAmount}
      />

      <BookClosedPopup
        isOpen={showClosedPopup}
        onClose={() => setShowClosedPopup(false)}
      />
    </section>
  );
}
