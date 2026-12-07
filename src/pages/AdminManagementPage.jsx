// src/pages/AdminManagementPage.jsx
import React, {
  useState,
  useEffect,
  useCallback,
  useMemo,
  useRef,
} from "react";
import { useForm } from "react-hook-form";
import toast from "react-hot-toast";
import api from "../services/api.js";
import { useAuth } from "../context/AuthContext.jsx";
import { useGlobalState } from "../context/GlobalStateContext.jsx";

const PAGE_LIMIT = 50;
const MIN_PASSWORD_LENGTH = 8;

const ENTITY_LABELS = {
  markets: "Market",
  stores: "Store",
  employees: "Employee",
  users: "User",
};

const PlusIcon = () => (
  <svg
    className="w-4 h-4 mr-1.5"
    fill="none"
    stroke="currentColor"
    viewBox="0 0 24 24"
  >
    <path
      strokeLinecap="round"
      strokeLinejoin="round"
      strokeWidth={2}
      d="M12 4v16m8-8H4"
    />
  </svg>
);

const EditIcon = () => (
  <svg
    className="w-4 h-4"
    fill="none"
    stroke="currentColor"
    viewBox="0 0 24 24"
  >
    <path
      strokeLinecap="round"
      strokeLinejoin="round"
      strokeWidth={2}
      d="M15.232 5.232l3.536 3.536m-2.036-5.036a2.5 2.5 0 113.536 3.536L6.5 21.036H3v-3.572L16.732 3.732z"
    />
  </svg>
);

function TableSkeleton({ colCount }) {
  return (
    <table className="w-full text-left text-sm whitespace-nowrap">
      <tbody className="divide-y divide-slate-100">
        {Array.from({ length: 6 }).map((_, rIdx) => (
          <tr key={rIdx} className="animate-pulse">
            {Array.from({ length: colCount }).map((__, cIdx) => (
              <td key={cIdx} className="px-4 py-3.5">
                <div className="h-3.5 bg-slate-200 rounded w-full max-w-[140px]" />
              </td>
            ))}
          </tr>
        ))}
      </tbody>
    </table>
  );
}

export default function AdminManagementPage() {
  const { user } = useAuth();
  const { refreshMarkets } = useGlobalState();

  const isPayrollMgr = user?.role === "payroll_manager";
  const isSuperAdmin = user?.role === "super_admin";

  const [viewState, setViewState] = useState({
    activeTab: isPayrollMgr ? "employees" : "markets",
    page: 1,
    filterMarket: "",
    filterMissingNtid: false,
  });

  const { activeTab, page, filterMarket, filterMissingNtid } = viewState;

  const [rows, setRows] = useState([]);
  const [totalPages, setTotalPages] = useState(1);
  const [totalRecords, setTotalRecords] = useState(0);
  const [missingNtidCount, setMissingNtidCount] = useState(0);
  const [isLoading, setIsLoading] = useState(true);

  const [dropdownMarkets, setDropdownMarkets] = useState([]);
  const [dropdownStores, setDropdownStores] = useState([]);

  const [isModalOpen, setIsModalOpen] = useState(false);
  const [modalEntity, setModalEntity] = useState(null);
  const [isSaving, setIsSaving] = useState(false);

  const fetchSeqRef = useRef(0);

  const {
    register,
    handleSubmit,
    reset,
    watch,
    setValue,
    formState: { errors },
  } = useForm({ mode: "onSubmit" });

  const watchedRole = watch("role");
  const watchedModalMarketId = watch("market_id");

  const updateView = useCallback((patch) => {
    setViewState((prev) => ({
      ...prev,
      ...patch,
      page: patch.page !== undefined ? patch.page : 1,
    }));
  }, []);

  const fetchDropdowns = useCallback(async () => {
    try {
      const [mRes, sRes] = await Promise.all([
        api.request("admin/markets?limit=200"),
        api.request("admin/stores?limit=200"),
      ]);
      setDropdownMarkets(Array.isArray(mRes) ? mRes : mRes?.data || []);
      setDropdownStores(Array.isArray(sRes) ? sRes : sRes?.data || []);
    } catch (err) {
      console.error("Failed to load dropdowns:", err);
    }
  }, []);

  useEffect(() => {
    fetchDropdowns();
  }, [fetchDropdowns]);

  const fetchTabData = useCallback(async () => {
    const seq = ++fetchSeqRef.current;
    setIsLoading(true);

    try {
      const params = new URLSearchParams({
        page: String(page),
        limit: String(PAGE_LIMIT),
      });

      if (
        filterMarket &&
        (activeTab === "stores" || activeTab === "employees")
      ) {
        params.set("market_id", filterMarket);
      }
      if (filterMissingNtid && activeTab === "employees") {
        params.set("missing_ntid", "true");
      }

      const res = await api.request(`admin/${activeTab}?${params.toString()}`);
      if (seq !== fetchSeqRef.current) return;

      const isPaginated = res && res.data !== undefined;
      const dataRows = isPaginated ? res.data : Array.isArray(res) ? res : [];

      setRows(dataRows);
      setTotalPages(Math.max(1, res?.pagination?.totalPages || 1));
      setTotalRecords(res?.pagination?.total ?? dataRows.length);

      if (activeTab === "employees") {
        if (res?.missing_ntid_count !== undefined) {
          setMissingNtidCount(Number(res.missing_ntid_count) || 0);
        } else if (!isPaginated) {
          const missing = dataRows.filter(
            (e) => (!e.ntid || e.ntid.trim() === "") && e.is_active,
          );
          setMissingNtidCount(missing.length);
        }
      }
    } catch (err) {
      if (seq !== fetchSeqRef.current) return;
      toast.error(err?.message || `Failed to load ${activeTab}.`);
    } finally {
      if (seq === fetchSeqRef.current) setIsLoading(false);
    }
  }, [activeTab, page, filterMarket, filterMissingNtid]);

  useEffect(() => {
    fetchTabData();
  }, [fetchTabData]);

  // Escape-to-close modal
  useEffect(() => {
    if (!isModalOpen) return;
    const onKeyDown = (e) => {
      if (e.key === "Escape" && !isSaving) closeModal();
    };
    window.addEventListener("keydown", onKeyDown);
    return () => window.removeEventListener("keydown", onKeyDown);
  }, [isModalOpen, isSaving]);

  const openModal = (entity = null) => {
    setModalEntity(entity);
    if (entity) {
      const defaultValues = {
        ...entity,
        password: "",
        market_id: entity.market_id ? String(entity.market_id) : "",
        store_id: entity.store_id ? String(entity.store_id) : "",
      };

      if (activeTab === "users") {
        defaultValues.market_ids = Array.isArray(entity.market_ids)
          ? entity.market_ids.map(String)
          : [];
      }

      if (activeTab === "employees" && entity.store_id) {
        const storeObj = dropdownStores.find(
          (s) => String(s.id) === String(entity.store_id),
        );
        if (storeObj) {
          defaultValues.market_id = String(storeObj.market_id);
        }
      }

      reset(defaultValues);
    } else {
      reset({
        is_active: true,
        market_id: filterMarket ? String(filterMarket) : "",
        store_id: "",
        market_ids: [],
        password: "",
      });
    }
    setIsModalOpen(true);
  };

  const closeModal = () => {
    if (isSaving) return;
    setIsModalOpen(false);
    setModalEntity(null);
    reset();
  };

  const onSubmit = async (formData) => {
    if (isSaving) return;
    setIsSaving(true);
    const label = ENTITY_LABELS[activeTab] || "Record";
    const toastId = toast.loading(`Saving ${label.toLowerCase()}...`);

    try {
      const payload = { ...formData };

      if (activeTab === "users") {
        if (payload.role !== "market_manager") {
          payload.market_ids = [];
        } else {
          const rawIds = payload.market_ids || [];
          payload.market_ids = (Array.isArray(rawIds) ? rawIds : [rawIds])
            .map(Number)
            .filter((n) => Number.isInteger(n) && n > 0);
        }
        if (
          modalEntity &&
          (!payload.password || payload.password.trim() === "")
        ) {
          delete payload.password;
        }
      }

      if (activeTab === "employees") {
        delete payload.market_id;
      }

      if (payload.store_id) payload.store_id = parseInt(payload.store_id, 10);
      if (payload.market_id)
        payload.market_id = parseInt(payload.market_id, 10);

      const method = modalEntity ? "PUT" : "POST";
      const url = modalEntity
        ? `admin/${activeTab}/${modalEntity.id}`
        : `admin/${activeTab}`;

      await api.request(url, {
        method,
        body: JSON.stringify(payload),
      });

      toast.success(`${label} saved.`, { id: toastId });
      setIsModalOpen(false);
      setModalEntity(null);
      reset();

      await fetchTabData();
      if (activeTab === "markets" || activeTab === "stores") {
        fetchDropdowns();
        if (activeTab === "markets") refreshMarkets?.();
      }
    } catch (err) {
      toast.error(err?.message || `Couldn't save ${label.toLowerCase()}.`, {
        id: toastId,
      });
    } finally {
      setIsSaving(false);
    }
  };

  const tabs = useMemo(
    () =>
      isPayrollMgr
        ? [{ id: "employees", label: "Employees" }]
        : [
            { id: "markets", label: "Markets" },
            { id: "stores", label: "Stores" },
            { id: "employees", label: "Employees" },
            { id: "users", label: "System Users" },
          ],
    [isPayrollMgr],
  );

  const entityLabel = ENTITY_LABELS[activeTab] || "Item";
  const isEditingSelf =
    activeTab === "users" &&
    modalEntity &&
    String(modalEntity.id) === String(user?.id);

  const colCount =
    activeTab === "markets"
      ? 4
      : activeTab === "stores"
        ? 6
        : activeTab === "employees"
          ? 6
          : 6;

  const renderFormFields = () => {
    if (activeTab === "markets") {
      return (
        <div>
          <label className="block text-xs font-bold text-slate-500 uppercase tracking-wide mb-1">
            Market Name *
          </label>
          <input
            disabled={isSaving}
            {...register("name", { required: "Market name is required." })}
            className="w-full border border-slate-300 rounded-lg px-3 py-2 text-sm focus:ring-2 focus:ring-indigo-500 outline-none"
          />
          {errors.name && (
            <p className="mt-1 text-xs text-rose-600">{errors.name.message}</p>
          )}
        </div>
      );
    }

    if (activeTab === "stores") {
      return (
        <>
          <div>
            <label className="block text-xs font-bold text-slate-500 uppercase tracking-wide mb-1">
              Market *
            </label>
            <select
              disabled={isSaving}
              {...register("market_id", { required: "Select a market." })}
              className="w-full border border-slate-300 rounded-lg px-3 py-2 text-sm focus:ring-2 focus:ring-indigo-500 outline-none bg-white"
            >
              <option value="">Select Market...</option>
              {dropdownMarkets.map((m) => (
                <option key={m.id} value={String(m.id)}>
                  {m.name}
                </option>
              ))}
            </select>
            {errors.market_id && (
              <p className="mt-1 text-xs text-rose-600">
                {errors.market_id.message}
              </p>
            )}
          </div>
          <div>
            <label className="block text-xs font-bold text-slate-500 uppercase tracking-wide mb-1">
              Store Name *
            </label>
            <input
              disabled={isSaving}
              {...register("name", { required: "Store name is required." })}
              className="w-full border border-slate-300 rounded-lg px-3 py-2 text-sm focus:ring-2 focus:ring-indigo-500 outline-none"
            />
            {errors.name && (
              <p className="mt-1 text-xs text-rose-600">
                {errors.name.message}
              </p>
            )}
          </div>
          <div>
            <label className="block text-xs font-bold text-slate-500 uppercase tracking-wide mb-1">
              Store Code
            </label>
            <input
              disabled={isSaving}
              {...register("store_code")}
              className="w-full border border-slate-300 rounded-lg px-3 py-2 text-sm focus:ring-2 focus:ring-indigo-500 outline-none"
            />
          </div>
        </>
      );
    }

    if (activeTab === "employees") {
      const filteredStores = watchedModalMarketId
        ? dropdownStores.filter(
            (s) => String(s.market_id) === String(watchedModalMarketId),
          )
        : [];

      return (
        <>
          <div>
            <label className="block text-xs font-bold text-slate-500 uppercase tracking-wide mb-1">
              Market *
            </label>
            <select
              disabled={isSaving}
              {...register("market_id", {
                required: "Select a market.",
                onChange: () => setValue("store_id", ""),
              })}
              className="w-full border border-slate-300 rounded-lg px-3 py-2 text-sm focus:ring-2 focus:ring-indigo-500 outline-none bg-white"
            >
              <option value="">Select Market...</option>
              {dropdownMarkets.map((m) => (
                <option key={m.id} value={String(m.id)}>
                  {m.name}
                </option>
              ))}
            </select>
            {errors.market_id && (
              <p className="mt-1 text-xs text-rose-600">
                {errors.market_id.message}
              </p>
            )}
          </div>
          <div>
            <label className="block text-xs font-bold text-slate-500 uppercase tracking-wide mb-1">
              Store *
            </label>
            <select
              {...register("store_id", { required: "Select a store." })}
              disabled={!watchedModalMarketId || isSaving}
              className="w-full border border-slate-300 rounded-lg px-3 py-2 text-sm focus:ring-2 focus:ring-indigo-500 outline-none bg-white disabled:bg-slate-50 disabled:text-slate-400"
            >
              <option value="">Select Store...</option>
              {filteredStores.map((s) => (
                <option key={s.id} value={String(s.id)}>
                  {s.name} {s.store_code ? `(${s.store_code})` : ""}
                </option>
              ))}
            </select>
            {errors.store_id && (
              <p className="mt-1 text-xs text-rose-600">
                {errors.store_id.message}
              </p>
            )}
          </div>
          <div>
            <label className="block text-xs font-bold text-slate-500 uppercase tracking-wide mb-1">
              Full Name *
            </label>
            <input
              disabled={isSaving}
              {...register("full_name", { required: "Full name is required." })}
              className="w-full border border-slate-300 rounded-lg px-3 py-2 text-sm focus:ring-2 focus:ring-indigo-500 outline-none"
            />
            {errors.full_name && (
              <p className="mt-1 text-xs text-rose-600">
                {errors.full_name.message}
              </p>
            )}
          </div>
          <div>
            <label className="block text-xs font-bold text-slate-500 uppercase tracking-wide mb-1">
              Employee ID / Code
            </label>
            <input
              disabled={isSaving}
              {...register("employee_code")}
              className="w-full border border-slate-300 rounded-lg px-3 py-2 text-sm focus:ring-2 focus:ring-indigo-500 outline-none"
            />
          </div>
          <div>
            <label className="block text-xs font-bold text-slate-500 uppercase tracking-wide mb-1">
              NTID (Optional)
            </label>
            <input
              disabled={isSaving}
              {...register("ntid")}
              className="w-full border border-slate-300 rounded-lg px-3 py-2 text-sm focus:ring-2 focus:ring-indigo-500 outline-none"
            />
          </div>
        </>
      );
    }

    if (activeTab === "users") {
      return (
        <>
          <div>
            <label className="block text-xs font-bold text-slate-500 uppercase tracking-wide mb-1">
              Full Name *
            </label>
            <input
              disabled={isSaving}
              {...register("full_name", { required: "Full name is required." })}
              className="w-full border border-slate-300 rounded-lg px-3 py-2 text-sm focus:ring-2 focus:ring-indigo-500 outline-none"
            />
            {errors.full_name && (
              <p className="mt-1 text-xs text-rose-600">
                {errors.full_name.message}
              </p>
            )}
          </div>
          <div>
            <label className="block text-xs font-bold text-slate-500 uppercase tracking-wide mb-1">
              Email Address *
            </label>
            <input
              type="email"
              disabled={isSaving}
              {...register("email", { required: "Email is required." })}
              className="w-full border border-slate-300 rounded-lg px-3 py-2 text-sm focus:ring-2 focus:ring-indigo-500 outline-none"
            />
            {errors.email && (
              <p className="mt-1 text-xs text-rose-600">
                {errors.email.message}
              </p>
            )}
          </div>
          <div>
            <label className="block text-xs font-bold text-slate-500 uppercase tracking-wide mb-1">
              Password {modalEntity ? "(Blank to keep current)" : "*"}
            </label>
            <input
              type="password"
              disabled={isSaving}
              placeholder={
                modalEntity
                  ? "••••••••"
                  : `Min ${MIN_PASSWORD_LENGTH} characters`
              }
              {...register("password", {
                required: modalEntity ? false : "Password is required.",
                validate: (val) => {
                  if (!val || val.trim() === "") return true;
                  return (
                    val.length >= MIN_PASSWORD_LENGTH ||
                    `Password must be at least ${MIN_PASSWORD_LENGTH} characters.`
                  );
                },
              })}
              className="w-full border border-slate-300 rounded-lg px-3 py-2 text-sm focus:ring-2 focus:ring-indigo-500 outline-none"
            />
            {errors.password && (
              <p className="mt-1 text-xs text-rose-600">
                {errors.password.message}
              </p>
            )}
          </div>
          <div>
            <label className="block text-xs font-bold text-slate-500 uppercase tracking-wide mb-1">
              Role *
            </label>
            <select
              disabled={isSaving}
              {...register("role", { required: "Select a role." })}
              className="w-full border border-slate-300 rounded-lg px-3 py-2 text-sm focus:ring-2 focus:ring-indigo-500 outline-none bg-white"
            >
              <option value="">Select Role...</option>
              <option value="market_manager">Market Manager</option>
              <option value="payroll_manager">Payroll Manager</option>
              <option value="expense_commission_manager">
                Expense &amp; Commission Manager
              </option>
              <option value="admin">Admin</option>
              {isSuperAdmin && <option value="super_admin">Super Admin</option>}
            </select>
            {errors.role && (
              <p className="mt-1 text-xs text-rose-600">
                {errors.role.message}
              </p>
            )}
          </div>
          {watchedRole === "market_manager" && (
            <div className="bg-slate-50 p-4 rounded-xl border border-slate-200 col-span-full">
              <label className="block text-xs font-bold text-indigo-700 uppercase tracking-wide mb-2">
                Assign Markets
              </label>
              <div className="grid grid-cols-2 gap-2 max-h-40 overflow-y-auto custom-scrollbar">
                {dropdownMarkets.map((m) => (
                  <label
                    key={m.id}
                    className="flex items-center gap-2 p-2 hover:bg-white rounded border border-transparent hover:border-slate-200 cursor-pointer"
                  >
                    <input
                      type="checkbox"
                      disabled={isSaving}
                      value={String(m.id)}
                      {...register("market_ids")}
                      className="w-4 h-4 rounded border-slate-300 text-indigo-600 focus:ring-indigo-500"
                    />
                    <span className="text-sm font-medium text-slate-700 truncate">
                      {m.name}
                    </span>
                  </label>
                ))}
              </div>
            </div>
          )}
        </>
      );
    }

    return null;
  };

  const renderTableHeaders = () => {
    switch (activeTab) {
      case "markets":
        return (
          <>
            <th className="px-4 py-3">Market Name</th>
            <th className="px-4 py-3 text-right">Stores</th>
            <th className="px-4 py-3 text-center">Status</th>
          </>
        );
      case "stores":
        return (
          <>
            <th className="px-4 py-3">Store Name</th>
            <th className="px-4 py-3">Store Code</th>
            <th className="px-4 py-3">Market</th>
            <th className="px-4 py-3 text-right">Employees</th>
            <th className="px-4 py-3 text-center">Status</th>
          </>
        );
      case "employees":
        return (
          <>
            <th className="px-4 py-3">Employee Name</th>
            <th className="px-4 py-3">Emp ID</th>
            <th className="px-4 py-3 text-rose-600 font-extrabold">NTID</th>
            <th className="px-4 py-3">Store</th>
            <th className="px-4 py-3 text-center">Status</th>
          </>
        );
      case "users":
        return (
          <>
            <th className="px-4 py-3">Full Name</th>
            <th className="px-4 py-3">Email</th>
            <th className="px-4 py-3">Role</th>
            <th className="px-4 py-3">Assigned Markets</th>
            <th className="px-4 py-3 text-center">Status</th>
          </>
        );
      default:
        return null;
    }
  };

  const renderTableRows = () =>
    rows.map((row) => {
      const canEditRow =
        activeTab !== "users" || row.role !== "super_admin" || isSuperAdmin;

      return (
        <tr
          key={row.id}
          className="hover:bg-slate-50 border-b border-slate-100 last:border-0 transition-colors"
        >
          <td className="px-4 py-2.5 w-16 text-center">
            <button
              type="button"
              disabled={!canEditRow}
              onClick={() => canEditRow && openModal(row)}
              title={
                canEditRow
                  ? `Edit ${entityLabel}`
                  : "Only a Super Admin can edit Super Admin accounts"
              }
              className="text-indigo-600 hover:bg-indigo-50 p-1.5 rounded transition-colors disabled:opacity-30 disabled:cursor-not-allowed"
            >
              <EditIcon />
            </button>
          </td>

          {activeTab === "markets" && (
            <>
              <td className="px-4 py-2.5 font-medium text-slate-800">
                {row.name}
              </td>
              <td className="px-4 py-2.5 text-right font-mono text-xs text-slate-500">
                {row.store_count ?? 0}
              </td>
            </>
          )}

          {activeTab === "stores" && (
            <>
              <td className="px-4 py-2.5 font-medium text-slate-800">
                {row.name}
              </td>
              <td className="px-4 py-2.5 font-mono text-slate-500 text-xs">
                {row.store_code || "—"}
              </td>
              <td className="px-4 py-2.5 text-slate-600 text-sm">
                {row.market_name || "—"}
              </td>
              <td className="px-4 py-2.5 text-right font-mono text-xs text-slate-500">
                {row.employee_count ?? 0}
              </td>
            </>
          )}

          {activeTab === "employees" && (
            <>
              <td className="px-4 py-2.5 font-medium text-slate-800">
                {row.full_name}
              </td>
              <td className="px-4 py-2.5 font-mono text-slate-500 text-xs">
                {row.employee_code || "—"}
              </td>
              <td className="px-4 py-2.5 font-mono font-bold text-xs">
                {row.ntid ? (
                  <span className="text-slate-600">{row.ntid}</span>
                ) : (
                  <span className="text-rose-600 bg-rose-50 px-2 py-0.5 rounded border border-rose-200 uppercase tracking-widest text-[9px]">
                    Missing
                  </span>
                )}
              </td>
              <td className="px-4 py-2.5 text-slate-600 text-sm">
                {row.store_name || "—"}
              </td>
            </>
          )}

          {activeTab === "users" && (
            <>
              <td className="px-4 py-2.5 font-medium text-slate-800">
                {row.full_name}
              </td>
              <td className="px-4 py-2.5 text-slate-600 text-sm">
                {row.email}
              </td>
              <td className="px-4 py-2.5">
                <span className="bg-indigo-50 text-indigo-700 px-2 py-0.5 rounded text-[10px] font-bold uppercase tracking-wider">
                  {String(row.role || "No Role").replace(/_/g, " ")}
                </span>
              </td>
              <td className="px-4 py-2.5 text-xs text-slate-500 max-w-[220px] truncate">
                {row.role === "market_manager" &&
                Array.isArray(row.market_ids) &&
                row.market_ids.length > 0
                  ? row.market_ids
                      .map(
                        (id) =>
                          dropdownMarkets.find(
                            (m) => String(m.id) === String(id),
                          )?.name,
                      )
                      .filter(Boolean)
                      .join(", ")
                  : row.role === "market_manager"
                    ? "None"
                    : "All (Global Access)"}
              </td>
            </>
          )}

          <td className="px-4 py-2.5 text-center">
            <span
              className={`inline-flex px-2 py-0.5 rounded text-[10px] font-bold uppercase tracking-wider ${
                row.is_active
                  ? "bg-emerald-100 text-emerald-700"
                  : "bg-rose-100 text-rose-700"
              }`}
            >
              {row.is_active ? "Active" : "Inactive"}
            </span>
          </td>
        </tr>
      );
    });

  const showFilterBar = activeTab === "stores" || activeTab === "employees";

  return (
    <section className="p-4 sm:p-6 space-y-6 max-w-[1200px] mx-auto">
      <div className="flex flex-col sm:flex-row justify-between items-start sm:items-center gap-4">
        <div>
          <h1 className="text-2xl font-extrabold text-slate-800 tracking-tight">
            System Settings
          </h1>
          <p className="text-sm text-slate-500 font-medium mt-1">
            Manage global hierarchy, locations, and access control.
          </p>
        </div>
        <button
          type="button"
          onClick={() => openModal()}
          className="flex items-center bg-indigo-600 hover:bg-indigo-700 text-white px-5 py-2.5 rounded-xl font-bold text-sm shadow-md transition-all active:scale-95"
        >
          <PlusIcon /> Add {entityLabel}
        </button>
      </div>

      {showFilterBar && (
        <div className="bg-white rounded-xl shadow-sm border border-slate-200 p-4 flex flex-col sm:flex-row items-stretch sm:items-end justify-between gap-4">
          <div className="w-full sm:w-64">
            <label className="block text-[11px] font-bold text-slate-500 uppercase tracking-wide mb-1">
              Filter by Market
            </label>
            <select
              value={filterMarket}
              onChange={(e) => updateView({ filterMarket: e.target.value })}
              className="border border-slate-300 rounded-lg px-3 py-2 text-sm w-full outline-none focus:ring-2 focus:ring-indigo-500 bg-white"
            >
              <option value="">All Markets</option>
              {dropdownMarkets.map((m) => (
                <option key={m.id} value={String(m.id)}>
                  {m.name}
                </option>
              ))}
            </select>
          </div>

          {activeTab === "employees" && (
            <button
              type="button"
              onClick={() =>
                updateView({ filterMissingNtid: !filterMissingNtid })
              }
              className={`text-left border rounded-xl p-3 flex items-center justify-between transition-all w-full sm:w-72 shadow-sm ${
                filterMissingNtid
                  ? "bg-rose-600 border-rose-700 text-white shadow-md ring-2 ring-rose-300"
                  : "bg-rose-50 border-rose-200 text-rose-800 hover:bg-rose-100"
              }`}
            >
              <div>
                <p
                  className={`text-[10px] font-bold uppercase tracking-wider ${
                    filterMissingNtid ? "text-rose-100" : "text-rose-500"
                  }`}
                >
                  {filterMissingNtid ? "Filter Active" : "Action Required"}
                </p>
                <h3 className="text-sm font-extrabold mt-0.5">
                  Missing NT IDs
                </h3>
              </div>
              <div
                className={`text-2xl font-black font-mono ${
                  filterMissingNtid ? "text-white" : "text-rose-600"
                }`}
              >
                {missingNtidCount}
              </div>
            </button>
          )}
        </div>
      )}

      <div className="bg-white rounded-xl shadow-sm border border-slate-200 overflow-hidden">
        <div className="flex border-b border-slate-200 overflow-x-auto custom-scrollbar">
          {tabs.map((t) => (
            <button
              key={t.id}
              type="button"
              onClick={() =>
                updateView({
                  activeTab: t.id,
                  filterMissingNtid:
                    t.id === "employees" ? filterMissingNtid : false,
                })
              }
              className={`flex-1 py-3 px-6 text-sm font-bold tracking-wide uppercase transition-colors whitespace-nowrap ${
                activeTab === t.id
                  ? "border-b-2 border-indigo-600 text-indigo-700 bg-indigo-50/50"
                  : "text-slate-500 hover:bg-slate-50 hover:text-slate-700"
              }`}
            >
              {t.label}
            </button>
          ))}
        </div>

        <div className="overflow-x-auto custom-scrollbar min-h-[360px]">
          {isLoading ? (
            <TableSkeleton colCount={colCount} />
          ) : rows.length === 0 ? (
            <div className="flex justify-center items-center py-20 text-slate-400 text-sm font-medium">
              No {activeTab} found. Click &ldquo;Add {entityLabel}&rdquo; to
              create one.
            </div>
          ) : (
            <table className="w-full text-left text-sm whitespace-nowrap">
              <thead className="bg-slate-50 text-slate-500 font-bold uppercase tracking-wider text-[11px] border-b border-slate-200">
                <tr>
                  <th className="px-4 py-3 w-16 text-center">Edit</th>
                  {renderTableHeaders()}
                </tr>
              </thead>
              <tbody>{renderTableRows()}</tbody>
            </table>
          )}
        </div>

        <div className="flex items-center justify-between p-4 border-t border-slate-200">
          <span className="text-[11px] font-bold text-slate-500 uppercase">
            Page {page} of {totalPages}{" "}
            <span className="ml-2 lowercase font-medium text-slate-400">
              ({totalRecords} total records)
            </span>
          </span>
          <div className="flex gap-2">
            <button
              type="button"
              onClick={() => updateView({ page: Math.max(1, page - 1) })}
              disabled={page <= 1 || isLoading}
              className="px-3.5 py-1.5 bg-slate-100 text-slate-700 rounded-md text-xs font-bold hover:bg-slate-200 transition-colors disabled:opacity-50"
            >
              Prev
            </button>
            <button
              type="button"
              onClick={() =>
                updateView({ page: Math.min(totalPages, page + 1) })
              }
              disabled={page >= totalPages || isLoading}
              className="px-3.5 py-1.5 bg-slate-100 text-slate-700 rounded-md text-xs font-bold hover:bg-slate-200 transition-colors disabled:opacity-50"
            >
              Next
            </button>
          </div>
        </div>
      </div>

      {/* Add / Edit Modal */}
      {isModalOpen && (
        <div
          role="dialog"
          aria-modal="true"
          aria-label={`${modalEntity ? "Edit" : "New"} ${entityLabel}`}
          className="fixed inset-0 z-50 flex items-center justify-center bg-slate-900/60 backdrop-blur-sm p-4 overflow-y-auto"
          onClick={(e) => {
            if (e.target === e.currentTarget && !isSaving) closeModal();
          }}
        >
          <div className="bg-white rounded-2xl shadow-2xl w-full max-w-lg p-6 my-auto">
            <div className="flex items-center justify-between mb-5 border-b border-slate-100 pb-3">
              <h2 className="text-xl font-extrabold text-slate-800">
                {modalEntity ? `Edit ${entityLabel}` : `New ${entityLabel}`}
              </h2>
              <button
                type="button"
                disabled={isSaving}
                onClick={closeModal}
                className="px-2.5 py-1 rounded-lg bg-slate-100 hover:bg-slate-200 text-xs font-bold text-slate-600 disabled:opacity-50"
              >
                Esc ✕
              </button>
            </div>

            <form onSubmit={handleSubmit(onSubmit)} className="space-y-4">
              <div
                className={
                  activeTab === "users"
                    ? "grid grid-cols-1 sm:grid-cols-2 gap-4"
                    : "space-y-4"
                }
              >
                {renderFormFields()}
              </div>

              {modalEntity && (
                <div className="bg-slate-50 p-4 rounded-xl border border-slate-200">
                  <label className="flex items-center gap-3 cursor-pointer">
                    <input
                      type="checkbox"
                      disabled={isSaving || isEditingSelf}
                      {...register("is_active")}
                      className="w-5 h-5 rounded border-slate-300 text-indigo-600 focus:ring-indigo-500 disabled:opacity-50"
                    />
                    <span className="text-sm font-bold text-slate-700">
                      {entityLabel} is Active
                    </span>
                  </label>
                  <p className="text-[11px] text-slate-500 mt-1">
                    {isEditingSelf
                      ? "You cannot deactivate your own account."
                      : "Unchecking hides it from dropdowns while preserving historical records."}
                  </p>
                </div>
              )}

              <div className="pt-4 flex justify-end gap-3 border-t border-slate-100">
                <button
                  type="button"
                  disabled={isSaving}
                  onClick={closeModal}
                  className="px-5 py-2.5 text-sm font-bold text-slate-600 bg-slate-100 hover:bg-slate-200 rounded-xl transition-colors disabled:opacity-50"
                >
                  Cancel
                </button>
                <button
                  type="submit"
                  disabled={isSaving}
                  className="px-5 py-2.5 text-sm font-bold text-white bg-indigo-600 hover:bg-indigo-700 rounded-xl shadow-md transition-colors disabled:opacity-50"
                >
                  {isSaving ? "Saving..." : `Save ${entityLabel}`}
                </button>
              </div>
            </form>
          </div>
        </div>
      )}
    </section>
  );
}
