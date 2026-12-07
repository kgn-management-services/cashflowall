// src/context/AuthContext.jsx
import React, {
  useState,
  useEffect,
  useContext,
  createContext,
  useCallback,
  useMemo,
} from "react";
import api from "../services/api.js";

const AuthContext = createContext(null);

function readStoredUser() {
  try {
    const raw = localStorage.getItem("user");
    if (!raw) return null;
    const parsed = JSON.parse(raw);
    return parsed?.user || parsed || null;
  } catch {
    return null;
  }
}

export function AuthProvider({ children }) {
  const [token, setToken] = useState(
    () => localStorage.getItem("token") || null,
  );
  const [user, setUser] = useState(readStoredUser);
  const [loading, setLoading] = useState(true);

  const clearAuthStorage = useCallback(() => {
    localStorage.removeItem("token");
    localStorage.removeItem("user");
    localStorage.removeItem("selected_market_id");
    try {
      sessionStorage.clear();
    } catch {
      // Ignore storage restrictions
    }
  }, []);

  // Re-validate session against /api/auth/me on mount so role/market/active changes apply immediately
  useEffect(() => {
    let active = true;

    const loadSession = async () => {
      const storedToken = localStorage.getItem("token");
      if (!storedToken) {
        if (active) {
          setToken(null);
          setUser(null);
          setLoading(false);
        }
        return;
      }

      try {
        const res = await api.me();
        const freshUser = res?.user || res;
        if (!freshUser?.id) {
          throw new Error("Invalid session payload");
        }
        if (!active) return;

        localStorage.setItem("user", JSON.stringify(freshUser));
        setToken(storedToken);
        setUser(freshUser);
      } catch (err) {
        if (!active) return;
        const isNetworkError = String(err?.message || "").startsWith(
          "[NETWORK]",
        );
        const cached = readStoredUser();

        // Keep cached user only on transient offline/network drops; clear on 401/invalid session
        if (isNetworkError && cached) {
          setToken(storedToken);
          setUser(cached);
        } else {
          clearAuthStorage();
          setToken(null);
          setUser(null);
        }
      } finally {
        if (active) setLoading(false);
      }
    };

    loadSession();
    return () => {
      active = false;
    };
  }, [clearAuthStorage]);

  // Sync logout across browser tabs
  useEffect(() => {
    const onStorage = (e) => {
      if (e.key === "token" && !e.newValue) {
        setToken(null);
        setUser(null);
      }
    };
    window.addEventListener("storage", onStorage);
    return () => window.removeEventListener("storage", onStorage);
  }, []);

  const login = useCallback((data) => {
    if (!data?.token || !data?.user) {
      console.error("Invalid login response");
      return;
    }
    localStorage.setItem("token", data.token);
    localStorage.setItem("user", JSON.stringify(data.user));
    setToken(data.token);
    setUser(data.user);
  }, []);

  const logout = useCallback(() => {
    clearAuthStorage();
    setToken(null);
    setUser(null);
    window.location.assign("/login");
  }, [clearAuthStorage]);

  const value = useMemo(
    () => ({
      user,
      token,
      loading,
      isAuthenticated: Boolean(token && user),
      login,
      logout,
      setUser,
    }),
    [user, token, loading, login, logout],
  );

  return <AuthContext.Provider value={value}>{children}</AuthContext.Provider>;
}

export const useAuth = () => {
  const ctx = useContext(AuthContext);
  if (!ctx) {
    throw new Error("useAuth must be used within an AuthProvider");
  }
  return ctx;
};
