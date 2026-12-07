// src/pages/CommissionDetailPage.jsx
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
import {
  calculateCommissionTotals,
  packCommissionMetrics,
  unpackCommissionMetrics,
  METRO_AUTO_KEYS,
} from "../utils/commissionCalculator.js";
import CommissionForm from "../components/CommissionForm.jsx";
import BookClosedPopup from "../components/BookClosedPopup.jsx";
import {
  IssueCommissionModal,
  MarkCommissionPaidModal,
  ModalShell,
  isBookClosedError,
  getCommissionErrorMessage,
} from "../components/CommissionActionModals.jsx";

const APPROVER_ROLES = new Set([
  "admin",
  "super_admin",
  "expense_commission_manager",
]);
const PAYMENT_ROLES = new Set([
  "admin",
  "super_admin",
  "expense_commission_manager",
  "market_manager",
]);

function formatMetricValue(val, type) {
  if (val === null || val === undefined || val === "") return "—";
  if (type === "currency") return `$${fmt2(val)}`;
  if (type === "number") return String(num(val));
  return String(val);
}

function parseDatePeriod(dpStr) {
  if (!dpStr || !dpStr.includes(" to ")) return { start: "", end: "" };
  const toYMD = (p) => {
    const [d, m, y] = String(p || "")
      .trim()
      .split("-");
    return d && m && y
      ? `${y}-${m.padStart(2, "0")}-${d.padStart(2, "0")}`
      : "";
  };
  const [startRaw, endRaw] = dpStr.split(" to ");
  return { start: toYMD(startRaw), end: toYMD(endRaw) };
}

function formatDatePeriod(start, end) {
  const toDMY = (iso) => {
    if (!iso) return "";
    const [y, m, d] = iso.split("-");
    return `${d}-${m}-${y}`;
  };
  return start && end ? `${toDMY(start)} to ${toDMY(end)}` : "";
}

export default function CommissionDetailPage() {
  const { id } = useParams();
  const navigate = useNavigate();
  const location = useLocation();
  const { user } = useAuth();
  const { selectedMarket, markets, refreshPendingBadge } = useGlobalState();

  const initialFromRoute =
    location.state?.commission &&
    String(location.state.commission.id) === String(id)
      ? location.state.commission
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

  const [isEditModalOpen, setIsEditModalOpen] = useState(false);
  const [editingRowData, setEditingRowData] = useState(null);
  const [editModalStores, setEditModalStores] = useState([]);

  const fetchSeqRef = useRef(0);

  const isSuperAdmin = user?.role === "super_admin";
  const isApprover = APPROVER_ROLES.has(user?.role);
  const canManagePayment = PAYMENT_ROLES.has(user?.role);

  const recordConfig = useMemo(
    () => ({
      id: record?.config_id || null,
      name: record?.config_name || "Standard Commission Plan",
      calculator_key: record?.calculator_key || "metro_telecom_v1",
      schema_json: record?.config_schema || {},
    }),
    [record],
  );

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
    () =>
      calculateCommissionTotals(
        editFormValues,
        recordConfig.calculator_key,
        recordConfig.schema_json,
      ),
    [editFormValues, recordConfig],
  );

  const fetchCommission = useCallback(async () => {
    if (!id) return;
    const seq = ++fetchSeqRef.current;
    setIsLoading(true);
    setError("");
    try {
      const response = await api.getCommissionById(id);
      if (seq !== fetchSeqRef.current) return;

      const data = response?.data || response;
      if (!data?.id) {
        setRecord(null);
        setError("We couldn't find this commission record.");
      } else {
        setRecord(data);
      }
    } catch (err) {
      if (seq !== fetchSeqRef.current) return;
      console.error("Failed to fetch commission detail:", err);
      setError(
        getCommissionErrorMessage(
          err,
          "Couldn't load this commission record. Check your connection and try again.",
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
    fetchCommission();
    // eslint-disable-next-line react-hooks/exhaustive-deps
  }, [id, fetchCommission]);

  // Close Edit Modal on Escape when not actively saving
  useEffect(() => {
    if (!isEditModalOpen) return;
    const onKeyDown = (e) => {
      if (e.key === "Escape" && !isSavingEdit) {
        setIsEditModalOpen(false);
        setEditingRowData(null);
      }
    };
    window.addEventListener("keydown", onKeyDown);
    return () => window.removeEventListener("keydown", onKeyDown);
  }, [isEditModalOpen, isSavingEdit]);

  // Load stores for Edit Modal (CommissionForm loads market employees directly)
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
    const flatMetrics = unpackCommissionMetrics(record);

    setEditingRowData({
      ...flatMetrics,
      id: record.id,
      market_id: record.market_id ? Number(record.market_id) : "",
      market: record.market,
      store_id: record.store_id ? Number(record.store_id) : "",
      store_name: record.store,
      employee_id: record.employee_id ? Number(record.employee_id) : "",
      employee_name: record.employee_name,
      date: record.date ? String(record.date).split("T")[0] : "",
      date_period: record.date_period || "",
      date_period_start: start,
      date_period_end: end,
      entry_reason: record.entry_reason || "",
      notes: record.notes || "",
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

    const rawMarketId =
      editingRowData?.market_id ||
      record.market_id ||
      (selectedMarket !== "all" ? selectedMarket : null);
    const parsedMarketId = Number(rawMarketId);

    const toastId = toast.loading("Saving changes...");
    try {
      const datePeriod =
        formatDatePeriod(data.date_period_start, data.date_period_end) ||
        data.date_period ||
        "";

      const packedMetrics = packCommissionMetrics(
        data,
        recordConfig,
        editCalculations,
      );

      await api.updateCommission(record.id, {
        date: data.date,
        date_period: datePeriod,
        market_id: Number.isFinite(parsedMarketId) ? parsedMarketId : undefined,
        store_id: storeId,
        employee_id: employeeId,
        config_id: recordConfig.id,
        metrics: packedMetrics,
        total_commission: editCalculations.total_commission,
        final_commission: editCalculations.final_commission,
        entry_reason: (data.entry_reason || "").trim(),
        notes: (data.notes || "").trim(),
      });

      toast.success("Commission record updated.", { id: toastId });
      setIsEditModalOpen(false);
      setEditingRowData(null);
      await fetchCommission();
      refreshPendingBadge?.();
    } catch (err) {
      if (isBookClosedError(err)) {
        toast.dismiss(toastId);
        setIsEditModalOpen(false);
        setEditingRowData(null);
        setShowClosedPopup(true);
      } else {
        toast.error(
          getCommissionErrorMessage(err, "Couldn't save your changes."),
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
      toast.error("Add a reason before rejecting this commission.");
      return;
    }

    const targetMarket = record.market_id || selectedMarket;
    const toastId = toast.loading(
      type === "delete"
        ? "Deleting record..."
        : type === "approve"
          ? "Approving commission..."
          : "Rejecting commission...",
    );

    setIsSubmitting(true);
    try {
      if (type === "delete") {
        await api.deleteCommission(record.id, record.date, targetMarket);
        toast.success("Commission record deleted.", { id: toastId });
        refreshPendingBadge?.();
        navigate("/cashflow/commission-history");
        return;
      }

      if (type === "approve") {
        await api.approveCommission(
          record.id,
          trimmedReason,
          record.date,
          targetMarket,
        );
      } else if (type === "reject") {
        await api.rejectCommission(
          record.id,
          trimmedReason,
          record.date,
          targetMarket,
        );
      }

      try {
        await api.auditCommission(record.id, record.date, targetMarket);
        toast.success(
          type === "approve"
            ? "Commission approved and audited."
            : "Commission rejected and audited.",
          { id: toastId },
        );
      } catch {
        toast.error(
          `Commission was ${type === "approve" ? "approved" : "rejected"}, but marking it audited failed. Click "Mark Audited" to finish.`,
          { id: toastId },
        );
      }

      setDecisionModal({ isOpen: false, type: null, reason: "" });
      await fetchCommission();
      refreshPendingBadge?.();
    } catch (err) {
      if (isBookClosedError(err)) {
        toast.dismiss(toastId);
        setDecisionModal({ isOpen: false, type: null, reason: "" });
        setShowClosedPopup(true);
      } else {
        toast.error(
          getCommissionErrorMessage(err, "Couldn't complete this action."),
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
      await api.auditCommission(record.id, record.date, targetMarket);
      toast.success("Marked as audited.", { id: toastId });
      await fetchCommission();
      refreshPendingBadge?.();
    } catch (err) {
      if (isBookClosedError(err)) {
        toast.dismiss(toastId);
        setShowClosedPopup(true);
      } else {
        toast.error(
          getCommissionErrorMessage(
            err,
            "Couldn't mark this record as audited.",
          ),
          { id: toastId },
        );
      }
    } finally {
      setIsSubmitting(false);
    }
  };

  if (isLoading && !record) {
    return (
      <section className="p-4 sm:p-6 max-w-6xl mx-auto space-y-6">
        <div className="h-9 w-48 bg-slate-200 rounded-lg animate-pulse" />
        <div className="grid grid-cols-1 lg:grid-cols-12 gap-6">
          <div className="lg:col-span-8 space-y-6">
            <div className="h-52 bg-white rounded-2xl border border-slate-200 animate-pulse" />
            <div className="h-64 bg-white rounded-2xl border border-slate-200 animate-pulse" />
          </div>
          <div className="lg:col-span-4">
            <div className="h-80 bg-white rounded-2xl border border-slate-200 animate-pulse" />
          </div>
        </div>
      </section>
    );
  }

  if (error || !record) {
    return (
      <section className="p-4 sm:p-6 max-w-4xl mx-auto">
        <button
          type="button"
          onClick={() => navigate("/cashflow/commission-history")}
          className="text-sm font-semibold text-slate-600 hover:text-indigo-600 mb-6"
        >
          ← Back to Commission History
        </button>
        <div className="bg-white rounded-2xl border border-slate-200 p-10 text-center">
          <h2 className="text-xl font-bold text-slate-800 mb-2">
            Couldn&apos;t open Commission #{id}
          </h2>
          <p className="text-sm text-slate-500 mb-6">
            {error ||
              "This record may have been removed or you don't have access."}
          </p>
          <div className="flex justify-center gap-3">
            <button
              type="button"
              onClick={() => navigate("/cashflow/commission-history")}
              className="px-5 py-2.5 rounded-lg bg-slate-100 hover:bg-slate-200 text-slate-700 font-semibold text-sm"
            >
              Back to History
            </button>
            <button
              type="button"
              onClick={fetchCommission}
              className="px-5 py-2.5 rounded-lg bg-indigo-600 hover:bg-indigo-700 text-white font-semibold text-sm"
            >
              Try Again
            </button>
          </div>
        </div>
      </section>
    );
  }

  const finalComm = num(record.final_commission || 0);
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

  const statusBadgeClass =
    status === "approved"
      ? "bg-emerald-100 text-emerald-700 border-emerald-200"
      : status === "rejected"
        ? "bg-rose-100 text-rose-700 border-rose-200"
        : "bg-amber-100 text-amber-800 border-amber-200";

  const auditBadgeClass = isAudited
    ? "bg-blue-100 text-blue-700 border-blue-200"
    : "bg-slate-100 text-slate-600 border-slate-200";

  const paymentBadgeClass = isPaid
    ? "bg-emerald-100 text-emerald-700 border-emerald-200"
    : "bg-amber-100 text-amber-800 border-amber-200";

  const editMarketDisplay =
    editingRowData?.market ||
    (markets || []).find(
      (m) => String(m.id) === String(editingRowData?.market_id),
    )?.name ||
    record.market ||
    "All Markets";

  const allMetrics = {
    ...(record.metrics?.inputs || {}),
    ...(record.metrics?.breakdown || {}),
  };
  const schemaSections = record.config_schema?.sections || [];

  return (
    <section className="p-4 sm:p-6 max-w-6xl mx-auto space-y-6">
      {/* Top Bar */}
      <div className="flex flex-col sm:flex-row sm:items-center justify-between gap-4">
        <div className="flex items-start sm:items-center gap-3">
          <button
            type="button"
            onClick={() => navigate("/cashflow/commission-history")}
            className="px-3.5 py-2 rounded-lg bg-white border border-slate-200 text-slate-700 hover:bg-slate-50 text-xs font-semibold shadow-sm shrink-0"
          >
            ← Back
          </button>
          <div>
            <div className="flex items-center gap-2 flex-wrap">
              <h1 className="text-lg sm:text-xl font-extrabold text-slate-900">
                Commission #{record.id}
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
              <span
                className={`px-2.5 py-0.5 rounded-full text-[11px] font-bold uppercase border ${paymentBadgeClass}`}
              >
                {isPaid ? "Paid" : "Unpaid"}
              </span>
            </div>
            <p className="text-xs text-slate-500 font-medium mt-0.5">
              {record.employee_name || "Unknown"} &bull; {record.store || "—"}{" "}
              &bull; {record.market || "—"} &bull; {toISO(record.date)}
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

          {canManagePayment && (!isFinalizedPaid || isSuperAdmin) && (
            <button
              type="button"
              onClick={() => setIsIssueOpen(true)}
              disabled={isSubmitting}
              className="px-3.5 py-2 rounded-lg bg-amber-500 hover:bg-amber-600 text-white text-xs font-semibold shadow-sm disabled:opacity-50"
            >
              Report Issue
            </button>
          )}

          {canManagePayment && status === "approved" && !isPaid && (
            <button
              type="button"
              onClick={() => setIsPaidOpen(true)}
              disabled={isSubmitting}
              className="px-3.5 py-2 rounded-lg bg-sky-600 hover:bg-sky-700 text-white text-xs font-semibold shadow-sm disabled:opacity-50"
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
              className="px-3.5 py-2 rounded-lg bg-emerald-600 hover:bg-emerald-700 text-white text-xs font-semibold shadow-sm disabled:opacity-50"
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

      {isPendingVariance && (
        <div className="px-4 py-3.5 rounded-xl bg-amber-50 border border-amber-300 text-amber-900 text-xs leading-relaxed">
          <strong>Payment Variance Needs Review:</strong> Calculated Final
          Commission was{" "}
          <strong className="font-mono">${fmt2(finalComm)}</strong>, while the
          Market Manager recorded{" "}
          <strong className="font-mono">
            ${fmt2(record.add_amount_by_mm)}
          </strong>
          . Review the payment note and choose{" "}
          <strong>Approve &amp; Audit</strong> to finalize or{" "}
          <strong>Reject &amp; Audit</strong> to send back.
        </div>
      )}

      {isFinalizedPaid && (
        <div className="px-4 py-3 rounded-xl bg-emerald-50 border border-emerald-200 text-emerald-800 text-xs font-medium">
          This commission record is finalized and marked as{" "}
          <strong>Paid</strong>
          {hasRecordedMmAmount
            ? ` ($${fmt2(record.add_amount_by_mm)} recorded by Market Manager)`
            : ""}
          . Rejections and deletions are locked
          {!isSuperAdmin ? ", and edits require Super Admin access." : "."}
        </div>
      )}

      {/* Main Grid */}
      <div className="grid grid-cols-1 lg:grid-cols-12 gap-6 items-start">
        <div className="lg:col-span-8 space-y-6">
          <div className="bg-white rounded-2xl border border-slate-200 shadow-sm overflow-hidden">
            <div className="px-6 py-5 bg-gradient-to-r from-slate-900 to-indigo-950 text-white flex flex-col sm:flex-row sm:items-center justify-between gap-4">
              <div>
                <p className="text-[11px] uppercase tracking-widest text-indigo-200 font-bold">
                  Final Commission
                </p>
                <p className="text-3xl sm:text-4xl font-extrabold font-mono mt-1">
                  ${fmt2(finalComm)}
                </p>
                <p className="text-xs text-indigo-200 mt-1">
                  Gross:{" "}
                  <span className="font-mono">
                    ${fmt2(record.total_commission)}
                  </span>{" "}
                  &bull; Plan:{" "}
                  <span className="font-semibold">{recordConfig.name}</span>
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

            <div className="p-6 grid grid-cols-2 sm:grid-cols-4 gap-4 text-xs">
              <div>
                <p className="uppercase font-bold text-slate-400">Employee</p>
                <p className="font-bold text-slate-800 mt-0.5">
                  {record.employee_name || "—"}
                </p>
                <p className="font-mono text-slate-400">
                  {record.employee_ntid || record.employee_code || "—"}
                </p>
              </div>
              <div>
                <p className="uppercase font-bold text-slate-400">Store</p>
                <p className="font-bold text-slate-800 mt-0.5">
                  {record.store || "—"}
                </p>
                <p className="text-slate-500">{record.market || "—"}</p>
              </div>
              <div>
                <p className="uppercase font-bold text-slate-400">
                  Submitted By
                </p>
                <p className="font-bold text-slate-800 mt-0.5">
                  {record.submitted_by_name || record.username || "—"}
                </p>
              </div>
              <div>
                <p className="uppercase font-bold text-slate-400">Audited By</p>
                <p className="font-bold text-slate-800 mt-0.5">
                  {record.audit_by || "Pending"}
                </p>
              </div>
            </div>
          </div>

          {schemaSections.length > 0 ? (
            schemaSections.map((section) => (
              <div
                key={section.id}
                className="bg-white rounded-2xl border border-slate-200 shadow-sm overflow-hidden"
              >
                <div className="px-5 py-3.5 border-b border-slate-100 bg-slate-50">
                  <h2 className="text-xs uppercase font-extrabold tracking-wider text-slate-700">
                    {section.title}
                  </h2>
                </div>
                <div className="p-5 grid grid-cols-2 sm:grid-cols-3 md:grid-cols-4 gap-3">
                  {(section.fields || []).map((field) => {
                    const val = allMetrics[field.key];
                    const payoutVal = allMetrics[`${field.key}_payout`];
                    const isAuto =
                      recordConfig.calculator_key === "metro_telecom_v1"
                        ? METRO_AUTO_KEYS.has(field.key)
                        : field.role === "computed";
                    return (
                      <div
                        key={field.key}
                        className={`p-3 rounded-xl border ${
                          isAuto
                            ? "bg-indigo-50/50 border-indigo-100"
                            : "bg-slate-50/60 border-slate-100"
                        }`}
                      >
                        <p className="text-[10px] uppercase font-bold text-slate-500 truncate">
                          {field.label}
                        </p>
                        <p
                          className={`text-sm font-mono font-bold mt-1 ${
                            isAuto ? "text-indigo-800" : "text-slate-800"
                          }`}
                        >
                          {formatMetricValue(val, field.type)}
                        </p>
                        {payoutVal !== undefined && (
                          <p className="text-[10px] font-mono text-indigo-600 mt-0.5">
                            Payout: ${fmt2(payoutVal)}
                          </p>
                        )}
                      </div>
                    );
                  })}
                </div>
              </div>
            ))
          ) : (
            <div className="bg-white rounded-2xl border border-slate-200 shadow-sm p-6">
              <h2 className="text-xs uppercase font-extrabold tracking-wider text-slate-600 mb-3">
                Commission Metrics
              </h2>
              <pre className="text-xs bg-slate-50 p-4 rounded-xl overflow-auto font-mono text-slate-700">
                {JSON.stringify(record.metrics || {}, null, 2)}
              </pre>
            </div>
          )}
        </div>

        {/* Right Column */}
        <div className="lg:col-span-4 space-y-6">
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
            <div className="p-5 space-y-3 text-sm">
              <div className="flex justify-between">
                <span className="text-slate-500">Recorded Paid Amount</span>
                <span className="font-mono font-extrabold text-sky-900">
                  {hasRecordedMmAmount
                    ? `$${fmt2(record.add_amount_by_mm)}`
                    : "—"}
                </span>
              </div>
              {record.reason_for_add_amount && (
                <div>
                  <p className="text-[10px] uppercase font-bold text-slate-400 mb-1">
                    Payment Note
                  </p>
                  <p className="text-xs text-slate-700 bg-slate-50 p-3 rounded-lg border border-slate-100">
                    {record.reason_for_add_amount}
                  </p>
                </div>
              )}
            </div>
          </div>

          <div className="bg-white rounded-2xl border border-slate-200 shadow-sm p-5 space-y-4">
            <div>
              <h2 className="text-xs uppercase font-extrabold tracking-wider text-slate-500 mb-2">
                Entry / Edit Reason
              </h2>
              <p className="text-sm text-slate-700 bg-slate-50 p-3 rounded-xl border border-slate-100">
                {record.entry_reason || "—"}
              </p>
            </div>
            <div>
              <h2 className="text-xs uppercase font-extrabold tracking-wider text-slate-500 mb-2">
                Notes / Issues
              </h2>
              <p className="text-sm text-slate-700 bg-slate-50 p-3 rounded-xl border border-slate-100 whitespace-pre-wrap">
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
              <p className="text-sm text-slate-700 bg-slate-50 p-3 rounded-xl border border-slate-100 whitespace-pre-wrap">
                {record.reason || "No decision note recorded."}
              </p>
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
            ? "Delete Commission Record"
            : `${decisionModal.type} & Audit Commission`}
        </h3>
        {decisionModal.type === "delete" ? (
          <p className="text-sm text-slate-600 mb-5">
            Permanently delete commission record <strong>#{record.id}</strong>{" "}
            for <strong>{record.employee_name}</strong>? This action can&apos;t
            be undone.
          </p>
        ) : (
          <textarea
            rows={3}
            disabled={isSubmitting}
            value={decisionModal.reason}
            onChange={(e) =>
              setDecisionModal((p) => ({ ...p, reason: e.target.value }))
            }
            placeholder={
              decisionModal.type === "reject"
                ? "Explain why this commission is being rejected..."
                : "Optional approval note..."
            }
            className="w-full border border-slate-300 rounded-lg p-3 text-sm outline-none focus:ring-2 focus:ring-indigo-500 mb-4 resize-none"
            autoFocus
          />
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

      <IssueCommissionModal
        row={isIssueOpen ? record : null}
        selectedMarket={selectedMarket}
        onClose={() => setIsIssueOpen(false)}
        onSuccess={() => {
          fetchCommission();
          refreshPendingBadge?.();
        }}
        onBookClosed={() => setShowClosedPopup(true)}
      />

      <MarkCommissionPaidModal
        row={isPaidOpen ? record : null}
        selectedMarket={selectedMarket}
        onClose={() => setIsPaidOpen(false)}
        onSuccess={() => {
          fetchCommission();
          refreshPendingBadge?.();
        }}
        onBookClosed={() => setShowClosedPopup(true)}
      />

      {/* Edit Modal */}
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
            <div className="max-h-[85vh] overflow-y-auto p-4">
              <FormProvider {...editMethods}>
                <form onSubmit={handleSubmit(onEditSubmit)}>
                  <CommissionForm
                    config={recordConfig}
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
