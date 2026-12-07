// src/components/NumericInput.jsx
import React, { forwardRef } from "react";
import {
  guardNumberKeyDown,
  blurOnWheel,
  sanitizeNumberValue,
} from "../utils/numberInput.js";

const NumericInput = forwardRef(function NumericInput(
  {
    allowNegative = false,
    step = "0.01",
    min,
    onKeyDown,
    onWheel,
    onChange,
    onPaste,
    ...rest
  },
  ref,
) {
  const handleKeyDown = (e) => {
    guardNumberKeyDown(e, { allowNegative });
    onKeyDown?.(e);
  };

  const handleWheel = (e) => {
    blurOnWheel(e);
    onWheel?.(e);
  };

  const handlePaste = (e) => {
    if (!allowNegative) {
      const pasted = e.clipboardData?.getData("text") || "";
      if (pasted.includes("-")) {
        e.preventDefault();
      }
    }
    onPaste?.(e);
  };

  const handleChange = (e) => {
    if (!allowNegative && e.target.value.includes("-")) {
      e.target.value = sanitizeNumberValue(e.target.value, {
        allowNegative: false,
      });
    }
    onChange?.(e);
  };

  return (
    <input
      ref={ref}
      type="number"
      inputMode="decimal"
      step={step}
      min={min !== undefined ? min : allowNegative ? undefined : 0}
      onKeyDown={handleKeyDown}
      onWheel={handleWheel}
      onPaste={handlePaste}
      onChange={handleChange}
      {...rest}
    />
  );
});

export default NumericInput;
