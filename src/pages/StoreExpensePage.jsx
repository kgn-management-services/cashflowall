// src/pages/StoreExpensePage.jsx
import React, { useState, useEffect, useCallback, useRef } from "react";
import { useNavigate } from "react-router-dom";
import toast from "react-hot-toast";
import { useGlobalState } from "../context/GlobalStateContext.jsx";
import api from "../services/api.js";
import { todayLocal, toISO, fmt2 } from "../utils/utils.js";
import BookClosedPopup from "../components/BookClosedPopup.jsx";
import ExpenseEntryForm from "../components/ExpenseEntryForm.jsx";
import EditExpenseModal, {
  isBookClosedError,
  getExpenseErrorMessage,
} from "../components/EditExpenseModal.jsx";
import InHandCashPage from "./InHandCashPage.jsx";

const ROWS_PER_PAGE = 20;

function ExpensesTab() {
  const navigate = useNavigate();
  const { selectedMarket, selectedStore } = useGlobalState();

  const [sheetDate, setSheetDate] = useState(todayLocal);
  const [sheetStoreId, setSheetStoreId] = useState(
    selectedStore ? String(selectedStore) : "",
  );
  const [typeFilter, setTypeFilter] = useState("all");

  const [rows, setRows] = useState([]);
  const [currentPage, setCurrentPage] = useState(1);
  const [totalPages, setTotalPages] = useState(1);
  const [grandTotal, setGrandTotal] = useState(0);
  const [isLoadingRows, setIsLoadingRows] = useState(true);

  const [showClosedPopup, setShowClosedPopup] = useState(false);
  const [editingExpense, setEditingExpense] = useState(null);

  const fetchSeqRef = useRef(0);
  const prevFilterKeyRef = useRef(
    `${sheetDate}|${sheetStoreId}|${selectedMarket}|${typeFilter}`,
  );

  const handleFormContextChange = useCallback(({ date, storeId }) => {
    if (date) setSheetDate(date);
    setSheetStoreId(storeId ? String(storeId) : "");
  }, []);

  const loadExpensesForDate = useCallback(
    async (pageOverride) => {
      if (!sheetDate) return;
      const seq = ++fetchSeqRef.current;
      const targetPage = pageOverride ?? currentPage;
      setIsLoadingRows(true);

      try {
        const response = await api.getExpensesByDateWithMarket({
          date: sheetDate,
          market_id: selectedMarket || undefined,
          store_id: sheetStoreId || undefined,
          expense_type: typeFilter !== "all" ? typeFilter : undefined,
          page: targetPage,
          limit: ROWS_PER_PAGE,
        });

        if (seq !== fetchSeqRef.current) return;

        setRows(response.data || []);
        setTotalPages(Math.max(1, response.pagination?.totalPages || 1));
        setGrandTotal(Number(response.summary?.totalAmount) || 0);
      } catch (err) {
        if (seq !== fetchSeqRef.current) return;
        console.error("Failed to load expenses:", err);
        toast.error("Couldn't load daily expenses. Please try again.");
      } finally {
        if (seq === fetchSeqRef.current) setIsLoadingRows(false);
      }
    },
    [sheetDate, selectedMarket, sheetStoreId, typeFilter, currentPage],
  );

  useEffect(() => {
    const key = `${sheetDate}|${sheetStoreId}|${selectedMarket}|${typeFilter}`;
    if (prevFilterKeyRef.current !== key) {
      prevFilterKeyRef.current = key;
      if (currentPage !== 1) {
        setCurrentPage(1);
        return;
      }
    }
    loadExpensesForDate();
  }, [
    sheetDate,
    sheetStoreId,
    selectedMarket,
    typeFilter,
    currentPage,
    loadExpensesForDate,
  ]);

  const handleUpdateAmount = async (id, newAmount, file) => {
    try {
      let finalUrl;
      if (file) {
        const formData = new FormData();
        formData.append("file", file);
        const uploaded = await api.uploadExpenseFile(formData);
        finalUrl = uploaded.url || null;
      }

      await api.updateExpense(id, {
        amount: newAmount,
        ...(finalUrl && { uploadurl: finalUrl }),
      });

      toast.success("Expense updated.");
      setEditingExpense(null);
      loadExpensesForDate();
    } catch (err) {
      if (isBookClosedError(err)) {
        setEditingExpense(null);
        setShowClosedPopup(true);
      } else {
        toast.error(
          getExpenseErrorMessage(err, "Couldn't update this expense."),
        );
      }
    }
  };

  const openExpenseDetail = (expense) => {
    if (!expense?.id) return;
    navigate(`/cashflow/expense-history/${expense.id}`, {
      state: { expense },
    });
  };

  return (
    <div className="space-y-6 px-4 py-4 sm:px-6 max-w-[1600px] mx-auto">
      {/* Add Expense Form */}
      <div className="bg-white rounded-xl shadow-sm border border-slate-200 p-5 sm:p-6">
        <h2 className="text-lg font-bold text-slate-800 mb-5 tracking-tight">
          Add Expense Record
        </h2>
        <ExpenseEntryForm
          onContextChange={handleFormContextChange}
          onSuccess={() => loadExpensesForDate(1)}
          onBookClosed={() => setShowClosedPopup(true)}
        />
      </div>

      {/* Daily Expenses Sheet */}
      <div className="bg-white rounded-xl shadow-sm border border-slate-200 p-4">
        <div className="flex flex-col lg:flex-row items-start lg:items-center justify-between mb-4 gap-3">
          <div className="flex items-center gap-3 flex-wrap">
            <div>
              <h2 className="text-lg font-bold text-slate-800">
                Daily Expenses Sheet
              </h2>
              <p className="text-xs text-slate-500 mt-0.5">
                Showing entries for{" "}
                <strong className="text-slate-700">{sheetDate}</strong> &middot;
                Select any row to view receipt and notes
              </p>
            </div>
            <span className="text-xs font-semibold bg-slate-100 text-slate-600 px-3 py-1 rounded-full">
              {isLoadingRows ? "Loading..." : `${rows.length} shown`}
            </span>
          </div>

          <div className="flex flex-wrap items-center gap-3">
            <div className="inline-flex rounded-lg bg-slate-100 p-0.5 border border-slate-200 text-xs font-bold">
              {[
                { v: "all", label: "All Types" },
                { v: "store_expense", label: "Store" },
                { v: "deposit_expense", label: "Deposit" },
              ].map((opt) => (
                <button
                  key={opt.v}
                  type="button"
                  onClick={() => setTypeFilter(opt.v)}
                  className={`px-3 py-1 rounded-md transition-colors ${
                    typeFilter === opt.v
                      ? "bg-white text-indigo-700 shadow-sm"
                      : "text-slate-600 hover:text-slate-900"
                  }`}
                >
                  {opt.label}
                </button>
              ))}
            </div>

            <span className="text-sm font-bold bg-indigo-50 text-indigo-700 border border-indigo-100 px-4 py-1.5 rounded-full">
              Daily Total: ${fmt2(grandTotal)}
            </span>
          </div>
        </div>

        <div className="overflow-x-auto rounded-lg border border-slate-200 custom-scrollbar">
          <table className="w-full text-left text-xs whitespace-nowrap">
            <thead className="bg-slate-50 text-slate-500 font-bold uppercase tracking-wider border-b border-slate-200">
              <tr>
                <th className="px-3 py-3 sticky left-0 bg-slate-50 z-20 border-r shadow-[2px_0_5px_-2px_rgba(0,0,0,0.08)]">
                  Date
                </th>
                <th className="px-3 py-3">Market / Store</th>
                <th className="px-3 py-3">Type</th>
                <th className="px-3 py-3">Manager</th>
                <th className="px-3 py-3">Category</th>
                <th className="px-3 py-3 text-right">Amount</th>
                <th className="px-3 py-3 text-center">Status</th>
                <th className="px-3 py-3 text-center">Audit Status</th>
                <th className="px-3 py-3 text-center">Details</th>
              </tr>
            </thead>

            <tbody className="divide-y divide-slate-100 bg-white">
              {isLoadingRows ? (
                Array.from({ length: 5 }).map((_, rIdx) => (
                  <tr key={rIdx} className="h-12">
                    {Array.from({ length: 9 }).map((__, cIdx) => (
                      <td key={cIdx} className="px-3 py-3">
                        <div className="h-3.5 bg-slate-200/80 rounded animate-pulse w-full max-w-[100px]" />
                      </td>
                    ))}
                  </tr>
                ))
              ) : rows.length === 0 ? (
                <tr>
                  <td
                    colSpan={9}
                    className="py-12 text-center text-slate-500 font-medium"
                  >
                    No expenses logged for this date yet.
                  </td>
                </tr>
              ) : (
                rows.map((r, index) => {
                  const amtNum =
                    Number(r.amount) || Number(r.amount_numeric) || 0;
                  const isAudited = r.audit_status === "audited";
                  const isDeposit = r.expense_type === "deposit_expense";
                  const statusClass =
                    r.status === "approved"
                      ? "bg-emerald-100 text-emerald-700"
                      : r.status === "rejected"
                        ? "bg-rose-100 text-rose-700"
                        : "bg-amber-100 text-amber-800";

                  return (
                    <tr
                      key={r.id ?? index}
                      onClick={() => openExpenseDetail(r)}
                      className="hover:bg-blue-50/70 transition-colors h-12 group cursor-pointer"
                    >
                      <td className="px-3 py-2 sticky left-0 bg-white group-hover:bg-blue-50 z-10 border-r shadow-[2px_0_5px_-2px_rgba(0,0,0,0.08)] font-medium text-slate-700">
                        {toISO(r.expense_date ?? r.expensedate ?? r.date)}
                      </td>
                      <td className="px-3 py-2">
                        <div className="font-semibold text-slate-800">
                          {r.store ?? r.storeid ?? "—"}
                        </div>
                        <div className="text-[10px] text-slate-400 font-mono">
                          {r.market ?? "—"}
                        </div>
                      </td>
                      <td className="px-3 py-2">
                        <span
                          className={`inline-flex px-2 py-0.5 rounded-full text-[10px] font-bold uppercase tracking-wider ${
                            isDeposit
                              ? "bg-amber-100 text-amber-800"
                              : "bg-slate-100 text-slate-600"
                          }`}
                        >
                          {isDeposit ? "Deposit" : "Store"}
                        </span>
                      </td>
                      <td className="px-3 py-2 font-semibold text-slate-800">
                        {r.managername ?? r.manager_name ?? "—"}
                      </td>
                      <td className="px-3 py-2 capitalize font-medium text-slate-600">
                        {r.category ? r.category.replace(/_/g, " ") : "—"}
                      </td>
                      <td className="px-3 py-2 text-right font-mono font-extrabold text-slate-900">
                        <div className="flex items-center justify-end gap-2">
                          <span>${fmt2(amtNum)}</span>
                          {!isAudited && (
                            <button
                              type="button"
                              onClick={(e) => {
                                e.stopPropagation();
                                setEditingExpense(r);
                              }}
                              aria-label="Edit expense amount"
                              title="Edit amount"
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
                      <td className="px-3 py-2 text-center">
                        <span
                          className={`inline-flex px-2 py-0.5 rounded text-[10px] font-bold uppercase tracking-wider ${statusClass}`}
                        >
                          {r.status || "pending"}
                        </span>
                      </td>
                      <td className="px-3 py-2 text-center">
                        <span
                          className={`px-2 py-0.5 rounded text-[10px] font-bold uppercase tracking-wider ${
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
                      <td className="px-3 py-2 text-center">
                        <button
                          type="button"
                          onClick={(e) => {
                            e.stopPropagation();
                            openExpenseDetail(r);
                          }}
                          className="px-2.5 py-1 rounded-md bg-indigo-50 text-indigo-700 hover:bg-indigo-100 font-semibold text-[11px] transition-colors"
                        >
                          View
                        </button>
                      </td>
                    </tr>
                  );
                })
              )}
            </tbody>

            <tfoot>
              <tr className="bg-indigo-50/30 border-t border-indigo-100">
                <td
                  className="px-3 py-3 text-right font-extrabold text-indigo-900 uppercase"
                  colSpan={5}
                >
                  Grand Total (All Pages):
                </td>
                <td className="px-3 py-3 text-right font-mono font-extrabold text-indigo-900 text-base">
                  ${fmt2(grandTotal)}
                </td>
                <td colSpan={3} />
              </tr>
            </tfoot>
          </table>
        </div>

        <div className="flex items-center justify-between pt-4">
          <span className="text-xs font-semibold text-slate-500">
            Page {currentPage} of {totalPages}
          </span>
          <div className="flex gap-2">
            <button
              type="button"
              onClick={() => setCurrentPage((p) => Math.max(p - 1, 1))}
              disabled={currentPage <= 1 || isLoadingRows}
              className="px-4 py-1.5 bg-slate-100 hover:bg-slate-200 text-slate-700 rounded-md text-xs font-semibold disabled:opacity-50 transition-colors"
            >
              Previous
            </button>
            <button
              type="button"
              onClick={() => setCurrentPage((p) => Math.min(p + 1, totalPages))}
              disabled={currentPage >= totalPages || isLoadingRows}
              className="px-4 py-1.5 bg-slate-100 hover:bg-slate-200 text-slate-700 rounded-md text-xs font-semibold disabled:opacity-50 transition-colors"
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

      <EditExpenseModal
        isOpen={Boolean(editingExpense)}
        onClose={() => setEditingExpense(null)}
        expense={editingExpense}
        onSave={handleUpdateAmount}
      />
    </div>
  );
}

export default function StoreExpensePage() {
  const [activeTab, setActiveTab] = useState("expenses");

  return (
    <section className="h-full flex flex-col">
      <div
        role="tablist"
        aria-label="Expense sections"
        className="px-4 sm:px-6 pt-4 border-b border-slate-200 bg-slate-50/50 backdrop-blur-sm sticky top-0 z-30 flex items-end space-x-2"
      >
        <button
          type="button"
          role="tab"
          aria-selected={activeTab === "expenses"}
          onClick={() => setActiveTab("expenses")}
          className={`min-w-[140px] py-2 px-4 text-xs sm:text-sm font-bold tracking-wide uppercase transition-colors rounded-t-lg border-t border-l border-r -mb-px ${
            activeTab === "expenses"
              ? "bg-white text-indigo-700 border-slate-200 z-10"
              : "bg-slate-100 text-slate-500 border-transparent hover:bg-slate-200 hover:text-slate-700"
          }`}
        >
          Store Expenses
        </button>
        <button
          type="button"
          role="tab"
          aria-selected={activeTab === "handincash"}
          onClick={() => setActiveTab("handincash")}
          className={`min-w-[140px] py-2 px-4 text-xs sm:text-sm font-bold tracking-wide uppercase transition-colors rounded-t-lg border-t border-l border-r -mb-px ${
            activeTab === "handincash"
              ? "bg-white text-indigo-700 border-slate-200 z-10"
              : "bg-slate-100 text-slate-500 border-transparent hover:bg-slate-200 hover:text-slate-700"
          }`}
        >
          Pick Up Amount
        </button>
      </div>

      <div className="flex-1 bg-slate-50/30">
        {activeTab === "expenses" ? <ExpensesTab /> : <InHandCashPage />}
      </div>
    </section>
  );
}
