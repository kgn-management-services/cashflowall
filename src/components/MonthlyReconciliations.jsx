// src/components/MonthlyReconciliations.jsx
import React, {
  useState,
  useEffect,
  useCallback,
  useMemo,
  useRef,
} from "react";
import toast from "react-hot-toast";
import { useGlobalState } from "../context/GlobalStateContext.jsx";
import { useAuth } from "../context/AuthContext.jsx";
import api from "../services/api.js";
import { fmt2 } from "../utils/utils.js";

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

function getDefaultPrevMonth() {
  const today = new Date();
  const y = today.getFullYear();
  const m = today.getMonth(); // 0-indexed; 0 = Jan -> previous month is Dec of y-1
  return m === 0 ? { year: y - 1, month: 12 } : { year: y, month: m };
}

function formatYearMonth(raw) {
  if (!raw) return "—";
  const str = String(raw).trim();
  const match = str.match(/^(\d{4}-\d{2})/);
  if (match) return match[1];
  const d = new Date(str);
  return Number.isNaN(d.getTime()) ? str : d.toISOString().slice(0, 7);
}

function pad2(n) {
  return String(n).padStart(2, "0");
}

export default function MonthlyReconciliations() {
  const { user } = useAuth();
  const { selectedMarket, markets } = useGlobalState();

  const isAdmin = user?.role === "admin" || user?.role === "super_admin";
  const hasSpecificMarket = Boolean(
    selectedMarket && String(selectedMarket) !== "all",
  );

  const initialPeriod = useMemo(getDefaultPrevMonth, []);
  const yearOptions = useMemo(() => {
    const curY = new Date().getFullYear();
    return Array.from({ length: 6 }, (_, i) => curY - 4 + i);
  }, []);

  const [isOpen, setIsOpen] = useState(false);
  const [history, setHistory] = useState([]);
  const [isLoadingHistory, setIsLoadingHistory] = useState(false);
  const [isMutating, setIsMutating] = useState(false);

  const [year, setYear] = useState(initialPeriod.year);
  const [month, setMonth] = useState(initialPeriod.month);

  // { type: "close" | "reopen", id?, monthLabel, marketName }
  const [confirmAction, setConfirmAction] = useState(null);

  const fetchSeqRef = useRef(0);

  const currentMarketObj = useMemo(
    () =>
      (markets || []).find((m) => String(m.id) === String(selectedMarket)) ||
      null,
    [markets, selectedMarket],
  );
  const displayMarketName = currentMarketObj?.name || null;

  const loadHistory = useCallback(async () => {
    const seq = ++fetchSeqRef.current;
    setIsLoadingHistory(true);
    try {
      const marketParam = hasSpecificMarket ? selectedMarket : undefined;
      const res = await api.getReconciliations(marketParam);
      if (seq !== fetchSeqRef.current) return;
      setHistory(Array.isArray(res) ? res : res?.data || []);
    } catch (err) {
      if (seq !== fetchSeqRef.current) return;
      console.error("Failed to load reconciliation history:", err);
      toast.error("Couldn't load closed months history.");
    } finally {
      if (seq === fetchSeqRef.current) setIsLoadingHistory(false);
    }
  }, [hasSpecificMarket, selectedMarket]);

  useEffect(() => {
    if (isAdmin && isOpen) {
      loadHistory();
    }
  }, [isAdmin, isOpen, loadHistory]);

  // Escape-to-close (closes confirmation dialog first, then main modal)
  useEffect(() => {
    if (!isOpen) return;
    const onKeyDown = (e) => {
      if (e.key !== "Escape" || isMutating) return;
      if (confirmAction) {
        setConfirmAction(null);
      } else {
        setIsOpen(false);
      }
    };
    window.addEventListener("keydown", onKeyDown);
    return () => window.removeEventListener("keydown", onKeyDown);
  }, [isOpen, isMutating, confirmAction]);

  // Safe role guard AFTER all hooks
  if (!isAdmin) return null;

  const requestCloseBook = () => {
    if (!hasSpecificMarket) {
      toast.error("Select a specific market first.");
      return;
    }
    const parsedYear = Number(year);
    const parsedMonth = Number(month);
    if (
      !Number.isInteger(parsedYear) ||
      parsedYear < 2000 ||
      parsedYear > 2100 ||
      !Number.isInteger(parsedMonth) ||
      parsedMonth < 1 ||
      parsedMonth > 12
    ) {
      toast.error("Select a valid year and month.");
      return;
    }

    setConfirmAction({
      type: "close",
      year: parsedYear,
      month: parsedMonth,
      monthLabel: `${parsedYear}-${pad2(parsedMonth)}`,
      marketName: displayMarketName || `Market #${selectedMarket}`,
    });
  };

  const requestReopen = (record) => {
    setConfirmAction({
      type: "reopen",
      id: record.id,
      monthLabel: formatYearMonth(record.reconciliation_month),
      marketName: record.market || displayMarketName || "this market",
    });
  };

  const executeConfirmedAction = async () => {
    if (!confirmAction || isMutating) return;
    setIsMutating(true);
    const toastId = toast.loading(
      confirmAction.type === "close"
        ? "Locking month..."
        : "Reopening month...",
    );

    try {
      if (confirmAction.type === "close") {
        await api.closeBook({
          market_id: Number(selectedMarket),
          year: confirmAction.year,
          month: confirmAction.month,
        });
        toast.success(
          `Locked ${confirmAction.monthLabel} for ${confirmAction.marketName}.`,
          { id: toastId },
        );
      } else {
        await api.reopenBook(confirmAction.id);
        toast.success(`Reopened ${confirmAction.monthLabel}.`, { id: toastId });
      }
      setConfirmAction(null);
      await loadHistory();
    } catch (err) {
      toast.error(
        err?.message ||
          (confirmAction.type === "close"
            ? "Couldn't lock this month."
            : "Couldn't reopen this month."),
        { id: toastId },
      );
    } finally {
      setIsMutating(false);
    }
  };

  return (
    <>
      <button
        type="button"
        onClick={() => setIsOpen(true)}
        className="flex items-center justify-center gap-2 bg-slate-800 hover:bg-slate-950 text-white font-bold text-sm px-4 py-2.5 rounded-lg shadow-[0_4px_10px_rgba(0,0,0,0.2)] transition-all hover:-translate-y-0.5 border border-slate-700 w-full"
      >
        <svg
          xmlns="http://www.w3.org/2000/svg"
          className="h-4 w-4 text-emerald-400"
          viewBox="0 0 20 20"
          fill="currentColor"
        >
          <path
            fillRule="evenodd"
            d="M5 9V7a5 5 0 0110 0v2a2 2 0 012 2v5a2 2 0 01-2 2H5a2 2 0 01-2-2v-5a2 2 0 012-2zm8-2v2H7V7a3 3 0 016 0z"
            clipRule="evenodd"
          />
        </svg>
        Monthly Reconciliations
      </button>

      {isOpen && (
        <div
          role="dialog"
          aria-modal="true"
          aria-label="Monthly Reconciliations"
          className="fixed inset-0 z-[100] flex items-center justify-center bg-slate-900/60 backdrop-blur-sm p-4"
          onClick={(e) => {
            if (e.target === e.currentTarget && !isMutating && !confirmAction) {
              setIsOpen(false);
            }
          }}
        >
          <div className="bg-white rounded-2xl shadow-2xl border border-slate-200 w-full max-w-3xl overflow-hidden flex flex-col max-h-[90vh]">
            {/* Header */}
            <div className="flex justify-between items-center px-6 py-5 border-b border-slate-100 bg-white">
              <div className="flex items-center gap-3.5">
                <div className="bg-indigo-50 text-indigo-600 p-2.5 rounded-xl border border-indigo-100">
                  <svg
                    xmlns="http://www.w3.org/2000/svg"
                    className="h-5 w-5"
                    fill="none"
                    viewBox="0 0 24 24"
                    stroke="currentColor"
                    strokeWidth={2}
                  >
                    <path
                      strokeLinecap="round"
                      strokeLinejoin="round"
                      d="M12 15v2m-6 4h12a2 2 0 002-2v-6a2 2 0 00-2-2H6a2 2 0 00-2 2v6a2 2 0 002 2zm10-10V7a4 4 0 00-8 0v4h8z"
                    />
                  </svg>
                </div>
                <div>
                  <h2 className="text-lg font-extrabold text-slate-800 tracking-tight">
                    Monthly Reconciliations
                  </h2>
                  <p className="text-xs text-slate-500 font-medium mt-0.5">
                    Lock accounting books and carry forward closed month
                    balances
                  </p>
                </div>
              </div>
              <button
                type="button"
                aria-label="Close modal"
                disabled={isMutating}
                onClick={() => setIsOpen(false)}
                className="text-slate-400 hover:bg-slate-100 hover:text-slate-700 p-2 rounded-full transition-colors disabled:opacity-50"
              >
                ✕
              </button>
            </div>

            {/* Body */}
            <div className="p-6 flex-1 overflow-y-auto custom-scrollbar bg-slate-50/50 space-y-6">
              {/* Lock Month Card */}
              <div className="bg-white border border-slate-200 p-5 rounded-xl shadow-sm">
                <h3 className="text-xs font-extrabold uppercase tracking-wider text-slate-700 mb-4 flex items-center gap-2">
                  <span className="w-2 h-2 rounded-full bg-rose-500" />
                  Lock Accounting Month
                </h3>

                <div className="grid grid-cols-1 sm:grid-cols-4 gap-3.5 items-end">
                  <div>
                    <label className="block text-[11px] font-bold text-slate-500 uppercase tracking-wide mb-1.5">
                      Market
                    </label>
                    <input
                      type="text"
                      value={displayMarketName || "All Markets"}
                      disabled
                      className="w-full border border-slate-200 rounded-lg px-3 py-2 text-sm font-semibold text-slate-600 bg-slate-50 cursor-not-allowed"
                    />
                  </div>

                  <div>
                    <label className="block text-[11px] font-bold text-slate-500 uppercase tracking-wide mb-1.5">
                      Year
                    </label>
                    <select
                      value={year}
                      disabled={isMutating}
                      onChange={(e) => setYear(Number(e.target.value))}
                      className="w-full border border-slate-300 rounded-lg px-3 py-2 text-sm font-semibold text-slate-900 outline-none focus:ring-2 focus:ring-indigo-500/20 focus:border-indigo-500 bg-white"
                    >
                      {yearOptions.map((y) => (
                        <option key={y} value={y}>
                          {y}
                        </option>
                      ))}
                    </select>
                  </div>

                  <div>
                    <label className="block text-[11px] font-bold text-slate-500 uppercase tracking-wide mb-1.5">
                      Month
                    </label>
                    <select
                      value={month}
                      disabled={isMutating}
                      onChange={(e) => setMonth(Number(e.target.value))}
                      className="w-full border border-slate-300 rounded-lg px-3 py-2 text-sm font-semibold text-slate-900 outline-none focus:ring-2 focus:ring-indigo-500/20 focus:border-indigo-500 bg-white"
                    >
                      {MONTHS.map((m) => (
                        <option key={m.value} value={m.value}>
                          {m.label} ({pad2(m.value)})
                        </option>
                      ))}
                    </select>
                  </div>

                  <div>
                    <button
                      type="button"
                      onClick={requestCloseBook}
                      disabled={isMutating || !hasSpecificMarket}
                      className="w-full flex items-center justify-center gap-2 bg-indigo-600 hover:bg-indigo-700 text-white font-semibold text-sm px-4 py-2 rounded-lg disabled:bg-slate-200 disabled:text-slate-400 disabled:cursor-not-allowed transition-colors shadow-sm"
                    >
                      {isMutating && confirmAction?.type === "close"
                        ? "Locking..."
                        : "Lock Book"}
                    </button>
                  </div>
                </div>

                {!hasSpecificMarket && (
                  <p className="text-xs text-amber-800 font-medium mt-3 bg-amber-50 px-3 py-2 rounded-lg border border-amber-200/80">
                    Select a specific market from the top bar to lock a month.
                  </p>
                )}
              </div>

              {/* History Table */}
              <div>
                <div className="flex items-center justify-between mb-3 px-1">
                  <h3 className="text-sm font-bold text-slate-800">
                    Closed Months History
                  </h3>
                  <span className="text-[11px] font-bold bg-slate-200/80 text-slate-700 px-2.5 py-1 rounded-md uppercase tracking-wider">
                    {displayMarketName || "All Markets"}
                  </span>
                </div>

                <div className="bg-white border border-slate-200 rounded-xl shadow-sm max-h-[320px] flex flex-col overflow-hidden">
                  <div className="overflow-y-auto custom-scrollbar flex-1">
                    <table className="w-full text-left text-xs whitespace-nowrap">
                      <thead className="bg-slate-50 text-slate-500 font-bold uppercase tracking-wider border-b border-slate-200 text-[10px] sticky top-0 z-10">
                        <tr>
                          <th className="px-5 py-3">Locked Month</th>
                          <th className="px-5 py-3">Market</th>
                          <th className="px-5 py-3 text-right">
                            Carried Balance
                          </th>
                          <th className="px-5 py-3 text-center">Action</th>
                        </tr>
                      </thead>
                      <tbody className="divide-y divide-slate-100 bg-white">
                        {isLoadingHistory ? (
                          Array.from({ length: 4 }).map((_, i) => (
                            <tr key={i} className="h-12">
                              {Array.from({ length: 4 }).map((__, j) => (
                                <td key={j} className="px-5 py-3">
                                  <div className="h-3.5 bg-slate-200/80 rounded animate-pulse w-20" />
                                </td>
                              ))}
                            </tr>
                          ))
                        ) : history.length === 0 ? (
                          <tr>
                            <td
                              colSpan={4}
                              className="py-10 text-center text-slate-500 font-medium text-sm"
                            >
                              No closed months recorded yet.
                            </td>
                          </tr>
                        ) : (
                          history.map((record) => {
                            const bal = Number(record.opening_balance) || 0;
                            const isNeg = bal < 0;
                            return (
                              <tr
                                key={record.id}
                                className="hover:bg-slate-50/70 transition-colors h-12"
                              >
                                <td className="px-5 py-2 font-mono font-bold text-slate-800">
                                  {formatYearMonth(record.reconciliation_month)}
                                </td>
                                <td className="px-5 py-2 font-medium text-slate-700">
                                  {record.market || "—"}
                                </td>
                                <td className="px-5 py-2 text-right">
                                  <span
                                    className={`font-mono font-extrabold px-2.5 py-1 rounded ${
                                      isNeg
                                        ? "text-rose-700 bg-rose-50"
                                        : "text-emerald-700 bg-emerald-50"
                                    }`}
                                  >
                                    {isNeg ? "-" : ""}${fmt2(Math.abs(bal))}
                                  </span>
                                </td>
                                <td className="px-5 py-2 text-center">
                                  <button
                                    type="button"
                                    onClick={() => requestReopen(record)}
                                    disabled={isMutating}
                                    className="text-[11px] font-bold text-slate-600 hover:text-rose-700 hover:border-rose-200 hover:bg-rose-50 bg-white border border-slate-200 px-3 py-1.5 rounded-lg transition-colors disabled:opacity-50"
                                  >
                                    Reopen
                                  </button>
                                </td>
                              </tr>
                            );
                          })
                        )}
                      </tbody>
                    </table>
                  </div>
                </div>
              </div>
            </div>
          </div>

          {/* Inline Confirmation Dialog */}
          {confirmAction && (
            <div
              role="alertdialog"
              aria-modal="true"
              aria-label="Confirm reconciliation action"
              className="fixed inset-0 z-[110] flex items-center justify-center bg-slate-900/50 backdrop-blur-[1px] p-4"
              onClick={(e) => {
                if (e.target === e.currentTarget && !isMutating) {
                  setConfirmAction(null);
                }
              }}
            >
              <div className="bg-white rounded-2xl shadow-2xl border border-slate-200 w-full max-w-md p-6 space-y-4">
                <h3
                  className={`text-base font-extrabold ${
                    confirmAction.type === "reopen"
                      ? "text-rose-700"
                      : "text-slate-900"
                  }`}
                >
                  {confirmAction.type === "close"
                    ? `Lock ${confirmAction.monthLabel}?`
                    : `Reopen ${confirmAction.monthLabel}?`}
                </h3>
                <p className="text-xs text-slate-600 leading-relaxed">
                  {confirmAction.type === "close" ? (
                    <>
                      Closing books for{" "}
                      <strong>{confirmAction.monthLabel}</strong> in{" "}
                      <strong>{confirmAction.marketName}</strong> will block new
                      entries, edits, and approvals for that month until
                      reopened.
                    </>
                  ) : (
                    <>
                      Reopening <strong>{confirmAction.monthLabel}</strong> in{" "}
                      <strong>{confirmAction.marketName}</strong> will unlock
                      records for that month so users can add or edit entries
                      again.
                    </>
                  )}
                </p>

                <div className="flex justify-end gap-2.5 pt-2">
                  <button
                    type="button"
                    disabled={isMutating}
                    onClick={() => setConfirmAction(null)}
                    className="px-4 py-2 rounded-lg text-xs font-semibold bg-slate-100 hover:bg-slate-200 text-slate-700 disabled:opacity-50"
                  >
                    Cancel
                  </button>
                  <button
                    type="button"
                    disabled={isMutating}
                    onClick={executeConfirmedAction}
                    className={`px-4 py-2 rounded-lg text-xs font-semibold text-white shadow-sm disabled:opacity-50 ${
                      confirmAction.type === "reopen"
                        ? "bg-rose-600 hover:bg-rose-700"
                        : "bg-indigo-600 hover:bg-indigo-700"
                    }`}
                  >
                    {isMutating
                      ? "Processing..."
                      : confirmAction.type === "close"
                        ? "Confirm Lock"
                        : "Confirm Reopen"}
                  </button>
                </div>
              </div>
            </div>
          )}
        </div>
      )}
    </>
  );
}
