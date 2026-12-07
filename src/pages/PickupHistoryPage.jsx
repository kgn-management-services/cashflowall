// src/pages/PickupHistoryPage.jsx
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
import { toISO, fmt2, num, downloadCSV } from "../utils/utils.js";
import SpecificDayFilter from "../components/SpecificDayFilter.jsx";
import TruncatedTooltip from "../components/TruncatedTooltip.jsx";

const ROWS_PER_PAGE = 20;
const STORAGE_KEY = "cashflow_pickup_history_filters";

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

function buildDefaultFilters(year, month, storeId) {
  return {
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
    return {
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

export default function PickupHistoryPage({ navParams }) {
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
  const [grandTotals, setGrandTotals] = useState({
    cash_entry: 0,
    total_amount: 0,
  });
  const [isLoading, setIsLoading] = useState(true);
  const [availableStores, setAvailableStores] = useState([]);
  const [availableDatesInMonth, setAvailableDatesInMonth] = useState([]);

  const fetchSeqRef = useRef(0);
  const prevMarketRef = useRef(selectedMarket);
  const prevStoreRef = useRef(selectedStore);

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
      // ignore storage quota errors
    }
  }, [filters]);

  useEffect(() => {
    if (navParams?.focus === "pending") {
      updateFilters({ status: "pending", auditStatus: "pending" });
    }
  }, [navParams, updateFilters]);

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
        if (active) setAvailableStores([]);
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

  const { fromDate, toDate, monthPrefix } = useMemo(() => {
    const lastDay = daysInMonth(filters.year, filters.month);
    const prefix = `${filters.year}-${pad2(filters.month)}-`;
    return {
      fromDate: `${prefix}01`,
      toDate: `${prefix}${pad2(lastDay)}`,
      monthPrefix: prefix,
    };
  }, [filters.year, filters.month]);

  const fetchHistory = useCallback(async () => {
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

      const response = await api.listMarketCash({
        market_id: selectedMarket || undefined,
        store_id: filters.storeId || undefined,
        status: filters.status === "all" ? undefined : filters.status,
        audit_status:
          filters.auditStatus === "all" ? undefined : filters.auditStatus,
        date: queryDate,
        date_from: queryDateFrom,
        date_to: queryDateTo,
        specific_dates: querySpecificDates,
        search: debouncedSearch || undefined,
        page: filters.page,
        limit: ROWS_PER_PAGE,
      });

      if (seq !== fetchSeqRef.current) return;

      setRows(response.data || []);
      setTotalPages(Math.max(1, response.pagination?.totalPages || 1));
      setGrandTotals(
        response.summary?.totals || { cash_entry: 0, total_amount: 0 },
      );

      if (filters.specificDates.length === 0) {
        const allDates = response.summary?.availableDates || [];
        setAvailableDatesInMonth(
          allDates.filter((d) => String(d).startsWith(monthPrefix)),
        );
      }
    } catch (err) {
      if (seq !== fetchSeqRef.current) return;
      console.error("Failed to load pickup history:", err);
      toast.error("Couldn't load pickup history. Please try again.");
    } finally {
      if (seq === fetchSeqRef.current) setIsLoading(false);
    }
  }, [
    selectedMarket,
    filters.storeId,
    filters.status,
    filters.auditStatus,
    filters.specificDates,
    filters.page,
    fromDate,
    toDate,
    monthPrefix,
    debouncedSearch,
  ]);

  useEffect(() => {
    fetchHistory();
  }, [fetchHistory]);

  const handleResetFilters = () => {
    setFilters(buildDefaultFilters(curYear, curMonth, selectedStore));
    setDebouncedSearch("");
  };

  const handleExport = () => {
    if (!rows.length) {
      toast.error("There are no pickup records on this page to export.");
      return;
    }
    const header = [
      "Date",
      "Market",
      "Store",
      "Pickup Amount",
      "Total Amount",
      "Notes",
      "Status",
      "Reason",
      "Audit Status",
      "Audit By",
    ];
    const lines = [
      header.map(csvCell).join(","),
      ...rows.map((r) =>
        [
          toISO(r.date),
          r.market || "",
          r.store || "Market-Level",
          num(r.cash_entry),
          num(r.total_amount),
          r.notes || "",
          r.status || "pending",
          r.reason || "",
          r.audit_status || "pending",
          r.audit_by || "",
        ]
          .map(csvCell)
          .join(","),
      ),
    ];
    downloadCSV(`pickup-history-page-${filters.page}.csv`, lines.join("\n"));
  };

  return (
    <section className="p-4 sm:p-6 space-y-6 max-w-[1600px] mx-auto">
      {/* Filters */}
      <div className="bg-white rounded-xl shadow-sm border border-slate-200 p-4">
        <div className="mb-4 flex flex-col sm:flex-row gap-3 items-stretch sm:items-center justify-between border-b border-slate-100 pb-4">
          <input
            type="text"
            placeholder="Search by store, market, notes, or reason..."
            value={filters.searchTerm}
            onChange={(e) =>
              setFilters((prev) => ({ ...prev, searchTerm: e.target.value }))
            }
            className="w-full sm:max-w-md px-4 py-2 border border-slate-300 rounded-lg text-sm focus:ring-2 focus:ring-indigo-500 outline-none"
          />
          <div className="flex items-center gap-2 justify-end">
            <button
              type="button"
              onClick={handleResetFilters}
              className="bg-slate-100 hover:bg-slate-200 text-slate-700 font-semibold text-sm px-4 py-2 rounded-lg"
            >
              Reset Filters
            </button>
            <button
              type="button"
              onClick={handleExport}
              disabled={rows.length === 0 || isLoading}
              className="bg-slate-800 hover:bg-slate-900 disabled:opacity-50 text-white font-semibold text-sm px-5 py-2 rounded-lg shadow-sm"
            >
              Export Page CSV
            </button>
          </div>
        </div>

        <div className="grid gap-3.5 grid-cols-2 sm:grid-cols-3 lg:grid-cols-6 items-end">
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
              Store
            </label>
            <select
              className="border border-slate-300 rounded-md px-3 py-2 text-sm w-full bg-white"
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
            <label className="block text-[11px] font-bold text-slate-500 uppercase mb-1">
              Year
            </label>
            <select
              className="border border-slate-300 rounded-md px-3 py-2 text-sm w-full bg-white"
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
            <label className="block text-[11px] font-bold text-slate-500 uppercase mb-1">
              Status
            </label>
            <select
              className="border border-slate-300 rounded-md px-3 py-2 text-sm w-full bg-white"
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
            <label className="block text-[11px] font-bold text-slate-500 uppercase mb-1">
              Audit Status
            </label>
            <select
              className="border border-slate-300 rounded-md px-3 py-2 text-sm w-full bg-white"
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

      {/* Table */}
      <div className="bg-white rounded-xl shadow-sm border border-slate-200 p-4">
        <div className="flex flex-col sm:flex-row items-start sm:items-center justify-between mb-4 gap-2">
          <div className="flex items-center gap-3 flex-wrap">
            <h1 className="text-lg font-bold text-slate-800">
              Pick Up History
            </h1>
            <span className="text-xs font-semibold bg-slate-100 text-slate-600 px-3 py-1 rounded-full">
              {isLoading ? "Loading..." : `${rows.length} shown`}
            </span>
            <span className="text-xs text-slate-400">
              Select a row to view details, approve, or audit
            </span>
          </div>
          <span className="text-sm font-bold bg-indigo-50 text-indigo-700 border border-indigo-100 px-4 py-1.5 rounded-full">
            Filtered Total: ${fmt2(grandTotals.total_amount)}
          </span>
        </div>

        <div className="overflow-x-auto rounded-lg border border-slate-200">
          <table className="w-full text-left text-xs whitespace-nowrap">
            <thead className="bg-slate-50 text-slate-500 font-bold uppercase tracking-wider border-b border-slate-200">
              <tr>
                <th className="px-4 py-3">Date</th>
                <th className="px-4 py-3">Market / Store</th>
                <th className="px-4 py-3 text-right">Pickup Amount</th>
                <th className="px-4 py-3 text-right bg-indigo-50/60 text-indigo-900">
                  Total Amount
                </th>
                <th className="px-4 py-3">Notes</th>
                <th className="px-4 py-3 text-center">Status</th>
                <th className="px-4 py-3 text-center">Audit</th>
              </tr>
            </thead>
            <tbody className="divide-y divide-slate-100 bg-white">
              {isLoading ? (
                Array.from({ length: 6 }).map((_, rIdx) => (
                  <tr key={rIdx} className="h-12">
                    {Array.from({ length: 7 }).map((__, cIdx) => (
                      <td key={cIdx} className="px-4 py-3">
                        <div className="h-3.5 bg-slate-200/80 rounded animate-pulse w-full max-w-[100px]" />
                      </td>
                    ))}
                  </tr>
                ))
              ) : rows.length === 0 ? (
                <tr>
                  <td colSpan={7} className="py-12 text-center text-slate-500">
                    No pickup records match your current filters.
                  </td>
                </tr>
              ) : (
                rows.map((r) => {
                  const isAudited =
                    String(r.audit_status || "").toLowerCase() === "audited";
                  return (
                    <tr
                      key={r.id}
                      onClick={() =>
                        navigate(`/cashflow/pickup-history/${r.id}`, {
                          state: { pickup: r },
                        })
                      }
                      className="hover:bg-indigo-50/40 cursor-pointer transition-colors"
                    >
                      <td className="px-4 py-2.5 font-medium text-slate-700">
                        {toISO(r.date)}
                      </td>
                      <td className="px-4 py-2.5">
                        <div className="font-semibold text-slate-800">
                          {r.store || "Market-Level"}
                        </div>
                        <div className="text-[10px] text-slate-400">
                          {r.market || "—"}
                        </div>
                      </td>
                      <td className="px-4 py-2.5 text-right font-mono font-semibold text-slate-700">
                        ${fmt2(r.cash_entry)}
                      </td>
                      <td className="px-4 py-2.5 text-right font-mono font-extrabold text-indigo-800 bg-indigo-50/30">
                        ${fmt2(r.total_amount)}
                      </td>
                      <td className="px-4 py-2.5 text-slate-600">
                        <TruncatedTooltip
                          text={r.notes}
                          maxWidth="max-w-[180px]"
                          placeholder="—"
                        />
                      </td>
                      <td className="px-4 py-2.5 text-center">
                        <span
                          className={`inline-flex px-2 py-0.5 rounded text-[10px] font-bold uppercase ${
                            r.status === "approved"
                              ? "bg-emerald-100 text-emerald-700"
                              : r.status === "rejected"
                                ? "bg-rose-100 text-rose-700"
                                : "bg-amber-100 text-amber-800"
                          }`}
                        >
                          {r.status || "pending"}
                        </span>
                      </td>
                      <td className="px-4 py-2.5 text-center">
                        <span
                          className={`inline-flex px-2 py-0.5 rounded text-[10px] font-bold uppercase ${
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
                    </tr>
                  );
                })
              )}
            </tbody>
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
                updateFilters({ page: Math.max(1, filters.page - 1) })
              }
              disabled={filters.page <= 1 || isLoading}
              className="px-4 py-1.5 bg-slate-100 hover:bg-slate-200 text-slate-700 rounded-md text-xs font-semibold disabled:opacity-50"
            >
              Previous
            </button>
            <button
              type="button"
              onClick={() =>
                updateFilters({ page: Math.min(totalPages, filters.page + 1) })
              }
              disabled={filters.page >= totalPages || isLoading}
              className="px-4 py-1.5 bg-slate-100 hover:bg-slate-200 text-slate-700 rounded-md text-xs font-semibold disabled:opacity-50"
            >
              Next
            </button>
          </div>
        </div>
      </div>
    </section>
  );
}
