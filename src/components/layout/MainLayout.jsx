// src/components/layout/MainLayout.jsx
import React, { useState, useEffect, useCallback } from "react";
import Sidebar from "./Sidebar.jsx";
import Header from "./Header.jsx";

export default function MainLayout({
  children,
  onNavigate,
  onBack,
  canGoBack,
  currentPage,
  pageTitle,
  pageSubtitle,
}) {
  const [isSidebarOpen, setIsSidebarOpen] = useState(false);

  const openSidebar = useCallback(() => setIsSidebarOpen(true), []);
  const closeSidebar = useCallback(() => setIsSidebarOpen(false), []);

  const handleNavigate = useCallback(
    (path, options) => {
      onNavigate?.(path, options);
      closeSidebar();
    },
    [onNavigate, closeSidebar],
  );

  useEffect(() => {
    if (!isSidebarOpen) return;
    const onKeyDown = (e) => {
      if (e.key === "Escape") closeSidebar();
    };
    window.addEventListener("keydown", onKeyDown);
    return () => window.removeEventListener("keydown", onKeyDown);
  }, [isSidebarOpen, closeSidebar]);

  return (
    <div className="h-screen bg-slate-50 flex overflow-hidden">
      {/* Desktop sidebar */}
      <aside className="hidden lg:block w-64 bg-slate-900 text-white shrink-0">
        <Sidebar
          onNavigate={handleNavigate}
          currentPage={currentPage}
          onClose={closeSidebar}
        />
      </aside>

      {/* Mobile sidebar overlay */}
      {isSidebarOpen && (
        <div
          id="sidebar-overlay"
          aria-hidden="true"
          className="fixed inset-0 bg-black/50 z-40 lg:hidden"
          onClick={closeSidebar}
        />
      )}

      {/* Mobile sidebar drawer */}
      <aside
        aria-label="Mobile navigation"
        className={`fixed inset-y-0 left-0 z-50 w-64 bg-slate-900 text-white transform transition-transform duration-200 lg:hidden ${
          isSidebarOpen ? "translate-x-0" : "-translate-x-full"
        }`}
      >
        <Sidebar
          onNavigate={handleNavigate}
          currentPage={currentPage}
          onClose={closeSidebar}
        />
      </aside>

      <div className="flex flex-col flex-1 min-w-0">
        <Header
          onNavigate={handleNavigate}
          onBack={onBack}
          canGoBack={canGoBack}
          pageTitle={pageTitle}
          pageSubtitle={pageSubtitle}
          onToggleSidebar={openSidebar}
        />

        <main className="flex-1 overflow-y-auto no-scrollbar">
          <section className="px-4 sm:px-6 lg:px-10 pt-4 sm:pt-6 pb-4 sm:pb-6 space-y-4 sm:space-y-6">
            {children}
          </section>
        </main>
      </div>
    </div>
  );
}
