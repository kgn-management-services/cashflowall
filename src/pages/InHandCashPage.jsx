// src/pages/InHandCashPage.jsx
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
import { todayCST, fmt2, num, toISO, downloadCSV } from "../utils/utils.js";

import SpecificDayFilter from "../components/SpecificDayFilter.jsx";
import BookClosedPopup from "../components/BookClosedPopup.jsx";
import TruncatedTooltip from "../components/TruncatedTooltip.jsx";
import NumericInput from "../components/NumericInput.jsx";

const ROWS_PER_PAGE = 20;

const WRITER_ROLES = new Set([
  "admin",
  "super_admin",
  "market_manager",
  "expense_commission_manager",
]);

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
function isBookClosedError(err) {
  const code = err?.response?.data?.error || err?.error;
  const msg = String(err?.response?.data?.message || err?.message || "");
  return code === "BOOK_CLOSED" || msg.toLowerCase().includes("book closed");
}
function getErrorMessage(err, fallback) {
  return (
    err?.response?.data?.error ||
    err?.response?.data?.message ||
    err?.message ||
    fallback
  );
}
function csvCell(val) {
  const str = String(val ?? "");
  const safe = /^[=+\-@\t\r]/.test(str) ? `'${str}` : str;
  return `"${safe.replaceAll('"', '""')}"`;
}

function EditPickupModal({ isOpen, onClose, record, onSave }) {
  const [amount, setAmount] = useState("");
  const [notes, setNotes] = useState("");
  const [isSaving, setIsSaving] = useState(false);

  useEffect(() => {
    if (record) {
      setAmount(String(num(record.cash_entry)));
      setNotes(record.notes || "");
    }
  }, [record]);

  useEffect(() => {
    if (!isOpen) return;
    const onKeyDown = (e) => {
      if (e.key === "Escape" && !isSaving) onClose();
    };
    window.addEventListener("keydown", onKeyDown);
    return () => window.removeEventListener("keydown", onKeyDown);
  }, [isOpen, isSaving, onClose]);

  if (!isOpen || !record) return null;

  const handleSave = async (e) => {
    e.preventDefault();
    if (isSaving) return;

    const parsedAmount = parseFloat(String(amount).replace(/[$,\s]/g, ""));
    if (Number.isNaN(parsedAmount) || parsedAmount <= 0) {
      toast.error("Enter a pickup amount greater than $0.");
      return;
    }

    setIsSaving(true);
    try {
      await onSave(record, parsedAmount, notes.trim());
    } finally {
      setIsSaving(false);
    }
  };

  return (
    <div
      role="dialog"
      aria-modal="true"
      className="fixed inset-0 z-50 flex items-center justify-center bg-slate-900/50 backdrop-blur-sm p-4"
      onClick={(e) => {
        if (e.target === e.currentTarget && !isSaving) onClose();
      }}
    >
      <div className="bg-white rounded-2xl shadow-xl w-full max-w-sm overflow-hidden">
        <div className="px-6 py-4 border-b border-slate-100 bg-slate-50">
          <h3 className="text-lg font-bold text-slate-800">
            Edit Pick Up Amount
          </h3>
        </div>
        <form onSubmit={handleSave}>
          <div className="p-6 space-y-4">
            <div>
              <p className="text-xs text-slate-500 font-medium mb-0.5">
                Editing entry for:
              </p>
              <p className="text-sm font-bold text-slate-700">
                {record.store || "Market-Level"} &bull; {toISO(record.date)}
              </p>
            </div>
            <div>
              <label className="block text-[11px] uppercase font-bold text-slate-500 mb-1.5 tracking-wider">
                New Pick Up Amount ($) *
              </label>
              <NumericInput
                step="0.01"
                min="0.01"
                disabled={isSaving}
                value={amount}
                onChange={(e) => setAmount(e.target.value)}
                className="border border-slate-300 rounded-lg px-3 py-2 text-base w-full outline-none font-mono font-bold focus:ring-2 focus:ring-indigo-500"
                placeholder="0.00"
                autoFocus
                required
              />
            </div>
            <div>
              <label className="block text-[11px] uppercase font-bold text-slate-500 mb-1.5 tracking-wider">
                Notes
              </label>
              <input
                type="text"
                disabled={isSaving}
                value={notes}
                onChange={(e) => setNotes(e.target.value)}
                className="border border-slate-300 rounded-lg px-3 py-2 text-sm w-full outline-none focus:ring-2 focus:ring-indigo-500"
                placeholder="Optional notes..."
              />
            </div>
          </div>
          <div className="px-6 py-4 border-t border-slate-100 bg-slate-50 flex justify-end gap-2.5">
            <button
              type="button"
              onClick={onClose}
              disabled={isSaving}
              className="px-4 py-2 rounded-lg font-semibold text-sm text-slate-600 hover:bg-slate-200 disabled:opacity-50"
            >
              Cancel
            </button>
            <button
              type="submit"
              disabled={isSaving}
              className="px-5 py-2 rounded-lg font-semibold text-sm bg-indigo-600 text-white hover:bg-indigo-700 disabled:opacity-50"
            >
              {isSaving ? "Saving..." : "Save Changes"}
            </button>
          </div>
        </form>
      </div>
    </div>
  );
}

export default function InHandCashPage() {
  const navigate = useNavigate();
  const { selectedMarket, selectedStore, markets, refreshPendingBadge } =
    useGlobalState();
  const { user } = useAuth();

  const canWrite = WRITER_ROLES.has(user?.role);

  const displayMarketName = useMemo(
    () =>
      (markets || []).find((m) => String(m.id) === String(selectedMarket))
        ?.name || "All Markets",
    [markets, selectedMarket],
  );

  const { year: curYear, month: curMonth } = useMemo(getCurrentYearMonth, []);
  const [filters, setFilters] = useState({
    storeId: selectedStore || "",
    year: curYear,
    month: curMonth,
    status: "all",
    auditStatus: "all",
    searchTerm: "",
    specificDates: [],
    page: 1,
  });
  const [debouncedSearch, setDebouncedSearch] = useState("");

  const [availableStores, setAvailableStores] = useState([]);
  const [availableDatesInMonth, setAvailableDatesInMonth] = useState([]);
  const [rows, setRows] = useState([]);
  const [totalPages, setTotalPages] = useState(1);
  const [grandTotals, setGrandTotals] = useState({
    cash_entry: 0,
    total_amount: 0,
  });
  const [isLoading, setIsLoading] = useState(true);
  const [showClosedPopup, setShowClosedPopup] = useState(false);

  // Add / Edit Modal State
  const [isAddModalOpen, setIsAddModalOpen] = useState(false);
  const [isSaving, setIsSaving] = useState(false);
  const [editingRecord, setEditingRecord] = useState(null);

  const [date, setDate] = useState(todayCST());
  const [selectedStores, setSelectedStores] = useState([]);
  const [storeAmounts, setStoreAmounts] = useState({});
  const [globalNote, setGlobalNote] = useState("");

  const fetchSeqRef = useRef(0);
  const prevMarketRef = useRef(selectedMarket);
  const prevStoreRef = useRef(selectedStore);

  const updateFilters = useCallback((patch) => {
    setFilters((prev) => ({
      ...prev,
      ...patch,
      page: patch.page !== undefined ? patch.page : 1,
    }));
  }, []);

  const cashEntryTotal = useMemo(() => {
    const total = Object.values(storeAmounts).reduce(
      (sum, amt) => sum + (num(amt) || 0),
      0,
    );
    return fmt2(total);
  }, [storeAmounts]);

  const addStore = (storeIdStr) => {
    const storeId = parseInt(storeIdStr, 10);
    if (storeId && !selectedStores.includes(storeId)) {
      setSelectedStores((prev) => [...prev, storeId]);
      setStoreAmounts((prev) => ({ ...prev, [storeId]: "" }));
    }
  };

  const removeStore = (storeId) => {
    setSelectedStores((prev) => prev.filter((s) => s !== storeId));
    setStoreAmounts((prev) => {
      const updated = { ...prev };
      delete updated[storeId];
      return updated;
    });
  };

  const updateAmount = (storeId, val) => {
    // Allow positive decimal numbers only (up to 2 decimal places)
    const clean = val.replace(/[^0-9.]/g, "");
    if (/^\d*\.?\d{0,2}$/.test(clean) || clean === "") {
      setStoreAmounts((prev) => ({ ...prev, [storeId]: clean }));
    }
  };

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

  // Escape-to-close for Add modal
  useEffect(() => {
    if (!isAddModalOpen) return;
    const onKeyDown = (e) => {
      if (e.key === "Escape" && !isSaving) setIsAddModalOpen(false);
    };
    window.addEventListener("keydown", onKeyDown);
    return () => window.removeEventListener("keydown", onKeyDown);
  }, [isAddModalOpen, isSaving]);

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

  const fetchFiltered = useCallback(async () => {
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
        date: queryDate,
        date_from: queryDateFrom,
        date_to: queryDateTo,
        specific_dates: querySpecificDates,
        status: filters.status === "all" ? undefined : filters.status,
        audit_status:
          filters.auditStatus === "all" ? undefined : filters.auditStatus,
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
      console.error("Failed to load market cash:", err);
      toast.error("Couldn't load cash pickup records. Please try again.");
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
    fetchFiltered();
  }, [fetchFiltered]);

  const handleAddSubmit = async (e) => {
    e.preventDefault();
    if (isSaving) return;
    if (!selectedMarket) {
      toast.error("Select a market from the top bar first.");
      return;
    }
    if (selectedStores.length === 0) {
      toast.error("Add at least one store.");
      return;
    }

    // Validate all store amounts up front before sending any request
    for (const storeId of selectedStores) {
      const amt = parseFloat(storeAmounts[storeId]);
      if (Number.isNaN(amt) || amt <= 0) {
        const storeName =
          availableStores.find((s) => s.id === storeId)?.name ||
          `Store #${storeId}`;
        toast.error(`Enter an amount greater than $0 for ${storeName}.`);
        return;
      }
    }

    setIsSaving(true);
    const toastId = toast.loading("Saving pickup entries...");

    const results = await Promise.allSettled(
      selectedStores.map((storeId) =>
        api
          .createMarketCash({
            date,
            market_id: Number(selectedMarket),
            store_id: storeId,
            cash_entry: num(storeAmounts[storeId]),
            carry_forwarded_amount: 0,
            notes: globalNote.trim(),
          })
          .then(() => storeId),
      ),
    );

    const succeededIds = new Set();
    let bookClosedHit = false;
    let firstError = null;

    results.forEach((res, idx) => {
      if (res.status === "fulfilled") {
        succeededIds.add(selectedStores[idx]);
      } else {
        if (isBookClosedError(res.reason)) bookClosedHit = true;
        if (!firstError) firstError = res.reason;
      }
    });

    if (succeededIds.size > 0) {
      fetchFiltered();
      refreshPendingBadge?.();
    }

    if (bookClosedHit) {
      toast.dismiss(toastId);
      setIsAddModalOpen(false);
      setShowClosedPopup(true);
    } else if (succeededIds.size === selectedStores.length) {
      toast.success(
        `Saved ${succeededIds.size} pickup ${succeededIds.size === 1 ? "entry" : "entries"}.`,
        { id: toastId },
      );
      setIsAddModalOpen(false);
      setSelectedStores([]);
      setStoreAmounts({});
      setGlobalNote("");
      setDate(todayCST());
    } else {
      // Remove succeeded stores so retrying never creates duplicates
      setSelectedStores((prev) => prev.filter((id) => !succeededIds.has(id)));
      setStoreAmounts((prev) => {
        const next = { ...prev };
        succeededIds.forEach((id) => delete next[id]);
        return next;
      });
      toast.error(
        succeededIds.size > 0
          ? `Saved ${succeededIds.size} entries, but ${selectedStores.length - succeededIds.size} failed. Retry the remaining stores.`
          : getErrorMessage(firstError, "Couldn't save pickup entries."),
        { id: toastId },
      );
    }

    setIsSaving(false);
  };

  const handleUpdateAmount = async (record, newAmount, newNotes) => {
    const toastId = toast.loading("Updating pickup...");
    try {
      await api.updateMarketCash(record.id, {
        cash_entry: newAmount,
        notes: newNotes,
        date: toISO(record.date),
        market_id: record.market_id || selectedMarket,
      });
      toast.success("Pickup updated.", { id: toastId });
      setEditingRecord(null);
      fetchFiltered();
      refreshPendingBadge?.();
    } catch (err) {
      if (isBookClosedError(err)) {
        toast.dismiss(toastId);
        setEditingRecord(null);
        setShowClosedPopup(true);
      } else {
        toast.error(getErrorMessage(err, "Couldn't update this pickup."), {
          id: toastId,
        });
      }
    }
  };

  const handleExport = () => {
    if (!rows.length) {
      toast.error("There are no records on this page to export.");
      return;
    }
    const header = [
      "Date",
      "Market",
      "Store",
      "Pickups ($)",
      "Total Amount ($)",
      "Notes",
      "Status",
      "Audit Status",
    ];
    const lines = [
      header.map(csvCell).join(","),
      ...rows.map((r) =>
        [
          toISO(r.date),
          r.market || "-",
          r.store || "Market-Level",
          num(r.cash_entry),
          num(r.total_amount),
          r.notes || "",
          r.status || "pending",
          r.audit_status || "pending",
        ]
          .map(csvCell)
          .join(","),
      ),
    ];
    downloadCSV(`in-hand-cash-page-${filters.page}.csv`, lines.join("\n"));
  };

  const yearOptions = useMemo(
    () => Array.from({ length: 6 }, (_, i) => curYear - 4 + i),
    [curYear],
  );

  const pageCashTotal = useMemo(
    () => rows.reduce((sum, r) => sum + (num(r.cash_entry) || 0), 0),
    [rows],
  );
  const pageTotalAmt = useMemo(
    () => rows.reduce((sum, r) => sum + (num(r.total_amount) || 0), 0),
    [rows],
  );

  return (
    <section className="p-4 sm:p-6 space-y-6 max-w-[1600px] mx-auto relative">
      {/* Header */}
      <div className="flex flex-col sm:flex-row justify-between items-start sm:items-center gap-4">
        <div>
          <h1 className="text-2xl font-extrabold text-slate-800 tracking-tight">
            In-Hand Cash
          </h1>
          <p className="text-sm text-slate-500 mt-0.5">
            Log store cash pickups and review market-level drops.
          </p>
        </div>
        {canWrite && (
          <button
            type="button"
            onClick={() => setIsAddModalOpen(true)}
            disabled={!selectedMarket}
            className="bg-indigo-600 hover:bg-indigo-700 disabled:opacity-50 text-white px-5 py-2.5 rounded-xl font-semibold text-sm shadow-sm transition-colors"
          >
            + Add Entry
          </button>
        )}
      </div>

      {/* Add Entry Modal */}
      {isAddModalOpen && (
        <div
          role="dialog"
          aria-modal="true"
          className="fixed inset-0 z-50 flex items-center justify-center bg-slate-900/60 backdrop-blur-sm p-4"
          onClick={(e) => {
            if (e.target === e.currentTarget && !isSaving) {
              setIsAddModalOpen(false);
            }
          }}
        >
          <div className="bg-white rounded-2xl shadow-2xl w-full max-w-lg p-6">
            <h2 className="text-xl font-extrabold text-slate-800 mb-5 border-b border-slate-100 pb-3">
              New Pick Up Amount
            </h2>

            <form onSubmit={handleAddSubmit} className="space-y-4">
              <div className="grid grid-cols-2 gap-4">
                <div>
                  <label className="block text-[11px] font-bold text-slate-500 uppercase mb-1.5">
                    Date *
                  </label>
                  <input
                    type="date"
                    required
                    disabled={isSaving}
                    value={date}
                    onChange={(e) => setDate(e.target.value)}
                    className="w-full border border-slate-300 rounded-lg px-3 py-2 text-sm focus:ring-2 focus:ring-indigo-500 outline-none"
                  />
                </div>
                <div>
                  <label className="block text-[11px] font-bold text-slate-500 uppercase mb-1.5">
                    Market *
                  </label>
                  <input
                    type="text"
                    disabled
                    value={displayMarketName}
                    className="w-full border border-slate-200 bg-slate-50 rounded-lg px-3 py-2 text-sm text-slate-500 cursor-not-allowed"
                  />
                </div>
              </div>

              <div>
                <label className="block text-[11px] font-bold text-slate-500 uppercase mb-1.5">
                  Add Store *
                </label>
                <select
                  onChange={(e) => {
                    addStore(e.target.value);
                    e.target.value = "";
                  }}
                  className="w-full border border-slate-300 rounded-lg px-3 py-2 text-sm bg-white focus:ring-2 focus:ring-indigo-500 outline-none"
                  disabled={!selectedMarket || isSaving}
                >
                  <option value="">Select store to add...</option>
                  {availableStores
                    .filter((s) => !selectedStores.includes(s.id))
                    .map((s) => (
                      <option key={s.id} value={s.id}>
                        {s.name} {s.code ? `(${s.code})` : ""}
                      </option>
                    ))}
                </select>
              </div>

              <div className="space-y-2 max-h-48 overflow-y-auto pr-1 mt-2">
                {selectedStores.map((storeId) => {
                  const storeObj = availableStores.find(
                    (s) => s.id === storeId,
                  );
                  return (
                    <div
                      key={storeId}
                      className="flex items-center gap-3 bg-slate-50 border border-slate-100 p-2.5 rounded-lg"
                    >
                      <span className="flex-1 text-sm font-semibold text-slate-700 truncate">
                        {storeObj?.name || `Store #${storeId}`}
                      </span>
                      <NumericInput
                        disabled={isSaving}
                        value={storeAmounts[storeId] || ""}
                        onChange={(e) => updateAmount(storeId, e.target.value)}
                        placeholder="0.00"
                        required
                        className="border border-slate-300 rounded px-2.5 py-1.5 text-sm w-32 text-right outline-none focus:ring-2 focus:ring-indigo-500 font-mono font-bold bg-white"
                      />
                      <button
                        type="button"
                        disabled={isSaving}
                        onClick={() => removeStore(storeId)}
                        aria-label="Remove store"
                        className="text-rose-400 hover:text-rose-600 text-sm font-bold px-2 disabled:opacity-50"
                      >
                        ✕
                      </button>
                    </div>
                  );
                })}
                {selectedStores.length === 0 && (
                  <div className="text-xs text-slate-400 italic p-4 border border-dashed border-slate-200 rounded-lg text-center bg-slate-50/50">
                    Select one or more stores above to enter pickup amounts.
                  </div>
                )}
              </div>

              <div>
                <label className="block text-[11px] font-bold text-slate-500 uppercase mb-1.5">
                  Notes (Applies to all)
                </label>
                <input
                  type="text"
                  disabled={isSaving}
                  value={globalNote}
                  onChange={(e) => setGlobalNote(e.target.value)}
                  placeholder="Courier details, deposit references..."
                  className="w-full border border-slate-300 rounded-lg px-3 py-2 text-sm focus:ring-2 focus:ring-indigo-500 outline-none"
                />
              </div>

              <div className="flex justify-between items-center mt-6 pt-4 border-t border-slate-100">
                <div className="text-emerald-700 font-bold bg-emerald-50 px-3 py-1.5 rounded-md border border-emerald-100 font-mono text-sm">
                  Total: ${cashEntryTotal}
                </div>
                <div className="flex gap-2.5">
                  <button
                    type="button"
                    disabled={isSaving}
                    onClick={() => setIsAddModalOpen(false)}
                    className="px-4 py-2 text-sm font-semibold text-slate-600 bg-slate-100 hover:bg-slate-200 rounded-lg disabled:opacity-50"
                  >
                    Cancel
                  </button>
                  <button
                    type="submit"
                    disabled={isSaving || selectedStores.length === 0}
                    className="px-5 py-2 text-sm font-semibold text-white bg-indigo-600 hover:bg-indigo-700 disabled:opacity-50 rounded-lg shadow-sm"
                  >
                    {isSaving ? "Saving..." : "Save Entry"}
                  </button>
                </div>
              </div>
            </form>
          </div>
        </div>
      )}

      {/* Quick Edit Modal */}
      <EditPickupModal
        isOpen={Boolean(editingRecord)}
        onClose={() => setEditingRecord(null)}
        record={editingRecord}
        onSave={handleUpdateAmount}
      />

      {/* Filters */}
      <div className="bg-white rounded-xl shadow-sm border border-slate-200 p-4">
        <div className="mb-4 flex flex-col sm:flex-row gap-3 items-stretch sm:items-center justify-between border-b border-slate-100 pb-4">
          <input
            type="text"
            placeholder="Search by store, market, or notes..."
            value={filters.searchTerm}
            onChange={(e) =>
              setFilters((prev) => ({ ...prev, searchTerm: e.target.value }))
            }
            className="w-full sm:max-w-md px-4 py-2 border border-slate-300 rounded-lg text-sm focus:ring-2 focus:ring-indigo-500 outline-none"
          />
          <button
            type="button"
            onClick={handleExport}
            disabled={rows.length === 0 || isLoading}
            className="bg-slate-800 hover:bg-slate-900 disabled:opacity-50 text-white font-semibold text-sm px-5 py-2 rounded-lg shadow-sm whitespace-nowrap"
          >
            Export Page CSV
          </button>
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
              className="border border-slate-200 rounded-lg px-3 py-2 text-sm w-full bg-slate-50 text-slate-500"
            />
          </div>
          <div>
            <label className="block text-[11px] font-bold text-slate-500 uppercase mb-1">
              Store
            </label>
            <select
              className="border border-slate-300 rounded-lg px-3 py-2 text-sm w-full bg-white"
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
              className="border border-slate-300 rounded-lg px-3 py-2 text-sm w-full bg-white"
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
              className="border border-slate-300 rounded-lg px-3 py-2 text-sm w-full bg-white"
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
              className="border border-slate-300 rounded-lg px-3 py-2 text-sm w-full bg-white"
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
              className="border border-slate-300 rounded-lg px-3 py-2 text-sm w-full bg-white"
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
        <div className="flex flex-col sm:flex-row justify-between items-start sm:items-center mb-4 gap-2">
          <div className="flex items-center gap-3 flex-wrap">
            <h2 className="text-lg font-bold text-slate-800">Records</h2>
            <span className="text-xs font-semibold bg-slate-100 text-slate-600 px-3 py-1 rounded-full">
              {isLoading ? "Loading..." : `${rows.length} shown`}
            </span>
            <span className="text-xs text-slate-400">
              Select a row to view full pickup details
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
                <th className="px-4 py-3 sticky left-0 bg-slate-50 z-10 border-r">
                  Date
                </th>
                <th className="px-4 py-3">Store Location</th>
                <th className="px-4 py-3 text-right">Pickups ($)</th>
                <th className="px-4 py-3 text-right bg-indigo-50/50 text-indigo-800">
                  Total Amount
                </th>
                <th className="px-4 py-3">Notes</th>
                <th className="px-4 py-3 text-center">Status</th>
                <th className="px-4 py-3 text-center">Audit</th>
              </tr>
            </thead>
            <tbody className="divide-y divide-slate-100">
              {isLoading ? (
                Array.from({ length: 5 }).map((_, rIdx) => (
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
                  <td colSpan={7} className="py-10 text-center text-slate-500">
                    No cash pickup records match your current filters.
                  </td>
                </tr>
              ) : (
                rows.map((r) => {
                  const isAudited =
                    String(r.audit_status || "").toLowerCase() === "audited";
                  // Audited pickups are permanently locked from editing
                  const canEditRow = canWrite && !isAudited;

                  return (
                    <tr
                      key={r.id}
                      onClick={() =>
                        navigate(`/cashflow/pickup-history/${r.id}`, {
                          state: { pickup: r },
                        })
                      }
                      className="group hover:bg-indigo-50/40 cursor-pointer transition-colors h-12"
                    >
                      <td className="px-4 py-2 sticky left-0 bg-white group-hover:bg-indigo-50 z-10 border-r font-medium text-slate-700">
                        {toISO(r.date)}
                      </td>
                      <td className="px-4 py-2">
                        <div className="font-semibold text-slate-800">
                          {r.store || "Market-Level"}
                        </div>
                        <div className="text-[10px] text-slate-400 font-mono">
                          {r.market || "—"}
                        </div>
                      </td>
                      <td
                        className="px-4 py-2 text-right font-mono text-slate-700"
                        onClick={(e) => e.stopPropagation()}
                      >
                        <div className="flex items-center justify-end gap-2">
                          <span>${fmt2(r.cash_entry)}</span>
                          {canEditRow && (
                            <button
                              type="button"
                              onClick={() => setEditingRecord(r)}
                              aria-label="Quick edit pickup amount"
                              title="Quick edit"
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
                      <td className="px-4 py-2 text-right font-mono font-extrabold text-indigo-700 bg-indigo-50/20">
                        ${fmt2(r.total_amount)}
                      </td>
                      <td className="px-4 py-2 text-slate-500">
                        <TruncatedTooltip
                          text={r.notes}
                          maxWidth="max-w-[160px]"
                          placeholder="—"
                        />
                      </td>
                      <td className="px-4 py-2 text-center">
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
                      <td className="px-4 py-2 text-center">
                        <span
                          className={`inline-flex px-2 py-0.5 rounded text-[10px] font-bold uppercase ${
                            isAudited
                              ? "bg-blue-100 text-blue-700"
                              : "bg-slate-100 text-slate-500"
                          }`}
                        >
                          {isAudited ? "Audited" : "Pending"}
                        </span>
                      </td>
                    </tr>
                  );
                })
              )}
            </tbody>
            <tfoot>
              <tr className="bg-indigo-50/40 border-t border-indigo-100">
                <td
                  colSpan={2}
                  className="px-4 py-3 text-right font-extrabold text-indigo-900 uppercase text-xs"
                >
                  Page Totals:
                </td>
                <td className="px-4 py-3 text-right font-bold font-mono text-indigo-700">
                  ${fmt2(pageCashTotal)}
                </td>
                <td className="px-4 py-3 text-right font-extrabold font-mono text-indigo-900">
                  ${fmt2(pageTotalAmt)}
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
              className="px-4 py-1.5 bg-slate-100 hover:bg-slate-200 text-slate-700 rounded-md text-xs font-semibold disabled:opacity-50"
            >
              Previous
            </button>
            <button
              type="button"
              onClick={() =>
                updateFilters({ page: Math.min(filters.page + 1, totalPages) })
              }
              disabled={filters.page >= totalPages || isLoading}
              className="px-4 py-1.5 bg-slate-100 hover:bg-slate-200 text-slate-700 rounded-md text-xs font-semibold disabled:opacity-50"
            >
              Next
            </button>
          </div>
        </div>
      </div>

      <BookClosedPopup
        isOpen={showClosedPopup}
        onClose={() => setShowClosedPopup(false)}
      />
    </section>
  );
}
