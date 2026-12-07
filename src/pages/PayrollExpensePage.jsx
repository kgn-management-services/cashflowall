// import React, {
//   useState,
//   useEffect,
//   useCallback,
//   useMemo,
//   useRef,
// } from "react";
// import { useNavigate } from "react-router-dom";
// import { useForm, FormProvider } from "react-hook-form";
// import toast from "react-hot-toast";
// import { useGlobalState } from "../context/GlobalStateContext.jsx";
// import { useAuth } from "../context/AuthContext.jsx";
// import api from "../services/api.js";
// import { todayCST, num, fmt2, downloadCSV } from "../utils/utils.js";

// // Extracted Business Logic & UI Components
// import {
//   calculatePayrollTotals,
//   round2,
//   toCents,
// } from "../utils/payrollCalculator.js";
// import PayrollForm from "../components/PayrollForm.jsx";
// import PayrollTable from "../components/PayrollTable.jsx";
// import BookClosedPopup from "../components/BookClosedPopup.jsx";

// const ROWS_PER_PAGE = 20;

// export default function PayrollExpensePage() {
//   const navigate = useNavigate();
//   const { selectedMarket, selectedStore, markets, refreshPendingBadge } =
//     useGlobalState();
//   const { user } = useAuth();

//   const canManagePayment = [
//     "admin",
//     "super_admin",
//     "payroll_manager",
//     "market_manager",
//   ].includes(user?.role);

//   // Pagination & Standard State
//   const [rows, setRows] = useState([]);
//   const [currentPage, setCurrentPage] = useState(1);
//   const [totalPages, setTotalPages] = useState(1);
//   const [pageTotal, setPageTotal] = useState(0);
//   const [grandTotal, setGrandTotal] = useState(0);
//   const [availableStores, setAvailableStores] = useState([]);
//   const [availableEmployees, setAvailableEmployees] = useState([]);
//   const [isLoadingHistory, setIsLoadingHistory] = useState(false);
//   const [showClosedPopup, setShowClosedPopup] = useState(false);

//   // Issue Modal State
//   const [isIssueModalOpen, setIsIssueModalOpen] = useState(false);
//   const [activeIssueRow, setActiveIssueRow] = useState(null);
//   const [issueNotes, setIssueNotes] = useState("");
//   const [isSubmittingIssue, setIsSubmittingIssue] = useState(false);

//   // Paid Modal State
//   const [isPaidModalOpen, setIsPaidModalOpen] = useState(false);
//   const [activePaidRow, setActivePaidRow] = useState(null);
//   const [paidAmount, setPaidAmount] = useState("");
//   const [paidReason, setPaidReason] = useState("");
//   const [isSubmittingPaid, setIsSubmittingPaid] = useState(false);

//   // Bulk Upload State
//   const fileInputRef = useRef(null);
//   const fetchSeqRef = useRef(0);
//   const [previewData, setPreviewData] = useState([]);
//   const [isPreviewModalOpen, setIsPreviewModalOpen] = useState(false);
//   const [isUploading, setIsUploading] = useState(false);
//   const [uploadDate, setUploadDate] = useState(todayCST());

//   // Form Methods for single entry
//   const methods = useForm({
//     defaultValues: {
//       date: todayCST(),
//       pay_type: "payrate",
//       working_days_1: "",
//       hours_worked_1: "",
//       working_days_2: "",
//       hours_worked_2: "",
//       days_adjusted: "",
//       hours_adjusted: "",
//       pay_rate: "",
//       salary: "",
//       total_days_to_work: "",
//       loans_advances: "",
//       reimbursements: "",
//       lop_count: "",
//       notes: "",
//       employee_stats: "Standard (Default)",
//     },
//     mode: "onChange",
//   });

//   const {
//     handleSubmit,
//     watch,
//     reset,
//     setValue,
//     formState: { isSubmitting },
//   } = methods;

//   const watchedStoreId = watch("store_id");
//   const watchedDate = watch("date");
//   const formValues = watch();

//   const calculations = useMemo(
//     () => calculatePayrollTotals(formValues),
//     [formValues],
//   );

//   // Load Stores
//   useEffect(() => {
//     if (selectedMarket) {
//       api
//         .getStores(selectedMarket)
//         .then((res) =>
//           setAvailableStores(Array.isArray(res) ? res : res?.data || []),
//         )
//         .catch((err) => {
//           console.error(err);
//           setAvailableStores([]);
//         });
//     } else {
//       setAvailableStores([]);
//     }
//   }, [selectedMarket]);

//   // Load Employees based on store
//   useEffect(() => {
//     let active = true;
//     if (watchedStoreId) {
//       api
//         .getAdminEmployees(watchedStoreId)
//         .then((res) => {
//           if (active) {
//             const empArray = Array.isArray(res) ? res : res?.data || [];
//             setAvailableEmployees(empArray);
//           }
//         })
//         .catch((err) => {
//           console.error(err);
//           if (active) setAvailableEmployees([]);
//         });
//     } else {
//       setAvailableEmployees([]);
//     }
//     return () => {
//       active = false;
//     };
//   }, [watchedStoreId]);

//   // Auto-set store from context
//   useEffect(() => {
//     if (selectedStore) setValue("store_id", selectedStore);
//   }, [selectedStore, setValue]);

//   // Reset pagination to page 1 when date, store, or market changes
//   useEffect(() => {
//     setCurrentPage(1);
//   }, [watchedDate, watchedStoreId, selectedMarket]);

//   const loadHistory = useCallback(async () => {
//     const seq = ++fetchSeqRef.current;
//     setIsLoadingHistory(true);
//     try {
//       const response = await api.getPayrollExpenses({
//         market_id: selectedMarket || undefined,
//         store_id: watchedStoreId || undefined,
//         date: watchedDate || undefined,
//         page: currentPage,
//         limit: ROWS_PER_PAGE,
//       });

//       if (seq !== fetchSeqRef.current) return;

//       const dataRows = response.data || [];
//       setRows(dataRows);
//       setTotalPages(response.pagination?.totalPages || 1);

//       setGrandTotal(
//         response.summary?.totalAmount ||
//           response.summary?.totals?.net_final_pay ||
//           0,
//       );

//       const pt = dataRows.reduce(
//         (acc, r) =>
//           acc + num(r.net_final_pay ?? r.amount ?? r.amount_numeric ?? 0),
//         0,
//       );
//       setPageTotal(pt);
//     } catch (err) {
//       if (seq !== fetchSeqRef.current) return;
//       console.error(err);
//       toast.error("Failed to load payroll history");
//     } finally {
//       if (seq === fetchSeqRef.current) setIsLoadingHistory(false);
//     }
//   }, [selectedMarket, watchedStoreId, watchedDate, currentPage]);

//   useEffect(() => {
//     loadHistory();
//   }, [loadHistory]);

//   // --- SINGLE ENTRY SUBMIT ---
//   const onSubmit = async (data) => {
//     if (!selectedMarket) {
//       return toast.error("Please select a market before saving.");
//     }

//     const toastId = toast.loading("Saving payroll entry...");
//     try {
//       await api.createPayrollExpense({
//         ...data,
//         market_id: selectedMarket,
//         store_id: parseInt(data.store_id, 10),
//         employee_id: parseInt(data.employee_id, 10),
//         amount: calculations.net_final_pay,
//         ...calculations,
//       });
//       toast.success("Payroll logged successfully!", { id: toastId });

//       // Clear employee-specific fields while preserving date, store, and pay period
//       reset({
//         ...data,
//         employee_id: "",
//         working_days_1: "",
//         hours_worked_1: "",
//         working_days_2: "",
//         hours_worked_2: "",
//         days_adjusted: "",
//         hours_adjusted: "",
//         pay_rate: "",
//         pay_rate_hike: "",
//         salary: "",
//         salary_hike: "",
//         loans_advances: "",
//         reimbursements: "",
//         lop_count: "",
//         add_amount_by_mm: "",
//         reason_for_add_amount: "",
//         notes: "",
//       });
//       loadHistory();
//       if (refreshPendingBadge) refreshPendingBadge();
//     } catch (err) {
//       const errCode = err?.response?.data?.error || err?.error;
//       const errMsg = err?.response?.data?.message || err?.message || "";

//       if (
//         errCode === "BOOK_CLOSED" ||
//         errMsg.toLowerCase().includes("book closed")
//       ) {
//         toast.dismiss(toastId);
//         setShowClosedPopup(true);
//       } else {
//         toast.error(errMsg || "Failed to save entry", { id: toastId });
//       }
//     }
//   };

//   // --- ISSUE HANDLERS ---
//   const openIssueModal = (row) => {
//     setActiveIssueRow(row);
//     setIssueNotes(row.notes || "");
//     setIsIssueModalOpen(true);
//   };

//   const submitIssue = async () => {
//     if (!issueNotes.trim()) {
//       return toast.error("Notes are required to report an issue.");
//     }
//     if (!activeIssueRow) return;

//     setIsSubmittingIssue(true);
//     const toastId = toast.loading("Submitting issue...");

//     try {
//       const targetMarket = activeIssueRow.market_id || selectedMarket;
//       await api.issuePayrollExpense(activeIssueRow.id, {
//         notes: issueNotes.trim(),
//         date: activeIssueRow.date,
//         market_id: targetMarket,
//       });

//       toast.success("Issue submitted and status reset to pending.", {
//         id: toastId,
//       });
//       setIsIssueModalOpen(false);
//       setActiveIssueRow(null);
//       loadHistory();
//       if (refreshPendingBadge) refreshPendingBadge();
//     } catch (err) {
//       if (
//         err?.message === "Book closed for the month. Contact admin." ||
//         err?.error === "BOOK_CLOSED"
//       ) {
//         toast.dismiss(toastId);
//         setIsIssueModalOpen(false);
//         setShowClosedPopup(true);
//       } else {
//         toast.error("Failed to submit issue: " + err.message, { id: toastId });
//       }
//     } finally {
//       setIsSubmittingIssue(false);
//     }
//   };

//   // --- PAID HANDLERS ---
//   const openPaidModal = (row) => {
//     const calculatedFinal = round2(num(row.net_final_pay ?? row.amount ?? 0));
//     const existingMm = num(row.add_amount_by_mm ?? 0);
//     setActivePaidRow(row);
//     setPaidAmount(
//       existingMm > 0 ? String(existingMm) : String(calculatedFinal),
//     );
//     setPaidReason(row.reason_for_add_amount || "");
//     setIsPaidModalOpen(true);
//   };

//   const submitPaid = async () => {
//     if (!activePaidRow) return;

//     const rawTrimmed = String(paidAmount).trim();
//     if (rawTrimmed === "" || Number.isNaN(Number(rawTrimmed))) {
//       return toast.error("Please enter a valid MM Paid Amount.");
//     }

//     const mmAmount = round2(num(rawTrimmed));
//     if (mmAmount < 0) {
//       return toast.error("MM Paid Amount cannot be negative.");
//     }

//     const netFinal = round2(
//       num(activePaidRow.net_final_pay ?? activePaidRow.amount ?? 0),
//     );
//     const amountsMatch = toCents(netFinal) === toCents(mmAmount);

//     if (!amountsMatch && !paidReason.trim()) {
//       return toast.error(
//         "Reason is required because the MM Paid Amount does not match the Final Pay.",
//       );
//     }

//     setIsSubmittingPaid(true);
//     const toastId = toast.loading("Updating payment status...");
//     try {
//       const targetMarket = activePaidRow.market_id || selectedMarket;

//       await api.markPayrollPaid(activePaidRow.id, {
//         add_amount_by_mm: mmAmount,
//         reason_for_add_amount: paidReason.trim(),
//         date: activePaidRow.date,
//         market_id: targetMarket,
//       });

//       if (amountsMatch) {
//         toast.success("Payment details saved successfully!", { id: toastId });
//       } else {
//         toast.success(
//           "Payment saved. Amount difference flagged, status reset to pending.",
//           { id: toastId },
//         );
//       }

//       setIsPaidModalOpen(false);
//       setActivePaidRow(null);
//       loadHistory();
//       if (refreshPendingBadge) refreshPendingBadge();
//     } catch (err) {
//       if (
//         err?.message === "Book closed for the month. Contact admin." ||
//         err?.error === "BOOK_CLOSED"
//       ) {
//         toast.dismiss(toastId);
//         setIsPaidModalOpen(false);
//         setShowClosedPopup(true);
//       } else {
//         toast.error("Failed to update payment: " + err.message, {
//           id: toastId,
//         });
//       }
//     } finally {
//       setIsSubmittingPaid(false);
//     }
//   };

//   // ==========================================
//   // BULK UPLOAD LOGIC
//   // ==========================================
//   const downloadTemplate = () => {
//     const headers = [
//       "store_id",
//       "employee_id",
//       "date_period",
//       "pay_type",
//       "pay_rate",
//       "salary",
//       "working_days_1",
//       "hours_worked_1",
//       "working_days_2",
//       "hours_worked_2",
//       "days_adjusted",
//       "hours_adjusted",
//       "total_days_to_work",
//       "loans_advances",
//       "reimbursements",
//       "lop_count",
//       "notes",
//       "employee_stats",
//     ];
//     downloadCSV("Payroll_Upload_Template.csv", headers.join(",") + "\n");
//     toast.success("Template downloaded!");
//   };

//   const handleFileUpload = (e) => {
//     const file = e.target.files[0];
//     if (!file) return;

//     const reader = new FileReader();
//     reader.onload = (event) => {
//       const text = event.target.result;
//       const lines = text.split(/\r?\n/).filter((line) => line.trim() !== "");
//       if (lines.length < 2) {
//         return toast.error("File is empty or invalid format.");
//       }

//       const parseCSVLine = (line) => {
//         const values = [];
//         let curr = "";
//         let inQuotes = false;
//         for (let i = 0; i < line.length; i++) {
//           const char = line[i];
//           if (char === '"') {
//             inQuotes = !inQuotes;
//           } else if (char === "," && !inQuotes) {
//             values.push(curr);
//             curr = "";
//           } else {
//             curr += char;
//           }
//         }
//         values.push(curr);
//         return values.map((v) => v.trim().replace(/^"|"$/g, "").trim());
//       };

//       const headers = parseCSVLine(lines[0]).map((h) => h.toLowerCase());
//       const parsedRecords = [];

//       for (let i = 1; i < lines.length; i++) {
//         const values = parseCSVLine(lines[i]);
//         const row = {};

//         headers.forEach((header, index) => {
//           let val = values[index] !== undefined ? values[index] : "";
//           if (
//             !["notes", "date_period", "employee_stats", "pay_type"].includes(
//               header,
//             )
//           ) {
//             val = val.replace(/\$|,/g, "");
//           }
//           row[header] = val;
//         });

//         if (row.store_id && row.employee_id) {
//           const calculatedData = calculatePayrollTotals(row);
//           parsedRecords.push({ ...row, ...calculatedData });
//         }
//       }

//       setPreviewData(parsedRecords);
//       setIsPreviewModalOpen(true);
//       if (fileInputRef.current) fileInputRef.current.value = "";
//     };
//     reader.readAsText(file);
//   };

//   const submitBulkUpload = async () => {
//     if (!selectedMarket) return toast.error("Please select a market.");
//     setIsUploading(true);
//     const toastId = toast.loading("Processing bulk upload...");

//     try {
//       await api.bulkCreatePayroll({
//         market_id: selectedMarket,
//         date: uploadDate,
//         records: previewData,
//       });

//       toast.success(`${previewData.length} records successfully uploaded!`, {
//         id: toastId,
//       });
//       setIsPreviewModalOpen(false);
//       setPreviewData([]);
//       loadHistory();
//       if (refreshPendingBadge) refreshPendingBadge();
//     } catch (err) {
//       const errCode = err?.response?.data?.error || err?.error;
//       const errMsg = err?.response?.data?.message || err?.message || "";

//       if (
//         errCode === "BOOK_CLOSED" ||
//         errMsg.toLowerCase().includes("book closed")
//       ) {
//         toast.dismiss(toastId);
//         setIsPreviewModalOpen(false);
//         setShowClosedPopup(true);
//       } else {
//         toast.error(errMsg || "Failed to upload records.", { id: toastId });
//       }
//     } finally {
//       setIsUploading(false);
//     }
//   };

//   const activePaidFinal = activePaidRow
//     ? round2(num(activePaidRow.net_final_pay ?? activePaidRow.amount ?? 0))
//     : 0;
//   const paidDiffers =
//     activePaidRow && toCents(paidAmount) !== toCents(activePaidFinal);

//   return (
//     <section className="p-4 sm:p-6 space-y-6 max-w-[1600px] mx-auto animate-fadeIn">
//       {/* --- ISSUE MODAL --- */}
//       {isIssueModalOpen && (
//         <div className="fixed inset-0 z-[60] flex items-center justify-center bg-slate-900/50 backdrop-blur-sm px-4">
//           <div className="bg-white rounded-xl shadow-2xl w-full max-w-md p-6 transform transition-all">
//             <h3 className="text-lg font-bold text-slate-800 mb-2 flex items-center gap-2">
//               <svg
//                 xmlns="http://www.w3.org/2000/svg"
//                 className="h-6 w-6 text-amber-500"
//                 fill="none"
//                 viewBox="0 0 24 24"
//                 stroke="currentColor"
//                 strokeWidth={2}
//               >
//                 <path
//                   strokeLinecap="round"
//                   strokeLinejoin="round"
//                   d="M12 9v2m0 4h.01m-6.938 4h13.856c1.54 0 2.502-1.667 1.732-3L13.732 4c-.77-1.333-2.694-1.333-3.464 0L3.34 16c-.77 1.333.192 3 1.732 3z"
//                 />
//               </svg>
//               Report Issue / Update Notes
//             </h3>
//             <p className="text-xs text-slate-500 mb-4">
//               Submitting this will reset the approval and audit status to{" "}
//               <strong>Pending</strong>.
//             </p>
//             <textarea
//               className="w-full border border-slate-300 rounded-lg p-3 text-sm focus:ring-2 focus:ring-indigo-500 outline-none mb-4"
//               rows="4"
//               placeholder="Enter the issue details or updated notes..."
//               value={issueNotes}
//               onChange={(e) => setIssueNotes(e.target.value)}
//             />
//             <div className="flex justify-end gap-3">
//               <button
//                 type="button"
//                 onClick={() => setIsIssueModalOpen(false)}
//                 className="px-4 py-2 bg-slate-100 hover:bg-slate-200 text-slate-700 rounded-lg text-sm font-bold"
//               >
//                 Cancel
//               </button>
//               <button
//                 type="button"
//                 onClick={submitIssue}
//                 disabled={isSubmittingIssue}
//                 className="px-4 py-2 bg-amber-500 hover:bg-amber-600 text-white rounded-lg text-sm font-bold shadow-sm disabled:opacity-50"
//               >
//                 {isSubmittingIssue ? "Submitting..." : "Submit Issue"}
//               </button>
//             </div>
//           </div>
//         </div>
//       )}

//       {/* --- PAID MODAL --- */}
//       {isPaidModalOpen && activePaidRow && (
//         <div className="fixed inset-0 z-[60] flex items-center justify-center bg-slate-900/50 backdrop-blur-sm px-4">
//           <div className="bg-white rounded-xl shadow-2xl w-full max-w-md p-6 transform transition-all">
//             <h3 className="text-lg font-bold text-slate-800 mb-2 flex items-center gap-2">
//               <svg
//                 xmlns="http://www.w3.org/2000/svg"
//                 className="h-6 w-6 text-emerald-500"
//                 fill="none"
//                 viewBox="0 0 24 24"
//                 stroke="currentColor"
//                 strokeWidth={2}
//               >
//                 <path
//                   strokeLinecap="round"
//                   strokeLinejoin="round"
//                   d="M9 12l2 2 4-4m6 2a9 9 0 11-18 0 9 9 0 0118 0z"
//                 />
//               </svg>
//               Submit Payment Details
//             </h3>

//             <div className="bg-slate-50 p-3 rounded-lg border border-slate-100 mb-4 flex items-center justify-between">
//               <div>
//                 <p className="text-xs text-slate-500 uppercase font-bold tracking-wide">
//                   Calculated Final Pay
//                 </p>
//                 <p className="text-lg font-mono font-extrabold text-indigo-700">
//                   ${fmt2(activePaidFinal)}
//                 </p>
//               </div>
//               <button
//                 type="button"
//                 onClick={() => setPaidAmount(String(activePaidFinal))}
//                 className="px-2.5 py-1 text-[11px] font-bold bg-indigo-100 hover:bg-indigo-200 text-indigo-800 rounded-md transition-colors"
//               >
//                 Match Final Pay
//               </button>
//             </div>

//             <div className="space-y-4">
//               <div>
//                 <label className="block text-xs font-bold text-slate-500 uppercase tracking-wide mb-1">
//                   MM Paid Amount *
//                 </label>
//                 <input
//                   type="number"
//                   step="0.01"
//                   min="0"
//                   className="w-full border border-slate-300 rounded-lg p-2 text-sm focus:ring-2 focus:ring-emerald-500 outline-none font-mono font-bold text-slate-800"
//                   placeholder="e.g. 1200.50"
//                   value={paidAmount}
//                   onChange={(e) => setPaidAmount(e.target.value)}
//                   onWheel={(e) => e.target.blur()}
//                 />
//               </div>

//               <div>
//                 <label className="block text-xs font-bold text-slate-500 uppercase tracking-wide mb-1">
//                   Reason
//                   {paidDiffers && (
//                     <span className="text-rose-500 ml-1">(Required)</span>
//                   )}
//                 </label>
//                 <textarea
//                   className={`w-full border rounded-lg p-3 text-sm outline-none ${
//                     paidDiffers && !paidReason.trim()
//                       ? "border-rose-400 bg-rose-50 focus:ring-2 focus:ring-rose-500"
//                       : "border-slate-300 focus:ring-2 focus:ring-emerald-500"
//                   }`}
//                   rows="3"
//                   placeholder={
//                     paidDiffers
//                       ? "Why is the MM paid amount different from Final Pay?"
//                       : "Optional notes..."
//                   }
//                   value={paidReason}
//                   onChange={(e) => setPaidReason(e.target.value)}
//                 />
//               </div>
//             </div>

//             <div className="flex justify-end gap-3 mt-6 border-t border-slate-100 pt-4">
//               <button
//                 type="button"
//                 onClick={() => setIsPaidModalOpen(false)}
//                 className="px-4 py-2 bg-slate-100 hover:bg-slate-200 text-slate-700 rounded-lg text-sm font-bold"
//               >
//                 Cancel
//               </button>
//               <button
//                 type="button"
//                 onClick={submitPaid}
//                 disabled={isSubmittingPaid}
//                 className="px-4 py-2 bg-emerald-600 hover:bg-emerald-700 text-white rounded-lg text-sm font-bold shadow-sm disabled:opacity-50"
//               >
//                 {isSubmittingPaid ? "Saving..." : "Save Payment"}
//               </button>
//             </div>
//           </div>
//         </div>
//       )}

//       {/* --- BULK UPLOAD HEADER --- */}
//       <div className="bg-white rounded-xl shadow-sm border border-slate-200 p-5 flex flex-col md:flex-row items-center justify-between gap-4">
//         <div>
//           <h2 className="text-xl font-extrabold text-slate-800">
//             Payroll Entry
//           </h2>
//           <p className="text-sm text-slate-500 font-medium">
//             Log individual entries or bulk upload via CSV.
//           </p>
//         </div>
//         <div className="flex gap-3">
//           <button
//             type="button"
//             onClick={downloadTemplate}
//             className="px-4 py-2 border border-slate-300 text-slate-700 bg-white hover:bg-slate-50 rounded-lg text-sm font-bold shadow-sm transition-colors"
//           >
//             Download CSV Template
//           </button>
//           <div>
//             <input
//               type="file"
//               accept=".csv"
//               className="hidden"
//               ref={fileInputRef}
//               onChange={handleFileUpload}
//             />
//             <button
//               type="button"
//               onClick={() => fileInputRef.current?.click()}
//               className="px-4 py-2 bg-emerald-600 hover:bg-emerald-700 text-white rounded-lg text-sm font-bold shadow-sm transition-colors flex items-center gap-2"
//             >
//               <svg
//                 xmlns="http://www.w3.org/2000/svg"
//                 className="h-4 w-4"
//                 fill="none"
//                 viewBox="0 0 24 24"
//                 stroke="currentColor"
//               >
//                 <path
//                   strokeLinecap="round"
//                   strokeLinejoin="round"
//                   strokeWidth={2}
//                   d="M4 16v1a3 3 0 003 3h10a3 3 0 003-3v-1m-4-8l-4-4m0 0L8 8m4-4v12"
//                 />
//               </svg>
//               Bulk Upload CSV
//             </button>
//           </div>
//         </div>
//       </div>

//       {/* --- SINGLE ENTRY FORM --- */}
//       <div className="bg-white rounded-xl shadow-sm border border-slate-200 p-1">
//         <FormProvider {...methods}>
//           <form onSubmit={handleSubmit(onSubmit)}>
//             <PayrollForm
//               calculations={calculations}
//               availableStores={availableStores}
//               availableEmployees={availableEmployees}
//               market={
//                 markets?.find((m) => String(m.id) === String(selectedMarket))
//                   ?.name || "All Markets"
//               }
//               isSaving={isSubmitting}
//             />
//           </form>
//         </FormProvider>
//       </div>

//       {/* --- COMPACT SUBMISSION HISTORY TABLE (UPGRADED LIKE HISTORY PAGE) --- */}
//       <div className="bg-white rounded-xl shadow-sm border border-slate-200 p-4">
//         <div className="flex flex-col sm:flex-row items-start sm:items-center justify-between mb-4 gap-2">
//           <div className="flex items-center gap-3 flex-wrap">
//             <h2 className="text-lg font-bold text-slate-800">
//               Submission History
//               {watchedDate && (
//                 <span className="text-indigo-600 ml-1.5">
//                   for {watchedDate}
//                 </span>
//               )}
//             </h2>
//             <span className="text-xs font-bold bg-slate-100 text-slate-600 px-3 py-1 rounded-full">
//               {rows.length} records shown
//             </span>
//             <span className="hidden sm:inline text-[11px] text-slate-400">
//               Click any row to view full payslip breakdown
//             </span>
//           </div>

//           <span className="text-sm font-bold bg-indigo-100 text-indigo-700 px-4 py-1.5 rounded-full shadow-sm">
//             Filtered Grand Total: ${fmt2(grandTotal)}
//           </span>
//         </div>

//         <PayrollTable
//           rows={rows}
//           variant="history"
//           isLoading={isLoadingHistory}
//           grandTotal={grandTotal}
//           pageTotal={pageTotal}
//           emptyMessage="No payroll records found for this date"
//           onViewRow={(row) =>
//             navigate(`/cashflow/payroll-history/${row.id}`, {
//               state: { payroll: row },
//             })
//           }
//           renderActions={(r) =>
//             canManagePayment ? (
//               <>
//                 <button
//                   type="button"
//                   onClick={(e) => {
//                     e.stopPropagation();
//                     openIssueModal(r);
//                   }}
//                   title="Report Issue"
//                   className="text-amber-500 bg-amber-50 rounded p-1.5 hover:bg-amber-100 transition-colors"
//                 >
//                   <svg
//                     xmlns="http://www.w3.org/2000/svg"
//                     fill="none"
//                     viewBox="0 0 24 24"
//                     strokeWidth={2.5}
//                     stroke="currentColor"
//                     className="w-4 h-4"
//                   >
//                     <path
//                       strokeLinecap="round"
//                       strokeLinejoin="round"
//                       d="M12 9v2m0 4h.01m-6.938 4h13.856c1.54 0 2.502-1.667 1.732-3L13.732 4c-.77-1.333-2.694-1.333-3.464 0L3.34 16c-.77 1.333.192 3 1.732 3z"
//                     />
//                   </svg>
//                 </button>

//                 {r.status === "approved" && r.payment_status !== "paid" && (
//                   <button
//                     type="button"
//                     onClick={(e) => {
//                       e.stopPropagation();
//                       openPaidModal(r);
//                     }}
//                     title="Mark as Paid"
//                     className="text-emerald-600 bg-emerald-50 rounded p-1.5 hover:bg-emerald-100 transition-colors"
//                   >
//                     <svg
//                       xmlns="http://www.w3.org/2000/svg"
//                       fill="none"
//                       viewBox="0 0 24 24"
//                       strokeWidth={2.5}
//                       stroke="currentColor"
//                       className="w-4 h-4"
//                     >
//                       <path
//                         strokeLinecap="round"
//                         strokeLinejoin="round"
//                         d="M9 12l2 2 4-4m6 2a9 9 0 11-18 0 9 9 0 0118 0z"
//                       />
//                     </svg>
//                   </button>
//                 )}
//               </>
//             ) : null
//           }
//         />

//         <div className="flex items-center justify-between pt-4">
//           <span className="text-xs font-bold text-slate-500">
//             Page {totalPages > 0 ? currentPage : 0} of {totalPages}
//           </span>
//           <div className="flex gap-2">
//             <button
//               type="button"
//               onClick={() => setCurrentPage((p) => Math.max(1, p - 1))}
//               disabled={currentPage === 1 || isLoadingHistory}
//               className="px-4 py-1.5 bg-slate-200 text-slate-700 rounded-md text-xs disabled:opacity-50 font-bold hover:bg-slate-300 transition-colors"
//             >
//               Prev
//             </button>
//             <button
//               type="button"
//               onClick={() => setCurrentPage((p) => Math.min(totalPages, p + 1))}
//               disabled={
//                 currentPage === totalPages ||
//                 totalPages === 0 ||
//                 isLoadingHistory
//               }
//               className="px-4 py-1.5 bg-slate-200 text-slate-700 rounded-md text-xs disabled:opacity-50 font-bold hover:bg-slate-300 transition-colors"
//             >
//               Next
//             </button>
//           </div>
//         </div>
//       </div>

//       {/* --- BULK UPLOAD PREVIEW MODAL --- */}
//       {isPreviewModalOpen && (
//         <div className="fixed inset-0 z-50 flex items-center justify-center bg-slate-900/60 backdrop-blur-sm p-4 overflow-y-auto">
//           <div className="bg-white rounded-2xl shadow-2xl w-full max-w-6xl p-6 animate-in zoom-in-95 duration-200 border-t-4 border-emerald-500">
//             <div className="flex justify-between items-center border-b border-slate-100 pb-4 mb-4">
//               <div>
//                 <h2 className="text-xl font-extrabold text-slate-800">
//                   Preview Bulk Upload
//                 </h2>
//                 <p className="text-sm text-slate-500 font-medium">
//                   Verify the calculated totals before saving.
//                 </p>
//               </div>
//               <div className="flex items-center gap-3">
//                 <label className="text-sm font-bold text-slate-600">
//                   Entry Date:
//                 </label>
//                 <input
//                   type="date"
//                   value={uploadDate}
//                   onChange={(e) => setUploadDate(e.target.value)}
//                   className="border border-slate-300 rounded-lg px-3 py-1.5 text-sm font-medium outline-none focus:ring-2 focus:ring-emerald-500"
//                 />
//               </div>
//             </div>

//             <div className="max-h-[60vh] overflow-y-auto custom-scrollbar border border-slate-200 rounded-lg">
//               <table className="w-full text-left text-xs whitespace-nowrap">
//                 <thead className="bg-slate-50 text-slate-500 font-bold uppercase tracking-wider sticky top-0 z-10 shadow-sm">
//                   <tr>
//                     <th className="px-4 py-3 border-r">Store</th>
//                     <th className="px-4 py-3 border-r">Employee</th>
//                     <th className="px-4 py-3">Pay Type</th>
//                     <th className="px-4 py-3 text-right">Base / Rate</th>
//                     <th className="px-4 py-3 text-right">Total Hrs</th>
//                     <th className="px-4 py-3 text-right text-rose-600">
//                       Deductions
//                     </th>
//                     <th className="px-4 py-3 text-right text-emerald-600">
//                       Reimburse
//                     </th>
//                     <th className="px-4 py-3 text-right bg-indigo-50 text-indigo-800 border-l">
//                       Net Final Pay
//                     </th>
//                   </tr>
//                 </thead>
//                 <tbody className="divide-y divide-slate-100">
//                   {previewData.map((row, idx) => (
//                     <tr key={idx} className="hover:bg-slate-50">
//                       <td className="px-4 py-2 border-r font-mono text-slate-600">
//                         {availableStores.find(
//                           (s) => String(s.id) === String(row.store_id),
//                         )?.name || `Store #${row.store_id}`}
//                       </td>
//                       <td className="px-4 py-2 border-r font-mono text-slate-600">
//                         {row.employee_name ||
//                           row.full_name ||
//                           `Emp #${row.employee_id}`}
//                       </td>
//                       <td className="px-4 py-2 uppercase font-medium">
//                         {row.pay_type}
//                       </td>
//                       <td className="px-4 py-2 text-right font-mono">
//                         $
//                         {fmt2(
//                           row.pay_type === "salaried"
//                             ? row.salary
//                             : row.pay_rate,
//                         )}
//                       </td>
//                       <td className="px-4 py-2 text-right font-mono">
//                         {fmt2(row.total_hours)}
//                       </td>
//                       <td className="px-4 py-2 text-right font-mono text-rose-600">
//                         -${fmt2(num(row.loans_advances) + num(row.deductions))}
//                       </td>
//                       <td className="px-4 py-2 text-right font-mono text-emerald-600">
//                         +${fmt2(row.reimbursements)}
//                       </td>
//                       <td className="px-4 py-2 text-right bg-indigo-50/30 border-l font-extrabold text-indigo-700">
//                         ${fmt2(row.net_final_pay)}
//                       </td>
//                     </tr>
//                   ))}
//                 </tbody>
//               </table>
//             </div>

//             <div className="flex justify-between items-center mt-6 pt-4 border-t border-slate-100">
//               <div className="text-emerald-700 font-bold bg-emerald-50 px-4 py-2 rounded-lg border border-emerald-100 text-sm">
//                 Total Upload Value: $
//                 {fmt2(
//                   previewData.reduce(
//                     (acc, row) => acc + num(row.net_final_pay),
//                     0,
//                   ),
//                 )}
//               </div>
//               <div className="flex gap-3">
//                 <button
//                   type="button"
//                   onClick={() => setIsPreviewModalOpen(false)}
//                   className="px-5 py-2.5 text-sm font-bold text-slate-600 bg-slate-100 hover:bg-slate-200 rounded-xl transition-colors"
//                 >
//                   Cancel
//                 </button>
//                 <button
//                   type="button"
//                   onClick={submitBulkUpload}
//                   disabled={isUploading}
//                   className="px-6 py-2.5 text-sm font-bold text-white bg-emerald-600 hover:bg-emerald-700 disabled:bg-emerald-400 rounded-xl shadow-md transition-colors flex items-center gap-2"
//                 >
//                   {isUploading
//                     ? "Processing..."
//                     : `Confirm & Save ${previewData.length} Records`}
//                 </button>
//               </div>
//             </div>
//           </div>
//         </div>
//       )}

//       {/* --- BOOK CLOSED POPUP --- */}
//       <BookClosedPopup
//         isOpen={showClosedPopup}
//         onClose={() => setShowClosedPopup(false)}
//       />
//     </section>
//   );
// }
// src/pages/PayrollExpensePage.jsx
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
import { todayCST, num, fmt2, downloadCSV } from "../utils/utils.js";
import { calculatePayrollTotals } from "../utils/payrollCalculator.js";

import PayrollForm from "../components/PayrollForm.jsx";
import PayrollTable from "../components/PayrollTable.jsx";
import BookClosedPopup from "../components/BookClosedPopup.jsx";
import {
  IssuePayrollModal,
  MarkPaidModal,
  ModalShell,
  isBookClosedError,
  getErrorMessage,
} from "../components/PayrollActionModals.jsx";

const ROWS_PER_PAGE = 20;

const PAYMENT_MANAGER_ROLES = new Set([
  "admin",
  "super_admin",
  "payroll_manager",
  "market_manager",
]);

const TEXT_CSV_COLUMNS = new Set([
  "notes",
  "date_period",
  "employee_stats",
  "pay_type",
]);

const CSV_TEMPLATE_HEADERS = [
  "store_id",
  "employee_id",
  "date_period",
  "pay_type",
  "pay_rate",
  "salary",
  "working_days_1",
  "hours_worked_1",
  "working_days_2",
  "hours_worked_2",
  "days_adjusted",
  "hours_adjusted",
  "total_days_to_work",
  "loans_advances",
  "reimbursements",
  "lop_count",
  "notes",
  "employee_stats",
];

// RFC 4180 compliant single-line CSV parser (handles escaped "" inside quoted fields)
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

export default function PayrollExpensePage() {
  const navigate = useNavigate();
  const { selectedMarket, selectedStore, markets, refreshPendingBadge } =
    useGlobalState();
  const { user } = useAuth();

  const canManagePayment = PAYMENT_MANAGER_ROLES.has(user?.role);

  const [rows, setRows] = useState([]);
  const [currentPage, setCurrentPage] = useState(1);
  const [totalPages, setTotalPages] = useState(1);
  const [pageTotal, setPageTotal] = useState(0);
  const [grandTotal, setGrandTotal] = useState(0);
  const [availableStores, setAvailableStores] = useState([]);
  const [availableEmployees, setAvailableEmployees] = useState([]);
  const [isLoadingHistory, setIsLoadingHistory] = useState(true);
  const [showClosedPopup, setShowClosedPopup] = useState(false);

  const [activeIssueRow, setActiveIssueRow] = useState(null);
  const [activePaidRow, setActivePaidRow] = useState(null);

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
      pay_type: "payrate",
      working_days_1: "",
      hours_worked_1: "",
      working_days_2: "",
      hours_worked_2: "",
      days_adjusted: "",
      hours_adjusted: "",
      pay_rate: "",
      salary: "",
      total_days_to_work: "",
      loans_advances: "",
      reimbursements: "",
      lop_count: "",
      notes: "",
      employee_stats: "Standard (Default)",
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
    () => calculatePayrollTotals(formValues),
    [formValues],
  );

  const marketName = useMemo(
    () =>
      markets?.find((m) => String(m.id) === String(selectedMarket))?.name ||
      "All Markets",
    [markets, selectedMarket],
  );

  // Load stores for selected market with cancellation guard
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
        if (active) {
          setAvailableStores([]);
          toast.error("Couldn't load stores for this market.");
        }
      });

    return () => {
      active = false;
    };
  }, [selectedMarket]);

  // Load employees for selected store with cancellation guard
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
        if (active) {
          setAvailableEmployees([]);
          toast.error("Couldn't load employees for this store.");
        }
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
        const response = await api.getPayrollExpenses({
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
        setGrandTotal(
          response.summary?.totalAmount ??
            response.summary?.totals?.net_final_pay ??
            0,
        );
        setPageTotal(
          dataRows.reduce(
            (sum, r) =>
              sum + num(r.net_final_pay ?? r.amount ?? r.amount_numeric ?? 0),
            0,
          ),
        );
      } catch (err) {
        if (seq !== fetchSeqRef.current) return;
        console.error("Failed to load payroll history:", err);
        toast.error("Couldn't load recent payroll entries.");
      } finally {
        if (seq === fetchSeqRef.current) setIsLoadingHistory(false);
      }
    },
    [selectedMarket, watchedStoreId, watchedDate, currentPage],
  );

  useEffect(() => {
    const filterKey = `${selectedMarket}|${watchedStoreId}|${watchedDate}`;
    if (prevFilterKeyRef.current !== filterKey) {
      prevFilterKeyRef.current = filterKey;
      if (currentPage !== 1) {
        setCurrentPage(1);
        return; // Next render with page=1 triggers loadHistory once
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

    const toastId = toast.loading("Saving payroll entry...");
    try {
      await api.createPayrollExpense({
        ...data,
        market_id: selectedMarket,
        store_id: storeId,
        employee_id: employeeId,
        amount: calculations.net_final_pay,
        ...calculations,
      });

      toast.success("Payroll entry saved.", { id: toastId });

      // Clear employee-specific fields while preserving date, store, and pay period
      reset({
        ...data,
        employee_id: "",
        working_days_1: "",
        hours_worked_1: "",
        working_days_2: "",
        hours_worked_2: "",
        days_adjusted: "",
        hours_adjusted: "",
        pay_rate: "",
        pay_rate_hike: "",
        salary: "",
        salary_hike: "",
        loans_advances: "",
        reimbursements: "",
        lop_count: "",
        add_amount_by_mm: "",
        reason_for_add_amount: "",
        notes: "",
      });

      loadHistory(1);
      refreshPendingBadge?.();
    } catch (err) {
      if (isBookClosedError(err)) {
        toast.dismiss(toastId);
        setShowClosedPopup(true);
      } else {
        toast.error(getErrorMessage(err, "Couldn't save this payroll entry."), {
          id: toastId,
        });
      }
    }
  };

  const downloadTemplate = () => {
    downloadCSV(
      "Payroll_Upload_Template.csv",
      `${CSV_TEMPLATE_HEADERS.join(",")}\n`,
    );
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
      const lines = text.split(/\r?\n/).filter((line) => line.trim() !== "");

      if (lines.length < 2) {
        toast.error(
          "This CSV needs a header row and at least one payroll entry.",
        );
        if (fileInputRef.current) fileInputRef.current.value = "";
        return;
      }

      const headers = parseCSVLine(lines[0]).map((h) => h.toLowerCase());
      const parsedRecords = [];
      let invalidCount = 0;

      for (let i = 1; i < lines.length; i++) {
        const values = parseCSVLine(lines[i]);
        const row = {};

        headers.forEach((header, idx) => {
          let val = values[idx] ?? "";
          if (!TEXT_CSV_COLUMNS.has(header)) {
            val = val.replace(/[$,]/g, "");
          }
          row[header] = val;
        });

        if (row.store_id && row.employee_id) {
          parsedRecords.push({ ...row, ...calculatePayrollTotals(row) });
        } else {
          invalidCount++;
        }
      }

      if (fileInputRef.current) fileInputRef.current.value = "";

      if (parsedRecords.length === 0) {
        toast.error(
          "No valid rows found. Make sure each row includes both store_id and employee_id.",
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
      `Uploading ${previewData.length} payroll entries...`,
    );

    try {
      const res = await api.bulkCreatePayroll({
        market_id: selectedMarket,
        date: uploadDate,
        records: previewData,
      });

      const inserted = res?.insertedCount ?? previewData.length;
      const skipped = res?.skippedCount ?? 0;
      const summary =
        skipped > 0
          ? `Uploaded ${inserted} entries (${skipped} duplicates skipped).`
          : `Uploaded ${inserted} payroll entries.`;

      toast.success(summary, { id: toastId });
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
          getErrorMessage(
            err,
            "Bulk upload failed. Please check your CSV and try again.",
          ),
          { id: toastId },
        );
      }
    } finally {
      setIsUploading(false);
    }
  };

  const previewTotal = useMemo(
    () => previewData.reduce((sum, row) => sum + num(row.net_final_pay), 0),
    [previewData],
  );

  const handleActionSuccess = () => {
    loadHistory();
    refreshPendingBadge?.();
  };

  return (
    <section className="p-4 sm:p-6 space-y-6 max-w-[1600px] mx-auto">
      {/* Header & Bulk Upload Controls */}
      <div className="bg-white rounded-xl shadow-sm border border-slate-200 p-5 flex flex-col md:flex-row items-start md:items-center justify-between gap-4">
        <div>
          <h1 className="text-xl font-extrabold text-slate-800">
            Payroll Entry
          </h1>
          <p className="text-sm text-slate-500">
            Log an individual payslip or import multiple entries from a CSV
            file.
          </p>
        </div>

        <div className="flex flex-wrap gap-2.5">
          <button
            type="button"
            onClick={downloadTemplate}
            className="px-4 py-2 border border-slate-300 text-slate-700 bg-white hover:bg-slate-50 rounded-lg text-sm font-semibold shadow-sm transition-colors"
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
            className="px-4 py-2 bg-emerald-600 hover:bg-emerald-700 text-white rounded-lg text-sm font-semibold shadow-sm transition-colors inline-flex items-center gap-2"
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
                d="M4 16v1a3 3 0 003 3h10a3 3 0 003-3v-1m-4-8l-4-4m0 0L8 8m4-4v12"
              />
            </svg>
            Bulk Upload CSV
          </button>
        </div>
      </div>

      {/* Single Entry Form */}
      <div className="bg-white rounded-xl shadow-sm border border-slate-200 p-1">
        <FormProvider {...methods}>
          <form onSubmit={handleSubmit(onSubmit)}>
            <PayrollForm
              calculations={calculations}
              availableStores={availableStores}
              availableEmployees={availableEmployees}
              market={marketName}
              isSaving={isSubmitting}
            />
          </form>
        </FormProvider>
      </div>

      {/* Recent Submissions Table */}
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
            <span className="text-xs text-slate-400">
              Select a row to open the full payslip breakdown
            </span>
          </div>

          <span className="text-sm font-bold bg-indigo-50 text-indigo-700 border border-indigo-100 px-4 py-1.5 rounded-full">
            Filtered Total: ${fmt2(grandTotal)}
          </span>
        </div>

        <PayrollTable
          rows={rows}
          variant="history"
          isLoading={isLoadingHistory}
          grandTotal={grandTotal}
          pageTotal={pageTotal}
          emptyMessage="No payroll entries logged for this date yet."
          onViewRow={(row) =>
            navigate(`/cashflow/payroll-history/${row.id}`, {
              state: { payroll: row },
            })
          }
          renderActions={(r) =>
            canManagePayment ? (
              <>
                <button
                  type="button"
                  onClick={(e) => {
                    e.stopPropagation();
                    setActiveIssueRow(r);
                  }}
                  title="Report an issue"
                  aria-label="Report an issue"
                  className="text-amber-600 bg-amber-50 rounded p-1.5 hover:bg-amber-100 transition-colors"
                >
                  <svg
                    className="w-4 h-4"
                    fill="none"
                    viewBox="0 0 24 24"
                    strokeWidth={2.2}
                    stroke="currentColor"
                  >
                    <path
                      strokeLinecap="round"
                      strokeLinejoin="round"
                      d="M12 9v2m0 4h.01m-6.938 4h13.856c1.54 0 2.502-1.667 1.732-3L13.732 4c-.77-1.333-2.694-1.333-3.464 0L3.34 16c-.77 1.333.192 3 1.732 3z"
                    />
                  </svg>
                </button>

                {r.status === "approved" && r.payment_status !== "paid" && (
                  <button
                    type="button"
                    onClick={(e) => {
                      e.stopPropagation();
                      setActivePaidRow(r);
                    }}
                    title="Mark as paid"
                    aria-label="Mark as paid"
                    className="text-emerald-600 bg-emerald-50 rounded p-1.5 hover:bg-emerald-100 transition-colors"
                  >
                    <svg
                      className="w-4 h-4"
                      fill="none"
                      viewBox="0 0 24 24"
                      strokeWidth={2.2}
                      stroke="currentColor"
                    >
                      <path
                        strokeLinecap="round"
                        strokeLinejoin="round"
                        d="M9 12l2 2 4-4m6 2a9 9 0 11-18 0 9 9 0 0118 0z"
                      />
                    </svg>
                  </button>
                )}
              </>
            ) : null
          }
        />

        <div className="flex items-center justify-between pt-4">
          <span className="text-xs font-semibold text-slate-500">
            Page {currentPage} of {totalPages}
          </span>
          <div className="flex gap-2">
            <button
              type="button"
              onClick={() => setCurrentPage((p) => Math.max(1, p - 1))}
              disabled={currentPage <= 1 || isLoadingHistory}
              className="px-4 py-1.5 bg-slate-100 hover:bg-slate-200 text-slate-700 rounded-md text-xs font-semibold disabled:opacity-50 transition-colors"
            >
              Previous
            </button>
            <button
              type="button"
              onClick={() => setCurrentPage((p) => Math.min(totalPages, p + 1))}
              disabled={currentPage >= totalPages || isLoadingHistory}
              className="px-4 py-1.5 bg-slate-100 hover:bg-slate-200 text-slate-700 rounded-md text-xs font-semibold disabled:opacity-50 transition-colors"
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
        maxWidth="max-w-6xl"
      >
        <div className="flex flex-col sm:flex-row justify-between sm:items-center border-b border-slate-100 pb-4 mb-4 gap-3">
          <div>
            <h2 className="text-xl font-extrabold text-slate-800">
              Preview Bulk Upload
            </h2>
            <p className="text-sm text-slate-500">
              Review the calculated totals before importing.
              {skippedInvalidRows > 0 && (
                <span className="text-amber-700 font-semibold ml-1.5">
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
              className="border border-slate-300 rounded-lg px-3 py-1.5 text-sm font-medium outline-none focus:ring-2 focus:ring-emerald-500"
            />
          </div>
        </div>

        <div className="max-h-[55vh] overflow-auto border border-slate-200 rounded-lg">
          <table className="w-full text-left text-xs whitespace-nowrap">
            <thead className="bg-slate-50 text-slate-500 font-bold uppercase tracking-wider sticky top-0 z-10 shadow-sm">
              <tr>
                <th className="px-4 py-3 border-r">Store</th>
                <th className="px-4 py-3 border-r">Employee</th>
                <th className="px-4 py-3">Pay Type</th>
                <th className="px-4 py-3 text-right">Base / Rate</th>
                <th className="px-4 py-3 text-right">Total Hrs</th>
                <th className="px-4 py-3 text-right text-rose-600">
                  Deductions
                </th>
                <th className="px-4 py-3 text-right text-emerald-600">
                  Reimburse
                </th>
                <th className="px-4 py-3 text-right bg-indigo-50 text-indigo-800 border-l">
                  Net Final Pay
                </th>
              </tr>
            </thead>
            <tbody className="divide-y divide-slate-100">
              {previewData.map((row, idx) => (
                <tr
                  key={`${row.store_id}-${row.employee_id}-${idx}`}
                  className="hover:bg-slate-50"
                >
                  <td className="px-4 py-2 border-r font-mono text-slate-600">
                    {availableStores.find(
                      (s) => String(s.id) === String(row.store_id),
                    )?.name || `Store #${row.store_id}`}
                  </td>
                  <td className="px-4 py-2 border-r font-mono text-slate-600">
                    {row.employee_name ||
                      row.full_name ||
                      `Emp #${row.employee_id}`}
                  </td>
                  <td className="px-4 py-2 uppercase font-medium">
                    {row.pay_type}
                  </td>
                  <td className="px-4 py-2 text-right font-mono">
                    $
                    {fmt2(
                      row.pay_type === "salaried" ? row.salary : row.pay_rate,
                    )}
                  </td>
                  <td className="px-4 py-2 text-right font-mono">
                    {fmt2(row.total_hours)}
                  </td>
                  <td className="px-4 py-2 text-right font-mono text-rose-600">
                    -${fmt2(num(row.loans_advances) + num(row.deductions))}
                  </td>
                  <td className="px-4 py-2 text-right font-mono text-emerald-600">
                    +${fmt2(row.reimbursements)}
                  </td>
                  <td className="px-4 py-2 text-right bg-indigo-50/30 border-l font-extrabold text-indigo-700">
                    ${fmt2(row.net_final_pay)}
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
              className="px-5 py-2 text-sm font-semibold text-white bg-emerald-600 hover:bg-emerald-700 disabled:opacity-50 rounded-lg shadow-sm"
            >
              {isUploading
                ? "Uploading..."
                : `Import ${previewData.length} ${previewData.length === 1 ? "Record" : "Records"}`}
            </button>
          </div>
        </div>
      </ModalShell>

      <IssuePayrollModal
        row={activeIssueRow}
        selectedMarket={selectedMarket}
        onClose={() => setActiveIssueRow(null)}
        onSuccess={handleActionSuccess}
        onBookClosed={() => setShowClosedPopup(true)}
      />

      <MarkPaidModal
        row={activePaidRow}
        selectedMarket={selectedMarket}
        onClose={() => setActivePaidRow(null)}
        onSuccess={handleActionSuccess}
        onBookClosed={() => setShowClosedPopup(true)}
      />

      <BookClosedPopup
        isOpen={showClosedPopup}
        onClose={() => setShowClosedPopup(false)}
      />
    </section>
  );
}
