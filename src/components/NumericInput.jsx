import React, { useRef, useState } from 'react';

const toDraft = (value) => {
  if (value === null || value === undefined) return '';
  return String(value);
};

const digitsOnly = (value) => String(value ?? '').replace(/\D/g, '');

// Keeps digits and one decimal point without truncating extra decimals.
const decimalChars = (value) => {
  const cleaned = String(value ?? '').replace(/[^\d.]/g, '');
  const dot = cleaned.indexOf('.');
  if (dot === -1) return cleaned;
  const whole = cleaned.slice(0, dot);
  const fraction = cleaned.slice(dot + 1).replace(/\./g, '');
  return `${whole || '0'}.${fraction}`;
};

// Keeps digits and one decimal point with at most two decimals (centavos).
const decimalOnly = (value) => {
  const cleaned = decimalChars(value);
  const dot = cleaned.indexOf('.');
  if (dot === -1) return cleaned;
  return `${cleaned.slice(0, dot)}.${cleaned.slice(dot + 1, dot + 3)}`;
};

export default function NumericInput({
  value,
  onValueChange,
  min,
  max,
  maxLength,
  fallbackValue = '',
  selectOnFocus = true,
  preserveLeadingZeros = false,
  allowDecimal = false,
  inputStyle,
  onKeyDown,
  onPointerDown,
  onPointerCancel,
  ...rest
}) {
  const [draft, setDraft] = useState(toDraft(value));
  const [isFocused, setIsFocused] = useState(false);
  const inputRef = useRef(null);
  const shouldReselectRef = useRef(false);
  const pointerDownRef = useRef(false);

  const editableDraft = (raw) => {
    if (allowDecimal) {
      const next = decimalOnly(raw);
      const [whole, fraction] = next.split('.');
      const trimmedWhole = whole.length > 1 ? String(Number.parseInt(whole, 10) || 0) : whole;
      return fraction === undefined ? trimmedWhole : `${trimmedWhole}.${fraction}`;
    }

    let next = digitsOnly(raw).slice(0, typeof maxLength === 'number' ? maxLength : undefined);

    if (!preserveLeadingZeros && next.length > 1) {
      next = String(Number.parseInt(next, 10) || 0);
    }

    return next;
  };

  const selectContents = () => {
    const input = inputRef.current;
    if (!input) return;

    try {
      input.select();
      if (typeof input.setSelectionRange === 'function') {
        input.setSelectionRange(0, input.value.length);
      }
    } catch {
      // Ignore selection errors on unsupported mobile browsers.
    }
  };

  const normalize = (raw, useFallback = false) => {
    if (allowDecimal) {
      const rawStr = String(raw ?? '');
      const cleaned = decimalChars(rawStr);
      if (!cleaned || !/\d/.test(rawStr)) {
        return useFallback ? toDraft(fallbackValue) : '';
      }
      let next = Number.parseFloat(cleaned);
      if (!Number.isFinite(next)) return useFallback ? toDraft(fallbackValue) : '';
      if (typeof min === 'number') next = Math.max(min, next);
      if (typeof max === 'number') next = Math.min(max, next);
      return String(Math.round(next * 100) / 100);
    }

    const digits = digitsOnly(raw).slice(0, typeof maxLength === 'number' ? maxLength : undefined);

    if (!digits) {
      return useFallback ? toDraft(fallbackValue) : '';
    }

    if (preserveLeadingZeros) {
      return digits;
    }

    let next = Number.parseInt(digits, 10);
    if (Number.isNaN(next)) {
      return useFallback ? toDraft(fallbackValue) : '';
    }

    if (typeof min === 'number') next = Math.max(min, next);
    if (typeof max === 'number') next = Math.min(max, next);

    return String(next);
  };

  const handleChange = (event) => {
    shouldReselectRef.current = false;
    const next = editableDraft(event.target.value);
    setDraft(next);
    onValueChange?.(next);
  };

  const handleKeyDown = (event) => {
    shouldReselectRef.current = false;
    pointerDownRef.current = false;
    onKeyDown?.(event);
  };

  const handlePointerDown = (event) => {
    pointerDownRef.current = true;
    onPointerDown?.(event);
  };

  const handlePointerCancel = (event) => {
    pointerDownRef.current = false;
    onPointerCancel?.(event);
  };

  const handleFocus = () => {
    setIsFocused(true);
    setDraft(toDraft(value));

    if (!selectOnFocus) return;

    shouldReselectRef.current = true;
    // A key typed in the same frame as the tap must not be selected and replaced.
    requestAnimationFrame(() => {
      if (shouldReselectRef.current) selectContents();
      if (!pointerDownRef.current) shouldReselectRef.current = false;
    });
  };

  const handlePointerUp = () => {
    pointerDownRef.current = false;
    if (!shouldReselectRef.current || !selectOnFocus) return;

    requestAnimationFrame(() => {
      if (shouldReselectRef.current) selectContents();
      shouldReselectRef.current = false;
    });
  };

  const handleBlur = () => {
    const normalized = normalize(draft, true);
    shouldReselectRef.current = false;
    pointerDownRef.current = false;
    setIsFocused(false);
    setDraft(normalized);
    if (normalized !== toDraft(value)) {
      onValueChange?.(normalized);
    }
  };

  return (
    <input
      {...rest}
      ref={inputRef}
      type="text"
      inputMode={allowDecimal ? 'decimal' : 'numeric'}
      pattern={allowDecimal ? '[0-9]*[.]?[0-9]*' : '[0-9]*'}
      enterKeyHint="done"
      value={isFocused ? draft : toDraft(value)}
      onChange={handleChange}
      onKeyDown={handleKeyDown}
      onPointerDown={handlePointerDown}
      onPointerCancel={handlePointerCancel}
      onFocus={handleFocus}
      onPointerUp={handlePointerUp}
      onBlur={handleBlur}
      style={inputStyle}
    />
  );
}
