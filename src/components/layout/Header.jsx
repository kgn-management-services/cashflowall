// src/components/layout/Header.jsx
import React, { useState, useEffect, useRef, useCallback } from "react";
import toast from "react-hot-toast";
import { useAuth } from "../../context/AuthContext.jsx";
import { useGlobalState } from "../../context/GlobalStateContext.jsx";
import { BellIcon, MenuIcon } from "../icons/Icons.jsx";
import api from "../../services/api.js";

const POLL_INTERVAL_MS = 600_000;

const ArrowLeftIcon = ({ className }) => (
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
    <path d="M19 12H5" />
    <path d="M12 19l-7-7 7-7" />
  </svg>
);

// Subtle two-tone chime via Web Audio API (no missing .mp3 404s)
function playNotificationChime() {
  try {
    const AudioCtx = window.AudioContext || window.webkitAudioContext;
    if (!AudioCtx) return;
    const ctx = new AudioCtx();
    const now = ctx.currentTime;

    [587.33, 880].forEach((freq, i) => {
      const osc = ctx.createOscillator();
      const gain = ctx.createGain();
      osc.type = "sine";
      osc.frequency.setValueAtTime(freq, now + i * 0.11);
      gain.gain.setValueAtTime(0.08, now + i * 0.11);
      gain.gain.exponentialRampToValueAtTime(0.0001, now + i * 0.11 + 0.22);
      osc.connect(gain);
      gain.connect(ctx.destination);
      osc.start(now + i * 0.11);
      osc.stop(now + i * 0.11 + 0.23);
    });
  } catch {
    // Browser autoplay policy may block audio before user gesture
  }
}

function formatRelativeTime(iso) {
  if (!iso) return "";
  const diffSec = Math.max(
    0,
    Math.floor((Date.now() - new Date(iso).getTime()) / 1000),
  );
  if (diffSec < 60) return "Just now";
  const mins = Math.floor(diffSec / 60);
  if (mins < 60) return `${mins}m ago`;
  const hrs = Math.floor(mins / 60);
  if (hrs < 24) return `${hrs}h ago`;
  const days = Math.floor(hrs / 24);
  if (days < 7) return `${days}d ago`;
  return new Date(iso).toLocaleDateString();
}

function inferDestinationRoute(notification) {
  const msg = String(notification?.message || "").toLowerCase();
  if (msg.includes("commission")) return "commission-history";
  if (msg.includes("payroll")) return "payroll-history";
  if (msg.includes("wallet") || msg.includes("pickup")) return "pickup-history";
  if (msg.includes("expense")) return "expense-history";
  return null;
}

function getNotificationBadge(type) {
  const t = String(type || "info").toLowerCase();
  if (t === "rejection") {
    return {
      label: "Rejected",
      cls: "bg-rose-100 text-rose-700",
      dot: "bg-rose-500",
    };
  }
  if (t === "warning" || t === "issue") {
    return {
      label: "Action Needed",
      cls: "bg-amber-100 text-amber-800",
      dot: "bg-amber-500",
    };
  }
  return {
    label: "Update",
    cls: "bg-indigo-100 text-indigo-700",
    dot: "bg-indigo-500",
  };
}

export default function Header({
  onNavigate,
  onBack,
  canGoBack,
  pageTitle,
  pageSubtitle,
  onToggleSidebar,
}) {
  const { user, logout } = useAuth();
  const { selectedMarket, markets } = useGlobalState();

  const [showNotifications, setShowNotifications] = useState(false);
  const [notifFilter, setNotifFilter] = useState("unread");
  const [notifications, setNotifications] = useState([]);
  const [unreadCount, setUnreadCount] = useState(0);
  const [loading, setLoading] = useState(false);
  const [clearing, setClearing] = useState(false);

  const dropdownRef = useRef(null);
  const fetchSeqRef = useRef(0);
  const seenIdsRef = useRef(new Set());
  const initializedScopeRef = useRef(null);

  const displayName = user?.fullName || user?.email?.split("@")[0] || "User";
  const displayRole = user?.role ? user.role.replace(/_/g, " ") : "Signed in";

  const validMarketId = markets.some(
    (m) => String(m.id) === String(selectedMarket),
  )
    ? selectedMarket
    : undefined;

  const fetchNotifications = useCallback(
    async ({ silent = false } = {}) => {
      const seq = ++fetchSeqRef.current;
      if (!silent) setLoading(true);

      try {
        const res = await api.getNotifications({
          market_id: validMarketId,
          filter: notifFilter,
          limit: 50,
        });
        if (seq !== fetchSeqRef.current) return;

        const rows = Array.isArray(res) ? res : res?.data || [];
        const nextUnread =
          res?.unreadCount !== undefined
            ? Number(res.unreadCount) || 0
            : rows.filter((r) => !r.is_read).length;

        const scopeKey = String(validMarketId ?? "all");
        const unreadRows = rows.filter((r) => !r.is_read);

        if (initializedScopeRef.current !== scopeKey) {
          // Baseline IDs on first load or market switch (no false chime)
          seenIdsRef.current = new Set(unreadRows.map((r) => r.id));
          initializedScopeRef.current = scopeKey;
        } else {
          const brandNew = unreadRows.filter(
            (r) => !seenIdsRef.current.has(r.id),
          );
          if (brandNew.length > 0) {
            brandNew.forEach((r) => seenIdsRef.current.add(r.id));
            playNotificationChime();
            toast(
              brandNew.length === 1
                ? brandNew[0].message
                : `${brandNew.length} new notifications`,
              { icon: "🔔", duration: 4000 },
            );
          }
        }

        setNotifications(rows);
        setUnreadCount(nextUnread);
      } catch (err) {
        if (seq === fetchSeqRef.current && !silent) {
          console.error("Failed to fetch notifications:", err);
        }
      } finally {
        if (seq === fetchSeqRef.current && !silent) {
          setLoading(false);
        }
      }
    },
    [validMarketId, notifFilter],
  );

  // Initial fetch + visibility-aware polling every 10 minutes
  useEffect(() => {
    fetchNotifications();

    const intervalId = setInterval(() => {
      if (document.visibilityState === "visible") {
        fetchNotifications({ silent: true });
      }
    }, POLL_INTERVAL_MS);

    const onVisibility = () => {
      if (document.visibilityState === "visible") {
        fetchNotifications({ silent: true });
      }
    };
    document.addEventListener("visibilitychange", onVisibility);

    return () => {
      clearInterval(intervalId);
      document.removeEventListener("visibilitychange", onVisibility);
    };
  }, [fetchNotifications]);

  // Outside click & Escape to close dropdown
  useEffect(() => {
    if (!showNotifications) return;

    const handleClickOutside = (e) => {
      if (dropdownRef.current && !dropdownRef.current.contains(e.target)) {
        setShowNotifications(false);
      }
    };
    const handleKeyDown = (e) => {
      if (e.key === "Escape") setShowNotifications(false);
    };

    document.addEventListener("mousedown", handleClickOutside);
    window.addEventListener("keydown", handleKeyDown);
    return () => {
      document.removeEventListener("mousedown", handleClickOutside);
      window.removeEventListener("keydown", handleKeyDown);
    };
  }, [showNotifications]);

  const handleDismiss = async (id, e) => {
    e?.stopPropagation();
    try {
      await api.dismissNotification(id);
      setNotifications((prev) =>
        notifFilter === "unread"
          ? prev.filter((n) => n.id !== id)
          : prev.map((n) => (n.id === id ? { ...n, is_read: true } : n)),
      );
      setUnreadCount((c) => Math.max(0, c - 1));
    } catch (err) {
      toast.error(err?.message || "Couldn't mark notification as read.");
    }
  };

  const handleClearAll = async () => {
    if (clearing || unreadCount === 0) return;
    setClearing(true);
    try {
      await api.clearAllNotifications(validMarketId);
      setNotifications((prev) =>
        notifFilter === "unread"
          ? []
          : prev.map((n) => ({ ...n, is_read: true })),
      );
      setUnreadCount(0);
      toast.success("All notifications marked as read.");
    } catch (err) {
      toast.error(err?.message || "Couldn't clear notifications.");
    } finally {
      setClearing(false);
    }
  };

  const handleNotificationClick = async (n) => {
    if (!n.is_read) {
      handleDismiss(n.id);
    }
    const dest = inferDestinationRoute(n);
    setShowNotifications(false);
    if (dest) {
      onNavigate?.(dest);
    }
  };

  return (
    <header className="bg-white/85 backdrop-blur-md border-b border-slate-200 sticky top-0 z-30 shadow-sm">
      <div className="max-w-7xl mx-auto px-3 sm:px-4 lg:px-6 h-16 flex items-center justify-between gap-3">
        {/* LEFT */}
        <div className="flex items-center min-w-0 gap-3">
          <button
            type="button"
            onClick={onToggleSidebar}
            aria-label="Open navigation menu"
            className="lg:hidden p-2 -ml-2 text-slate-500 hover:text-slate-800 hover:bg-slate-100 rounded-xl"
          >
            <MenuIcon className="w-6 h-6" />
          </button>

          {canGoBack && (
            <button
              type="button"
              onClick={onBack}
              aria-label="Go back"
              className="hidden sm:flex p-2 text-slate-500 hover:bg-slate-100 rounded-full transition-colors"
            >
              <ArrowLeftIcon className="w-5 h-5" />
            </button>
          )}

          <div className="flex flex-col min-w-0">
            <h1 className="text-base sm:text-lg lg:text-xl font-bold text-slate-900 truncate">
              {pageTitle}
            </h1>
            {pageSubtitle && (
              <p className="text-xs text-slate-500 truncate">{pageSubtitle}</p>
            )}
          </div>
        </div>

        {/* RIGHT */}
        <div className="flex items-center gap-2.5 sm:gap-3 relative">
          {/* Notification Bell */}
          <div ref={dropdownRef} className="relative">
            <button
              type="button"
              aria-label="Notifications"
              aria-expanded={showNotifications}
              onClick={() => {
                const opening = !showNotifications;
                setShowNotifications(opening);
                if (opening) fetchNotifications();
              }}
              className="relative p-2 text-slate-500 hover:text-indigo-600 hover:bg-indigo-50 rounded-full transition-colors"
            >
              <BellIcon className="w-6 h-6" />

              {unreadCount > 0 && (
                <span className="absolute top-0.5 right-0.5 min-w-[18px] h-[18px] px-1 bg-rose-600 text-white text-[10px] font-bold flex items-center justify-center rounded-full shadow-sm">
                  {unreadCount > 99 ? "99+" : unreadCount}
                </span>
              )}
            </button>

            {showNotifications && (
              <div className="absolute right-0 mt-3 w-[calc(100vw-2rem)] sm:w-96 bg-white border border-slate-200 rounded-2xl shadow-2xl z-50 overflow-hidden">
                {/* Top Header */}
                <div className="px-4 py-3 border-b border-slate-100 flex items-center justify-between gap-2 bg-slate-50/70">
                  <div className="flex items-center gap-2">
                    <h3 className="text-sm font-bold text-slate-800">
                      Notifications
                    </h3>
                    {unreadCount > 0 && (
                      <span className="text-[10px] font-bold px-2 py-0.5 rounded-full bg-rose-100 text-rose-700">
                        {unreadCount} unread
                      </span>
                    )}
                  </div>

                  {unreadCount > 0 && (
                    <button
                      type="button"
                      disabled={clearing}
                      onClick={handleClearAll}
                      className="text-xs text-indigo-600 hover:text-indigo-800 font-semibold disabled:opacity-50"
                    >
                      {clearing ? "Clearing..." : "Mark all read"}
                    </button>
                  )}
                </div>

                {/* Filter Tabs */}
                <div className="px-4 py-2 border-b border-slate-100 flex gap-1.5 bg-white">
                  {[
                    { id: "unread", label: "Unread" },
                    { id: "all", label: "All Recent" },
                  ].map((tab) => (
                    <button
                      key={tab.id}
                      type="button"
                      onClick={() => setNotifFilter(tab.id)}
                      className={`px-3 py-1 rounded-lg text-xs font-bold transition-colors ${
                        notifFilter === tab.id
                          ? "bg-indigo-600 text-white"
                          : "bg-slate-100 text-slate-600 hover:bg-slate-200"
                      }`}
                    >
                      {tab.label}
                    </button>
                  ))}
                </div>

                {/* List */}
                <div className="max-h-96 overflow-y-auto divide-y divide-slate-100">
                  {loading ? (
                    <div className="p-4 space-y-3 animate-pulse">
                      {Array.from({ length: 3 }).map((_, idx) => (
                        <div key={idx} className="space-y-1.5">
                          <div className="h-3 w-24 bg-slate-200 rounded" />
                          <div className="h-3.5 w-full bg-slate-100 rounded" />
                        </div>
                      ))}
                    </div>
                  ) : notifications.length === 0 ? (
                    <div className="py-10 px-4 text-center">
                      <p className="text-sm font-semibold text-slate-600">
                        {notifFilter === "unread"
                          ? "You're all caught up"
                          : "No recent notifications"}
                      </p>
                      <p className="text-xs text-slate-400 mt-1">
                        Rejections and workflow alerts will appear here.
                      </p>
                    </div>
                  ) : (
                    notifications.map((n) => {
                      const badge = getNotificationBadge(n.type);
                      const dest = inferDestinationRoute(n);
                      return (
                        <div
                          key={n.id}
                          onClick={() => handleNotificationClick(n)}
                          className={`p-3.5 transition-colors ${
                            dest ? "cursor-pointer hover:bg-indigo-50/40" : ""
                          } ${n.is_read ? "bg-white opacity-70" : "bg-indigo-50/20"}`}
                        >
                          <div className="flex items-center justify-between gap-2 mb-1">
                            <div className="flex items-center gap-1.5 flex-wrap">
                              {!n.is_read && (
                                <span
                                  className={`w-2 h-2 rounded-full ${badge.dot}`}
                                />
                              )}
                              <span
                                className={`text-[10px] font-bold uppercase px-2 py-0.5 rounded-full ${badge.cls}`}
                              >
                                {badge.label}
                              </span>
                              {n.store_name && (
                                <span className="text-[10px] font-semibold text-slate-500 bg-slate-100 px-2 py-0.5 rounded-full">
                                  {n.store_name}
                                </span>
                              )}
                            </div>
                            <span
                              className="text-[10px] text-slate-400 shrink-0"
                              title={new Date(n.created_at).toLocaleString()}
                            >
                              {formatRelativeTime(n.created_at)}
                            </span>
                          </div>

                          <p className="text-xs text-slate-700 leading-relaxed">
                            {n.message}
                          </p>

                          <div className="flex items-center justify-between mt-2">
                            <span className="text-[10px] text-slate-400">
                              {n.market_name || ""}
                              {dest ? " • Click to open" : ""}
                            </span>
                            {!n.is_read && (
                              <button
                                type="button"
                                onClick={(e) => handleDismiss(n.id, e)}
                                className="text-[11px] font-semibold text-indigo-600 hover:underline"
                              >
                                Mark read
                              </button>
                            )}
                          </div>
                        </div>
                      );
                    })
                  )}
                </div>
              </div>
            )}
          </div>

          {/* User Pill */}
          <div className="flex items-center gap-2.5 bg-white px-3 py-1.5 rounded-2xl border border-slate-200 shadow-sm">
            <div className="w-8 h-8 flex items-center justify-center rounded-full bg-gradient-to-br from-indigo-500 to-blue-600 text-white text-sm font-bold">
              {displayName.charAt(0).toUpperCase()}
            </div>
            <div className="hidden sm:block leading-tight">
              <p className="text-sm font-semibold text-slate-800 max-w-[140px] truncate">
                {displayName}
              </p>
              <p className="text-[11px] text-slate-500 capitalize truncate">
                {displayRole}
              </p>
            </div>
          </div>

          {/* Logout */}
          <button
            type="button"
            onClick={logout}
            className="bg-slate-900 hover:bg-slate-950 text-white px-4 py-2 rounded-2xl text-xs sm:text-sm font-semibold transition-colors"
          >
            Logout
          </button>
        </div>
      </div>
    </header>
  );
}
