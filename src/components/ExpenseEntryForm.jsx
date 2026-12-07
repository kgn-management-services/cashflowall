// src/components/ExpenseEntryForm.jsx
import React, {
  useState,
  useEffect,
  useLayoutEffect,
  useRef,
  useCallback,
} from "react";
import { useForm } from "react-hook-form";
import toast from "react-hot-toast";
import { useGlobalState } from "../context/GlobalStateContext.jsx";
import { useAuth } from "../context/AuthContext.jsx";
import api from "../services/api.js";
import { todayLocal } from "../utils/utils.js";
import { nonNegativeRule } from "../utils/numberInput.js";
import CustomDatePicker from "./CustomDatePicker.jsx";
import NumericInput from "./NumericInput.jsx";
import {
  isBookClosedError,
  getExpenseErrorMessage,
} from "./EditExpenseModal.jsx";

export const EXPENSE_CATEGORIES = [
  { value: "hotel", label: "Hotel" },
  { value: "gas", label: "Gas" },
  { value: "team_dinner", label: "Team Dinner" },
  { value: "rent", label: "Rent" },
  { value: "uber", label: "Uber" },
  { value: "store_maintenance", label: "Store Maintenance" },
  { value: "store_cleaning", label: "Store Cleaning" },
  { value: "furniture", label: "Furniture" },
  { value: "cameras", label: "Cameras" },
  { value: "incentives", label: "Incentives" },
  { value: "business_license", label: "Business License" },
  { value: "competition", label: "Competition" },
  { value: "store_bonus", label: "Store Bonus" },
  { value: "store_supplies", label: "Store Supplies" },
  { value: "office_supply", label: "Office Supply" },
  { value: "handyman", label: "Handyman" },
  { value: "bill_pay_adjustment", label: "Bill Pay Adjustment" },
  { value: "houston_office_expense", label: "Houston Office Expense" },
  { value: "raffle", label: "Raffle" },
  { value: "ups_charges", label: "UPS Charges" },
  { value: "cashout", label: "Payout" },
  { value: "important", label: "Important" },
  { value: "water", label: "Water" },
  { value: "advance", label: "Advance" },
  { value: "other", label: "Other" },
];

export const EXPENSE_TYPES = [
  {
    value: "store_expense",
    label: "Store Expense",
    hint: "Regular store operating expense",
  },
  {
    value: "deposit_expense",
    label: "Deposit Expense",
    hint: "Created while reconciling deposits / adjustments",
  },
];

const APPROVER_ROLES = new Set([
  "admin",
  "super_admin",
  "expense_commission_manager",
]);

const MAX_FILE_BYTES = 10 * 1024 * 1024; // 10 MB
const ACCEPTED_EXTS = new Set([
  "jpg",
  "jpeg",
  "png",
  "webp",
  "pdf",
  "csv",
  "xls",
  "xlsx",
]);
const ACCEPTED_MIMES = new Set([
  "image/jpeg",
  "image/png",
  "image/webp",
  "application/pdf",
  "text/csv",
  "application/vnd.ms-excel",
  "application/vnd.openxmlformats-officedocument.spreadsheetml.sheet",
]);
const ACCEPT_ATTR =
  ".jpg,.jpeg,.png,.webp,.pdf,.csv,.xls,.xlsx,image/jpeg,image/png,image/webp,application/pdf";

function formatFileSize(bytes) {
  if (!bytes || bytes < 1024) return `${bytes || 0} B`;
  if (bytes < 1024 * 1024) return `${(bytes / 1024).toFixed(1)} KB`;
  return `${(bytes / (1024 * 1024)).toFixed(2)} MB`;
}

function isSupportedFile(file) {
  if (!file) return false;
  if (file.type && ACCEPTED_MIMES.has(file.type.toLowerCase())) return true;
  const ext = String(file.name || "")
    .split(".")
    .pop()
    .toLowerCase();
  return ACCEPTED_EXTS.has(ext);
}

function buildPastedFile(rawFile) {
  const extFromMime =
    (rawFile.type || "").split("/")[1]?.replace("jpeg", "jpg") || "png";
  const now = new Date();
  const stamp = [
    now.getFullYear(),
    String(now.getMonth() + 1).padStart(2, "0"),
    String(now.getDate()).padStart(2, "0"),
    "-",
    String(now.getHours()).padStart(2, "0"),
    String(now.getMinutes()).padStart(2, "0"),
    String(now.getSeconds()).padStart(2, "0"),
  ].join("");
  const fileName =
    rawFile.name && rawFile.name !== "image.png"
      ? rawFile.name
      : `pasted-receipt-${stamp}.${extFromMime}`;
  return new File([rawFile], fileName, {
    type: rawFile.type || `image/${extFromMime}`,
    lastModified: Date.now(),
  });
}

export default function ExpenseEntryForm({
  marketId: marketIdProp,
  initialData = null,
  lockExpenseType = false,
  lockContext = false,
  compact = false,
  onSuccess,
  onCancel,
  onBookClosed,
  onContextChange,
}) {
  const { selectedMarket, selectedStore, markets } = useGlobalState();
  const { user } = useAuth();

  const effectiveMarketId =
    marketIdProp || initialData?.market_id || selectedMarket;
  const displayMarketName =
    (markets || []).find((m) => String(m.id) === String(effectiveMarketId))
      ?.name ||
    initialData?.market ||
    "All Markets";

  const [availableStores, setAvailableStores] = useState([]);
  const [availableManagers, setAvailableManagers] = useState([]);
  const [loadingStores, setLoadingStores] = useState(false);
  const [loadingManagers, setLoadingManagers] = useState(false);

  const [expFile, setExpFile] = useState(null);
  const [previewUrl, setPreviewUrl] = useState(null);
  const [isDragging, setIsDragging] = useState(false);
  const [isProcessing, setIsProcessing] = useState(false);

  const fileInputRef = useRef(null);
  const dragCounterRef = useRef(0);
  const storeSelectDomRef = useRef(null);

  const {
    register,
    handleSubmit,
    watch,
    setValue,
    reset,
    control,
    formState: { errors },
  } = useForm({
    defaultValues: {
      date: initialData?.date || todayLocal(),
      store_id: initialData?.store_id
        ? String(initialData.store_id)
        : selectedStore
          ? String(selectedStore)
          : "",
      expense_type: initialData?.expense_type || "store_expense",
      category: initialData?.category || "",
      amount: initialData?.amount ?? "",
      manager_user_id: initialData?.manager_user_id
        ? String(initialData.manager_user_id)
        : "",
      comment: initialData?.comment || "",
    },
    mode: "onChange",
  });

  const watchedDate = watch("date");
  const watchedStoreId = watch("store_id");
  const watchedExpenseType = watch("expense_type");
  const watchedCategory = watch("category");

  // Generate and clean up image preview object URL
  useEffect(() => {
    if (!expFile || !String(expFile.type || "").startsWith("image/")) {
      setPreviewUrl(null);
      return;
    }
    const url = URL.createObjectURL(expFile);
    setPreviewUrl(url);
    return () => URL.revokeObjectURL(url);
  }, [expFile]);

  const attachFile = useCallback((file, source = "picker") => {
    if (!file) return;
    if (!isSupportedFile(file)) {
      toast.error(
        "Unsupported file type. Use JPG, PNG, WebP, PDF, CSV, or Excel.",
      );
      return;
    }
    if (file.size > MAX_FILE_BYTES) {
      toast.error("File is too large. Maximum allowed size is 10 MB.");
      return;
    }
    setExpFile(file);
    if (source === "paste") {
      toast.success("Receipt attached from clipboard.");
    }
  }, []);

  const clearFile = useCallback(() => {
    setExpFile(null);
    if (fileInputRef.current) fileInputRef.current.value = "";
  }, []);

  // Drag-and-drop handlers (dragCounter prevents flicker over nested elements)
  const handleDragEnter = (e) => {
    e.preventDefault();
    e.stopPropagation();
    if (isProcessing) return;
    dragCounterRef.current += 1;
    if (e.dataTransfer?.items?.length) setIsDragging(true);
  };

  const handleDragOver = (e) => {
    e.preventDefault();
    e.stopPropagation();
  };

  const handleDragLeave = (e) => {
    e.preventDefault();
    e.stopPropagation();
    dragCounterRef.current = Math.max(0, dragCounterRef.current - 1);
    if (dragCounterRef.current === 0) setIsDragging(false);
  };

  const handleDrop = (e) => {
    e.preventDefault();
    e.stopPropagation();
    dragCounterRef.current = 0;
    setIsDragging(false);
    if (isProcessing) return;

    const droppedFile = e.dataTransfer?.files?.[0];
    if (droppedFile) attachFile(droppedFile, "drop");
  };

  // Form-level paste handler: captures pasted images/files without blocking text paste
  const handleFormPaste = (e) => {
    if (isProcessing) return;
    const items = Array.from(e.clipboardData?.items || []);
    const fileItem = items.find((item) => item.kind === "file");
    if (!fileItem) return;

    const rawFile = fileItem.getAsFile();
    if (!rawFile) return;

    e.preventDefault();
    attachFile(buildPastedFile(rawFile), "paste");
  };

  useEffect(() => {
    onContextChange?.({
      date: watchedDate,
      storeId: watchedStoreId,
      expenseType: watchedExpenseType,
    });
  }, [watchedDate, watchedStoreId, watchedExpenseType, onContextChange]);

  useEffect(() => {
    if (!initialData?.store_id && !lockContext) {
      setValue("store_id", selectedStore ? String(selectedStore) : "");
    }
  }, [selectedStore, initialData?.store_id, lockContext, setValue]);

  // Keep uncontrolled store <select> pinned after async options load
  useLayoutEffect(() => {
    if (!storeSelectDomRef.current) return;
    const targetVal = watchedStoreId ? String(watchedStoreId) : "";
    if (storeSelectDomRef.current.value !== targetVal) {
      storeSelectDomRef.current.value = targetVal;
    }
  }, [watchedStoreId, availableStores]);

  useEffect(() => {
    let active = true;
    if (!effectiveMarketId) {
      setAvailableStores([]);
      setLoadingStores(false);
      return;
    }

    setLoadingStores(true);
    api
      .getStores(effectiveMarketId)
      .then((res) => {
        if (!active) return;
        const list = Array.isArray(res) ? res : res?.data || [];
        setAvailableStores(list);
        if (initialData?.store_id) {
          setValue("store_id", String(initialData.store_id), {
            shouldValidate: true,
          });
        }
      })
      .catch(() => {
        if (active) {
          setAvailableStores([]);
          toast.error("Couldn't load stores for this market.");
        }
      })
      .finally(() => {
        if (active) setLoadingStores(false);
      });

    return () => {
      active = false;
    };
  }, [effectiveMarketId]);

  useEffect(() => {
    let active = true;
    if (!effectiveMarketId) {
      setAvailableManagers([]);
      setLoadingManagers(false);
      return;
    }

    setLoadingManagers(true);
    api
      .request("admin/users")
      .then((res) => {
        if (!active) return;
        const allUsers = Array.isArray(res) ? res : res?.data || [];
        const filtered = allUsers
          .filter((u) => {
            const id = u?.id || u?.user_id || u?.employee_id;
            if (!id) return false;
            const role = String(u.role || "").toLowerCase();
            if (APPROVER_ROLES.has(role)) return true;
            return (
              role === "market_manager" &&
              (u.market_ids || [])
                .map(Number)
                .includes(Number(effectiveMarketId))
            );
          })
          .sort((a, b) => (a.full_name || "").localeCompare(b.full_name || ""));
        setAvailableManagers(filtered);
      })
      .catch(() => {
        if (active) setAvailableManagers([]);
      })
      .finally(() => {
        if (active) setLoadingManagers(false);
      });

    return () => {
      active = false;
    };
  }, [effectiveMarketId]);

  const onSubmit = async (data) => {
    if (isProcessing) return;

    if (!effectiveMarketId) {
      toast.error("Select a market from the top bar before saving.");
      return;
    }

    const parsedAmt = parseFloat(String(data.amount).replace(/[$,\s]/g, ""));
    if (Number.isNaN(parsedAmt) || parsedAmt <= 0) {
      toast.error("Enter an amount greater than $0.");
      return;
    }

    const storeId = parseInt(data.store_id, 10);
    const managerId = parseInt(data.manager_user_id, 10);
    if (!Number.isInteger(storeId) || !Number.isInteger(managerId)) {
      toast.error("Select both a store and a manager before saving.");
      return;
    }

    setIsProcessing(true);
    const toastId = toast.loading("Saving expense...");

    try {
      let finalUrl = null;
      if (expFile) {
        toast.loading("Uploading attachment...", { id: toastId });
        const formData = new FormData();
        formData.append("file", expFile);
        const uploaded = await api.uploadExpenseFile(formData);
        finalUrl = uploaded.url || null;
      }

      const category = String(data.category || "")
        .trim()
        .toLowerCase();
      const expenseType = lockExpenseType
        ? initialData?.expense_type || "deposit_expense"
        : data.expense_type || "store_expense";

      toast.loading("Saving expense...", { id: toastId });
      const created = await api.createExpense({
        expensedate: data.date,
        market_id: Number(effectiveMarketId),
        store_id: storeId,
        expense_type: expenseType,
        category,
        amount: parsedAmt,
        uploadurl: finalUrl,
        comment: data.comment.trim(),
        manager_user_id: managerId,
      });

      toast.success(
        expenseType === "deposit_expense"
          ? "Deposit expense saved."
          : "Store expense saved.",
        { id: toastId },
      );

      reset({
        ...data,
        category: "",
        amount: "",
        comment: "",
        manager_user_id: "",
      });
      clearFile();
      onSuccess?.(created);
    } catch (err) {
      if (isBookClosedError(err)) {
        toast.dismiss(toastId);
        onBookClosed?.();
      } else {
        toast.error(
          getExpenseErrorMessage(
            err,
            "Couldn't save this expense. Please try again.",
          ),
          { id: toastId },
        );
      }
    } finally {
      setIsProcessing(false);
    }
  };

  const { ref: storeRegisterRef, ...storeRegisterProps } = register(
    "store_id",
    { required: "Select a store." },
  );

  const isDepositType = watchedExpenseType === "deposit_expense";
  const fileExt = expFile
    ? String(expFile.name || "")
        .split(".")
        .pop()
        .toUpperCase()
    : "";

  return (
    <form
      onSubmit={handleSubmit(onSubmit)}
      onPaste={handleFormPaste}
      className={`grid gap-4 grid-cols-1 sm:grid-cols-2 ${
        compact ? "" : "lg:grid-cols-4"
      }`}
    >
      {/* Expense Type Selector */}
      <div
        className={`${
          compact ? "sm:col-span-2" : "sm:col-span-2 lg:col-span-4"
        } flex flex-col sm:flex-row sm:items-center justify-between gap-2 pb-3 border-b border-slate-100`}
      >
        <div>
          <label className="block text-[11px] uppercase font-bold text-slate-500 mb-1.5 tracking-wider">
            Expense Type *
          </label>
          <div className="inline-flex rounded-xl bg-slate-100 p-1 border border-slate-200 gap-1">
            {EXPENSE_TYPES.map((t) => {
              const active = watchedExpenseType === t.value;
              return (
                <button
                  key={t.value}
                  type="button"
                  disabled={lockExpenseType}
                  onClick={() =>
                    setValue("expense_type", t.value, { shouldValidate: true })
                  }
                  title={t.hint}
                  className={`px-4 py-1.5 rounded-lg text-xs font-bold transition-all ${
                    active
                      ? t.value === "deposit_expense"
                        ? "bg-amber-600 text-white shadow-sm"
                        : "bg-indigo-600 text-white shadow-sm"
                      : "text-slate-600 hover:text-slate-900"
                  } ${lockExpenseType && !active ? "opacity-40 cursor-not-allowed" : ""}`}
                >
                  {t.label}
                </button>
              );
            })}
          </div>
        </div>
        <p className="text-[11px] text-slate-500 sm:text-right max-w-sm">
          {isDepositType
            ? "Counts in both Deposit Variance (next to Adjustments) and Market Cash In Hand."
            : "Standard store operating expense. Counts in Market Cash In Hand."}
        </p>
      </div>

      {/* Date */}
      <div>
        <label className="block text-[11px] uppercase font-bold text-slate-500 mb-1.5 tracking-wider">
          Date *
        </label>
        {lockContext ? (
          <input
            type="text"
            value={watchedDate}
            readOnly
            className="border border-slate-200 rounded-lg px-3 py-2 text-sm w-full bg-slate-50 text-slate-500 cursor-not-allowed"
          />
        ) : (
          <CustomDatePicker
            name="date"
            control={control}
            rules={{ required: "Entry date is required." }}
            error={Boolean(errors.date)}
          />
        )}
        {errors.date && (
          <p className="mt-1 text-xs text-rose-600">{errors.date.message}</p>
        )}
      </div>

      {/* Market */}
      <div>
        <label className="block text-[11px] uppercase font-bold text-slate-500 mb-1.5 tracking-wider">
          Market
        </label>
        <input
          type="text"
          value={displayMarketName}
          readOnly
          className="border border-slate-200 rounded-lg px-3 py-2 text-sm w-full bg-slate-50 text-slate-500 cursor-not-allowed font-medium"
        />
      </div>

      {/* Store */}
      <div>
        <label className="block text-[11px] uppercase font-bold text-slate-500 mb-1.5 tracking-wider">
          Store *
        </label>
        {lockContext && initialData?.store_id ? (
          <>
            <input
              type="hidden"
              {...register("store_id", { required: "Select a store." })}
              value={String(initialData.store_id)}
            />
            <input
              type="text"
              value={
                availableStores.find(
                  (s) => String(s.id) === String(initialData.store_id),
                )?.name ||
                initialData.store ||
                `Store #${initialData.store_id}`
              }
              readOnly
              className="border border-slate-200 rounded-lg px-3 py-2 text-sm w-full bg-slate-50 text-slate-600 cursor-not-allowed font-medium"
            />
          </>
        ) : (
          <select
            {...storeRegisterProps}
            ref={(el) => {
              storeRegisterRef(el);
              storeSelectDomRef.current = el;
            }}
            disabled={loadingStores}
            className={`border rounded-lg px-3 py-2 text-sm w-full outline-none transition-colors ${
              loadingStores ? "bg-slate-50 cursor-wait" : "bg-white"
            } ${
              errors.store_id
                ? "border-rose-500 bg-rose-50"
                : "border-slate-300 focus:border-indigo-500 focus:ring-2 focus:ring-indigo-500/20"
            }`}
          >
            <option value="">
              {loadingStores ? "Loading stores..." : "Select store..."}
            </option>
            {availableStores.map((s) => (
              <option key={s.id} value={String(s.id)}>
                {s.name} {s.code ? `(${s.code})` : ""}
              </option>
            ))}
          </select>
        )}
        {errors.store_id && (
          <p className="mt-1 text-xs text-rose-600">
            {errors.store_id.message}
          </p>
        )}
      </div>

      {/* Category */}
      <div>
        <label className="block text-[11px] uppercase font-bold text-slate-500 mb-1.5 tracking-wider">
          Category *
        </label>
        <select
          {...register("category", { required: "Select a category." })}
          className={`border rounded-lg px-3 py-2 text-sm w-full outline-none bg-white transition-colors ${
            errors.category
              ? "border-rose-500 bg-rose-50"
              : "border-slate-300 focus:border-indigo-500 focus:ring-2 focus:ring-indigo-500/20"
          }`}
        >
          <option value="">Select category...</option>
          {EXPENSE_CATEGORIES.map((c) => (
            <option key={c.value} value={c.value}>
              {c.label}
            </option>
          ))}
        </select>
        {errors.category && (
          <p className="mt-1 text-xs text-rose-600">
            {errors.category.message}
          </p>
        )}
      </div>

      {/* Amount */}
      <div>
        <label className="block text-[11px] uppercase font-bold text-slate-500 mb-1.5 tracking-wider">
          Amount *
          {watchedCategory === "important" && (
            <span className="text-rose-600 normal-case tracking-normal ml-1">
              (max $100)
            </span>
          )}
        </label>
        <div className="relative">
          <span className="pointer-events-none absolute inset-y-0 left-0 flex items-center pl-3 text-slate-400 font-mono text-sm font-semibold">
            $
          </span>
          <NumericInput
            min="0.01"
            placeholder="0.00"
            {...register("amount", {
              required: "Amount is required.",
              validate: {
                strictPositive: nonNegativeRule("Amount", {
                  strictPositive: true,
                }).validate,
                importantCategoryLimit: (val) => {
                  const numVal = parseFloat(String(val).replace(/[$,\s]/g, ""));
                  if (Number.isNaN(numVal)) return "Enter a valid amount.";
                  if (watchedCategory === "important" && numVal > 100) {
                    return "Important expenses are capped at $100.";
                  }
                  return true;
                },
              },
            })}
            className={`border rounded-lg pl-7 pr-3 py-2 text-sm w-full outline-none font-mono transition-colors ${
              errors.amount
                ? "border-rose-500 bg-rose-50 text-rose-900"
                : "border-slate-300 focus:border-indigo-500 focus:ring-2 focus:ring-indigo-500/20"
            }`}
          />
        </div>
        {errors.amount && (
          <p className="mt-1 text-xs text-rose-600">{errors.amount.message}</p>
        )}
      </div>

      {/* Manager */}
      <div>
        <label className="block text-[11px] uppercase font-bold text-slate-500 mb-1.5 tracking-wider">
          Manager *
        </label>
        <select
          {...register("manager_user_id", { required: "Select a manager." })}
          disabled={loadingManagers || availableManagers.length === 0}
          className={`border rounded-lg px-3 py-2 text-sm w-full outline-none transition-colors ${
            loadingManagers || availableManagers.length === 0
              ? "bg-slate-50 cursor-not-allowed text-slate-500"
              : "bg-white"
          } ${
            errors.manager_user_id
              ? "border-rose-500 bg-rose-50"
              : "border-slate-300 focus:border-indigo-500 focus:ring-2 focus:ring-indigo-500/20"
          }`}
        >
          <option value="">
            {loadingManagers ? "Loading managers..." : "Select manager..."}
          </option>
          {availableManagers.map((emp) => {
            const empId = emp.id || emp.user_id || emp.employee_id;
            const empName =
              emp.name || emp.full_name || emp.first_name || "Unnamed User";
            return (
              <option key={empId} value={String(empId)}>
                {empName}
              </option>
            );
          })}
        </select>
        {errors.manager_user_id && (
          <p className="mt-1 text-xs text-rose-600">
            {errors.manager_user_id.message}
          </p>
        )}
        {!loadingManagers && availableManagers.length === 0 && (
          <p className="mt-1 text-[11px] text-amber-600">
            Select a market first to load managers.
          </p>
        )}
      </div>

      {/* Submitted By */}
      <div>
        <label className="block text-[11px] uppercase font-bold text-slate-500 mb-1.5 tracking-wider">
          Submitted By
        </label>
        <input
          type="text"
          value={user?.fullName || user?.email || "Unknown"}
          readOnly
          className="border border-slate-200 rounded-lg px-3 py-2 text-sm w-full bg-slate-50 text-slate-500 cursor-not-allowed"
        />
      </div>

      {/* Comment */}
      <div>
        <label className="block text-[11px] uppercase font-bold text-slate-500 mb-1.5 tracking-wider">
          Comment *
        </label>
        <input
          type="text"
          placeholder="What was this expense for?"
          {...register("comment", { required: "Add a brief comment." })}
          className={`border rounded-lg px-3 py-2 text-sm w-full outline-none transition-colors ${
            errors.comment
              ? "border-rose-500 bg-rose-50"
              : "border-slate-300 focus:border-indigo-500 focus:ring-2 focus:ring-indigo-500/20"
          }`}
        />
        {errors.comment && (
          <p className="mt-1 text-xs text-rose-600">{errors.comment.message}</p>
        )}
      </div>

      {/* Upgraded Receipt Upload (Drag & Drop + Paste + Click, Optional) */}
      <div
        className={compact ? "sm:col-span-2" : "sm:col-span-2 lg:col-span-4"}
      >
        <div className="flex items-center justify-between mb-1.5">
          <label className="block text-[11px] uppercase font-bold text-slate-500 tracking-wider">
            Receipt / Attachment{" "}
            <span className="text-slate-400 font-medium normal-case tracking-normal ml-1">
              (Optional)
            </span>
          </label>
          <span className="text-[11px] text-slate-400 hidden sm:inline">
            Tip: Press{" "}
            <kbd className="px-1.5 py-0.5 text-[10px] font-mono bg-slate-100 border border-slate-200 rounded text-slate-600">
              Ctrl+V
            </kbd>{" "}
            anywhere to paste a screenshot
          </span>
        </div>

        <input
          type="file"
          ref={fileInputRef}
          accept={ACCEPT_ATTR}
          onChange={(e) => {
            const picked = e.target.files?.[0];
            if (picked) attachFile(picked, "picker");
          }}
          className="hidden"
        />

        {!expFile ? (
          <div
            role="button"
            tabIndex={0}
            aria-label="Upload receipt by clicking, dragging a file, or pasting"
            onClick={() => !isProcessing && fileInputRef.current?.click()}
            onKeyDown={(e) => {
              if ((e.key === "Enter" || e.key === " ") && !isProcessing) {
                e.preventDefault();
                fileInputRef.current?.click();
              }
            }}
            onDragEnter={handleDragEnter}
            onDragOver={handleDragOver}
            onDragLeave={handleDragLeave}
            onDrop={handleDrop}
            className={`group rounded-xl border-2 border-dashed px-4 py-5 text-center transition-all cursor-pointer outline-none focus:ring-2 focus:ring-indigo-500/30 ${
              isDragging
                ? "border-indigo-500 bg-indigo-50/80 ring-2 ring-indigo-200"
                : "border-slate-300 bg-slate-50/60 hover:border-indigo-400 hover:bg-indigo-50/30"
            } ${isProcessing ? "opacity-50 pointer-events-none" : ""}`}
          >
            <div className="flex flex-col sm:flex-row items-center justify-center gap-3">
              <div
                className={`w-10 h-10 rounded-full flex items-center justify-center shrink-0 transition-colors ${
                  isDragging
                    ? "bg-indigo-600 text-white"
                    : "bg-white border border-slate-200 text-slate-500 group-hover:text-indigo-600 group-hover:border-indigo-200"
                }`}
              >
                <svg
                  className="w-5 h-5"
                  fill="none"
                  viewBox="0 0 24 24"
                  stroke="currentColor"
                  strokeWidth={2}
                >
                  <path
                    strokeLinecap="round"
                    strokeLinejoin="round"
                    d="M4 16v1a3 3 0 003 3h10a3 3 0 003-3v-1m-4-8l-4-4m0 0L8 8m4-4v12"
                  />
                </svg>
              </div>
              <div className="text-left">
                <p className="text-sm font-semibold text-slate-700">
                  {isDragging ? (
                    <span className="text-indigo-700">Drop file to attach</span>
                  ) : (
                    <>
                      <span className="text-indigo-600 group-hover:underline">
                        Click to upload
                      </span>
                      , drag &amp; drop, or paste image
                    </>
                  )}
                </p>
                <p className="text-xs text-slate-400 mt-0.5">
                  JPG, PNG, WebP, PDF, CSV, or Excel up to 10 MB
                </p>
              </div>
            </div>
          </div>
        ) : (
          <div
            onDragEnter={handleDragEnter}
            onDragOver={handleDragOver}
            onDragLeave={handleDragLeave}
            onDrop={handleDrop}
            className={`flex items-center justify-between gap-3 p-3 rounded-xl border transition-all ${
              isDragging
                ? "border-indigo-500 bg-indigo-50/70 ring-2 ring-indigo-200"
                : "border-slate-200 bg-slate-50/70"
            }`}
          >
            <div className="flex items-center gap-3 min-w-0">
              {previewUrl ? (
                <img
                  src={previewUrl}
                  alt="Receipt preview"
                  className="w-12 h-12 rounded-lg object-cover border border-slate-200 bg-white shrink-0"
                />
              ) : (
                <div className="w-12 h-12 rounded-lg bg-indigo-50 border border-indigo-100 text-indigo-700 flex items-center justify-center font-mono text-xs font-bold shrink-0">
                  {fileExt || "FILE"}
                </div>
              )}
              <div className="min-w-0">
                <p className="text-sm font-semibold text-slate-800 truncate">
                  {expFile.name}
                </p>
                <p className="text-xs text-slate-500">
                  {formatFileSize(expFile.size)} &bull; Ready to upload
                </p>
              </div>
            </div>

            <div className="flex items-center gap-2 shrink-0">
              <button
                type="button"
                disabled={isProcessing}
                onClick={() => fileInputRef.current?.click()}
                className="px-3 py-1.5 rounded-lg text-xs font-semibold bg-white border border-slate-200 text-slate-700 hover:bg-slate-100 transition-colors disabled:opacity-50"
              >
                Replace
              </button>
              <button
                type="button"
                disabled={isProcessing}
                onClick={clearFile}
                className="px-3 py-1.5 rounded-lg text-xs font-semibold bg-rose-50 border border-rose-200 text-rose-700 hover:bg-rose-100 transition-colors disabled:opacity-50"
              >
                Remove
              </button>
            </div>
          </div>
        )}
      </div>

      {/* Actions */}
      <div
        className={`${
          compact ? "sm:col-span-2 justify-end" : "sm:col-span-2 lg:col-span-4"
        } flex items-center gap-3 pt-2 border-t border-slate-100`}
      >
        {onCancel && (
          <button
            type="button"
            disabled={isProcessing}
            onClick={onCancel}
            className="px-5 py-2.5 rounded-lg font-semibold text-sm bg-slate-100 hover:bg-slate-200 text-slate-700 disabled:opacity-50"
          >
            Cancel
          </button>
        )}
        <button
          type="submit"
          disabled={isProcessing}
          className={`px-7 py-2.5 rounded-lg font-semibold text-sm transition-colors shadow-sm text-white disabled:bg-slate-200 disabled:text-slate-400 disabled:cursor-not-allowed ${
            isDepositType
              ? "bg-amber-600 hover:bg-amber-700"
              : "bg-indigo-600 hover:bg-indigo-700"
          }`}
        >
          {isProcessing
            ? "Saving..."
            : isDepositType
              ? "Save Deposit Expense"
              : "Save Store Expense"}
        </button>
      </div>
    </form>
  );
}
