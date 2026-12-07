// src/pages/PayrollDetailPage.jsx
import React, {
  useState,
  useEffect,
  useCallback,
  useMemo,
  useRef,
} from "react";
import { useParams, useNavigate, useLocation } from "react-router-dom";
import { useForm, FormProvider } from "react-hook-form";
import toast from "react-hot-toast";
import { useAuth } from "../context/AuthContext.jsx";
import { useGlobalState } from "../context/GlobalStateContext.jsx";
import api from "../services/api.js";
import { toISO, fmt2, num } from "../utils/utils.js";
import { calculatePayrollTotals } from "../utils/payrollCalculator.js";

import PayrollForm from "../components/PayrollForm.jsx";
import BookClosedPopup from "../components/BookClosedPopup.jsx";
import {
  IssuePayrollModal,
  MarkPaidModal,
  ModalShell,
  isBookClosedError,
  getErrorMessage,
} from "../components/PayrollActionModals.jsx";

const APPROVER_ROLES = new Set(["admin", "super_admin", "payroll_manager"]);
const PAYMENT_ROLES = new Set([
  "admin",
  "super_admin",
  "payroll_manager",
  "market_manager",
]);

const NUMERIC_EDIT_FIELDS = [
  "pay_rate",
  "pay_rate_hike",
  "salary",
  "salary_hike",
  "total_days_to_work",
  "working_days_1",
  "hours_worked_1",
  "working_days_2",
  "hours_worked_2",
  "hours_adjusted",
  "days_adjusted",
  "lop_count",
  "loans_advances",
  "reimbursements",
  "add_amount_by_mm",
];

function parseDatePeriod(dpStr) {
  if (!dpStr) return { start: "", end: "" };
  const toYMD = (part) => {
    const [d, m, y] = String(part || "")
      .trim()
      .split("-");
    return d && m && y ? `${y}-${m}-${d}` : "";
  };
  const [startRaw, endRaw] = String(dpStr).split(" to ");
  return { start: toYMD(startRaw), end: endRaw ? toYMD(endRaw) : "" };
}

function formatDatePeriod(start, end) {
  const toDMY = (iso) => {
    if (!iso) return "";
    const [y, m, d] = iso.split("-");
    return `${d}-${m}-${y}`;
  };
  if (start && end) return `${toDMY(start)} to ${toDMY(end)}`;
  return toDMY(start || end);
}

export default function PayrollDetailPage() {
  const { id } = useParams();
  const navigate = useNavigate();
  const location = useLocation();
  const { user } = useAuth();
  const { selectedMarket, markets, refreshPendingBadge } = useGlobalState();

  const initialFromRoute =
    location.state?.payroll && String(location.state.payroll.id) === String(id)
      ? location.state.payroll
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
  const [isIssueOpen, setIsIssueOpen] = useState(false);
  const [isPaidOpen, setIsPaidOpen] = useState(false);

  // Edit modal state
  const [isEditModalOpen, setIsEditModalOpen] = useState(false);
  const [editingRowData, setEditingRowData] = useState(null);
  const [editModalStores, setEditModalStores] = useState([]);

  const fetchSeqRef = useRef(0);

  const isSuperAdmin = user?.role === "super_admin";
  const isApprover = APPROVER_ROLES.has(user?.role);
  const canManagePayment = PAYMENT_ROLES.has(user?.role);

  const editMethods = useForm({
    values: editingRowData || {},
    mode: "onChange",
  });
  const {
    handleSubmit,
    watch,
    setValue,
    formState: { isSubmitting: isSavingEdit },
  } = editMethods;
  const editFormValues = watch();
  const editCalculations = useMemo(
    () => calculatePayrollTotals(editFormValues),
    [editFormValues],
  );

  const fetchPayroll = useCallback(async () => {
    if (!id) return;
    const seq = ++fetchSeqRef.current;
    setIsLoading(true);
    setError("");

    try {
      const response = await api.getPayrollById(id);
      if (seq !== fetchSeqRef.current) return;

      const data = response?.data || response;
      if (!data?.id) {
        setRecord(null);
        setError("We couldn't find this payroll record.");
      } else {
        setRecord(data);
      }
    } catch (err) {
      if (seq !== fetchSeqRef.current) return;
      console.error("Failed to fetch payroll detail:", err);
      setError(
        getErrorMessage(
          err,
          "Couldn't load this payroll record. Check your connection and try again.",
        ),
      );
    } finally {
      if (seq === fetchSeqRef.current) setIsLoading(false);
    }
  }, [id]);

  // Reset stale record when switching directly to another payroll ID
  useEffect(() => {
    setRecord((prev) =>
      prev && String(prev.id) === String(id) ? prev : initialFromRoute,
    );
    fetchPayroll();
    // eslint-disable-next-line react-hooks/exhaustive-deps
  }, [id, fetchPayroll]);

  // Load stores for Edit Modal
  useEffect(() => {
    let active = true;
    const targetMarketId = editingRowData?.market_id || selectedMarket;
    if (!isEditModalOpen || !targetMarketId) {
      setEditModalStores([]);
      return;
    }

    api
      .getStores(targetMarketId)
      .then((data) => {
        if (active) {
          setEditModalStores(Array.isArray(data) ? data : data?.data || []);
        }
      })
      .catch(() => {
        if (active) setEditModalStores([]);
      });

    return () => {
      active = false;
    };
  }, [isEditModalOpen, editingRowData?.market_id, selectedMarket]);

  useEffect(() => {
    if (
      !isEditModalOpen ||
      !editingRowData?.store_id ||
      !editModalStores.length
    ) {
      return;
    }
    const targetStoreId = Number(editingRowData.store_id);
    if (editModalStores.some((s) => Number(s.id) === targetStoreId)) {
      setValue("store_id", targetStoreId, { shouldValidate: true });
    }
  }, [isEditModalOpen, editModalStores, editingRowData?.store_id, setValue]);

  const handleCopyLink = async () => {
    try {
      await navigator.clipboard.writeText(window.location.href);
      toast.success("Link copied to clipboard.");
    } catch {
      toast.error("Couldn't copy link. Copy it from your browser address bar.");
    }
  };

  const openEditModal = () => {
    if (!record) return;
    const { start, end } = parseDatePeriod(record.date_period);
    const sanitized = { ...record };

    NUMERIC_EDIT_FIELDS.forEach((field) => {
      const val = record[field];
      if (val === null || val === undefined || val === "") {
        sanitized[field] = "";
      } else {
        const parsed = parseFloat(val);
        sanitized[field] = Number.isNaN(parsed) ? "" : parsed;
      }
    });

    setEditingRowData({
      ...sanitized,
      market_id: record.market_id ? Number(record.market_id) : "",
      store_id: record.store_id ? Number(record.store_id) : "",
      employee_id: record.employee_id ? Number(record.employee_id) : "",
      date: record.date ? String(record.date).split("T")[0] : "",
      date_period_start: start,
      date_period_end: end,
    });
    setIsEditModalOpen(true);
  };

  const onEditSubmit = async (data) => {
    const storeId = parseInt(data.store_id, 10);
    const employeeId = parseInt(data.employee_id, 10);
    if (!Number.isInteger(storeId) || !Number.isInteger(employeeId)) {
      toast.error("Select both a store and an employee before saving.");
      return;
    }

    const toastId = toast.loading("Saving changes...");
    try {
      const resolvedMarketId = editingRowData?.market_id || selectedMarket;
      await api.updatePayrollExpense(record.id, {
        ...data,
        market_id: resolvedMarketId ? Number(resolvedMarketId) : undefined,
        store_id: storeId,
        employee_id: employeeId,
        date_period: formatDatePeriod(
          data.date_period_start,
          data.date_period_end,
        ),
        amount: editCalculations.net_final_pay,
        ...editCalculations,
      });

      toast.success("Payroll record updated.", { id: toastId });
      setIsEditModalOpen(false);
      setEditingRowData(null);
      await fetchPayroll();
      refreshPendingBadge?.();
    } catch (err) {
      if (isBookClosedError(err)) {
        toast.dismiss(toastId);
        setIsEditModalOpen(false);
        setEditingRowData(null);
        setShowClosedPopup(true);
      } else {
        toast.error(
          getErrorMessage(err, "Couldn't save your changes. Please try again."),
          { id: toastId },
        );
      }
    }
  };

  const handleDecisionConfirm = async () => {
    if (!record || isSubmitting) return;
    const { type, reason } = decisionModal;
    const trimmedReason = reason.trim();

    if (type === "reject" && !trimmedReason) {
      toast.error("Add a brief reason before rejecting this payroll record.");
      return;
    }

    const targetMarket = record.market_id || selectedMarket;
    const labelMap = {
      approve: "Approving payroll...",
      reject: "Rejecting payroll...",
      delete: "Deleting record...",
    };
    const toastId = toast.loading(labelMap[type] || "Processing...");
    setIsSubmitting(true);

    try {
      if (type === "delete") {
        await api.deletePayrollExpense(record.id, record.date, targetMarket);
        toast.success("Payroll record deleted.", { id: toastId });
        refreshPendingBadge?.();
        navigate("/cashflow/payroll-history");
        return;
      }

      if (type === "approve") {
        await api.approvePayrollExpense(
          record.id,
          trimmedReason,
          record.date,
          targetMarket,
        );
      } else if (type === "reject") {
        await api.rejectPayrollExpense(
          record.id,
          trimmedReason,
          record.date,
          targetMarket,
        );
      }

      // Isolate audit call so a partial failure never misreports the primary decision
      try {
        await api.auditPayrollExpense(record.id, record.date, targetMarket);
        toast.success(
          type === "approve"
            ? "Payroll approved and audited."
            : "Payroll rejected and audited.",
          { id: toastId },
        );
      } catch (auditErr) {
        toast.error(
          `Payroll was ${type === "approve" ? "approved" : "rejected"}, but marking it audited failed. Click "Mark Audited" to finish.`,
          { id: toastId },
        );
      }

      setDecisionModal({ isOpen: false, type: null, reason: "" });
      await fetchPayroll();
      refreshPendingBadge?.();
    } catch (err) {
      if (isBookClosedError(err)) {
        toast.dismiss(toastId);
        setDecisionModal({ isOpen: false, type: null, reason: "" });
        setShowClosedPopup(true);
      } else {
        toast.error(
          getErrorMessage(
            err,
            "Couldn't complete this action. Please try again.",
          ),
          { id: toastId },
        );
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
      await api.auditPayrollExpense(record.id, record.date, targetMarket);
      toast.success("Marked as audited.", { id: toastId });
      await fetchPayroll();
      refreshPendingBadge?.();
    } catch (err) {
      if (isBookClosedError(err)) {
        toast.dismiss(toastId);
        setShowClosedPopup(true);
      } else {
        toast.error(
          getErrorMessage(err, "Couldn't mark this record as audited."),
          { id: toastId },
        );
      }
    } finally {
      setIsSubmitting(false);
    }
  };

  // Loading skeleton
  if (isLoading && !record) {
    return (
      <section className="p-4 sm:p-6 max-w-6xl mx-auto space-y-6">
        <div className="h-9 w-48 bg-slate-200 rounded-lg animate-pulse" />
        <div className="grid grid-cols-1 lg:grid-cols-12 gap-6">
          <div className="lg:col-span-7 space-y-6">
            <div className="h-52 bg-white rounded-2xl border border-slate-200 animate-pulse" />
            <div className="h-44 bg-white rounded-2xl border border-slate-200 animate-pulse" />
          </div>
          <div className="lg:col-span-5">
            <div className="h-[420px] bg-white rounded-2xl border border-slate-200 animate-pulse" />
          </div>
        </div>
      </section>
    );
  }

  // Error state
  if (error || !record) {
    return (
      <section className="p-4 sm:p-6 max-w-4xl mx-auto">
        <button
          type="button"
          onClick={() => navigate("/cashflow/payroll-history")}
          className="inline-flex items-center gap-2 text-sm font-semibold text-slate-600 hover:text-indigo-600 mb-6 transition-colors"
        >
          ← Back to Payroll History
        </button>

        <div className="bg-white rounded-2xl border border-slate-200 shadow-sm p-10 text-center">
          <h2 className="text-xl font-bold text-slate-800 mb-2">
            Couldn&apos;t open Payroll #{id}
          </h2>
          <p className="text-sm text-slate-500 mb-6">
            {error ||
              "This record may have been removed, or you may not have access to its market."}
          </p>
          <div className="flex items-center justify-center gap-3">
            <button
              type="button"
              onClick={() => navigate("/cashflow/payroll-history")}
              className="px-5 py-2.5 rounded-lg bg-slate-100 hover:bg-slate-200 text-slate-700 font-semibold text-sm transition-colors"
            >
              Back to History
            </button>
            <button
              type="button"
              onClick={fetchPayroll}
              className="px-5 py-2.5 rounded-lg bg-indigo-600 hover:bg-indigo-700 text-white font-semibold text-sm transition-colors"
            >
              Try Again
            </button>
          </div>
        </div>
      </section>
    );
  }

  const finalPay = num(record.net_final_pay ?? record.amount ?? 0);
  const lopCount = num(record.lop_count);
  const status = (record.status || "pending").toLowerCase();
  const isAudited = record.audit_status === "audited";
  const isPaid = record.payment_status === "paid";
  const isFinalizedPaid = isPaid && status === "approved";
  const isPendingVariance = isPaid && status === "pending";
  const hasRecordedMmAmount =
    isPaid ||
    (record.add_amount_by_mm !== null &&
      record.add_amount_by_mm !== undefined &&
      record.add_amount_by_mm !== "" &&
      num(record.add_amount_by_mm) !== 0);

  const canEditRow = isApprover && (!isPaid || isSuperAdmin);
  const canDeleteRow =
    isApprover &&
    !isPaid &&
    (!(status === "approved" || isAudited) || isSuperAdmin);

  const activeRate =
    record.pay_type === "salaried"
      ? num(record.salary_hike) > 0
        ? record.salary_hike
        : record.salary
      : num(record.pay_rate_hike) > 0
        ? record.pay_rate_hike
        : record.pay_rate;

  const statusBadgeClass =
    status === "approved"
      ? "bg-emerald-100 text-emerald-700 border-emerald-200"
      : status === "rejected"
        ? "bg-rose-100 text-rose-700 border-rose-200"
        : "bg-amber-100 text-amber-700 border-amber-200";

  const auditBadgeClass = isAudited
    ? "bg-blue-100 text-blue-700 border-blue-200"
    : "bg-slate-100 text-slate-600 border-slate-200";

  const paymentBadgeClass = isPaid
    ? "bg-emerald-100 text-emerald-700 border-emerald-200"
    : "bg-amber-100 text-amber-700 border-amber-200";

  const editMarketDisplay =
    editingRowData?.market ||
    (markets || []).find(
      (m) => String(m.id) === String(editingRowData?.market_id),
    )?.name ||
    record.market ||
    "All Markets";

  return (
    <section className="p-4 sm:p-6 max-w-6xl mx-auto space-y-6">
      {/* Top Navigation & Actions */}
      <div className="flex flex-col sm:flex-row sm:items-center justify-between gap-4">
        <div className="flex items-start sm:items-center gap-3">
          <button
            type="button"
            onClick={() => navigate("/cashflow/payroll-history")}
            className="inline-flex items-center gap-1.5 px-3.5 py-2 rounded-lg bg-white border border-slate-200 text-slate-700 hover:bg-slate-50 text-xs font-semibold shadow-sm transition-colors shrink-0"
          >
            ← Back
          </button>

          <div>
            <div className="flex items-center gap-2 flex-wrap">
              <h1 className="text-lg sm:text-xl font-extrabold text-slate-900">
                Payroll #{record.id}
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
              <span
                className={`inline-flex px-2.5 py-0.5 rounded-full text-[11px] font-bold uppercase tracking-wider border ${paymentBadgeClass}`}
              >
                {isPaid ? "Paid" : "Unpaid"}
              </span>
            </div>
            <p className="text-xs text-slate-500 font-medium mt-0.5">
              {record.employee_name || "Unknown Employee"} &bull;{" "}
              {record.store || "No Store"} &bull; {record.market || "No Market"}{" "}
              &bull; {toISO(record.date)}
            </p>
          </div>
        </div>

        <div className="flex flex-wrap items-center gap-2">
          <button
            type="button"
            onClick={handleCopyLink}
            className="px-3 py-2 rounded-lg bg-white border border-slate-200 text-slate-600 hover:bg-slate-50 hover:text-indigo-600 text-xs font-semibold shadow-sm transition-colors"
          >
            Copy Link
          </button>

          {canEditRow && (
            <button
              type="button"
              onClick={openEditModal}
              disabled={isSubmitting}
              className="px-3.5 py-2 rounded-lg bg-white border border-slate-300 text-slate-700 hover:bg-slate-50 text-xs font-semibold shadow-sm transition-colors disabled:opacity-50"
            >
              Edit Payroll
            </button>
          )}

          {canManagePayment && (!isFinalizedPaid || isSuperAdmin) && (
            <button
              type="button"
              onClick={() => setIsIssueOpen(true)}
              disabled={isSubmitting}
              className="px-3.5 py-2 rounded-lg bg-amber-500 hover:bg-amber-600 text-white text-xs font-semibold shadow-sm transition-colors disabled:opacity-50"
            >
              Report Issue
            </button>
          )}

          {canManagePayment && status === "approved" && !isPaid && (
            <button
              type="button"
              onClick={() => setIsPaidOpen(true)}
              disabled={isSubmitting}
              className="px-3.5 py-2 rounded-lg bg-sky-600 hover:bg-sky-700 text-white text-xs font-semibold shadow-sm transition-colors disabled:opacity-50"
            >
              Mark Paid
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
              className="px-3.5 py-2 rounded-lg bg-emerald-600 hover:bg-emerald-700 text-white text-xs font-semibold shadow-sm transition-colors disabled:opacity-50"
            >
              Approve &amp; Audit
            </button>
          )}

          {isApprover && status !== "rejected" && !isFinalizedPaid && (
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
              className="px-3.5 py-2 rounded-lg bg-rose-600 hover:bg-rose-700 text-white text-xs font-semibold shadow-sm transition-colors disabled:opacity-50"
            >
              Reject &amp; Audit
            </button>
          )}

          {isApprover && !isAudited && (
            <button
              type="button"
              onClick={handleAuditOnly}
              disabled={isSubmitting}
              className="px-3.5 py-2 rounded-lg bg-indigo-600 hover:bg-indigo-700 text-white text-xs font-semibold shadow-sm transition-colors disabled:opacity-50"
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
              className="px-3 py-2 rounded-lg bg-slate-700 hover:bg-rose-700 text-white text-xs font-semibold shadow-sm transition-colors disabled:opacity-50"
            >
              Delete
            </button>
          )}
        </div>
      </div>

      {/* Banners */}
      {isPendingVariance && (
        <div className="px-4 py-3.5 rounded-xl bg-amber-50 border border-amber-300 text-amber-900 text-xs leading-relaxed">
          <strong>Payment Variance Needs Review:</strong> Calculated Final Pay
          was <strong className="font-mono">${fmt2(finalPay)}</strong>, while
          the Market Manager recorded{" "}
          <strong className="font-mono">
            ${fmt2(record.add_amount_by_mm)}
          </strong>
          . Review the payment note below and choose{" "}
          <strong>Approve &amp; Audit</strong> to finalize or{" "}
          <strong>Reject &amp; Audit</strong> to send it back.
        </div>
      )}

      {isFinalizedPaid && (
        <div className="px-4 py-3 rounded-xl bg-emerald-50 border border-emerald-200 text-emerald-800 text-xs font-medium">
          This payroll record is finalized and marked as <strong>Paid</strong>
          {hasRecordedMmAmount
            ? ` ($${fmt2(record.add_amount_by_mm)} recorded by Market Manager)`
            : ""}
          . Rejections and deletions are locked
          {!isSuperAdmin ? ", and edits require Super Admin access." : "."}
        </div>
      )}

      {/* Main Content */}
      <div className="grid grid-cols-1 lg:grid-cols-12 gap-6 items-start">
        {/* Left Column */}
        <div className="lg:col-span-7 space-y-6">
          <div className="bg-white rounded-2xl border border-slate-200 shadow-sm overflow-hidden">
            <div className="px-6 py-5 bg-gradient-to-r from-slate-900 to-indigo-950 text-white flex flex-col sm:flex-row sm:items-center justify-between gap-4">
              <div>
                <p className="text-[11px] uppercase tracking-widest text-indigo-200 font-bold">
                  Net Final Pay
                </p>
                <p
                  className={`text-3xl sm:text-4xl font-extrabold font-mono mt-1 ${
                    finalPay < 0 ? "text-rose-300" : "text-white"
                  }`}
                >
                  ${fmt2(finalPay)}
                </p>
              </div>
              <div className="sm:text-right">
                <p className="text-[11px] uppercase tracking-widest text-indigo-200 font-bold">
                  Pay Period
                </p>
                <span className="inline-block mt-1 px-3 py-1 rounded-lg bg-white/15 text-white text-sm font-bold">
                  {record.date_period || toISO(record.date)}
                </span>
              </div>
            </div>

            {/* Lifecycle Stepper */}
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
                      {record.submitted_by_name || record.username || "—"}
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
                        ? record.audited_by_name?.split(" ")[0] || "Audited"
                        : "Pending"}
                    </p>
                  </div>
                </div>
              </div>
            </div>

            {/* Metadata Grid */}
            <div className="p-6 grid grid-cols-1 sm:grid-cols-2 gap-x-6 gap-y-4">
              <div>
                <p className="text-[11px] uppercase font-bold text-slate-400">
                  Employee
                </p>
                <p className="text-sm font-bold text-slate-800 mt-0.5">
                  {record.employee_name || "—"}
                </p>
                <p className="text-xs font-mono text-slate-400">
                  NTID: {record.employee_ntid || "—"}
                  {record.employee_code
                    ? ` • Code: ${record.employee_code}`
                    : ""}
                </p>
              </div>

              <div>
                <p className="text-[11px] uppercase font-bold text-slate-400">
                  Market / Store
                </p>
                <p className="text-sm font-bold text-slate-800 mt-0.5">
                  {record.store || "—"}
                </p>
                <p className="text-xs text-slate-500">{record.market || "—"}</p>
              </div>

              <div>
                <p className="text-[11px] uppercase font-bold text-slate-400">
                  Pay Type &amp; Rate
                </p>
                <p className="text-sm font-bold text-slate-800 capitalize mt-0.5">
                  {record.pay_type || "—"} —{" "}
                  <span className="font-mono text-indigo-700">
                    ${fmt2(activeRate)}
                  </span>
                </p>
              </div>

              <div>
                <p className="text-[11px] uppercase font-bold text-slate-400">
                  Payroll Date
                </p>
                <p className="text-sm font-bold text-slate-800 mt-0.5">
                  {toISO(record.date)}
                </p>
              </div>
            </div>
          </div>

          {/* Notes */}
          <div className="bg-white rounded-2xl border border-slate-200 shadow-sm p-6">
            <h2 className="text-xs uppercase font-extrabold tracking-wider text-slate-500 mb-3">
              Notes &amp; Employee Status
            </h2>
            {record.employee_stats &&
              record.employee_stats !== "None (Default)" &&
              record.employee_stats !== "Standard (Default)" && (
                <span className="inline-block mb-3 px-2.5 py-1 rounded-md bg-indigo-50 text-indigo-700 text-xs font-bold">
                  {record.employee_stats}
                </span>
              )}
            {record.notes ? (
              <p className="text-sm text-slate-700 leading-relaxed whitespace-pre-wrap bg-slate-50 rounded-xl p-4 border border-slate-100">
                {record.notes}
              </p>
            ) : (
              <p className="text-sm text-slate-400 italic">No notes added.</p>
            )}
          </div>

          {/* Approval / Rejection Reason */}
          <div
            className={`rounded-2xl border shadow-sm p-6 ${
              status === "rejected"
                ? "bg-rose-50/50 border-rose-200"
                : "bg-white border-slate-200"
            }`}
          >
            <h2
              className={`text-xs uppercase font-extrabold tracking-wider mb-3 ${
                status === "rejected" ? "text-rose-700" : "text-slate-500"
              }`}
            >
              {status === "rejected"
                ? "Rejection Reason"
                : "Approval Note / Reason"}
            </h2>
            {record.reason ? (
              <p className="text-sm text-slate-800 whitespace-pre-wrap bg-white/80 rounded-xl p-4 border border-slate-200/70">
                {record.reason}
              </p>
            ) : (
              <p className="text-sm text-slate-400 italic">
                No decision note recorded.
              </p>
            )}
          </div>
        </div>

        {/* Right Column */}
        <div className="lg:col-span-5 space-y-6">
          {/* Time & Attendance */}
          <div className="bg-white rounded-2xl border border-slate-200 shadow-sm overflow-hidden">
            <div className="px-5 py-3.5 border-b border-slate-100 bg-slate-50">
              <h2 className="text-xs uppercase font-extrabold tracking-wider text-slate-600">
                Time &amp; Attendance
              </h2>
            </div>
            <div className="p-5 space-y-3 text-xs">
              <div className="grid grid-cols-2 gap-3">
                <div className="p-3 rounded-xl bg-fuchsia-50/60 border border-fuchsia-100">
                  <p className="text-[10px] font-extrabold text-fuchsia-800 uppercase">
                    Week 1
                  </p>
                  <p className="font-mono font-bold text-slate-800 mt-1">
                    {fmt2(record.working_days_1)} days &bull;{" "}
                    {fmt2(record.hours_worked_1)} hrs
                  </p>
                </div>
                <div className="p-3 rounded-xl bg-orange-50/60 border border-orange-100">
                  <p className="text-[10px] font-extrabold text-orange-800 uppercase">
                    Week 2
                  </p>
                  <p className="font-mono font-bold text-slate-800 mt-1">
                    {fmt2(record.working_days_2)} days &bull;{" "}
                    {fmt2(record.hours_worked_2)} hrs
                  </p>
                </div>
              </div>

              <div className="p-3 rounded-xl bg-amber-50/60 border border-amber-100 flex items-center justify-between">
                <div>
                  <p className="text-[10px] font-extrabold text-amber-800 uppercase">
                    Adjustments
                  </p>
                  <p className="font-mono text-slate-700 mt-0.5">
                    {fmt2(record.days_adjusted)}d /{" "}
                    {fmt2(record.hours_adjusted)}h
                  </p>
                </div>
                <div className="text-right">
                  <p className="text-[10px] font-extrabold text-amber-800 uppercase">
                    Total Worked
                  </p>
                  <p className="font-mono font-extrabold text-slate-900 mt-0.5">
                    {fmt2(record.total_days_worked)}d &bull;{" "}
                    {fmt2(record.total_hours)}h
                  </p>
                </div>
              </div>
            </div>
          </div>

          {/* Pay Breakdown */}
          <div className="bg-white rounded-2xl border border-slate-200 shadow-sm overflow-hidden">
            <div className="px-5 py-3.5 border-b border-slate-100 bg-slate-50">
              <h2 className="text-xs uppercase font-extrabold tracking-wider text-slate-600">
                Pay Breakdown
              </h2>
            </div>
            <div className="p-5 space-y-2.5 text-sm">
              <div className="flex justify-between">
                <span className="text-slate-500">Gross Pay</span>
                <span className="font-mono font-bold text-slate-800">
                  ${fmt2(record.gross_pay)}
                </span>
              </div>
              <div className="flex justify-between text-emerald-700">
                <span>Credits (+)</span>
                <span className="font-mono font-bold">
                  +${fmt2(record.credits)}
                </span>
              </div>
              <div className="flex justify-between text-emerald-700">
                <span>Reimbursements (+)</span>
                <span className="font-mono font-bold">
                  +${fmt2(record.reimbursements)}
                </span>
              </div>
              <div
                className={`flex justify-between ${
                  lopCount > 0
                    ? "text-emerald-700"
                    : lopCount < 0
                      ? "text-rose-700"
                      : "text-slate-500"
                }`}
              >
                <span>LOP Days</span>
                <span className="font-mono font-bold">
                  {lopCount > 0 ? `+${fmt2(lopCount)}` : fmt2(lopCount)} days
                </span>
              </div>
              <div className="flex justify-between text-rose-700">
                <span>Deductions (−)</span>
                <span className="font-mono font-bold">
                  −${fmt2(record.deductions)}
                </span>
              </div>
              <div className="flex justify-between text-rose-700">
                <span>Loans / Advances (−)</span>
                <span className="font-mono font-bold">
                  −${fmt2(record.loans_advances)}
                </span>
              </div>

              <div className="border-t border-slate-200 pt-3 mt-3 flex justify-between">
                <span className="font-bold text-slate-700">Net Pay</span>
                <span className="font-mono font-bold text-indigo-700">
                  ${fmt2(record.net_pay)}
                </span>
              </div>
              <div className="flex justify-between bg-indigo-50 p-3 rounded-xl border border-indigo-100">
                <span className="font-extrabold text-indigo-950">
                  Net Final Pay
                </span>
                <span className="font-mono font-extrabold text-indigo-900 text-base">
                  ${fmt2(finalPay)}
                </span>
              </div>
            </div>
          </div>

          {/* Payment by Market Manager */}
          <div className="bg-white rounded-2xl border border-slate-200 shadow-sm overflow-hidden">
            <div className="px-5 py-3.5 border-b border-slate-100 bg-sky-50/60 flex items-center justify-between">
              <h2 className="text-xs uppercase font-extrabold tracking-wider text-sky-900">
                Payment by Market Manager
              </h2>
              <span
                className={`px-2 py-0.5 rounded text-[10px] font-bold uppercase border ${paymentBadgeClass}`}
              >
                {isPaid ? "Paid" : "Pending"}
              </span>
            </div>
            <div className="p-5 space-y-2 text-sm">
              <div className="flex justify-between">
                <span className="text-slate-500">Recorded Paid Amount</span>
                <span className="font-mono font-extrabold text-sky-900">
                  {hasRecordedMmAmount
                    ? `$${fmt2(record.add_amount_by_mm)}`
                    : "—"}
                </span>
              </div>
              {record.reason_for_add_amount && (
                <div className="pt-2">
                  <p className="text-[11px] uppercase font-bold text-slate-400 mb-1">
                    Payment Note
                  </p>
                  <p className="text-xs text-slate-700 bg-slate-50 p-3 rounded-lg border border-slate-100">
                    {record.reason_for_add_amount}
                  </p>
                </div>
              )}
            </div>
          </div>
        </div>
      </div>

      {/* Approve / Reject / Delete Modal */}
      <ModalShell
        isOpen={decisionModal.isOpen}
        onClose={() =>
          setDecisionModal({ isOpen: false, type: null, reason: "" })
        }
        disabled={isSubmitting}
      >
        <h3
          className={`text-lg font-bold mb-2 capitalize ${
            decisionModal.type === "approve"
              ? "text-emerald-700"
              : "text-rose-700"
          }`}
        >
          {decisionModal.type === "delete"
            ? "Delete Payroll Record"
            : `${decisionModal.type} & Audit Payroll`}
        </h3>

        {decisionModal.type === "delete" ? (
          <p className="text-sm text-slate-600 mb-5">
            Permanently delete payroll record <strong>#{record.id}</strong> for{" "}
            <strong>{record.employee_name}</strong>? This action can&apos;t be
            undone.
          </p>
        ) : (
          <>
            <p className="text-xs text-slate-500 mb-3">
              Add a note or reason (
              {decisionModal.type === "reject" ? (
                <span className="text-rose-600 font-semibold">Required</span>
              ) : (
                "Optional"
              )}
              ).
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
                  ? "Explain why this payroll entry is being rejected..."
                  : "Optional approval note..."
              }
              className="w-full border border-slate-300 rounded-lg p-3 text-sm focus:ring-2 focus:ring-indigo-500 outline-none mb-4 resize-none"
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
      </ModalShell>

      {/* Shared Issue & Payment Modals */}
      <IssuePayrollModal
        row={isIssueOpen ? record : null}
        selectedMarket={selectedMarket}
        onClose={() => setIsIssueOpen(false)}
        onSuccess={() => {
          fetchPayroll();
          refreshPendingBadge?.();
        }}
        onBookClosed={() => setShowClosedPopup(true)}
      />

      <MarkPaidModal
        row={isPaidOpen ? record : null}
        selectedMarket={selectedMarket}
        onClose={() => setIsPaidOpen(false)}
        onSuccess={() => {
          fetchPayroll();
          refreshPendingBadge?.();
        }}
        onBookClosed={() => setShowClosedPopup(true)}
      />

      {/* Edit Payroll Modal */}
      {isEditModalOpen && (
        <div
          role="dialog"
          aria-modal="true"
          className="fixed inset-0 z-50 flex items-center justify-center bg-slate-900/60 backdrop-blur-sm p-4 overflow-y-auto"
        >
          <div className="bg-white rounded-xl shadow-2xl w-full max-w-5xl my-auto relative">
            <button
              type="button"
              aria-label="Close edit modal"
              disabled={isSavingEdit}
              onClick={() => {
                setIsEditModalOpen(false);
                setEditingRowData(null);
              }}
              className="absolute top-4 right-4 text-slate-400 hover:text-slate-600 hover:bg-slate-100 p-2 rounded-full z-10 disabled:opacity-50"
            >
              ✕
            </button>
            <div className="max-h-[85vh] overflow-y-auto p-1">
              <FormProvider {...editMethods}>
                <form onSubmit={handleSubmit(onEditSubmit)}>
                  <PayrollForm
                    calculations={editCalculations}
                    availableStores={editModalStores}
                    market={editMarketDisplay}
                    isSaving={isSavingEdit}
                  />
                </form>
              </FormProvider>
            </div>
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
