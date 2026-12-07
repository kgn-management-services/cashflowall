// src/pages/PickupDetailPage.jsx
import React, { useState, useEffect, useCallback, useRef } from "react";
import { useParams, useNavigate, useLocation } from "react-router-dom";
import toast from "react-hot-toast";
import { useAuth } from "../context/AuthContext.jsx";
import { useGlobalState } from "../context/GlobalStateContext.jsx";
import api from "../services/api.js";
import { toISO, fmt2, num } from "../utils/utils.js";
import BookClosedPopup from "../components/BookClosedPopup.jsx";
import NumericInput from "../components/NumericInput.jsx";

const APPROVER_ROLES = new Set([
  "admin",
  "super_admin",
  "expense_commission_manager",
]);
const WRITER_ROLES = new Set([
  "admin",
  "super_admin",
  "expense_commission_manager",
  "market_manager",
]);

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

export default function PickupDetailPage() {
  const { id } = useParams();
  const navigate = useNavigate();
  const location = useLocation();
  const { user } = useAuth();
  const { selectedMarket, refreshPendingBadge } = useGlobalState();

  const initialFromRoute =
    location.state?.pickup && String(location.state.pickup.id) === String(id)
      ? location.state.pickup
      : null;

  const [record, setRecord] = useState(initialFromRoute);
  const [isLoading, setIsLoading] = useState(!initialFromRoute);
  const [error, setError] = useState("");
  const [isSubmitting, setIsSubmitting] = useState(false);
  const [showClosedPopup, setShowClosedPopup] = useState(false);

  const [decisionModal, setDecisionModal] = useState({
    isOpen: false,
    type: null, // "approve" | "reject" | "delete"
    reason: "",
  });

  const [isEditOpen, setIsEditOpen] = useState(false);
  const [editAmount, setEditAmount] = useState("");
  const [editDate, setEditDate] = useState("");
  const [editNotes, setEditNotes] = useState("");

  const fetchSeqRef = useRef(0);

  const isSuperAdmin = user?.role === "super_admin";
  const isApprover = APPROVER_ROLES.has(user?.role);
  const canWrite = WRITER_ROLES.has(user?.role);

  const fetchPickup = useCallback(async () => {
    if (!id) return;
    const seq = ++fetchSeqRef.current;
    setIsLoading(true);
    setError("");
    try {
      const res = await api.getMarketCashById(id);
      if (seq !== fetchSeqRef.current) return;

      const data = res?.data || res;
      if (!data?.id) {
        setRecord(null);
        setError("We couldn't find this pickup record.");
      } else {
        setRecord(data);
      }
    } catch (err) {
      if (seq !== fetchSeqRef.current) return;
      console.error("Failed to fetch pickup detail:", err);
      setError(
        getErrorMessage(
          err,
          "Couldn't load this pickup record. Check your connection and try again.",
        ),
      );
    } finally {
      if (seq === fetchSeqRef.current) setIsLoading(false);
    }
  }, [id]);

  useEffect(() => {
    setRecord((prev) =>
      prev && String(prev.id) === String(id) ? prev : initialFromRoute,
    );
    fetchPickup();
    // eslint-disable-next-line react-hooks/exhaustive-deps
  }, [id, fetchPickup]);

  // Escape-to-close for modals
  useEffect(() => {
    if (!isEditOpen && !decisionModal.isOpen) return;
    const onKeyDown = (e) => {
      if (e.key !== "Escape" || isSubmitting) return;
      if (isEditOpen) setIsEditOpen(false);
      if (decisionModal.isOpen) {
        setDecisionModal({ isOpen: false, type: null, reason: "" });
      }
    };
    window.addEventListener("keydown", onKeyDown);
    return () => window.removeEventListener("keydown", onKeyDown);
  }, [isEditOpen, decisionModal.isOpen, isSubmitting]);

  const handleCopyLink = async () => {
    try {
      await navigator.clipboard.writeText(window.location.href);
      toast.success("Link copied to clipboard.");
    } catch {
      toast.error("Couldn't copy link. Copy it from your browser address bar.");
    }
  };

  const openEditModal = () => {
    if (!record || record.audit_status === "audited") return;
    setEditAmount(String(num(record.cash_entry)));
    setEditDate(toISO(record.date));
    setEditNotes(record.notes || "");
    setIsEditOpen(true);
  };

  const handleSaveEdit = async (e) => {
    e.preventDefault();
    if (!record || isSubmitting) return;

    const parsedAmount = parseFloat(String(editAmount).replace(/[$,\s]/g, ""));
    if (Number.isNaN(parsedAmount) || parsedAmount <= 0) {
      toast.error("Enter a pickup amount greater than $0.");
      return;
    }

    setIsSubmitting(true);
    const toastId = toast.loading("Saving changes...");
    try {
      await api.updateMarketCash(record.id, {
        cash_entry: parsedAmount,
        date: editDate,
        notes: editNotes.trim(),
        market_id: record.market_id || selectedMarket,
      });
      toast.success("Pickup record updated.", { id: toastId });
      setIsEditOpen(false);
      await fetchPickup();
      refreshPendingBadge?.();
    } catch (err) {
      if (isBookClosedError(err)) {
        toast.dismiss(toastId);
        setIsEditOpen(false);
        setShowClosedPopup(true);
      } else {
        toast.error(getErrorMessage(err, "Couldn't save your changes."), {
          id: toastId,
        });
      }
    } finally {
      setIsSubmitting(false);
    }
  };

  const handleDecisionConfirm = async () => {
    if (!record || isSubmitting) return;
    const { type, reason } = decisionModal;
    const trimmedReason = reason.trim();

    if (type === "reject" && !trimmedReason) {
      toast.error("Add a reason before rejecting this pickup record.");
      return;
    }

    const targetMarket = record.market_id || selectedMarket;
    const toastId = toast.loading(
      type === "delete"
        ? "Deleting record..."
        : type === "approve"
          ? "Approving pickup..."
          : "Rejecting pickup...",
    );

    setIsSubmitting(true);
    try {
      if (type === "delete") {
        await api.deleteMarketCash(record.id, toISO(record.date), targetMarket);
        toast.success("Pickup record deleted.", { id: toastId });
        refreshPendingBadge?.();
        navigate("/cashflow/pickup-history");
        return;
      }

      if (type === "approve") {
        await api.approveMarketCash(
          record.id,
          trimmedReason,
          toISO(record.date),
          targetMarket,
        );
      } else if (type === "reject") {
        await api.rejectMarketCash(
          record.id,
          trimmedReason,
          toISO(record.date),
          targetMarket,
        );
      }

      // Isolate audit call so a partial failure never misreports the primary decision
      try {
        await api.auditMarketCash(record.id, toISO(record.date), targetMarket);
        toast.success(
          type === "approve"
            ? "Pickup approved and audited."
            : "Pickup rejected and audited.",
          { id: toastId },
        );
      } catch {
        toast.error(
          `Pickup was ${type === "approve" ? "approved" : "rejected"}, but marking it audited failed. Click "Mark Audited" to finish.`,
          { id: toastId },
        );
      }

      setDecisionModal({ isOpen: false, type: null, reason: "" });
      await fetchPickup();
      refreshPendingBadge?.();
    } catch (err) {
      if (isBookClosedError(err)) {
        toast.dismiss(toastId);
        setDecisionModal({ isOpen: false, type: null, reason: "" });
        setShowClosedPopup(true);
      } else {
        toast.error(getErrorMessage(err, "Couldn't complete this action."), {
          id: toastId,
        });
      }
    } finally {
      setIsSubmitting(false);
    }
  };

  const handleAuditOnly = async () => {
    if (!record || isSubmitting) return;
    const targetMarket = record.market_id || selectedMarket;
    const toastId = toast.loading("Marking as audited...");
    setIsSubmitting(true);
    try {
      await api.auditMarketCash(record.id, toISO(record.date), targetMarket);
      toast.success("Marked as audited.", { id: toastId });
      await fetchPickup();
      refreshPendingBadge?.();
    } catch (err) {
      if (isBookClosedError(err)) {
        toast.dismiss(toastId);
        setShowClosedPopup(true);
      } else {
        toast.error(
          getErrorMessage(err, "Couldn't mark this pickup as audited."),
          { id: toastId },
        );
      }
    } finally {
      setIsSubmitting(false);
    }
  };

  if (isLoading && !record) {
    return (
      <section className="p-4 sm:p-6 max-w-5xl mx-auto space-y-6">
        <div className="h-9 w-48 bg-slate-200 rounded-lg animate-pulse" />
        <div className="h-60 bg-white rounded-2xl border border-slate-200 animate-pulse" />
      </section>
    );
  }

  if (error || !record) {
    return (
      <section className="p-4 sm:p-6 max-w-4xl mx-auto">
        <button
          type="button"
          onClick={() => navigate("/cashflow/pickup-history")}
          className="text-sm font-semibold text-slate-600 hover:text-indigo-600 mb-6"
        >
          ← Back to Pick Up History
        </button>
        <div className="bg-white rounded-2xl border border-slate-200 p-10 text-center">
          <h2 className="text-xl font-bold text-slate-800 mb-2">
            Couldn&apos;t open Pickup #{id}
          </h2>
          <p className="text-sm text-slate-500 mb-6">
            {error ||
              "This record may have been removed or you don't have access."}
          </p>
          <div className="flex justify-center gap-3">
            <button
              type="button"
              onClick={() => navigate("/cashflow/pickup-history")}
              className="px-5 py-2.5 rounded-lg bg-slate-100 hover:bg-slate-200 text-slate-700 font-semibold text-sm"
            >
              Back to History
            </button>
            <button
              type="button"
              onClick={fetchPickup}
              className="px-5 py-2.5 rounded-lg bg-indigo-600 hover:bg-indigo-700 text-white font-semibold text-sm"
            >
              Try Again
            </button>
          </div>
        </div>
      </section>
    );
  }

  const status = (record.status || "pending").toLowerCase();
  const isAudited =
    String(record.audit_status || "").toLowerCase() === "audited";

  // Once audited, no role can edit or delete this pickup record
  const canEditRow = canWrite && !isAudited;
  const canDeleteRow =
    isApprover && !isAudited && (status !== "approved" || isSuperAdmin);

  const statusBadgeClass =
    status === "approved"
      ? "bg-emerald-100 text-emerald-700 border-emerald-200"
      : status === "rejected"
        ? "bg-rose-100 text-rose-700 border-rose-200"
        : "bg-amber-100 text-amber-800 border-amber-200";

  const auditBadgeClass = isAudited
    ? "bg-blue-100 text-blue-700 border-blue-200"
    : "bg-slate-100 text-slate-600 border-slate-200";

  return (
    <section className="p-4 sm:p-6 max-w-5xl mx-auto space-y-6">
      {/* Top Bar */}
      <div className="flex flex-col sm:flex-row sm:items-center justify-between gap-4">
        <div className="flex items-start sm:items-center gap-3">
          <button
            type="button"
            onClick={() => navigate("/cashflow/pickup-history")}
            className="px-3.5 py-2 rounded-lg bg-white border border-slate-200 text-slate-700 hover:bg-slate-50 text-xs font-semibold shadow-sm shrink-0"
          >
            ← Back
          </button>
          <div>
            <div className="flex items-center gap-2 flex-wrap">
              <h1 className="text-lg sm:text-xl font-extrabold text-slate-900">
                Pick Up #{record.id}
              </h1>
              <span
                className={`px-2.5 py-0.5 rounded-full text-[11px] font-bold uppercase border ${statusBadgeClass}`}
              >
                {status}
              </span>
              <span
                className={`px-2.5 py-0.5 rounded-full text-[11px] font-bold uppercase border ${auditBadgeClass}`}
              >
                {isAudited ? "Audited" : "Audit Pending"}
              </span>
            </div>
            <p className="text-xs text-slate-500 font-medium mt-0.5">
              {record.store || "Market-Level"} &bull; {record.market || "—"}{" "}
              &bull; {toISO(record.date)}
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

          {canEditRow && (
            <button
              type="button"
              onClick={openEditModal}
              disabled={isSubmitting}
              className="px-3.5 py-2 rounded-lg bg-white border border-slate-300 text-slate-700 hover:bg-slate-50 text-xs font-semibold shadow-sm disabled:opacity-50"
            >
              Edit
            </button>
          )}

          {isApprover && status !== "approved" && (
            <button
              type="button"
              onClick={() =>
                setDecisionModal({
                  isOpen: true,
                  type: "approve",
                  reason: record.reason || "",
                })
              }
              disabled={isSubmitting}
              className="px-3.5 py-2 rounded-lg bg-emerald-600 hover:bg-emerald-700 text-white text-xs font-semibold shadow-sm disabled:opacity-50"
            >
              Approve &amp; Audit
            </button>
          )}

          {isApprover && status !== "rejected" && (
            <button
              type="button"
              onClick={() =>
                setDecisionModal({
                  isOpen: true,
                  type: "reject",
                  reason: record.reason || "",
                })
              }
              disabled={isSubmitting}
              className="px-3.5 py-2 rounded-lg bg-rose-600 hover:bg-rose-700 text-white text-xs font-semibold shadow-sm disabled:opacity-50"
            >
              Reject &amp; Audit
            </button>
          )}

          {isApprover && !isAudited && (
            <button
              type="button"
              onClick={handleAuditOnly}
              disabled={isSubmitting}
              className="px-3.5 py-2 rounded-lg bg-indigo-600 hover:bg-indigo-700 text-white text-xs font-semibold shadow-sm disabled:opacity-50"
            >
              Mark Audited
            </button>
          )}

          {canDeleteRow && (
            <button
              type="button"
              onClick={() =>
                setDecisionModal({ isOpen: true, type: "delete", reason: "" })
              }
              disabled={isSubmitting}
              className="px-3 py-2 rounded-lg bg-slate-700 hover:bg-rose-700 text-white text-xs font-semibold shadow-sm disabled:opacity-50"
            >
              Delete
            </button>
          )}
        </div>
      </div>

      {/* Audited Lock Banner */}
      {isAudited && (
        <div className="px-4 py-3 rounded-xl bg-blue-50 border border-blue-200 text-blue-800 text-xs font-medium">
          This pickup has been audited
          {record.audit_by ? ` by ${record.audit_by}` : ""}. Edits and deletions
          are permanently locked.
        </div>
      )}

      {/* Hero & Details */}
      <div className="bg-white rounded-2xl border border-slate-200 shadow-sm overflow-hidden">
        <div className="px-6 py-5 bg-gradient-to-r from-slate-900 to-indigo-950 text-white flex flex-col sm:flex-row sm:items-center justify-between gap-4">
          <div>
            <p className="text-[11px] uppercase tracking-widest text-indigo-200 font-bold">
              Pick Up Amount
            </p>
            <p className="text-3xl sm:text-4xl font-extrabold font-mono mt-1">
              ${fmt2(record.cash_entry)}
            </p>
          </div>
          <div className="sm:text-right">
            <p className="text-[11px] uppercase tracking-widest text-indigo-200 font-bold">
              Total Amount
            </p>
            <p className="text-2xl font-extrabold font-mono text-emerald-300 mt-1">
              ${fmt2(record.total_amount)}
            </p>
          </div>
        </div>

        <div className="p-6 grid grid-cols-2 sm:grid-cols-4 gap-4 text-xs border-b border-slate-100">
          <div>
            <p className="uppercase font-bold text-slate-400">Date</p>
            <p className="font-bold text-slate-800 mt-0.5">
              {toISO(record.date)}
            </p>
          </div>
          <div>
            <p className="uppercase font-bold text-slate-400">Market</p>
            <p className="font-bold text-slate-800 mt-0.5">
              {record.market || "—"}
            </p>
          </div>
          <div>
            <p className="uppercase font-bold text-slate-400">Store</p>
            <p className="font-bold text-slate-800 mt-0.5">
              {record.store || "Market-Level"}
            </p>
          </div>
          <div>
            <p className="uppercase font-bold text-slate-400">Audited By</p>
            <p className="font-bold text-slate-800 mt-0.5">
              {record.audit_by || "Pending"}
            </p>
          </div>
        </div>

        <div className="p-6 grid grid-cols-1 sm:grid-cols-2 gap-6">
          <div>
            <h2 className="text-xs uppercase font-extrabold tracking-wider text-slate-500 mb-2">
              Notes
            </h2>
            <p className="text-sm text-slate-700 bg-slate-50 p-3.5 rounded-xl border border-slate-100 whitespace-pre-wrap">
              {record.notes || "No notes added."}
            </p>
          </div>
          <div>
            <h2
              className={`text-xs uppercase font-extrabold tracking-wider mb-2 ${
                status === "rejected" ? "text-rose-700" : "text-slate-500"
              }`}
            >
              {status === "rejected"
                ? "Rejection Reason"
                : "Approval Note / Reason"}
            </h2>
            <p className="text-sm text-slate-700 bg-slate-50 p-3.5 rounded-xl border border-slate-100 whitespace-pre-wrap">
              {record.reason || "No decision note recorded."}
            </p>
          </div>
        </div>
      </div>

      {/* Approve / Reject / Delete Modal */}
      {decisionModal.isOpen && (
        <div
          role="dialog"
          aria-modal="true"
          className="fixed inset-0 z-[60] flex items-center justify-center bg-slate-900/60 backdrop-blur-sm p-4"
          onClick={(e) => {
            if (e.target === e.currentTarget && !isSubmitting) {
              setDecisionModal({ isOpen: false, type: null, reason: "" });
            }
          }}
        >
          <div className="bg-white rounded-2xl shadow-2xl w-full max-w-md p-6">
            <h3
              className={`text-lg font-bold mb-2 capitalize ${
                decisionModal.type === "approve"
                  ? "text-emerald-700"
                  : "text-rose-700"
              }`}
            >
              {decisionModal.type === "delete"
                ? "Delete Pickup Record"
                : `${decisionModal.type} & Audit Pickup`}
            </h3>
            {decisionModal.type === "delete" ? (
              <p className="text-sm text-slate-600 mb-5">
                Permanently delete pickup record <strong>#{record.id}</strong> (
                <strong className="font-mono">
                  ${fmt2(record.total_amount)}
                </strong>
                )? This action can&apos;t be undone.
              </p>
            ) : (
              <>
                <p className="text-xs text-slate-500 mb-3">
                  {decisionModal.type === "reject"
                    ? "Add a reason for rejecting this pickup. Once audited, edits and deletions will be locked."
                    : "Approving this pickup also marks it audited and permanently locks edits and deletions."}
                </p>
                <textarea
                  rows={3}
                  disabled={isSubmitting}
                  value={decisionModal.reason}
                  onChange={(e) =>
                    setDecisionModal((p) => ({ ...p, reason: e.target.value }))
                  }
                  placeholder={
                    decisionModal.type === "reject"
                      ? "Explain why this pickup is being rejected..."
                      : "Optional approval note..."
                  }
                  className="w-full border border-slate-300 rounded-lg p-3 text-sm outline-none focus:ring-2 focus:ring-indigo-500 mb-4 resize-none"
                  autoFocus
                />
              </>
            )}
            <div className="flex justify-end gap-2.5">
              <button
                type="button"
                disabled={isSubmitting}
                onClick={() =>
                  setDecisionModal({ isOpen: false, type: null, reason: "" })
                }
                className="px-4 py-2 bg-slate-100 hover:bg-slate-200 text-slate-700 rounded-lg text-sm font-semibold disabled:opacity-50"
              >
                Cancel
              </button>
              <button
                type="button"
                disabled={isSubmitting}
                onClick={handleDecisionConfirm}
                className={`px-4 py-2 text-white rounded-lg text-sm font-semibold disabled:opacity-50 ${
                  decisionModal.type === "approve"
                    ? "bg-emerald-600 hover:bg-emerald-700"
                    : "bg-rose-600 hover:bg-rose-700"
                }`}
              >
                {isSubmitting
                  ? "Processing..."
                  : decisionModal.type === "delete"
                    ? "Delete Record"
                    : `Confirm ${decisionModal.type}`}
              </button>
            </div>
          </div>
        </div>
      )}

      {/* Edit Modal */}
      {isEditOpen && (
        <div
          role="dialog"
          aria-modal="true"
          className="fixed inset-0 z-[60] flex items-center justify-center bg-slate-900/60 backdrop-blur-sm p-4"
          onClick={(e) => {
            if (e.target === e.currentTarget && !isSubmitting) {
              setIsEditOpen(false);
            }
          }}
        >
          <div className="bg-white rounded-2xl shadow-2xl w-full max-w-md p-6">
            <h3 className="text-lg font-extrabold text-slate-800 mb-4 border-b border-slate-100 pb-3">
              Edit Pick Up #{record.id}
            </h3>
            <form onSubmit={handleSaveEdit} className="space-y-4">
              <div>
                <label className="block text-[11px] font-bold text-slate-500 uppercase mb-1">
                  Date *
                </label>
                <input
                  type="date"
                  required
                  disabled={isSubmitting}
                  value={editDate}
                  onChange={(e) => setEditDate(e.target.value)}
                  className="w-full border border-slate-300 rounded-lg px-3 py-2 text-sm outline-none focus:ring-2 focus:ring-indigo-500"
                />
              </div>
              <div>
                <label className="block text-[11px] font-bold text-slate-500 uppercase mb-1">
                  Pick Up Amount ($) *
                </label>
                <NumericInput
                  step="0.01"
                  min="0.01"
                  required
                  disabled={isSubmitting}
                  value={editAmount}
                  onChange={(e) => setEditAmount(e.target.value)}
                  className="w-full border border-slate-300 rounded-lg px-3 py-2 text-sm font-mono font-bold outline-none focus:ring-2 focus:ring-indigo-500"
                />
              </div>
              <div>
                <label className="block text-[11px] font-bold text-slate-500 uppercase mb-1">
                  Notes
                </label>
                <textarea
                  rows={3}
                  disabled={isSubmitting}
                  value={editNotes}
                  onChange={(e) => setEditNotes(e.target.value)}
                  placeholder="Optional courier or deposit notes..."
                  className="w-full border border-slate-300 rounded-lg p-3 text-sm outline-none focus:ring-2 focus:ring-indigo-500 resize-none"
                />
              </div>
              <div className="flex justify-end gap-2.5 pt-3 border-t border-slate-100">
                <button
                  type="button"
                  disabled={isSubmitting}
                  onClick={() => setIsEditOpen(false)}
                  className="px-4 py-2 bg-slate-100 hover:bg-slate-200 text-slate-700 rounded-lg text-sm font-semibold disabled:opacity-50"
                >
                  Cancel
                </button>
                <button
                  type="submit"
                  disabled={isSubmitting}
                  className="px-5 py-2 bg-indigo-600 hover:bg-indigo-700 text-white rounded-lg text-sm font-semibold disabled:opacity-50"
                >
                  {isSubmitting ? "Saving..." : "Save Changes"}
                </button>
              </div>
            </form>
          </div>
        </div>
      )}

      <BookClosedPopup
        isOpen={showClosedPopup}
        onClose={() => setShowClosedPopup(false)}
      />
    </section>
  );
}
