// src/components/PayrollTable.jsx
import React from "react";
import { fmt2, num, toISO } from "../utils/utils.js";
import TruncatedTooltip from "./TruncatedTooltip.jsx";

function getStatusBadgeClass(status) {
  if (status === "approved") return "bg-emerald-100 text-emerald-700";
  if (status === "rejected") return "bg-rose-100 text-rose-700";
  return "bg-amber-100 text-amber-800";
}

function getPaymentBadgeClass(paymentStatus) {
  return paymentStatus === "paid"
    ? "bg-emerald-100 text-emerald-700"
    : "bg-amber-100 text-amber-800";
}

function getAuditBadgeClass(auditStatus) {
  return auditStatus === "audited"
    ? "bg-blue-100 text-blue-700"
    : "bg-slate-100 text-slate-500";
}

function TableSkeletonRows({ colCount, rows = 6 }) {
  return Array.from({ length: rows }).map((_, rowIdx) => (
    <tr key={rowIdx} className="h-12">
      {Array.from({ length: colCount }).map((__, colIdx) => (
        <td key={colIdx} className="px-3 py-3">
          <div className="h-3.5 bg-slate-200/80 rounded animate-pulse w-full max-w-[110px]" />
        </td>
      ))}
    </tr>
  ));
}

export default function PayrollTable({
  rows = [],
  variant = "full", // "full" | "history"
  wideActions = false,
  isLoading = false,
  grandTotal = 0,
  pageTotal = 0,
  emptyMessage = "No payroll records found.",
  onViewRow,
  renderActions,
}) {
  const isHistory = variant === "history";
  const actionWidthClass = wideActions
    ? "w-[172px] min-w-[172px] max-w-[172px]"
    : isHistory
      ? "w-[104px] min-w-[104px] max-w-[104px]"
      : "w-[136px] min-w-[136px] max-w-[136px]";
  const stickyEmpLeftClass = wideActions
    ? "left-[172px]"
    : isHistory
      ? "left-[104px]"
      : "left-[136px]";
  const totalColCount = isHistory ? 10 : 16;

  return (
    <div className="overflow-x-auto rounded-lg border border-slate-200 custom-scrollbar">
      <table className="w-full text-left text-xs whitespace-nowrap">
        <thead className="bg-slate-50 text-slate-500 font-bold uppercase tracking-wider border-b border-slate-200">
          <tr>
            <th
              className={`${actionWidthClass} px-2 py-3 sticky left-0 bg-slate-50 z-30 text-center`}
            >
              Action
            </th>
            <th
              className={`w-[180px] min-w-[180px] max-w-[180px] px-3 py-3 sticky ${stickyEmpLeftClass} bg-slate-50 z-30 border-r shadow-[2px_0_5px_-2px_rgba(0,0,0,0.08)]`}
            >
              Employee
            </th>
            <th className="px-3 py-3">Date</th>
            <th className="px-3 py-3">Market / Store</th>
            <th className="px-3 py-3">Period</th>
            <th className="px-3 py-3">Pay Details</th>

            {isHistory ? (
              <>
                <th className="px-3 py-3 text-right bg-indigo-50 text-indigo-900 border-l border-slate-200">
                  Final Pay
                </th>
                <th className="px-3 py-3 text-right bg-sky-50 text-sky-900 border-l border-slate-200">
                  Paid by MM
                </th>
                <th className="px-3 py-3 text-center border-l border-slate-200">
                  Payment
                </th>
                <th className="px-3 py-3 text-center">Status / Audit</th>
              </>
            ) : (
              <>
                <th className="p-0 border-l-2 border-slate-200 bg-fuchsia-50/50 min-w-[120px]">
                  <div className="border-b border-fuchsia-200 py-1.5 text-center text-[10px] font-extrabold text-fuchsia-900">
                    WEEK 1
                  </div>
                  <div className="flex divide-x divide-fuchsia-200 text-[9px] text-fuchsia-700 text-center font-bold">
                    <div className="flex-1 py-1">DAYS</div>
                    <div className="flex-1 py-1">HOURS</div>
                  </div>
                </th>
                <th className="p-0 border-l border-slate-200 bg-orange-50/50 min-w-[120px]">
                  <div className="border-b border-orange-200 py-1.5 text-center text-[10px] font-extrabold text-orange-900">
                    WEEK 2
                  </div>
                  <div className="flex divide-x divide-orange-200 text-[9px] text-orange-700 text-center font-bold">
                    <div className="flex-1 py-1">DAYS</div>
                    <div className="flex-1 py-1">HOURS</div>
                  </div>
                </th>
                <th className="p-0 border-l-2 border-slate-200 bg-amber-50/50 min-w-[180px]">
                  <div className="border-b border-amber-200 py-1.5 text-center text-[10px] font-extrabold text-amber-900">
                    TOTALS
                  </div>
                  <div className="flex divide-x divide-amber-200 text-[9px] text-amber-700 text-center font-bold">
                    <div className="flex-1 py-1">ADJ (D/H)</div>
                    <div className="flex-1 py-1">DAYS</div>
                    <div className="flex-1 py-1">HOURS</div>
                  </div>
                </th>
                <th className="p-0 border-l-2 border-slate-200 bg-emerald-50/50 min-w-[160px]">
                  <div className="border-b border-emerald-200 py-1.5 text-center text-[10px] font-extrabold text-emerald-900">
                    ADDITIONS (+)
                  </div>
                  <div className="flex divide-x divide-emerald-200 text-[9px] text-emerald-700 text-center font-bold">
                    <div className="flex-1 py-1 w-20">CREDITS</div>
                    <div className="flex-1 py-1 w-20">REIMB</div>
                  </div>
                </th>
                <th className="p-0 border-l border-slate-200 bg-rose-50/50 min-w-[200px]">
                  <div className="border-b border-rose-200 py-1.5 text-center text-[10px] font-extrabold text-rose-900">
                    LOP &amp; DEDUCTIONS
                  </div>
                  <div className="flex divide-x divide-rose-200 text-[9px] text-rose-700 text-center font-bold">
                    <div className="flex-1 py-1">LOP</div>
                    <div className="flex-1 py-1">DEDUCTIONS</div>
                    <div className="flex-1 py-1">ADVANCES</div>
                  </div>
                </th>
                <th className="p-0 border-l-2 border-slate-200 bg-indigo-50/50 min-w-[220px]">
                  <div className="border-b border-indigo-200 py-1.5 text-center text-[10px] font-extrabold text-indigo-900">
                    PAY SUMMARY ($)
                  </div>
                  <div className="flex divide-x divide-indigo-200 text-[9px] text-indigo-700 text-center font-bold">
                    <div className="flex-1 py-1">GROSS</div>
                    <div className="flex-1 py-1">NET</div>
                    <div className="flex-1 py-1 bg-indigo-100 text-indigo-900">
                      FINAL
                    </div>
                  </div>
                </th>
                <th className="p-0 border-l-2 border-slate-200 bg-sky-50/50 min-w-[200px]">
                  <div className="border-b border-sky-200 py-1.5 text-center text-[10px] font-extrabold text-sky-900">
                    PAID BY MM
                  </div>
                  <div className="flex divide-x divide-sky-200 text-[9px] text-sky-700 text-center font-bold">
                    <div className="flex-1 py-1 w-24">AMOUNT</div>
                    <div className="flex-1 py-1 w-32">NOTE</div>
                  </div>
                </th>
                <th className="px-3 py-3 border-l-2 border-slate-200">
                  Details / Notes
                </th>
                <th className="px-3 py-3 text-center">Payment</th>
                <th className="px-3 py-3 text-center">Status / Audit</th>
              </>
            )}
          </tr>
        </thead>

        <tbody className="divide-y divide-slate-100 bg-white">
          {isLoading ? (
            <TableSkeletonRows colCount={totalColCount} />
          ) : rows.length === 0 ? (
            <tr>
              <td
                colSpan={totalColCount}
                className="py-12 text-center text-slate-500 font-medium"
              >
                {emptyMessage}
              </td>
            </tr>
          ) : (
            rows.map((r, index) => {
              const finalNum = num(r.net_final_pay ?? r.amount ?? 0);
              const mmPaidNum = num(r.add_amount_by_mm ?? 0);
              const lopNum = num(r.lop_count);
              const showMmPaid =
                r.payment_status === "paid" ||
                (r.add_amount_by_mm !== null &&
                  r.add_amount_by_mm !== undefined &&
                  mmPaidNum > 0);
              const isPendingVariance =
                r.payment_status === "paid" && r.status === "pending";
              const activeRate =
                r.pay_type === "salaried"
                  ? num(r.salary_hike) > 0
                    ? r.salary_hike
                    : r.salary
                  : num(r.pay_rate_hike) > 0
                    ? r.pay_rate_hike
                    : r.pay_rate;

              return (
                <tr
                  key={r.id ?? index}
                  onClick={onViewRow ? () => onViewRow(r) : undefined}
                  className={`hover:bg-blue-50/70 transition-colors group h-12 ${
                    onViewRow ? "cursor-pointer" : ""
                  }`}
                >
                  <td
                    className={`${actionWidthClass} px-2 py-2 sticky left-0 bg-white group-hover:bg-blue-50 z-10 text-center`}
                    onClick={(e) => e.stopPropagation()}
                  >
                    <div className="flex flex-row items-center justify-center gap-1 w-full mx-auto">
                      {onViewRow && (
                        <button
                          type="button"
                          onClick={() => onViewRow(r)}
                          className="text-indigo-600 bg-indigo-50 hover:bg-indigo-100 p-1.5 rounded transition-colors"
                          title="View payslip details"
                          aria-label={`View payroll #${r.id} for ${r.employee_name || "employee"}`}
                        >
                          <svg
                            className="h-4 w-4"
                            fill="none"
                            viewBox="0 0 24 24"
                            stroke="currentColor"
                            strokeWidth={2}
                          >
                            <path
                              strokeLinecap="round"
                              strokeLinejoin="round"
                              d="M15 12a3 3 0 11-6 0 3 3 0 016 0z"
                            />
                            <path
                              strokeLinecap="round"
                              strokeLinejoin="round"
                              d="M2.458 12C3.732 7.943 7.523 5 12 5c4.478 0 8.268 2.943 9.542 7-1.274 4.057-5.064 7-9.542 7-4.477 0-8.268-2.943-9.542-7z"
                            />
                          </svg>
                        </button>
                      )}
                      {renderActions ? renderActions(r) : null}
                    </div>
                  </td>

                  <td
                    className={`w-[180px] min-w-[180px] max-w-[180px] px-3 py-2 sticky ${stickyEmpLeftClass} bg-white group-hover:bg-blue-50 z-10 border-r shadow-[2px_0_5px_-2px_rgba(0,0,0,0.08)]`}
                  >
                    <div className="font-semibold text-slate-800 group-hover:text-indigo-700 truncate transition-colors">
                      {r.employee_name || "—"}
                    </div>
                    <div className="text-[10px] text-slate-400 font-mono truncate">
                      {r.employee_ntid || r.employee_code || "—"}
                    </div>
                  </td>

                  <td className="px-3 py-2 font-medium text-slate-700">
                    {toISO(r.date)}
                  </td>

                  <td className="px-3 py-2">
                    <div className="font-semibold text-slate-800">
                      {r.store ?? "—"}
                    </div>
                    <div className="text-[10px] text-slate-400 font-mono">
                      {r.market ?? "—"}
                    </div>
                  </td>

                  <td className="px-3 py-2 font-semibold text-indigo-700 bg-indigo-50/10">
                    {r.date_period || "—"}
                  </td>

                  <td className="px-3 py-2">
                    <div className="capitalize font-medium text-slate-600">
                      {r.pay_type || "—"}
                    </div>
                    <div className="font-mono text-[10px] text-slate-500">
                      {r.pay_type === "salaried"
                        ? `Sal: $${fmt2(activeRate)}`
                        : `Rate: $${fmt2(activeRate)}`}
                    </div>
                  </td>

                  {isHistory ? (
                    <>
                      <td
                        className={`px-3 py-2 text-right font-mono font-extrabold border-l border-slate-100 bg-indigo-50/20 ${
                          finalNum < 0 ? "text-rose-600" : "text-indigo-900"
                        }`}
                      >
                        ${fmt2(finalNum)}
                      </td>

                      <td className="px-3 py-2 text-right font-mono font-bold text-sky-800 border-l border-slate-100 bg-sky-50/20">
                        {showMmPaid ? `$${fmt2(mmPaidNum)}` : "—"}
                      </td>

                      <td className="px-3 py-2 text-center border-l border-slate-100">
                        <div className="flex flex-col items-center gap-1">
                          <span
                            className={`inline-flex px-2 py-0.5 rounded text-[10px] font-bold uppercase tracking-wider ${getPaymentBadgeClass(
                              r.payment_status,
                            )}`}
                          >
                            {r.payment_status || "pending"}
                          </span>
                          {isPendingVariance && (
                            <span className="inline-flex px-1.5 py-0.5 rounded text-[9px] font-bold uppercase bg-amber-100 text-amber-800">
                              Variance
                            </span>
                          )}
                        </div>
                      </td>

                      <td className="px-3 py-2 text-center">
                        <div className="flex flex-col gap-1 items-center justify-center w-full max-w-[140px] mx-auto">
                          <span
                            className={`inline-flex px-2 py-0.5 rounded text-[10px] font-bold uppercase tracking-wider ${getStatusBadgeClass(
                              r.status,
                            )}`}
                          >
                            {r.status || "pending"}
                          </span>
                          <span
                            className={`inline-flex px-2 py-0.5 rounded text-[9px] font-bold uppercase tracking-wider ${getAuditBadgeClass(
                              r.audit_status,
                            )}`}
                          >
                            {r.audit_status === "audited"
                              ? "Audited"
                              : "Audit Pending"}
                          </span>
                        </div>
                      </td>
                    </>
                  ) : (
                    <>
                      <td className="p-0 border-l-2 border-slate-100 bg-fuchsia-50/10 align-middle">
                        <div className="flex w-full h-full divide-x divide-fuchsia-100/50 min-h-[3rem] text-[11px] font-mono">
                          <div className="flex-1 flex items-center justify-center p-1">
                            {fmt2(r.working_days_1)}
                          </div>
                          <div className="flex-1 flex items-center justify-center p-1">
                            {fmt2(r.hours_worked_1)}
                          </div>
                        </div>
                      </td>

                      <td className="p-0 border-l border-slate-100 bg-orange-50/10 align-middle">
                        <div className="flex w-full h-full divide-x divide-orange-100/50 min-h-[3rem] text-[11px] font-mono">
                          <div className="flex-1 flex items-center justify-center p-1">
                            {fmt2(r.working_days_2)}
                          </div>
                          <div className="flex-1 flex items-center justify-center p-1">
                            {fmt2(r.hours_worked_2)}
                          </div>
                        </div>
                      </td>

                      <td className="p-0 border-l-2 border-slate-100 bg-amber-50/10 align-middle">
                        <div className="flex w-full h-full divide-x divide-amber-100/50 min-h-[3rem] text-[11px] font-mono text-slate-700">
                          <div className="flex-1 flex flex-col items-center justify-center p-1 text-[9px] leading-tight">
                            <span>{fmt2(r.days_adjusted)}d</span>
                            <span>{fmt2(r.hours_adjusted)}h</span>
                          </div>
                          <div className="flex-1 flex items-center justify-center p-1 font-bold">
                            {fmt2(r.total_days_worked)}
                          </div>
                          <div className="flex-1 flex items-center justify-center p-1 font-bold">
                            {fmt2(r.total_hours)}
                          </div>
                        </div>
                      </td>

                      <td className="p-0 border-l-2 border-slate-100 bg-emerald-50/10 align-middle">
                        <div className="flex w-full h-full divide-x divide-emerald-100/50 min-h-[3rem] text-[11px] text-emerald-700 font-mono">
                          <div className="flex-1 flex items-center justify-center p-1 w-20">
                            {fmt2(r.credits)}
                          </div>
                          <div className="flex-1 flex items-center justify-center p-1 w-20">
                            {fmt2(r.reimbursements)}
                          </div>
                        </div>
                      </td>

                      <td className="p-0 border-l border-slate-100 bg-rose-50/10 align-middle">
                        <div className="flex w-full h-full divide-x divide-rose-100/50 min-h-[3rem] text-[11px] font-mono">
                          <div
                            className={`flex-1 flex items-center justify-center p-1 font-semibold ${
                              lopNum > 0
                                ? "text-emerald-700"
                                : lopNum < 0
                                  ? "text-rose-700"
                                  : "text-slate-400"
                            }`}
                          >
                            {lopNum > 0 ? `+${fmt2(lopNum)}` : fmt2(lopNum)}
                          </div>
                          <div className="flex-1 flex items-center justify-center p-1 text-rose-700">
                            {fmt2(r.deductions)}
                          </div>
                          <div className="flex-1 flex items-center justify-center p-1 text-rose-700">
                            {fmt2(r.loans_advances)}
                          </div>
                        </div>
                      </td>

                      <td className="p-0 border-l-2 border-slate-100 bg-indigo-50/10 align-middle">
                        <div className="flex w-full h-full divide-x divide-indigo-100/50 min-h-[3rem] text-[11px] font-mono">
                          <div className="flex-1 flex items-center justify-center p-1 font-bold text-slate-700">
                            ${fmt2(r.gross_pay)}
                          </div>
                          <div className="flex-1 flex items-center justify-center p-1 font-bold text-indigo-700">
                            ${fmt2(r.net_pay)}
                          </div>
                          <div
                            className={`flex-1 flex items-center justify-center p-1 font-extrabold bg-indigo-50/50 ${
                              finalNum < 0 ? "text-rose-600" : "text-indigo-900"
                            }`}
                          >
                            ${fmt2(finalNum)}
                          </div>
                        </div>
                      </td>

                      <td className="p-0 border-l-2 border-slate-100 bg-sky-50/10 align-middle">
                        <div className="flex w-full h-full divide-x divide-sky-100/50 min-h-[3rem] text-[11px] text-sky-800">
                          <div className="flex-1 flex items-center justify-center p-1 font-mono font-bold w-24">
                            {showMmPaid ? `$${fmt2(mmPaidNum)}` : "—"}
                          </div>
                          <div className="flex-1 flex items-center justify-center p-1 text-[10px] leading-tight text-center break-words w-32">
                            <TruncatedTooltip
                              text={r.reason_for_add_amount}
                              maxWidth="max-w-[120px]"
                              placeholder="—"
                            />
                          </div>
                        </div>
                      </td>

                      <td className="px-3 py-2 border-l-2 border-slate-100">
                        <div className="flex flex-col gap-1 text-[10px]">
                          {r.employee_stats &&
                            r.employee_stats !== "None (Default)" &&
                            r.employee_stats !== "Standard (Default)" && (
                              <span className="bg-slate-100 text-slate-600 px-1.5 py-0.5 rounded w-max font-medium">
                                {r.employee_stats}
                              </span>
                            )}
                          <TruncatedTooltip
                            text={r.notes}
                            maxWidth="max-w-[140px]"
                            placeholder="—"
                          />
                        </div>
                      </td>

                      <td className="px-3 py-2 text-center">
                        <div className="flex flex-col items-center gap-1">
                          <span
                            className={`inline-flex px-2 py-0.5 rounded text-[10px] font-bold uppercase tracking-wider ${getPaymentBadgeClass(
                              r.payment_status,
                            )}`}
                          >
                            {r.payment_status || "pending"}
                          </span>
                          {isPendingVariance && (
                            <span className="inline-flex px-1.5 py-0.5 rounded text-[9px] font-bold uppercase bg-amber-100 text-amber-800">
                              Variance
                            </span>
                          )}
                        </div>
                      </td>

                      <td className="px-3 py-2 text-center">
                        <div className="flex flex-col gap-1 items-center justify-center w-full max-w-[140px] mx-auto">
                          <span
                            className={`inline-flex px-2 py-0.5 rounded text-[10px] font-bold uppercase tracking-wider ${getStatusBadgeClass(
                              r.status,
                            )}`}
                          >
                            {r.status || "pending"}
                          </span>
                          {r.reason && (
                            <TruncatedTooltip
                              text={r.reason}
                              maxWidth="max-w-[140px]"
                              placeholder=""
                            />
                          )}
                          <span
                            className={`inline-flex px-2 py-0.5 rounded text-[9px] font-bold uppercase tracking-wider ${getAuditBadgeClass(
                              r.audit_status,
                            )}`}
                          >
                            {r.audit_status === "audited"
                              ? "Audited"
                              : "Audit Pending"}
                          </span>
                        </div>
                      </td>
                    </>
                  )}
                </tr>
              );
            })
          )}
        </tbody>

        <tfoot>
          {isHistory ? (
            <tr className="bg-indigo-50/40 border-t border-indigo-100">
              <td
                colSpan={6}
                className="px-3 py-3 text-right font-extrabold text-indigo-900 uppercase tracking-wider"
              >
                Filtered Grand Total
                <span className="ml-2 text-[10px] font-semibold text-slate-500 normal-case">
                  (Page: ${fmt2(pageTotal)})
                </span>
              </td>
              <td className="px-3 py-3 text-right font-extrabold text-indigo-950 font-mono text-[13px] bg-indigo-100/60 border-l border-indigo-200/60">
                ${fmt2(grandTotal)}
              </td>
              <td colSpan={3} />
            </tr>
          ) : (
            <tr className="bg-indigo-50/30 border-t border-indigo-100">
              <td
                colSpan={11}
                className="px-3 py-3 text-right font-extrabold text-indigo-900 uppercase tracking-widest"
              >
                Filtered Grand Total
                <span className="ml-2 text-[10px] font-semibold text-slate-500 normal-case tracking-normal">
                  (Page: ${fmt2(pageTotal)})
                </span>
              </td>
              <td className="p-0 bg-indigo-100/50">
                <div className="flex w-full h-full divide-x divide-indigo-200/50 min-h-[3rem] text-[12px]">
                  <div className="flex-1" />
                  <div className="flex-1" />
                  <div className="flex-1 flex items-center justify-center p-1 font-extrabold text-indigo-900 font-mono tracking-tight">
                    ${fmt2(grandTotal)}
                  </div>
                </div>
              </td>
              <td colSpan={4} />
            </tr>
          )}
        </tfoot>
      </table>
    </div>
  );
}
