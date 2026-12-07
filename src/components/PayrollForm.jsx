// src/components/PayrollForm.jsx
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
import { nonNegativeRule } from "../utils/numberInput.js";
import NumericInput from "./NumericInput.jsx";

function pad2(val) {
  return String(val || "")
    .trim()
    .padStart(2, "0");
}

const nonNegativeNumber = (label) => ({
  setValueAs: (v) =>
    v === "" || v === null || v === undefined || Number.isNaN(Number(v))
      ? ""
      : Number(v),
  ...nonNegativeRule(label),
});

const signedNumber = {
  setValueAs: (v) =>
    v === "" || v === null || v === undefined || Number.isNaN(Number(v))
      ? ""
      : Number(v),
};

const integerIdParser = {
  setValueAs: (v) =>
    v === "" || v === null || v === undefined || Number.isNaN(Number(v))
      ? ""
      : Number(v),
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
    emp.name ||
    emp.full_name ||
    emp.first_name ||
    emp.username ||
    "Unnamed Employee";
  const empCode = emp.code || emp.employee_code || emp.ntid || "";
  const storeSuffix =
    includeStore && emp.store_name ? ` — ${emp.store_name}` : "";
  return `${empName}${empCode ? ` (${empCode})` : ""}${storeSuffix}`;
}

export default function PayrollForm({
  calculations,
  availableStores,
  availableEmployees,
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

  const payType = String(watch("pay_type") || "")
    .trim()
    .toLowerCase();
  const isPayrate = payType === "payrate";
  const isSalaried = payType === "salaried";
  const showTimesheet = isPayrate || isSalaried;

  const recordId = watch("id");
  const formMarketId = watch("market_id");
  const totalDaysToWork = watch("total_days_to_work");
  const w1 = watch("working_days_1");
  const w2 = watch("working_days_2");
  const dAdj = watch("days_adjusted");

  const dStart = watch("date_period_start");
  const dEnd = watch("date_period_end");
  const historicalDatePeriod = watch("date_period");

  const selectedStoreId = watch("store_id");
  const selectedStoreName = watch("store_name") || watch("store");
  const selectedEmpId = watch("employee_id");
  const selectedEmpName =
    watch("employee_name") || watch("full_name") || watch("employeeName");

  const [marketEmployees, setMarketEmployees] = useState([]);
  const [loadingEmployees, setLoadingEmployees] = useState(false);

  const prevTimesheetRef = useRef({ id: null, key: "" });
  const hydratedPeriodIdRef = useRef(null);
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
    const currentRecordKey = recordId ?? "new";
    if (prevMarketRef.current.id !== currentRecordKey) {
      prevMarketRef.current = {
        id: currentRecordKey,
        marketId: resolvedMarketId,
      };
      return;
    }
    if (
      prevMarketRef.current.marketId &&
      resolvedMarketId &&
      String(prevMarketRef.current.marketId) !== String(resolvedMarketId)
    ) {
      setValue("employee_id", "", { shouldValidate: true });
    }
    prevMarketRef.current = {
      id: currentRecordKey,
      marketId: resolvedMarketId,
    };
  }, [recordId, resolvedMarketId, setValue]);

  // Hydrate start/end date inputs from historical date_period once per record
  useEffect(() => {
    const currentKey = `${recordId ?? "new"}:${historicalDatePeriod || ""}`;
    if (hydratedPeriodIdRef.current === currentKey) return;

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
      if (y1 && m1 && d1) {
        setValue("date_period_start", `${y1}-${pad2(m1)}-${pad2(d1)}`);
      }
      if (y2 && m2 && d2) {
        setValue("date_period_end", `${y2}-${pad2(m2)}-${pad2(d2)}`);
      }
      hydratedPeriodIdRef.current = currentKey;
    }
  }, [recordId, historicalDatePeriod, dStart, dEnd, setValue]);

  // Keep combined DD-MM-YYYY to DD-MM-YYYY string synced with date inputs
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

  // Recalculate LOP only when the user edits timesheet inputs (never on initial hydration)
  useEffect(() => {
    if (!isSalaried) return;

    const t = parseFloat(totalDaysToWork) || 0;
    const worked1 = parseFloat(w1) || 0;
    const worked2 = parseFloat(w2) || 0;
    const adj = parseFloat(dAdj) || 0;

    const currentKey = `${t}-${worked1}-${worked2}-${adj}`;
    const currentId = recordId ?? "new";

    if (
      prevTimesheetRef.current.id !== currentId ||
      prevTimesheetRef.current.key === ""
    ) {
      prevTimesheetRef.current = { id: currentId, key: currentKey };
      return;
    }

    if (prevTimesheetRef.current.key !== currentKey) {
      const autoLop = worked1 + worked2 + adj - t * 2;
      setValue("lop_count", autoLop, { shouldDirty: true });
      prevTimesheetRef.current = { id: currentId, key: currentKey };
    }
  }, [recordId, isSalaried, totalDaysToWork, w1, w2, dAdj, setValue]);

  const { ref: storeRegisterRef, ...storeRegisterProps } = register(
    "store_id",
    {
      required: "Select a store.",
      ...integerIdParser,
    },
  );

  const { ref: empRegisterRef, ...empRegisterProps } = register("employee_id", {
    required: "Select an employee.",
    ...integerIdParser,
  });

  const errorMessages = Object.values(errors)
    .map((err) => err?.message)
    .filter(Boolean);

  const finalPay = calculations?.net_final_pay ?? 0;

  return (
    <div className="bg-white rounded-xl shadow-sm border border-slate-200 p-5 sm:p-6">
      <input type="hidden" {...register("date_period")} />

      <h2 className="text-lg font-bold text-slate-800 mb-5 tracking-tight border-b border-slate-100 pb-3">
        {recordId ? `Edit Payroll #${recordId}` : "New Payroll Entry"}
      </h2>

      {errorMessages.length > 0 && (
        <div
          role="alert"
          className="mb-5 p-3.5 rounded-lg bg-rose-50 border border-rose-200 text-rose-700 text-xs font-medium"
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

      {/* 1. General & Employee Info */}
      <div className="grid gap-4 sm:grid-cols-12 mb-6">
        <div className="sm:col-span-3">
          <label className="block text-[11px] uppercase font-bold text-slate-500 mb-1.5 tracking-wider">
            Date *
          </label>
          <input
            type="date"
            {...register("date", { required: "Entry date is required." })}
            className={`w-full border rounded-md px-3 py-2 text-sm focus:ring-2 focus:ring-indigo-500 outline-none ${
              errors.date ? "border-rose-500 bg-rose-50" : "border-slate-300"
            }`}
          />
        </div>

        <div className="sm:col-span-4">
          <label className="block text-[11px] uppercase font-bold text-slate-500 mb-1.5 tracking-wider">
            Market
          </label>
          <input
            type="text"
            value={displayMarketName}
            disabled
            className="w-full border border-slate-200 bg-slate-50 rounded-md px-3 py-2 text-sm text-slate-500 cursor-not-allowed font-medium"
          />
        </div>

        <div className="sm:col-span-5">
          <label className="block text-[11px] uppercase font-bold text-slate-500 mb-1.5 tracking-wider">
            Store *
          </label>
          <select
            {...storeRegisterProps}
            ref={(el) => {
              storeRegisterRef(el);
              storeSelectDomRef.current = el;
            }}
            disabled={safeStores.length === 0 && !selectedStoreId}
            className={`w-full border rounded-md px-3 py-2 text-sm focus:ring-2 focus:ring-indigo-500 outline-none ${
              errors.store_id
                ? "border-rose-500 bg-rose-50"
                : safeStores.length === 0 && !selectedStoreId
                  ? "bg-slate-50 cursor-not-allowed text-slate-400 border-slate-200"
                  : "bg-white border-slate-300"
            }`}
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

        <div className="sm:col-span-7">
          <label className="flex items-center justify-between text-[11px] uppercase font-bold text-slate-500 mb-1.5 tracking-wider">
            <span>Employee *</span>
            {loadingEmployees && (
              <span className="text-[10px] font-medium text-indigo-500 normal-case tracking-normal">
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
              (loadingEmployees || safeEmployees.length === 0) && !selectedEmpId
            }
            className={`w-full border rounded-md px-3 py-2 text-sm focus:ring-2 focus:ring-indigo-500 outline-none ${
              errors.employee_id
                ? "border-rose-500 bg-rose-50"
                : (loadingEmployees || safeEmployees.length === 0) &&
                    !selectedEmpId
                  ? "bg-slate-50 cursor-not-allowed text-slate-400 border-slate-200"
                  : "bg-white border-slate-300"
            }`}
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

        <div className="sm:col-span-5">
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
      </div>

      {/* 2. Pay Type & Classification */}
      <div className="grid gap-4 sm:grid-cols-2 mb-6 p-4 bg-indigo-50/50 border border-indigo-100 rounded-lg">
        <div>
          <label className="block text-[11px] uppercase font-bold text-indigo-700 mb-1.5 tracking-wider">
            Pay Type *
          </label>
          <select
            {...register("pay_type", { required: "Select a pay type." })}
            className="w-full border border-indigo-300 rounded-md px-3 py-2 text-sm focus:ring-2 focus:ring-indigo-500 outline-none font-semibold text-indigo-900 bg-white"
          >
            <option value="">Select type...</option>
            <option value="payrate">Hourly (Payrate)</option>
            <option value="salaried">Salaried</option>
          </select>
        </div>

        <div>
          <label className="block text-[11px] uppercase font-bold text-slate-500 mb-1.5 tracking-wider">
            Employee Status
          </label>
          <select
            {...register("employee_stats")}
            className="w-full border border-slate-300 rounded-md px-3 py-2 text-sm focus:ring-2 focus:ring-indigo-500 outline-none bg-white"
          >
            <option value="Standard (Default)">Standard (Default)</option>
            <option value="newlyjoined">Newly Joined</option>
            <option value="resigning">Resigning</option>
          </select>
        </div>
      </div>

      {/* 3. Rates & Timesheet */}
      {showTimesheet && (
        <div>
          <div className="grid gap-4 sm:grid-cols-4 mb-6">
            {isPayrate && (
              <>
                <div>
                  <label className="block text-[11px] uppercase font-bold text-blue-700 mb-1.5 tracking-wider">
                    Pay Rate ($/hr)
                  </label>
                  <NumericInput
                    step="any"
                    {...register("pay_rate", nonNegativeNumber("Pay rate"))}
                    placeholder="0.00"
                    className="w-full border border-blue-200 bg-blue-50/60 rounded-md px-3 py-2 text-sm font-mono font-bold focus:ring-2 focus:ring-blue-500 outline-none"
                  />
                </div>
                <div>
                  <label className="block text-[11px] uppercase font-bold text-blue-700 mb-1.5 tracking-wider">
                    Pay Rate Hike ($/hr)
                  </label>
                  <NumericInput
                    step="any"
                    {...register(
                      "pay_rate_hike",
                      nonNegativeNumber("Pay rate hike"),
                    )}
                    placeholder="0.00"
                    className="w-full border border-slate-300 rounded-md px-3 py-2 text-sm font-mono focus:ring-2 focus:ring-indigo-500 outline-none"
                  />
                </div>
              </>
            )}

            {isSalaried && (
              <>
                <div>
                  <label className="block text-[11px] uppercase font-bold text-emerald-700 mb-1.5 tracking-wider">
                    Monthly Salary ($)
                  </label>
                  <NumericInput
                    step="any"
                    {...register("salary", nonNegativeNumber("Salary"))}
                    placeholder="0.00"
                    className="w-full border border-emerald-200 bg-emerald-50/60 rounded-md px-3 py-2 text-sm font-mono font-bold focus:ring-2 focus:ring-emerald-500 outline-none"
                  />
                </div>
                <div>
                  <label className="block text-[11px] uppercase font-bold text-emerald-700 mb-1.5 tracking-wider">
                    Salary Hike ($)
                  </label>
                  <NumericInput
                    step="any"
                    {...register(
                      "salary_hike",
                      nonNegativeNumber("Salary hike"),
                    )}
                    placeholder="0.00"
                    className="w-full border border-slate-300 rounded-md px-3 py-2 text-sm font-mono focus:ring-2 focus:ring-indigo-500 outline-none"
                  />
                </div>
                <div>
                  <label className="block text-[11px] uppercase font-bold text-slate-500 mb-1.5 tracking-wider">
                    Scheduled Days / Week
                  </label>
                  <NumericInput
                    step="1"
                    max="7"
                    {...register(
                      "total_days_to_work",
                      nonNegativeNumber("Scheduled days per week"),
                    )}
                    placeholder="0"
                    className="w-full border border-slate-300 rounded-md px-3 py-2 text-sm font-mono focus:ring-2 focus:ring-indigo-500 outline-none"
                  />
                </div>
              </>
            )}
          </div>

          {/* Timesheet */}
          <div className="grid gap-4 sm:grid-cols-12 items-end mb-6">
            <div className="sm:col-span-3 bg-slate-50 border border-slate-200 rounded-lg p-3">
              <label className="block text-[11px] font-bold text-slate-600 mb-2 uppercase tracking-wide">
                Week 1
              </label>
              <div className="grid grid-cols-2 gap-3">
                <div>
                  <label className="text-[10px] text-slate-500 block mb-1">
                    Days
                  </label>
                  <NumericInput
                    step="any"
                    {...register(
                      "working_days_1",
                      nonNegativeNumber("Week 1 days"),
                    )}
                    className="w-full border border-slate-200 bg-white rounded px-2 py-1.5 text-xs text-center focus:ring-1 focus:ring-indigo-400 outline-none font-mono"
                  />
                </div>
                <div>
                  <label className="text-[10px] text-slate-500 block mb-1">
                    Hours
                  </label>
                  <NumericInput
                    step="any"
                    {...register(
                      "hours_worked_1",
                      nonNegativeNumber("Week 1 hours"),
                    )}
                    className="w-full border border-slate-200 bg-white rounded px-2 py-1.5 text-xs text-center focus:ring-1 focus:ring-indigo-400 outline-none font-mono"
                  />
                </div>
              </div>
            </div>

            <div className="sm:col-span-3 bg-slate-50 border border-slate-200 rounded-lg p-3">
              <label className="block text-[11px] font-bold text-slate-600 mb-2 uppercase tracking-wide">
                Week 2
              </label>
              <div className="grid grid-cols-2 gap-3">
                <div>
                  <label className="text-[10px] text-slate-500 block mb-1">
                    Days
                  </label>
                  <NumericInput
                    step="any"
                    {...register(
                      "working_days_2",
                      nonNegativeNumber("Week 2 days"),
                    )}
                    className="w-full border border-slate-200 bg-white rounded px-2 py-1.5 text-xs text-center focus:ring-1 focus:ring-indigo-400 outline-none font-mono"
                  />
                </div>
                <div>
                  <label className="text-[10px] text-slate-500 block mb-1">
                    Hours
                  </label>
                  <NumericInput
                    step="any"
                    {...register(
                      "hours_worked_2",
                      nonNegativeNumber("Week 2 hours"),
                    )}
                    className="w-full border border-slate-200 bg-white rounded px-2 py-1.5 text-xs text-center focus:ring-1 focus:ring-indigo-400 outline-none font-mono"
                  />
                </div>
              </div>
            </div>

            <div className="sm:col-span-2">
              {isPayrate ? (
                <div>
                  <label className="block text-[11px] font-bold text-slate-500 mb-1 uppercase text-center">
                    Adj Hrs
                  </label>
                  <NumericInput
                    step="any"
                    allowNegative
                    {...register("hours_adjusted", signedNumber)}
                    placeholder="0"
                    className="w-full border border-slate-300 rounded-md px-2 py-2 text-xs text-center focus:ring-1 focus:ring-indigo-400 outline-none font-mono"
                  />
                </div>
              ) : (
                <div>
                  <label className="block text-[11px] font-bold text-slate-500 mb-1 uppercase text-center">
                    Adj Days
                  </label>
                  <NumericInput
                    step="any"
                    allowNegative
                    {...register("days_adjusted", signedNumber)}
                    placeholder="0"
                    className="w-full border border-slate-300 rounded-md px-2 py-2 text-xs text-center focus:ring-1 focus:ring-indigo-400 outline-none font-mono"
                  />
                </div>
              )}
            </div>

            <div className="sm:col-span-4 grid grid-cols-2 gap-2 h-[68px]">
              <div className="bg-amber-50 rounded-lg flex flex-col items-center justify-center border border-amber-200">
                <span className="text-[10px] font-bold text-amber-800 uppercase tracking-wider">
                  Total Days
                </span>
                <span className="text-base font-mono font-extrabold text-slate-900 mt-0.5">
                  {fmt2(calculations?.total_days_worked)}
                </span>
              </div>
              <div className="bg-amber-50 rounded-lg flex flex-col items-center justify-center border border-amber-200">
                <span className="text-[10px] font-bold text-amber-800 uppercase tracking-wider">
                  Total Hrs
                </span>
                <span className="text-base font-mono font-extrabold text-slate-900 mt-0.5">
                  {fmt2(calculations?.total_hours)}
                </span>
              </div>
            </div>
          </div>

          {/* 4. Adjustments & Deductions */}
          <div className="border-t border-slate-100 pt-5 mb-6">
            {isSalaried && (
              <div className="grid gap-4 sm:grid-cols-3 items-end mb-4">
                <div>
                  <label className="flex items-center justify-between text-[11px] uppercase font-bold text-slate-500 mb-1.5 tracking-wider">
                    <span>LOP Days</span>
                    <span className="text-[10px] bg-indigo-50 text-indigo-600 border border-indigo-100 px-1.5 py-0.5 rounded normal-case tracking-normal font-medium">
                      Editable
                    </span>
                  </label>
                  <NumericInput
                    step="any"
                    allowNegative
                    {...register("lop_count", signedNumber)}
                    className="w-full border border-indigo-300 rounded-md px-3 py-2 text-sm font-mono focus:ring-2 focus:ring-indigo-500 outline-none bg-white"
                  />
                </div>
                <div>
                  <label className="block text-[11px] uppercase font-bold text-emerald-700 mb-1.5 tracking-wider">
                    Auto Credits ($)
                  </label>
                  <input
                    type="text"
                    readOnly
                    value={fmt2(calculations?.credits)}
                    className="w-full border border-slate-200 rounded-md px-3 py-2 text-sm font-mono bg-slate-50 text-slate-600 cursor-not-allowed"
                  />
                </div>
                <div>
                  <label className="block text-[11px] uppercase font-bold text-rose-700 mb-1.5 tracking-wider">
                    Auto Deductions ($)
                  </label>
                  <input
                    type="text"
                    readOnly
                    value={fmt2(calculations?.deductions)}
                    className="w-full border border-slate-200 rounded-md px-3 py-2 text-sm font-mono bg-slate-50 text-slate-600 cursor-not-allowed"
                  />
                </div>
              </div>
            )}

            <div className="grid gap-4 sm:grid-cols-2 mb-6">
              <div>
                <label className="block text-[11px] uppercase font-bold text-rose-700 mb-1.5 tracking-wider">
                  Loans / Advances ($)
                </label>
                <NumericInput
                  step="any"
                  {...register(
                    "loans_advances",
                    nonNegativeNumber("Loans / advances"),
                  )}
                  placeholder="0.00"
                  className="w-full border border-slate-300 rounded-md px-3 py-2 text-sm font-mono focus:ring-2 focus:ring-indigo-500 outline-none"
                />
              </div>
              <div>
                <label className="block text-[11px] uppercase font-bold text-emerald-700 mb-1.5 tracking-wider">
                  Reimbursements ($)
                </label>
                <NumericInput
                  step="any"
                  {...register(
                    "reimbursements",
                    nonNegativeNumber("Reimbursements"),
                  )}
                  placeholder="0.00"
                  className="w-full border border-slate-300 rounded-md px-3 py-2 text-sm font-mono focus:ring-2 focus:ring-indigo-500 outline-none"
                />
              </div>
            </div>

            {/* 5. Live Calculated Summary */}
            <div className="grid gap-4 sm:grid-cols-3">
              <div className="bg-slate-50 text-slate-700 rounded-xl flex flex-col items-center justify-center py-3.5 border border-slate-200">
                <span className="text-[10px] uppercase font-bold text-slate-500 tracking-wider">
                  Gross Pay
                </span>
                <span className="text-2xl font-mono font-extrabold text-slate-800 mt-0.5">
                  ${fmt2(calculations?.gross_pay)}
                </span>
              </div>

              <div className="bg-indigo-50 text-indigo-900 rounded-xl flex flex-col items-center justify-center py-3.5 border border-indigo-200">
                <span className="text-[10px] uppercase font-bold text-indigo-600 tracking-wider">
                  Net Pay
                </span>
                <span className="text-2xl font-mono font-extrabold mt-0.5">
                  ${fmt2(calculations?.net_pay)}
                </span>
              </div>

              <div className="bg-slate-900 text-white rounded-xl flex flex-col items-center justify-center py-3.5 shadow-sm">
                <span className="text-[10px] uppercase font-bold text-indigo-200 tracking-wider">
                  Net Final Pay
                </span>
                <span
                  className={`text-2xl sm:text-3xl font-mono font-extrabold mt-0.5 ${
                    finalPay < 0 ? "text-rose-300" : "text-white"
                  }`}
                >
                  ${fmt2(finalPay)}
                </span>
              </div>
            </div>
          </div>

          <div className="border-t border-slate-100 pt-5">
            <label className="block text-[11px] uppercase font-bold text-slate-500 mb-1.5 tracking-wider">
              Notes
            </label>
            <input
              type="text"
              {...register("notes")}
              placeholder="Optional context or payroll notes..."
              className="w-full border border-slate-300 rounded-md px-3 py-2.5 text-sm focus:ring-2 focus:ring-indigo-500 outline-none"
            />
          </div>
        </div>
      )}

      {/* Submit */}
      <div className="mt-6 pt-4 border-t border-slate-100 flex flex-col sm:flex-row items-center gap-3">
        <button
          type="submit"
          disabled={!showTimesheet || isSaving}
          className="px-7 py-2.5 w-full sm:w-auto rounded-lg font-semibold text-sm shadow-sm transition-colors bg-indigo-600 hover:bg-indigo-700 text-white disabled:bg-slate-200 disabled:text-slate-400 disabled:cursor-not-allowed"
        >
          {isSaving
            ? "Saving..."
            : recordId
              ? "Save Changes"
              : "Save Payroll Entry"}
        </button>
        {!showTimesheet && (
          <span className="text-xs text-slate-500">
            Choose a Pay Type above to enter hours, rates, and adjustments.
          </span>
        )}
      </div>
    </div>
  );
}
