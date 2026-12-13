export function inferDecimals(step: number): number {
  const s = step.toString();
  const idx = s.indexOf(".");
  return idx >= 0 ? s.length - idx - 1 : 0;
}

export function wheelValue(
  event: Pick<WheelEvent, "deltaY" | "shiftKey">,
  value: number,
  step: number,
  min: number,
  max: number,
  precision = inferDecimals(step)
): number {
  const delta = event.shiftKey ? step * 10 : step;
  const next = event.deltaY < 0 ? value + delta : value - delta;
  return Number(Math.max(min, Math.min(max, next)).toFixed(precision));
}
