// src/utils/numberInput.js

/**
 * Blocks "-", "+", "e", "E" on keydown for non-negative inputs.
 * For signed inputs (allowNegative = true), still blocks "e", "E", "+".
 */
export function guardNumberKeyDown(e, { allowNegative = false } = {}) {
  const blocked = allowNegative ? ["e", "E", "+"] : ["-", "e", "E", "+"];
  if (blocked.includes(e.key)) {
    e.preventDefault();
  }
}

/**
 * Prevents mouse-wheel scrolling from silently changing focused number inputs.
 */
export function blurOnWheel(e) {
  e.currentTarget.blur();
}

/**
 * Sanitizes pasted or typed strings so negative values cannot slip through.
 */
export function sanitizeNumberValue(raw, { allowNegative = false } = {}) {
  if (raw === "" || raw === null || raw === undefined) return "";
  let str = String(raw).trim();
  if (!allowNegative) {
    str = str.replace(/-/g, "");
  }
  return str;
}

/**
 * Helper for react-hook-form register() rules on non-negative fields.
 */
export function nonNegativeRule(
  label = "Value",
  { strictPositive = false, max = null } = {},
) {
  return {
    validate: (v) => {
      if (v === "" || v === null || v === undefined) {
        return strictPositive ? `${label} must be greater than 0.` : true;
      }
      const n = Number(v);
      if (!Number.isFinite(n)) return `${label} must be a valid number.`;
      if (strictPositive ? n <= 0 : n < 0) {
        return strictPositive
          ? `${label} must be greater than 0.`
          : `${label} cannot be negative.`;
      }
      if (max !== null && n > max) {
        return `${label} cannot exceed ${max}.`;
      }
      return true;
    },
  };
}
