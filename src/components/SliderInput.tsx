import React, { useEffect, useRef, useState } from "react";

interface SliderInputProps {
  label: string;
  value: number;
  min: number;
  max: number;
  step: number;
  decimals?: number;
  suffix?: string;
  extraHint?: string;
  onChange: (next: number) => void;
}

function inferDecimals(step: number): number {
  const s = step.toString();
  const idx = s.indexOf(".");
  return idx >= 0 ? s.length - idx - 1 : 0;
}

export const SliderInput: React.FC<SliderInputProps> = ({
  label,
  value,
  min,
  max,
  step,
  decimals,
  suffix,
  extraHint,
  onChange,
}) => {
  const precision = decimals ?? inferDecimals(step);
  const [focused, setFocused] = useState(false);
  const [text, setText] = useState<string>(() => value.toFixed(precision));

  const numInputRef = useRef<HTMLInputElement | null>(null);
  const rangeInputRef = useRef<HTMLInputElement | null>(null);
  const latestRef = useRef({ value, min, max, step, precision, onChange });
  latestRef.current = { value, min, max, step, precision, onChange };

  useEffect(() => {
    if (!focused) {
      setText(value.toFixed(precision));
    }
  }, [value, precision, focused]);

  useEffect(() => {
    const handleWheel = (e: WheelEvent) => {
      if (e.deltaY === 0) return;
      e.preventDefault();
      e.stopPropagation();

      const cur = latestRef.current;
      const deltaStep = e.shiftKey ? cur.step * 10 : cur.step;
      const dir = e.deltaY < 0 ? 1 : -1;
      const clamped = Math.max(cur.min, Math.min(cur.max, cur.value + dir * deltaStep));
      const rounded = Number(clamped.toFixed(cur.precision));
      if (rounded !== cur.value) {
        cur.onChange(rounded);
        setText(rounded.toFixed(cur.precision));
      }
    };

    const numEl = numInputRef.current;
    const rangeEl = rangeInputRef.current;
    numEl?.addEventListener("wheel", handleWheel, { passive: false });
    rangeEl?.addEventListener("wheel", handleWheel, { passive: false });
    return () => {
      numEl?.removeEventListener("wheel", handleWheel);
      rangeEl?.removeEventListener("wheel", handleWheel);
    };
  }, []);

  const commitValue = (raw: string) => {
    const parsed = parseFloat(raw);
    if (!Number.isFinite(parsed)) {
      setText(value.toFixed(precision));
      return;
    }
    const clamped = Math.max(min, Math.min(max, parsed));
    onChange(clamped);
    setText(clamped.toFixed(precision));
  };

  return (
    <div className="field">
      <div className="slider-header">
        <span className="slider-label">{label}</span>
        <div className="slider-num-wrap">
          <input
            ref={numInputRef}
            type="number"
            className="slider-num-input"
            min={min}
            max={max}
            step={step}
            value={text}
            aria-label={label}
            onFocus={(e) => {
              setFocused(true);
              e.currentTarget.select();
            }}
            onChange={(e) => {
              const raw = e.target.value;
              setText(raw);
              const parsed = parseFloat(raw);
              if (Number.isFinite(parsed) && parsed >= min && parsed <= max) {
                onChange(parsed);
              }
            }}
            onBlur={(e) => {
              setFocused(false);
              commitValue(e.target.value);
            }}
            onKeyDown={(e) => {
              if (e.key === "Enter") {
                commitValue(text);
                e.currentTarget.blur();
              } else if (e.key === "Escape") {
                setText(value.toFixed(precision));
                e.currentTarget.blur();
              }
            }}
          />
          {suffix && <span className="slider-unit">{suffix}</span>}
          {extraHint && <span className="slider-hint">{extraHint}</span>}
        </div>
      </div>
      <input
        ref={rangeInputRef}
        type="range"
        min={min}
        max={max}
        step={step}
        value={Math.max(min, Math.min(max, value))}
        onChange={(e) => onChange(parseFloat(e.target.value))}
      />
    </div>
  );
};
