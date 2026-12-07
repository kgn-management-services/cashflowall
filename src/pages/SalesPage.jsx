// src/pages/SalesPage.jsx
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
import { fmt2, num, toISO, downloadCSV } from "../utils/utils.js";
import SpecificDayFilter from "../components/SpecificDayFilter.jsx";
import ChargebackEntryModal from "../components/ChargebackEntryModal.jsx";
import BookClosedPopup from "../components/BookClosedPopup.jsx";

const ROWS_PER_PAGE = 20;
const STORAGE_KEY = "cashflow_sales_history_filters";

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

const EMPTY_TOTALS = {
  cash: 0,
  pos_cashinbank: 0,
  pos_debit: 0,
  pos_debitinbank: 0,
  qpay: 0,
  qpay_inbank: 0,
  adjustment_amount: 0,
  chargeback_total: 0,
  total_sales: 0,
};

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

export default function SalesPage() {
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
  const [isLoading, setIsLoading] = useState(true);
  const [availableStores, setAvailableStores] = useState([]);
  const [availableDatesInMonth, setAvailableDatesInMonth] = useState([]);
  const [grandTotals, setGrandTotals] = useState(EMPTY_TOTALS);

  const [cbModalOpen, setCbModalOpen] = useState(false);
  const [cbInitialData, setCbInitialData] = useState(null);
  const [showClosedPopup, setShowClosedPopup] = useState(false);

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

  // Load stores with cancellation guard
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

  const fetchSales = useCallback(async () => {
    const seq = ++fetchSeqRef.current;
    setIsLoading(true);
    try {
      let querySpecificDates;
      let queryDateFrom = fromDate;
      let queryDateTo = toDate;

      if (filters.specificDates.length > 0) {
        querySpecificDates = filters.specificDates.join(",");
        queryDateFrom = undefined;
        queryDateTo = undefined;
      }

      const response = await api.getAdminSalesAll({
        market_id: selectedMarket || undefined,
        store_id: filters.storeId || undefined,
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
      setGrandTotals(response.summary?.totals || EMPTY_TOTALS);

      if (filters.specificDates.length === 0) {
        setAvailableDatesInMonth(response.summary?.availableDates || []);
      }
    } catch (err) {
      if (seq !== fetchSeqRef.current) return;
      console.error("Failed to fetch sales data:", err);
      toast.error("Couldn't load sales data. Please try again.");
    } finally {
      if (seq === fetchSeqRef.current) setIsLoading(false);
    }
  }, [
    selectedMarket,
    filters.storeId,
    filters.specificDates,
    filters.page,
    fromDate,
    toDate,
    debouncedSearch,
  ]);

  useEffect(() => {
    fetchSales();
  }, [fetchSales]);

  const handleResetFilters = () => {
    setFilters(buildDefaultFilters(curYear, curMonth, selectedStore));
    setDebouncedSearch("");
  };

  const openChargebackForRow = (r) => {
    setCbInitialData({
      pos_data_id: r.id,
      market_id: r.market_id,
      store_id: r.store_id,
      date: toISO(r.date),
      chargeback_amount: "",
      notes: "",
    });
    setCbModalOpen(true);
  };

  const handleExport = () => {
    if (!rows.length) {
      toast.error("There are no sales records on this page to export.");
      return;
    }

    const headers = [
      "Date",
      "Market",
      "Store",
      "POS Cash",
      "Cash in Bank",
      "POS Debit",
      "Debit in Bank",
      "QPay",
      "QPay in Bank",
      "Adjustment",
      "Total Sales",
      "Chargebacks",
      "Notes",
    ];

    const lines = [
      headers.map(csvCell).join(","),
      ...rows.map((r) => {
        const cash = num(r.pos_cash);
        const debit = num(r.pos_debit);
        const qpay = num(r.qpay_payment);
        return [
          toISO(r.date),
          r.market ?? "",
          r.store ?? "",
          cash,
          num(r.pos_cashinbank ?? r.cashinbank),
          debit,
          num(r.pos_debitinbank),
          qpay,
          num(r.qpay_inbank),
          num(r.adjustment_amount),
          cash + debit + qpay,
          num(r.chargeback_total),
          r.notes ?? "",
        ]
          .map(csvCell)
          .join(",");
      }),
    ];

    downloadCSV(
      `sales_page_${filters.page}_${filters.year}_${pad2(filters.month)}.csv`,
      lines.join("\n"),
    );
  };

  return (
    <section className="p-4 sm:p-6 space-y-6 max-w-[1600px] mx-auto relative">
      {/* Filters */}
      <div className="bg-white rounded-xl shadow-sm border border-slate-200 p-4">
        <div className="mb-4 flex flex-col sm:flex-row gap-3 items-stretch sm:items-center justify-between border-b border-slate-100 pb-4">
          <input
            type="text"
            placeholder="Search by market, store, or notes..."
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
              className="bg-slate-100 hover:bg-slate-200 text-slate-700 font-semibold text-sm px-4 py-2 rounded-lg transition-colors whitespace-nowrap"
            >
              Reset Filters
            </button>
            <button
              type="button"
              onClick={handleExport}
              disabled={rows.length === 0 || isLoading}
              className="bg-slate-800 hover:bg-slate-900 disabled:opacity-50 text-white font-semibold text-sm px-5 py-2 rounded-lg whitespace-nowrap shadow-sm transition-colors"
            >
              Export Page CSV
            </button>
          </div>
        </div>

        <div className="grid gap-4 grid-cols-2 sm:grid-cols-4 items-end">
          <div>
            <label className="block text-[11px] font-bold text-slate-500 uppercase mb-1">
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
        </div>
      </div>

      {/* Data Table */}
      <div className="bg-white rounded-xl shadow-sm border border-slate-200 p-4">
        <div className="flex flex-col sm:flex-row items-start sm:items-center justify-between mb-4 gap-2">
          <div className="flex items-center gap-3">
            <h1 className="text-lg font-bold text-slate-800">Sales History</h1>
            <span className="text-xs font-semibold bg-slate-100 text-slate-600 px-3 py-1 rounded-full">
              {isLoading ? "Loading..." : `${rows.length} shown`}
            </span>
          </div>
          <span className="text-sm font-bold bg-indigo-50 text-indigo-700 border border-indigo-100 px-4 py-1.5 rounded-full">
            Filtered Total: ${fmt2(grandTotals.total_sales)}
          </span>
        </div>

        <div className="overflow-x-auto rounded-lg border border-slate-200 custom-scrollbar">
          <table className="w-full text-left text-xs whitespace-nowrap">
            <thead className="bg-slate-50 text-slate-500 font-bold uppercase tracking-wider border-b border-slate-200">
              <tr>
                <th className="px-3 py-3 sticky left-0 bg-slate-50 z-20 border-r">
                  Date
                </th>
                <th className="px-3 py-3 border-r">Market / Store</th>
                <th className="px-3 py-3 text-right">POS Cash</th>
                <th className="px-3 py-3 text-right bg-slate-100/70">
                  Cash in Bank
                </th>
                <th className="px-3 py-3 text-right">POS Debit</th>
                <th className="px-3 py-3 text-right bg-slate-100/70">
                  Debit in Bank
                </th>
                <th className="px-3 py-3 text-right">QPay</th>
                <th className="px-3 py-3 text-right bg-slate-100/70">
                  QPay in Bank
                </th>
                <th className="px-3 py-3 text-right">Adjustment</th>
                <th className="px-3 py-3 text-right font-extrabold text-indigo-700 bg-indigo-50/50">
                  Total Sales
                </th>
                <th className="px-3 py-3 text-right text-rose-700 bg-rose-50/40">
                  Chargebacks
                </th>
                <th className="px-3 py-3">Notes</th>
                <th className="px-3 py-3 text-center">Action</th>
              </tr>
            </thead>
            <tbody className="divide-y divide-slate-100 bg-white">
              {isLoading ? (
                Array.from({ length: 6 }).map((_, rIdx) => (
                  <tr key={rIdx} className="h-12">
                    {Array.from({ length: 13 }).map((__, cIdx) => (
                      <td key={cIdx} className="px-3 py-3">
                        <div className="h-3.5 bg-slate-200/80 rounded animate-pulse w-full max-w-[84px]" />
                      </td>
                    ))}
                  </tr>
                ))
              ) : rows.length === 0 ? (
                <tr>
                  <td colSpan={13} className="py-12 text-center text-slate-500">
                    No sales records match your current filters.
                  </td>
                </tr>
              ) : (
                rows.map((r, idx) => {
                  const cash = num(r.pos_cash);
                  const debit = num(r.pos_debit);
                  const qpay = num(r.qpay_payment);
                  const total = cash + debit + qpay;

                  return (
                    <tr
                      key={r.id ?? r.unique_id ?? idx}
                      onClick={() =>
                        r.id &&
                        navigate(`/cashflow/sales/${r.id}`, {
                          state: { sale: r },
                        })
                      }
                      title="Click to open sale details"
                      className="group hover:bg-indigo-50/40 transition-colors cursor-pointer"
                    >
                      <td className="px-3 py-2.5 sticky left-0 bg-white group-hover:bg-indigo-50 z-10 border-r font-semibold text-indigo-700 group-hover:underline">
                        {toISO(r.date)}
                      </td>
                      <td className="px-3 py-2.5 border-r">
                        <div className="font-bold text-slate-800">
                          {r.store ?? "—"}
                        </div>
                        <div className="text-[10px] text-slate-400">
                          {r.market ?? "—"}
                        </div>
                      </td>
                      <td className="px-3 py-2.5 text-right font-mono text-slate-700">
                        ${fmt2(cash)}
                      </td>
                      <td className="px-3 py-2.5 text-right font-mono bg-slate-50/60">
                        ${fmt2(r.pos_cashinbank ?? r.cashinbank)}
                      </td>
                      <td className="px-3 py-2.5 text-right font-mono text-slate-700">
                        ${fmt2(debit)}
                      </td>
                      <td className="px-3 py-2.5 text-right font-mono bg-slate-50/60">
                        ${fmt2(r.pos_debitinbank)}
                      </td>
                      <td className="px-3 py-2.5 text-right font-mono text-slate-700">
                        ${fmt2(qpay)}
                      </td>
                      <td className="px-3 py-2.5 text-right font-mono bg-slate-50/60">
                        ${fmt2(r.qpay_inbank)}
                      </td>
                      <td className="px-3 py-2.5 text-right font-mono text-amber-700">
                        ${fmt2(r.adjustment_amount)}
                      </td>
                      <td className="px-3 py-2.5 text-right font-mono font-extrabold text-indigo-700 bg-indigo-50/20">
                        ${fmt2(total)}
                      </td>
                      <td className="px-3 py-2.5 text-right font-mono font-bold text-rose-700 bg-rose-50/20">
                        {num(r.chargeback_total) > 0
                          ? `$${fmt2(r.chargeback_total)}`
                          : "—"}
                      </td>
                      <td
                        className="px-3 py-2.5 max-w-[160px] truncate text-slate-500"
                        title={r.notes || undefined}
                      >
                        {r.notes || "—"}
                      </td>
                      <td
                        className="px-3 py-2.5 text-center"
                        onClick={(e) => e.stopPropagation()}
                      >
                        <div className="flex items-center justify-center gap-1.5">
                          <button
                            type="button"
                            onClick={() =>
                              r.id &&
                              navigate(`/cashflow/sales/${r.id}`, {
                                state: { sale: r },
                              })
                            }
                            className="px-2.5 py-1 bg-indigo-50 hover:bg-indigo-100 text-indigo-700 border border-indigo-200 rounded text-[11px] font-semibold transition-colors"
                          >
                            View
                          </button>
                          <button
                            type="button"
                            onClick={() => openChargebackForRow(r)}
                            className="px-2.5 py-1 bg-rose-50 hover:bg-rose-100 text-rose-700 border border-rose-200 rounded text-[11px] font-semibold transition-colors"
                          >
                            + Chargeback
                          </button>
                        </div>
                      </td>
                    </tr>
                  );
                })
              )}
            </tbody>
            <tfoot>
              <tr className="bg-indigo-50/30 border-t border-indigo-100 uppercase">
                <td
                  colSpan={2}
                  className="px-3 py-3 text-right font-extrabold text-indigo-900"
                >
                  Filtered Grand Total:
                </td>
                <td className="px-3 py-3 text-right font-bold font-mono text-indigo-800">
                  ${fmt2(grandTotals.cash)}
                </td>
                <td className="px-3 py-3 text-right font-bold font-mono text-indigo-800">
                  ${fmt2(grandTotals.pos_cashinbank ?? grandTotals.cashinbank)}
                </td>
                <td className="px-3 py-3 text-right font-bold font-mono text-indigo-800">
                  ${fmt2(grandTotals.pos_debit ?? grandTotals.card)}
                </td>
                <td className="px-3 py-3 text-right font-bold font-mono text-indigo-800">
                  ${fmt2(grandTotals.pos_debitinbank)}
                </td>
                <td className="px-3 py-3 text-right font-bold font-mono text-indigo-800">
                  ${fmt2(grandTotals.qpay)}
                </td>
                <td className="px-3 py-3 text-right font-bold font-mono text-indigo-800">
                  ${fmt2(grandTotals.qpay_inbank)}
                </td>
                <td className="px-3 py-3 text-right font-bold font-mono text-amber-800">
                  ${fmt2(grandTotals.adjustment_amount)}
                </td>
                <td className="px-3 py-3 text-right font-extrabold font-mono text-indigo-900 bg-indigo-100/50">
                  ${fmt2(grandTotals.total_sales)}
                </td>
                <td className="px-3 py-3 text-right font-bold font-mono text-rose-800 bg-rose-50/40">
                  ${fmt2(grandTotals.chargeback_total)}
                </td>
                <td colSpan={2} />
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

      <ChargebackEntryModal
        isOpen={cbModalOpen}
        onClose={() => {
          setCbModalOpen(false);
          setCbInitialData(null);
        }}
        onSuccess={fetchSales}
        onBookClosed={() => setShowClosedPopup(true)}
        marketId={cbInitialData?.market_id || selectedMarket}
        availableStores={availableStores}
        initialData={cbInitialData}
      />

      <BookClosedPopup
        isOpen={showClosedPopup}
        onClose={() => setShowClosedPopup(false)}
      />
    </section>
  );
}
