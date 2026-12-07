// src/pages/PayrollHistoryPage.jsx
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
import { useAuth } from "../context/AuthContext.jsx";
import api from "../services/api.js";
import { fmt2, num, toISO, downloadCSV } from "../utils/utils.js";

import PayrollTable from "../components/PayrollTable.jsx";
import SpecificDayFilter from "../components/SpecificDayFilter.jsx";
import BookClosedPopup from "../components/BookClosedPopup.jsx";
import {
  IssuePayrollModal,
  MarkPaidModal,
} from "../components/PayrollActionModals.jsx";

const ROWS_PER_PAGE = 20;
const STORAGE_KEY = "cashflow_payroll_history_filters";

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

const PAYMENT_MANAGER_ROLES = new Set([
  "admin",
  "super_admin",
  "payroll_manager",
  "market_manager",
]);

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
  // Prefix formula triggers to prevent spreadsheet injection
  const safe = /^[=+\-@\t\r]/.test(str) ? `'${str}` : str;
  return `"${safe.replaceAll('"', '""')}"`;
}

function buildDefaultFilters(curYear, curMonth, defaultStore) {
  return {
    storeId: defaultStore || "",
    year: curYear,
    month: curMonth,
    status: "all",
    auditStatus: "all",
    paymentStatus: "all",
    datePeriod: "all",
    searchTerm: "",
    specificDates: [],
    page: 1,
  };
}

function loadSavedFilters(curYear, curMonth, defaultStore) {
  const defaults = buildDefaultFilters(curYear, curMonth, defaultStore);
  try {
    const raw = sessionStorage.getItem(STORAGE_KEY);
    if (!raw) return defaults;
    const saved = JSON.parse(raw);
    return {
      storeId: saved.storeId ?? defaults.storeId,
      year: Number(saved.year) || curYear,
      month: Number(saved.month) || curMonth,
      status: saved.status || "all",
      auditStatus: saved.auditStatus || "all",
      paymentStatus: saved.paymentStatus || "all",
      datePeriod: saved.datePeriod || "all",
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

export default function PayrollHistoryPage() {
  const navigate = useNavigate();
  const { selectedMarket, selectedStore, markets, refreshPendingBadge } =
    useGlobalState();
  const { user } = useAuth();
  const { year: curYear, month: curMonth } = useMemo(getCurrentYearMonth, []);

  const canManagePayment = PAYMENT_MANAGER_ROLES.has(user?.role);

  const [filters, setFilters] = useState(() =>
    loadSavedFilters(curYear, curMonth, selectedStore),
  );
  const [debouncedSearch, setDebouncedSearch] = useState(() =>
    filters.searchTerm.trim(),
  );

  const [rows, setRows] = useState([]);
  const [totalPages, setTotalPages] = useState(1);
  const [pageTotal, setPageTotal] = useState(0);
  const [grandTotal, setGrandTotal] = useState(0);
  const [isLoading, setIsLoading] = useState(true);

  const [availableStores, setAvailableStores] = useState([]);
  const [availableDatePeriods, setAvailableDatePeriods] = useState([]);
  const [availableDatesInMonth, setAvailableDatesInMonth] = useState([]);

  const [activeIssueRow, setActiveIssueRow] = useState(null);
  const [activePaidRow, setActivePaidRow] = useState(null);
  const [showClosedPopup, setShowClosedPopup] = useState(false);

  const fetchSeqRef = useRef(0);
  const prevMarketRef = useRef(selectedMarket);
  const prevStoreRef = useRef(selectedStore);

  const displayMarketName = useMemo(() => {
    const match = (markets || []).find(
      (m) => String(m.id) === String(selectedMarket),
    );
    return match ? match.name : "All Markets";
  }, [markets, selectedMarket]);

  const yearOptions = useMemo(
    () => Array.from({ length: 6 }, (_, i) => curYear - 4 + i),
    [curYear],
  );

  // Single helper so changing any filter resets page to 1 in the same render (avoids double-fetching)
  const updateFilters = useCallback((patch) => {
    setFilters((prev) => ({
      ...prev,
      ...patch,
      page: patch.page !== undefined ? patch.page : 1,
    }));
  }, []);

  // Persist filters to sessionStorage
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

  // Load stores for selected market with cancellation guard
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

  // Reset store and page when the global market changes after mount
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

  // Sync global store selection if changed after mount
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

  const { fromDate, toDate, monthPrefix } = useMemo(() => {
    const lastDay = daysInMonth(filters.year, filters.month);
    const prefix = `${filters.year}-${pad2(filters.month)}-`;
    return {
      fromDate: `${prefix}01`,
      toDate: `${prefix}${pad2(lastDay)}`,
      monthPrefix: prefix,
    };
  }, [filters.year, filters.month]);

  const fetchPayroll = useCallback(async () => {
    const seq = ++fetchSeqRef.current;
    setIsLoading(true);
    try {
      let queryDate;
      let queryDateFrom = fromDate;
      let queryDateTo = toDate;
      let querySpecificDates;

      if (filters.specificDates.length === 1) {
        queryDate = filters.specificDates[0];
        queryDateFrom = undefined;
        queryDateTo = undefined;
      } else if (filters.specificDates.length > 1) {
        querySpecificDates = filters.specificDates.join(",");
        queryDateFrom = undefined;
        queryDateTo = undefined;
      }

      const response = await api.getPayrollExpenses({
        market_id: selectedMarket || undefined,
        store_id: filters.storeId || undefined,
        category: "payroll",
        status: filters.status === "all" ? undefined : filters.status,
        audit_status:
          filters.auditStatus === "all" ? undefined : filters.auditStatus,
        payment_status:
          filters.paymentStatus === "all" ? undefined : filters.paymentStatus,
        date_period:
          filters.datePeriod === "all" ? undefined : filters.datePeriod,
        date: queryDate,
        date_from: queryDateFrom,
        date_to: queryDateTo,
        specific_dates: querySpecificDates,
        search: debouncedSearch || undefined,
        page: filters.page,
        limit: ROWS_PER_PAGE,
      });

      if (seq !== fetchSeqRef.current) return;

      const dataRows = response.data || [];
      setRows(dataRows);
      setTotalPages(Math.max(1, response.pagination?.totalPages || 1));
      setGrandTotal(response.summary?.totalAmount || 0);

      const allDates = response.summary?.availableDates || [];
      setAvailableDatesInMonth(
        allDates.filter((d) => String(d).startsWith(monthPrefix)),
      );

      if (response.summary?.availableDatePeriods) {
        setAvailableDatePeriods(response.summary.availableDatePeriods);
      }

      setPageTotal(
        dataRows.reduce(
          (sum, r) => sum + num(r.net_final_pay ?? r.amount ?? 0),
          0,
        ),
      );
    } catch (err) {
      if (seq !== fetchSeqRef.current) return;
      console.error("Failed to load payroll history:", err);
      toast.error("Couldn't load payroll history. Please try again.");
    } finally {
      if (seq === fetchSeqRef.current) setIsLoading(false);
    }
  }, [
    selectedMarket,
    filters.storeId,
    filters.status,
    filters.auditStatus,
    filters.paymentStatus,
    filters.datePeriod,
    filters.specificDates,
    filters.page,
    fromDate,
    toDate,
    monthPrefix,
    debouncedSearch,
  ]);

  useEffect(() => {
    fetchPayroll();
  }, [fetchPayroll]);

  const handleResetFilters = () => {
    const resetState = buildDefaultFilters(curYear, curMonth, selectedStore);
    setFilters(resetState);
    setDebouncedSearch("");
  };

  const handleExport = () => {
    if (rows.length === 0) {
      toast.error("There are no records on this page to export.");
      return;
    }

    const header = [
      "Employee",
      "NTID",
      "Date",
      "Market",
      "Store",
      "Period",
      "Pay Type",
      "Active Rate/Salary",
      "Final Pay",
      "MM Paid Amount",
      "Payment Status",
      "Status",
      "Audit Status",
    ];

    const lines = [
      header.map(csvCell).join(","),
      ...rows.map((r) => {
        const activeRate =
          r.pay_type === "salaried"
            ? num(r.salary_hike) > 0
              ? r.salary_hike
              : r.salary
            : num(r.pay_rate_hike) > 0
              ? r.pay_rate_hike
              : r.pay_rate;

        return [
          r.employee_name ?? "",
          r.employee_ntid ?? "",
          toISO(r.date),
          r.market ?? "",
          r.store ?? "",
          r.date_period || "",
          r.pay_type || "-",
          activeRate || 0,
          num(r.net_final_pay ?? r.amount ?? 0),
          r.add_amount_by_mm || 0,
          r.payment_status || "pending",
          r.status || "pending",
          r.audit_status || "pending",
        ]
          .map(csvCell)
          .join(",");
      }),
    ];

    downloadCSV(`payroll-history-page-${filters.page}.csv`, lines.join("\n"));
  };

  const handleActionSuccess = () => {
    fetchPayroll();
    refreshPendingBadge?.();
  };

  return (
    <section className="p-4 sm:p-6 space-y-6 max-w-[1600px] mx-auto relative">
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
              placeholder="Search employee name, NTID, code, or notes..."
              value={filters.searchTerm}
              onChange={(e) =>
                setFilters((prev) => ({ ...prev, searchTerm: e.target.value }))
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

        <div className="grid gap-3.5 grid-cols-2 sm:grid-cols-4 lg:grid-cols-9 items-end">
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

          <div className="col-span-2 lg:col-span-2">
            <label className="block text-[11px] font-bold text-slate-500 uppercase tracking-wide mb-1">
              Pay Period
            </label>
            <select
              className="border border-indigo-300 bg-indigo-50 rounded-md px-3 py-2 text-sm w-full font-medium text-indigo-900 focus:outline-none focus:ring-1 focus:ring-indigo-500"
              value={filters.datePeriod}
              onChange={(e) => updateFilters({ datePeriod: e.target.value })}
            >
              <option value="all">All Pay Periods</option>
              {availableDatePeriods.map((dp) => (
                <option key={dp} value={dp}>
                  {dp}
                </option>
              ))}
            </select>
          </div>

          <div>
            <label className="block text-[11px] font-bold text-slate-500 uppercase tracking-wide mb-1">
              Payment
            </label>
            <select
              className="border border-slate-300 rounded-md px-3 py-2 text-sm w-full focus:outline-none focus:ring-1 focus:ring-indigo-500 bg-white"
              value={filters.paymentStatus}
              onChange={(e) => updateFilters({ paymentStatus: e.target.value })}
            >
              <option value="all">All</option>
              <option value="pending">Pending</option>
              <option value="paid">Paid</option>
            </select>
          </div>

          <div>
            <label className="block text-[11px] font-bold text-slate-500 uppercase tracking-wide mb-1">
              Approval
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
              Audit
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

      {/* Payroll History Table */}
      <div className="bg-white rounded-xl shadow-sm border border-slate-200 p-4">
        <div className="flex flex-col sm:flex-row items-start sm:items-center justify-between mb-4 gap-2">
          <div className="flex items-center gap-3 flex-wrap">
            <h1 className="text-lg font-bold text-slate-800">
              Payroll History
            </h1>
            <span className="text-xs font-semibold bg-slate-100 text-slate-600 px-3 py-1 rounded-full">
              {isLoading ? "Loading..." : `${rows.length} shown`}
            </span>
            <span className="text-xs text-slate-400">
              Select a row to open the full payslip breakdown
            </span>
          </div>
          <span className="text-sm font-bold bg-indigo-50 text-indigo-700 border border-indigo-100 px-4 py-1.5 rounded-full">
            Filtered Total: ${fmt2(grandTotal)}
          </span>
        </div>

        <PayrollTable
          rows={rows}
          variant="history"
          isLoading={isLoading}
          grandTotal={grandTotal}
          pageTotal={pageTotal}
          emptyMessage="No payroll entries match your current filters."
          onViewRow={(row) =>
            navigate(`/cashflow/payroll-history/${row.id}`, {
              state: { payroll: row },
            })
          }
          renderActions={(r) =>
            canManagePayment ? (
              <>
                <button
                  type="button"
                  onClick={(e) => {
                    e.stopPropagation();
                    setActiveIssueRow(r);
                  }}
                  title="Report an issue"
                  aria-label="Report an issue"
                  className="text-amber-600 bg-amber-50 rounded p-1.5 hover:bg-amber-100 transition-colors"
                >
                  <svg
                    className="w-4 h-4"
                    fill="none"
                    viewBox="0 0 24 24"
                    strokeWidth={2.2}
                    stroke="currentColor"
                  >
                    <path
                      strokeLinecap="round"
                      strokeLinejoin="round"
                      d="M12 9v2m0 4h.01m-6.938 4h13.856c1.54 0 2.502-1.667 1.732-3L13.732 4c-.77-1.333-2.694-1.333-3.464 0L3.34 16c-.77 1.333.192 3 1.732 3z"
                    />
                  </svg>
                </button>

                {r.status === "approved" && r.payment_status !== "paid" && (
                  <button
                    type="button"
                    onClick={(e) => {
                      e.stopPropagation();
                      setActivePaidRow(r);
                    }}
                    title="Mark as paid"
                    aria-label="Mark as paid"
                    className="text-emerald-600 bg-emerald-50 rounded p-1.5 hover:bg-emerald-100 transition-colors"
                  >
                    <svg
                      className="w-4 h-4"
                      fill="none"
                      viewBox="0 0 24 24"
                      strokeWidth={2.2}
                      stroke="currentColor"
                    >
                      <path
                        strokeLinecap="round"
                        strokeLinejoin="round"
                        d="M9 12l2 2 4-4m6 2a9 9 0 11-18 0 9 9 0 0118 0z"
                      />
                    </svg>
                  </button>
                )}
              </>
            ) : null
          }
        />

        <div className="flex items-center justify-between pt-4">
          <span className="text-xs font-semibold text-slate-500">
            Page {filters.page} of {totalPages}
          </span>
          <div className="flex gap-2">
            <button
              type="button"
              onClick={() =>
                updateFilters({ page: Math.max(1, filters.page - 1) })
              }
              disabled={filters.page <= 1 || isLoading}
              className="px-4 py-1.5 bg-slate-100 hover:bg-slate-200 text-slate-700 rounded-md text-xs font-semibold disabled:opacity-50 transition-colors"
            >
              Previous
            </button>
            <button
              type="button"
              onClick={() =>
                updateFilters({ page: Math.min(totalPages, filters.page + 1) })
              }
              disabled={filters.page >= totalPages || isLoading}
              className="px-4 py-1.5 bg-slate-100 hover:bg-slate-200 text-slate-700 rounded-md text-xs font-semibold disabled:opacity-50 transition-colors"
            >
              Next
            </button>
          </div>
        </div>
      </div>

      <IssuePayrollModal
        row={activeIssueRow}
        selectedMarket={selectedMarket}
        onClose={() => setActiveIssueRow(null)}
        onSuccess={handleActionSuccess}
        onBookClosed={() => setShowClosedPopup(true)}
      />

      <MarkPaidModal
        row={activePaidRow}
        selectedMarket={selectedMarket}
        onClose={() => setActivePaidRow(null)}
        onSuccess={handleActionSuccess}
        onBookClosed={() => setShowClosedPopup(true)}
      />

      <BookClosedPopup
        isOpen={showClosedPopup}
        onClose={() => setShowClosedPopup(false)}
      />
    </section>
  );
}
