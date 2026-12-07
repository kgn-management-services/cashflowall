// src/components/SpecificDayFilter.jsx
import React, { useState, useRef, useEffect, useMemo } from "react";

export default function SpecificDayFilter({
  availableDates = [],
  selectedDates = [],
  onChange,
}) {
  const [isOpen, setIsOpen] = useState(false);
  const [stagedDates, setStagedDates] = useState([]);
  const popupRef = useRef(null);

  // Always include selectedDates so restored sessionStorage dates remain visible after reload
  const displayDates = useMemo(() => {
    const merged = new Set([
      ...(Array.isArray(availableDates) ? availableDates : []),
      ...(Array.isArray(selectedDates) ? selectedDates : []),
    ]);
    return Array.from(merged).filter(Boolean).sort();
  }, [availableDates, selectedDates]);

  useEffect(() => {
    if (isOpen) {
      setStagedDates(Array.isArray(selectedDates) ? [...selectedDates] : []);
    }
  }, [isOpen, selectedDates]);

  useEffect(() => {
    if (!isOpen) return;

    const handleClickOutside = (e) => {
      if (popupRef.current && !popupRef.current.contains(e.target)) {
        setIsOpen(false);
      }
    };
    const handleKeyDown = (e) => {
      if (e.key === "Escape") setIsOpen(false);
    };

    document.addEventListener("mousedown", handleClickOutside);
    window.addEventListener("keydown", handleKeyDown);
    return () => {
      document.removeEventListener("mousedown", handleClickOutside);
      window.removeEventListener("keydown", handleKeyDown);
    };
  }, [isOpen]);

  const handleToggle = (date) => {
    setStagedDates((prev) =>
      prev.includes(date) ? prev.filter((d) => d !== date) : [...prev, date],
    );
  };

  const handleSelectAll = () => {
    setStagedDates([...displayDates]);
  };

  const handleClearAll = () => {
    setStagedDates([]);
  };

  const handleApply = () => {
    onChange?.([...stagedDates].sort());
    setIsOpen(false);
  };

  return (
    <div className="relative flex items-center" ref={popupRef}>
      <button
        type="button"
        onClick={() => setIsOpen((prev) => !prev)}
        aria-expanded={isOpen}
        className={`inline-flex items-center gap-1 px-1.5 py-0.5 rounded transition-all focus:outline-none ${
          selectedDates.length > 0
            ? "bg-indigo-100 text-indigo-700 shadow-sm font-bold"
            : "hover:bg-slate-200 text-slate-400"
        }`}
        title={
          selectedDates.length > 0
            ? `${selectedDates.length} day(s) selected`
            : "Filter specific days"
        }
      >
        <svg
          xmlns="http://www.w3.org/2000/svg"
          className="h-3 w-3"
          fill="currentColor"
          viewBox="0 0 20 20"
        >
          <path
            fillRule="evenodd"
            d="M3 3a1 1 0 011-1h12a1 1 0 011 1v3a1 1 0 01-.293.707L12 11.414V15a1 1 0 01-.293.707l-2 2A1 1 0 018 17v-5.586L3.293 6.707A1 1 0 013 6V3z"
            clipRule="evenodd"
          />
        </svg>
        {selectedDates.length > 0 && (
          <span className="text-[10px] leading-none">
            {selectedDates.length}
          </span>
        )}
      </button>

      {isOpen && (
        <div className="absolute top-full right-0 sm:left-0 sm:right-auto mt-2 w-56 bg-white border border-slate-200 shadow-xl rounded-lg z-50 flex flex-col max-h-80">
          <div className="p-2.5 border-b border-slate-100 bg-slate-50 rounded-t-lg flex justify-between items-center">
            <span className="text-[10px] font-bold text-slate-600 uppercase tracking-wider">
              Select Days ({stagedDates.length})
            </span>
            <div className="flex items-center gap-2">
              <button
                type="button"
                onClick={handleSelectAll}
                className="text-[10px] text-indigo-600 font-bold hover:text-indigo-800 transition-colors"
              >
                All
              </button>
              <span className="text-slate-300 text-[10px]">|</span>
              <button
                type="button"
                onClick={handleClearAll}
                className="text-[10px] text-rose-600 font-bold hover:text-rose-800 transition-colors"
              >
                Clear
              </button>
            </div>
          </div>

          <div className="overflow-y-auto p-1.5 custom-scrollbar flex-1 max-h-48">
            {displayDates.length === 0 ? (
              <div className="text-xs text-slate-400 text-center py-4">
                No dates found
              </div>
            ) : (
              displayDates.map((date) => (
                <label
                  key={date}
                  className="flex items-center gap-2.5 p-1.5 hover:bg-slate-50 rounded cursor-pointer transition-colors"
                >
                  <input
                    type="checkbox"
                    checked={stagedDates.includes(date)}
                    onChange={() => handleToggle(date)}
                    className="w-3.5 h-3.5 text-indigo-600 rounded border-slate-300 focus:ring-indigo-500 cursor-pointer"
                  />
                  <span className="text-xs text-slate-700 font-mono">
                    {date}
                  </span>
                </label>
              ))
            )}
          </div>

          <div className="p-2 border-t border-slate-100 bg-slate-50 rounded-b-lg flex justify-end gap-2">
            <button
              type="button"
              onClick={() => setIsOpen(false)}
              className="px-3 py-1.5 text-xs font-bold text-slate-600 hover:bg-slate-200 rounded-md transition-colors"
            >
              Cancel
            </button>
            <button
              type="button"
              onClick={handleApply}
              className="px-3 py-1.5 text-xs font-bold text-white bg-indigo-600 hover:bg-indigo-700 rounded-md shadow-sm transition-colors"
            >
              Apply Filter
            </button>
          </div>
        </div>
      )}
    </div>
  );
}
