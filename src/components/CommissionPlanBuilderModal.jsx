// src/components/CommissionPlanBuilderModal.jsx
import React, { useState, useEffect, useMemo } from "react";
import toast from "react-hot-toast";
import api from "../services/api.js";
import { fmt2 } from "../utils/utils.js";
import NumericInput from "./NumericInput.jsx";
import {
  calculateCommissionTotals,
  METRO_TELECOM_V1_PRESET,
  METRO_AUTO_KEYS,
} from "../utils/commissionCalculator.js";

function toFieldKey(label) {
  return String(label || "")
    .toLowerCase()
    .trim()
    .replace(/[^a-z0-9]+/g, "_")
    .replace(/^_+|_+$/g, "");
}

function cloneSections(sections = []) {
  return sections.map((s) => ({
    id: s.id || toFieldKey(s.title) || `sec_${Date.now()}`,
    title: s.title || "",
    fields: (s.fields || []).map((f) => ({
      key: f.key || "",
      label: f.label || "",
      type: f.type || "number",
      role: f.role || "input",
      effect: f.effect || (s.id === "deductions" ? "deduct" : "earn"),
      rate: f.rate ?? "",
    })),
  }));
}

export default function CommissionPlanBuilderModal({
  isOpen,
  onClose,
  activeConfig,
  selectedMarket,
  markets = [],
  onSaved,
}) {
  const [name, setName] = useState("");
  const [scope, setScope] = useState("company"); // "company" | "market"
  const [marketId, setMarketId] = useState("");
  const [calculatorKey, setCalculatorKey] = useState("dynamic_rules_v1");
  const [sections, setSections] = useState([]);
  const [activeTab, setActiveTab] = useState("builder"); // "builder" | "sandbox"
  const [sampleValues, setSampleValues] = useState({});
  const [isSaving, setIsSaving] = useState(false);

  useEffect(() => {
    if (!isOpen) return;
    if (activeConfig) {
      setName(activeConfig.name || "");
      setScope(activeConfig.market_id ? "market" : "company");
      setMarketId(
        activeConfig.market_id
          ? String(activeConfig.market_id)
          : selectedMarket
            ? String(selectedMarket)
            : "",
      );
      setCalculatorKey(activeConfig.calculator_key || "dynamic_rules_v1");
      setSections(cloneSections(activeConfig.schema_json?.sections || []));
    } else {
      setName("Custom Commission Plan");
      setScope(selectedMarket ? "market" : "company");
      setMarketId(selectedMarket ? String(selectedMarket) : "");
      setCalculatorKey("dynamic_rules_v1");
      setSections([
        {
          id: "earnings",
          title: "Sales & Earnings",
          fields: [
            {
              key: "activations",
              label: "Activations",
              type: "number",
              role: "input",
              effect: "earn",
              rate: 5,
            },
          ],
        },
        {
          id: "deductions",
          title: "Deductions & Reimbursements",
          fields: [
            {
              key: "chargebacks",
              label: "Chargebacks ($)",
              type: "currency",
              role: "input",
              effect: "deduct",
              rate: "",
            },
            {
              key: "reimbursements",
              label: "Reimbursements ($)",
              type: "currency",
              role: "input",
              effect: "reimbursement",
              rate: "",
            },
          ],
        },
      ]);
    }
    setSampleValues({});
    setActiveTab("builder");
  }, [isOpen, activeConfig, selectedMarket]);

  useEffect(() => {
    if (!isOpen) return;
    const onKeyDown = (e) => {
      if (e.key === "Escape" && !isSaving) onClose();
    };
    window.addEventListener("keydown", onKeyDown);
    return () => window.removeEventListener("keydown", onKeyDown);
  }, [isOpen, isSaving, onClose]);

  const sandboxResult = useMemo(
    () => calculateCommissionTotals(sampleValues, calculatorKey, { sections }),
    [sampleValues, calculatorKey, sections],
  );

  if (!isOpen) return null;

  const loadMetroPreset = () => {
    setName(METRO_TELECOM_V1_PRESET.name);
    setCalculatorKey(METRO_TELECOM_V1_PRESET.calculator_key);
    setSections(cloneSections(METRO_TELECOM_V1_PRESET.schema_json.sections));
    toast.success("Loaded Metro Telecom Standard Plan preset.");
  };

  const addSection = () => {
    setSections((prev) => [
      ...prev,
      { id: `section_${prev.length + 1}`, title: "New Section", fields: [] },
    ]);
  };

  const removeSection = (secIdx) => {
    setSections((prev) => prev.filter((_, idx) => idx !== secIdx));
  };

  const updateSection = (secIdx, patch) => {
    setSections((prev) =>
      prev.map((sec, idx) => (idx === secIdx ? { ...sec, ...patch } : sec)),
    );
  };

  const addField = (secIdx) => {
    setSections((prev) =>
      prev.map((sec, idx) => {
        if (idx !== secIdx) return sec;
        const defaultEffect = sec.id === "deductions" ? "deduct" : "earn";
        return {
          ...sec,
          fields: [
            ...sec.fields,
            {
              key: `field_${sec.fields.length + 1}`,
              label: "",
              type: "currency",
              role: "input",
              effect: defaultEffect,
              rate: "",
            },
          ],
        };
      }),
    );
  };

  const updateField = (secIdx, fieldIdx, patch) => {
    setSections((prev) =>
      prev.map((sec, sIdx) => {
        if (sIdx !== secIdx) return sec;
        return {
          ...sec,
          fields: sec.fields.map((f, fIdx) => {
            if (fIdx !== fieldIdx) return f;
            const next = { ...f, ...patch };
            // Auto-slugify key from label while key is still default/empty
            if (
              patch.label !== undefined &&
              (!f.key ||
                f.key.startsWith("field_") ||
                f.key === toFieldKey(f.label))
            ) {
              next.key = toFieldKey(patch.label);
            }
            return next;
          }),
        };
      }),
    );
  };

  const removeField = (secIdx, fieldIdx) => {
    setSections((prev) =>
      prev.map((sec, sIdx) =>
        sIdx === secIdx
          ? {
              ...sec,
              fields: sec.fields.filter((_, fIdx) => fIdx !== fieldIdx),
            }
          : sec,
      ),
    );
  };

  const handleSave = async () => {
    if (!name.trim()) {
      toast.error("Enter a name for this commission plan.");
      return;
    }
    if (scope === "market" && !marketId) {
      toast.error("Select a market for this override plan.");
      return;
    }
    if (sections.length === 0) {
      toast.error("Add at least one section.");
      return;
    }

    const cleanedSchema = {
      sections: sections.map((sec, i) => ({
        id: toFieldKey(sec.id || sec.title) || `section_${i + 1}`,
        title: sec.title.trim() || `Section ${i + 1}`,
        fields: sec.fields.map((f) => {
          const item = {
            key: toFieldKey(f.key || f.label),
            label: f.label.trim(),
            type: f.type,
            role: f.role || "input",
          };
          if (calculatorKey === "dynamic_rules_v1") {
            item.effect = f.effect || "earn";
            if (
              f.rate !== "" &&
              f.rate !== null &&
              !Number.isNaN(Number(f.rate))
            ) {
              item.rate = Number(f.rate);
            }
          }
          return item;
        }),
      })),
    };

    setIsSaving(true);
    const toastId = toast.loading("Publishing commission plan...");
    try {
      const payload = {
        name: name.trim(),
        market_id: scope === "market" ? Number(marketId) : null,
        calculator_key: calculatorKey,
        schema_json: cleanedSchema,
      };

      const saved = api.upsertCommissionConfig
        ? await api.upsertCommissionConfig(payload)
        : await api.request("commissions/config", {
            method: "POST",
            body: JSON.stringify(payload),
          });

      toast.success(`Published "${saved.name}" (v${saved.version || 1}).`, {
        id: toastId,
      });
      onSaved?.(saved);
      onClose();
    } catch (err) {
      toast.error(
        err?.response?.data?.error ||
          err?.message ||
          "Couldn't save commission plan.",
        { id: toastId },
      );
    } finally {
      setIsSaving(false);
    }
  };

  return (
    <div
      role="dialog"
      aria-modal="true"
      className="fixed inset-0 z-[70] flex items-center justify-center bg-slate-900/60 backdrop-blur-sm p-4"
      onClick={(e) => {
        if (e.target === e.currentTarget && !isSaving) onClose();
      }}
    >
      <div className="bg-white rounded-2xl shadow-2xl w-full max-w-5xl max-h-[90vh] flex flex-col overflow-hidden">
        {/* Header */}
        <div className="px-6 py-4 border-b border-slate-200 bg-slate-50 flex flex-wrap items-center justify-between gap-3">
          <div>
            <h2 className="text-lg font-extrabold text-slate-800">
              Commission Plan Builder
            </h2>
            <p className="text-xs text-slate-500">
              Configure fields and payout rates without touching SQL. Publishing
              creates a new version automatically.
            </p>
          </div>
          <div className="flex items-center gap-2">
            <button
              type="button"
              onClick={loadMetroPreset}
              className="px-3 py-1.5 rounded-lg bg-indigo-50 hover:bg-indigo-100 text-indigo-700 text-xs font-semibold transition-colors"
            >
              Load Metro Telecom Preset
            </button>
            <button
              type="button"
              onClick={onClose}
              disabled={isSaving}
              aria-label="Close builder"
              className="p-2 rounded-lg text-slate-400 hover:text-slate-600 hover:bg-slate-200/70"
            >
              ✕
            </button>
          </div>
        </div>

        {/* Plan Metadata + Tabs */}
        <div className="px-6 py-4 border-b border-slate-100 grid grid-cols-1 sm:grid-cols-4 gap-3 bg-white">
          <div className="sm:col-span-2">
            <label className="block text-[11px] font-bold text-slate-500 uppercase mb-1">
              Plan Name *
            </label>
            <input
              type="text"
              value={name}
              onChange={(e) => setName(e.target.value)}
              placeholder="e.g. Metro Telecom Standard Plan"
              className="w-full border border-slate-300 rounded-lg px-3 py-2 text-sm outline-none focus:ring-2 focus:ring-indigo-500"
            />
          </div>

          <div>
            <label className="block text-[11px] font-bold text-slate-500 uppercase mb-1">
              Applies To
            </label>
            <select
              value={scope}
              onChange={(e) => setScope(e.target.value)}
              className="w-full border border-slate-300 rounded-lg px-3 py-2 text-sm bg-white outline-none focus:ring-2 focus:ring-indigo-500"
            >
              <option value="company">Company Default (All Markets)</option>
              <option value="market">Specific Market Override</option>
            </select>
          </div>

          <div>
            <label className="block text-[11px] font-bold text-slate-500 uppercase mb-1">
              Calculator Engine
            </label>
            <select
              value={calculatorKey}
              onChange={(e) => setCalculatorKey(e.target.value)}
              className="w-full border border-slate-300 rounded-lg px-3 py-2 text-sm bg-white outline-none focus:ring-2 focus:ring-indigo-500"
            >
              <option value="dynamic_rules_v1">
                Dynamic Rules (Custom Rates)
              </option>
              <option value="metro_telecom_v1">
                Metro Telecom v1 (Built-in)
              </option>
            </select>
          </div>

          {scope === "market" && (
            <div className="sm:col-span-2">
              <label className="block text-[11px] font-bold text-slate-500 uppercase mb-1">
                Target Market *
              </label>
              <select
                value={marketId}
                onChange={(e) => setMarketId(e.target.value)}
                className="w-full border border-slate-300 rounded-lg px-3 py-2 text-sm bg-white outline-none focus:ring-2 focus:ring-indigo-500"
              >
                <option value="">Select market...</option>
                {markets.map((m) => (
                  <option key={m.id} value={m.id}>
                    {m.name}
                  </option>
                ))}
              </select>
            </div>
          )}

          <div className="sm:col-span-4 flex items-center gap-2 pt-1">
            <button
              type="button"
              onClick={() => setActiveTab("builder")}
              className={`px-3.5 py-1.5 rounded-lg text-xs font-semibold ${
                activeTab === "builder"
                  ? "bg-slate-900 text-white"
                  : "bg-slate-100 text-slate-600 hover:bg-slate-200"
              }`}
            >
              1. Structure &amp; Rules (
              {sections.reduce((a, s) => a + s.fields.length, 0)} fields)
            </button>
            <button
              type="button"
              onClick={() => setActiveTab("sandbox")}
              className={`px-3.5 py-1.5 rounded-lg text-xs font-semibold ${
                activeTab === "sandbox"
                  ? "bg-indigo-600 text-white"
                  : "bg-indigo-50 text-indigo-700 hover:bg-indigo-100"
              }`}
            >
              2. Test Calculator Sandbox
            </button>
          </div>
        </div>

        {/* Scrollable Body */}
        <div className="flex-1 overflow-y-auto p-6 space-y-5 bg-slate-50/50">
          {activeTab === "builder" ? (
            <>
              {sections.map((sec, sIdx) => (
                <div
                  key={`${sec.id}-${sIdx}`}
                  className="bg-white rounded-xl border border-slate-200 p-4 space-y-3"
                >
                  <div className="flex flex-wrap items-center justify-between gap-2 pb-2 border-b border-slate-100">
                    <div className="flex items-center gap-2 flex-1 min-w-[240px]">
                      <input
                        type="text"
                        value={sec.title}
                        onChange={(e) =>
                          updateSection(sIdx, {
                            title: e.target.value,
                            id:
                              sec.id === "earnings" ||
                              sec.id === "retention" ||
                              sec.id === "deductions"
                                ? sec.id
                                : toFieldKey(e.target.value) || sec.id,
                          })
                        }
                        placeholder="Section title"
                        className="border border-slate-300 rounded-lg px-3 py-1.5 text-sm font-bold text-slate-800 flex-1 outline-none focus:ring-2 focus:ring-indigo-500"
                      />
                      <select
                        value={
                          ["earnings", "retention", "deductions"].includes(
                            sec.id,
                          )
                            ? sec.id
                            : "custom"
                        }
                        onChange={(e) => {
                          if (e.target.value !== "custom") {
                            updateSection(sIdx, { id: e.target.value });
                          }
                        }}
                        className="border border-slate-200 rounded-lg px-2.5 py-1.5 text-xs bg-slate-50 text-slate-600"
                      >
                        <option value="earnings">Earnings Group</option>
                        <option value="retention">Retention Group</option>
                        <option value="deductions">Deductions Group</option>
                        <option value="custom">Custom ({sec.id})</option>
                      </select>
                    </div>

                    <div className="flex items-center gap-2">
                      <button
                        type="button"
                        onClick={() => addField(sIdx)}
                        className="px-3 py-1.5 rounded-lg bg-indigo-50 hover:bg-indigo-100 text-indigo-700 text-xs font-semibold"
                      >
                        + Add Field
                      </button>
                      <button
                        type="button"
                        onClick={() => removeSection(sIdx)}
                        className="px-2.5 py-1.5 rounded-lg bg-rose-50 hover:bg-rose-100 text-rose-600 text-xs font-semibold"
                      >
                        Remove Section
                      </button>
                    </div>
                  </div>

                  {sec.fields.length === 0 ? (
                    <p className="text-xs text-slate-400 italic py-2">
                      No fields in this section yet. Click &ldquo;+ Add
                      Field&rdquo; above.
                    </p>
                  ) : (
                    <div className="space-y-2">
                      {sec.fields.map((field, fIdx) => (
                        <div
                          key={fIdx}
                          className="grid grid-cols-12 gap-2 items-center bg-slate-50/70 p-2 rounded-lg border border-slate-100"
                        >
                          <input
                            type="text"
                            value={field.label}
                            onChange={(e) =>
                              updateField(sIdx, fIdx, { label: e.target.value })
                            }
                            placeholder="Label (e.g. Activations)"
                            className="col-span-3 border border-slate-300 bg-white rounded px-2.5 py-1.5 text-xs outline-none focus:ring-1 focus:ring-indigo-500"
                          />
                          <input
                            type="text"
                            value={field.key}
                            onChange={(e) =>
                              updateField(sIdx, fIdx, {
                                key: toFieldKey(e.target.value),
                              })
                            }
                            placeholder="field_key"
                            className="col-span-2 border border-slate-200 bg-white rounded px-2 py-1.5 text-xs font-mono text-slate-600 outline-none"
                          />
                          <select
                            value={field.type}
                            onChange={(e) =>
                              updateField(sIdx, fIdx, { type: e.target.value })
                            }
                            className="col-span-2 border border-slate-300 bg-white rounded px-2 py-1.5 text-xs"
                          >
                            <option value="number">Number (Count)</option>
                            <option value="currency">Currency ($)</option>
                            <option value="text">Text</option>
                          </select>

                          {calculatorKey === "dynamic_rules_v1" ? (
                            <>
                              <select
                                value={field.effect || "earn"}
                                onChange={(e) =>
                                  updateField(sIdx, fIdx, {
                                    effect: e.target.value,
                                  })
                                }
                                className="col-span-2 border border-slate-300 bg-white rounded px-2 py-1.5 text-xs"
                              >
                                <option value="earn">+ Earns</option>
                                <option value="deduct">− Deducts</option>
                                <option value="reimbursement">
                                  + Reimburses
                                </option>
                              </select>
                              <NumericInput
                                step="any"
                                value={field.rate}
                                onChange={(e) =>
                                  updateField(sIdx, fIdx, {
                                    rate: e.target.value,
                                  })
                                }
                                placeholder="$/unit"
                                title="Optional payout or deduction rate per unit"
                                className="col-span-2 border border-slate-300 bg-white rounded px-2 py-1.5 text-xs font-mono"
                              />
                            </>
                          ) : (
                            <div className="col-span-4 text-[11px] text-slate-500 px-2">
                              {METRO_AUTO_KEYS.has(field.key)
                                ? "Auto-calculated by Metro v1"
                                : "Manual input"}
                            </div>
                          )}

                          <button
                            type="button"
                            onClick={() => removeField(sIdx, fIdx)}
                            aria-label="Remove field"
                            className="col-span-1 text-center text-rose-500 hover:text-rose-700 font-bold text-xs py-1"
                          >
                            ✕
                          </button>
                        </div>
                      ))}
                    </div>
                  )}
                </div>
              ))}

              <button
                type="button"
                onClick={addSection}
                className="w-full py-2.5 rounded-xl border-2 border-dashed border-slate-300 hover:border-indigo-400 text-slate-600 hover:text-indigo-700 text-xs font-bold transition-colors"
              >
                + Add Section
              </button>
            </>
          ) : (
            <div className="space-y-4">
              <div className="grid grid-cols-2 sm:grid-cols-4 gap-3 bg-slate-900 text-white p-4 rounded-xl">
                <div>
                  <p className="text-[10px] uppercase text-slate-400 font-bold">
                    Gross Comm
                  </p>
                  <p className="text-lg font-mono font-bold text-amber-400">
                    ${fmt2(sandboxResult.total_commission)}
                  </p>
                </div>
                <div>
                  <p className="text-[10px] uppercase text-slate-400 font-bold">
                    Deductions
                  </p>
                  <p className="text-lg font-mono font-bold text-rose-400">
                    -${fmt2(sandboxResult.total_deductions)}
                  </p>
                </div>
                <div>
                  <p className="text-[10px] uppercase text-slate-400 font-bold">
                    Reimbursements
                  </p>
                  <p className="text-lg font-mono font-bold text-emerald-400">
                    +${fmt2(sandboxResult.reimbursements)}
                  </p>
                </div>
                <div>
                  <p className="text-[10px] uppercase text-indigo-300 font-bold">
                    Final Commission
                  </p>
                  <p className="text-xl font-mono font-extrabold">
                    ${fmt2(sandboxResult.final_commission)}
                  </p>
                </div>
              </div>

              {sections.map((sec) => (
                <div
                  key={sec.id}
                  className="bg-white rounded-xl border border-slate-200 p-4"
                >
                  <h4 className="text-xs font-bold uppercase text-slate-600 mb-3">
                    {sec.title}
                  </h4>
                  <div className="grid grid-cols-2 sm:grid-cols-4 gap-3">
                    {sec.fields.map((f) => {
                      const isAuto =
                        calculatorKey === "metro_telecom_v1"
                          ? METRO_AUTO_KEYS.has(f.key)
                          : f.role === "computed";
                      if (isAuto) {
                        return (
                          <div key={f.key}>
                            <label className="block text-[10px] font-bold text-indigo-600 uppercase mb-1">
                              {f.label} (Auto)
                            </label>
                            <input
                              type="text"
                              readOnly
                              value={
                                f.type === "currency"
                                  ? `$${fmt2(sandboxResult.breakdown?.[f.key] ?? 0)}`
                                  : String(
                                      sandboxResult.breakdown?.[f.key] ?? 0,
                                    )
                              }
                              className="w-full border border-indigo-200 bg-indigo-50/60 rounded px-2.5 py-1.5 text-xs font-mono font-bold text-indigo-800"
                            />
                          </div>
                        );
                      }
                      return (
                        <div key={f.key}>
                          <label className="block text-[10px] font-bold text-slate-500 uppercase mb-1">
                            {f.label}
                            {f.rate ? ` (× $${f.rate})` : ""}
                          </label>
                          {f.type === "text" ? (
                            <input
                              type="text"
                              value={sampleValues[f.key] ?? ""}
                              onChange={(e) =>
                                setSampleValues((prev) => ({
                                  ...prev,
                                  [f.key]: e.target.value,
                                }))
                              }
                              placeholder="0"
                              className="w-full border border-slate-300 rounded px-2.5 py-1.5 text-xs font-mono outline-none focus:ring-1 focus:ring-indigo-500"
                            />
                          ) : (
                            <NumericInput
                              step="any"
                              value={sampleValues[f.key] ?? ""}
                              onChange={(e) =>
                                setSampleValues((prev) => ({
                                  ...prev,
                                  [f.key]: e.target.value,
                                }))
                              }
                              placeholder={f.type === "currency" ? "0.00" : "0"}
                              className="w-full border border-slate-300 rounded px-2.5 py-1.5 text-xs font-mono outline-none focus:ring-1 focus:ring-indigo-500"
                            />
                          )}
                        </div>
                      );
                    })}
                  </div>
                </div>
              ))}
            </div>
          )}
        </div>

        {/* Footer */}
        <div className="px-6 py-4 border-t border-slate-200 bg-white flex justify-end gap-2.5">
          <button
            type="button"
            onClick={onClose}
            disabled={isSaving}
            className="px-4 py-2 rounded-lg bg-slate-100 hover:bg-slate-200 text-slate-700 text-sm font-semibold disabled:opacity-50"
          >
            Cancel
          </button>
          <button
            type="button"
            onClick={handleSave}
            disabled={isSaving}
            className="px-6 py-2 rounded-lg bg-indigo-600 hover:bg-indigo-700 text-white text-sm font-semibold shadow-sm disabled:opacity-50"
          >
            {isSaving ? "Publishing..." : "Publish Commission Plan"}
          </button>
        </div>
      </div>
    </div>
  );
}
