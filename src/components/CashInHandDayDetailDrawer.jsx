// src/components/CashInHandDayDetailDrawer.jsx
import React, { useEffect, useState, useCallback } from "react";
import { Link } from "react-router-dom";
import api from "../services/api.js";
import { fmt2 } from "../utils/utils.js";

function DrawerSkeleton() {
  return (
    <div className="space-y-5 animate-pulse">
      <div className="grid grid-cols-2 sm:grid-cols-5 gap-2.5">
        {Array.from({ length: 5 }).map((_, i) => (
          <div key={i} className="h-16 bg-slate-100 rounded-xl" />
        ))}
      </div>
      <div className="h-10 bg-slate-100 rounded-lg" />
      <div className="h-56 bg-slate-100 rounded-xl" />
    </div>
  );
}

export default function CashInHandDayDetailDrawer({ selection, onClose }) {
  const [data, setData] = useState(null);
  const [loading, setLoading] = useState(false);
  const [error, setError] = useState("");
  const [activeTab, setActiveTab] = useState("stores");

  const fetchDetails = useCallback(async () => {
    if (!selection) return;
    setLoading(true);
    setError("");
    try {
      const res = await api.getDashboardDayDetails({
        mode: "cash_in_hand",
        date: selection.date,
        market_id: selection.market_id,
      });
      setData(res);
    } catch (err) {
      setError(
        err?.response?.data?.message ||
          err?.message ||
          "Failed to load cash-in-hand breakdown.",
      );
    } finally {
      setLoading(false);
    }
  }, [selection]);

  useEffect(() => {
    if (!selection) return;
    setActiveTab(selection.initialTab || "stores");
    fetchDetails();
  }, [selection, fetchDetails]);

  useEffect(() => {
    if (!selection) return;
    const onKeyDown = (e) => {
      if (e.key === "Escape") onClose();
    };
    window.addEventListener("keydown", onKeyDown);
    return () => window.removeEventListener("keydown", onKeyDown);
  }, [selection, onClose]);

  if (!selection) return null;

  const totals = data?.totals || {
    pickup: selection.pickup || 0,
    store_expenses: selection.store_expenses || 0,
    payroll: selection.payroll || 0,
    commission: selection.commission || 0,
    total_expenses: selection.total_expenses || 0,
  };
  const storeBreakdown = data?.storeBreakdown || [];
  const pickups = data?.pickups || [];
  const expenses = data?.expenses || [];
  const payroll = data?.payroll || [];
  const commission = data?.commission || [];

  const tabs = [
    { id: "stores", label: "By Store", count: storeBreakdown.length },
    { id: "pickups", label: "Pickups", count: pickups.length },
    { id: "expenses", label: "Store Exp", count: expenses.length },
    { id: "payroll", label: "Payroll", count: payroll.length },
    { id: "commission", label: "Commission", count: commission.length },
  ];

  return (
    <div
      className="fixed inset-0 z-50 flex justify-end bg-slate-900/45 backdrop-blur-[1px]"
      onClick={onClose}
      role="dialog"
      aria-modal="true"
      aria-label="Market Cash In Hand Day Details"
    >
      <div
        className="w-full max-w-4xl bg-white h-full shadow-2xl flex flex-col overflow-hidden"
        onClick={(e) => e.stopPropagation()}
      >
        {/* Header */}
        <div className="px-6 py-4 bg-slate-900 text-white flex items-start justify-between gap-4">
          <div>
            <p className="text-[11px] font-bold uppercase tracking-wider text-emerald-300">
              Market Cash In Hand Breakdown • {selection.date}
            </p>
            <h2 className="text-lg font-extrabold mt-0.5 uppercase">
              {selection.market}
            </h2>
            <p className="text-xs text-slate-300 mt-0.5 font-mono">
              Day Ending Cash In Hand:{" "}
              <strong
                className={
                  Number(selection.cash_in_hand) < -0.005
                    ? "text-rose-300"
                    : "text-white"
                }
              >
                ${fmt2(selection.cash_in_hand)}
              </strong>
              {selection.opening_included ? (
                <span className="ml-2 text-emerald-300">
                  (includes ${fmt2(selection.opening_balance)} opening bal)
                </span>
              ) : null}
            </p>
          </div>
          <button
            type="button"
            onClick={onClose}
            className="px-2.5 py-1 rounded-lg bg-white/10 hover:bg-white/20 text-xs font-bold text-white transition-colors"
          >
            Esc ✕
          </button>
        </div>

        {/* Body */}
        <div className="flex-1 overflow-y-auto p-6 space-y-5">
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
              {/* Day KPI Strip */}
              <div className="grid grid-cols-2 sm:grid-cols-5 gap-2.5 font-mono text-xs">
                <div className="bg-emerald-50/60 border border-emerald-200 rounded-xl p-3">
                  <div className="font-sans text-[10px] font-bold uppercase text-emerald-700">
                    Pickups ({pickups.length})
                  </div>
                  <div className="text-sm font-extrabold text-emerald-800 mt-1">
                    +${fmt2(totals.pickup)}
                  </div>
                </div>

                <div className="bg-slate-50 border border-slate-200 rounded-xl p-3">
                  <div className="font-sans text-[10px] font-bold uppercase text-slate-500">
                    Store Exp ({expenses.length})
                  </div>
                  <div className="text-sm font-extrabold text-slate-800 mt-1">
                    ${fmt2(totals.store_expenses)}
                  </div>
                </div>

                <div className="bg-slate-50 border border-slate-200 rounded-xl p-3">
                  <div className="font-sans text-[10px] font-bold uppercase text-slate-500">
                    Payroll Cash ({payroll.length})
                  </div>
                  <div className="text-sm font-extrabold text-slate-800 mt-1">
                    ${fmt2(totals.payroll)}
                  </div>
                </div>

                <div className="bg-slate-50 border border-slate-200 rounded-xl p-3">
                  <div className="font-sans text-[10px] font-bold uppercase text-slate-500">
                    Comm. Cash ({commission.length})
                  </div>
                  <div className="text-sm font-extrabold text-slate-800 mt-1">
                    ${fmt2(totals.commission)}
                  </div>
                </div>

                <div className="bg-rose-50/60 border border-rose-200 rounded-xl p-3 col-span-2 sm:col-span-1">
                  <div className="font-sans text-[10px] font-bold uppercase text-rose-700">
                    Total Outflows
                  </div>
                  <div className="text-sm font-extrabold text-rose-800 mt-1">
                    -${fmt2(totals.total_expenses)}
                  </div>
                </div>
              </div>

              {/* Tabs */}
              <div className="flex flex-wrap gap-2 border-b border-slate-200 pb-2.5">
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

              {/* Tab 1: Store-Wise Rollup */}
              {activeTab === "stores" && (
                <div className="overflow-x-auto rounded-xl border border-slate-200">
                  <table className="w-full text-left text-xs whitespace-nowrap">
                    <thead className="bg-slate-50 text-slate-500 font-bold uppercase border-b border-slate-200">
                      <tr>
                        <th className="px-3.5 py-2.5">Store</th>
                        <th className="px-3.5 py-2.5 text-right text-emerald-700">
                          Pickup
                        </th>
                        <th className="px-3.5 py-2.5 text-right">Store Exp</th>
                        <th className="px-3.5 py-2.5 text-right">Payroll</th>
                        <th className="px-3.5 py-2.5 text-right">Commission</th>
                        <th className="px-3.5 py-2.5 text-right text-rose-700">
                          Total Exp
                        </th>
                        <th className="px-3.5 py-2.5 text-right text-indigo-900">
                          Day Net
                        </th>
                      </tr>
                    </thead>
                    <tbody className="divide-y divide-slate-100 font-mono">
                      {storeBreakdown.length === 0 ? (
                        <tr>
                          <td
                            colSpan={7}
                            className="py-8 text-center font-sans text-slate-400"
                          >
                            No store entries recorded on {selection.date}.
                          </td>
                        </tr>
                      ) : (
                        storeBreakdown.map((st) => (
                          <tr
                            key={st.store_id ?? "market"}
                            className="hover:bg-slate-50"
                          >
                            <td className="px-3.5 py-2.5 font-sans font-semibold text-slate-800">
                              {st.store}
                            </td>
                            <td className="px-3.5 py-2.5 text-right text-emerald-700 font-bold">
                              {st.pickup ? `$${fmt2(st.pickup)}` : "—"}
                            </td>
                            <td className="px-3.5 py-2.5 text-right text-slate-700">
                              {st.store_expenses ? (
                                <span>
                                  ${fmt2(st.store_expenses)}{" "}
                                  <span className="text-[10px] text-slate-400 font-sans">
                                    ({st.expense_count})
                                  </span>
                                </span>
                              ) : (
                                "—"
                              )}
                            </td>
                            <td className="px-3.5 py-2.5 text-right text-slate-700">
                              {st.payroll ? `$${fmt2(st.payroll)}` : "—"}
                            </td>
                            <td className="px-3.5 py-2.5 text-right text-slate-700">
                              {st.commission ? `$${fmt2(st.commission)}` : "—"}
                            </td>
                            <td className="px-3.5 py-2.5 text-right font-bold text-rose-700">
                              {st.total_expenses
                                ? `$${fmt2(st.total_expenses)}`
                                : "—"}
                            </td>
                            <td
                              className={`px-3.5 py-2.5 text-right font-extrabold ${
                                st.net_cash_impact < -0.005
                                  ? "text-rose-700"
                                  : "text-indigo-900"
                              }`}
                            >
                              ${fmt2(st.net_cash_impact)}
                            </td>
                          </tr>
                        ))
                      )}
                    </tbody>
                    <tfoot>
                      <tr className="bg-slate-100 border-t border-slate-200 font-bold font-mono text-slate-800">
                        <td className="px-3.5 py-2.5 font-sans uppercase text-[11px]">
                          Day Total
                        </td>
                        <td className="px-3.5 py-2.5 text-right text-emerald-800">
                          ${fmt2(totals.pickup)}
                        </td>
                        <td className="px-3.5 py-2.5 text-right">
                          ${fmt2(totals.store_expenses)}
                        </td>
                        <td className="px-3.5 py-2.5 text-right">
                          ${fmt2(totals.payroll)}
                        </td>
                        <td className="px-3.5 py-2.5 text-right">
                          ${fmt2(totals.commission)}
                        </td>
                        <td className="px-3.5 py-2.5 text-right text-rose-800">
                          ${fmt2(totals.total_expenses)}
                        </td>
                        <td className="px-3.5 py-2.5 text-right text-indigo-900">
                          $
                          {fmt2(
                            totals.net_day_change ??
                              totals.pickup - totals.total_expenses,
                          )}
                        </td>
                      </tr>
                    </tfoot>
                  </table>
                </div>
              )}

              {/* Tab 2: Pickups */}
              {activeTab === "pickups" && (
                <div className="space-y-2.5">
                  {pickups.length === 0 ? (
                    <p className="text-sm text-slate-400 text-center py-8">
                      No approved &amp; audited pickups on {selection.date}.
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
                              {p.store}
                            </span>
                            <span className="text-[10px] font-bold uppercase px-2 py-0.5 rounded-full bg-emerald-100 text-emerald-700">
                              Pickup #{p.id}
                            </span>
                          </div>
                          <p className="text-xs text-slate-500 mt-1">
                            {p.notes || "No notes"}
                          </p>
                        </div>
                        <div className="text-right shrink-0">
                          <div className="text-sm font-mono font-extrabold text-emerald-700">
                            +${fmt2(p.cash_entry)}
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

              {/* Tab 3: Store Expenses */}
              {activeTab === "expenses" && (
                <div className="space-y-2.5">
                  {expenses.length === 0 ? (
                    <p className="text-sm text-slate-400 text-center py-8">
                      No approved &amp; audited store expenses on{" "}
                      {selection.date}.
                    </p>
                  ) : (
                    expenses.map((e) => (
                      <div
                        key={e.id}
                        className="border border-slate-200 rounded-xl p-3.5 flex items-start justify-between gap-4"
                      >
                        <div className="space-y-1">
                          <div className="flex flex-wrap items-center gap-2">
                            <span className="text-xs font-extrabold text-slate-800">
                              {e.store}
                            </span>
                            <span className="text-[10px] font-bold uppercase px-2 py-0.5 rounded-full bg-indigo-50 text-indigo-700">
                              {e.category || "Expense"}
                            </span>
                            <span className="text-[11px] text-slate-400">
                              #{e.id}
                            </span>
                          </div>
                          <p className="text-xs text-slate-600">
                            {e.comment || "No description"}
                          </p>
                          <div className="flex flex-wrap items-center gap-3 text-[11px] text-slate-400">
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
                          <div className="text-sm font-mono font-extrabold text-rose-700">
                            -${fmt2(e.amount)}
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

              {/* Tab 4: Payroll */}
              {activeTab === "payroll" && (
                <div className="space-y-2.5">
                  {payroll.length === 0 ? (
                    <p className="text-sm text-slate-400 text-center py-8">
                      No paid &amp; audited payroll cash payouts on{" "}
                      {selection.date}.
                    </p>
                  ) : (
                    payroll.map((p) => (
                      <div
                        key={p.id}
                        className="border border-slate-200 rounded-xl p-3.5 flex items-center justify-between gap-4"
                      >
                        <div>
                          <div className="flex items-center gap-2">
                            <span className="text-xs font-extrabold text-slate-800">
                              {p.employee_name}
                            </span>
                            {p.employee_code && (
                              <span className="text-[10px] font-mono text-slate-400">
                                ({p.employee_code})
                              </span>
                            )}
                          </div>
                          <p className="text-xs text-slate-500 mt-0.5">
                            {p.store}
                            {p.date_period ? ` • Period: ${p.date_period}` : ""}
                          </p>
                          <p className="text-[11px] text-slate-400 mt-0.5 font-mono">
                            Total Net Pay: ${fmt2(p.net_final_pay)}
                          </p>
                        </div>
                        <div className="text-right shrink-0">
                          <div className="text-sm font-mono font-extrabold text-rose-700">
                            -${fmt2(p.add_amount_by_mm)}
                          </div>
                          <div className="text-[10px] text-slate-400">
                            MM Cash Paid
                          </div>
                          <Link
                            to={`/cashflow/payroll-history/${p.id}`}
                            className="text-[11px] font-bold text-indigo-600 hover:text-indigo-800"
                          >
                            View Payroll →
                          </Link>
                        </div>
                      </div>
                    ))
                  )}
                </div>
              )}

              {/* Tab 5: Commission */}
              {activeTab === "commission" && (
                <div className="space-y-2.5">
                  {commission.length === 0 ? (
                    <p className="text-sm text-slate-400 text-center py-8">
                      No paid &amp; audited commission cash payouts on{" "}
                      {selection.date}.
                    </p>
                  ) : (
                    commission.map((c) => (
                      <div
                        key={c.id}
                        className="border border-slate-200 rounded-xl p-3.5 flex items-center justify-between gap-4"
                      >
                        <div>
                          <div className="flex items-center gap-2">
                            <span className="text-xs font-extrabold text-slate-800">
                              {c.employee_name}
                            </span>
                            {c.employee_code && (
                              <span className="text-[10px] font-mono text-slate-400">
                                ({c.employee_code})
                              </span>
                            )}
                          </div>
                          <p className="text-xs text-slate-500 mt-0.5">
                            {c.store}
                            {c.date_period ? ` • Period: ${c.date_period}` : ""}
                          </p>
                          <p className="text-[11px] text-slate-400 mt-0.5 font-mono">
                            Final Commission: ${fmt2(c.final_commission)}
                          </p>
                        </div>
                        <div className="text-right shrink-0">
                          <div className="text-sm font-mono font-extrabold text-rose-700">
                            -${fmt2(c.add_amount_by_mm)}
                          </div>
                          <div className="text-[10px] text-slate-400">
                            MM Cash Paid
                          </div>
                          <Link
                            to={`/cashflow/commission-history/${c.id}`}
                            className="text-[11px] font-bold text-indigo-600 hover:text-indigo-800"
                          >
                            View Commission →
                          </Link>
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
    </div>
  );
}
