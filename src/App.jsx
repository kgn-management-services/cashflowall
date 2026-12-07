// src/App.jsx
import React, {
  Suspense,
  lazy,
  useState,
  useEffect,
  useCallback,
  Component,
} from "react";
import {
  BrowserRouter as Router,
  Routes,
  Route,
  Navigate,
  useNavigate,
  useLocation,
} from "react-router-dom";
import { Toaster } from "react-hot-toast";
import { useAuth } from "./context/AuthContext.jsx";

import LoginPage from "./pages/LoginPage.jsx";
import NoInternetPage from "./pages/NoInternetPage.jsx";
import ProtectedRoute from "./components/auth/ProtectedRoute.jsx";

// Lazy-loaded feature pages for faster initial load
const DashboardPage = lazy(() => import("./pages/DashboardPage.jsx"));
const SalesPage = lazy(() => import("./pages/SalesPage.jsx"));
const SaleDetailPage = lazy(() => import("./pages/SaleDetailPage.jsx"));
const VariancePage = lazy(() => import("./pages/VariancePage.jsx"));
const TillPage = lazy(() => import("./pages/TillPage.jsx"));
const InHandCashPage = lazy(() => import("./pages/InHandCashPage.jsx"));
const StoreExpensePage = lazy(() => import("./pages/StoreExpensePage.jsx"));

const ExpenseHistoryPage = lazy(() => import("./pages/ExpenseHistoryPage.jsx"));
const ExpenseDetailPage = lazy(() => import("./pages/ExpenseDetailPage.jsx"));
const PayrollExpensePage = lazy(() => import("./pages/PayrollExpensePage.jsx"));
const PayrollHistoryPage = lazy(() => import("./pages/PayrollHistoryPage.jsx"));
const PayrollDetailPage = lazy(() => import("./pages/PayrollDetailPage.jsx"));
const CommissionEntryPage = lazy(
  () => import("./pages/CommissionEntryPage.jsx"),
);
const PickupHistoryPage = lazy(() => import("./pages/PickupHistoryPage.jsx"));
const PickupDetailPage = lazy(() => import("./pages/PickupDetailPage.jsx"));
const CommissionHistoryPage = lazy(
  () => import("./pages/CommissionHistoryPage.jsx"),
);
const CommissionDetailPage = lazy(
  () => import("./pages/CommissionDetailPage.jsx"),
);
const CombinedSalesExpenses = lazy(
  () => import("./pages/CombinedSalesExpenses.jsx"),
);
const ChargebackHistoryPage = lazy(
  () => import("./pages/ChargebackHistoryPage.jsx"),
);
const AdminManagementPage = lazy(
  () => import("./pages/AdminManagementPage.jsx"),
);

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

const PAGES = {
  dashboard: {
    title: "Dashboard",
    subtitle: "",
    component: DashboardPage,
    roles: ALL_ROLES,
  },
  sales: {
    title: "Sales",
    subtitle: "",
    component: SalesPage,
    roles: [ROLE.ADMIN, ROLE.SUPER_ADMIN, ROLE.EXP_COMM],
  },
  "admin-management": {
    title: "Admin Management",
    subtitle: "Manage Markets, Stores, and Employees",
    component: AdminManagementPage,
    roles: [ROLE.ADMIN, ROLE.SUPER_ADMIN, ROLE.PAYROLL],
  },
  variance: {
    title: "Variance",
    subtitle: "",
    component: VariancePage,
    roles: [ROLE.ADMIN, ROLE.SUPER_ADMIN, ROLE.EXP_COMM],
  },
  till: {
    title: "Till Amount",
    subtitle: "",
    component: TillPage,
    roles: [ROLE.ADMIN, ROLE.SUPER_ADMIN, ROLE.MANAGER, ROLE.EXP_COMM],
  },
  "in-hand-cash": {
    title: "In Hand Cash",
    subtitle: "",
    component: InHandCashPage,
    roles: [ROLE.ADMIN, ROLE.SUPER_ADMIN, ROLE.MANAGER, ROLE.EXP_COMM],
  },
  "store-expense": {
    title: "Store Expense",
    subtitle: "",
    component: StoreExpensePage,
    roles: [ROLE.ADMIN, ROLE.SUPER_ADMIN, ROLE.MANAGER, ROLE.EXP_COMM],
  },
  "expense-history": {
    title: "Expense History",
    subtitle: "",
    component: ExpenseHistoryPage,
    roles: [ROLE.ADMIN, ROLE.SUPER_ADMIN, ROLE.MANAGER, ROLE.EXP_COMM],
  },
  "pickup-history": {
    title: "Pick Up History",
    subtitle: "",
    component: PickupHistoryPage,
    roles: [ROLE.ADMIN, ROLE.SUPER_ADMIN, ROLE.EXP_COMM, ROLE.MANAGER],
  },
  "payroll-expense": {
    title: "Payroll Entry",
    subtitle: "",
    component: PayrollExpensePage,
    roles: [ROLE.ADMIN, ROLE.SUPER_ADMIN, ROLE.PAYROLL],
  },
  "payroll-history": {
    title: "Payroll History",
    subtitle: "",
    component: PayrollHistoryPage,
    roles: ALL_ROLES,
  },
  "commission-entry": {
    title: "Commission Entry",
    subtitle: "",
    component: CommissionEntryPage,
    roles: [ROLE.ADMIN, ROLE.SUPER_ADMIN, ROLE.EXP_COMM],
  },
  "commission-history": {
    title: "Commission History",
    subtitle: "",
    component: CommissionHistoryPage,
    roles: [ROLE.ADMIN, ROLE.SUPER_ADMIN, ROLE.EXP_COMM, ROLE.MANAGER],
  },
  "combined-sales-expenses": {
    title: "Cash Tracker",
    subtitle: "",
    component: CombinedSalesExpenses,
    roles: [ROLE.ADMIN, ROLE.SUPER_ADMIN, ROLE.EXP_COMM],
  },
  "chargeback-history": {
    title: "Chargebacks",
    subtitle: "",
    component: ChargebackHistoryPage,
    roles: [ROLE.ADMIN, ROLE.SUPER_ADMIN, ROLE.EXP_COMM],
  },
};

const DETAIL_ROUTES = [
  {
    path: "/cashflow/sales/:id",
    parentKey: "sales",
    title: "Sale Details",
    component: SaleDetailPage,
    roles: [ROLE.ADMIN, ROLE.SUPER_ADMIN, ROLE.EXP_COMM],
  },
  {
    path: "/cashflow/pickup-history/:id",
    parentKey: "pickup-history",
    title: "Pick Up Details",
    component: PickupDetailPage,
    roles: [ROLE.ADMIN, ROLE.SUPER_ADMIN, ROLE.EXP_COMM, ROLE.MANAGER],
  },
  {
    path: "/cashflow/expense-history/:id",
    parentKey: "expense-history",
    title: "Expense Details",
    component: ExpenseDetailPage,
    roles: [ROLE.ADMIN, ROLE.SUPER_ADMIN, ROLE.EXP_COMM, ROLE.MANAGER],
  },
  {
    path: "/cashflow/payroll-history/:id",
    parentKey: "payroll-history",
    title: "Payroll Details",
    component: PayrollDetailPage,
    roles: ALL_ROLES,
  },
  {
    path: "/cashflow/commission-history/:id",
    parentKey: "commission-history",
    title: "Commission Details",
    component: CommissionDetailPage,
    roles: [ROLE.ADMIN, ROLE.SUPER_ADMIN, ROLE.EXP_COMM, ROLE.MANAGER],
  },
];

function FullScreenLoader({ label = "Loading..." }) {
  return (
    <div className="bg-slate-50 min-h-screen w-full flex flex-col items-center justify-center gap-3 px-4">
      <div className="h-8 w-8 rounded-full border-2 border-slate-200 border-t-indigo-600 animate-spin" />
      <p className="text-sm font-medium text-slate-500">{label}</p>
    </div>
  );
}

function PageFallback() {
  return (
    <div className="p-6 max-w-[1600px] mx-auto space-y-4">
      <div className="h-8 w-56 bg-slate-200 rounded-lg animate-pulse" />
      <div className="h-40 bg-white rounded-xl border border-slate-200 animate-pulse" />
      <div className="h-72 bg-white rounded-xl border border-slate-200 animate-pulse" />
    </div>
  );
}

class AppErrorBoundary extends Component {
  constructor(props) {
    super(props);
    this.state = { hasError: false };
  }

  static getDerivedStateFromError() {
    return { hasError: true };
  }

  componentDidCatch(error, info) {
    console.error("Unhandled application error:", error, info);
  }

  render() {
    if (!this.state.hasError) return this.props.children;

    return (
      <div className="min-h-screen bg-slate-50 flex items-center justify-center p-6">
        <div className="bg-white rounded-2xl border border-slate-200 shadow-sm max-w-md w-full p-8 text-center">
          <h1 className="text-lg font-bold text-slate-800 mb-2">
            Something went wrong
          </h1>
          <p className="text-sm text-slate-500 mb-6">
            An unexpected error interrupted this page. Reloading usually clears
            it up.
          </p>
          <div className="flex justify-center gap-3">
            <button
              type="button"
              onClick={() => {
                this.setState({ hasError: false });
                window.location.assign("/cashflow/dashboard");
              }}
              className="px-4 py-2 rounded-lg bg-slate-100 hover:bg-slate-200 text-slate-700 text-sm font-semibold transition-colors"
            >
              Go to Dashboard
            </button>
            <button
              type="button"
              onClick={() => window.location.reload()}
              className="px-4 py-2 rounded-lg bg-indigo-600 hover:bg-indigo-700 text-white text-sm font-semibold transition-colors"
            >
              Reload Page
            </button>
          </div>
        </div>
      </div>
    );
  }
}

function AppRoutes() {
  const { isAuthenticated, loading } = useAuth();
  const navigate = useNavigate();
  const location = useLocation();

  const handleNavigate = useCallback(
    (pathKey, params = null) => {
      navigate(`/cashflow/${pathKey}`, { state: params });
    },
    [navigate],
  );

  const handleBack = useCallback(() => {
    navigate(-1);
  }, [navigate]);

  if (loading) {
    return <FullScreenLoader label="Checking your session..." />;
  }

  if (!isAuthenticated) {
    return (
      <Routes>
        <Route
          path="/login"
          element={<LoginPage onNavigate={handleNavigate} />}
        />
        <Route
          path="*"
          element={<Navigate to="/login" state={{ from: location }} replace />}
        />
      </Routes>
    );
  }

  const canGoBack = location.key !== "default";

  return (
    <Suspense fallback={<PageFallback />}>
      <Routes>
        {/* Default & Legacy Redirects */}
        <Route
          path="/"
          element={<Navigate to="/cashflow/dashboard" replace />}
        />
        <Route
          path="/login"
          element={<Navigate to="/cashflow/dashboard" replace />}
        />
        <Route
          path="/cashflow"
          element={<Navigate to="/cashflow/dashboard" replace />}
        />
        <Route
          path="/cashflow/payroll-approval"
          element={
            <Navigate
              to="/cashflow/payroll-history"
              state={{ focus: "pending" }}
              replace
            />
          }
        />
        <Route
          path="/cashflow/commission-approval"
          element={
            <Navigate
              to="/cashflow/commission-history"
              state={{ focus: "pending" }}
              replace
            />
          }
        />
        <Route
          path="/cashflow/pickup-approval"
          element={
            <Navigate
              to="/cashflow/pickup-history"
              state={{ focus: "pending" }}
              replace
            />
          }
        />
        {/* Standard Page Routes */}
        {Object.entries(PAGES).map(([pathKey, def]) => {
          const PageComponent = def.component;
          return (
            <Route
              key={pathKey}
              path={`/cashflow/${pathKey}`}
              element={
                <ProtectedRoute
                  roles={def.roles}
                  onNavigate={handleNavigate}
                  onBack={handleBack}
                  canGoBack={canGoBack}
                  currentPage={pathKey}
                  pageTitle={def.title}
                  pageSubtitle={def.subtitle}
                >
                  <PageComponent
                    onNavigate={handleNavigate}
                    navParams={location.state}
                  />
                </ProtectedRoute>
              }
            />
          );
        })}

        {/* Detail Routes */}
        {DETAIL_ROUTES.map(
          ({ path, parentKey, title, roles, component: DetailComponent }) => (
            <Route
              key={path}
              path={path}
              element={
                <ProtectedRoute
                  roles={roles || PAGES[parentKey].roles}
                  onNavigate={handleNavigate}
                  onBack={handleBack}
                  canGoBack={canGoBack}
                  currentPage={parentKey}
                  pageTitle={title}
                  pageSubtitle=""
                >
                  <DetailComponent
                    onNavigate={handleNavigate}
                    navParams={location.state}
                  />
                </ProtectedRoute>
              }
            />
          ),
        )}

        {/* Catch-all */}
        <Route
          path="*"
          element={<Navigate to="/cashflow/dashboard" replace />}
        />
      </Routes>
    </Suspense>
  );
}

export default function App() {
  const [isOnline, setIsOnline] = useState(
    typeof navigator !== "undefined" ? navigator.onLine : true,
  );

  useEffect(() => {
    const handleOnline = () => setIsOnline(true);
    const handleOffline = () => setIsOnline(false);

    window.addEventListener("online", handleOnline);
    window.addEventListener("offline", handleOffline);

    return () => {
      window.removeEventListener("online", handleOnline);
      window.removeEventListener("offline", handleOffline);
    };
  }, []);

  return (
    <AppErrorBoundary>
      <Router>
        <Toaster
          position="top-right"
          toastOptions={{
            duration: 3500,
            style: { fontSize: "0.875rem", borderRadius: "0.75rem" },
          }}
        />
        <AppRoutes />

        {/* Render offline screen as an overlay so in-progress forms aren't lost on brief drops */}
        {!isOnline && (
          <div className="fixed inset-0 z-[100] bg-white">
            <NoInternetPage />
          </div>
        )}
      </Router>
    </AppErrorBoundary>
  );
}
