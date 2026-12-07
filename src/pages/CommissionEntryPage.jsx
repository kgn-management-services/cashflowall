// src/pages/CommissionEntryPage.jsx
import React, {
  useState,
  useEffect,
  useCallback,
  useMemo,
  useRef,
} from "react";
import { useNavigate } from "react-router-dom";
import { useForm, FormProvider } from "react-hook-form";
import toast from "react-hot-toast";
import { useGlobalState } from "../context/GlobalStateContext.jsx";
import { useAuth } from "../context/AuthContext.jsx";
import api from "../services/api.js";
import { todayCST, num, fmt2, downloadCSV, toISO } from "../utils/utils.js";
import {
  calculateCommissionTotals,
  packCommissionMetrics,
  METRO_AUTO_KEYS,
} from "../utils/commissionCalculator.js";
import CommissionForm from "../components/CommissionForm.jsx";
import CommissionPlanBuilderModal from "../components/CommissionPlanBuilderModal.jsx";
import BookClosedPopup from "../components/BookClosedPopup.jsx";
import {
  ModalShell,
  isBookClosedError,
  getCommissionErrorMessage,
} from "../components/CommissionActionModals.jsx";

const ROWS_PER_PAGE = 20;
const PLAN_ADMIN_ROLES = new Set([
  "admin",
  "super_admin",
  "expense_commission_manager",
]);
const TEXT_CSV_COLUMNS = new Set([
  "notes",
  "date_period",
  "acc_tier",
  "csat_score",
  "entry_reason",
]);

function parseCSVLine(line) {
  const values = [];
  let current = "";
  let inQuotes = false;

  for (let i = 0; i < line.length; i++) {
    const ch = line[i];
    if (ch === '"') {
      if (inQuotes && line[i + 1] === '"') {
        current += '"';
        i++;
      } else {
        inQuotes = !inQuotes;
      }
    } else if (ch === "," && !inQuotes) {
      values.push(current.trim());
      current = "";
    } else {
      current += ch;
    }
  }
  values.push(current.trim());
  return values;
}

function formatToDDMMYYYY(iso) {
  if (!iso) return "";
  const [y, m, d] = iso.split("-");
  return y && m && d ? `${d}-${m}-${y}` : iso;
}

export default function CommissionEntryPage() {
  const navigate = useNavigate();
  const { selectedMarket, selectedStore, markets, refreshPendingBadge } =
    useGlobalState();
  const { user } = useAuth();

  const canConfigurePlan = PLAN_ADMIN_ROLES.has(user?.role);

  const [activeConfig, setActiveConfig] = useState(null);
  const [isLoadingConfig, setIsLoadingConfig] = useState(true);
  const [isPlanBuilderOpen, setIsPlanBuilderOpen] = useState(false);

  const [rows, setRows] = useState([]);
  const [currentPage, setCurrentPage] = useState(1);
  const [totalPages, setTotalPages] = useState(1);
  const [pageTotal, setPageTotal] = useState(0);
  const [grandTotal, setGrandTotal] = useState(0);
  const [availableStores, setAvailableStores] = useState([]);
  const [availableEmployees, setAvailableEmployees] = useState([]);
  const [isLoadingHistory, setIsLoadingHistory] = useState(true);
  const [showClosedPopup, setShowClosedPopup] = useState(false);

  // Bulk upload state
  const fileInputRef = useRef(null);
  const fetchSeqRef = useRef(0);
  const [previewData, setPreviewData] = useState([]);
  const [skippedInvalidRows, setSkippedInvalidRows] = useState(0);
  const [isPreviewModalOpen, setIsPreviewModalOpen] = useState(false);
  const [isUploading, setIsUploading] = useState(false);
  const [uploadDate, setUploadDate] = useState(todayCST());

  const methods = useForm({
    defaultValues: {
      date: todayCST(),
      date_period_start: "",
      date_period_end: "",
      entry_reason: "",
      notes: "",
    },
    mode: "onChange",
  });

  const {
    handleSubmit,
    watch,
    reset,
    setValue,
    formState: { isSubmitting },
  } = methods;

  const watchedStoreId = watch("store_id");
  const watchedDate = watch("date");
  const formValues = watch();

  const calculations = useMemo(
    () =>
      calculateCommissionTotals(
        formValues,
        activeConfig?.calculator_key || "metro_telecom_v1",
        activeConfig?.schema_json || {},
      ),
    [formValues, activeConfig],
  );

  const marketName = useMemo(
    () =>
      markets?.find((m) => String(m.id) === String(selectedMarket))?.name ||
      "All Markets",
    [markets, selectedMarket],
  );

  const loadConfig = useCallback(async () => {
    setIsLoadingConfig(true);
    try {
      const cfg = await api.getCommissionConfig(selectedMarket || undefined);
      setActiveConfig(cfg);
    } catch {
      setActiveConfig(null);
    } finally {
      setIsLoadingConfig(false);
    }
  }, [selectedMarket]);

  useEffect(() => {
    loadConfig();
  }, [loadConfig]);

  // Load stores with cancellation guard
  useEffect(() => {
    let active = true;
    if (!selectedMarket) {
      setAvailableStores([]);
      return;
    }

    api
      .getStores(selectedMarket)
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
  }, [selectedMarket]);

  // Load employees for selected store
  useEffect(() => {
    let active = true;
    if (!watchedStoreId) {
      setAvailableEmployees([]);
      return;
    }

    api
      .getAdminEmployees(watchedStoreId)
      .then((res) => {
        if (active) {
          setAvailableEmployees(Array.isArray(res) ? res : res?.data || []);
        }
      })
      .catch(() => {
        if (active) setAvailableEmployees([]);
      });

    return () => {
      active = false;
    };
  }, [watchedStoreId]);

  useEffect(() => {
    if (selectedStore) setValue("store_id", selectedStore);
  }, [selectedStore, setValue]);

  const prevFilterKeyRef = useRef(
    `${selectedMarket}|${watchedStoreId}|${watchedDate}`,
  );

  const loadHistory = useCallback(
    async (pageOverride) => {
      const seq = ++fetchSeqRef.current;
      const targetPage = pageOverride ?? currentPage;
      setIsLoadingHistory(true);
      try {
        const response = await api.getCommissions({
          market_id: selectedMarket || undefined,
          store_id: watchedStoreId || undefined,
          date: watchedDate || undefined,
          page: targetPage,
          limit: ROWS_PER_PAGE,
        });

        if (seq !== fetchSeqRef.current) return;

        const dataRows = response.data || [];
        setRows(dataRows);
        setTotalPages(Math.max(1, response.pagination?.totalPages || 1));
        setGrandTotal(response.summary?.totals?.final_commission || 0);
        setPageTotal(
          dataRows.reduce((sum, r) => sum + num(r.final_commission), 0),
        );
      } catch (err) {
        if (seq !== fetchSeqRef.current) return;
        console.error(err);
        toast.error("Couldn't load recent commission entries.");
      } finally {
        if (seq === fetchSeqRef.current) setIsLoadingHistory(false);
      }
    },
    [selectedMarket, watchedStoreId, watchedDate, currentPage],
  );

  useEffect(() => {
    const key = `${selectedMarket}|${watchedStoreId}|${watchedDate}`;
    if (prevFilterKeyRef.current !== key) {
      prevFilterKeyRef.current = key;
      if (currentPage !== 1) {
        setCurrentPage(1);
        return;
      }
    }
    loadHistory();
  }, [selectedMarket, watchedStoreId, watchedDate, currentPage, loadHistory]);

  const onSubmit = async (data) => {
    if (!selectedMarket) {
      toast.error("Select a market from the top bar before saving.");
      return;
    }

    const storeId = parseInt(data.store_id, 10);
    const employeeId = parseInt(data.employee_id, 10);
    if (!Number.isInteger(storeId) || !Number.isInteger(employeeId)) {
      toast.error("Select both a store and an employee before saving.");
      return;
    }

    const toastId = toast.loading("Saving commission entry...");
    try {
      const datePeriod =
        data.date_period_start && data.date_period_end
          ? `${formatToDDMMYYYY(data.date_period_start)} to ${formatToDDMMYYYY(data.date_period_end)}`
          : data.date_period || "";

      const packedMetrics = packCommissionMetrics(
        data,
        activeConfig,
        calculations,
      );

      await api.createCommission({
        date: data.date,
        date_period: datePeriod,
        market_id: selectedMarket,
        store_id: storeId,
        employee_id: employeeId,
        config_id: activeConfig?.id || null,
        metrics: packedMetrics,
        total_commission: calculations.total_commission,
        final_commission: calculations.final_commission,
        entry_reason: data.entry_reason.trim(),
        notes: (data.notes || "").trim(),
      });

      toast.success("Commission entry saved.", { id: toastId });
      reset({
        date: data.date,
        store_id: data.store_id,
        date_period_start: data.date_period_start,
        date_period_end: data.date_period_end,
        employee_id: "",
        entry_reason: "",
        notes: "",
      });
      loadHistory(1);
      refreshPendingBadge?.();
    } catch (err) {
      if (isBookClosedError(err)) {
        toast.dismiss(toastId);
        setShowClosedPopup(true);
      } else {
        toast.error(
          getCommissionErrorMessage(
            err,
            "Couldn't save this commission entry.",
          ),
          { id: toastId },
        );
      }
    }
  };

  const downloadTemplate = () => {
    const calcKey = activeConfig?.calculator_key || "metro_telecom_v1";
    const dynamicKeys = [];
    (activeConfig?.schema_json?.sections || []).forEach((sec) => {
      (sec.fields || []).forEach((f) => {
        const isAuto =
          calcKey === "metro_telecom_v1"
            ? METRO_AUTO_KEYS.has(f.key)
            : f.role === "computed";
        if (!isAuto) dynamicKeys.push(f.key);
      });
    });

    const headers = [
      "store_id",
      "employee_id",
      "date_period",
      ...dynamicKeys,
      "notes",
      "entry_reason",
    ];
    downloadCSV("Commission_Upload_Template.csv", `${headers.join(",")}\n`);
    toast.success("CSV template downloaded.");
  };

  const handleFileUpload = (e) => {
    const file = e.target.files?.[0];
    if (!file) return;

    const reader = new FileReader();
    reader.onerror = () => {
      toast.error("Couldn't read that file. Please try selecting it again.");
      if (fileInputRef.current) fileInputRef.current.value = "";
    };

    reader.onload = (event) => {
      const text = String(event.target?.result || "");
      const lines = text.split(/\r?\n/).filter((l) => l.trim() !== "");
      if (lines.length < 2) {
        toast.error("This CSV needs a header row and at least one entry.");
        if (fileInputRef.current) fileInputRef.current.value = "";
        return;
      }

      const headers = parseCSVLine(lines[0]).map((h) => h.toLowerCase());
      const parsedRecords = [];
      let invalidCount = 0;

      for (let i = 1; i < lines.length; i++) {
        const values = parseCSVLine(lines[i]);
        const row = {};
        headers.forEach((h, idx) => {
          let val = values[idx] ?? "";
          if (!TEXT_CSV_COLUMNS.has(h)) val = val.replace(/[$,]/g, "");
          row[h] = val;
        });

        if (row.store_id && row.employee_id) {
          const calc = calculateCommissionTotals(
            row,
            activeConfig?.calculator_key || "metro_telecom_v1",
            activeConfig?.schema_json || {},
          );
          const metrics = packCommissionMetrics(row, activeConfig, calc);
          parsedRecords.push({
            store_id: row.store_id,
            employee_id: row.employee_id,
            date_period: row.date_period || "",
            notes: row.notes || "",
            entry_reason: row.entry_reason || "Bulk Upload",
            config_id: activeConfig?.id || null,
            metrics,
            total_commission: calc.total_commission,
            total_deductions: calc.total_deductions,
            reimbursements: calc.reimbursements,
            final_commission: calc.final_commission,
          });
        } else {
          invalidCount++;
        }
      }

      if (fileInputRef.current) fileInputRef.current.value = "";

      if (parsedRecords.length === 0) {
        toast.error(
          "No valid rows found. Make sure each row includes store_id and employee_id.",
        );
        return;
      }

      setPreviewData(parsedRecords);
      setSkippedInvalidRows(invalidCount);
      setIsPreviewModalOpen(true);
    };

    reader.readAsText(file);
  };

  const submitBulkUpload = async () => {
    if (!selectedMarket) {
      toast.error("Select a market from the top bar before uploading.");
      return;
    }
    if (previewData.length === 0 || isUploading) return;

    setIsUploading(true);
    const toastId = toast.loading(
      `Uploading ${previewData.length} commission entries...`,
    );
    try {
      const res = await api.bulkCreateCommission({
        market_id: selectedMarket,
        date: uploadDate,
        config_id: activeConfig?.id || null,
        records: previewData,
      });
      toast.success(
        res?.message || `Uploaded ${previewData.length} commission entries.`,
        { id: toastId },
      );
      setIsPreviewModalOpen(false);
      setPreviewData([]);
      setSkippedInvalidRows(0);
      loadHistory(1);
      refreshPendingBadge?.();
    } catch (err) {
      if (isBookClosedError(err)) {
        toast.dismiss(toastId);
        setIsPreviewModalOpen(false);
        setShowClosedPopup(true);
      } else {
        toast.error(
          getCommissionErrorMessage(
            err,
            "Bulk upload failed. Check your CSV and try again.",
          ),
          { id: toastId },
        );
      }
    } finally {
      setIsUploading(false);
    }
  };

  const previewTotal = useMemo(
    () => previewData.reduce((sum, r) => sum + num(r.final_commission), 0),
    [previewData],
  );

  return (
    <section className="p-4 sm:p-6 space-y-6 max-w-[1600px] mx-auto">
      {/* Header */}
      <div className="bg-white rounded-xl shadow-sm border border-slate-200 p-5 flex flex-col md:flex-row items-start md:items-center justify-between gap-4">
        <div>
          <h1 className="text-xl font-extrabold text-slate-800">
            Commission Entry
          </h1>
          <p className="text-sm text-slate-500">
            Log individual entries or bulk upload via CSV using your
            market&apos;s active plan.
          </p>
        </div>

        <div className="flex flex-wrap gap-2.5">
          {canConfigurePlan && (
            <button
              type="button"
              onClick={() => setIsPlanBuilderOpen(true)}
              className="px-4 py-2 bg-indigo-50 hover:bg-indigo-100 text-indigo-700 border border-indigo-200 rounded-lg text-sm font-semibold transition-colors"
            >
              {activeConfig ? "Configure Plan" : "Create Commission Plan"}
            </button>
          )}
          <button
            type="button"
            onClick={downloadTemplate}
            disabled={!activeConfig}
            className="px-4 py-2 border border-slate-300 text-slate-700 bg-white hover:bg-slate-50 rounded-lg text-sm font-semibold shadow-sm disabled:opacity-50"
          >
            Download CSV Template
          </button>
          <input
            type="file"
            accept=".csv"
            className="hidden"
            ref={fileInputRef}
            onChange={handleFileUpload}
          />
          <button
            type="button"
            onClick={() => fileInputRef.current?.click()}
            disabled={!activeConfig}
            className="px-4 py-2 bg-emerald-600 hover:bg-emerald-700 text-white rounded-lg text-sm font-semibold shadow-sm disabled:opacity-50"
          >
            Bulk Upload CSV
          </button>
        </div>
      </div>

      {/* Dynamic Single Entry Form */}
      {isLoadingConfig ? (
        <div className="bg-white rounded-xl border border-slate-200 p-6 space-y-4">
          <div className="h-6 w-56 bg-slate-200 rounded animate-pulse" />
          <div className="h-32 bg-slate-100 rounded-lg animate-pulse" />
        </div>
      ) : !activeConfig ? (
        <div className="bg-amber-50 rounded-xl border border-amber-200 p-6 flex flex-col sm:flex-row sm:items-center justify-between gap-4">
          <div>
            <p className="text-sm font-bold text-amber-900">
              No active commission plan configured yet
            </p>
            <p className="text-xs text-amber-800 mt-0.5">
              Set up a company default or market-specific plan to start logging
              commissions.
            </p>
          </div>
          {canConfigurePlan && (
            <button
              type="button"
              onClick={() => setIsPlanBuilderOpen(true)}
              className="px-4 py-2 rounded-lg bg-indigo-600 hover:bg-indigo-700 text-white text-xs font-semibold shrink-0"
            >
              Create Commission Plan
            </button>
          )}
        </div>
      ) : (
        <FormProvider {...methods}>
          <form onSubmit={handleSubmit(onSubmit)}>
            <CommissionForm
              config={activeConfig}
              calculations={calculations}
              availableStores={availableStores}
              availableEmployees={availableEmployees}
              market={marketName}
              isSaving={isSubmitting}
            />
          </form>
        </FormProvider>
      )}

      {/* Submission History Table */}
      <div className="bg-white rounded-xl shadow-sm border border-slate-200 p-4">
        <div className="flex flex-col sm:flex-row items-start sm:items-center justify-between mb-4 gap-2">
          <div className="flex items-center gap-3 flex-wrap">
            <h2 className="text-lg font-bold text-slate-800">
              Submission History
              {watchedDate && (
                <span className="text-indigo-600 ml-1.5">
                  for {watchedDate}
                </span>
              )}
            </h2>
            <span className="text-xs font-semibold bg-slate-100 text-slate-600 px-3 py-1 rounded-full">
              {isLoadingHistory ? "Loading..." : `${rows.length} shown`}
            </span>
          </div>
          <span className="text-sm font-bold bg-indigo-50 text-indigo-700 border border-indigo-100 px-4 py-1.5 rounded-full">
            Filtered Total: ${fmt2(grandTotal)}
          </span>
        </div>

        <div className="overflow-x-auto rounded-lg border border-slate-200">
          <table className="w-full text-left text-xs whitespace-nowrap">
            <thead className="bg-slate-50 text-slate-500 font-bold uppercase tracking-wider border-b border-slate-200">
              <tr>
                <th className="px-4 py-3">Date / Period</th>
                <th className="px-4 py-3">Market / Store</th>
                <th className="px-4 py-3">Employee</th>
                <th className="px-4 py-3">Plan</th>
                <th className="px-4 py-3 text-right">Gross Comm</th>
                <th className="px-4 py-3 text-right bg-indigo-50 text-indigo-900">
                  Final Comm
                </th>
                <th className="px-4 py-3 text-center">Status</th>
              </tr>
            </thead>
            <tbody className="divide-y divide-slate-100">
              {isLoadingHistory ? (
                Array.from({ length: 5 }).map((_, rIdx) => (
                  <tr key={rIdx} className="h-12">
                    {Array.from({ length: 7 }).map((__, cIdx) => (
                      <td key={cIdx} className="px-4 py-3">
                        <div className="h-3.5 bg-slate-200/80 rounded animate-pulse w-full max-w-[100px]" />
                      </td>
                    ))}
                  </tr>
                ))
              ) : rows.length === 0 ? (
                <tr>
                  <td colSpan={7} className="py-10 text-center text-slate-500">
                    No commission entries logged for this date yet.
                  </td>
                </tr>
              ) : (
                rows.map((r) => (
                  <tr
                    key={r.id}
                    onClick={() =>
                      navigate(`/cashflow/commission-history/${r.id}`, {
                        state: { commission: r },
                      })
                    }
                    className="hover:bg-indigo-50/40 cursor-pointer transition-colors"
                  >
                    <td className="px-4 py-2.5">
                      <div className="font-medium text-slate-700">
                        {toISO(r.date)}
                      </div>
                      <div className="text-[10px] font-semibold text-indigo-600">
                        {r.date_period || "—"}
                      </div>
                    </td>
                    <td className="px-4 py-2.5">
                      <div className="font-semibold text-slate-800">
                        {r.store || "—"}
                      </div>
                      <div className="text-[10px] text-slate-400">
                        {r.market || "—"}
                      </div>
                    </td>
                    <td className="px-4 py-2.5 font-medium text-slate-800">
                      {r.employee_name || r.employee_id}
                    </td>
                    <td className="px-4 py-2.5">
                      <span className="px-2 py-0.5 rounded bg-slate-100 text-slate-600 text-[10px] font-semibold">
                        {r.config_name || "Standard"}
                      </span>
                    </td>
                    <td className="px-4 py-2.5 text-right font-mono">
                      ${fmt2(r.total_commission)}
                    </td>
                    <td className="px-4 py-2.5 text-right bg-indigo-50/30 font-extrabold text-indigo-800 font-mono">
                      ${fmt2(r.final_commission)}
                    </td>
                    <td className="px-4 py-2.5 text-center">
                      <span
                        className={`px-2 py-0.5 rounded text-[10px] font-bold uppercase ${
                          r.status === "approved"
                            ? "bg-emerald-100 text-emerald-700"
                            : r.status === "rejected"
                              ? "bg-rose-100 text-rose-700"
                              : "bg-amber-100 text-amber-800"
                        }`}
                      >
                        {r.status || "pending"}
                      </span>
                    </td>
                  </tr>
                ))
              )}
            </tbody>
            <tfoot>
              <tr className="bg-indigo-50/30 border-t border-indigo-100 uppercase">
                <td
                  colSpan={5}
                  className="px-4 py-3 text-right font-bold text-indigo-900"
                >
                  Page Total:
                </td>
                <td className="px-4 py-3 text-right font-extrabold text-indigo-900 font-mono">
                  ${fmt2(pageTotal)}
                </td>
                <td />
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
              onClick={() => setCurrentPage((p) => Math.max(1, p - 1))}
              disabled={currentPage <= 1 || isLoadingHistory}
              className="px-4 py-1.5 bg-slate-100 hover:bg-slate-200 text-slate-700 rounded-md text-xs font-semibold disabled:opacity-50"
            >
              Previous
            </button>
            <button
              type="button"
              onClick={() => setCurrentPage((p) => Math.min(totalPages, p + 1))}
              disabled={currentPage >= totalPages || isLoadingHistory}
              className="px-4 py-1.5 bg-slate-100 hover:bg-slate-200 text-slate-700 rounded-md text-xs font-semibold disabled:opacity-50"
            >
              Next
            </button>
          </div>
        </div>
      </div>

      {/* Bulk Upload Preview Modal */}
      <ModalShell
        isOpen={isPreviewModalOpen}
        onClose={() => setIsPreviewModalOpen(false)}
        disabled={isUploading}
        maxWidth="max-w-5xl"
      >
        <div className="flex flex-col sm:flex-row justify-between sm:items-center border-b border-slate-100 pb-4 mb-4 gap-3">
          <div>
            <h2 className="text-xl font-extrabold text-slate-800">
              Preview Bulk Upload
            </h2>
            <p className="text-sm text-slate-500">
              Plan: <strong>{activeConfig?.name}</strong>
              {skippedInvalidRows > 0 && (
                <span className="text-amber-700 font-semibold ml-2">
                  ({skippedInvalidRows} row{skippedInvalidRows > 1 ? "s" : ""}{" "}
                  skipped due to missing store or employee ID)
                </span>
              )}
            </p>
          </div>
          <div className="flex items-center gap-2.5">
            <label className="text-sm font-semibold text-slate-600">
              Entry Date:
            </label>
            <input
              type="date"
              value={uploadDate}
              disabled={isUploading}
              onChange={(e) => setUploadDate(e.target.value)}
              className="border border-slate-300 rounded-lg px-3 py-1.5 text-sm outline-none focus:ring-2 focus:ring-emerald-500"
            />
          </div>
        </div>

        <div className="max-h-[55vh] overflow-auto border border-slate-200 rounded-lg">
          <table className="w-full text-left text-xs whitespace-nowrap">
            <thead className="bg-slate-50 text-slate-500 font-bold uppercase sticky top-0">
              <tr>
                <th className="px-4 py-3">Store</th>
                <th className="px-4 py-3">Employee ID</th>
                <th className="px-4 py-3 text-right">Gross Comm</th>
                <th className="px-4 py-3 text-right text-rose-600">
                  Deductions
                </th>
                <th className="px-4 py-3 text-right text-emerald-600">
                  Reimburse
                </th>
                <th className="px-4 py-3 text-right bg-indigo-50 text-indigo-800">
                  Final Comm
                </th>
              </tr>
            </thead>
            <tbody className="divide-y divide-slate-100">
              {previewData.map((row, idx) => (
                <tr key={`${row.store_id}-${row.employee_id}-${idx}`}>
                  <td className="px-4 py-2 font-mono">
                    {availableStores.find(
                      (s) => String(s.id) === String(row.store_id),
                    )?.name || `Store #${row.store_id}`}
                  </td>
                  <td className="px-4 py-2 font-mono">{row.employee_id}</td>
                  <td className="px-4 py-2 text-right font-mono">
                    ${fmt2(row.total_commission)}
                  </td>
                  <td className="px-4 py-2 text-right font-mono text-rose-600">
                    -${fmt2(row.total_deductions)}
                  </td>
                  <td className="px-4 py-2 text-right font-mono text-emerald-600">
                    +${fmt2(row.reimbursements)}
                  </td>
                  <td className="px-4 py-2 text-right font-mono font-extrabold text-indigo-700 bg-indigo-50/30">
                    ${fmt2(row.final_commission)}
                  </td>
                </tr>
              ))}
            </tbody>
          </table>
        </div>

        <div className="flex flex-col sm:flex-row justify-between sm:items-center gap-3 mt-5 pt-4 border-t border-slate-100">
          <div className="text-emerald-800 font-bold bg-emerald-50 px-4 py-2 rounded-lg border border-emerald-100 text-sm">
            Total Upload Value: ${fmt2(previewTotal)}
          </div>
          <div className="flex gap-2.5 justify-end">
            <button
              type="button"
              disabled={isUploading}
              onClick={() => setIsPreviewModalOpen(false)}
              className="px-5 py-2 text-sm font-semibold text-slate-600 bg-slate-100 hover:bg-slate-200 rounded-lg disabled:opacity-50"
            >
              Cancel
            </button>
            <button
              type="button"
              onClick={submitBulkUpload}
              disabled={isUploading || previewData.length === 0}
              className="px-5 py-2 text-sm font-semibold text-white bg-emerald-600 hover:bg-emerald-700 rounded-lg disabled:opacity-50"
            >
              {isUploading
                ? "Uploading..."
                : `Import ${previewData.length} ${previewData.length === 1 ? "Record" : "Records"}`}
            </button>
          </div>
        </div>
      </ModalShell>

      {/* Commission Plan Builder Modal */}
      <CommissionPlanBuilderModal
        isOpen={isPlanBuilderOpen}
        onClose={() => setIsPlanBuilderOpen(false)}
        activeConfig={activeConfig}
        selectedMarket={selectedMarket}
        markets={markets || []}
        onSaved={(newCfg) => setActiveConfig(newCfg)}
      />

      <BookClosedPopup
        isOpen={showClosedPopup}
        onClose={() => setShowClosedPopup(false)}
      />
    </section>
  );
}
