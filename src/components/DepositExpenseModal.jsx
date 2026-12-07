// src/components/DepositExpenseModal.jsx
import React, { useEffect } from "react";
import ExpenseEntryForm from "./ExpenseEntryForm.jsx";

export default function DepositExpenseModal({
  isOpen,
  initialData,
  onClose,
  onSuccess,
  onBookClosed,
}) {
  useEffect(() => {
    if (!isOpen) return;
    const onKeyDown = (e) => {
      if (e.key === "Escape") onClose?.();
    };
    window.addEventListener("keydown", onKeyDown);
    return () => window.removeEventListener("keydown", onKeyDown);
  }, [isOpen, onClose]);

  if (!isOpen) return null;

  return (
    <div
      role="dialog"
      aria-modal="true"
      aria-label="Add Deposit Expense"
      className="fixed inset-0 z-[70] flex items-center justify-center bg-slate-900/60 backdrop-blur-sm p-4 overflow-y-auto"
      onClick={(e) => {
        if (e.target === e.currentTarget) onClose?.();
      }}
    >
      <div className="bg-white rounded-2xl shadow-2xl w-full max-w-2xl overflow-hidden my-auto">
        <div className="px-6 py-4 bg-slate-900 text-white flex items-center justify-between gap-4">
          <div>
            <p className="text-[11px] font-bold uppercase tracking-wider text-amber-300">
              Deposit Reconciliation Expense
            </p>
            <h3 className="text-base font-extrabold mt-0.5">
              {initialData?.store || "Select Store"}
              {initialData?.date ? ` • ${initialData.date}` : ""}
            </h3>
          </div>
          <button
            type="button"
            onClick={onClose}
            className="px-2.5 py-1 rounded-lg bg-white/10 hover:bg-white/20 text-xs font-bold text-white transition-colors"
          >
            Esc ✕
          </button>
        </div>

        <div className="p-6">
          <ExpenseEntryForm
            marketId={initialData?.market_id}
            initialData={{
              ...initialData,
              expense_type: "deposit_expense",
            }}
            lockExpenseType
            lockContext={Boolean(initialData?.store_id && initialData?.date)}
            compact
            onCancel={onClose}
            onSuccess={(created) => {
              onSuccess?.(created);
              onClose?.();
            }}
            onBookClosed={() => {
              onClose?.();
              onBookClosed?.();
            }}
          />
        </div>
      </div>
    </div>
  );
}
