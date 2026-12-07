import React, { useState, useEffect, useCallback, useMemo } from "react";
import toast from "react-hot-toast";
import { useGlobalState } from "../context/GlobalStateContext.jsx";
import { useAuth } from "../context/AuthContext.jsx";
import api from "../services/api.js";
import { fmt2, num, toISO, downloadCSV } from "../utils/utils.js";
import ChargebackEntryModal from "../components/ChargebackEntryModal.jsx";
import BookClosedPopup from "../components/BookClosedPopup.jsx";

const ROWS_PER_PAGE = 25;

function getCurrentYearMonth() {
  const d = new Date();
  return { y: d.getFullYear(), m: d.getMonth() + 1 };
}
function daysInMonth(year, month) {
  return new Date(year, month, 0).getDate();
}
function pad2(n) {
  return String(n).padStart(2, "0");
}

export default function ChargebackHistoryPage() {
  const { selectedMarket, selectedStore, markets } = useGlobalState();
  const { user } = useAuth();
  const { y: curY, m: curM } = useMemo(getCurrentYearMonth, []);

  const canWrite = [
    "admin",
    "super_admin",
    "expense_commission_manager",
    "market_manager",
  ].includes(user?.role);

  const canDelete = [
    "admin",
    "super_admin",
    "expense_commission_manager",
  ].includes(user?.role);

  const displayMarketName =
    (markets || []).find((m) => String(m.id) === String(selectedMarket))
      ?.name || "All Markets";

  const [rows, setRows] = useState([]);
  const [totalAmount, setTotalAmount] = useState(0);
  const [currentPage, setCurrentPage] = useState(1);
  const [totalPages, setTotalPages] = useState(1);
  const [isLoading, setIsLoading] = useState(false);

  const [year, setYear] = useState(curY);
  const [month, setMonth] = useState(curM);
  const [fStore, setFStore] = useState(selectedStore || "");
  const [availableStores, setAvailableStores] = useState([]);
  const [statusFilter, setStatusFilter] = useState("all");
  const [searchTerm, setSearchTerm] = useState("");

  const [modalOpen, setModalOpen] = useState(false);
  const [editingRow, setEditingRow] = useState(null);
  const [showClosedPopup, setShowClosedPopup] = useState(false);

  useEffect(() => {
    if (selectedMarket) {
      api
        .getStores(selectedMarket)
        .then((res) =>
          setAvailableStores(Array.isArray(res) ? res : res?.data || []),
        )
        .catch(() => setAvailableStores([]));
    } else {
      setAvailableStores([]);
    }
  }, [selectedMarket]);

  useEffect(() => {
    setFStore(selectedStore || "");
  }, [selectedStore]);

  useEffect(() => {
    setCurrentPage(1);
  }, [selectedMarket, fStore, year, month, statusFilter, searchTerm]);

  const { fromDate, toDate } = useMemo(() => {
    const lastDay = daysInMonth(year, month);
    return {
      fromDate: `${year}-${pad2(month)}-01`,
      toDate: `${year}-${pad2(month)}-${pad2(lastDay)}`,
    };
  }, [year, month]);

  const loadChargebacks = useCallback(async () => {
    setIsLoading(true);
    try {
      const res = await api.getChargebacks({
        market_id: selectedMarket || undefined,
        store_id: fStore || undefined,
        status: statusFilter === "all" ? undefined : statusFilter,
        date_from: fromDate,
        date_to: toDate,
        search: searchTerm.trim() || undefined,
        page: currentPage,
        limit: ROWS_PER_PAGE,
      });

      setRows(res.data || []);
      setTotalAmount(res.summary?.total_chargeback_amount || 0);
      setTotalPages(res.pagination?.totalPages || 1);
    } catch (err) {
      console.error("Failed to load chargebacks:", err);
      toast.error("Failed to load chargebacks.");
    } finally {
      setIsLoading(false);
    }
  }, [
    selectedMarket,
    fStore,
    statusFilter,
    fromDate,
    toDate,
    searchTerm,
    currentPage,
  ]);

  useEffect(() => {
    loadChargebacks();
  }, [loadChargebacks]);

  const handleDelete = async (row) => {
    if (
      !window.confirm(
        `Delete chargeback #${row.id} ($${fmt2(row.chargeback_amount)})?`,
      )
    ) {
      return;
    }
    const toastId = toast.loading("Deleting chargeback...");
    try {
      await api.deleteChargeback(row.id, toISO(row.date), row.market_id);
      toast.success("Chargeback deleted.", { id: toastId });
      loadChargebacks();
    } catch (err) {
      if (
        err?.error === "BOOK_CLOSED" ||
        (err?.message || "").toLowerCase().includes("book closed")
      ) {
        toast.dismiss(toastId);
        setShowClosedPopup(true);
      } else {
        toast.error(err?.message || "Failed to delete chargeback.", {
          id: toastId,
        });
      }
    }
  };

  const handleExport = () => {
    if (!rows.length) return toast.error("No data to export.");
    const headers = [
      "Date",
      "Market",
      "Store",
      "Responsible Employees",
      "Total Chargeback",
      "Per Employee Split",
      "Status",
      "Notes",
    ];
    const lines = [headers.join(",")];
    rows.forEach((r) => {
      const emps = Array.isArray(r.employees) ? r.employees : [];
      const empNames = emps.map((e) => e.full_name).join(" | ");
      const split =
        emps.length > 0 ? num(r.chargeback_amount) / emps.length : 0;
      lines.push(
        [
          toISO(r.date),
          (r.market || "").replaceAll(",", " "),
          (r.store || "").replaceAll(",", " "),
          empNames.replaceAll(",", " "),
          num(r.chargeback_amount),
          split.toFixed(2),
          r.status || "pending",
          (r.notes || "").replaceAll(",", " "),
        ].join(","),
      );
    });
    downloadCSV(`chargebacks_${year}_${pad2(month)}.csv`, lines.join("\n"));
  };

  const yearOptions = useMemo(
    () => Array.from({ length: 6 }, (_, i) => curY - 4 + i),
    [curY],
  );
  const monthOptions = [
    { v: 1, label: "Jan" },
    { v: 2, label: "Feb" },
    { v: 3, label: "Mar" },
    { v: 4, label: "Apr" },
    { v: 5, label: "May" },
    { v: 6, label: "Jun" },
    { v: 7, label: "Jul" },
    { v: 8, label: "Aug" },
    { v: 9, label: "Sep" },
    { v: 10, label: "Oct" },
    { v: 11, label: "Nov" },
    { v: 12, label: "Dec" },
  ];

  return (
    <section className="p-4 sm:p-6 space-y-6 max-w-[1600px] mx-auto">
      {/* FILTER BAR */}
      <div className="bg-white rounded-xl shadow-sm border border-slate-200 p-4">
        <div className="mb-4 flex flex-col sm:flex-row gap-3 items-center justify-between border-b border-slate-100 pb-4">
          <input
            type="text"
            placeholder="Search by Store, Market, or Notes..."
            value={searchTerm}
            onChange={(e) => setSearchTerm(e.target.value)}
            className="w-full sm:max-w-md px-4 py-2 border border-slate-300 rounded-lg text-sm outline-none focus:ring-2 focus:ring-rose-500"
          />
          <div className="flex items-center gap-2 w-full sm:w-auto justify-end">
            {canWrite && (
              <button
                type="button"
                onClick={() => {
                  setEditingRow(null);
                  setModalOpen(true);
                }}
                className="px-4 py-2 bg-rose-600 hover:bg-rose-700 text-white rounded-lg text-sm font-bold shadow-sm"
              >
                + Log Chargeback
              </button>
            )}
            <button
              type="button"
              onClick={handleExport}
              className="px-4 py-2 bg-slate-700 hover:bg-slate-800 text-white rounded-lg text-sm font-bold shadow-sm"
            >
              Export CSV
            </button>
          </div>
        </div>

        <div className="grid gap-4 grid-cols-2 sm:grid-cols-5 items-end">
          <div>
            <label className="block text-[11px] font-bold text-slate-500 uppercase mb-1">
              Market
            </label>
            <input
              type="text"
              value={displayMarketName}
              disabled
              className="w-full border border-slate-200 rounded-md px-3 py-2 text-sm bg-slate-50 text-slate-500"
            />
          </div>
          <div>
            <label className="block text-[11px] font-bold text-slate-500 uppercase mb-1">
              Store
            </label>
            <select
              value={fStore}
              onChange={(e) =>
                setFStore(e.target.value ? parseInt(e.target.value, 10) : "")
              }
              className="w-full border border-slate-300 rounded-md px-3 py-2 text-sm bg-white"
            >
              <option value="">All Stores</option>
              {availableStores.map((s) => (
                <option key={s.id} value={s.id}>
                  {s.name} {s.code ? `(${s.code})` : ""}
                </option>
              ))}
            </select>
          </div>
          <div>
            <label className="block text-[11px] font-bold text-slate-500 uppercase mb-1">
              Year
            </label>
            <select
              value={year}
              onChange={(e) => setYear(Number(e.target.value))}
              className="w-full border border-slate-300 rounded-md px-3 py-2 text-sm bg-white"
            >
              {yearOptions.map((y) => (
                <option key={y} value={y}>
                  {y}
                </option>
              ))}
            </select>
          </div>
          <div>
            <label className="block text-[11px] font-bold text-slate-500 uppercase mb-1">
              Month
            </label>
            <select
              value={month}
              onChange={(e) => setMonth(Number(e.target.value))}
              className="w-full border border-slate-300 rounded-md px-3 py-2 text-sm bg-white"
            >
              {monthOptions.map((m) => (
                <option key={m.v} value={m.v}>
                  {m.label}
                </option>
              ))}
            </select>
          </div>
          <div>
            <label className="block text-[11px] font-bold text-slate-500 uppercase mb-1">
              Status
            </label>
            <select
              value={statusFilter}
              onChange={(e) => setStatusFilter(e.target.value)}
              className="w-full border border-slate-300 rounded-md px-3 py-2 text-sm bg-white"
            >
              <option value="all">All</option>
              <option value="pending">Pending</option>
              <option value="resolved">Resolved</option>
              <option value="deducted">Deducted</option>
            </select>
          </div>
        </div>
      </div>

      {/* TABLE */}
      <div className="bg-white rounded-xl shadow-sm border border-slate-200 p-4">
        <div className="flex flex-col sm:flex-row items-start sm:items-center justify-between mb-4 gap-2">
          <div className="flex items-center gap-3">
            <h2 className="text-lg font-bold text-slate-800">
              Chargeback History
            </h2>
            <span className="text-xs font-bold bg-slate-100 text-slate-600 px-3 py-1 rounded-full">
              {rows.length} shown
            </span>
          </div>
          <span className="text-sm font-bold bg-rose-100 text-rose-700 px-4 py-1.5 rounded-full">
            Total Chargebacks: ${fmt2(totalAmount)}
          </span>
        </div>

        <div className="overflow-x-auto rounded-lg border border-slate-200">
          <table className="w-full text-left text-xs whitespace-nowrap">
            <thead className="bg-slate-50 text-slate-500 font-bold uppercase tracking-wider border-b border-slate-200">
              <tr>
                <th className="px-3 py-3">Date</th>
                <th className="px-3 py-3">Market / Store</th>
                <th className="px-3 py-3">Responsible Employees</th>
                <th className="px-3 py-3 text-right">Amount</th>
                <th className="px-3 py-3 text-right">Per Emp Split</th>
                <th className="px-3 py-3">Notes</th>
                <th className="px-3 py-3 text-center">Status</th>
                <th className="px-3 py-3 text-center">Actions</th>
              </tr>
            </thead>
            <tbody className="divide-y divide-slate-100 bg-white">
              {isLoading ? (
                <tr>
                  <td colSpan="8" className="py-10 text-center text-slate-500">
                    Loading chargebacks...
                  </td>
                </tr>
              ) : rows.length === 0 ? (
                <tr>
                  <td colSpan="8" className="py-10 text-center text-slate-500">
                    No chargebacks found.
                  </td>
                </tr>
              ) : (
                rows.map((r) => {
                  const emps = Array.isArray(r.employees) ? r.employees : [];
                  const split =
                    emps.length > 0
                      ? num(r.chargeback_amount) / emps.length
                      : 0;
                  return (
                    <tr key={r.id} className="hover:bg-rose-50/30">
                      <td className="px-3 py-2.5 font-medium text-slate-700">
                        {toISO(r.date)}
                      </td>
                      <td className="px-3 py-2.5">
                        <div className="font-semibold text-slate-800">
                          {r.store || "-"}
                        </div>
                        <div className="text-[10px] text-slate-400">
                          {r.market || "-"}
                        </div>
                      </td>
                      <td className="px-3 py-2.5">
                        <div className="flex flex-wrap gap-1 max-w-xs whitespace-normal">
                          {emps.length > 0 ? (
                            emps.map((e) => (
                              <span
                                key={e.id}
                                className="px-2 py-0.5 rounded-full bg-slate-100 text-slate-700 text-[10px] font-semibold"
                              >
                                {e.full_name}
                              </span>
                            ))
                          ) : (
                            <span className="text-slate-400">—</span>
                          )}
                        </div>
                      </td>
                      <td className="px-3 py-2.5 text-right font-mono font-extrabold text-rose-700">
                        ${fmt2(r.chargeback_amount)}
                      </td>
                      <td className="px-3 py-2.5 text-right font-mono text-slate-600">
                        ${fmt2(split)}
                      </td>
                      <td className="px-3 py-2.5 max-w-[220px] truncate text-slate-600">
                        {r.notes || "—"}
                      </td>
                      <td className="px-3 py-2.5 text-center">
                        <span
                          className={`px-2 py-0.5 rounded text-[10px] font-bold uppercase ${
                            r.status === "deducted"
                              ? "bg-emerald-100 text-emerald-700"
                              : r.status === "resolved"
                                ? "bg-blue-100 text-blue-700"
                                : "bg-amber-100 text-amber-700"
                          }`}
                        >
                          {r.status || "pending"}
                        </span>
                      </td>
                      <td className="px-3 py-2.5 text-center">
                        <div className="flex items-center justify-center gap-1.5">
                          {canWrite && (
                            <button
                              type="button"
                              onClick={() => {
                                setEditingRow(r);
                                setModalOpen(true);
                              }}
                              className="px-2.5 py-1 bg-slate-100 hover:bg-slate-200 text-slate-700 rounded text-[11px] font-bold"
                            >
                              Edit
                            </button>
                          )}
                          {canDelete && (
                            <button
                              type="button"
                              onClick={() => handleDelete(r)}
                              className="px-2.5 py-1 bg-rose-50 hover:bg-rose-100 text-rose-700 rounded text-[11px] font-bold"
                            >
                              Delete
                            </button>
                          )}
                        </div>
                      </td>
                    </tr>
                  );
                })
              )}
            </tbody>
          </table>
        </div>

        <div className="flex items-center justify-between pt-4">
          <span className="text-xs font-bold text-slate-500">
            Page {currentPage} of {totalPages}
          </span>
          <div className="flex gap-2">
            <button
              type="button"
              onClick={() => setCurrentPage((p) => Math.max(1, p - 1))}
              disabled={currentPage === 1 || isLoading}
              className="px-4 py-1.5 bg-slate-200 text-slate-700 rounded-md text-xs font-bold disabled:opacity-50"
            >
              Prev
            </button>
            <button
              type="button"
              onClick={() => setCurrentPage((p) => Math.min(totalPages, p + 1))}
              disabled={
                currentPage === totalPages || totalPages === 0 || isLoading
              }
              className="px-4 py-1.5 bg-slate-200 text-slate-700 rounded-md text-xs font-bold disabled:opacity-50"
            >
              Next
            </button>
          </div>
        </div>
      </div>

      <ChargebackEntryModal
        isOpen={modalOpen}
        onClose={() => {
          setModalOpen(false);
          setEditingRow(null);
        }}
        onSuccess={loadChargebacks}
        onBookClosed={() => setShowClosedPopup(true)}
        marketId={selectedMarket}
        availableStores={availableStores}
        initialData={editingRow}
      />

      <BookClosedPopup
        isOpen={showClosedPopup}
        onClose={() => setShowClosedPopup(false)}
      />
    </section>
  );
}
