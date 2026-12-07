// src/components/ChargebackEntryModal.jsx
import React, { useState, useEffect, useMemo } from "react";
import toast from "react-hot-toast";
import api from "../services/api.js";
import { fmt2, num, todayCST } from "../utils/utils.js";
import NumericInput from "./NumericInput.jsx";

export default function ChargebackEntryModal({
  isOpen,
  onClose,
  onSuccess,
  onBookClosed,
  marketId,
  availableStores = [],
  initialData = null,
}) {
  const isEdit = Boolean(initialData?.id);
  const targetMarketId = initialData?.market_id || marketId || "";

  const [storeId, setStoreId] = useState("");
  const [date, setDate] = useState(todayCST());
  const [amount, setAmount] = useState("");
  const [selectedEmpIds, setSelectedEmpIds] = useState([]);
  const [notes, setNotes] = useState("");
  const [status, setStatus] = useState("pending");

  const [employees, setEmployees] = useState([]);
  const [empSearch, setEmpSearch] = useState("");
  const [isLoadingEmps, setIsLoadingEmps] = useState(false);
  const [isSubmitting, setIsSubmitting] = useState(false);

  // Sync initial data when modal opens
  useEffect(() => {
    if (!isOpen) return;
    setStoreId(initialData?.store_id ? String(initialData.store_id) : "");
    setDate(
      initialData?.date ? String(initialData.date).split("T")[0] : todayCST(),
    );
    setAmount(
      initialData?.chargeback_amount !== undefined &&
        initialData?.chargeback_amount !== null
        ? String(initialData.chargeback_amount)
        : "",
    );
    setSelectedEmpIds(
      Array.isArray(initialData?.employee_ids)
        ? initialData.employee_ids.map(Number)
        : [],
    );
    setNotes(initialData?.notes || "");
    setStatus(initialData?.status || "pending");
    setEmpSearch("");
  }, [isOpen, initialData]);

  // Escape key support
  useEffect(() => {
    if (!isOpen) return;
    const onKeyDown = (e) => {
      if (e.key === "Escape" && !isSubmitting) onClose?.();
    };
    window.addEventListener("keydown", onKeyDown);
    return () => window.removeEventListener("keydown", onKeyDown);
  }, [isOpen, isSubmitting, onClose]);

  // Load all employees across the selected market (supports multi-store staff)
  useEffect(() => {
    let active = true;
    if (!isOpen || !targetMarketId) {
      setEmployees([]);
      return;
    }

    setIsLoadingEmps(true);
    api
      .request(`admin/employees?market_id=${targetMarketId}&limit=200`)
      .then((res) => {
        if (!active) return;
        const list = Array.isArray(res) ? res : res?.data || [];
        setEmployees(list);
      })
      .catch(() => {
        if (active) setEmployees([]);
      })
      .finally(() => {
        if (active) setIsLoadingEmps(false);
      });

    return () => {
      active = false;
    };
  }, [isOpen, targetMarketId]);

  const toggleEmployee = (empId) => {
    const idNum = Number(empId);
    setSelectedEmpIds((prev) =>
      prev.includes(idNum)
        ? prev.filter((id) => id !== idNum)
        : [...prev, idNum],
    );
  };

  // Filter active employees (+ any already-selected inactive employee on edit),
  // apply search, and sort selected-store employees first
  const visibleEmployees = useMemo(() => {
    const q = empSearch.trim().toLowerCase();
    const selectedSet = new Set(selectedEmpIds);

    return employees
      .filter((emp) => {
        const idNum = Number(emp.id);
        if (emp.is_active === false && !selectedSet.has(idNum)) return false;
        if (!q) return true;
        const hay = [
          emp.full_name,
          emp.name,
          emp.store_name,
          emp.employee_code,
          emp.ntid,
        ]
          .filter(Boolean)
          .join(" ")
          .toLowerCase();
        return hay.includes(q);
      })
      .sort((a, b) => {
        const aSelected = selectedSet.has(Number(a.id)) ? 1 : 0;
        const bSelected = selectedSet.has(Number(b.id)) ? 1 : 0;
        if (aSelected !== bSelected) return bSelected - aSelected;

        const aSameStore =
          storeId && String(a.store_id) === String(storeId) ? 1 : 0;
        const bSameStore =
          storeId && String(b.store_id) === String(storeId) ? 1 : 0;
        if (aSameStore !== bSameStore) return bSameStore - aSameStore;

        return String(a.full_name || a.name || "").localeCompare(
          String(b.full_name || b.name || ""),
        );
      });
  }, [employees, empSearch, selectedEmpIds, storeId]);

  const splitAmount = useMemo(() => {
    const total = num(amount);
    if (total <= 0 || selectedEmpIds.length === 0) return 0;
    return total / selectedEmpIds.length;
  }, [amount, selectedEmpIds]);

  const handleSubmit = async (e) => {
    e.preventDefault();
    if (isSubmitting) return;

    if (!targetMarketId) return toast.error("Please select a market.");
    if (!storeId) return toast.error("Please select a store.");
    if (!date) return toast.error("Date is required.");
    if (num(amount) <= 0) {
      return toast.error("Chargeback amount must be greater than $0.");
    }
    if (selectedEmpIds.length === 0) {
      return toast.error("Select at least one responsible employee.");
    }

    setIsSubmitting(true);
    const toastId = toast.loading(
      isEdit ? "Updating chargeback..." : "Saving chargeback...",
    );

    try {
      const payload = {
        market_id: Number(targetMarketId),
        store_id: Number(storeId),
        pos_data_id: initialData?.pos_data_id || null,
        date,
        chargeback_amount: num(amount),
        employee_ids: selectedEmpIds,
        notes: notes.trim(),
        ...(isEdit ? { status } : {}),
      };

      if (isEdit) {
        await api.updateChargeback(initialData.id, payload);
        toast.success("Chargeback updated.", { id: toastId });
      } else {
        await api.createChargeback(payload);
        toast.success("Chargeback logged.", { id: toastId });
      }

      onSuccess?.();
      onClose?.();
    } catch (err) {
      const errMsg = err?.message || "";
      if (
        err?.error === "BOOK_CLOSED" ||
        errMsg.toLowerCase().includes("book closed")
      ) {
        toast.dismiss(toastId);
        onClose?.();
        onBookClosed?.();
      } else {
        toast.error(errMsg || "Failed to save chargeback.", { id: toastId });
      }
    } finally {
      setIsSubmitting(false);
    }
  };

  if (!isOpen) return null;

  return (
    <div
      role="dialog"
      aria-modal="true"
      aria-label={
        isEdit ? `Edit Chargeback #${initialData.id}` : "Log Chargeback"
      }
      className="fixed inset-0 z-[70] flex items-center justify-center bg-slate-900/60 backdrop-blur-sm p-4 overflow-y-auto"
      onClick={(e) => {
        if (e.target === e.currentTarget && !isSubmitting) onClose?.();
      }}
    >
      <div className="bg-white rounded-2xl shadow-2xl w-full max-w-lg p-6 border-t-4 border-rose-500 my-auto">
        <div className="flex items-center justify-between mb-4 border-b border-slate-100 pb-3">
          <div>
            <h3 className="text-lg font-extrabold text-slate-800">
              {isEdit ? `Edit Chargeback #${initialData.id}` : "Log Chargeback"}
            </h3>
            <p className="text-xs text-slate-500">
              Assign unresolved daily sales shortage to one or more market
              employees.
            </p>
          </div>
          <button
            type="button"
            disabled={isSubmitting}
            onClick={onClose}
            aria-label="Close modal"
            className="text-slate-400 hover:text-slate-600 p-1.5 rounded-full hover:bg-slate-100 disabled:opacity-50"
          >
            ✕
          </button>
        </div>

        <form onSubmit={handleSubmit} className="space-y-4">
          <div className="grid grid-cols-1 sm:grid-cols-2 gap-4">
            <div>
              <label className="block text-[11px] font-bold text-slate-500 uppercase mb-1">
                Date *
              </label>
              <input
                type="date"
                value={date}
                onChange={(e) => setDate(e.target.value)}
                disabled={Boolean(initialData?.pos_data_id) || isSubmitting}
                className="w-full border border-slate-300 rounded-lg px-3 py-2 text-sm outline-none focus:ring-2 focus:ring-rose-500 disabled:bg-slate-50"
                required
              />
            </div>

            <div>
              <label className="block text-[11px] font-bold text-slate-500 uppercase mb-1">
                Store *
              </label>
              <select
                value={storeId}
                onChange={(e) => setStoreId(e.target.value)}
                disabled={
                  Boolean(initialData?.pos_data_id) || isEdit || isSubmitting
                }
                className="w-full border border-slate-300 rounded-lg px-3 py-2 text-sm outline-none focus:ring-2 focus:ring-rose-500 bg-white disabled:bg-slate-50"
                required
              >
                <option value="">Select Store...</option>
                {availableStores.map((s) => (
                  <option key={s.id} value={String(s.id)}>
                    {s.name} {s.code ? `(${s.code})` : ""}
                  </option>
                ))}
              </select>
            </div>
          </div>

          <div className="grid grid-cols-1 sm:grid-cols-2 gap-4">
            <div>
              <label className="block text-[11px] font-bold text-slate-500 uppercase mb-1">
                Chargeback Amount ($) *
              </label>
              <NumericInput
                step="0.01"
                min="0.01"
                disabled={isSubmitting}
                value={amount}
                onChange={(e) => setAmount(e.target.value)}
                placeholder="0.00"
                className="w-full border border-slate-300 rounded-lg px-3 py-2 text-sm font-mono font-bold text-rose-700 outline-none focus:ring-2 focus:ring-rose-500"
                required
              />
            </div>

            {isEdit && (
              <div>
                <label className="block text-[11px] font-bold text-slate-500 uppercase mb-1">
                  Status
                </label>
                <select
                  value={status}
                  disabled={isSubmitting}
                  onChange={(e) => setStatus(e.target.value)}
                  className="w-full border border-slate-300 rounded-lg px-3 py-2 text-sm bg-white font-semibold outline-none focus:ring-2 focus:ring-rose-500"
                >
                  <option value="pending">Pending</option>
                  <option value="resolved">Resolved</option>
                  <option value="deducted">Deducted</option>
                </select>
              </div>
            )}
          </div>

          {/* Market-Wide Multi-Employee Selector */}
          <div>
            <div className="flex items-center justify-between mb-1.5">
              <label className="text-[11px] font-bold text-slate-500 uppercase">
                Responsible Employees * ({selectedEmpIds.length} selected)
              </label>
              {splitAmount > 0 && (
                <span className="text-[11px] font-mono font-bold text-rose-600 bg-rose-50 px-2 py-0.5 rounded">
                  ${fmt2(splitAmount)} / employee
                </span>
              )}
            </div>

            {!targetMarketId ? (
              <div className="p-3 rounded-lg bg-slate-50 border border-slate-200 text-xs text-slate-500">
                Select a market to view employees.
              </div>
            ) : isLoadingEmps ? (
              <div className="p-3 rounded-lg bg-slate-50 border border-slate-200 space-y-2 animate-pulse">
                <div className="h-3.5 bg-slate-200 rounded w-1/2" />
                <div className="h-3.5 bg-slate-200 rounded w-2/3" />
              </div>
            ) : employees.length === 0 ? (
              <div className="p-3 rounded-lg bg-amber-50 border border-amber-200 text-xs text-amber-700">
                No employees found in this market.
              </div>
            ) : (
              <div className="space-y-2">
                <input
                  type="text"
                  value={empSearch}
                  onChange={(e) => setEmpSearch(e.target.value)}
                  placeholder="Search market employees by name, store, or ID..."
                  className="w-full border border-slate-200 rounded-lg px-3 py-1.5 text-xs outline-none focus:ring-2 focus:ring-rose-500 bg-white"
                />
                <div className="max-h-44 overflow-y-auto border border-slate-200 rounded-lg p-2 space-y-1 bg-slate-50/40">
                  {visibleEmployees.length === 0 ? (
                    <p className="text-xs text-slate-400 text-center py-3">
                      No matching employees.
                    </p>
                  ) : (
                    visibleEmployees.map((emp) => {
                      const idNum = Number(emp.id);
                      const checked = selectedEmpIds.includes(idNum);
                      const isHomeStore =
                        storeId && String(emp.store_id) === String(storeId);
                      return (
                        <label
                          key={idNum}
                          className={`flex items-center gap-2.5 px-2.5 py-1.5 rounded-md cursor-pointer text-xs transition-colors ${
                            checked
                              ? "bg-rose-50 text-rose-900 font-bold border border-rose-200"
                              : "hover:bg-slate-100 text-slate-700"
                          }`}
                        >
                          <input
                            type="checkbox"
                            disabled={isSubmitting}
                            checked={checked}
                            onChange={() => toggleEmployee(idNum)}
                            className="rounded text-rose-600 focus:ring-rose-500"
                          />
                          <span className="truncate">
                            {emp.full_name || emp.name}
                          </span>
                          {emp.store_name && (
                            <span
                              className={`text-[10px] px-1.5 py-0.5 rounded font-medium shrink-0 ${
                                isHomeStore
                                  ? "bg-indigo-100 text-indigo-700"
                                  : "bg-slate-200/70 text-slate-500"
                              }`}
                            >
                              {emp.store_name}
                            </span>
                          )}
                          {(emp.employee_code || emp.ntid) && (
                            <span className="text-[10px] font-mono text-slate-400 ml-auto shrink-0">
                              {emp.employee_code || emp.ntid}
                            </span>
                          )}
                        </label>
                      );
                    })
                  )}
                </div>
              </div>
            )}
          </div>

          <div>
            <label className="block text-[11px] font-bold text-slate-500 uppercase mb-1">
              Notes / Explanation
            </label>
            <textarea
              rows={3}
              disabled={isSubmitting}
              value={notes}
              onChange={(e) => setNotes(e.target.value)}
              placeholder="Explain the unresolved sales shortage..."
              className="w-full border border-slate-300 rounded-lg p-3 text-sm outline-none focus:ring-2 focus:ring-rose-500 resize-none"
            />
          </div>

          <div className="flex justify-end gap-3 pt-3 border-t border-slate-100">
            <button
              type="button"
              disabled={isSubmitting}
              onClick={onClose}
              className="px-4 py-2 bg-slate-100 hover:bg-slate-200 text-slate-700 rounded-lg text-sm font-bold disabled:opacity-50"
            >
              Cancel
            </button>
            <button
              type="submit"
              disabled={isSubmitting}
              className="px-5 py-2 bg-rose-600 hover:bg-rose-700 text-white rounded-lg text-sm font-bold shadow-sm disabled:opacity-50"
            >
              {isSubmitting
                ? "Saving..."
                : isEdit
                  ? "Update Chargeback"
                  : "Save Chargeback"}
            </button>
          </div>
        </form>
      </div>
    </div>
  );
}
