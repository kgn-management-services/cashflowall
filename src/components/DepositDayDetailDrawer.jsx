// src/components/DepositDayDetailDrawer.jsx
import React, { useEffect, useState, useCallback, useRef } from "react";
import { Link } from "react-router-dom";
import api from "../services/api.js";
import { fmt2 } from "../utils/utils.js";
import ExpenseEntryForm from "./ExpenseEntryForm.jsx";
import ChargebackEntryModal from "./ChargebackEntryModal.jsx";
import BookClosedPopup from "./BookClosedPopup.jsx";

function diffTone(val) {
  const n = Number(val) || 0;
  if (Math.abs(n) < 0.005) return "text-slate-600";
  return n < 0 ? "text-rose-600" : "text-emerald-600";
}

function DrawerSkeleton() {
  return (
    <div className="space-y-5 animate-pulse">
      <div className="grid grid-cols-2 sm:grid-cols-4 gap-3">
        {Array.from({ length: 4 }).map((_, i) => (
          <div key={i} className="h-16 bg-slate-100 rounded-xl" />
        ))}
      </div>
      <div className="h-32 bg-slate-100 rounded-xl" />
      <div className="h-44 bg-slate-100 rounded-xl" />
    </div>
  );
}

export default function DepositDayDetailDrawer({
  selection,
  onClose,
  onDataChanged,
}) {
  const [data, setData] = useState(null);
  const [loading, setLoading] = useState(false);
  const [error, setError] = useState("");
  const [activeTab, setActiveTab] = useState("sales");

  const [drawerStores, setDrawerStores] = useState([]);
  const [isAddExpenseOpen, setIsAddExpenseOpen] = useState(false);
  const [isAddChargebackOpen, setIsAddChargebackOpen] = useState(false);
  const [showClosedPopup, setShowClosedPopup] = useState(false);

  const fetchSeqRef = useRef(0);

  const fetchDetails = useCallback(async () => {
    if (!selection) return;
    const seq = ++fetchSeqRef.current;
    setLoading(true);
    setError("");
    try {
      const res = await api.getDashboardDayDetails({
        mode: "deposits",
        date: selection.date,
        market_id: selection.market_id,
        store_id: selection.store_id ? selection.store_id : "market",
      });
      if (seq !== fetchSeqRef.current) return;
      setData(res);
    } catch (err) {
      if (seq !== fetchSeqRef.current) return;
      setError(
        err?.response?.data?.message ||
          err?.message ||
          "Failed to load deposit details.",
      );
    } finally {
      if (seq === fetchSeqRef.current) setLoading(false);
    }
  }, [selection]);

  useEffect(() => {
    if (!selection) return;
    setActiveTab(selection.initialTab || "sales");
    setIsAddExpenseOpen(false);
    setIsAddChargebackOpen(false);
    fetchDetails();
  }, [selection, fetchDetails]);

  // Load stores for the selection's market so ChargebackEntryModal has full store options
  useEffect(() => {
    if (!selection?.market_id) {
      setDrawerStores([]);
      return;
    }
    let active = true;
    const seedStore = selection.store_id
      ? [
          {
            id: selection.store_id,
            name: selection.store || `Store #${selection.store_id}`,
          },
        ]
      : [];
    setDrawerStores(seedStore);

    api
      .getStores(selection.market_id)
      .then((res) => {
        if (!active) return;
        const list = Array.isArray(res) ? res : res?.data || [];
        setDrawerStores(list.length > 0 ? list : seedStore);
      })
      .catch(() => {
        if (active) setDrawerStores(seedStore);
      });

    return () => {
      active = false;
    };
  }, [selection?.market_id, selection?.store_id, selection?.store]);

  // Close drawer on Escape only when no inner modal is open
  useEffect(() => {
    if (!selection) return;
    const onKeyDown = (e) => {
      if (e.key !== "Escape") return;
      if (showClosedPopup) return;
      if (isAddExpenseOpen) {
        setIsAddExpenseOpen(false);
        return;
      }
      if (isAddChargebackOpen) return;
      onClose();
    };
    window.addEventListener("keydown", onKeyDown);
    return () => window.removeEventListener("keydown", onKeyDown);
  }, [
    selection,
    onClose,
    isAddExpenseOpen,
    isAddChargebackOpen,
    showClosedPopup,
  ]);

  if (!selection) return null;

  const summary = data?.summary || selection;
  const sales = data?.sales || [];
  const pickups = data?.pickups || [];
  const depositExpenses = data?.deposit_expenses || [];
  const chargebacks = data?.chargebacks || [];

  const primaryPosDataId = sales.length === 1 ? sales[0].id : undefined;

  const handleExpenseCreated = () => {
    setIsAddExpenseOpen(false);
    setActiveTab("deposit_expenses");
    fetchDetails();
    onDataChanged?.();
  };

  const handleChargebackCreated = () => {
    setIsAddChargebackOpen(false);
    setActiveTab("chargebacks");
    fetchDetails();
    onDataChanged?.();
  };

  const tabs = [
    { id: "sales", label: "POS Entries", count: sales.length },
    { id: "pickups", label: "Pickups", count: pickups.length },
    {
      id: "deposit_expenses",
      label: "Deposit Exp",
      count: depositExpenses.length,
    },
    { id: "chargebacks", label: "Chargebacks", count: chargebacks.length },
  ];

  return (
    <div
      className="fixed inset-0 z-50 flex justify-end bg-slate-900/45 backdrop-blur-[1px]"
      onClick={() => {
        if (!isAddExpenseOpen && !isAddChargebackOpen && !showClosedPopup) {
          onClose();
        }
      }}
      role="dialog"
      aria-modal="true"
      aria-label="Store Deposit Day Details"
    >
      <div
        className="w-full max-w-3xl bg-white h-full shadow-2xl flex flex-col overflow-hidden"
        onClick={(e) => e.stopPropagation()}
      >
        {/* Header */}
        <div className="px-6 py-4 bg-slate-900 text-white flex items-start justify-between gap-4">
          <div>
            <p className="text-[11px] font-bold uppercase tracking-wider text-indigo-300">
              Deposit &amp; Variance Audit • {selection.date}
            </p>
            <h2 className="text-lg font-extrabold mt-0.5">
              {selection.store || "Market-Level"}
            </h2>
            <p className="text-xs text-slate-300">{selection.market}</p>
          </div>
          <button
            type="button"
            onClick={onClose}
            className="px-2.5 py-1 rounded-lg bg-white/10 hover:bg-white/20 text-xs font-bold text-white transition-colors shrink-0"
          >
            Esc ✕
          </button>
        </div>

        {/* Quick Actions Bar */}
        <div className="px-6 py-3 bg-slate-50 border-b border-slate-200 flex flex-wrap items-center justify-between gap-2">
          <span className="text-[11px] font-bold uppercase tracking-wider text-slate-500">
            Quick Actions
          </span>
          <div className="flex flex-wrap items-center gap-2">
            <button
              type="button"
              onClick={() => setIsAddExpenseOpen(true)}
              className="inline-flex items-center gap-1.5 px-3 py-1.5 rounded-lg bg-amber-600 hover:bg-amber-700 text-white text-xs font-bold shadow-sm transition-colors"
            >
              <span>+</span> Add Expense
            </button>
            <button
              type="button"
              onClick={() => setIsAddChargebackOpen(true)}
              className="inline-flex items-center gap-1.5 px-3 py-1.5 rounded-lg bg-rose-600 hover:bg-rose-700 text-white text-xs font-bold shadow-sm transition-colors"
            >
              <span>+</span> Add Chargeback
            </button>
          </div>
        </div>

        {/* Body */}
        <div className="flex-1 overflow-y-auto p-6 space-y-6">
          {loading ? (
            <DrawerSkeleton />
          ) : error ? (
            <div className="bg-rose-50 border border-rose-200 rounded-xl p-4 flex items-center justify-between gap-4">
              <span className="text-sm text-rose-800 font-medium">{error}</span>
              <button
                type="button"
                onClick={fetchDetails}
                className="px-3 py-1.5 bg-rose-600 hover:bg-rose-700 text-white text-xs font-bold rounded-lg"
              >
                Retry
              </button>
            </div>
          ) : (
            <>
              {/* Reconciliation Waterfall */}
              <div className="bg-slate-50 border border-slate-200 rounded-xl p-4 space-y-3">
                <h3 className="text-xs font-extrabold uppercase tracking-wider text-slate-500">
                  Variance Reconciliation Waterfall
                </h3>
                <div className="grid grid-cols-2 sm:grid-cols-4 gap-3 text-xs font-mono">
                  <div className="bg-white p-3 rounded-lg border border-slate-200">
                    <div className="font-sans text-[11px] text-slate-500">
                      Cash Diff
                    </div>
                    <div
                      className={`text-sm font-extrabold mt-1 ${diffTone(summary.cash_diff)}`}
                    >
                      ${fmt2(summary.cash_diff)}
                    </div>
                    <div className="font-sans text-[10px] text-slate-400 mt-1">
                      Pickup ${fmt2(summary.pickup)} + Bank $
                      {fmt2(summary.pos_cashinbank)} − POS $
                      {fmt2(summary.pos_cash)}
                    </div>
                  </div>

                  <div className="bg-white p-3 rounded-lg border border-slate-200">
                    <div className="font-sans text-[11px] text-slate-500">
                      Card Diff
                    </div>
                    <div
                      className={`text-sm font-extrabold mt-1 ${diffTone(summary.card_diff)}`}
                    >
                      ${fmt2(summary.card_diff)}
                    </div>
                    <div className="font-sans text-[10px] text-slate-400 mt-1">
                      Bank ${fmt2(summary.pos_debitinbank)} − POS $
                      {fmt2(summary.pos_debit)}
                    </div>
                  </div>

                  <div className="bg-white p-3 rounded-lg border border-slate-200">
                    <div className="font-sans text-[11px] text-slate-500">
                      Adj. + Dep Exp + CB
                    </div>
                    <div className="text-sm font-extrabold mt-1 text-amber-700">
                      $
                      {fmt2(
                        (Number(summary.adjustment_amount) || 0) +
                          (Number(summary.deposit_expense) || 0) +
                          (Number(summary.chargebacks) || 0),
                      )}
                    </div>
                    <div className="font-sans text-[10px] text-slate-400 mt-1">
                      Adj ${fmt2(summary.adjustment_amount)} • Dep $
                      {fmt2(summary.deposit_expense)} • CB $
                      {fmt2(summary.chargebacks)}
                    </div>
                  </div>

                  <div className="bg-indigo-50 p-3 rounded-lg border border-indigo-200">
                    <div className="font-sans text-[11px] font-bold text-indigo-700">
                      Final POS Variance
                    </div>
                    <div
                      className={`text-base font-extrabold mt-1 ${diffTone(summary.final_pos_variance)}`}
                    >
                      ${fmt2(summary.final_pos_variance)}
                    </div>
                    <div className="font-sans text-[10px] text-indigo-600/80 mt-1">
                      QPay Diff: ${fmt2(summary.qpay_diff)}
                    </div>
                  </div>
                </div>
              </div>

              {/* Section Tabs */}
              <div className="flex flex-wrap gap-2 border-b border-slate-200 pb-2">
                {tabs.map((tab) => (
                  <button
                    key={tab.id}
                    type="button"
                    onClick={() => setActiveTab(tab.id)}
                    className={`px-3.5 py-1.5 rounded-lg text-xs font-bold transition-colors ${
                      activeTab === tab.id
                        ? "bg-indigo-600 text-white"
                        : "bg-slate-100 text-slate-600 hover:bg-slate-200"
                    }`}
                  >
                    {tab.label} ({tab.count})
                  </button>
                ))}
              </div>

              {/* Tab 1: POS Entries */}
              {activeTab === "sales" && (
                <div className="space-y-3">
                  {sales.length === 0 ? (
                    <p className="text-sm text-slate-400 text-center py-8">
                      No POS sales entries recorded for this store on{" "}
                      {selection.date}.
                    </p>
                  ) : (
                    sales.map((s) => (
                      <div
                        key={s.id}
                        className="border border-slate-200 rounded-xl p-4 hover:border-indigo-200 transition-colors"
                      >
                        <div className="flex items-center justify-between gap-2 mb-3">
                          <div className="flex items-center gap-2">
                            <span className="text-xs font-extrabold text-slate-800">
                              POS Entry #{s.id}
                            </span>
                            {s.is_locked && (
                              <span className="text-[10px] font-bold uppercase px-2 py-0.5 rounded-full bg-slate-100 text-slate-600">
                                Locked
                              </span>
                            )}
                          </div>
                          <Link
                            to={`/cashflow/sales/${s.id}`}
                            className="text-xs font-bold text-indigo-600 hover:text-indigo-800"
                          >
                            Open Sale Detail →
                          </Link>
                        </div>

                        <div className="grid grid-cols-2 sm:grid-cols-4 gap-2 text-xs font-mono">
                          <div className="bg-slate-50 rounded p-2">
                            <span className="block font-sans text-[10px] text-slate-400">
                              Cash POS / Bank
                            </span>
                            <span className="font-bold text-slate-800">
                              ${fmt2(s.pos_cash)} / ${fmt2(s.pos_cashinbank)}
                            </span>
                          </div>
                          <div className="bg-slate-50 rounded p-2">
                            <span className="block font-sans text-[10px] text-slate-400">
                              Card POS / Bank
                            </span>
                            <span className="font-bold text-slate-800">
                              ${fmt2(s.pos_debit)} / ${fmt2(s.pos_debitinbank)}
                            </span>
                          </div>
                          <div className="bg-slate-50 rounded p-2">
                            <span className="block font-sans text-[10px] text-slate-400">
                              QPay Amt / Bank
                            </span>
                            <span className="font-bold text-slate-800">
                              ${fmt2(s.qpay_payment)} / ${fmt2(s.qpay_inbank)}
                            </span>
                          </div>
                          <div className="bg-amber-50/70 rounded p-2">
                            <span className="block font-sans text-[10px] text-amber-700">
                              Adjustment
                            </span>
                            <span className="font-bold text-amber-800">
                              ${fmt2(s.adjustment_amount)}
                            </span>
                          </div>
                        </div>

                        {s.notes && (
                          <p className="mt-2.5 text-xs text-slate-600 bg-slate-50 rounded px-3 py-1.5">
                            <strong className="text-slate-700">Notes:</strong>{" "}
                            {s.notes}
                          </p>
                        )}
                      </div>
                    ))
                  )}
                </div>
              )}

              {/* Tab 2: Pickups */}
              {activeTab === "pickups" && (
                <div className="space-y-2.5">
                  {pickups.length === 0 ? (
                    <p className="text-sm text-slate-400 text-center py-8">
                      No approved &amp; audited pickups recorded for this store
                      on {selection.date}.
                    </p>
                  ) : (
                    pickups.map((p) => (
                      <div
                        key={p.id}
                        className="border border-slate-200 rounded-xl p-3.5 flex items-center justify-between gap-4"
                      >
                        <div>
                          <div className="flex items-center gap-2">
                            <span className="text-xs font-bold text-slate-800">
                              Pickup #{p.id}
                            </span>
                            <span className="text-[10px] font-bold uppercase px-2 py-0.5 rounded-full bg-emerald-100 text-emerald-700">
                              Audited
                            </span>
                          </div>
                          <p className="text-xs text-slate-500 mt-1">
                            {p.notes || "No notes provided"}
                          </p>
                        </div>
                        <div className="text-right shrink-0">
                          <div className="text-sm font-mono font-extrabold text-emerald-700">
                            ${fmt2(p.cash_entry)}
                          </div>
                          <Link
                            to={`/cashflow/pickup-history/${p.id}`}
                            className="text-[11px] font-bold text-indigo-600 hover:text-indigo-800"
                          >
                            View Pickup →
                          </Link>
                        </div>
                      </div>
                    ))
                  )}
                </div>
              )}

              {/* Tab 3: Deposit Expenses */}
              {activeTab === "deposit_expenses" && (
                <div className="space-y-2.5">
                  {depositExpenses.length === 0 ? (
                    <div className="text-center py-8 space-y-3">
                      <p className="text-sm text-slate-400">
                        No approved &amp; audited deposit expenses recorded for
                        this store on {selection.date}.
                      </p>
                      <button
                        type="button"
                        onClick={() => setIsAddExpenseOpen(true)}
                        className="inline-flex items-center gap-1.5 px-4 py-2 rounded-lg bg-amber-50 hover:bg-amber-100 text-amber-800 border border-amber-200 text-xs font-bold transition-colors"
                      >
                        + Add Deposit Expense
                      </button>
                    </div>
                  ) : (
                    depositExpenses.map((e) => (
                      <div
                        key={e.id}
                        className="border border-amber-200/80 bg-amber-50/30 rounded-xl p-3.5 flex items-start justify-between gap-4"
                      >
                        <div className="space-y-1">
                          <div className="flex flex-wrap items-center gap-2">
                            <span className="text-xs font-extrabold text-slate-800">
                              Deposit Expense #{e.id}
                            </span>
                            <span className="text-[10px] font-bold uppercase px-2 py-0.5 rounded-full bg-amber-100 text-amber-800">
                              {e.category
                                ? e.category.replace(/_/g, " ")
                                : "Expense"}
                            </span>
                          </div>
                          <p className="text-xs text-slate-600">
                            {e.comment || "No description"}
                          </p>
                          <div className="flex items-center gap-3 text-[11px] text-slate-400">
                            {e.submitted_by && (
                              <span>By: {e.submitted_by}</span>
                            )}
                            {e.upload_url && (
                              <a
                                href={e.upload_url}
                                target="_blank"
                                rel="noreferrer"
                                className="text-indigo-600 hover:underline font-semibold"
                              >
                                View Receipt ↗
                              </a>
                            )}
                          </div>
                        </div>
                        <div className="text-right shrink-0">
                          <div className="text-sm font-mono font-extrabold text-amber-800">
                            ${fmt2(e.amount)}
                          </div>
                          <Link
                            to={`/cashflow/expense-history/${e.id}`}
                            className="text-[11px] font-bold text-indigo-600 hover:text-indigo-800"
                          >
                            View Expense →
                          </Link>
                        </div>
                      </div>
                    ))
                  )}
                </div>
              )}

              {/* Tab 4: Chargebacks */}
              {activeTab === "chargebacks" && (
                <div className="space-y-2.5">
                  {chargebacks.length === 0 ? (
                    <div className="text-center py-8 space-y-3">
                      <p className="text-sm text-slate-400">
                        No chargebacks recorded for this store on{" "}
                        {selection.date}.
                      </p>
                      <button
                        type="button"
                        onClick={() => setIsAddChargebackOpen(true)}
                        className="inline-flex items-center gap-1.5 px-4 py-2 rounded-lg bg-rose-50 hover:bg-rose-100 text-rose-700 border border-rose-200 text-xs font-bold transition-colors"
                      >
                        + Add Chargeback
                      </button>
                    </div>
                  ) : (
                    chargebacks.map((cb) => (
                      <div
                        key={cb.id}
                        className="border border-rose-100 bg-rose-50/30 rounded-xl p-3.5 flex items-center justify-between gap-4"
                      >
                        <div>
                          <div className="flex items-center gap-2">
                            <span className="text-xs font-bold text-slate-800">
                              Chargeback #{cb.id}
                            </span>
                            {cb.status && (
                              <span className="text-[10px] font-bold uppercase px-2 py-0.5 rounded-full bg-slate-100 text-slate-600">
                                {cb.status}
                              </span>
                            )}
                          </div>
                          <p className="text-xs text-slate-500 mt-0.5">
                            {cb.notes || "No notes"}
                          </p>
                        </div>
                        <div className="text-sm font-mono font-extrabold text-rose-700 shrink-0">
                          ${fmt2(cb.chargeback_amount)}
                        </div>
                      </div>
                    ))
                  )}
                </div>
              )}
            </>
          )}
        </div>
      </div>

      {/* Add Deposit Expense Modal */}
      {isAddExpenseOpen && (
        <div
          role="dialog"
          aria-modal="true"
          aria-label="Add Deposit Expense"
          className="fixed inset-0 z-[60] flex items-center justify-center bg-slate-900/60 backdrop-blur-sm p-4 overflow-y-auto"
          onClick={(e) => {
            if (e.target === e.currentTarget) setIsAddExpenseOpen(false);
          }}
        >
          <div
            className="bg-white rounded-2xl shadow-2xl border border-slate-200 w-full max-w-2xl overflow-hidden my-auto"
            onClick={(e) => e.stopPropagation()}
          >
            <div className="px-6 py-4 bg-amber-50/80 border-b border-amber-200/80 flex items-center justify-between gap-4">
              <div>
                <h3 className="text-base font-extrabold text-amber-950">
                  Add Deposit Expense
                </h3>
                <p className="text-xs text-amber-800/80 mt-0.5">
                  {selection.store || "Select a store"} &bull;{" "}
                  {selection.market} &bull; {selection.date}
                </p>
              </div>
              <button
                type="button"
                aria-label="Close add expense modal"
                onClick={() => setIsAddExpenseOpen(false)}
                className="text-amber-700 hover:bg-amber-200/60 p-1.5 rounded-full transition-colors"
              >
                ✕
              </button>
            </div>
            <div className="p-6 max-h-[80vh] overflow-y-auto">
              <ExpenseEntryForm
                marketId={selection.market_id}
                initialData={{
                  date: selection.date,
                  market_id: selection.market_id,
                  market: selection.market,
                  store_id: selection.store_id || "",
                  store: selection.store || "",
                  expense_type: "deposit_expense",
                }}
                lockExpenseType
                lockContext={Boolean(selection.store_id)}
                compact
                onSuccess={handleExpenseCreated}
                onCancel={() => setIsAddExpenseOpen(false)}
                onBookClosed={() => {
                  setIsAddExpenseOpen(false);
                  setShowClosedPopup(true);
                }}
              />
            </div>
          </div>
        </div>
      )}

      {/* Add Chargeback Modal */}
      <ChargebackEntryModal
        isOpen={isAddChargebackOpen}
        onClose={() => setIsAddChargebackOpen(false)}
        onSuccess={handleChargebackCreated}
        onBookClosed={() => {
          setIsAddChargebackOpen(false);
          setShowClosedPopup(true);
        }}
        marketId={selection.market_id}
        availableStores={drawerStores}
        initialData={{
          store_id: selection.store_id || "",
          date: selection.date,
          pos_data_id: primaryPosDataId,
        }}
      />

      <BookClosedPopup
        isOpen={showClosedPopup}
        onClose={() => setShowClosedPopup(false)}
      />
    </div>
  );
}
