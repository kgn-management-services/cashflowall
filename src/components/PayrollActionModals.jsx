// src/components/PayrollActionModals.jsx
import React, { useState, useEffect } from "react";
import toast from "react-hot-toast";
import api from "../services/api.js";
import { fmt2, num } from "../utils/utils.js";
import { round2, toCents } from "../utils/payrollCalculator.js";
import NumericInput from "./NumericInput.jsx";

export function isBookClosedError(err) {
  const code = err?.response?.data?.error || err?.error;
  const msg = String(err?.response?.data?.message || err?.message || "");
  return code === "BOOK_CLOSED" || msg.toLowerCase().includes("book closed");
}

export function getErrorMessage(err, fallback) {
  return (
    err?.response?.data?.error ||
    err?.response?.data?.message ||
    err?.message ||
    fallback
  );
}

export function ModalShell({
  isOpen,
  onClose,
  disabled,
  maxWidth = "max-w-md",
  children,
}) {
  useEffect(() => {
    if (!isOpen) return;
    const onKeyDown = (e) => {
      if (e.key === "Escape" && !disabled) onClose();
    };
    window.addEventListener("keydown", onKeyDown);
    return () => window.removeEventListener("keydown", onKeyDown);
  }, [isOpen, disabled, onClose]);

  if (!isOpen) return null;

  return (
    <div
      role="dialog"
      aria-modal="true"
      className="fixed inset-0 z-[60] flex items-center justify-center bg-slate-900/50 backdrop-blur-sm p-4"
      onClick={(e) => {
        if (e.target === e.currentTarget && !disabled) onClose();
      }}
    >
      <div className={`bg-white rounded-2xl shadow-2xl w-full ${maxWidth} p-6`}>
        {children}
      </div>
    </div>
  );
}

export function IssuePayrollModal({
  row,
  selectedMarket,
  onClose,
  onSuccess,
  onBookClosed,
}) {
  const [notes, setNotes] = useState("");
  const [isSubmitting, setIsSubmitting] = useState(false);

  useEffect(() => {
    if (row) setNotes(row.notes || "");
  }, [row]);

  const handleSubmit = async (e) => {
    e.preventDefault();
    if (!row || isSubmitting) return;

    const trimmed = notes.trim();
    if (!trimmed) {
      toast.error("Add a short note describing the issue before submitting.");
      return;
    }

    setIsSubmitting(true);
    const toastId = toast.loading("Sending issue note...");
    try {
      await api.issuePayrollExpense(row.id, {
        notes: trimmed,
        date: row.date,
        market_id: row.market_id || selectedMarket,
      });
      toast.success(
        "Issue reported. Approval and audit were reset to Pending.",
        {
          id: toastId,
        },
      );
      onClose();
      onSuccess?.();
    } catch (err) {
      if (isBookClosedError(err)) {
        toast.dismiss(toastId);
        onClose();
        onBookClosed?.();
      } else {
        toast.error(
          getErrorMessage(
            err,
            "Couldn't submit your issue note. Please try again.",
          ),
          { id: toastId },
        );
      }
    } finally {
      setIsSubmitting(false);
    }
  };

  return (
    <ModalShell isOpen={Boolean(row)} onClose={onClose} disabled={isSubmitting}>
      <form onSubmit={handleSubmit}>
        <h3 className="text-lg font-bold text-slate-800 mb-1.5 flex items-center gap-2">
          <svg
            className="h-5 w-5 text-amber-500 shrink-0"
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
          Report an Issue
        </h3>
        <p className="text-xs text-slate-500 mb-4">
          Flagging an issue resets both approval and audit status back to{" "}
          <strong className="text-slate-700">Pending</strong> for review.
        </p>

        <textarea
          className="w-full border border-slate-300 rounded-lg p-3 text-sm focus:ring-2 focus:ring-indigo-500 outline-none mb-4 resize-none"
          rows={4}
          placeholder="What needs to be corrected on this payroll entry?"
          value={notes}
          onChange={(e) => setNotes(e.target.value)}
          disabled={isSubmitting}
          autoFocus
        />

        <div className="flex justify-end gap-2.5">
          <button
            type="button"
            onClick={onClose}
            disabled={isSubmitting}
            className="px-4 py-2 bg-slate-100 hover:bg-slate-200 text-slate-700 rounded-lg text-sm font-semibold disabled:opacity-50"
          >
            Cancel
          </button>
          <button
            type="submit"
            disabled={isSubmitting}
            className="px-4 py-2 bg-amber-500 hover:bg-amber-600 text-white rounded-lg text-sm font-semibold shadow-sm disabled:opacity-50"
          >
            {isSubmitting ? "Submitting..." : "Submit Issue"}
          </button>
        </div>
      </form>
    </ModalShell>
  );
}

export function MarkPaidModal({
  row,
  selectedMarket,
  onClose,
  onSuccess,
  onBookClosed,
}) {
  const [paidAmount, setPaidAmount] = useState("");
  const [reason, setReason] = useState("");
  const [isSubmitting, setIsSubmitting] = useState(false);

  const calculatedFinal = row
    ? round2(num(row.net_final_pay ?? row.amount ?? 0))
    : 0;

  useEffect(() => {
    if (!row) return;
    const finalVal = round2(num(row.net_final_pay ?? row.amount ?? 0));
    const existingMm = num(row.add_amount_by_mm ?? 0);
    setPaidAmount(existingMm > 0 ? String(existingMm) : String(finalVal));
    setReason(row.reason_for_add_amount || "");
  }, [row]);

  const paidDiffers =
    Boolean(row) && toCents(paidAmount) !== toCents(calculatedFinal);

  const handleSubmit = async (e) => {
    e.preventDefault();
    if (!row || isSubmitting) return;

    const rawTrimmed = String(paidAmount).trim();
    if (rawTrimmed === "" || Number.isNaN(Number(rawTrimmed))) {
      toast.error("Enter a valid dollar amount.");
      return;
    }

    const mmAmount = round2(num(rawTrimmed));
    if (mmAmount < 0) {
      toast.error("Paid amount can't be negative.");
      return;
    }

    const amountsMatch = toCents(calculatedFinal) === toCents(mmAmount);
    if (!amountsMatch && !reason.trim()) {
      toast.error(
        "Explain why the paid amount differs from the calculated final pay.",
      );
      return;
    }

    setIsSubmitting(true);
    const toastId = toast.loading("Saving payment details...");
    try {
      await api.markPayrollPaid(row.id, {
        add_amount_by_mm: mmAmount,
        reason_for_add_amount: reason.trim(),
        date: row.date,
        market_id: row.market_id || selectedMarket,
      });

      toast.success(
        amountsMatch
          ? "Marked as paid."
          : "Payment recorded. Because the amount differs, status was reset to Pending for re-verification.",
        { id: toastId },
      );
      onClose();
      onSuccess?.();
    } catch (err) {
      if (isBookClosedError(err)) {
        toast.dismiss(toastId);
        onClose();
        onBookClosed?.();
      } else {
        toast.error(
          getErrorMessage(
            err,
            "Couldn't save payment details. Please try again.",
          ),
          { id: toastId },
        );
      }
    } finally {
      setIsSubmitting(false);
    }
  };

  return (
    <ModalShell isOpen={Boolean(row)} onClose={onClose} disabled={isSubmitting}>
      <form onSubmit={handleSubmit}>
        <h3 className="text-lg font-bold text-slate-800 mb-3 flex items-center gap-2">
          <svg
            className="h-5 w-5 text-emerald-500 shrink-0"
            fill="none"
            viewBox="0 0 24 24"
            stroke="currentColor"
            strokeWidth={2}
          >
            <path
              strokeLinecap="round"
              strokeLinejoin="round"
              d="M9 12l2 2 4-4m6 2a9 9 0 11-18 0 9 9 0 0118 0z"
            />
          </svg>
          Record Payment
        </h3>

        <div className="bg-slate-50 p-3 rounded-xl border border-slate-100 mb-4 flex items-center justify-between gap-2">
          <div>
            <p className="text-[11px] text-slate-500 uppercase font-bold tracking-wide">
              Calculated Final Pay
            </p>
            <p className="text-lg font-mono font-extrabold text-indigo-700">
              ${fmt2(calculatedFinal)}
            </p>
          </div>
          <button
            type="button"
            disabled={isSubmitting}
            onClick={() => setPaidAmount(String(calculatedFinal))}
            className="px-2.5 py-1.5 text-xs font-semibold bg-indigo-100 hover:bg-indigo-200 text-indigo-800 rounded-lg transition-colors disabled:opacity-50"
          >
            Match Final Pay
          </button>
        </div>

        <div className="space-y-4">
          <div>
            <label className="block text-xs font-bold text-slate-600 uppercase tracking-wide mb-1">
              Amount Paid by Market Manager *
            </label>
            <NumericInput
              step="0.01"
              disabled={isSubmitting}
              className="w-full border border-slate-300 rounded-lg p-2.5 text-sm focus:ring-2 focus:ring-emerald-500 outline-none font-mono font-bold text-slate-800"
              placeholder="e.g. 1200.50"
              value={paidAmount}
              onChange={(e) => setPaidAmount(e.target.value)}
            />
          </div>

          <div>
            <label className="block text-xs font-bold text-slate-600 uppercase tracking-wide mb-1">
              Note / Reason
              {paidDiffers && (
                <span className="text-rose-600 ml-1">
                  (Required for variance)
                </span>
              )}
            </label>
            <textarea
              className={`w-full border rounded-lg p-3 text-sm outline-none resize-none ${
                paidDiffers && !reason.trim()
                  ? "border-rose-400 bg-rose-50/50 focus:ring-2 focus:ring-rose-500"
                  : "border-slate-300 focus:ring-2 focus:ring-emerald-500"
              }`}
              rows={3}
              disabled={isSubmitting}
              placeholder={
                paidDiffers
                  ? "Explain why the paid amount differs from Final Pay..."
                  : "Optional payment note..."
              }
              value={reason}
              onChange={(e) => setReason(e.target.value)}
            />
          </div>
        </div>

        <div className="flex justify-end gap-2.5 mt-6 border-t border-slate-100 pt-4">
          <button
            type="button"
            onClick={onClose}
            disabled={isSubmitting}
            className="px-4 py-2 bg-slate-100 hover:bg-slate-200 text-slate-700 rounded-lg text-sm font-semibold disabled:opacity-50"
          >
            Cancel
          </button>
          <button
            type="submit"
            disabled={isSubmitting}
            className="px-4 py-2 bg-emerald-600 hover:bg-emerald-700 text-white rounded-lg text-sm font-semibold shadow-sm disabled:opacity-50"
          >
            {isSubmitting ? "Saving..." : "Save Payment"}
          </button>
        </div>
      </form>
    </ModalShell>
  );
}
