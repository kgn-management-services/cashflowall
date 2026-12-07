// src/services/api.js
const BASE_URL =
  import.meta.env.VITE_API_BASE_URL || "http://localhost:3000/api";

function authHeaders(includeJson = true) {
  const token = localStorage.getItem("token");
  const headers = includeJson ? { "Content-Type": "application/json" } : {};
  if (token) headers["Authorization"] = `Bearer ${token}`;
  return headers;
}

function isValidDate(value) {
  if (!value) return false;
  const d = new Date(value);
  return !Number.isNaN(d.getTime());
}

function handleSessionExpired() {
  console.warn("Session expired. Auto-logging out...");
  localStorage.removeItem("token");
  localStorage.removeItem("user");
  try {
    sessionStorage.clear();
  } catch {
    // ignore storage errors
  }
  window.location.href = "/";
  throw new Error("Session expired. Redirecting to login...");
}

// Builds a clean query string, skipping empty values and "all" filter sentinels
function buildQuery(params = {}, { skipAllKeys = [] } = {}) {
  const skipAll = new Set(skipAllKeys);
  const qs = new URLSearchParams();

  for (const [key, val] of Object.entries(params)) {
    if (val === undefined || val === null || val === "") continue;
    if (skipAll.has(key) && String(val).toLowerCase() === "all") continue;
    if (key === "date" && !isValidDate(val)) continue;
    qs.set(key, String(val));
  }

  const str = qs.toString();
  return str ? `?${str}` : "";
}

const api = {
  // =========================================================================
  // 1. CORE HTTP CLIENT
  // =========================================================================
  async request(endpoint, options = {}) {
    const url = endpoint.startsWith("http")
      ? endpoint
      : `${BASE_URL}/${endpoint.replace(/^\/+/, "")}`;

    let res;
    try {
      res = await fetch(url, {
        ...options,
        headers: { ...authHeaders(true), ...(options.headers || {}) },
      });
    } catch (err) {
      console.error("API network error:", err?.message || err);
      throw new Error(
        `[NETWORK] ${endpoint}: ${err?.message || "Network error"}`,
      );
    }

    if (res.status === 204) return { success: true };

    let data = null;
    try {
      data = await res.json();
    } catch {
      // non-JSON response
    }

    let errorMsg = res.statusText || "";
    if (data) {
      if (typeof data === "string") errorMsg = data;
      else if (typeof data.message === "string") errorMsg = data.message;
      else if (typeof data.error === "string") errorMsg = data.error;
      else errorMsg = JSON.stringify(data);
    }

    const safeError = errorMsg.toLowerCase();
    const isLoginRoute = endpoint.replace(/^\/+/, "").startsWith("auth/login");

    if (
      !isLoginRoute &&
      (res.status === 401 ||
        safeError.includes("jwt expired") ||
        safeError.includes("token expired") ||
        safeError.includes("invalid token") ||
        safeError.includes("legacy token"))
    ) {
      handleSessionExpired();
    }

    if (!res.ok) {
      throw new Error(errorMsg || "Request failed");
    }

    return data;
  },

  // =========================================================================
  // 2. AUTH
  // =========================================================================
  login(email, password) {
    return this.request("auth/login", {
      method: "POST",
      body: JSON.stringify({ email, password }),
    });
  },

  me() {
    return this.request("auth/me");
  },

  registerCompany(payload) {
    return this.request("auth/register-company", {
      method: "POST",
      body: JSON.stringify(payload),
    });
  },

  // =========================================================================
  // 3. METADATA (MARKETS & STORES)
  // =========================================================================
  getMarkets() {
    return this.request("meta/markets");
  },

  getStores(market_id) {
    return this.request(`meta/stores${buildQuery({ market_id })}`);
  },

  // =========================================================================
  // 4. DASHBOARD & PENDING COUNTS
  // =========================================================================
  getDashboard(payload = {}) {
    return this.request(
      `dashboard/combined${buildQuery({
        market_id: payload.market_id,
        store_id: payload.store_id,
        date_from: payload.date_from,
        date_to: payload.date_to,
        specific_dates: payload.specific_dates,
        search: payload.search,
        page: payload.page,
        limit: payload.limit,
      })}`,
    );
  },

  getDashboardDayDetails(payload = {}) {
    return this.request(
      `dashboard/day-details${buildQuery({
        mode: payload.mode,
        date: payload.date,
        market_id: payload.market_id,
        store_id: payload.store_id,
      })}`,
    );
  },

  getPendingCounts(payload = {}) {
    return this.request(
      `dashboard/pending-counts${buildQuery({ market_id: payload.market_id })}`,
    );
  },

  // =========================================================================
  // 5. SALES
  // =========================================================================
  getAdminSalesAll(payload = {}) {
    return this.request(
      `sales/all${buildQuery({
        market_id: payload.market_id,
        store_id: payload.store_id,
        date: payload.date,
        date_from: payload.date_from,
        date_to: payload.date_to,
        specific_dates: payload.specific_dates,
        search: payload.search,
        page: payload.page,
        limit: payload.limit,
      })}`,
    );
  },

  getSaleById(id) {
    return this.request(`sales/${id}`);
  },

  updateSale(id, payload) {
    return this.request(`sales/${id}`, {
      method: "PUT",
      body: JSON.stringify(payload),
    });
  },

  // =========================================================================
  // 6. VARIANCE
  // =========================================================================
  getVarianceAll(payload = {}) {
    return this.request(
      `variance/all${buildQuery({
        market_id: payload.market_id,
        store_id: payload.store_id,
        status: payload.status,
        date: payload.date,
        date_from: payload.date_from,
        date_to: payload.date_to,
        specific_dates: payload.specific_dates,
        search: payload.search,
        page: payload.page,
        limit: payload.limit,
      })}`,
    );
  },

  // =========================================================================
  // 7. EXPENSES & APPROVALS
  // =========================================================================
  getExpensesByDateWithMarket(payload = {}) {
    return this.request(
      `expenses${buildQuery(
        {
          market_id: payload.market_id,
          store_id: payload.store_id,
          expense_type: payload.expense_type,
          date: payload.date,
          search: payload.search,
          page: payload.page,
          limit: payload.limit,
        },
        { skipAllKeys: ["expense_type"] },
      )}`,
    );
  },

  getExpenseApprovals(payload = {}) {
    return this.request(
      `expense-approvals${buildQuery(
        {
          market_id: payload.market_id,
          store_id: payload.store_id,
          expense_type: payload.expense_type,
          status: payload.status,
          audit_status: payload.audit_status,
          date: payload.date,
          date_from: payload.date_from,
          date_to: payload.date_to,
          specific_dates: payload.specific_dates,
          search: payload.search,
          page: payload.page,
          limit: payload.limit,
        },
        { skipAllKeys: ["expense_type", "status", "audit_status"] },
      )}`,
    );
  },

  getExpenseById(id) {
    return this.request(`expenses/${id}`);
  },

  createExpense(payload) {
    const { amount } = payload || {};
    const normalizedAmount =
      amount == null ? null : String(amount).trim() || null;
    return this.request("expenses", {
      method: "POST",
      body: JSON.stringify({ ...payload, amount: normalizedAmount }),
    });
  },

  updateExpense(id, data) {
    return this.request(`expenses/${id}`, {
      method: "PATCH",
      body: JSON.stringify(data),
    });
  },

  async uploadExpenseFile(formData) {
    const res = await fetch(`${BASE_URL}/uploads/receipt`, {
      method: "POST",
      headers: authHeaders(false),
      body: formData,
    });
    if (res.status === 401) {
      handleSessionExpired();
    }
    if (!res.ok) {
      const errData = await res
        .json()
        .catch(() => ({ error: "Upload failed" }));
      throw new Error(errData.message || errData.error || "Upload failed");
    }
    return res.json();
  },

  approveExpense(id, reason = "", date, market_id) {
    return this.request(`expense-approvals/${id}/approve`, {
      method: "POST",
      body: JSON.stringify({ reason, date, market_id }),
    });
  },

  rejectExpense(id, reason = "", date, market_id) {
    return this.request(`expense-approvals/${id}/reject`, {
      method: "POST",
      body: JSON.stringify({ reason, date, market_id }),
    });
  },

  auditExpense(id, date, market_id) {
    return this.request(`expense-approvals/${id}/audit`, {
      method: "POST",
      body: JSON.stringify({ date, market_id }),
    });
  },

  // =========================================================================
  // 8. MARKET CASH (PICK UP AMOUNT)
  // =========================================================================
  listMarketCash(payload = {}) {
    return this.request(
      `market-cash${buildQuery(
        {
          market_id: payload.market_id,
          store_id: payload.store_id,
          status: payload.status,
          audit_status: payload.audit_status,
          date: payload.date,
          date_from: payload.date_from,
          date_to: payload.date_to,
          specific_dates: payload.specific_dates,
          search: payload.search,
          page: payload.page,
          limit: payload.limit,
        },
        { skipAllKeys: ["status", "audit_status"] },
      )}`,
    );
  },

  getMarketCashById(id) {
    return this.request(`market-cash/${id}`);
  },

  createMarketCash(payload) {
    return this.request("market-cash", {
      method: "POST",
      body: JSON.stringify(payload),
    });
  },

  updateMarketCash(id, data) {
    return this.request(`market-cash/${id}`, {
      method: "PATCH",
      body: JSON.stringify(data),
    });
  },

  deleteMarketCash(id, date, market_id) {
    return this.request(`market-cash/${id}`, {
      method: "DELETE",
      body: JSON.stringify({ date, market_id }),
    });
  },

  approveMarketCash(id, reason = "", date, market_id) {
    return this.request(`market-cash/${id}/approve`, {
      method: "POST",
      body: JSON.stringify({ reason, date, market_id }),
    });
  },

  rejectMarketCash(id, reason = "", date, market_id) {
    return this.request(`market-cash/${id}/reject`, {
      method: "POST",
      body: JSON.stringify({ reason, date, market_id }),
    });
  },

  auditMarketCash(id, date, market_id) {
    return this.request(`market-cash/${id}/audit`, {
      method: "POST",
      body: JSON.stringify({ date, market_id }),
    });
  },

  // =========================================================================
  // 9. PAYROLL
  // =========================================================================
  getPayrollExpenses(payload = {}) {
    return this.request(
      `payroll-expenses${buildQuery({
        market_id: payload.market_id,
        store_id: payload.store_id,
        category: payload.category,
        status: payload.status,
        audit_status: payload.audit_status,
        payment_status: payload.payment_status,
        date_period: payload.date_period,
        date: payload.date,
        date_from: payload.date_from,
        date_to: payload.date_to,
        specific_dates: payload.specific_dates,
        search: payload.search,
        page: payload.page,
        limit: payload.limit,
      })}`,
    );
  },

  getPayrollById(id) {
    return this.request(`payroll-expenses/${id}`);
  },

  createPayrollExpense(payload) {
    return this.request("payroll-expenses", {
      method: "POST",
      body: JSON.stringify(payload),
    });
  },

  bulkCreatePayroll(payload) {
    return this.request("payroll-expenses/bulk", {
      method: "POST",
      body: JSON.stringify(payload),
    });
  },

  updatePayrollExpense(id, payload) {
    return this.request(`payroll-expenses/${id}`, {
      method: "PUT",
      body: JSON.stringify(payload),
    });
  },

  deletePayrollExpense(id, date, market_id) {
    return this.request(`payroll-expenses/${id}`, {
      method: "DELETE",
      body: JSON.stringify({ date, market_id }),
    });
  },

  approvePayrollExpense(id, reason = "", date, market_id) {
    return this.request(`payroll-expenses/${id}/approve`, {
      method: "POST",
      body: JSON.stringify({ reason, date, market_id }),
    });
  },

  rejectPayrollExpense(id, reason = "", date, market_id) {
    return this.request(`payroll-expenses/${id}/reject`, {
      method: "POST",
      body: JSON.stringify({ reason, date, market_id }),
    });
  },

  auditPayrollExpense(id, date, market_id) {
    return this.request(`payroll-expenses/${id}/audit`, {
      method: "POST",
      body: JSON.stringify({ date, market_id }),
    });
  },

  issuePayrollExpense(id, payload) {
    return this.request(`payroll-expenses/${id}/issue`, {
      method: "POST",
      body: JSON.stringify(payload),
    });
  },

  markPayrollPaid(id, payload) {
    return this.request(`payroll-expenses/${id}/mark-paid`, {
      method: "POST",
      body: JSON.stringify(payload || {}),
    });
  },

  // =========================================================================
  // 10. COMMISSIONS & PLAN CONFIGS
  // =========================================================================
  getCommissions(payload = {}) {
    return this.request(
      `commission${buildQuery(
        {
          market_id: payload.market_id,
          store_id: payload.store_id,
          status: payload.status,
          audit_status: payload.audit_status,
          payment_status: payload.payment_status,
          date: payload.date,
          date_period: payload.date_period,
          date_from: payload.date_from,
          date_to: payload.date_to,
          specific_dates: payload.specific_dates,
          search: payload.search,
          page: payload.page,
          limit: payload.limit,
        },
        { skipAllKeys: ["status", "audit_status"] },
      )}`,
    );
  },

  getCommissionById(id) {
    return this.request(`commission/${id}`);
  },

  createCommission(payload) {
    return this.request("commission", {
      method: "POST",
      body: JSON.stringify(payload),
    });
  },

  bulkCreateCommission(payload) {
    return this.request("commission/bulk", {
      method: "POST",
      body: JSON.stringify(payload),
    });
  },

  updateCommission(id, payload) {
    return this.request(`commission/${id}`, {
      method: "PUT",
      body: JSON.stringify(payload),
    });
  },

  deleteCommission(id, date, market_id) {
    return this.request(`commission/${id}`, {
      method: "DELETE",
      body: JSON.stringify({ date, market_id }),
    });
  },

  approveCommission(id, reason = "", date, market_id) {
    return this.request(`commission/${id}/approve`, {
      method: "POST",
      body: JSON.stringify({ reason, date, market_id }),
    });
  },

  rejectCommission(id, reason = "", date, market_id) {
    return this.request(`commission/${id}/reject`, {
      method: "POST",
      body: JSON.stringify({ reason, date, market_id }),
    });
  },

  auditCommission(id, date, market_id) {
    return this.request(`commission/${id}/audit`, {
      method: "POST",
      body: JSON.stringify({ date, market_id }),
    });
  },

  issueCommission(id, payload) {
    return this.request(`commission/${id}/issue`, {
      method: "POST",
      body: JSON.stringify(payload),
    });
  },

  markCommissionPaid(id, payload) {
    return this.request(`commission/${id}/mark-paid`, {
      method: "POST",
      body: JSON.stringify(payload || {}),
    });
  },

  getCommissionConfig(market_id) {
    return this.request(`commission/config${buildQuery({ market_id })}`);
  },

  upsertCommissionConfig(payload) {
    return this.request("commission/config", {
      method: "POST",
      body: JSON.stringify(payload),
    });
  },

  // =========================================================================
  // 11. CHARGEBACKS
  // =========================================================================
  getChargebacks(payload = {}) {
    return this.request(
      `chargebacks${buildQuery(
        {
          market_id: payload.market_id,
          store_id: payload.store_id,
          employee_id: payload.employee_id,
          pos_data_id: payload.pos_data_id,
          status: payload.status,
          date_from: payload.date_from,
          date_to: payload.date_to,
          search: payload.search,
          page: payload.page,
          limit: payload.limit,
        },
        { skipAllKeys: ["status"] },
      )}`,
    );
  },

  createChargeback(payload) {
    return this.request("chargebacks", {
      method: "POST",
      body: JSON.stringify(payload),
    });
  },

  updateChargeback(id, payload) {
    return this.request(`chargebacks/${id}`, {
      method: "PUT",
      body: JSON.stringify(payload),
    });
  },

  deleteChargeback(id, date, market_id) {
    return this.request(`chargebacks/${id}`, {
      method: "DELETE",
      body: JSON.stringify({ date, market_id }),
    });
  },

  // =========================================================================
  // 12. TILL (CASHFLOW)
  // =========================================================================
  listTill(payload = {}) {
    return this.request(
      `cashflow${buildQuery({
        market_id: payload.market_id,
        store_id: payload.store_id,
        date_from: payload.date_from,
        date_to: payload.date_to,
        specific_dates: payload.specific_dates,
        search: payload.search,
        page: payload.page,
        limit: payload.limit,
      })}`,
    );
  },

  createTill(payload) {
    return this.request("cashflow", {
      method: "POST",
      body: JSON.stringify({
        ...payload,
        market_id: payload.market_id
          ? parseInt(payload.market_id, 10)
          : undefined,
        store_id: payload.store_id ? parseInt(payload.store_id, 10) : undefined,
      }),
    });
  },

  updateTillEntry(id, data) {
    return this.request(`cashflow/${id}`, {
      method: "PATCH",
      body: JSON.stringify(data),
    });
  },

  auditTill(id, payload) {
    return this.request(`cashflow/till/${id}/audit`, {
      method: "PUT",
      body: JSON.stringify(payload),
    });
  },

  getPreviousTillBalance(store_id, date) {
    return this.request(
      `cashflow/previous-balance${buildQuery({ store_id, date })}`,
    );
  },

  // Backward-compatible aliases for TillPage
  getCashflow(params = {}) {
    return this.listTill(params);
  },

  createCashflow(data) {
    return this.createTill(data);
  },

  // =========================================================================
  // 13. MONTHLY RECONCILIATIONS (BOOK CLOSING)
  // =========================================================================
  getReconciliations(market_id) {
    return this.request(`reconciliations${buildQuery({ market_id })}`);
  },

  getOpeningBalance(market_id, year, month) {
    return this.request(
      `reconciliations/opening-balance${buildQuery({ market_id, year, month })}`,
    );
  },

  closeBook(data) {
    return this.request("reconciliations/close", {
      method: "POST",
      body: JSON.stringify(data),
    });
  },

  reopenBook(id) {
    return this.request(`reconciliations/reopen/${id}`, { method: "DELETE" });
  },

  // =========================================================================
  // 14. NOTIFICATIONS
  // =========================================================================
  getNotifications(payload = {}) {
    return this.request(
      `notifications${buildQuery({
        market_id: payload.market_id,
        filter: payload.filter,
        limit: payload.limit,
      })}`,
    );
  },

  dismissNotification(id) {
    return this.request(`notifications/${id}/dismiss`, { method: "POST" });
  },

  clearAllNotifications(market_id) {
    return this.request("notifications/clear-all", {
      method: "POST",
      body: JSON.stringify({ market_id }),
    });
  },

  // =========================================================================
  // 15. ADMIN MANAGEMENT
  // =========================================================================
  getAdminMarkets() {
    return this.request("admin/markets");
  },

  createAdminMarket(payload) {
    return this.request("admin/markets", {
      method: "POST",
      body: JSON.stringify(payload),
    });
  },

  updateAdminMarket(id, payload) {
    return this.request(`admin/markets/${id}`, {
      method: "PUT",
      body: JSON.stringify(payload),
    });
  },

  getAdminStores() {
    return this.request("admin/stores");
  },

  createAdminStore(payload) {
    return this.request("admin/stores", {
      method: "POST",
      body: JSON.stringify(payload),
    });
  },

  updateAdminStore(id, payload) {
    return this.request(`admin/stores/${id}`, {
      method: "PUT",
      body: JSON.stringify(payload),
    });
  },

  // Supports both legacy getAdminEmployees(storeId) and getAdminEmployees({ market_id, store_id, limit })
  getAdminEmployees(paramsOrStoreId = null) {
    const query =
      paramsOrStoreId && typeof paramsOrStoreId === "object"
        ? buildQuery(paramsOrStoreId)
        : buildQuery({ store_id: paramsOrStoreId });
    return this.request(`admin/employees${query}`);
  },

  createAdminEmployee(payload) {
    return this.request("admin/employees", {
      method: "POST",
      body: JSON.stringify(payload),
    });
  },

  updateAdminEmployee(id, payload) {
    return this.request(`admin/employees/${id}`, {
      method: "PUT",
      body: JSON.stringify(payload),
    });
  },

  getAdminUsers() {
    return this.request("admin/users");
  },

  createAdminUser(payload) {
    return this.request("admin/users", {
      method: "POST",
      body: JSON.stringify(payload),
    });
  },

  updateAdminUser(id, payload) {
    return this.request(`admin/users/${id}`, {
      method: "PUT",
      body: JSON.stringify(payload),
    });
  },
};

export default api;
