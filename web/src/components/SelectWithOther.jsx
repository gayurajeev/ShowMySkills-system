"use client";

import { useState, useEffect } from "react";

export default function SelectWithOther({
  id,
  value = "",
  onChange,
  options = [],
  placeholder = "Select an option",
  otherPlaceholder = "Enter custom value",
  inputType = "text",
  maxLength,
  min,
  max,
  disabled = false,
  className = "",
}) {
  const stringValue = value === null || value === undefined ? "" : String(value);
  const isPreset = options.includes(stringValue);
  const [otherSelected, setOtherSelected] = useState(
    Boolean(stringValue) && !isPreset
  );

  useEffect(() => {
    if (stringValue && !options.includes(stringValue)) {
      setOtherSelected(true);
    }
  }, [stringValue, options]);

  const selectValue = otherSelected
    ? "__other__"
    : isPreset
    ? stringValue
    : "";

  const handleSelectChange = (e) => {
    const next = e.target.value;
    if (next === "__other__") {
      setOtherSelected(true);
      if (isPreset) {
        onChange("");
      }
    } else {
      setOtherSelected(false);
      onChange(next);
    }
  };

  return (
    <div className="space-y-2">
      <select
        id={id}
        disabled={disabled}
        value={selectValue}
        onChange={handleSelectChange}
        className={className}
      >
        <option value="">{placeholder}</option>
        {options.map((opt) => (
          <option key={opt} value={opt}>
            {opt}
          </option>
        ))}
        <option value="__other__">Other</option>
      </select>

      {otherSelected && (
        <input
          type={inputType}
          disabled={disabled}
          value={stringValue}
          maxLength={maxLength}
          min={min}
          max={max}
          onChange={(e) => onChange(e.target.value)}
          placeholder={otherPlaceholder}
          className={className}
        />
      )}
    </div>
  );
}
