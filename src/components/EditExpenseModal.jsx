// src/components/EditExpenseModal.jsx
import React, { useState, useEffect, useRef, useCallback } from "react";
import toast from "react-hot-toast";
import { num } from "../utils/utils.js";
import NumericInput from "./NumericInput.jsx";

export function isBookClosedError(err) {
  const code = err?.response?.data?.error || err?.error;
  const msg = String(err?.response?.data?.message || err?.message || "");
  return code === "BOOK_CLOSED" || msg.toLowerCase().includes("book closed");
}

export function getExpenseErrorMessage(err, fallback) {
  return (
    err?.response?.data?.error ||
    err?.response?.data?.message ||
    err?.message ||
    fallback
  );
}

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

export default function EditExpenseModal({ isOpen, onClose, expense, onSave }) {
  const [amount, setAmount] = useState("");
  const [expFile, setExpFile] = useState(null);
  const [previewUrl, setPreviewUrl] = useState(null);
  const [isDragging, setIsDragging] = useState(false);
  const [isSaving, setIsSaving] = useState(false);

  const fileInputRef = useRef(null);
  const dragCounterRef = useRef(0);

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

  useEffect(() => {
    if (!expense) return;
    const raw = num(expense.amount_numeric ?? expense.amount);
    const initial = Math.abs(raw);
    setAmount(initial !== 0 ? String(initial) : "");
    setExpFile(null);
    setIsDragging(false);
    dragCounterRef.current = 0;
  }, [expense]);

  // Generate & clean up image preview URL
  useEffect(() => {
    if (!expFile || !String(expFile.type || "").startsWith("image/")) {
      setPreviewUrl(null);
      return;
    }
    const url = URL.createObjectURL(expFile);
    setPreviewUrl(url);
    return () => URL.revokeObjectURL(url);
  }, [expFile]);

  // Close on Escape
  useEffect(() => {
    if (!isOpen) return;
    const onKeyDown = (e) => {
      if (e.key === "Escape" && !isSaving) onClose();
    };
    window.addEventListener("keydown", onKeyDown);
    return () => window.removeEventListener("keydown", onKeyDown);
  }, [isOpen, isSaving, onClose]);

  // Paste files/screenshots anywhere while modal is open
  useEffect(() => {
    if (!isOpen) return;
    const onWindowPaste = (e) => {
      if (isSaving) return;
      const items = Array.from(e.clipboardData?.items || []);
      const fileItem = items.find((item) => item.kind === "file");
      if (!fileItem) return;

      const rawFile = fileItem.getAsFile();
      if (!rawFile) return;

      e.preventDefault();
      attachFile(buildPastedFile(rawFile), "paste");
    };

    window.addEventListener("paste", onWindowPaste);
    return () => window.removeEventListener("paste", onWindowPaste);
  }, [isOpen, isSaving, attachFile]);

  if (!isOpen || !expense) return null;

  const handleAmountChange = (e) => {
    const cleaned = e.target.value.replace(/[^0-9.,$]/g, "");
    const stripped = cleaned.replace(/[$,\s]/g, "");
    const validFormat = /^\d*\.?\d{0,2}$/;

    if (validFormat.test(stripped) || cleaned === "") {
      setAmount(cleaned);
    }
  };

  const handleDragEnter = (e) => {
    e.preventDefault();
    e.stopPropagation();
    if (isSaving) return;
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
    if (isSaving) return;

    const droppedFile = e.dataTransfer?.files?.[0];
    if (droppedFile) attachFile(droppedFile, "drop");
  };

  const parsedAmount = parseFloat(amount.replace(/[$,\s]/g, "")) || 0;
  const existingReceiptUrl =
    expense.upload_url || expense.uploadurl || expense.receipt_url || "";
  const hasExistingReceipt = Boolean(existingReceiptUrl);
  const isImportant =
    String(expense.category || "").toLowerCase() === "important";
  const exceedsImportantCap = isImportant && parsedAmount > 100;
  const fileExt = expFile
    ? String(expFile.name || "")
        .split(".")
        .pop()
        .toUpperCase()
    : "";

  const handleSubmit = async (e) => {
    e.preventDefault();
    if (isSaving) return;

    if (Number.isNaN(parsedAmount) || parsedAmount <= 0) {
      toast.error("Enter a valid dollar amount.");
      return;
    }
    if (exceedsImportantCap) {
      toast.error("Important expenses are capped at $100.");
      return;
    }

    setIsSaving(true);
    try {
      await onSave(expense.id, parsedAmount, expFile);
    } finally {
      setIsSaving(false);
    }
  };

  return (
    <div
      role="dialog"
      aria-modal="true"
      aria-labelledby="edit-expense-modal-title"
      className="fixed inset-0 z-50 flex items-center justify-center bg-slate-900/50 backdrop-blur-sm p-4"
      onClick={(e) => {
        if (e.target === e.currentTarget && !isSaving) onClose();
      }}
    >
      <form
        onSubmit={handleSubmit}
        className="bg-white rounded-2xl shadow-2xl border border-slate-200 w-full max-w-md overflow-hidden"
      >
        <div className="px-6 py-4 border-b border-slate-100 bg-slate-50/80 flex items-center justify-between gap-3">
          <div>
            <h3
              id="edit-expense-modal-title"
              className="text-base font-bold text-slate-800"
            >
              Edit Expense Amount &amp; Receipt
            </h3>
            <p className="text-xs text-slate-500 mt-0.5 capitalize">
              #{expense.id} &bull;{" "}
              {expense.category?.replace(/_/g, " ") || "Expense"} &bull;{" "}
              {expense.store || "No Store"}
            </p>
          </div>
          <button
            type="button"
            aria-label="Close modal"
            disabled={isSaving}
            onClick={onClose}
            className="text-slate-400 hover:text-slate-600 hover:bg-slate-200/70 p-1.5 rounded-full transition-colors disabled:opacity-50"
          >
            ✕
          </button>
        </div>

        <div className="p-6 space-y-5">
          {/* Amount */}
          <div>
            <label className="block text-[11px] uppercase font-bold text-slate-500 mb-1.5 tracking-wider">
              Amount *
              {isImportant && (
                <span className="text-rose-600 normal-case tracking-normal ml-1">
                  (max $100)
                </span>
              )}
            </label>
            <div className="relative">
              <span className="pointer-events-none absolute inset-y-0 left-0 flex items-center pl-3.5 text-slate-400 font-mono text-base font-semibold">
                $
              </span>
              <NumericInput
                min="0.01"
                value={amount}
                disabled={isSaving}
                onChange={handleAmountChange}
                className={`border rounded-lg pl-8 pr-3 py-2.5 text-base w-full outline-none font-mono transition-colors focus:ring-2 ${
                  exceedsImportantCap
                    ? "border-rose-400 bg-rose-50 focus:ring-rose-500/20"
                    : "border-slate-300 focus:border-indigo-500 focus:ring-indigo-500/20"
                }`}
                placeholder="0.00"
                autoFocus
              />
            </div>
            {exceedsImportantCap && (
              <p className="mt-1 text-xs text-rose-600 font-medium">
                Important expenses can&apos;t exceed $100.
              </p>
            )}
          </div>

          {/* Upgraded Drag & Drop + Paste Upload */}
          <div>
            <div className="flex items-center justify-between mb-1.5">
              <label className="block text-[11px] uppercase font-bold text-slate-500 tracking-wider">
                {hasExistingReceipt
                  ? "Replace Receipt"
                  : "Receipt / Attachment"}{" "}
                <span className="text-slate-400 font-medium normal-case tracking-normal ml-1">
                  (Optional)
                </span>
              </label>
              <span className="text-[10px] text-slate-400">
                <kbd className="px-1 py-0.5 font-mono bg-slate-100 border border-slate-200 rounded text-slate-600">
                  Ctrl+V
                </kbd>{" "}
                to paste
              </span>
            </div>

            {hasExistingReceipt && !expFile && (
              <div className="mb-2 flex items-center justify-between px-3 py-1.5 rounded-lg bg-emerald-50/70 border border-emerald-200/80 text-xs">
                <span className="text-emerald-800 font-medium">
                  Existing receipt on file
                </span>
                <a
                  href={existingReceiptUrl}
                  target="_blank"
                  rel="noopener noreferrer"
                  className="text-emerald-700 font-semibold hover:underline"
                >
                  View current ↗
                </a>
              </div>
            )}

            <input
              type="file"
              ref={fileInputRef}
              disabled={isSaving}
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
                onClick={() => !isSaving && fileInputRef.current?.click()}
                onKeyDown={(e) => {
                  if ((e.key === "Enter" || e.key === " ") && !isSaving) {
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
                } ${isSaving ? "opacity-50 pointer-events-none" : ""}`}
              >
                <div className="flex flex-col items-center gap-2">
                  <div
                    className={`w-9 h-9 rounded-full flex items-center justify-center transition-colors ${
                      isDragging
                        ? "bg-indigo-600 text-white"
                        : "bg-white border border-slate-200 text-slate-500 group-hover:text-indigo-600 group-hover:border-indigo-200"
                    }`}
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
                        d="M4 16v1a3 3 0 003 3h10a3 3 0 003-3v-1m-4-8l-4-4m0 0L8 8m4-4v12"
                      />
                    </svg>
                  </div>
                  <div>
                    <p className="text-xs font-semibold text-slate-700">
                      {isDragging ? (
                        <span className="text-indigo-700">
                          Drop file to attach
                        </span>
                      ) : (
                        <>
                          <span className="text-indigo-600 group-hover:underline">
                            Click to upload
                          </span>
                          , drag &amp; drop, or paste
                        </>
                      )}
                    </p>
                    <p className="text-[11px] text-slate-400 mt-0.5">
                      JPG, PNG, WebP, PDF, CSV, or Excel (max 10 MB)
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
                      alt="New receipt preview"
                      className="w-11 h-11 rounded-lg object-cover border border-slate-200 bg-white shrink-0"
                    />
                  ) : (
                    <div className="w-11 h-11 rounded-lg bg-indigo-50 border border-indigo-100 text-indigo-700 flex items-center justify-center font-mono text-[11px] font-bold shrink-0">
                      {fileExt || "FILE"}
                    </div>
                  )}
                  <div className="min-w-0">
                    <p className="text-xs font-semibold text-slate-800 truncate">
                      {expFile.name}
                    </p>
                    <p className="text-[11px] text-slate-500">
                      {formatFileSize(expFile.size)} &bull; Ready to upload
                    </p>
                  </div>
                </div>

                <div className="flex items-center gap-1.5 shrink-0">
                  <button
                    type="button"
                    disabled={isSaving}
                    onClick={() => fileInputRef.current?.click()}
                    className="px-2.5 py-1 rounded-lg text-[11px] font-semibold bg-white border border-slate-200 text-slate-700 hover:bg-slate-100 transition-colors disabled:opacity-50"
                  >
                    Replace
                  </button>
                  <button
                    type="button"
                    disabled={isSaving}
                    onClick={clearFile}
                    className="px-2.5 py-1 rounded-lg text-[11px] font-semibold bg-rose-50 border border-rose-200 text-rose-700 hover:bg-rose-100 transition-colors disabled:opacity-50"
                  >
                    Remove
                  </button>
                </div>
              </div>
            )}
          </div>
        </div>

        <div className="px-6 py-4 border-t border-slate-100 bg-slate-50/80 flex justify-end gap-2.5">
          <button
            type="button"
            onClick={onClose}
            disabled={isSaving}
            className="px-4 py-2 rounded-lg font-semibold text-sm text-slate-600 hover:bg-slate-200/80 transition-colors disabled:opacity-50"
          >
            Cancel
          </button>
          <button
            type="submit"
            disabled={isSaving || parsedAmount <= 0 || exceedsImportantCap}
            className="px-5 py-2 rounded-lg font-semibold text-sm bg-indigo-600 text-white hover:bg-indigo-700 transition-colors shadow-sm disabled:opacity-50 disabled:cursor-not-allowed"
          >
            {isSaving ? "Saving..." : "Save Changes"}
          </button>
        </div>
      </form>
    </div>
  );
}
