import React, { useEffect, useRef } from "react";

interface WheelNumberInputProps
  extends Omit<React.InputHTMLAttributes<HTMLInputElement>, "type" | "onChange"> {
  value: number | string;
  onChange: (e: React.ChangeEvent<HTMLInputElement>) => void;
  onWheelValue: (next: number) => void;
  wheelStep?: number;
}

function inferDecimals(step: number): number {
  const s = step.toString();
  const idx = s.indexOf(".");
  return idx >= 0 ? s.length - idx - 1 : 0;
}

export const WheelNumberInput: React.FC<WheelNumberInputProps> = ({
  value,
  min,
  max,
  step,
  wheelStep,
  onChange,
  onWheelValue,
  ...rest
}) => {
  const inputRef = useRef<HTMLInputElement | null>(null);
  const latestRef = useRef({ value, min, max, step, wheelStep, onWheelValue });
  latestRef.current = { value, min, max, step, wheelStep, onWheelValue };

  useEffect(() => {
    const el = inputRef.current;
    if (!el) return;

    const handleWheel = (e: WheelEvent) => {
      if (e.deltaY === 0 || el.disabled || el.readOnly) return;
      e.preventDefault();
      e.stopPropagation();

      const cur = latestRef.current;
      const parsedStep =
        cur.wheelStep !== undefined
          ? cur.wheelStep
          : typeof cur.step === "number"
            ? cur.step
            : parseFloat(String(cur.step ?? ""));
      const baseStep = Number.isFinite(parsedStep) && parsedStep > 0 ? parsedStep : 1;
      const deltaStep = e.shiftKey ? baseStep * 10 : baseStep;
      const dir = e.deltaY < 0 ? 1 : -1;

      const parsedVal = typeof cur.value === "number" ? cur.value : parseFloat(cur.value);
      if (!Number.isFinite(parsedVal)) return;

      const minNum =
        cur.min !== undefined && cur.min !== "" ? Number(cur.min) : -Infinity;
      const maxNum =
        cur.max !== undefined && cur.max !== "" ? Number(cur.max) : Infinity;

      const clamped = Math.max(minNum, Math.min(maxNum, parsedVal + dir * deltaStep));
      const decimals = inferDecimals(baseStep);
      const rounded = Number(clamped.toFixed(decimals));
      if (rounded !== parsedVal) {
        cur.onWheelValue(rounded);
      }
    };

    el.addEventListener("wheel", handleWheel, { passive: false });
    return () => {
      el.removeEventListener("wheel", handleWheel);
    };
  }, []);

  return (
    <input
      ref={inputRef}
      type="number"
      value={value}
      min={min}
      max={max}
      step={step}
      onChange={onChange}
      {...rest}
    />
  );
};
