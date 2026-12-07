// src/pages/ExpenseDetailPage.jsx
import React, { useState, useEffect, useCallback, useRef } from "react";
import { useParams, useNavigate, useLocation } from "react-router-dom";
import toast from "react-hot-toast";
import { useAuth } from "../context/AuthContext.jsx";
import { useGlobalState } from "../context/GlobalStateContext.jsx";
import api from "../services/api.js";
import { toISO, fmt2 } from "../utils/utils.js";
import BookClosedPopup from "../components/BookClosedPopup.jsx";
import EditExpenseModal, {
  isBookClosedError,
  getExpenseErrorMessage,
} from "../components/EditExpenseModal.jsx";

const APPROVER_ROLES = new Set([
  "admin",
  "super_admin",
  "expense_commission_manager",
]);

function getReceiptFileType(url) {
  if (!url || typeof url !== "string" || url.trim().length <= 5) return "none";
  const cleanUrl = url.split("?")[0].split("#")[0].toLowerCase();
  if (/\.(jpg|jpeg|png|gif|webp|bmp|svg)$/.test(cleanUrl)) return "image";
  if (/\.pdf$/.test(cleanUrl)) return "pdf";
  if (/\.(csv|xls|xlsx|doc|docx)$/.test(cleanUrl)) return "document";
  return "image";
}

function DecisionModal({
  isOpen,
  mode,
  initialReason = "",
  onClose,
  onConfirm,
  isSubmitting,
}) {
  const [reason, setReason] = useState("");

  useEffect(() => {
    if (isOpen) setReason(initialReason || "");
  }, [isOpen, mode, initialReason]);

  useEffect(() => {
    if (!isOpen) return;
    const onKeyDown = (e) => {
      if (e.key === "Escape" && !isSubmitting) onClose();
    };
    window.addEventListener("keydown", onKeyDown);
    return () => window.removeEventListener("keydown", onKeyDown);
  }, [isOpen, isSubmitting, onClose]);

  if (!isOpen) return null;
  const isReject = mode === "reject";

  return (
    <div
      role="dialog"
      aria-modal="true"
      className="fixed inset-0 z-50 flex items-center justify-center bg-slate-900/50 backdrop-blur-sm p-4"
      onClick={(e) => {
        if (e.target === e.currentTarget && !isSubmitting) onClose();
      }}
    >
      <div className="bg-white rounded-2xl shadow-xl w-full max-w-md overflow-hidden">
        <div className="px-6 py-4 border-b border-slate-100 bg-slate-50">
          <h3
            className={`text-lg font-bold ${
              isReject ? "text-rose-700" : "text-emerald-700"
            }`}
          >
            {isReject ? "Reject & Audit Expense" : "Approve & Audit Expense"}
          </h3>
        </div>
        <div className="p-6">
          <p className="text-xs text-slate-500 mb-3">
            {isReject
              ? "Add a reason for rejecting this expense. It will be marked audited and a rejection notice will be sent."
              : "Approving this expense marks it audited and locks amount and receipt edits."}
          </p>
          <label className="block text-[11px] uppercase font-bold text-slate-500 mb-1.5 tracking-wider">
            {isReject ? (
              <>
                Rejection Reason <span className="text-rose-500">*</span>
              </>
            ) : (
              "Approval Note (Optional)"
            )}
          </label>
          <textarea
            rows={3}
            value={reason}
            disabled={isSubmitting}
            onChange={(e) => setReason(e.target.value)}
            placeholder={
              isReject
                ? "Explain why this expense is being rejected..."
                : "Optional note..."
            }
            className="border border-slate-300 rounded-lg px-3 py-2 text-sm w-full outline-none focus:ring-2 focus:ring-indigo-500 resize-none"
            autoFocus
          />
        </div>
        <div className="px-6 py-4 border-t border-slate-100 bg-slate-50 flex justify-end gap-2.5">
          <button
            type="button"
            onClick={onClose}
            disabled={isSubmitting}
            className="px-4 py-2 rounded-lg font-semibold text-sm text-slate-600 hover:bg-slate-200 transition-colors disabled:opacity-50"
          >
            Cancel
          </button>
          <button
            type="button"
            onClick={() => onConfirm(reason.trim())}
            disabled={isSubmitting || (isReject && !reason.trim())}
            className={`px-5 py-2 rounded-lg font-semibold text-sm text-white transition-colors disabled:opacity-50 disabled:cursor-not-allowed ${
              isReject
                ? "bg-rose-600 hover:bg-rose-700"
                : "bg-emerald-600 hover:bg-emerald-700"
            }`}
          >
            {isSubmitting
              ? "Processing..."
              : isReject
                ? "Reject & Audit"
                : "Approve & Audit"}
          </button>
        </div>
      </div>
    </div>
  );
}

function ImageLightbox({ src, alt, onClose }) {
  const [zoom, setZoom] = useState(1);

  useEffect(() => {
    const onKeyDown = (e) => {
      if (e.key === "Escape") onClose();
    };
    window.addEventListener("keydown", onKeyDown);
    return () => window.removeEventListener("keydown", onKeyDown);
  }, [onClose]);

  if (!src) return null;

  return (
    <div
      role="dialog"
      aria-modal="true"
      className="fixed inset-0 z-50 bg-slate-950/90 backdrop-blur-sm flex flex-col"
      onClick={onClose}
    >
      <div
        className="flex items-center justify-between px-6 py-4 bg-slate-900/80 border-b border-slate-800 text-white"
        onClick={(e) => e.stopPropagation()}
      >
        <span className="text-sm font-semibold text-slate-200 truncate">
          {alt}
        </span>
        <div className="flex items-center gap-2">
          <button
            type="button"
            onClick={() => setZoom((z) => Math.max(0.5, z - 0.25))}
            className="px-3 py-1.5 rounded-lg bg-slate-800 hover:bg-slate-700 text-xs font-bold"
          >
            −
          </button>
          <span className="text-xs font-mono w-12 text-center">
            {Math.round(zoom * 100)}%
          </span>
          <button
            type="button"
            onClick={() => setZoom((z) => Math.min(3, z + 0.25))}
            className="px-3 py-1.5 rounded-lg bg-slate-800 hover:bg-slate-700 text-xs font-bold"
          >
            +
          </button>
          <button
            type="button"
            onClick={() => setZoom(1)}
            className="px-3 py-1.5 rounded-lg bg-slate-800 hover:bg-slate-700 text-xs font-bold"
          >
            Reset
          </button>
          <a
            href={src}
            target="_blank"
            rel="noopener noreferrer"
            className="px-3 py-1.5 rounded-lg bg-indigo-600 hover:bg-indigo-500 text-xs font-bold ml-2"
          >
            Open Original
          </a>
          <button
            type="button"
            onClick={onClose}
            className="px-3 py-1.5 rounded-lg bg-slate-800 hover:bg-rose-600 text-xs font-bold ml-1"
          >
            Close
          </button>
        </div>
      </div>

      <div
        className="flex-1 overflow-auto flex items-center justify-center p-6"
        onClick={onClose}
      >
        <img
          src={src}
          alt={alt}
          onClick={(e) => e.stopPropagation()}
          style={{ transform: `scale(${zoom})`, transformOrigin: "center" }}
          className="max-h-[82vh] max-w-[90vw] object-contain rounded-lg shadow-2xl transition-transform duration-150"
        />
      </div>
    </div>
  );
}

export default function ExpenseDetailPage() {
  const { id } = useParams();
  const navigate = useNavigate();
  const location = useLocation();
  const { user } = useAuth();
  const { selectedMarket, refreshPendingBadge } = useGlobalState();

  const initialFromRoute =
    location.state?.expense && String(location.state.expense.id) === String(id)
      ? location.state.expense
      : null;

  const [expense, setExpense] = useState(initialFromRoute);
  const [isLoading, setIsLoading] = useState(!initialFromRoute);
  const [error, setError] = useState("");
  const [imgLoadError, setImgLoadError] = useState(false);

  const [isEditOpen, setIsEditOpen] = useState(false);
  const [decisionModal, setDecisionModal] = useState({
    isOpen: false,
    mode: "approve",
  });
  const [isActionSubmitting, setIsActionSubmitting] = useState(false);
  const [isLightboxOpen, setIsLightboxOpen] = useState(false);
  const [showClosedPopup, setShowClosedPopup] = useState(false);

  const fetchSeqRef = useRef(0);
  const isApprover = APPROVER_ROLES.has(user?.role);

  const fetchExpense = useCallback(async () => {
    if (!id) return;
    const seq = ++fetchSeqRef.current;
    setIsLoading(true);
    setError("");
    setImgLoadError(false);

    try {
      const response = await api.getExpenseById(id);
      if (seq !== fetchSeqRef.current) return;

      const record = response?.data || response;
      if (!record?.id) {
        setExpense(null);
        setError("We couldn't find this expense record.");
      } else {
        setExpense(record);
      }
    } catch (err) {
      if (seq !== fetchSeqRef.current) return;
      console.error("Failed to fetch expense detail:", err);
      setError(
        getExpenseErrorMessage(
          err,
          "Couldn't load this expense. Check your connection and try again.",
        ),
      );
    } finally {
      if (seq === fetchSeqRef.current) setIsLoading(false);
    }
  }, [id]);

  useEffect(() => {
    setExpense((prev) =>
      prev && String(prev.id) === String(id) ? prev : initialFromRoute,
    );
    fetchExpense();
    // eslint-disable-next-line react-hooks/exhaustive-deps
  }, [id, fetchExpense]);

  const handleCopyLink = async () => {
    try {
      await navigator.clipboard.writeText(window.location.href);
      toast.success("Link copied to clipboard.");
    } catch {
      toast.error("Couldn't copy link. Copy it from your browser address bar.");
    }
  };

  const handleUpdateExpense = async (expenseId, newAmount, file) => {
    try {
      let finalUrl;
      if (file) {
        const formData = new FormData();
        formData.append("file", file);
        const uploaded = await api.uploadExpenseFile(formData);
        finalUrl = uploaded.url || null;
      }

      await api.updateExpense(expenseId, {
        amount: newAmount,
        ...(finalUrl && { uploadurl: finalUrl }),
      });

      toast.success("Expense updated.");
      setIsEditOpen(false);
      await fetchExpense();
    } catch (err) {
      if (isBookClosedError(err)) {
        setIsEditOpen(false);
        setShowClosedPopup(true);
      } else {
        toast.error(
          getExpenseErrorMessage(err, "Couldn't update this expense."),
        );
      }
    }
  };

  const handleDecisionConfirm = async (reason) => {
    if (!expense || isActionSubmitting) return;
    const isReject = decisionModal.mode === "reject";

    if (isReject && !reason) {
      toast.error("Add a reason before rejecting this expense.");
      return;
    }

    const rowDate = expense.expense_date || expense.date;
    const targetMarket = expense.market_id || selectedMarket;
    const toastId = toast.loading(
      isReject ? "Rejecting expense..." : "Approving expense...",
    );

    setIsActionSubmitting(true);
    try {
      if (isReject) {
        await api.rejectExpense(expense.id, reason, rowDate, targetMarket);
      } else {
        await api.approveExpense(expense.id, reason, rowDate, targetMarket);
      }

      try {
        await api.auditExpense(expense.id, rowDate, targetMarket);
        toast.success(
          isReject
            ? "Expense rejected and audited."
            : "Expense approved and audited.",
          { id: toastId },
        );
      } catch {
        toast.error(
          `Expense was ${isReject ? "rejected" : "approved"}, but marking it audited failed. Click "Mark Audited" to finish.`,
          { id: toastId },
        );
      }

      setDecisionModal({ isOpen: false, mode: "approve" });
      await fetchExpense();
      refreshPendingBadge?.();
    } catch (err) {
      if (isBookClosedError(err)) {
        toast.dismiss(toastId);
        setDecisionModal({ isOpen: false, mode: "approve" });
        setShowClosedPopup(true);
      } else {
        toast.error(
          getExpenseErrorMessage(err, "Couldn't complete this action."),
          { id: toastId },
        );
      }
    } finally {
      setIsActionSubmitting(false);
    }
  };

  const handleAudit = async () => {
    if (!expense || isActionSubmitting) return;

    const rowDate = expense.expense_date || expense.date;
    const targetMarket = expense.market_id || selectedMarket;
    const toastId = toast.loading("Marking as audited...");

    setIsActionSubmitting(true);
    try {
      await api.auditExpense(expense.id, rowDate, targetMarket);
      toast.success("Marked as audited.", { id: toastId });
      await fetchExpense();
      refreshPendingBadge?.();
    } catch (err) {
      if (isBookClosedError(err)) {
        toast.dismiss(toastId);
        setShowClosedPopup(true);
      } else {
        toast.error(
          getExpenseErrorMessage(err, "Couldn't mark this expense as audited."),
          { id: toastId },
        );
      }
    } finally {
      setIsActionSubmitting(false);
    }
  };

  if (isLoading && !expense) {
    return (
      <section className="p-4 sm:p-6 max-w-6xl mx-auto space-y-6">
        <div className="h-9 w-48 bg-slate-200 rounded-lg animate-pulse" />
        <div className="grid grid-cols-1 lg:grid-cols-12 gap-6">
          <div className="lg:col-span-7 space-y-6">
            <div className="h-44 bg-white rounded-2xl border border-slate-200 animate-pulse" />
            <div className="h-56 bg-white rounded-2xl border border-slate-200 animate-pulse" />
          </div>
          <div className="lg:col-span-5">
            <div className="h-[420px] bg-white rounded-2xl border border-slate-200 animate-pulse" />
          </div>
        </div>
      </section>
    );
  }

  if (error || !expense) {
    return (
      <section className="p-4 sm:p-6 max-w-4xl mx-auto">
        <button
          type="button"
          onClick={() => navigate("/cashflow/expense-history")}
          className="inline-flex items-center gap-2 text-sm font-semibold text-slate-600 hover:text-indigo-600 mb-6 transition-colors"
        >
          ← Back to Expense History
        </button>

        <div className="bg-white rounded-2xl border border-slate-200 shadow-sm p-10 text-center">
          <h2 className="text-xl font-bold text-slate-800 mb-2">
            Couldn&apos;t open Expense #{id}
          </h2>
          <p className="text-sm text-slate-500 mb-6">
            {error ||
              "This expense may have been removed or you may not have access to its market."}
          </p>
          <div className="flex items-center justify-center gap-3">
            <button
              type="button"
              onClick={() => navigate("/cashflow/expense-history")}
              className="px-5 py-2.5 rounded-lg bg-slate-100 hover:bg-slate-200 text-slate-700 font-semibold text-sm transition-colors"
            >
              Back to History
            </button>
            <button
              type="button"
              onClick={fetchExpense}
              className="px-5 py-2.5 rounded-lg bg-indigo-600 hover:bg-indigo-700 text-white font-semibold text-sm transition-colors"
            >
              Try Again
            </button>
          </div>
        </div>
      </section>
    );
  }

  const amtNum = Number(expense.amount) || Number(expense.amount_numeric) || 0;
  const receiptUrl =
    expense.upload_url ?? expense.uploadurl ?? expense.receipt_url ?? "";
  const fileType = getReceiptFileType(receiptUrl);
  const isAudited = expense.audit_status === "audited";
  const status = (expense.status || "pending").toLowerCase();
  const managerName =
    expense.managername ?? expense.manager_name ?? expense.managerName ?? "—";
  const submittedBy = expense.username ?? expense.submitted_by ?? "—";
  const commentText = expense.comment ?? expense.notes ?? "";
  const reasonText = expense.reason ?? "";
  const formattedDate = toISO(expense.date || expense.expense_date) || "—";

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
    <section className="p-4 sm:p-6 max-w-6xl mx-auto space-y-6">
      {/* Top Bar */}
      <div className="flex flex-col sm:flex-row sm:items-center justify-between gap-4">
        <div className="flex items-start sm:items-center gap-3">
          <button
            type="button"
            onClick={() => navigate("/cashflow/expense-history")}
            className="inline-flex items-center gap-1.5 px-3.5 py-2 rounded-lg bg-white border border-slate-200 text-slate-700 hover:bg-slate-50 text-xs font-semibold shadow-sm transition-colors shrink-0"
          >
            ← Back
          </button>

          <div>
            <div className="flex items-center gap-2 flex-wrap">
              <h1 className="text-lg sm:text-xl font-extrabold text-slate-900">
                Expense #{expense.id}
              </h1>
              <span
                className={`inline-flex px-2.5 py-0.5 rounded-full text-[11px] font-bold uppercase tracking-wider border ${statusBadgeClass}`}
              >
                {status}
              </span>
              <span
                className={`inline-flex px-2.5 py-0.5 rounded-full text-[11px] font-bold uppercase tracking-wider border ${auditBadgeClass}`}
              >
                {isAudited ? "Audited" : "Audit Pending"}
              </span>
            </div>
            <p className="text-xs text-slate-500 font-medium mt-0.5">
              {expense.store || "No Store"} &bull;{" "}
              {expense.market || "No Market"} &bull; {formattedDate}
            </p>
          </div>
        </div>

        <div className="flex flex-wrap items-center gap-2">
          <button
            type="button"
            onClick={handleCopyLink}
            className="px-3.5 py-2 rounded-lg bg-white border border-slate-200 text-slate-600 hover:bg-slate-50 hover:text-indigo-600 text-xs font-semibold shadow-sm transition-colors"
          >
            Copy Link
          </button>

          {!isAudited && (
            <button
              type="button"
              onClick={() => setIsEditOpen(true)}
              disabled={isActionSubmitting}
              className="px-4 py-2 rounded-lg bg-white border border-slate-300 text-slate-700 hover:bg-slate-50 text-xs font-semibold shadow-sm transition-colors disabled:opacity-50"
            >
              Edit Amount / Receipt
            </button>
          )}

          {isApprover && status !== "approved" && (
            <button
              type="button"
              onClick={() =>
                setDecisionModal({ isOpen: true, mode: "approve" })
              }
              disabled={isActionSubmitting}
              className="px-4 py-2 rounded-lg bg-emerald-600 hover:bg-emerald-700 text-white text-xs font-semibold shadow-sm transition-colors disabled:opacity-50"
            >
              Approve &amp; Audit
            </button>
          )}

          {isApprover && status !== "rejected" && (
            <button
              type="button"
              onClick={() => setDecisionModal({ isOpen: true, mode: "reject" })}
              disabled={isActionSubmitting}
              className="px-4 py-2 rounded-lg bg-rose-600 hover:bg-rose-700 text-white text-xs font-semibold shadow-sm transition-colors disabled:opacity-50"
            >
              Reject &amp; Audit
            </button>
          )}

          {isApprover && !isAudited && (
            <button
              type="button"
              onClick={handleAudit}
              disabled={isActionSubmitting}
              className="px-4 py-2 rounded-lg bg-indigo-600 hover:bg-indigo-700 text-white text-xs font-semibold shadow-sm transition-colors disabled:opacity-50"
            >
              Mark Audited
            </button>
          )}
        </div>
      </div>

      {isAudited && (
        <div className="px-4 py-3 rounded-xl bg-blue-50 border border-blue-200 text-blue-800 text-xs font-medium">
          This expense has been audited
          {expense.audit_by ? ` by ${expense.audit_by}` : ""}. Amount and
          receipt edits are locked.
        </div>
      )}

      {/* Main Grid */}
      <div className="grid grid-cols-1 lg:grid-cols-12 gap-6 items-start">
        <div className="lg:col-span-7 space-y-6">
          <div className="bg-white rounded-2xl border border-slate-200 shadow-sm overflow-hidden">
            <div className="px-6 py-5 bg-gradient-to-r from-slate-900 to-indigo-950 text-white flex flex-col sm:flex-row sm:items-center justify-between gap-4">
              <div>
                <p className="text-[11px] uppercase tracking-widest text-indigo-200 font-bold">
                  Expense Amount
                </p>
                <p
                  className={`text-3xl sm:text-4xl font-extrabold font-mono mt-1 ${
                    amtNum < 0 ? "text-rose-300" : "text-white"
                  }`}
                >
                  ${fmt2(amtNum)}
                </p>
              </div>
              <div className="sm:text-right">
                <p className="text-[11px] uppercase tracking-widest text-indigo-200 font-bold">
                  Category
                </p>
                <span className="inline-block mt-1 px-3 py-1 rounded-lg bg-white/15 text-white text-sm font-bold capitalize">
                  {expense.category?.replace(/_/g, " ") || "Uncategorized"}
                </span>
              </div>
            </div>

            {/* Stepper */}
            <div className="px-6 py-4 bg-slate-50/80 border-b border-slate-100">
              <div className="grid grid-cols-3 gap-2">
                <div className="flex items-center gap-2.5">
                  <div className="w-6 h-6 rounded-full bg-indigo-600 text-white text-[11px] font-bold flex items-center justify-center shrink-0">
                    1
                  </div>
                  <div className="min-w-0">
                    <p className="text-[10px] uppercase font-bold text-slate-400">
                      Submitted
                    </p>
                    <p className="text-xs font-bold text-slate-700 truncate">
                      {submittedBy}
                    </p>
                  </div>
                </div>

                <div className="flex items-center gap-2.5">
                  <div
                    className={`w-6 h-6 rounded-full text-[11px] font-bold flex items-center justify-center shrink-0 ${
                      status === "approved"
                        ? "bg-emerald-600 text-white"
                        : status === "rejected"
                          ? "bg-rose-600 text-white"
                          : "bg-amber-400 text-white"
                    }`}
                  >
                    2
                  </div>
                  <div className="min-w-0">
                    <p className="text-[10px] uppercase font-bold text-slate-400">
                      Approval
                    </p>
                    <p className="text-xs font-bold text-slate-700 capitalize truncate">
                      {status}
                    </p>
                  </div>
                </div>

                <div className="flex items-center gap-2.5">
                  <div
                    className={`w-6 h-6 rounded-full text-[11px] font-bold flex items-center justify-center shrink-0 ${
                      isAudited
                        ? "bg-blue-600 text-white"
                        : "bg-slate-200 text-slate-500"
                    }`}
                  >
                    3
                  </div>
                  <div className="min-w-0">
                    <p className="text-[10px] uppercase font-bold text-slate-400">
                      Audit
                    </p>
                    <p className="text-xs font-bold text-slate-700 truncate">
                      {isAudited
                        ? expense.audit_by?.split(" ")[0] || "Audited"
                        : "Pending"}
                    </p>
                  </div>
                </div>
              </div>
            </div>

            {/* Metadata */}
            <div className="p-6 grid grid-cols-1 sm:grid-cols-2 gap-x-6 gap-y-5">
              <div>
                <p className="text-[11px] uppercase font-bold tracking-wider text-slate-400">
                  Expense Date
                </p>
                <p className="text-sm font-bold text-slate-800 mt-1">
                  {formattedDate}
                </p>
              </div>
              <div>
                <p className="text-[11px] uppercase font-bold tracking-wider text-slate-400">
                  Record ID
                </p>
                <p className="text-sm font-bold font-mono text-slate-800 mt-1">
                  #{expense.id}
                </p>
              </div>
              <div>
                <p className="text-[11px] uppercase font-bold tracking-wider text-slate-400">
                  Market
                </p>
                <p className="text-sm font-bold text-slate-800 mt-1">
                  {expense.market || "—"}
                </p>
              </div>
              <div>
                <p className="text-[11px] uppercase font-bold tracking-wider text-slate-400">
                  Store
                </p>
                <p className="text-sm font-bold text-slate-800 mt-1">
                  {expense.store || "—"}
                </p>
              </div>
              <div>
                <p className="text-[11px] uppercase font-bold tracking-wider text-slate-400">
                  Manager
                </p>
                <p className="text-sm font-bold text-slate-800 mt-1">
                  {managerName}
                </p>
              </div>
              <div>
                <p className="text-[11px] uppercase font-bold tracking-wider text-slate-400">
                  Submitted By
                </p>
                <p className="text-sm font-bold text-slate-800 mt-1">
                  {submittedBy}
                </p>
              </div>
            </div>
          </div>

          <div className="bg-white rounded-2xl border border-slate-200 shadow-sm p-6">
            <h2 className="text-xs uppercase font-extrabold tracking-wider text-slate-500 mb-3">
              Comment / Notes
            </h2>
            {commentText ? (
              <p className="text-sm text-slate-700 leading-relaxed whitespace-pre-wrap bg-slate-50 rounded-xl p-4 border border-slate-100">
                {commentText}
              </p>
            ) : (
              <p className="text-sm text-slate-400 italic">No comment added.</p>
            )}
          </div>

          <div
            className={`rounded-2xl border shadow-sm p-6 ${
              status === "rejected"
                ? "bg-rose-50/50 border-rose-200"
                : status === "approved" && reasonText
                  ? "bg-emerald-50/40 border-emerald-200"
                  : "bg-white border-slate-200"
            }`}
          >
            <h2
              className={`text-xs uppercase font-extrabold tracking-wider mb-3 ${
                status === "rejected"
                  ? "text-rose-700"
                  : status === "approved" && reasonText
                    ? "text-emerald-700"
                    : "text-slate-500"
              }`}
            >
              {status === "rejected"
                ? "Rejection Reason"
                : status === "approved"
                  ? "Approval Note / Reason"
                  : "Decision Note"}
            </h2>
            {reasonText ? (
              <p className="text-sm text-slate-800 leading-relaxed whitespace-pre-wrap bg-white/80 rounded-xl p-4 border border-slate-200/70">
                {reasonText}
              </p>
            ) : (
              <p className="text-sm text-slate-400 italic">
                No decision note recorded.
              </p>
            )}
          </div>
        </div>

        {/* Right Column: Receipt Viewer */}
        <div className="lg:col-span-5">
          <div className="bg-white rounded-2xl border border-slate-200 shadow-sm overflow-hidden sticky top-6">
            <div className="px-5 py-4 border-b border-slate-100 bg-slate-50 flex items-center justify-between">
              <h2 className="text-xs uppercase font-extrabold tracking-wider text-slate-600">
                Receipt Attachment
              </h2>
              {fileType !== "none" && (
                <div className="flex items-center gap-2">
                  {fileType === "image" && !imgLoadError && (
                    <button
                      type="button"
                      onClick={() => setIsLightboxOpen(true)}
                      className="px-2.5 py-1 rounded-md bg-white border border-slate-200 text-slate-600 hover:text-indigo-600 text-xs font-semibold"
                    >
                      Zoom
                    </button>
                  )}
                  <a
                    href={receiptUrl}
                    target="_blank"
                    rel="noopener noreferrer"
                    className="px-2.5 py-1 rounded-md bg-white border border-slate-200 text-slate-600 hover:text-indigo-600 text-xs font-semibold"
                  >
                    Open
                  </a>
                </div>
              )}
            </div>

            <div className="p-5">
              {fileType === "none" ? (
                <div className="rounded-xl border-2 border-dashed border-slate-200 bg-slate-50 py-14 px-6 text-center">
                  <p className="text-sm font-bold text-slate-600">
                    No Receipt Attached
                  </p>
                  <p className="text-xs text-slate-400 mt-1">
                    No receipt file was uploaded for this expense.
                  </p>
                  {!isAudited && (
                    <button
                      type="button"
                      onClick={() => setIsEditOpen(true)}
                      className="mt-4 px-4 py-2 rounded-lg bg-indigo-50 hover:bg-indigo-100 text-indigo-700 text-xs font-semibold transition-colors"
                    >
                      Upload Receipt
                    </button>
                  )}
                </div>
              ) : fileType === "image" && !imgLoadError ? (
                <div className="space-y-3">
                  <div
                    onClick={() => setIsLightboxOpen(true)}
                    className="group relative rounded-xl overflow-hidden border border-slate-200 bg-slate-100 cursor-zoom-in flex items-center justify-center min-h-[260px] max-h-[520px]"
                  >
                    <img
                      src={receiptUrl}
                      alt={`Receipt for Expense #${expense.id}`}
                      onError={() => setImgLoadError(true)}
                      className="w-full h-full max-h-[520px] object-contain transition-transform duration-200 group-hover:scale-[1.02]"
                    />
                  </div>
                  <a
                    href={receiptUrl}
                    download
                    target="_blank"
                    rel="noopener noreferrer"
                    className="w-full inline-flex items-center justify-center px-4 py-2.5 rounded-lg bg-slate-100 hover:bg-slate-200 text-slate-700 text-xs font-semibold transition-colors"
                  >
                    Download Receipt
                  </a>
                </div>
              ) : fileType === "pdf" ? (
                <div className="space-y-3">
                  <div className="rounded-xl overflow-hidden border border-slate-200 bg-slate-100 h-[460px]">
                    <iframe
                      src={receiptUrl}
                      title={`Receipt PDF for Expense #${expense.id}`}
                      className="w-full h-full"
                    />
                  </div>
                  <a
                    href={receiptUrl}
                    target="_blank"
                    rel="noopener noreferrer"
                    className="w-full inline-flex items-center justify-center px-4 py-2.5 rounded-lg bg-indigo-600 hover:bg-indigo-700 text-white text-xs font-semibold transition-colors"
                  >
                    Open / Download PDF
                  </a>
                </div>
              ) : (
                <div className="rounded-xl border border-slate-200 bg-slate-50 py-12 px-6 text-center">
                  <p className="text-sm font-bold text-slate-700">
                    Receipt File Attached
                  </p>
                  <p className="text-xs text-slate-500 mt-1 mb-4">
                    Preview isn&apos;t available for this file type. Open or
                    download it below.
                  </p>
                  <a
                    href={receiptUrl}
                    target="_blank"
                    rel="noopener noreferrer"
                    className="inline-flex items-center justify-center px-4 py-2.5 rounded-lg bg-indigo-600 hover:bg-indigo-700 text-white text-xs font-semibold transition-colors"
                  >
                    Open Receipt File
                  </a>
                </div>
              )}
            </div>
          </div>
        </div>
      </div>

      <EditExpenseModal
        isOpen={isEditOpen}
        onClose={() => setIsEditOpen(false)}
        expense={expense}
        onSave={handleUpdateExpense}
      />

      <DecisionModal
        isOpen={decisionModal.isOpen}
        mode={decisionModal.mode}
        initialReason={expense.reason || ""}
        onClose={() => setDecisionModal({ isOpen: false, mode: "approve" })}
        onConfirm={handleDecisionConfirm}
        isSubmitting={isActionSubmitting}
      />

      <BookClosedPopup
        isOpen={showClosedPopup}
        onClose={() => setShowClosedPopup(false)}
      />

      {isLightboxOpen && fileType === "image" && !imgLoadError && (
        <ImageLightbox
          src={receiptUrl}
          alt={`Receipt for Expense #${expense.id} — ${expense.store || "Store"}`}
          onClose={() => setIsLightboxOpen(false)}
        />
      )}
    </section>
  );
}
