// src/components/CommissionForm.jsx
import React, {
  useEffect,
  useLayoutEffect,
  useMemo,
  useRef,
  useState,
} from "react";
import { useFormContext } from "react-hook-form";
import { useGlobalState } from "../context/GlobalStateContext.jsx";
import api from "../services/api.js";
import { fmt2 } from "../utils/utils.js";
import { METRO_AUTO_KEYS } from "../utils/commissionCalculator.js";
import NumericInput from "./NumericInput.jsx";

function pad2(val) {
  return String(val || "")
    .trim()
    .padStart(2, "0");
}

const safeNumberParser = {
  setValueAs: (v) =>
    v === "" || v === null || v === undefined || Number.isNaN(Number(v))
      ? ""
      : Number(v),
};

const SECTION_ACCENTS = {
  earnings: {
    dot: "bg-emerald-500",
    border: "border-slate-200",
    title: "text-slate-800",
  },
  retention: {
    dot: "bg-orange-400",
    border: "border-slate-200",
    title: "text-slate-800",
  },
  deductions: {
    dot: "bg-rose-500",
    border: "border-l-4 border-l-rose-500 border-slate-200",
    title: "text-rose-700",
  },
};

function resolveMarketId({
  formMarketId,
  marketProp,
  markets,
  safeStores,
  selectedStoreId,
  selectedMarket,
}) {
  if (formMarketId && String(formMarketId) !== "all") {
    return String(formMarketId);
  }

  if (marketProp) {
    if (typeof marketProp === "object" && marketProp.id) {
      return String(marketProp.id);
    }
    const raw = String(marketProp).trim();
    if (
      raw &&
      raw.toLowerCase() !== "all" &&
      raw.toLowerCase() !== "all markets"
    ) {
      const byId = markets?.find((m) => String(m.id) === raw);
      if (byId) return String(byId.id);

      const byName = markets?.find(
        (m) =>
          String(m.name || "")
            .trim()
            .toLowerCase() === raw.toLowerCase(),
      );
      if (byName) return String(byName.id);

      if (/^\d+$/.test(raw)) return raw;
    }
  }

  if (selectedStoreId) {
    const matchedStore = safeStores.find(
      (s) => String(s.id) === String(selectedStoreId),
    );
    if (matchedStore?.market_id) return String(matchedStore.market_id);
  }

  if (selectedMarket && String(selectedMarket) !== "all") {
    return String(selectedMarket);
  }

  return null;
}

function getEmployeeId(emp) {
  return emp?.id || emp?.user_id || emp?.employee_id || "";
}

function formatEmployeeLabel(emp, includeStore = false) {
  const empName =
    emp.name || emp.full_name || emp.username || "Unnamed Employee";
  const empCode = emp.code || emp.employee_code || emp.ntid || "";
  const storeSuffix =
    includeStore && emp.store_name ? ` — ${emp.store_name}` : "";
  return `${empName}${empCode ? ` (${empCode})` : ""}${storeSuffix}`;
}

export default function CommissionForm({
  config,
  calculations = {},
  availableStores = [],
  availableEmployees = [],
  market,
  isSaving,
}) {
  const {
    register,
    watch,
    setValue,
    formState: { errors },
  } = useFormContext();
  const { markets, selectedMarket } = useGlobalState();

  const recordId = watch("id");
  const formMarketId = watch("market_id");
  const selectedStoreId = watch("store_id");
  const selectedStoreName = watch("store_name") || watch("store");
  const selectedEmpId = watch("employee_id");
  const selectedEmpName =
    watch("employee_name") || watch("full_name") || watch("employeeName");

  const dStart = watch("date_period_start");
  const dEnd = watch("date_period_end");
  const historicalDatePeriod = watch("date_period");

  const [marketEmployees, setMarketEmployees] = useState([]);
  const [loadingEmployees, setLoadingEmployees] = useState(false);

  const hydratedPeriodRef = useRef(null);
  const empFetchSeqRef = useRef(0);
  const storeSelectDomRef = useRef(null);
  const empSelectDomRef = useRef(null);

  const safeStores = useMemo(
    () => (Array.isArray(availableStores) ? availableStores : []),
    [availableStores],
  );

  const resolvedMarketId = useMemo(
    () =>
      resolveMarketId({
        formMarketId,
        marketProp: market,
        markets,
        safeStores,
        selectedStoreId,
        selectedMarket,
      }),
    [
      formMarketId,
      market,
      markets,
      safeStores,
      selectedStoreId,
      selectedMarket,
    ],
  );

  const prevMarketRef = useRef({
    id: recordId ?? "new",
    marketId: resolvedMarketId,
  });

  // Fetch all active employees belonging to the resolved market (employees float across stores)
  useEffect(() => {
    const seq = ++empFetchSeqRef.current;
    let active = true;

    async function loadMarketEmployees() {
      setLoadingEmployees(true);
      try {
        const endpoint = resolvedMarketId
          ? `admin/employees?market_id=${encodeURIComponent(resolvedMarketId)}&limit=200`
          : "admin/employees?limit=200";
        const res = await api.request(endpoint);
        if (!active || seq !== empFetchSeqRef.current) return;
        const rows = Array.isArray(res?.data)
          ? res.data
          : Array.isArray(res)
            ? res
            : [];
        setMarketEmployees(
          rows.filter((emp) => emp && emp.is_active !== false),
        );
      } catch (err) {
        console.error("Failed to fetch market employees:", err);
        if (!active || seq !== empFetchSeqRef.current) return;
        setMarketEmployees(
          Array.isArray(availableEmployees) ? availableEmployees : [],
        );
      } finally {
        if (active && seq === empFetchSeqRef.current) {
          setLoadingEmployees(false);
        }
      }
    }

    loadMarketEmployees();
    return () => {
      active = false;
    };
  }, [resolvedMarketId]);

  const safeEmployees = useMemo(() => {
    const source =
      marketEmployees.length > 0
        ? marketEmployees
        : Array.isArray(availableEmployees)
          ? availableEmployees
          : [];
    return source.filter((emp) => emp && getEmployeeId(emp));
  }, [marketEmployees, availableEmployees]);

  // Pin employees whose home store matches the selected store to the top
  const { homeStoreEmployees, otherMarketEmployees } = useMemo(() => {
    if (!selectedStoreId) {
      return { homeStoreEmployees: [], otherMarketEmployees: safeEmployees };
    }
    const home = [];
    const other = [];
    for (const emp of safeEmployees) {
      if (emp.store_id && String(emp.store_id) === String(selectedStoreId)) {
        home.push(emp);
      } else {
        other.push(emp);
      }
    }
    return { homeStoreEmployees: home, otherMarketEmployees: other };
  }, [safeEmployees, selectedStoreId]);

  const showGroupedEmployees =
    Boolean(selectedStoreId) &&
    homeStoreEmployees.length > 0 &&
    otherMarketEmployees.length > 0;

  let displayMarketName = "All Markets";
  if (market) {
    if (typeof market === "object" && market.name) {
      displayMarketName = market.name;
    } else {
      const found = markets?.find((m) => String(m.id) === String(market));
      displayMarketName = found ? found.name : market;
    }
  } else if (resolvedMarketId) {
    const found = markets?.find(
      (m) => String(m.id) === String(resolvedMarketId),
    );
    if (found?.name) displayMarketName = found.name;
  }

  const isStoreInList = safeStores.some(
    (s) => String(s.id) === String(selectedStoreId),
  );
  const isEmpInList = safeEmployees.some(
    (emp) => String(getEmployeeId(emp)) === String(selectedEmpId),
  );

  // Re-sync uncontrolled <select> DOM values after async options or <optgroup> buckets mount
  useLayoutEffect(() => {
    if (!storeSelectDomRef.current) return;
    const targetVal =
      selectedStoreId !== undefined &&
      selectedStoreId !== null &&
      selectedStoreId !== ""
        ? String(selectedStoreId)
        : "";
    if (storeSelectDomRef.current.value !== targetVal) {
      storeSelectDomRef.current.value = targetVal;
    }
  }, [selectedStoreId, safeStores]);

  useLayoutEffect(() => {
    if (!empSelectDomRef.current) return;
    const targetVal =
      selectedEmpId !== undefined &&
      selectedEmpId !== null &&
      selectedEmpId !== ""
        ? String(selectedEmpId)
        : "";
    if (empSelectDomRef.current.value !== targetVal) {
      empSelectDomRef.current.value = targetVal;
    }
  }, [selectedEmpId, safeEmployees, showGroupedEmployees, loadingEmployees]);

  // Only clear employee_id when switching markets (not when switching stores within a market)
  useEffect(() => {
    const recKey = recordId ?? "new";
    if (prevMarketRef.current.id !== recKey) {
      prevMarketRef.current = { id: recKey, marketId: resolvedMarketId };
      return;
    }
    if (
      prevMarketRef.current.marketId &&
      resolvedMarketId &&
      String(prevMarketRef.current.marketId) !== String(resolvedMarketId)
    ) {
      setValue("employee_id", "", { shouldValidate: true });
    }
    prevMarketRef.current = { id: recKey, marketId: resolvedMarketId };
  }, [recordId, resolvedMarketId, setValue]);

  // Hydrate start/end date inputs from historical date_period once per record
  useEffect(() => {
    const key = `${recordId ?? "new"}:${historicalDatePeriod || ""}`;
    if (hydratedPeriodRef.current === key) return;

    if (
      historicalDatePeriod &&
      historicalDatePeriod.includes(" to ") &&
      !dStart &&
      !dEnd
    ) {
      const [startRaw, endRaw] = historicalDatePeriod.split(" to ");
      const [d1, m1, y1] = String(startRaw || "")
        .trim()
        .split("-");
      const [d2, m2, y2] = String(endRaw || "")
        .trim()
        .split("-");
      if (y1 && m1 && d1)
        setValue("date_period_start", `${y1}-${pad2(m1)}-${pad2(d1)}`);
      if (y2 && m2 && d2)
        setValue("date_period_end", `${y2}-${pad2(m2)}-${pad2(d2)}`);
      hydratedPeriodRef.current = key;
    }
  }, [recordId, historicalDatePeriod, dStart, dEnd, setValue]);

  useEffect(() => {
    if (dStart && dEnd) {
      const [y1, m1, d1] = dStart.split("-");
      const [y2, m2, d2] = dEnd.split("-");
      if (y1 && y2) {
        setValue(
          "date_period",
          `${pad2(d1)}-${pad2(m1)}-${y1} to ${pad2(d2)}-${pad2(m2)}-${y2}`,
        );
      }
    } else if (!dStart && !dEnd) {
      setValue("date_period", "");
    }
  }, [dStart, dEnd, setValue]);

  const { ref: storeRegisterRef, ...storeRegisterProps } = register(
    "store_id",
    {
      required: "Select a store.",
      ...safeNumberParser,
    },
  );

  const { ref: empRegisterRef, ...empRegisterProps } = register("employee_id", {
    required: "Select an employee.",
    ...safeNumberParser,
  });

  const sections = config?.schema_json?.sections || [];
  const calcKey = config?.calculator_key || "metro_telecom_v1";
  const breakdown = calculations?.breakdown || {};
  const errorMessages = Object.values(errors)
    .map((e) => e?.message)
    .filter(Boolean);

  return (
    <div className="space-y-6">
      <input type="hidden" {...register("date_period")} />

      {config?.name && (
        <div className="flex items-center justify-between px-4 py-2.5 rounded-xl bg-indigo-50/70 border border-indigo-100 text-xs">
          <span className="font-bold text-indigo-900">
            Active Plan: {config.name}
          </span>
          <span className="font-mono text-indigo-600 font-semibold">
            v{config.version || 1} &bull; {calcKey}
          </span>
        </div>
      )}

      {errorMessages.length > 0 && (
        <div
          role="alert"
          className="p-3.5 rounded-lg bg-rose-50 border border-rose-200 text-rose-700 text-xs font-medium"
        >
          <p className="font-bold mb-1">
            Please fix the following before saving:
          </p>
          <ul className="list-disc list-inside space-y-0.5">
            {errorMessages.map((msg, i) => (
              <li key={i}>{msg}</li>
            ))}
          </ul>
        </div>
      )}

      {/* Employee & Scope Details */}
      <div className="bg-white rounded-xl shadow-sm border border-slate-200 p-5">
        <h3 className="text-sm font-bold text-slate-800 uppercase tracking-wider mb-4 border-b border-slate-100 pb-2 flex items-center gap-2">
          <span className="w-2 h-2 rounded-full bg-blue-500" /> Employee Details
        </h3>

        <div className="grid grid-cols-1 sm:grid-cols-2 lg:grid-cols-6 gap-4">
          <div className="lg:col-span-1">
            <label className="block text-[11px] font-bold text-slate-500 uppercase tracking-wide mb-1.5">
              Date *
            </label>
            <input
              type="date"
              {...register("date", { required: "Entry date is required." })}
              className={`w-full border rounded-lg px-3 py-2 text-sm focus:ring-2 focus:ring-indigo-500 outline-none ${
                errors.date ? "border-rose-500 bg-rose-50" : "border-slate-300"
              }`}
            />
          </div>

          <div className="lg:col-span-1">
            <label className="block text-[11px] font-bold text-slate-500 uppercase tracking-wide mb-1.5">
              Market
            </label>
            <input
              type="text"
              value={displayMarketName}
              className="w-full border border-slate-200 rounded-lg px-3 py-2 text-sm bg-slate-50 text-slate-500 cursor-not-allowed font-medium"
              readOnly
              disabled
            />
          </div>

          <div className="lg:col-span-2">
            <label className="block text-[11px] font-bold text-slate-500 uppercase tracking-wide mb-1.5">
              Store *
            </label>
            <select
              {...storeRegisterProps}
              ref={(el) => {
                storeRegisterRef(el);
                storeSelectDomRef.current = el;
              }}
              disabled={safeStores.length === 0 && !selectedStoreId}
              className={`w-full border rounded-lg px-3 py-2 text-sm focus:ring-2 focus:ring-indigo-500 outline-none ${
                safeStores.length === 0 && !selectedStoreId
                  ? "bg-slate-50 cursor-not-allowed"
                  : "bg-white"
              } ${errors.store_id ? "border-rose-500" : "border-slate-300"}`}
            >
              <option value="">Select store...</option>
              {selectedStoreId && !isStoreInList && (
                <option value={selectedStoreId}>
                  {selectedStoreName || "Loading store..."}
                </option>
              )}
              {safeStores.map((s) => (
                <option key={s.id} value={s.id}>
                  {s.name} {s.code ? `(${s.code})` : ""}
                </option>
              ))}
            </select>
          </div>

          <div className="lg:col-span-2">
            <label className="block text-[11px] uppercase font-bold text-slate-500 mb-1.5 tracking-wider">
              Pay Period *
            </label>
            <div className="flex items-center gap-2">
              <input
                type="date"
                {...register("date_period_start", {
                  required: "Pay period start date is required.",
                })}
                className={`w-full border rounded-md px-2 py-2 text-sm focus:ring-2 focus:ring-indigo-500 outline-none ${
                  errors.date_period_start
                    ? "border-rose-500 bg-rose-50"
                    : "border-slate-300"
                }`}
              />
              <span className="text-slate-400 font-medium text-xs shrink-0">
                to
              </span>
              <input
                type="date"
                {...register("date_period_end", {
                  required: "Pay period end date is required.",
                  validate: (endVal) =>
                    !dStart ||
                    !endVal ||
                    endVal >= dStart ||
                    "Pay period end date must be on or after the start date.",
                })}
                className={`w-full border rounded-md px-2 py-2 text-sm focus:ring-2 focus:ring-indigo-500 outline-none ${
                  errors.date_period_end
                    ? "border-rose-500 bg-rose-50"
                    : "border-slate-300"
                }`}
              />
            </div>
          </div>

          <div className="lg:col-span-3">
            <label className="flex items-center justify-between text-[11px] font-bold text-slate-500 uppercase tracking-wide mb-1.5">
              <span>Employee *</span>
              {loadingEmployees && (
                <span className="text-[10px] font-medium text-indigo-500 normal-case">
                  Loading market staff...
                </span>
              )}
            </label>
            <select
              {...empRegisterProps}
              ref={(el) => {
                empRegisterRef(el);
                empSelectDomRef.current = el;
              }}
              disabled={
                (loadingEmployees || safeEmployees.length === 0) &&
                !selectedEmpId
              }
              className={`w-full border rounded-lg px-3 py-2 text-sm focus:ring-2 focus:ring-indigo-500 outline-none ${
                (loadingEmployees || safeEmployees.length === 0) &&
                !selectedEmpId
                  ? "bg-slate-50 cursor-not-allowed"
                  : "bg-white"
              } ${errors.employee_id ? "border-rose-500" : "border-slate-300"}`}
            >
              <option value="">
                {loadingEmployees
                  ? "Loading employees..."
                  : safeEmployees.length === 0
                    ? "No active employees found in this market"
                    : "Select employee..."}
              </option>
              {selectedEmpId && !isEmpInList && (
                <option value={selectedEmpId}>
                  {selectedEmpName
                    ? `${selectedEmpName} (Current Record)`
                    : "Loading employee..."}
                </option>
              )}
              {showGroupedEmployees ? (
                <>
                  <optgroup label="Selected Store">
                    {homeStoreEmployees.map((emp) => {
                      const empId = getEmployeeId(emp);
                      return (
                        <option key={empId} value={empId}>
                          {formatEmployeeLabel(emp, false)}
                        </option>
                      );
                    })}
                  </optgroup>
                  <optgroup label="Other Stores in Market">
                    {otherMarketEmployees.map((emp) => {
                      const empId = getEmployeeId(emp);
                      return (
                        <option key={empId} value={empId}>
                          {formatEmployeeLabel(emp, true)}
                        </option>
                      );
                    })}
                  </optgroup>
                </>
              ) : (
                safeEmployees.map((emp) => {
                  const empId = getEmployeeId(emp);
                  return (
                    <option key={empId} value={empId}>
                      {formatEmployeeLabel(emp, true)}
                    </option>
                  );
                })
              )}
            </select>
            {!loadingEmployees &&
              safeEmployees.length === 0 &&
              !selectedEmpId && (
                <span className="text-[11px] text-amber-600 mt-1 block">
                  No active employees found for this market.
                </span>
              )}
          </div>
        </div>
      </div>

      {/* Dynamic Schema Sections */}
      {sections.map((section) => {
        const accent = SECTION_ACCENTS[section.id] || {
          dot: "bg-indigo-500",
          border: "border-slate-200",
          title: "text-slate-800",
        };

        return (
          <div
            key={section.id}
            className={`bg-white rounded-xl shadow-sm border p-5 ${accent.border}`}
          >
            <h3
              className={`text-sm font-bold uppercase tracking-wider mb-4 border-b border-slate-100 pb-2 flex items-center gap-2 ${accent.title}`}
            >
              <span className={`w-2 h-2 rounded-full ${accent.dot}`} />
              {section.title}
            </h3>

            <div className="grid grid-cols-2 sm:grid-cols-3 lg:grid-cols-6 gap-4">
              {(section.fields || []).map((field) => {
                const isAuto =
                  calcKey === "metro_telecom_v1"
                    ? METRO_AUTO_KEYS.has(field.key)
                    : field.role === "computed";

                if (isAuto) {
                  const autoVal = breakdown[field.key] ?? 0;
                  return (
                    <div key={field.key}>
                      <label className="block text-[11px] font-bold text-indigo-600 uppercase tracking-wide mb-1.5">
                        {field.label} (Auto)
                      </label>
                      <input
                        type="text"
                        value={
                          field.type === "currency"
                            ? `$${fmt2(autoVal)}`
                            : String(autoVal)
                        }
                        readOnly
                        tabIndex={-1}
                        className="w-full border border-indigo-200 bg-indigo-50/50 text-indigo-700 rounded-lg px-3 py-2 text-sm outline-none font-mono font-bold cursor-not-allowed"
                      />
                    </div>
                  );
                }

                if (field.type === "select" && Array.isArray(field.options)) {
                  return (
                    <div key={field.key}>
                      <label className="block text-[11px] font-bold text-slate-500 uppercase tracking-wide mb-1.5">
                        {field.label}
                      </label>
                      <select
                        {...register(field.key)}
                        className="w-full border border-slate-300 rounded-lg px-3 py-2 text-sm focus:ring-2 focus:ring-indigo-500 outline-none bg-white"
                      >
                        <option value="">Select...</option>
                        {field.options.map((opt) => (
                          <option key={opt} value={opt}>
                            {opt}
                          </option>
                        ))}
                      </select>
                    </div>
                  );
                }

                if (field.type === "text") {
                  return (
                    <div key={field.key}>
                      <label className="block text-[11px] font-bold text-slate-500 uppercase tracking-wide mb-1.5">
                        {field.label}
                      </label>
                      <input
                        type="text"
                        {...register(field.key)}
                        placeholder={field.placeholder || ""}
                        className="w-full border border-slate-300 rounded-lg px-3 py-2 text-sm focus:ring-2 focus:ring-indigo-500 outline-none bg-white"
                      />
                    </div>
                  );
                }

                const ratePayout = breakdown[`${field.key}_payout`];
                return (
                  <div key={field.key}>
                    <label className="block text-[11px] font-bold text-slate-500 uppercase tracking-wide mb-1.5">
                      {field.label}
                      {field.rate ? (
                        <span className="text-indigo-500 font-mono normal-case ml-1">
                          (× ${field.rate})
                        </span>
                      ) : null}
                    </label>
                    <NumericInput
                      step="any"
                      {...register(field.key, safeNumberParser)}
                      placeholder={field.type === "currency" ? "0.00" : "0"}
                      className="w-full border border-slate-300 rounded-lg px-3 py-2 text-sm focus:ring-2 focus:ring-indigo-500 outline-none font-mono bg-white"
                    />
                    {ratePayout !== undefined && (
                      <p className="text-[10px] font-mono text-indigo-600 mt-0.5">
                        = ${fmt2(ratePayout)}
                      </p>
                    )}
                  </div>
                );
              })}
            </div>
          </div>
        );
      })}

      {/* Entry Details */}
      <div className="bg-slate-50 rounded-xl shadow-sm border border-slate-200 p-5">
        <h3 className="text-sm font-bold text-slate-800 uppercase tracking-wider mb-4 border-b border-slate-200 pb-2 flex items-center gap-2">
          <span className="w-2 h-2 rounded-full bg-indigo-500" /> Entry Details
        </h3>

        <div className="grid grid-cols-1 sm:grid-cols-2 gap-4">
          <div>
            <label className="block text-[11px] font-bold text-slate-500 uppercase tracking-wide mb-1.5">
              Entry / Edit Reason <span className="text-rose-500">*</span>
            </label>
            <input
              type="text"
              {...register("entry_reason", {
                required: "Add a brief reason for this entry.",
              })}
              placeholder="Why are you creating or editing this record?"
              className={`w-full border rounded-lg px-3 py-2 text-sm focus:ring-2 focus:ring-indigo-500 outline-none ${
                errors.entry_reason
                  ? "border-rose-500 bg-rose-50"
                  : "border-slate-300 bg-white"
              }`}
            />
          </div>
          <div>
            <label className="block text-[11px] font-bold text-slate-500 uppercase tracking-wide mb-1.5">
              General Notes (Optional)
            </label>
            <input
              type="text"
              {...register("notes")}
              placeholder="Optional context or notes..."
              className="w-full border border-slate-300 rounded-lg px-3 py-2 text-sm focus:ring-2 focus:ring-indigo-500 outline-none bg-white"
            />
          </div>
        </div>
      </div>

      {/* Summary Footer */}
      <div className="bg-slate-900 rounded-xl shadow-lg p-5 text-white flex flex-col lg:flex-row items-center justify-between gap-6">
        <div className="flex flex-wrap items-center justify-center sm:justify-start gap-4 sm:gap-8 w-full">
          <div className="flex flex-col">
            <span className="text-[10px] uppercase font-bold text-slate-400">
              Gross Comm (+)
            </span>
            <span className="text-xl font-bold text-amber-400 font-mono">
              ${fmt2(calculations?.total_commission)}
            </span>
          </div>
          <div className="w-px h-8 bg-slate-700 hidden sm:block" />

          <div className="flex flex-col">
            <span className="text-[10px] uppercase font-bold text-slate-400">
              Deductions (−)
            </span>
            <span className="text-xl font-bold text-rose-400 font-mono">
              -${fmt2(calculations?.total_deductions)}
            </span>
          </div>
          <div className="w-px h-8 bg-slate-700 hidden sm:block" />

          <div className="flex flex-col">
            <span className="text-[10px] uppercase font-bold text-slate-400">
              Reimbursements (+)
            </span>
            <span className="text-xl font-bold text-emerald-400 font-mono">
              +${fmt2(calculations?.reimbursements)}
            </span>
          </div>
          <div className="w-px h-8 bg-slate-700 hidden sm:block" />

          <div className="flex flex-col bg-indigo-600/30 px-5 py-2 rounded-lg border border-indigo-500/50">
            <span className="text-[11px] uppercase font-extrabold text-indigo-200">
              Final Commission
            </span>
            <span className="text-2xl font-extrabold text-white font-mono">
              ${fmt2(calculations?.final_commission)}
            </span>
          </div>
        </div>

        <button
          type="submit"
          disabled={isSaving}
          className="w-full lg:w-auto shrink-0 bg-indigo-500 hover:bg-indigo-600 disabled:opacity-50 text-white font-semibold py-3 px-9 rounded-lg shadow-md transition-colors whitespace-nowrap"
        >
          {isSaving
            ? "Saving..."
            : recordId
              ? "Save Changes"
              : "Save Commission Entry"}
        </button>
      </div>
    </div>
  );
}
