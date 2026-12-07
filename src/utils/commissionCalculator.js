// src/utils/commissionCalculator.js
import { num } from "./utils.js";

export const round2 = (v) => {
  const n = num(v);
  if (!Number.isFinite(n)) return 0;
  return (
    Math.sign(n) * (Math.round((Math.abs(n) + Number.EPSILON) * 100) / 100)
  );
};

export const toCents = (v) => Math.round(num(v) * 100);

// Keys auto-computed by metro_telecom_v1 (all other fields remain editable inputs)
export const METRO_AUTO_KEYS = new Set([
  "hint_comm",
  "qualified_box",
  "box_comm",
  "vas_commission",
  "leasing_commission",
  "retention_commission",
]);

export const METRO_TELECOM_V1_PRESET = {
  name: "Metro Telecom Standard Plan",
  calculator_key: "metro_telecom_v1",
  schema_json: {
    sections: [
      {
        id: "earnings",
        title: "Sales & Core Earnings",
        fields: [
          {
            key: "activation_count",
            label: "Activations",
            type: "number",
            role: "input",
          },
          {
            key: "act_comm",
            label: "Activation Comm ($)",
            type: "currency",
            role: "input",
          },
          {
            key: "upgrade_count",
            label: "Upgrades",
            type: "number",
            role: "input",
          },
          {
            key: "upg_comm",
            label: "Upgrade Comm ($)",
            type: "currency",
            role: "input",
          },
          {
            key: "hint_sold",
            label: "HINT Sold",
            type: "number",
            role: "input",
          },
          {
            key: "hint_comm",
            label: "HINT Comm ($)",
            type: "currency",
            role: "computed",
          },
          {
            key: "qualified_box",
            label: "Qualified Boxes",
            type: "number",
            role: "computed",
          },
          {
            key: "box_comm",
            label: "Box Comm ($)",
            type: "currency",
            role: "computed",
          },
          {
            key: "vas_mrc",
            label: "VAS MRC ($)",
            type: "currency",
            role: "input",
          },
          {
            key: "vas_avg",
            label: "VAS Avg ($)",
            type: "currency",
            role: "input",
          },
          {
            key: "vas_commission",
            label: "VAS Comm ($)",
            type: "currency",
            role: "computed",
          },
          {
            key: "leasing_done",
            label: "Leasing Done",
            type: "number",
            role: "input",
          },
          {
            key: "leasing_commission",
            label: "Leasing Comm ($)",
            type: "currency",
            role: "computed",
          },
          {
            key: "acc_profit",
            label: "Accessory Profit ($)",
            type: "currency",
            role: "input",
          },
          {
            key: "acc_tier",
            label: "Accessory Tier",
            type: "text",
            role: "input",
          },
          {
            key: "acc_commission",
            label: "Accessory Comm ($)",
            type: "currency",
            role: "input",
          },
          {
            key: "his_spiff",
            label: "HIS Spiff ($)",
            type: "currency",
            role: "input",
          },
        ],
      },
      {
        id: "retention",
        title: "Retention Tiers",
        fields: [
          {
            key: "retention_35",
            label: "Ret 35",
            type: "number",
            role: "input",
          },
          {
            key: "retention_65",
            label: "Ret 65",
            type: "number",
            role: "input",
          },
          {
            key: "retention_95",
            label: "Ret 95",
            type: "number",
            role: "input",
          },
          {
            key: "retention_125",
            label: "Ret 125",
            type: "number",
            role: "input",
          },
          {
            key: "retention_155",
            label: "Ret 155",
            type: "number",
            role: "input",
          },
          {
            key: "retention_185",
            label: "Ret 185",
            type: "number",
            role: "input",
          },
          {
            key: "retention_215",
            label: "Ret 215",
            type: "number",
            role: "input",
          },
          {
            key: "retention_245",
            label: "Ret 245",
            type: "number",
            role: "input",
          },
          {
            key: "retention_275",
            label: "Ret 275",
            type: "number",
            role: "input",
          },
          {
            key: "retention_305",
            label: "Ret 305",
            type: "number",
            role: "input",
          },
          {
            key: "retention_335",
            label: "Ret 335",
            type: "number",
            role: "input",
          },
          {
            key: "retention_365",
            label: "Ret 365",
            type: "number",
            role: "input",
          },
          {
            key: "retention_commission",
            label: "Retention Comm ($)",
            type: "currency",
            role: "computed",
          },
        ],
      },
      {
        id: "deductions",
        title: "CSAT, Chargebacks & Adjustments",
        fields: [
          {
            key: "csat_score",
            label: "CSAT Score",
            type: "text",
            role: "input",
          },
          {
            key: "csat_comm_loss",
            label: "CSAT Loss ($)",
            type: "currency",
            role: "input",
          },
          {
            key: "rebate_chargeback",
            label: "Rebate Chargeback ($)",
            type: "currency",
            role: "input",
          },
          {
            key: "deposit_chargeback",
            label: "Deposit Chargeback ($)",
            type: "currency",
            role: "input",
          },
          {
            key: "inventory_variance_chargeback",
            label: "Inventory Variance CB ($)",
            type: "currency",
            role: "input",
          },
          {
            key: "late_clock_in_chargeback",
            label: "Late Clock-In CB ($)",
            type: "currency",
            role: "input",
          },
          {
            key: "write_ups",
            label: "Write-Ups ($)",
            type: "currency",
            role: "input",
          },
          {
            key: "reimbursements",
            label: "Reimbursements ($)",
            type: "currency",
            role: "input",
          },
        ],
      },
    ],
  },
};

function calculateMetroTelecomV1(values = {}) {
  const act_count = num(values.activation_count);
  const act_comm = num(values.act_comm);
  const upg_count = num(values.upgrade_count);
  const upg_comm = num(values.upg_comm);
  const hint_sold = num(values.hint_sold);

  const hint_comm = round2(hint_sold * 5);
  const qualified_box = act_count + upg_count + hint_sold;
  const box_comm = round2(act_comm + upg_comm + hint_comm);

  const vas_mrc = num(values.vas_mrc);
  const vas_avg = num(values.vas_avg);
  const vas_commission = vas_avg >= 10 ? round2(vas_mrc * 0.35 * 0.1) : 0;

  const leasing_done = num(values.leasing_done);
  const leasing_commission = round2(leasing_done * 5);

  const retention_commission = round2(
    num(values.retention_35) +
      num(values.retention_65) +
      num(values.retention_95) +
      num(values.retention_125) +
      num(values.retention_155) +
      num(values.retention_185) +
      num(values.retention_215) +
      num(values.retention_245) +
      num(values.retention_275) +
      num(values.retention_305) +
      num(values.retention_335) +
      num(values.retention_365),
  );

  const acc_commission = num(values.acc_commission);
  const his_spiff = num(values.his_spiff);

  const total_commission = round2(
    box_comm +
      vas_commission +
      acc_commission +
      retention_commission +
      leasing_commission +
      his_spiff,
  );

  const csat_comm_loss = num(values.csat_comm_loss);
  const total_deductions = round2(
    num(values.rebate_chargeback) +
      num(values.deposit_chargeback) +
      num(values.inventory_variance_chargeback) +
      num(values.late_clock_in_chargeback) +
      num(values.write_ups) +
      csat_comm_loss,
  );

  const reimbursements = num(values.reimbursements);
  const final_commission = round2(
    total_commission - total_deductions + reimbursements,
  );

  return {
    breakdown: {
      act_comm,
      upg_comm,
      hint_comm,
      qualified_box,
      box_comm,
      vas_commission,
      leasing_commission,
      retention_commission,
      acc_commission,
      csat_comm_loss,
    },
    total_commission,
    total_deductions,
    reimbursements,
    final_commission,
  };
}

// Generic rule engine for custom company/market plans created via the Plan Builder
function calculateDynamicRulesV1(values = {}, schema = {}) {
  let total_commission = 0;
  let total_deductions = 0;
  let reimbursements = 0;
  const breakdown = {};

  (schema?.sections || []).forEach((section) => {
    const isDeductionSection = section.id === "deductions";

    (section.fields || []).forEach((field) => {
      if (field.role === "computed") return;
      if (field.type === "text" || field.type === "select") return;

      const val = num(values[field.key]);
      const rate = num(field.rate);
      const hasRate =
        field.rate !== undefined && field.rate !== "" && rate !== 0;
      const amount = hasRate
        ? round2(val * rate)
        : field.type === "currency"
          ? val
          : 0;

      if (hasRate) {
        breakdown[`${field.key}_payout`] = amount;
      }

      const effect =
        field.effect ||
        (field.key === "reimbursements"
          ? "reimbursement"
          : isDeductionSection
            ? "deduct"
            : "earn");

      if (effect === "reimbursement") {
        reimbursements += amount;
      } else if (effect === "deduct") {
        total_deductions += amount;
      } else {
        total_commission += amount;
      }
    });
  });

  total_commission = round2(total_commission);
  total_deductions = round2(total_deductions);
  reimbursements = round2(reimbursements);

  return {
    breakdown,
    total_commission,
    total_deductions,
    reimbursements,
    final_commission: round2(
      total_commission - total_deductions + reimbursements,
    ),
  };
}

export function calculateCommissionTotals(
  values = {},
  calculatorKey = "metro_telecom_v1",
  schema = {},
) {
  if (calculatorKey === "metro_telecom_v1") {
    return calculateMetroTelecomV1(values);
  }
  return calculateDynamicRulesV1(values, schema);
}

export function packCommissionMetrics(formValues, config, calculations) {
  const inputs = {};
  const calcKey = config?.calculator_key || "metro_telecom_v1";
  const sections = config?.schema_json?.sections || [];

  sections.forEach((sec) => {
    (sec.fields || []).forEach((field) => {
      const isAuto =
        calcKey === "metro_telecom_v1"
          ? METRO_AUTO_KEYS.has(field.key)
          : field.role === "computed";

      if (!isAuto && formValues[field.key] !== undefined) {
        inputs[field.key] =
          field.type === "text" || field.type === "select"
            ? formValues[field.key] || ""
            : num(formValues[field.key]);
      }
    });
  });

  return {
    inputs,
    breakdown: calculations?.breakdown || {},
  };
}

export function unpackCommissionMetrics(record = {}) {
  const metrics = record?.metrics || {};
  return {
    ...(metrics.breakdown || {}),
    ...(metrics.inputs || {}),
  };
}
