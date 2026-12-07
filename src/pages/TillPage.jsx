// src/pages/TillPage.jsx
import React, {
  useState,
  useEffect,
  useCallback,
  useMemo,
  useRef,
} from "react";
import { useForm } from "react-hook-form";
import toast from "react-hot-toast";
import { useGlobalState } from "../context/GlobalStateContext.jsx";
import api from "../services/api.js";
import { todayCST, fmt2, num, toISO } from "../utils/utils.js";
import { nonNegativeRule } from "../utils/numberInput.js";
import BookClosedPopup from "../components/BookClosedPopup.jsx";
import TruncatedTooltip from "../components/TruncatedTooltip.jsx";
import NumericInput from "../components/NumericInput.jsx";

const ROWS_PER_PAGE = 20;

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
  const d = new Date();
  return { y: d.getFullYear(), m: d.getMonth() + 1 };
}

function daysInMonth(year, month) {
  return new Date(year, month, 0).getDate();
}

function pad2(n) {
  return String(n).padStart(2, "0");
}

function isBookClosedErr(err) {
  const code = err?.response?.data?.error || err?.error;
  const msg = String(err?.response?.data?.message || err?.message || "");
  return code === "BOOK_CLOSED" || msg.toLowerCase().includes("book closed");
}

function getErrMsg(err, fallback) {
  return (
    err?.response?.data?.error ||
    err?.response?.data?.message ||
    err?.message ||
    fallback
  );
}

const EditIcon = ({ className = "w-4 h-4" }) => (
  <svg
    xmlns="http://www.w3.org/2000/svg"
    viewBox="0 0 24 24"
    fill="none"
    stroke="currentColor"
    strokeWidth="2"
    strokeLinecap="round"
    strokeLinejoin="round"
    className={className}
  >
    <path d="M12 20h9" />
    <path d="M16.5 3.5a2.121 2.121 0 0 1 3 3L7 19l-4 1 1-4L16.5 3.5z" />
  </svg>
);

// --- EDIT TILL MODAL ---
function EditTillModal({ isOpen, onClose, record, onSave }) {
  const [amount, setAmount] = useState("");
  const [isSaving, setIsSaving] = useState(false);

  useEffect(() => {
    if (record) {
      setAmount(String(Math.max(0, num(record.till_entry))));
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

  const parsedAmount = parseFloat(String(amount).replace(/[$,\s]/g, ""));
  const isValidAmount = !Number.isNaN(parsedAmount) && parsedAmount >= 0;

  const handleSubmit = async (e) => {
    e.preventDefault();
    if (isSaving) return;
    if (!isValidAmount) {
      toast.error("Enter a valid non-negative amount.");
      return;
    }
    setIsSaving(true);
    try {
      await onSave(record.id, parsedAmount);
    } finally {
      setIsSaving(false);
    }
  };

  return (
    <div
      role="dialog"
      aria-modal="true"
      aria-label="Edit Added Cash"
      className="fixed inset-0 z-50 flex items-center justify-center bg-slate-900/50 backdrop-blur-sm p-4"
      onClick={(e) => {
        if (e.target === e.currentTarget && !isSaving) onClose();
      }}
    >
      <form
        onSubmit={handleSubmit}
        className="bg-white rounded-2xl shadow-xl border border-slate-200 w-full max-w-sm overflow-hidden"
      >
        <div className="px-6 py-4 border-b border-slate-100 bg-slate-50 flex items-center justify-between">
          <h3 className="text-base font-bold text-slate-800">
            Edit Added Cash (Till Entry)
          </h3>
          <button
            type="button"
            aria-label="Close modal"
            disabled={isSaving}
            onClick={onClose}
            className="text-slate-400 hover:text-slate-600 p-1 rounded-full disabled:opacity-50"
          >
            ✕
          </button>
        </div>

        <div className="p-6 space-y-4">
          <div>
            <p className="text-xs text-slate-500 font-medium">
              Editing entry for:
            </p>
            <p className="text-sm font-bold text-slate-800 mt-0.5">
              {record.store || "Store"} &bull; {toISO(record.date)}
            </p>
          </div>
          <div>
            <label className="block text-[11px] uppercase font-bold text-slate-500 mb-1.5 tracking-wider">
              New Added Amount *
            </label>
            <div className="relative">
              <span className="pointer-events-none absolute inset-y-0 left-0 flex items-center pl-3 text-slate-400 font-mono font-bold">
                $
              </span>
              <NumericInput
                step="any"
                value={amount}
                disabled={isSaving}
                onChange={(e) => setAmount(e.target.value)}
                className="border border-slate-300 rounded-lg pl-7 pr-3 py-2 text-base w-full outline-none font-mono focus:ring-2 focus:ring-indigo-500/20 focus:border-indigo-500"
                placeholder="0.00"
                autoFocus
              />
            </div>
          </div>
        </div>

        <div className="px-6 py-4 border-t border-slate-100 bg-slate-50 flex justify-end gap-2.5">
          <button
            type="button"
            onClick={onClose}
            disabled={isSaving}
            className="px-4 py-2 rounded-lg font-semibold text-sm text-slate-600 hover:bg-slate-200 transition-colors disabled:opacity-50"
          >
            Cancel
          </button>
          <button
            type="submit"
            disabled={isSaving || !isValidAmount}
            className="px-5 py-2 rounded-lg font-semibold text-sm bg-indigo-600 text-white hover:bg-indigo-700 transition-colors disabled:opacity-50 disabled:cursor-not-allowed"
          >
            {isSaving ? "Saving..." : "Save Changes"}
          </button>
        </div>
      </form>
    </div>
  );
}

export default function TillPage() {
  const { selectedMarket, selectedStore, markets } = useGlobalState();

  const displayMarketName = useMemo(
    () =>
      (markets || []).find((m) => String(m.id) === String(selectedMarket))
        ?.name || "All Markets",
    [markets, selectedMarket],
  );

  const [availableStores, setAvailableStores] = useState([]);
  const [carryForwardBal, setCarryForwardBal] = useState(0);
  const [isLoadingCF, setIsLoadingCF] = useState(false);
  const [isSaving, setIsSaving] = useState(false);
  const [showClosedPopup, setShowClosedPopup] = useState(false);
  const [lockedDate, setLockedDate] = useState(null);

  const {
    register,
    handleSubmit,
    watch,
    setValue,
    reset,
    formState: { errors },
  } = useForm({
    defaultValues: {
      date: todayCST(),
      store_id: selectedStore ? String(selectedStore) : "",
      till_entry: "",
    },
    mode: "onChange",
  });

  const watchedDate = watch("date");
  const watchedStoreId = watch("store_id");
  const watchedTillEntry = watch("till_entry");

  // Audit Modal State
  const [auditModal, setAuditModal] = useState({
    isOpen: false,
    id: null,
    store: "",
    date: "",
    startingTotal: 0,
  });
  const [auditSpent, setAuditSpent] = useState("");
  const [auditReason, setAuditReason] = useState("");
  const [isAuditing, setIsAuditing] = useState(false);

  // Edit Modal State
  const [editingTillRecord, setEditingTillRecord] = useState(null);

  // History Filter State
  const { y: curY, m: curM } = useMemo(getCurrentYearMonth, []);
  const yearOptions = useMemo(
    () => Array.from({ length: 6 }, (_, i) => curY - 4 + i),
    [curY],
  );
  const [filterYear, setFilterYear] = useState(curY);
  const [filterMonth, setFilterMonth] = useState(curM);
  const [filterStore, setFilterStore] = useState(
    selectedStore ? String(selectedStore) : "",
  );

  const [rows, setRows] = useState([]);
  const [currentPage, setCurrentPage] = useState(1);
  const [totalPages, setTotalPages] = useState(1);
  const [isLoadingHistory, setIsLoadingHistory] = useState(true);

  const cfSeqRef = useRef(0);
  const historySeqRef = useRef(0);

  const { fromDate, toDate } = useMemo(() => {
    const lastDay = daysInMonth(filterYear, filterMonth);
    return {
      fromDate: `${filterYear}-${pad2(filterMonth)}-01`,
      toDate: `${filterYear}-${pad2(filterMonth)}-${pad2(lastDay)}`,
    };
  }, [filterYear, filterMonth]);

  const calculatedOpeningTotal = useMemo(
    () => num(carryForwardBal) + num(watchedTillEntry),
    [carryForwardBal, watchedTillEntry],
  );

  // Load Stores for Market
  useEffect(() => {
    let active = true;
    if (!selectedMarket || selectedMarket === "all") {
      setAvailableStores([]);
      return;
    }

    api
      .getStores(selectedMarket)
      .then((res) => {
        if (!active) return;
        setAvailableStores(Array.isArray(res) ? res : res?.data || []);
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
    const nextStore = selectedStore ? String(selectedStore) : "";
    setValue("store_id", nextStore);
    setFilterStore(nextStore);
  }, [selectedStore, setValue]);

  // Close Audit Modal on Escape
  useEffect(() => {
    if (!auditModal.isOpen) return;
    const onKeyDown = (e) => {
      if (e.key === "Escape" && !isAuditing) {
        setAuditModal((prev) => ({ ...prev, isOpen: false }));
      }
    };
    window.addEventListener("keydown", onKeyDown);
    return () => window.removeEventListener("keydown", onKeyDown);
  }, [auditModal.isOpen, isAuditing]);

  // Fetch Previous Balance & Pending Audit Lock Status
  const fetchPreviousBalance = useCallback(async () => {
    const seq = ++cfSeqRef.current;
    if (!watchedStoreId || !watchedDate) {
      setCarryForwardBal(0);
      setLockedDate(null);
      setIsLoadingCF(false);
      return;
    }

    setIsLoadingCF(true);
    try {
      const res = await api.getPreviousTillBalance(watchedStoreId, watchedDate);
      if (seq !== cfSeqRef.current) return;

      if (res?.is_locked) {
        setLockedDate(res.locked_date);
        setCarryForwardBal(0);
      } else {
        setLockedDate(null);
        setCarryForwardBal(Number(res?.carry_forward_bal) || 0);
      }
    } catch (err) {
      if (seq !== cfSeqRef.current) return;
      console.error("Failed to fetch previous balance:", err);
      setCarryForwardBal(0);
      setLockedDate(null);
    } finally {
      if (seq === cfSeqRef.current) setIsLoadingCF(false);
    }
  }, [watchedStoreId, watchedDate]);

  useEffect(() => {
    fetchPreviousBalance();
  }, [fetchPreviousBalance]);

  useEffect(() => {
    setCurrentPage(1);
  }, [filterStore, filterYear, filterMonth, selectedMarket]);

  const loadHistory = useCallback(async () => {
    const seq = ++historySeqRef.current;
    setIsLoadingHistory(true);
    try {
      const response = await api.getCashflow({
        market_id:
          selectedMarket && selectedMarket !== "all"
            ? selectedMarket
            : undefined,
        store_id: filterStore ? parseInt(filterStore, 10) : undefined,
        date_from: fromDate,
        date_to: toDate,
        page: currentPage,
        limit: ROWS_PER_PAGE,
      });

      if (seq !== historySeqRef.current) return;
      setRows(response.data || []);
      setTotalPages(Math.max(1, response.pagination?.totalPages || 1));
    } catch (err) {
      if (seq !== historySeqRef.current) return;
      console.error("Failed to load till history:", err);
      toast.error("Couldn't load till history. Please try again.");
    } finally {
      if (seq === historySeqRef.current) setIsLoadingHistory(false);
    }
  }, [selectedMarket, filterStore, fromDate, toDate, currentPage]);

  useEffect(() => {
    loadHistory();
  }, [loadHistory]);

  const onSubmit = async (data) => {
    if (isSaving) return;
    if (!selectedMarket || selectedMarket === "all") {
      toast.error("Select a market from the top bar before opening a till.");
      return;
    }

    const entryAmt = num(data.till_entry);
    if (entryAmt < 0) {
      toast.error("Added cash cannot be negative.");
      return;
    }

    const toastId = toast.loading("Opening till...");
    setIsSaving(true);

    try {
      await api.createCashflow({
        date: data.date,
        market_id: Number(selectedMarket),
        store_id: parseInt(data.store_id, 10),
        till_entry: entryAmt,
      });

      toast.success("Till opened.", { id: toastId });
      reset({ ...data, till_entry: "" });
      await Promise.all([loadHistory(), fetchPreviousBalance()]);
    } catch (err) {
      if (isBookClosedErr(err)) {
        toast.dismiss(toastId);
        setShowClosedPopup(true);
      } else {
        toast.error(getErrMsg(err, "Couldn't open this till."), {
          id: toastId,
        });
      }
    } finally {
      setIsSaving(false);
    }
  };

  const openAuditModal = (row) => {
    setAuditSpent("");
    setAuditReason("");
    setAuditModal({
      isOpen: true,
      id: row.id,
      store: row.store || "Store",
      date: toISO(row.date),
      startingTotal: num(row.total_bal),
    });
  };

  const submitAudit = async (e) => {
    e.preventDefault();
    if (isAuditing) return;

    const finalSpentAmount = num(auditSpent) || 0;
    const finalReason = auditReason.trim() || null;

    if (finalSpentAmount < 0) {
      toast.error("Spent amount cannot be negative.");
      return;
    }
    if (finalSpentAmount > 0 && !finalReason) {
      toast.error("Add a reason for the spent amount.");
      return;
    }

    setIsAuditing(true);
    const toastId = toast.loading("Auditing till...");
    try {
      await api.auditTill(auditModal.id, {
        spent_amount: finalSpentAmount,
        reason_for_spending: finalReason,
      });

      toast.success("Till audited and locked.", { id: toastId });
      setAuditModal({
        isOpen: false,
        id: null,
        store: "",
        date: "",
        startingTotal: 0,
      });
      setAuditSpent("");
      setAuditReason("");
      await Promise.all([loadHistory(), fetchPreviousBalance()]);
    } catch (err) {
      if (isBookClosedErr(err)) {
        toast.dismiss(toastId);
        setAuditModal((prev) => ({ ...prev, isOpen: false }));
        setShowClosedPopup(true);
      } else {
        toast.error(getErrMsg(err, "Couldn't audit this till."), {
          id: toastId,
        });
      }
    } finally {
      setIsAuditing(false);
    }
  };

  const handleUpdateTillEntry = async (id, newAmount) => {
    try {
      await api.updateTillEntry(id, { till_entry: newAmount });
      toast.success("Till entry updated.");
      setEditingTillRecord(null);
      await Promise.all([loadHistory(), fetchPreviousBalance()]);
    } catch (err) {
      if (isBookClosedErr(err)) {
        setEditingTillRecord(null);
        setShowClosedPopup(true);
      } else {
        toast.error(getErrMsg(err, "Couldn't update till amount."));
      }
    }
  };

  const projectedAuditedBal = auditModal.startingTotal - num(auditSpent);

  return (
    <section className="p-4 sm:p-6 space-y-6 max-w-[1600px] mx-auto relative">
      {/* --- OPEN TILL FORM --- */}
      <div
        className={`bg-white rounded-xl shadow-sm border p-5 sm:p-6 transition-colors ${
          lockedDate ? "border-rose-300" : "border-slate-200"
        }`}
      >
        <h1 className="text-lg sm:text-xl font-extrabold text-slate-800 mb-5 border-b border-slate-100 pb-3 flex items-center gap-2.5">
          <span className="w-2.5 h-2.5 rounded-full bg-emerald-500" />
          Open Till
          <span className="text-xs font-semibold text-slate-500 bg-slate-100 px-2.5 py-0.5 rounded-full">
            {displayMarketName}
          </span>
        </h1>

        {lockedDate && (
          <div
            role="alert"
            className="mb-5 bg-rose-50 border border-rose-200 rounded-xl p-4 flex items-start gap-3"
          >
            <svg
              xmlns="http://www.w3.org/2000/svg"
              className="h-5 w-5 text-rose-500 shrink-0 mt-0.5"
              fill="none"
              viewBox="0 0 24 24"
              stroke="currentColor"
              strokeWidth={2}
            >
              <path
                strokeLinecap="round"
                strokeLinejoin="round"
                d="M12 9v2m0 4h.01m-6.938 4h13.856c1.54 0 2.502-1.667 1.732-3L13.732 4c-.77-1.333-2.694-1.333-3.464 0L3.34 16c-.77 1.333.192 3 1.732 3z"
              />
            </svg>
            <div>
              <h2 className="text-sm font-bold text-rose-800">
                Pending Audit Required
              </h2>
              <p className="text-xs text-rose-700 mt-0.5">
                The previous till from <strong>{toISO(lockedDate)}</strong> is
                still pending. Audit it in the history table below to unlock new
                entries for this store.
              </p>
            </div>
          </div>
        )}

        <form onSubmit={handleSubmit(onSubmit)} className="space-y-5">
          <div className="grid grid-cols-1 sm:grid-cols-3 gap-4">
            <div>
              <label className="block text-[11px] font-bold text-slate-500 uppercase tracking-wide mb-1.5">
                Date (Today) *
              </label>
              <input
                type="date"
                {...register("date", { required: "Date is required." })}
                readOnly
                className="w-full border border-slate-200 bg-slate-50 rounded-lg px-3 py-2 text-sm text-slate-500 font-medium cursor-not-allowed outline-none"
              />
            </div>

            <div>
              <label className="block text-[11px] font-bold text-slate-500 uppercase tracking-wide mb-1.5">
                Market
              </label>
              <input
                type="text"
                value={displayMarketName}
                disabled
                className="w-full border border-slate-200 bg-slate-50 rounded-lg px-3 py-2 text-sm text-slate-500 font-medium cursor-not-allowed outline-none"
              />
            </div>

            <div>
              <label className="block text-[11px] font-bold text-slate-500 uppercase tracking-wide mb-1.5">
                Store *
              </label>
              <select
                {...register("store_id", { required: "Select a store." })}
                className={`w-full border rounded-lg px-3 py-2 text-sm focus:ring-2 focus:ring-emerald-500/20 focus:border-emerald-500 outline-none bg-white ${
                  errors.store_id
                    ? "border-rose-500 bg-rose-50"
                    : "border-slate-300"
                }`}
              >
                <option value="">Select store...</option>
                {availableStores.map((s) => (
                  <option key={s.id} value={String(s.id)}>
                    {s.name} {s.code ? `(${s.code})` : ""}
                  </option>
                ))}
              </select>
              {errors.store_id && (
                <p className="mt-1 text-xs text-rose-600">
                  {errors.store_id.message}
                </p>
              )}
            </div>
          </div>

          <div
            className={`grid grid-cols-1 sm:grid-cols-3 gap-4 p-4 sm:p-5 rounded-xl border border-slate-200 bg-slate-50 items-start transition-opacity ${
              lockedDate ? "opacity-50 pointer-events-none" : ""
            }`}
          >
            <div>
              <label className="flex justify-between items-center text-[11px] font-bold text-slate-500 uppercase tracking-wide mb-1.5">
                <span>Carry Forward Bal</span>
                {isLoadingCF && (
                  <span className="text-emerald-600 animate-pulse normal-case">
                    Loading...
                  </span>
                )}
              </label>
              <div className="relative">
                <span className="pointer-events-none absolute left-3 top-1/2 -translate-y-1/2 text-slate-400 font-mono font-bold">
                  $
                </span>
                <input
                  type="text"
                  value={fmt2(carryForwardBal)}
                  disabled
                  className="w-full border border-slate-200 bg-slate-100 rounded-lg pl-7 pr-3 py-2 text-sm font-mono font-bold text-slate-600 cursor-not-allowed"
                />
              </div>
            </div>

            <div>
              <label className="block text-[11px] font-bold text-emerald-700 uppercase tracking-wide mb-1.5">
                Add Cash to Till (+)
              </label>
              <div className="relative">
                <span className="pointer-events-none absolute left-3 top-1/2 -translate-y-1/2 text-emerald-600/70 font-mono font-bold">
                  $
                </span>
                <NumericInput
                  step="any"
                  {...register("till_entry", {
                    setValueAs: (v) =>
                      v === "" || v === null || v === undefined
                        ? ""
                        : Number(v),
                    ...nonNegativeRule("Added cash"),
                  })}
                  placeholder="0.00"
                  className="w-full border border-emerald-300 bg-emerald-50/70 rounded-lg pl-7 pr-3 py-2 text-sm font-mono font-bold focus:ring-2 focus:ring-emerald-500/20 focus:border-emerald-500 outline-none"
                />
              </div>
              {errors.till_entry && (
                <p className="mt-1 text-xs text-rose-600">
                  {errors.till_entry.message}
                </p>
              )}
            </div>

            <div>
              <label className="block text-[11px] font-bold text-indigo-700 uppercase tracking-wide mb-1.5">
                Total Opening Balance
              </label>
              <div className="relative">
                <span className="pointer-events-none absolute left-3 top-1/2 -translate-y-1/2 text-indigo-400 font-mono font-bold">
                  $
                </span>
                <input
                  type="text"
                  value={fmt2(calculatedOpeningTotal)}
                  disabled
                  className="w-full border border-indigo-200 bg-indigo-50 rounded-lg pl-7 pr-3 py-2 text-sm font-mono font-extrabold text-indigo-800 cursor-not-allowed"
                />
              </div>
            </div>
          </div>

          <div className="flex justify-end">
            <button
              type="submit"
              disabled={isSaving || isLoadingCF || Boolean(lockedDate)}
              className="bg-slate-800 hover:bg-slate-900 disabled:bg-slate-300 disabled:text-slate-500 disabled:cursor-not-allowed text-white font-semibold text-sm py-2.5 px-8 rounded-lg shadow-sm transition-colors"
            >
              {isSaving ? "Opening..." : "Open Till"}
            </button>
          </div>
        </form>
      </div>

      {/* --- HISTORY FILTERS --- */}
      <div className="bg-white rounded-xl shadow-sm border border-slate-200 p-4">
        <div className="grid gap-4 grid-cols-2 sm:grid-cols-4 items-end">
          <div>
            <label className="block text-[11px] font-bold text-slate-500 uppercase tracking-wide mb-1">
              Market
            </label>
            <input
              type="text"
              value={displayMarketName}
              disabled
              className="border border-slate-200 rounded-lg px-3 py-2 text-sm w-full bg-slate-50 text-slate-500 font-medium cursor-not-allowed"
            />
          </div>

          <div>
            <label className="block text-[11px] font-bold text-slate-500 uppercase tracking-wide mb-1">
              Store
            </label>
            <select
              className="border border-slate-300 rounded-lg px-3 py-2 text-sm w-full bg-white focus:ring-2 focus:ring-indigo-500/20 focus:border-indigo-500 outline-none"
              value={filterStore}
              onChange={(e) => setFilterStore(e.target.value)}
            >
              <option value="">All Stores</option>
              {availableStores.map((s) => (
                <option key={s.id} value={String(s.id)}>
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
              className="border border-slate-300 rounded-lg px-3 py-2 text-sm w-full bg-white focus:ring-2 focus:ring-indigo-500/20 focus:border-indigo-500 outline-none"
              value={filterYear}
              onChange={(e) => setFilterYear(Number(e.target.value))}
            >
              {yearOptions.map((y) => (
                <option key={y} value={y}>
                  {y}
                </option>
              ))}
            </select>
          </div>

          <div>
            <label className="block text-[11px] font-bold text-slate-500 uppercase tracking-wide mb-1">
              Month
            </label>
            <select
              className="border border-slate-300 rounded-lg px-3 py-2 text-sm w-full bg-white focus:ring-2 focus:ring-indigo-500/20 focus:border-indigo-500 outline-none"
              value={filterMonth}
              onChange={(e) => setFilterMonth(Number(e.target.value))}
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

      {/* --- HISTORY TABLE --- */}
      <div className="bg-white rounded-xl shadow-sm border border-slate-200 p-4">
        <div className="flex items-center justify-between mb-4">
          <h2 className="text-lg font-bold text-slate-800">Till History</h2>
          <span className="text-xs font-semibold bg-slate-100 text-slate-600 px-3 py-1 rounded-full">
            {isLoadingHistory ? "Loading..." : `${rows.length} shown`}
          </span>
        </div>

        <div className="overflow-x-auto rounded-lg border border-slate-200 custom-scrollbar">
          <table className="w-full text-left text-xs whitespace-nowrap">
            <thead className="bg-slate-50 text-slate-500 font-bold uppercase tracking-wider border-b border-slate-200">
              <tr>
                <th className="px-4 py-3 sticky left-0 bg-slate-50 border-r z-10">
                  Action
                </th>
                <th className="px-4 py-3">Date</th>
                <th className="px-4 py-3">Store</th>
                <th className="px-4 py-3 text-right">Carry Fwd</th>
                <th className="px-4 py-3 text-right">Added (+)</th>
                <th className="px-4 py-3 text-right text-rose-600">
                  Spent (−)
                </th>
                <th className="px-4 py-3">Reason</th>
                <th className="px-4 py-3 text-right bg-indigo-50 text-indigo-800 border-l">
                  Final Balance
                </th>
                <th className="px-4 py-3 border-l text-center">Audit Status</th>
                <th className="px-4 py-3">Audited By</th>
              </tr>
            </thead>

            <tbody className="divide-y divide-slate-100 bg-white">
              {isLoadingHistory ? (
                Array.from({ length: 6 }).map((_, rIdx) => (
                  <tr key={rIdx} className="h-12">
                    {Array.from({ length: 10 }).map((__, cIdx) => (
                      <td key={cIdx} className="px-4 py-3">
                        <div className="h-3.5 bg-slate-200/80 rounded animate-pulse w-full max-w-[90px]" />
                      </td>
                    ))}
                  </tr>
                ))
              ) : rows.length === 0 ? (
                <tr>
                  <td
                    colSpan={10}
                    className="py-12 text-center text-slate-500 font-medium"
                  >
                    No till entries found for the selected filters.
                  </td>
                </tr>
              ) : (
                rows.map((r) => {
                  const isAudited = r.audit_status === "audited";
                  const finalBal = num(r.total_bal);
                  return (
                    <tr
                      key={r.id}
                      className={`hover:bg-slate-50 transition-colors ${
                        !isAudited ? "bg-rose-50/20" : ""
                      }`}
                    >
                      <td className="px-4 py-2 sticky left-0 bg-white border-r shadow-[2px_0_5px_-2px_rgba(0,0,0,0.08)] z-10 w-24">
                        {!isAudited ? (
                          <button
                            type="button"
                            onClick={() => openAuditModal(r)}
                            className="bg-indigo-600 hover:bg-indigo-700 text-white text-[10px] font-bold px-3 py-1.5 rounded w-full shadow-sm transition-colors"
                          >
                            Audit Till
                          </button>
                        ) : (
                          <span className="block text-center text-slate-400 text-[10px] uppercase font-bold tracking-wider">
                            Locked
                          </span>
                        )}
                      </td>
                      <td className="px-4 py-2 font-medium text-slate-700">
                        {toISO(r.date)}
                      </td>
                      <td className="px-4 py-2 font-semibold text-slate-800">
                        {r.store || "—"}
                      </td>
                      <td className="px-4 py-2 text-right font-mono text-slate-600">
                        ${fmt2(r.carry_forward_bal)}
                      </td>
                      <td className="px-4 py-2 text-right font-mono text-emerald-600 font-semibold">
                        <div className="flex items-center justify-end gap-2">
                          <span>
                            {num(r.till_entry) > 0
                              ? `+$${fmt2(r.till_entry)}`
                              : "$0.00"}
                          </span>
                          {!isAudited && (
                            <button
                              type="button"
                              onClick={() => setEditingTillRecord(r)}
                              aria-label="Edit till entry amount"
                              className="text-slate-400 hover:text-indigo-600 transition-colors"
                              title="Edit amount"
                            >
                              <EditIcon />
                            </button>
                          )}
                        </div>
                      </td>
                      <td
                        className={`px-4 py-2 text-right font-mono ${
                          isAudited
                            ? "text-rose-600 font-semibold"
                            : "text-slate-400 italic"
                        }`}
                      >
                        {isAudited
                          ? num(r.spent_amount) > 0
                            ? `-$${fmt2(r.spent_amount)}`
                            : "$0.00"
                          : "Pending..."}
                      </td>
                      <td className="px-4 py-2 text-[11px] text-slate-500">
                        <TruncatedTooltip
                          text={r.reason_for_spending}
                          maxWidth="max-w-[140px]"
                          placeholder="—"
                        />
                      </td>
                      <td
                        className={`px-4 py-2 text-right bg-indigo-50/30 border-l font-mono font-extrabold ${
                          finalBal < 0 ? "text-rose-700" : "text-indigo-700"
                        }`}
                      >
                        {finalBal < 0 ? "-" : ""}${fmt2(Math.abs(finalBal))}
                      </td>
                      <td className="px-4 py-2 border-l text-center">
                        <span
                          className={`inline-flex px-2 py-0.5 rounded text-[10px] font-bold uppercase tracking-wider ${
                            isAudited
                              ? "bg-emerald-100 text-emerald-700"
                              : "bg-amber-100 text-amber-800"
                          }`}
                        >
                          {isAudited ? "Audited" : "Pending"}
                        </span>
                      </td>
                      <td className="px-4 py-2 text-[11px] text-slate-500 font-medium">
                        {r.audit_by || "—"}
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
            Page {currentPage} of {totalPages}
          </span>
          <div className="flex gap-2">
            <button
              type="button"
              onClick={() => setCurrentPage((p) => Math.max(1, p - 1))}
              disabled={currentPage <= 1 || isLoadingHistory}
              className="px-4 py-1.5 bg-slate-100 text-slate-700 rounded-md text-xs font-semibold hover:bg-slate-200 transition-colors disabled:opacity-50"
            >
              Previous
            </button>
            <button
              type="button"
              onClick={() => setCurrentPage((p) => Math.min(totalPages, p + 1))}
              disabled={currentPage >= totalPages || isLoadingHistory}
              className="px-4 py-1.5 bg-slate-100 text-slate-700 rounded-md text-xs font-semibold hover:bg-slate-200 transition-colors disabled:opacity-50"
            >
              Next
            </button>
          </div>
        </div>
      </div>

      {/* --- AUDIT MODAL --- */}
      {auditModal.isOpen && (
        <div
          role="dialog"
          aria-modal="true"
          aria-label="Audit Till"
          className="fixed inset-0 z-50 flex items-center justify-center bg-slate-900/60 backdrop-blur-sm p-4"
          onClick={(e) => {
            if (e.target === e.currentTarget && !isAuditing) {
              setAuditModal((prev) => ({ ...prev, isOpen: false }));
            }
          }}
        >
          <form
            onSubmit={submitAudit}
            className="bg-white rounded-2xl shadow-2xl w-full max-w-md overflow-hidden border-t-4 border-indigo-600"
          >
            <div className="px-6 py-4 border-b border-slate-100 flex items-center justify-between">
              <div>
                <h2 className="text-lg font-extrabold text-slate-800">
                  Audit Till
                </h2>
                <p className="text-xs text-slate-500 mt-0.5">
                  {auditModal.store} &bull; {auditModal.date}
                </p>
              </div>
              <button
                type="button"
                aria-label="Close audit modal"
                disabled={isAuditing}
                onClick={() =>
                  setAuditModal((prev) => ({ ...prev, isOpen: false }))
                }
                className="text-slate-400 hover:text-slate-600 p-1.5 rounded-full disabled:opacity-50"
              >
                ✕
              </button>
            </div>

            <div className="p-6 space-y-4">
              <p className="text-xs text-slate-500">
                Record any cash spent before locking the till for the day.
              </p>

              <div className="bg-slate-50 p-3 rounded-lg flex justify-between items-center border border-slate-200">
                <span className="text-xs font-bold text-slate-500 uppercase">
                  Starting Balance
                </span>
                <span className="text-lg font-mono font-bold text-slate-800">
                  ${fmt2(auditModal.startingTotal)}
                </span>
              </div>

              <div>
                <label className="block text-[11px] font-bold text-rose-600 uppercase tracking-wide mb-1.5">
                  Spent Amount (−)
                </label>
                <div className="relative">
                  <span className="pointer-events-none absolute left-3 top-1/2 -translate-y-1/2 text-slate-400 font-mono font-bold">
                    $
                  </span>
                  <NumericInput
                    step="any"
                    value={auditSpent}
                    disabled={isAuditing}
                    onChange={(e) => setAuditSpent(e.target.value)}
                    placeholder="0.00"
                    autoFocus
                    className="w-full border border-rose-300 bg-rose-50/70 rounded-lg pl-7 pr-3 py-2 text-sm font-mono font-bold focus:ring-2 focus:ring-rose-500/20 focus:border-rose-500 outline-none"
                  />
                </div>
              </div>

              {num(auditSpent) > 0 && (
                <div>
                  <label className="block text-[11px] font-bold text-rose-600 uppercase tracking-wide mb-1.5">
                    Reason for Spending *
                  </label>
                  <input
                    type="text"
                    value={auditReason}
                    disabled={isAuditing}
                    onChange={(e) => setAuditReason(e.target.value)}
                    placeholder="Why was cash removed from the till?"
                    className="w-full border border-rose-300 rounded-lg px-3 py-2 text-sm outline-none focus:ring-2 focus:ring-rose-500/20 focus:border-rose-500"
                  />
                </div>
              )}

              <div
                className={`p-4 rounded-xl flex justify-between items-center border ${
                  projectedAuditedBal < 0
                    ? "bg-rose-50 border-rose-200"
                    : "bg-indigo-50 border-indigo-200"
                }`}
              >
                <div>
                  <span
                    className={`text-xs font-extrabold uppercase tracking-wider block ${
                      projectedAuditedBal < 0
                        ? "text-rose-700"
                        : "text-indigo-700"
                    }`}
                  >
                    Final Audited Balance
                  </span>
                  {projectedAuditedBal < 0 && (
                    <span className="text-[11px] text-rose-600 font-medium">
                      Spent exceeds starting balance
                    </span>
                  )}
                </div>
                <span
                  className={`text-2xl font-mono font-extrabold ${
                    projectedAuditedBal < 0
                      ? "text-rose-700"
                      : "text-indigo-900"
                  }`}
                >
                  {projectedAuditedBal < 0 ? "-" : ""}$
                  {fmt2(Math.abs(projectedAuditedBal))}
                </span>
              </div>
            </div>

            <div className="px-6 py-4 border-t border-slate-100 bg-slate-50 flex justify-end gap-2.5">
              <button
                type="button"
                disabled={isAuditing}
                onClick={() =>
                  setAuditModal((prev) => ({ ...prev, isOpen: false }))
                }
                className="px-4 py-2 bg-slate-100 hover:bg-slate-200 text-slate-700 rounded-lg text-sm font-semibold transition-colors disabled:opacity-50"
              >
                Cancel
              </button>
              <button
                type="submit"
                disabled={isAuditing}
                className="px-5 py-2 text-white rounded-lg text-sm font-semibold shadow-sm transition-colors bg-indigo-600 hover:bg-indigo-700 disabled:opacity-50"
              >
                {isAuditing ? "Auditing..." : "Confirm & Audit"}
              </button>
            </div>
          </form>
        </div>
      )}

      {/* --- EDIT MODAL --- */}
      <EditTillModal
        isOpen={Boolean(editingTillRecord)}
        onClose={() => setEditingTillRecord(null)}
        record={editingTillRecord}
        onSave={handleUpdateTillEntry}
      />

      <BookClosedPopup
        isOpen={showClosedPopup}
        onClose={() => setShowClosedPopup(false)}
      />
    </section>
  );
}
