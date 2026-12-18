"use client";

import { useState, useEffect, useMemo } from "react";

export default function SelectWithOther({
  id,
  value = "",
  onChange,
  options = [],
  placeholder = "Select an option",
  otherLabel = "Other",
  otherPlaceholder = "Enter custom value",
  otherExtra = null,
  inputType = "text",
  maxLength,
  min,
  max,
  disabled = false,
  className = "",
}) {
  const normalizedOptions = useMemo(
    () =>
      (Array.isArray(options) ? options : []).map((opt) =>
        typeof opt === "string"
          ? { value: opt, label: opt }
          : { value: String(opt?.value ?? opt?.name ?? ""), label: String(opt?.label ?? opt?.name ?? "") }
      ).filter((opt) => opt.value),
    [options]
  );

  const stringValue = value === null || value === undefined ? "" : String(value);
  const isPreset = normalizedOptions.some((opt) => opt.value === stringValue);
  const [otherSelected, setOtherSelected] = useState(
    Boolean(stringValue) && !isPreset
  );

  useEffect(() => {
    if (stringValue && !normalizedOptions.some((opt) => opt.value === stringValue)) {
      setOtherSelected(true);
    }
  }, [stringValue, normalizedOptions]);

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
        {normalizedOptions.map((opt) => (
          <option key={opt.value} value={opt.value}>
            {opt.label}
          </option>
        ))}
        <option value="__other__">{otherLabel}</option>
      </select>

      {otherSelected && (
        <div className="space-y-2">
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
          {otherExtra}
        </div>
      )}
    </div>
  );
}
