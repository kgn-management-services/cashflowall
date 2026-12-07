// src/pages/SaleDetailPage.jsx
import React, { useState, useEffect, useCallback, useRef } from "react";
import { useParams, useNavigate, useLocation } from "react-router-dom";
import toast from "react-hot-toast";
import { useAuth } from "../context/AuthContext.jsx";
import { useGlobalState } from "../context/GlobalStateContext.jsx";
import api from "../services/api.js";
import { fmt2, num, toISO } from "../utils/utils.js";
import ChargebackEntryModal from "../components/ChargebackEntryModal.jsx";
import BookClosedPopup from "../components/BookClosedPopup.jsx";
import NumericInput from "../components/NumericInput.jsx";

const SALE_EDITOR_ROLES = new Set([
  "admin",
  "super_admin",
  "expense_commission_manager",
]);
const CB_WRITER_ROLES = new Set([
  "admin",
  "super_admin",
  "expense_commission_manager",
  "market_manager",
]);

const EDIT_FIELDS = [
  ["pos_cash", "POS Cash ($)"],
  ["pos_cashinbank", "Cash in Bank ($)"],
  ["pos_debit", "POS Debit ($)"],
  ["pos_debitinbank", "Debit in Bank ($)"],
  ["qpay_payment", "QPay Payment ($)"],
  ["qpay_inbank", "QPay in Bank ($)"],
  ["adjustment_amount", "Adjustment Amount ($)"],
];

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

function getChargebackStatusClass(status) {
  const s = String(status || "pending").toLowerCase();
  if (s === "approved" || s === "resolved" || s === "paid") {
    return "bg-emerald-100 text-emerald-700";
  }
  if (s === "rejected" || s === "disputed") {
    return "bg-rose-100 text-rose-700";
  }
  return "bg-amber-100 text-amber-800";
}

function diffColorClass(val) {
  if (val < 0) return "text-rose-600";
  if (val > 0) return "text-emerald-600";
  return "text-slate-500";
}

export default function SaleDetailPage() {
  const { id } = useParams();
  const navigate = useNavigate();
  const location = useLocation();
  const { user } = useAuth();
  const { selectedMarket } = useGlobalState();

  const initialFromRoute =
    location.state?.sale && String(location.state.sale.id) === String(id)
      ? location.state.sale
      : null;

  const [sale, setSale] = useState(initialFromRoute);
  const [chargebacks, setChargebacks] = useState([]);
  const [availableStores, setAvailableStores] = useState([]);
  const [isLoading, setIsLoading] = useState(!initialFromRoute);
  const [error, setError] = useState("");
  const [showClosedPopup, setShowClosedPopup] = useState(false);

  // Edit Sale Modal
  const [isEditOpen, setIsEditOpen] = useState(false);
  const [editForm, setEditForm] = useState({});
  const [isSavingEdit, setIsSavingEdit] = useState(false);

  // Chargeback Modal & Delete Confirmation
  const [cbModalOpen, setCbModalOpen] = useState(false);
  const [editingCb, setEditingCb] = useState(null);
  const [deletingCb, setDeletingCb] = useState(null);
  const [isDeletingCb, setIsDeletingCb] = useState(false);

  const fetchSeqRef = useRef(0);

  const isSuperAdmin = user?.role === "super_admin";
  const canEditSale = SALE_EDITOR_ROLES.has(user?.role);
  const canWriteCb = CB_WRITER_ROLES.has(user?.role);

  const fetchSaleAndChargebacks = useCallback(async () => {
    if (!id) return;
    const seq = ++fetchSeqRef.current;
    setIsLoading(true);
    setError("");

    const [saleResult, cbResult] = await Promise.allSettled([
      api.getSaleById(id),
      api.getChargebacks({ pos_data_id: id, limit: 100 }),
    ]);

    if (seq !== fetchSeqRef.current) return;

    if (saleResult.status === "fulfilled") {
      const saleData = saleResult.value?.data || saleResult.value;
      if (!saleData?.id) {
        setSale(null);
        setError("We couldn't find this sales record.");
      } else {
        setSale(saleData);
      }
    } else {
      console.error("Failed to fetch sale detail:", saleResult.reason);
      setError(
        getErrorMessage(
          saleResult.reason,
          "Couldn't load this sales record. Check your connection and try again.",
        ),
      );
    }

    if (cbResult.status === "fulfilled") {
      setChargebacks(cbResult.value?.data || []);
    } else {
      console.error("Failed to fetch chargebacks:", cbResult.reason);
      toast.error("Couldn't load linked chargebacks.");
    }

    setIsLoading(false);
  }, [id]);

  useEffect(() => {
    setSale((prev) =>
      prev && String(prev.id) === String(id) ? prev : initialFromRoute,
    );
    setChargebacks([]);
    fetchSaleAndChargebacks();
    // eslint-disable-next-line react-hooks/exhaustive-deps
  }, [id, fetchSaleAndChargebacks]);

  // Load stores for ChargebackEntryModal with cancellation guard
  useEffect(() => {
    let active = true;
    const targetMarketId = sale?.market_id || selectedMarket;
    if (!targetMarketId) {
      setAvailableStores([]);
      return;
    }

    api
      .getStores(targetMarketId)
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
  }, [sale?.market_id, selectedMarket]);

  // Escape key support for modals
  useEffect(() => {
    if (!isEditOpen && !deletingCb) return;
    const onKeyDown = (e) => {
      if (e.key !== "Escape") return;
      if (isEditOpen && !isSavingEdit) setIsEditOpen(false);
      if (deletingCb && !isDeletingCb) setDeletingCb(null);
    };
    window.addEventListener("keydown", onKeyDown);
    return () => window.removeEventListener("keydown", onKeyDown);
  }, [isEditOpen, isSavingEdit, deletingCb, isDeletingCb]);

  const handleCopyLink = async () => {
    try {
      await navigator.clipboard.writeText(window.location.href);
      toast.success("Link copied to clipboard.");
    } catch {
      toast.error("Couldn't copy link. Copy it from your browser address bar.");
    }
  };

  const openEditModal = () => {
    if (!sale) return;
    setEditForm({
      pos_cash: num(sale.pos_cash),
      pos_cashinbank: num(sale.pos_cashinbank ?? sale.cashinbank),
      pos_debit: num(sale.pos_debit),
      pos_debitinbank: num(sale.pos_debitinbank),
      qpay_payment: num(sale.qpay_payment),
      qpay_inbank: num(sale.qpay_inbank),
      adjustment_amount: num(sale.adjustment_amount),
      notes: sale.notes || "",
    });
    setIsEditOpen(true);
  };

  const handleSaveEdit = async (e) => {
    e.preventDefault();
    if (!sale || isSavingEdit) return;

    setIsSavingEdit(true);
    const toastId = toast.loading("Saving POS sales changes...");
    try {
      await api.updateSale(sale.id, {
        ...editForm,
        date: toISO(sale.date),
        market_id: sale.market_id,
      });
      toast.success("Sales record updated.", { id: toastId });
      setIsEditOpen(false);
      await fetchSaleAndChargebacks();
    } catch (err) {
      if (isBookClosedError(err)) {
        toast.dismiss(toastId);
        setIsEditOpen(false);
        setShowClosedPopup(true);
      } else {
        toast.error(
          getErrorMessage(err, "Couldn't save your changes. Please try again."),
          { id: toastId },
        );
      }
    } finally {
      setIsSavingEdit(false);
    }
  };

  const confirmDeleteCb = async () => {
    if (!deletingCb || isDeletingCb) return;
    setIsDeletingCb(true);
    const toastId = toast.loading("Deleting chargeback...");
    try {
      await api.deleteChargeback(
        deletingCb.id,
        toISO(deletingCb.date),
        deletingCb.market_id,
      );
      toast.success("Chargeback deleted.", { id: toastId });
      setDeletingCb(null);
      await fetchSaleAndChargebacks();
    } catch (err) {
      if (isBookClosedError(err)) {
        toast.dismiss(toastId);
        setDeletingCb(null);
        setShowClosedPopup(true);
      } else {
        toast.error(getErrorMessage(err, "Couldn't delete this chargeback."), {
          id: toastId,
        });
      }
    } finally {
      setIsDeletingCb(false);
    }
  };

  if (isLoading && !sale) {
    return (
      <section className="p-4 sm:p-6 max-w-6xl mx-auto space-y-6">
        <div className="h-9 w-48 bg-slate-200 rounded-lg animate-pulse" />
        <div className="h-64 bg-white rounded-2xl border border-slate-200 animate-pulse" />
        <div className="h-48 bg-white rounded-2xl border border-slate-200 animate-pulse" />
      </section>
    );
  }

  if (error || !sale) {
    return (
      <section className="p-4 sm:p-6 max-w-4xl mx-auto">
        <button
          type="button"
          onClick={() => navigate("/cashflow/sales")}
          className="text-sm font-semibold text-slate-600 hover:text-indigo-600 mb-6"
        >
          ← Back to Sales History
        </button>
        <div className="bg-white rounded-2xl border border-slate-200 p-10 text-center">
          <h2 className="text-xl font-bold text-slate-800 mb-2">
            Couldn&apos;t open Sale #{id}
          </h2>
          <p className="text-sm text-slate-500 mb-6">
            {error ||
              "This record may have been removed or you don't have access."}
          </p>
          <div className="flex justify-center gap-3">
            <button
              type="button"
              onClick={() => navigate("/cashflow/sales")}
              className="px-5 py-2.5 rounded-lg bg-slate-100 hover:bg-slate-200 text-slate-700 font-semibold text-sm"
            >
              Back to Sales
            </button>
            <button
              type="button"
              onClick={fetchSaleAndChargebacks}
              className="px-5 py-2.5 rounded-lg bg-indigo-600 hover:bg-indigo-700 text-white font-semibold text-sm"
            >
              Try Again
            </button>
          </div>
        </div>
      </section>
    );
  }

  const posCash = num(sale.pos_cash);
  const cashInBank = num(sale.pos_cashinbank ?? sale.cashinbank);
  const cashDiff = cashInBank - posCash;

  const posDebit = num(sale.pos_debit);
  const debitInBank = num(sale.pos_debitinbank);
  const debitDiff = debitInBank - posDebit;

  const qpay = num(sale.qpay_payment);
  const qpayInBank = num(sale.qpay_inbank);
  const qpayDiff = qpayInBank - qpay;

  const adjustment = num(sale.adjustment_amount);
  const totalSales = posCash + posDebit + qpay;
  const totalInBank = cashInBank + debitInBank + qpayInBank;
  const totalChargebacks = chargebacks.reduce(
    (sum, cb) => sum + num(cb.chargeback_amount),
    0,
  );
  const netVariance = totalInBank - totalSales + adjustment;
  const isEditable = canEditSale && (!sale.is_locked || isSuperAdmin);

  const channels = [
    { label: "Cash", pos: posCash, bank: cashInBank, diff: cashDiff },
    {
      label: "Debit / Card",
      pos: posDebit,
      bank: debitInBank,
      diff: debitDiff,
    },
    { label: "QPay", pos: qpay, bank: qpayInBank, diff: qpayDiff },
  ];

  return (
    <section className="p-4 sm:p-6 max-w-6xl mx-auto space-y-6">
      {/* Top Bar */}
      <div className="flex flex-col sm:flex-row sm:items-center justify-between gap-4">
        <div className="flex items-start sm:items-center gap-3">
          <button
            type="button"
            onClick={() => navigate("/cashflow/sales")}
            className="px-3.5 py-2 rounded-lg bg-white border border-slate-200 text-slate-700 hover:bg-slate-50 text-xs font-semibold shadow-sm shrink-0"
          >
            ← Back
          </button>
          <div>
            <div className="flex items-center gap-2 flex-wrap">
              <h1 className="text-lg sm:text-xl font-extrabold text-slate-900">
                POS Sale #{sale.id}
              </h1>
              {sale.is_locked && (
                <span className="px-2.5 py-0.5 rounded-full text-[11px] font-bold uppercase bg-slate-100 text-slate-600 border border-slate-200">
                  Locked
                </span>
              )}
            </div>
            <p className="text-xs text-slate-500 font-medium mt-0.5">
              {sale.store || "—"} &bull; {sale.market || "—"} &bull;{" "}
              {toISO(sale.date)}
            </p>
          </div>
        </div>

        <div className="flex flex-wrap items-center gap-2">
          <button
            type="button"
            onClick={handleCopyLink}
            className="px-3 py-2 rounded-lg bg-white border border-slate-200 text-slate-600 hover:bg-slate-50 text-xs font-semibold shadow-sm"
          >
            Copy Link
          </button>
          {isEditable && (
            <button
              type="button"
              onClick={openEditModal}
              className="px-3.5 py-2 rounded-lg bg-white border border-slate-300 text-slate-700 hover:bg-slate-50 text-xs font-semibold shadow-sm"
            >
              Edit POS / Bank
            </button>
          )}
          {canWriteCb && (
            <button
              type="button"
              onClick={() => {
                setEditingCb({
                  pos_data_id: sale.id,
                  market_id: sale.market_id,
                  store_id: sale.store_id,
                  date: toISO(sale.date),
                  chargeback_amount:
                    netVariance < 0 ? Math.abs(netVariance).toFixed(2) : "",
                  notes: "",
                });
                setCbModalOpen(true);
              }}
              className="px-3.5 py-2 rounded-lg bg-rose-600 hover:bg-rose-700 text-white text-xs font-semibold shadow-sm"
            >
              + Log Chargeback
            </button>
          )}
        </div>
      </div>

      {/* Hero Summary + Breakdown */}
      <div className="bg-white rounded-2xl border border-slate-200 shadow-sm overflow-hidden">
        <div className="px-6 py-5 bg-gradient-to-r from-slate-900 to-indigo-950 text-white grid grid-cols-2 sm:grid-cols-4 gap-4">
          <div>
            <p className="text-[10px] uppercase tracking-widest text-indigo-200 font-bold">
              Total POS Sales
            </p>
            <p className="text-2xl font-extrabold font-mono mt-1">
              ${fmt2(totalSales)}
            </p>
          </div>
          <div>
            <p className="text-[10px] uppercase tracking-widest text-indigo-200 font-bold">
              Total In Bank
            </p>
            <p className="text-2xl font-extrabold font-mono mt-1 text-emerald-300">
              ${fmt2(totalInBank)}
            </p>
          </div>
          <div>
            <p className="text-[10px] uppercase tracking-widest text-indigo-200 font-bold">
              Adjustment
            </p>
            <p className="text-2xl font-extrabold font-mono mt-1 text-amber-300">
              ${fmt2(adjustment)}
            </p>
          </div>
          <div>
            <p className="text-[10px] uppercase tracking-widest text-indigo-200 font-bold">
              Net Bank Variance
            </p>
            <p
              className={`text-2xl font-extrabold font-mono mt-1 ${
                netVariance < 0
                  ? "text-rose-400"
                  : netVariance > 0
                    ? "text-emerald-400"
                    : "text-white"
              }`}
            >
              {netVariance >= 0 ? "+" : "-"}${fmt2(Math.abs(netVariance))}
            </p>
          </div>
        </div>

        <div className="p-6">
          <h2 className="text-xs uppercase font-extrabold tracking-wider text-slate-500 mb-3">
            POS vs. Bank Deposit Breakdown
          </h2>
          <div className="overflow-x-auto rounded-xl border border-slate-200">
            <table className="w-full text-left text-xs">
              <thead className="bg-slate-50 text-slate-500 font-bold uppercase">
                <tr>
                  <th className="px-4 py-3">Payment Channel</th>
                  <th className="px-4 py-3 text-right">POS Amount</th>
                  <th className="px-4 py-3 text-right">In Bank</th>
                  <th className="px-4 py-3 text-right">Difference</th>
                </tr>
              </thead>
              <tbody className="divide-y divide-slate-100 font-mono">
                {channels.map((ch) => (
                  <tr key={ch.label}>
                    <td className="px-4 py-3 font-sans font-bold text-slate-800">
                      {ch.label}
                    </td>
                    <td className="px-4 py-3 text-right">${fmt2(ch.pos)}</td>
                    <td className="px-4 py-3 text-right">${fmt2(ch.bank)}</td>
                    <td
                      className={`px-4 py-3 text-right font-bold ${diffColorClass(ch.diff)}`}
                    >
                      {ch.diff >= 0 ? "+" : "-"}${fmt2(Math.abs(ch.diff))}
                    </td>
                  </tr>
                ))}
              </tbody>
            </table>
          </div>

          {sale.notes && (
            <div className="mt-4">
              <p className="text-[11px] uppercase font-bold text-slate-400 mb-1">
                Notes
              </p>
              <p className="text-sm text-slate-700 bg-slate-50 p-3 rounded-xl border border-slate-100 whitespace-pre-wrap">
                {sale.notes}
              </p>
            </div>
          )}
        </div>
      </div>

      {/* Linked Chargebacks */}
      <div className="bg-white rounded-2xl border border-slate-200 shadow-sm p-6">
        <div className="flex flex-wrap items-center justify-between gap-2 mb-4">
          <div>
            <h2 className="text-sm font-extrabold text-slate-800 uppercase tracking-wider">
              Linked Chargebacks ({chargebacks.length})
            </h2>
            <p className="text-xs text-slate-500">
              Shortages assigned to employees for this sales date.
            </p>
          </div>
          <span className="text-xs font-bold bg-rose-50 text-rose-700 border border-rose-100 px-3 py-1 rounded-full">
            Total: ${fmt2(totalChargebacks)}
          </span>
        </div>

        {chargebacks.length === 0 ? (
          <div className="p-6 text-center rounded-xl bg-slate-50 border border-slate-100 text-xs text-slate-500">
            No chargebacks logged for this sales record.
          </div>
        ) : (
          <div className="overflow-x-auto rounded-xl border border-slate-200">
            <table className="w-full text-left text-xs whitespace-nowrap">
              <thead className="bg-slate-50 text-slate-500 font-bold uppercase">
                <tr>
                  <th className="px-4 py-2.5">Responsible Employees</th>
                  <th className="px-4 py-2.5 text-right">Amount</th>
                  <th className="px-4 py-2.5 text-right">Per Emp Split</th>
                  <th className="px-4 py-2.5">Notes</th>
                  <th className="px-4 py-2.5 text-center">Status</th>
                  <th className="px-4 py-2.5 text-center">Actions</th>
                </tr>
              </thead>
              <tbody className="divide-y divide-slate-100">
                {chargebacks.map((cb) => {
                  const emps = Array.isArray(cb.employees) ? cb.employees : [];
                  const split =
                    emps.length > 0
                      ? num(cb.chargeback_amount) / emps.length
                      : 0;
                  return (
                    <tr key={cb.id}>
                      <td className="px-4 py-2.5">
                        {emps.length > 0 ? (
                          <div className="flex flex-wrap gap-1">
                            {emps.map((e) => (
                              <span
                                key={e.id}
                                className="px-2 py-0.5 rounded-full bg-slate-100 text-slate-700 text-[10px] font-semibold"
                              >
                                {e.full_name}
                              </span>
                            ))}
                          </div>
                        ) : (
                          <span className="text-slate-400 italic">
                            Unassigned
                          </span>
                        )}
                      </td>
                      <td className="px-4 py-2.5 text-right font-mono font-bold text-rose-700">
                        ${fmt2(cb.chargeback_amount)}
                      </td>
                      <td className="px-4 py-2.5 text-right font-mono text-slate-600">
                        ${fmt2(split)}
                      </td>
                      <td
                        className="px-4 py-2.5 max-w-[200px] truncate text-slate-600"
                        title={cb.notes || undefined}
                      >
                        {cb.notes || "—"}
                      </td>
                      <td className="px-4 py-2.5 text-center">
                        <span
                          className={`px-2 py-0.5 rounded text-[10px] font-bold uppercase ${getChargebackStatusClass(
                            cb.status,
                          )}`}
                        >
                          {cb.status || "pending"}
                        </span>
                      </td>
                      <td className="px-4 py-2.5 text-center">
                        <div className="flex items-center justify-center gap-1.5">
                          {canWriteCb && (
                            <button
                              type="button"
                              onClick={() => {
                                setEditingCb(cb);
                                setCbModalOpen(true);
                              }}
                              className="px-2.5 py-1 bg-slate-100 hover:bg-slate-200 text-slate-700 rounded text-[11px] font-semibold"
                            >
                              Edit
                            </button>
                          )}
                          {canEditSale && (
                            <button
                              type="button"
                              onClick={() => setDeletingCb(cb)}
                              className="px-2.5 py-1 bg-rose-50 hover:bg-rose-100 text-rose-700 rounded text-[11px] font-semibold"
                            >
                              Delete
                            </button>
                          )}
                        </div>
                      </td>
                    </tr>
                  );
                })}
              </tbody>
            </table>
          </div>
        )}
      </div>

      {/* Edit POS Sale Modal */}
      {isEditOpen && (
        <div
          role="dialog"
          aria-modal="true"
          className="fixed inset-0 z-[70] flex items-center justify-center bg-slate-900/60 backdrop-blur-sm p-4 overflow-y-auto"
          onClick={(e) => {
            if (e.target === e.currentTarget && !isSavingEdit)
              setIsEditOpen(false);
          }}
        >
          <div className="bg-white rounded-2xl shadow-2xl w-full max-w-2xl p-6 my-auto">
            <h3 className="text-lg font-extrabold text-slate-800 mb-4 border-b border-slate-100 pb-3">
              Edit POS Sale #{sale.id} ({toISO(sale.date)})
            </h3>
            <form onSubmit={handleSaveEdit} className="space-y-4">
              <div className="grid grid-cols-1 sm:grid-cols-2 gap-4">
                {EDIT_FIELDS.map(([key, label]) => (
                  <div key={key}>
                    <label className="block text-[11px] font-bold text-slate-500 uppercase mb-1">
                      {label}
                    </label>
                    <NumericInput
                      step="0.01"
                      allowNegative={key === "adjustment_amount"}
                      disabled={isSavingEdit}
                      value={editForm[key] ?? ""}
                      onChange={(e) =>
                        setEditForm((prev) => ({
                          ...prev,
                          [key]: e.target.value,
                        }))
                      }
                      className="w-full border border-slate-300 rounded-lg px-3 py-2 text-sm font-mono outline-none focus:ring-2 focus:ring-indigo-500"
                    />
                  </div>
                ))}
              </div>
              <div>
                <label className="block text-[11px] font-bold text-slate-500 uppercase mb-1">
                  Notes
                </label>
                <textarea
                  rows={3}
                  disabled={isSavingEdit}
                  value={editForm.notes || ""}
                  onChange={(e) =>
                    setEditForm((prev) => ({ ...prev, notes: e.target.value }))
                  }
                  placeholder="Optional reconciliation notes..."
                  className="w-full border border-slate-300 rounded-lg p-3 text-sm outline-none focus:ring-2 focus:ring-indigo-500 resize-none"
                />
              </div>
              <div className="flex justify-end gap-2.5 pt-3 border-t border-slate-100">
                <button
                  type="button"
                  disabled={isSavingEdit}
                  onClick={() => setIsEditOpen(false)}
                  className="px-4 py-2 bg-slate-100 hover:bg-slate-200 text-slate-700 rounded-lg text-sm font-semibold disabled:opacity-50"
                >
                  Cancel
                </button>
                <button
                  type="submit"
                  disabled={isSavingEdit}
                  className="px-5 py-2 bg-indigo-600 hover:bg-indigo-700 text-white rounded-lg text-sm font-semibold disabled:opacity-50"
                >
                  {isSavingEdit ? "Saving..." : "Save Changes"}
                </button>
              </div>
            </form>
          </div>
        </div>
      )}

      {/* Delete Chargeback Confirmation Modal */}
      {deletingCb && (
        <div
          role="dialog"
          aria-modal="true"
          className="fixed inset-0 z-[70] flex items-center justify-center bg-slate-900/60 backdrop-blur-sm p-4"
          onClick={(e) => {
            if (e.target === e.currentTarget && !isDeletingCb)
              setDeletingCb(null);
          }}
        >
          <div className="bg-white rounded-2xl shadow-2xl w-full max-w-md p-6">
            <h3 className="text-lg font-bold text-rose-700 mb-2">
              Delete Chargeback
            </h3>
            <p className="text-sm text-slate-600 mb-5">
              Permanently remove chargeback <strong>#{deletingCb.id}</strong> (
              <strong className="font-mono">
                ${fmt2(deletingCb.chargeback_amount)}
              </strong>
              )? This action can&apos;t be undone.
            </p>
            <div className="flex justify-end gap-2.5">
              <button
                type="button"
                disabled={isDeletingCb}
                onClick={() => setDeletingCb(null)}
                className="px-4 py-2 bg-slate-100 hover:bg-slate-200 text-slate-700 rounded-lg text-sm font-semibold disabled:opacity-50"
              >
                Cancel
              </button>
              <button
                type="button"
                disabled={isDeletingCb}
                onClick={confirmDeleteCb}
                className="px-4 py-2 bg-rose-600 hover:bg-rose-700 text-white rounded-lg text-sm font-semibold disabled:opacity-50"
              >
                {isDeletingCb ? "Deleting..." : "Delete Chargeback"}
              </button>
            </div>
          </div>
        </div>
      )}

      <ChargebackEntryModal
        isOpen={cbModalOpen}
        onClose={() => {
          setCbModalOpen(false);
          setEditingCb(null);
        }}
        onSuccess={fetchSaleAndChargebacks}
        onBookClosed={() => setShowClosedPopup(true)}
        marketId={sale.market_id}
        availableStores={availableStores}
        initialData={editingCb}
      />

      <BookClosedPopup
        isOpen={showClosedPopup}
        onClose={() => setShowClosedPopup(false)}
      />
    </section>
  );
}
