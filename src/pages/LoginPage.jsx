// src/pages/LoginPage.jsx
import React, { useState } from "react";
import { useLocation, useNavigate } from "react-router-dom";
import toast from "react-hot-toast";
import { useAuth } from "../context/AuthContext.jsx";
import api from "../services/api.js";
import logo from "../assets/cashflow-logo.webp";

const MIN_PASSWORD_LENGTH = 8;

export default function LoginPage({ onNavigate }) {
  const navigate = useNavigate();
  const location = useLocation();
  const { login } = useAuth();

  const [isRegistering, setIsRegistering] = useState(false);
  const [companyName, setCompanyName] = useState("");
  const [fullName, setFullName] = useState("");
  const [email, setEmail] = useState("");
  const [password, setPassword] = useState("");
  const [showPassword, setShowPassword] = useState(false);
  const [error, setError] = useState("");
  const [loading, setLoading] = useState(false);

  const redirectAfterLogin = () => {
    const from = location.state?.from;
    const targetPath =
      from?.pathname && from.pathname.startsWith("/cashflow/")
        ? `${from.pathname}${from.search || ""}`
        : null;

    if (targetPath) {
      navigate(targetPath, { replace: true });
    } else if (onNavigate) {
      onNavigate("dashboard");
    } else {
      navigate("/cashflow/dashboard", { replace: true });
    }
  };

  const handleLogin = async (e) => {
    e.preventDefault();
    if (loading) return;

    const cleanEmail = email.trim().toLowerCase();
    if (!cleanEmail || !password) {
      setError("Please enter your email and password.");
      return;
    }

    setError("");
    setLoading(true);
    try {
      const data = await api.login(cleanEmail, password);
      login(data);
      redirectAfterLogin();
    } catch (err) {
      setError(err.message || "Invalid email or password.");
    } finally {
      setLoading(false);
    }
  };

  const handleRegister = async (e) => {
    e.preventDefault();
    if (loading) return;

    const cleanCompany = companyName.trim();
    const cleanName = fullName.trim();
    const cleanEmail = email.trim().toLowerCase();

    if (!cleanCompany || !cleanName || !cleanEmail) {
      setError("All fields are required.");
      return;
    }
    if (password.length < MIN_PASSWORD_LENGTH) {
      setError(`Password must be at least ${MIN_PASSWORD_LENGTH} characters.`);
      return;
    }

    setError("");
    setLoading(true);
    try {
      await api.registerCompany({
        company_name: cleanCompany,
        full_name: cleanName,
        email: cleanEmail,
        password,
      });

      toast.success("Company registered! Sign in to continue.");
      setIsRegistering(false);
      setPassword("");
      setShowPassword(false);
    } catch (err) {
      setError(err.message || "Registration failed. Please try again.");
    } finally {
      setLoading(false);
    }
  };

  const toggleMode = () => {
    setIsRegistering((prev) => !prev);
    setError("");
    setPassword("");
    setShowPassword(false);
  };

  const inputBaseClass =
    "w-full pl-12 pr-4 py-3.5 bg-[#F8F9FA] border border-slate-200 rounded-xl text-sm font-medium text-slate-700 focus:outline-none focus:ring-2 focus:ring-[#0B63F6] focus:bg-white transition-all disabled:opacity-60";

  return (
    <div className="min-h-screen flex items-center justify-center bg-[#0052D4] p-4 sm:p-8">
      <div className="flex w-full max-w-5xl bg-white rounded-[2rem] shadow-2xl overflow-hidden min-h-[600px] relative z-10">
        {/* Left Panel */}
        <div className="hidden md:flex md:w-1/2 relative bg-gradient-to-br from-[#0B63F6] to-[#003EA3] p-12 flex-col justify-center overflow-hidden">
          <div className="absolute -top-32 -left-32 w-96 h-96 bg-gradient-to-br from-[#1E88E5] to-[#1565C0] rounded-full opacity-90 shadow-2xl" />
          <div className="absolute -bottom-24 -right-16 w-80 h-80 bg-gradient-to-tr from-[#023E8A] to-[#0077B6] rounded-full opacity-90 shadow-2xl" />
          <div className="absolute bottom-12 left-12 w-48 h-48 bg-[#00B4D8] rounded-full opacity-80 shadow-xl" />

          <div className="relative z-10 text-white mt-12">
            <h1 className="text-5xl font-extrabold mb-2 tracking-wide uppercase drop-shadow-md">
              {isRegistering ? "Get Started" : "Welcome"}
            </h1>
            <h2 className="text-xl font-bold mb-6 tracking-widest text-blue-100 uppercase drop-shadow-sm">
              {isRegistering ? "With CashFlow Pro" : "To CashFlow Pro"}
            </h2>
            <p className="text-sm text-blue-50 leading-relaxed max-w-sm drop-shadow-sm">
              {isRegistering
                ? "Create a workspace for your business and manage your market cashflow seamlessly."
                : "Sign in to access your financial dashboard. Manage your cashflow, track expenses, and forecast your business growth with precision."}
            </p>
          </div>
        </div>

        {/* Right Panel */}
        <div className="w-full md:w-1/2 p-8 sm:p-12 flex flex-col justify-center bg-white relative">
          <div className="max-w-md w-full mx-auto">
            <div className="flex justify-start sm:justify-center mb-8">
              <img
                src={logo}
                alt="CashFlow Pro Logo"
                className="h-28 w-full object-contain"
              />
            </div>

            <h2 className="text-3xl font-bold text-slate-900 mb-1">
              {isRegistering ? "Register Company" : "Sign in"}
            </h2>

            {isRegistering ? (
              <p className="text-sm text-slate-500 mb-6 font-medium">
                Set up your company and Super Admin account.
              </p>
            ) : (
              <div className="mb-6" />
            )}

            <form
              onSubmit={isRegistering ? handleRegister : handleLogin}
              className="space-y-4"
            >
              {isRegistering && (
                <>
                  <div className="relative">
                    <div className="absolute inset-y-0 left-0 pl-4 flex items-center pointer-events-none text-slate-400">
                      <svg
                        className="w-5 h-5"
                        fill="currentColor"
                        viewBox="0 0 20 20"
                      >
                        <path
                          fillRule="evenodd"
                          d="M4 4a2 2 0 012-2h8a2 2 0 012 2v2h3a1 1 0 011 1v9a2 2 0 01-2 2H4a2 2 0 01-2-2V7a1 1 0 011-1h3V4zm2 2h8V4H6v2z"
                          clipRule="evenodd"
                        />
                      </svg>
                    </div>
                    <input
                      type="text"
                      value={companyName}
                      disabled={loading}
                      onChange={(e) => setCompanyName(e.target.value)}
                      placeholder="Company Name (e.g. Acme Corp)"
                      autoComplete="organization"
                      required
                      className={inputBaseClass}
                    />
                  </div>

                  <div className="relative">
                    <div className="absolute inset-y-0 left-0 pl-4 flex items-center pointer-events-none text-slate-400">
                      <svg
                        className="w-5 h-5"
                        fill="currentColor"
                        viewBox="0 0 20 20"
                      >
                        <path
                          d="M10 9a3 3 0 100-6 3 3 0 000 6zm-7 9a7 7 0 1114 0H3z"
                          clipRule="evenodd"
                          fillRule="evenodd"
                        />
                      </svg>
                    </div>
                    <input
                      type="text"
                      value={fullName}
                      disabled={loading}
                      onChange={(e) => setFullName(e.target.value)}
                      placeholder="Admin Full Name"
                      autoComplete="name"
                      required
                      className={inputBaseClass}
                    />
                  </div>
                </>
              )}

              {/* Email */}
              <div className="relative">
                <div className="absolute inset-y-0 left-0 pl-4 flex items-center pointer-events-none text-slate-400">
                  <svg
                    className="w-5 h-5"
                    fill="currentColor"
                    viewBox="0 0 20 20"
                  >
                    <path d="M2.003 5.884L10 9.882l7.997-3.998A2 2 0 0016 4H4a2 2 0 00-1.997 1.884z" />
                    <path d="M18 8.118l-8 4-8-4V14a2 2 0 002 2h12a2 2 0 002-2V8.118z" />
                  </svg>
                </div>
                <input
                  type="email"
                  value={email}
                  disabled={loading}
                  onChange={(e) => setEmail(e.target.value)}
                  placeholder="Email Address"
                  autoComplete="email"
                  required
                  className={inputBaseClass}
                />
              </div>

              {/* Password */}
              <div>
                <div className="relative">
                  <div className="absolute inset-y-0 left-0 pl-4 flex items-center pointer-events-none text-slate-400">
                    <svg
                      className="w-5 h-5"
                      fill="currentColor"
                      viewBox="0 0 20 20"
                    >
                      <path
                        d="M5 9V7a5 5 0 0110 0v2a2 2 0 012 2v5a2 2 0 01-2 2H5a2 2 0 01-2-2v-5a2 2 0 012-2zm8-2V7a3 3 0 00-6 0v2h6z"
                        fillRule="evenodd"
                        clipRule="evenodd"
                      />
                    </svg>
                  </div>

                  <input
                    type={showPassword ? "text" : "password"}
                    value={password}
                    disabled={loading}
                    onChange={(e) => setPassword(e.target.value)}
                    placeholder={
                      isRegistering
                        ? `Create a password (min ${MIN_PASSWORD_LENGTH} chars)`
                        : "Password"
                    }
                    minLength={isRegistering ? MIN_PASSWORD_LENGTH : undefined}
                    autoComplete={
                      isRegistering ? "new-password" : "current-password"
                    }
                    required
                    className="w-full pl-12 pr-12 py-3.5 bg-[#F8F9FA] border border-slate-200 rounded-xl text-sm font-medium text-slate-700 focus:outline-none focus:ring-2 focus:ring-[#0B63F6] focus:bg-white transition-all disabled:opacity-60"
                  />

                  <button
                    type="button"
                    disabled={loading}
                    onClick={() => setShowPassword((prev) => !prev)}
                    aria-label={
                      showPassword ? "Hide password" : "Show password"
                    }
                    className="absolute inset-y-0 right-3 flex items-center justify-center text-slate-500 hover:text-[#0B63F6] transition-colors"
                  >
                    {showPassword ? (
                      <svg
                        className="w-5 h-5"
                        fill="currentColor"
                        viewBox="0 0 20 20"
                      >
                        <path
                          fillRule="evenodd"
                          d="M3.707 2.293a1 1 0 00-1.414 1.414l14 14a1 1 0 001.414-1.414l-1.473-1.473A10.014 10.014 0 0019.542 10C18.268 5.943 14.478 3 10 3a9.958 9.958 0 00-4.512 1.074L3.707 2.293z"
                          clipRule="evenodd"
                        />
                        <path d="M12.454 16.697L9.75 13.992a4 4 0 01-3.742-3.741L2.335 6.578A9.98 9.98 0 00.458 10c1.274 4.057 5.065 7 9.542 7 .847 0 1.669-.105 2.454-.303z" />
                      </svg>
                    ) : (
                      <svg
                        className="w-5 h-5"
                        fill="currentColor"
                        viewBox="0 0 20 20"
                      >
                        <path d="M10 12a2 2 0 100-4 2 2 0 000 4z" />
                        <path
                          fillRule="evenodd"
                          d="M.458 10C1.732 5.943 5.522 3 10 3s8.268 2.943 9.542 7c-1.274 4.057-5.064 7-9.542 7S1.732 14.057.458 10zM14 10a4 4 0 11-8 0 4 4 0 018 0z"
                          clipRule="evenodd"
                        />
                      </svg>
                    )}
                  </button>
                </div>
                {isRegistering && (
                  <p className="mt-1.5 text-[11px] text-slate-400">
                    Use at least {MIN_PASSWORD_LENGTH} characters.
                  </p>
                )}
              </div>

              <button
                type="submit"
                disabled={loading}
                className="w-full bg-[#1A365D] hover:bg-[#122543] disabled:bg-slate-400 text-white font-bold py-3.5 rounded-xl transition-all shadow-md active:scale-[0.98] mt-2"
              >
                {loading
                  ? isRegistering
                    ? "Creating workspace..."
                    : "Signing in..."
                  : isRegistering
                    ? "Register Company"
                    : "Sign in"}
              </button>

              {error && (
                <div
                  role="alert"
                  className="p-3 mt-2 bg-rose-50 text-rose-600 text-xs font-semibold border border-rose-100 rounded-xl text-center"
                >
                  {error}
                </div>
              )}
            </form>

            <div className="mt-8 text-center">
              <button
                type="button"
                disabled={loading}
                onClick={toggleMode}
                className="text-sm font-semibold text-slate-500 hover:text-[#0B63F6] transition-colors disabled:opacity-50"
              >
                {isRegistering
                  ? "Already have an account? Sign in"
                  : "Don't have an account? Register Company"}
              </button>
            </div>
          </div>
        </div>
      </div>
    </div>
  );
}
