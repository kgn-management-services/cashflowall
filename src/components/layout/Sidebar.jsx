// src/components/layout/Sidebar.jsx
import React, { useState, useEffect, useMemo } from "react";
import { useGlobalState } from "../../context/GlobalStateContext.jsx";
import { useAuth } from "../../context/AuthContext.jsx";
import { XIcon } from "../icons/Icons.jsx";
import logo from "../../assets/logo-dark.png";
import MonthlyReconciliations from "../MonthlyReconciliations.jsx";

const ROLE = {
  ADMIN: "admin",
  SUPER_ADMIN: "super_admin",
  MANAGER: "market_manager",
  EXP_COMM: "expense_commission_manager",
  PAYROLL: "payroll_manager",
};

const ALL_ROLES = [
  ROLE.ADMIN,
  ROLE.SUPER_ADMIN,
  ROLE.MANAGER,
  ROLE.EXP_COMM,
  ROLE.PAYROLL,
];

const ChevronDown = ({ className }) => (
  <svg
    xmlns="http://www.w3.org/2000/svg"
    viewBox="0 0 24 24"
    fill="none"
    stroke="currentColor"
    strokeWidth="2"
    strokeLinecap="round"
    strokeLinejoin="round"
    className={className}
  >
    <polyline points="6 9 12 15 18 9" />
  </svg>
);

const NAV_STRUCTURE = [
  { name: "Dashboard", path: "dashboard", roles: ALL_ROLES },
  {
    name: "Cash Tracker",
    path: "combined-sales-expenses",
    roles: [ROLE.ADMIN, ROLE.SUPER_ADMIN, ROLE.EXP_COMM],
  },
  {
    name: "Sales",
    path: "sales",
    roles: [ROLE.ADMIN, ROLE.SUPER_ADMIN, ROLE.EXP_COMM],
  },
  {
    name: "Chargebacks",
    path: "chargeback-history",
    roles: [ROLE.ADMIN, ROLE.SUPER_ADMIN, ROLE.EXP_COMM],
  },
  {
    name: "Till Amount",
    path: "till",
    roles: [ROLE.ADMIN, ROLE.SUPER_ADMIN, ROLE.MANAGER, ROLE.EXP_COMM],
  },
  {
    name: "Store Expenses",
    id: "group-store-expenses",
    isGroup: true,
    children: [
      {
        name: "Expense Entry",
        path: "store-expense",
        roles: [ROLE.ADMIN, ROLE.SUPER_ADMIN, ROLE.MANAGER, ROLE.EXP_COMM],
      },
      {
        name: "Expense History",
        path: "expense-history",
        roles: [ROLE.ADMIN, ROLE.SUPER_ADMIN, ROLE.MANAGER, ROLE.EXP_COMM],
      },
    ],
  },
  {
    name: "Payroll",
    id: "group-payroll",
    isGroup: true,
    children: [
      {
        name: "Payroll Entry",
        path: "payroll-expense",
        roles: [ROLE.ADMIN, ROLE.SUPER_ADMIN, ROLE.PAYROLL],
      },
      {
        name: "Payroll History",
        path: "payroll-history",
        roles: ALL_ROLES,
      },
    ],
  },
  {
    name: "Commission",
    id: "group-commission",
    isGroup: true,
    children: [
      {
        name: "Commission Entry",
        path: "commission-entry",
        roles: [ROLE.ADMIN, ROLE.SUPER_ADMIN, ROLE.EXP_COMM],
      },
      {
        name: "Commission History",
        path: "commission-history",
        roles: [ROLE.ADMIN, ROLE.SUPER_ADMIN, ROLE.EXP_COMM, ROLE.MANAGER],
      },
    ],
  },
  {
    name: "Pick Up History",
    path: "pickup-history",
    roles: [ROLE.ADMIN, ROLE.SUPER_ADMIN, ROLE.EXP_COMM, ROLE.MANAGER],
  },
  {
    name: "Admin Tools",
    id: "group-admin",
    isGroup: true,
    children: [
      {
        name: "Hierarchy Management",
        path: "admin-management",
        roles: [ROLE.ADMIN, ROLE.SUPER_ADMIN, ROLE.PAYROLL],
      },
    ],
  },
];

export default function Sidebar({ onNavigate, currentPage, onClose }) {
  const {
    markets,
    selectedMarket,
    setSelectedMarket,
    pendingApprovalsCount,
    pendingPayrollCount,
    pendingCommissionCount,
    hasGlobalAccess,
  } = useGlobalState();

  const { user } = useAuth();
  const userRole = user?.role;
  const isAdminBase = userRole === ROLE.ADMIN || userRole === ROLE.SUPER_ADMIN;

  const canAccess = useMemo(
    () => (item) => !item.roles || item.roles.includes(userRole),
    [userRole],
  );

  const [expandedGroups, setExpandedGroups] = useState({});
  const [stagedMarket, setStagedMarket] = useState(
    selectedMarket ? String(selectedMarket) : "",
  );

  useEffect(() => {
    NAV_STRUCTURE.forEach((item) => {
      if (item.isGroup && item.children.some((c) => c.path === currentPage)) {
        setExpandedGroups((prev) => ({ ...prev, [item.id]: true }));
      }
    });
  }, [currentPage]);

  useEffect(() => {
    setStagedMarket(selectedMarket ? String(selectedMarket) : "");
  }, [selectedMarket]);

  const toggleGroup = (groupId) =>
    setExpandedGroups((prev) => ({ ...prev, [groupId]: !prev[groupId] }));

  const handleMarketApply = () => {
    setSelectedMarket(stagedMarket ? parseInt(stagedMarket, 10) : "");
  };

  const handleNav = (path) => {
    onNavigate(path);
    onClose?.();
  };

  const getBadgeForPath = (path) => {
    if (path === "expense-history") return Number(pendingApprovalsCount) || 0;
    if (path === "payroll-history") return Number(pendingPayrollCount) || 0;
    if (path === "commission-history")
      return Number(pendingCommissionCount) || 0;
    return 0;
  };

  const renderNavLink = (item, isChild = false, parentId = "root") => {
    const isActive = currentPage === item.path;
    const badgeCount = getBadgeForPath(item.path);
    return (
      <button
        key={`${parentId}-${item.path}`}
        type="button"
        onClick={() => handleNav(item.path)}
        className={`w-full text-left flex items-center justify-between px-3 py-2 rounded-lg transition-all duration-200 ${
          isChild ? "pl-9 text-sm" : ""
        } ${
          isActive
            ? "bg-slate-700 text-white shadow-sm font-semibold"
            : "text-slate-200 hover:bg-slate-800 hover:text-white"
        }`}
      >
        <span className="truncate">{item.name}</span>
        {badgeCount > 0 && (
          <span className="bg-rose-500 text-white text-[10px] px-1.5 py-0.5 rounded-full font-bold min-w-[1.25rem] flex items-center justify-center">
            {badgeCount > 99 ? "99+" : badgeCount}
          </span>
        )}
      </button>
    );
  };

  const marketUnchanged =
    String(stagedMarket || "") === String(selectedMarket || "");
  const marketLocked = !hasGlobalAccess && markets.length <= 1;

  return (
    <aside
      id="sidebar"
      className="w-64 h-screen bg-slate-900 text-slate-100 p-4 pb-6 flex flex-col shadow-xl border-r border-slate-800 overflow-y-auto no-scrollbar relative"
    >
      <button
        type="button"
        onClick={onClose}
        aria-label="Close navigation menu"
        className="absolute top-3 right-3 p-2 text-slate-400 rounded-lg lg:hidden hover:bg-slate-800 hover:text-white"
      >
        <XIcon className="w-5 h-5" />
      </button>

      {/* Logo & Company */}
      <div className="mb-4 mt-2 flex flex-col items-start gap-1">
        <img
          src={logo}
          alt="CashFlow Pro"
          className="h-14 w-auto object-contain"
        />
        {user?.companyName && (
          <span className="text-[15px] font-extrabold text-indigo-400 uppercase tracking-widest truncate w-full px-1">
            {user.companyName}
          </span>
        )}
      </div>

      {/* Market Filter */}
      <div id="sidebar-markets" className="mb-5 space-y-1">
        <label className="block text-[11px] uppercase tracking-wide text-slate-400">
          Market Filter
        </label>
        <div className="grid grid-cols-[1fr_auto] gap-2 mt-1">
          <select
            value={stagedMarket}
            onChange={(e) => setStagedMarket(e.target.value)}
            className="w-full bg-slate-800/80 border border-slate-700 rounded-lg px-2.5 py-1.5 text-xs text-slate-100 focus:outline-none focus:ring-1 focus:ring-indigo-500 disabled:opacity-60"
            disabled={marketLocked}
          >
            {(hasGlobalAccess || markets.length > 1) && (
              <option value="">All Markets</option>
            )}
            {markets.map((m) => (
              <option key={m.id} value={String(m.id)}>
                {m.name}
              </option>
            ))}
          </select>
          <button
            type="button"
            onClick={handleMarketApply}
            disabled={marketUnchanged || marketLocked}
            className="text-[11px] font-semibold bg-emerald-500 hover:bg-emerald-600 text-white px-2.5 py-1.5 rounded-lg disabled:opacity-40 transition"
          >
            Apply
          </button>
        </div>
      </div>

      {isAdminBase && (
        <div className="mb-6">
          <MonthlyReconciliations />
        </div>
      )}

      {/* Navigation */}
      <nav className="space-y-0.5 text-sm flex-1" aria-label="Main menu">
        <p className="text-[11px] uppercase tracking-wide text-slate-500 mb-1.5">
          Menu
        </p>
        {NAV_STRUCTURE.map((item) => {
          if (item.isGroup) {
            const visibleChildren = item.children.filter(canAccess);
            if (visibleChildren.length === 0) return null;

            const isExpanded = Boolean(expandedGroups[item.id]);
            const groupBadgeTotal = visibleChildren.reduce(
              (acc, child) => acc + getBadgeForPath(child.path),
              0,
            );

            return (
              <div key={item.id} className="mb-1">
                <button
                  type="button"
                  aria-expanded={isExpanded}
                  onClick={() => toggleGroup(item.id)}
                  className={`w-full text-left flex items-center justify-between px-3 py-2 rounded-lg transition-colors duration-200 ${
                    isExpanded
                      ? "text-slate-100 bg-slate-800/50"
                      : "text-slate-200 hover:bg-slate-800 hover:text-white"
                  }`}
                >
                  <span className="font-medium">{item.name}</span>
                  <div className="flex items-center gap-2">
                    {groupBadgeTotal > 0 && (
                      <span className="bg-rose-500 text-white text-[10px] font-bold px-1.5 py-0.5 rounded-full">
                        {groupBadgeTotal > 99 ? "99+" : groupBadgeTotal}
                      </span>
                    )}
                    <ChevronDown
                      className={`w-4 h-4 transition-transform ${
                        isExpanded ? "rotate-180" : ""
                      }`}
                    />
                  </div>
                </button>
                {isExpanded && (
                  <div className="mt-1 space-y-0.5">
                    {visibleChildren.map((child) =>
                      renderNavLink(child, true, item.id),
                    )}
                  </div>
                )}
              </div>
            );
          }

          if (canAccess(item)) {
            return renderNavLink(item, false, "root");
          }
          return null;
        })}
      </nav>

      <div className="mt-4 pt-3 border-t border-slate-800 text-[11px] text-slate-500">
        <p>© {new Date().getFullYear()} CashFlow Pro</p>
      </div>
    </aside>
  );
}
